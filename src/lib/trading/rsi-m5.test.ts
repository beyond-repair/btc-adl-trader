import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { GATE_STATUS } from "./registry.ts";
import { authorizeExecution, healthyPaperSnapshot, LIVE_ORDER_ALLOWED } from "./risk.ts";
import { rsiVote, wilderRsi } from "./rsi-rule.ts";
import { continueRsi, DEFAULT_RSI_SIM, finishRsi, runRsi, runRsiOpen, splitRsi, type RsiSimConfig } from "./rsi-sim.ts";
import type { Candle } from "./types.ts";

const T0 = 1_700_000_000;

function bar(i: number, close: number, open = close): Candle {
  const high = Math.max(open, close) + 0.5;
  const low = Math.min(open, close) - 0.5;
  return { time: T0 + i * 3600, open, high, low, close, volume: 10 };
}

function wave(n: number): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const close = 100 + Math.sin(i / 3) * 8 - i * 0.15;
    const open = i === 0 ? close : out[i - 1]!.close;
    out.push(bar(i, close, open));
  }
  return out;
}

test("RSI votes are strict at 30 and 70 and ignore non-finite values", () => {
  assert.equal(rsiVote(29.999), "BUY");
  assert.equal(rsiVote(30), "NEUTRAL");
  assert.equal(rsiVote(50), "NEUTRAL");
  assert.equal(rsiVote(70), "NEUTRAL");
  assert.equal(rsiVote(70.001), "SELL");
  assert.equal(rsiVote(null), "NEUTRAL");
  assert.equal(rsiVote(Number.NaN), "NEUTRAL");
});

test("Wilder RSI matches a hand-smoothed period-3 series", () => {
  const closes = [10, 11, 12, 11, 13];
  const series = wilderRsi(closes, 3);
  assert.equal(series[0], null);
  assert.equal(series[1], null);
  assert.equal(series[2], null);
  assert.ok(Math.abs((series[3] ?? 0) - (100 - 100 / 3)) < 1e-9);
  assert.ok(Math.abs((series[4] ?? 0) - (100 - 100 / 6)) < 1e-9);
});

test("missing and invalid candles do not invent a fill", () => {
  const empty = runRsi([]);
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.cash, DEFAULT_RSI_SIM.startingCapital);
  const bad = runRsi([
    bar(0, 100),
    { time: T0 + 3600, open: 100, high: 90, low: 110, close: 100, volume: 1 },
    { time: T0 + 7200, open: Number.NaN, high: 1, low: 1, close: 1, volume: 1 },
  ]);
  assert.ok(bad.rows.some((row) => row.rejection === "invalid candle: high below low"));
  assert.ok(bad.rows.some((row) => row.rejection === "missing or non-finite candle field"));
  assert.ok(bad.rows.every((row) => row.fillQty === 0));
});

test("paper RSI simulation reconciles cash, fees, and does not look ahead", () => {
  const candles = wave(80);
  const state = runRsi(candles);
  assert.equal(runRsi(candles).rows.map((row) => row.fillQty).join(","), state.rows.map((row) => row.fillQty).join(","));
  let cash = DEFAULT_RSI_SIM.startingCapital;
  let fees = 0;
  let realized = 0;
  for (const row of state.rows) {
    if (row.fillQty > 0 && row.fillPrice != null) {
      assert.ok(row.signalTime != null && row.signalTime < row.time);
      const fee = Math.round(row.fillQty * row.fillPrice * DEFAULT_RSI_SIM.takerFee * 1e8) / 1e8;
      assert.ok(Math.abs(fee - row.fee) < 1e-6);
      if (row.requestedSide === "BUY") cash -= row.fillQty * row.fillPrice + row.fee;
      if (row.requestedSide === "SELL") cash += row.fillQty * row.fillPrice - row.fee;
      fees += row.fee;
      if (row.realizedPnl != null) realized += row.realizedPnl;
    }
  }
  assert.ok(Math.abs(cash - state.cash) < 1e-4);
  assert.ok(Math.abs(fees - state.fees) < 1e-4);
  assert.ok(Math.abs(realized - state.realized) < 1e-4);
  const summary = splitRsi(candles);
  assert.equal(summary.train.label, "train");
  assert.equal(summary.validation.label, "validation");
  assert.equal(summary.outOfSample.label, "out-of-sample");
  assert.match(summary.note, /not acceptance/);
  assert.match(summary.train.note, /Not verified profitability/);
});

test("partial fill, slippage, and insufficient balance are explicit", () => {
  const tiny: RsiSimConfig = { ...DEFAULT_RSI_SIM, startingCapital: 5, minNotionalUsd: 10 };
  const starved = runRsi(wave(40), tiny);
  assert.ok(starved.rows.some((row) => row.rejection === "insufficient balance"));
  const partialCfg: RsiSimConfig = {
    ...DEFAULT_RSI_SIM,
    startingCapital: 30,
    maxPositionPct: 1,
    maxOrderNotional: 1000,
    maxPositionNotional: 1000,
    minNotionalUsd: 10,
  };
  const partial = runRsi(wave(50), partialCfg);
  const buy = partial.rows.find((row) => row.requestedSide === "BUY" && row.fillQty > 0);
  assert.ok(buy);
  assert.equal(buy.partial, true);
  assert.ok(buy.slippage > 0);
  assert.ok(buy.ask != null && buy.bid != null && buy.ask > buy.bid);
});

test("restart from an open state matches a full replay", () => {
  const candles = wave(60);
  const full = runRsi(candles);
  const resumed = finishRsi(continueRsi(runRsiOpen(candles.slice(0, 25)), candles.slice(25)));
  assert.equal(resumed.cash, full.cash);
  assert.equal(resumed.realized, full.realized);
  assert.equal(resumed.rows.length, full.rows.length);
  assert.equal(resumed.position?.qty ?? 0, full.position?.qty ?? 0);
});

test("duplicate signal, stale bar, daily loss, drawdown, and halt reject", () => {
  const candles = wave(36);
  let open = runRsiOpen(candles.slice(0, 20));
  const signalTime = open.lastTime ?? T0;
  open = {
    ...open,
    position: null,
    pending: { signalTime, vote: "BUY", rsi: 10 },
    seenSignals: [...open.seenSignals, signalTime],
  };
  const dup = continueRsi(open, candles.slice(20, 21));
  assert.ok(dup.rows.some((row) => row.rejection === "duplicate execution"));

  const warmed = runRsiOpen(Array.from({ length: 20 }, (_, i) => bar(i, 100 - i)));
  const stale = continueRsi(
    {
      ...warmed,
      position: null,
      pending: { signalTime: warmed.lastTime ?? T0, vote: "BUY", rsi: 10 },
    },
    [{ ...bar(30, 80), time: (warmed.lastTime ?? T0) + 20_000 }],
  );
  assert.ok(stale.rows.some((row) => row.rejection === "stale market data"));

  const halted = runRsi(wave(40), { ...DEFAULT_RSI_SIM, systemHalted: true });
  assert.ok(halted.rows.some((row) => row.rejection === "system halt"));

  const loss = authorizeExecution(healthyPaperSnapshot({ dailyLoss: 0.02, maxDailyLoss: 0.02 }), "paper");
  assert.equal(loss.allowed, false);
  assert.ok(loss.reasons.includes("daily loss breach"));
  const dd = authorizeExecution(healthyPaperSnapshot({ drawdown: 0.05, maxDrawdown: 0.05 }), "paper");
  assert.equal(dd.allowed, false);
  assert.ok(dd.reasons.includes("drawdown breach"));
});

test("live authorization stays false, including a fully approved client payload", () => {
  assert.equal(LIVE_ORDER_ALLOWED, false);
  assert.equal(GATE_STATUS.liveOrdersArmed, false);
  const blocked = authorizeExecution(
    healthyPaperSnapshot({ gatesPassed: true, ownerAuthorized: true, dailyLoss: 0, drawdown: 0 }),
    "live",
  );
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.reasons.includes("LIVE_ORDER_ALLOWED is false"));
  const unknown = authorizeExecution(healthyPaperSnapshot({ availableBalance: null }), "paper");
  assert.equal(unknown.allowed, false);
  assert.ok(unknown.reasons.includes("available balance is unknown"));
  const paper = authorizeExecution(healthyPaperSnapshot(), "paper");
  assert.equal(paper.allowed, true);
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../coinbase.functions.ts"), "utf8");
  assert.match(src, /authorizeExecution\(/);
  assert.match(src, /"live"/);
  assert.match(src, /ordersArmed = false/);
  assert.doesNotMatch(src, /api\.coinbase\.com\$\{COINBASE_PATHS\.orders\}/);
});
