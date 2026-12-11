import assert from "node:assert/strict";
import test from "node:test";
import { fortitradeDecision } from "./fortitrade.ts";
import { inspectAddress } from "./address.ts";
import { rsiSeries } from "./indicators.ts";
import {
  applyAnalysis,
  assessSettlement,
  buildOrderPayload,
  createBook,
  markFilled,
  reconcileRemote,
  runBacktest,
  setEmergency,
  unrealized,
  verifyChain,
} from "./book.ts";
import {
  APPROVED_SOLANA_USDC,
  DEFAULT_CONFIG,
  type Analysis,
  type Candle,
  type LocalOrder,
} from "./types.ts";

const T0 = 1_700_000_000;

function candle(time: number, price: number, patch: Partial<Candle> = {}): Candle {
  return { time, open: price, high: price, low: price, close: price, volume: 10, ...patch };
}

function analysis(patch: Partial<Analysis> = {}): Analysis {
  return {
    index: 80,
    time: T0,
    ready: true,
    price: 100,
    rsi: 40,
    macd: { macd: 1, signal: 0, hist: 1 },
    prevHist: -0.2,
    emaFast: 101,
    emaSlow: 99,
    prevEmaFast: 100,
    prevEmaSlow: 99,
    vwap: 99,
    prevClose: 99,
    prevVwap: 100,
    atr: 2,
    volumeRatio: 1.1,
    support: 96,
    resistance: 110,
    regime: "TREND_UP",
    votes: [],
    setupScore: 4,
    setupParts: ["EMA stack up"],
    freshTrigger: "EMA 9 crossed above EMA 21",
    technique: "trend",
    action: "HOLD",
    reasons: ["test"],
    conflicts: [],
    ...patch,
  };
}

const step = { allowEntries: true, protect: true, source: "replay" as const };

test("fortitrade RSI rules match the archived decision tests", () => {
  assert.equal(fortitradeDecision({ rsi: 20 }), "BUY");
  assert.equal(fortitradeDecision({ rsi: 80 }), "SELL");
  assert.equal(fortitradeDecision({ rsi: 40, signal: "BUY" }), "BUY");
  assert.equal(fortitradeDecision({ rsi: 60, signal: "SELL" }), "SELL");
  assert.equal(fortitradeDecision({ signal: "HOLD" }), "HOLD");
  assert.equal(fortitradeDecision(null), "HOLD");
});

test("RSI of a rising series saturates high", () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 + i);
  const series = rsiSeries(closes, 14);
  const last = series.at(-1);
  assert.ok(last != null && last > 70);
});

test("approved Solana address passes and substitutes fail", () => {
  assert.equal(inspectAddress(APPROVED_SOLANA_USDC).ok, true);
  assert.equal(inspectAddress("0x0000000000000000000000000000000000000000").ok, false);
  assert.equal(inspectAddress("11111111111111111111111111111111").ok, false);
});

test("fills are refused without confirmed price and size", () => {
  const order: LocalOrder = {
    clientOrderId: "adl-1",
    productId: "BTC-USD",
    side: "BUY",
    status: "SUBMITTED",
    fill: null,
  };
  assert.throws(() => markFilled(order, null), /Refuse fill/);
  assert.throws(() => markFilled(order, { price: 0, qty: 1, fee: 0 }), /Refuse fill/);
  const remote = reconcileRemote(order, { status: "FILLED", filledSize: 1, averagePrice: 0, fee: 1 });
  assert.equal(remote.fill, null);
  assert.equal(remote.status, "SUBMITTED");
});

test("order payload is idempotent in shape and long-only sized", () => {
  const buy = buildOrderPayload({ side: "BUY", clientOrderId: "adl-1", quoteSize: "25.00" });
  assert.equal(buy.product_id, "BTC-USD");
  assert.equal(buy.side, "BUY");
  assert.deepEqual(buy.order_configuration, { market_market_ioc: { quote_size: "25.00" } });
  assert.throws(() => buildOrderPayload({ side: "BUY", clientOrderId: "adl-1" }), /quote_size/);
  const sell = buildOrderPayload({ side: "SELL", clientOrderId: "adl-2", baseSize: "0.001" });
  assert.deepEqual(sell.order_configuration, { market_market_ioc: { base_size: "0.001" } });
});

test("paper entry charges the US taker fee and a duplicate client id does not double-fill", () => {
  const book = applyAnalysis(createBook(1000, T0), analysis({ action: "ENTER_LONG" }), candle(T0, 100), DEFAULT_CONFIG, step);
  assert.ok(book.position);
  assert.ok(book.position.feeIn > 0);
  const expected = book.position.qty * book.position.entryPrice * DEFAULT_CONFIG.takerFee;
  assert.ok(Math.abs(book.position.feeIn - expected) < 1e-6);
  assert.equal(DEFAULT_CONFIG.takerFee, 0.009);
  assert.ok(book.cash < 1000);
  assert.equal(verifyChain(book.events), true);
  const again = applyAnalysis(book, analysis({ action: "ENTER_LONG" }), candle(T0, 100), DEFAULT_CONFIG, step);
  assert.equal(again.position?.qty, book.position.qty);
  assert.equal(verifyChain(again.events), true);
});

test("same-bar stop wins over target and does not re-enter", () => {
  let book = applyAnalysis(createBook(1000, T0), analysis({ action: "ENTER_LONG" }), candle(T0, 100), DEFAULT_CONFIG, step);
  const pos = book.position;
  assert.ok(pos);
  const bar = candle(T0 + 3600, 100, { open: pos.stop - 1, high: pos.target + 5, low: pos.stop - 1 });
  book = applyAnalysis(book, analysis({ action: "ENTER_LONG", time: bar.time }), bar, DEFAULT_CONFIG, step);
  assert.equal(book.position, null);
  const closed = book.events.filter((event) => event.type === "POSITION_CLOSED").at(-1);
  assert.equal(closed?.payload.reason, "STOP");
});

test("emergency blocks a new entry", () => {
  const halted = setEmergency(createBook(1000, T0), true, T0);
  const book = applyAnalysis(halted, analysis({ action: "ENTER_LONG" }), candle(T0, 100), DEFAULT_CONFIG, step);
  assert.equal(book.position, null);
  assert.ok(book.events.some((event) => event.type === "ENTRY_REJECTED"));
});

test("a loss does not withdraw principal", () => {
  const book = { ...createBook(1000), realizedNet: -40, cash: 960 };
  const first = assessSettlement(book, DEFAULT_CONFIG, {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: 10,
    source: "owner",
  });
  assert.equal(first.decision.paid, 0);
  assert.equal(first.decision.status, "LOSS_RECOVERY");
  assert.equal(first.book.paidOut, 0);
  assert.equal(first.book.cash, 960);
});

test("profit after a loss pays the configured share of recovered net once", () => {
  const cfg = { ...DEFAULT_CONFIG, payoutRatio: 0.5 };
  let book = { ...createBook(1000), realizedNet: -20 };
  const underwater = assessSettlement(book, cfg, {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: 10,
    source: "owner",
  });
  book = { ...underwater.book, realizedNet: 30, cash: 1030 };
  const paid = assessSettlement(book, cfg, {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: 11,
    source: "owner",
  });
  assert.equal(paid.decision.status, "RECORDED_PAPER");
  assert.equal(paid.decision.paid, 15);
  assert.equal(paid.decision.txSignature, null);
  assert.equal(paid.book.cash, 1015);
  const again = assessSettlement(paid.book, cfg, {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: 12,
    source: "owner",
  });
  assert.equal(again.decision.paid, 0);
  assert.equal(again.book.paidOut, 15);
  assert.equal(verifyChain(again.book.events), true);
  const sig = again.book.events.find((event) => event.type === "WITHDRAWAL_RECORDED");
  assert.equal(sig?.payload.txSignature, null);
  assert.equal(sig?.payload.network, "solana");
  assert.equal(sig?.payload.destination, APPROVED_SOLANA_USDC);
});

test("unverified destination does not move cash", () => {
  const book = { ...createBook(1000), realizedNet: 40, cash: 1040 };
  const blocked = assessSettlement(book, DEFAULT_CONFIG, {
    record: true,
    destinationVerified: false,
    authorized: true,
    time: 5,
    source: "owner",
  });
  assert.equal(blocked.decision.status, "BLOCKED_DESTINATION");
  assert.equal(blocked.book.paidOut, 0);
});

test("backtest on a short rise stays finite and does not invent a signature", () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 80; i++) {
    const price = 100 + i * 0.4;
    candles.push(candle(T0 + i * 86400, price, { open: price - 0.2, high: price + 0.6, low: price - 0.6 }));
  }
  const report = runBacktest(candles, DEFAULT_CONFIG);
  assert.equal(report.folds.length, 3);
  assert.ok(Number.isFinite(report.outOfSample.net));
  assert.ok(report.note.includes("not a profit claim"));
  assert.equal(report.feeRate, 0.009);
});

test("daily and drawdown halts stay on after equity recovers", () => {
  let book = { ...createBook(1000, T0), cash: 940, peakEquity: 1000, dayStartEquity: 1000 };
  const hold = analysis({ action: "HOLD" });
  book = applyAnalysis(book, hold, candle(T0, 100), DEFAULT_CONFIG, step);
  assert.ok(book.halts.includes("DAILY_LOSS"));
  assert.ok(book.halts.includes("DRAWDOWN"));
  book = applyAnalysis({ ...book, cash: 1000 }, hold, candle(T0, 100), DEFAULT_CONFIG, step);
  assert.ok(book.halts.includes("DAILY_LOSS"));
  assert.ok(book.halts.includes("DRAWDOWN"));
  const nextDay = T0 + 86400;
  book = applyAnalysis(book, analysis({ time: nextDay, action: "HOLD" }), candle(nextDay, 100), DEFAULT_CONFIG, step);
  assert.equal(book.halts.includes("DAILY_LOSS"), false);
  assert.ok(book.halts.includes("DRAWDOWN"));
});

test("a giveback leaves only the unpaid share of remaining profit", () => {
  const cfg = { ...DEFAULT_CONFIG, minWithdrawalUsd: 100, payoutRatio: 0.5 };
  const opts = {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: 10,
    source: "owner" as const,
  };
  let book = { ...createBook(1000), realizedNet: 40, cash: 1040 };
  const accrued = assessSettlement(book, cfg, opts);
  assert.equal(accrued.decision.status, "BELOW_MINIMUM");
  assert.equal(accrued.decision.pending, 20);
  book = { ...accrued.book, realizedNet: 10, cash: 1010 };
  const clawed = assessSettlement(book, cfg, { ...opts, time: 11 });
  assert.equal(clawed.decision.pending, 5);
  assert.equal(clawed.book.paidOut, 0);
  book = { ...clawed.book, realizedNet: 40, cash: 1040 };
  const restored = assessSettlement(book, cfg, { ...opts, time: 12 });
  assert.equal(restored.decision.pending, 20);
  assert.equal(restored.book.paidOut, 0);
});

test("a broken ledger cannot open, halt, or settle", () => {
  const broken = {
    ...createBook(1000, T0),
    events: [
      {
        id: "tamper-0",
        time: 1,
        type: "TAMPER",
        source: "owner" as const,
        payload: {},
        prevHash: "00000000",
        hash: "deadbeef",
      },
    ],
  };
  const next = applyAnalysis(broken, analysis({ action: "ENTER_LONG" }), candle(T0, 100), DEFAULT_CONFIG, step);
  assert.equal(next, broken);
  assert.equal(setEmergency(broken, true, 2), broken);
  const settled = assessSettlement(broken, DEFAULT_CONFIG, {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: 3,
    source: "owner",
  });
  assert.equal(settled.decision.status, "CHAIN_BROKEN");
  assert.equal(settled.book, broken);
});

test("open profit subtracts the unpaid exit fee", () => {
  const book = createBook(1000);
  book.position = {
    id: "pos",
    openedAt: 1,
    qty: 1,
    entryPrice: 100,
    feeIn: 0.6,
    stop: 90,
    target: 120,
    clientOrderId: "adl-1",
    strategyVersion: "test",
    reasons: [],
    setupScore: 3,
  };
  assert.equal(unrealized(book, 110, 0.009), 9.01);
});

test("the daily sweep is 10 percent and does not repeat the same UTC day", () => {
  const opts = {
    record: true,
    destinationVerified: true,
    authorized: true,
    time: T0,
    source: "owner" as const,
  };
  let book = { ...createBook(1000), realizedNet: 100, cash: 1100 };
  const first = assessSettlement(book, DEFAULT_CONFIG, opts);
  assert.equal(first.decision.status, "RECORDED_PAPER");
  assert.equal(first.decision.paid, 10);
  assert.equal(first.decision.txSignature, null);
  assert.equal(first.book.cash, 1090);
  book = { ...first.book, realizedNet: 200, cash: 1190 };
  const sameDay = assessSettlement(book, DEFAULT_CONFIG, { ...opts, time: opts.time + 3600 });
  assert.equal(sameDay.decision.status, "WAITING_NEXT_DAY");
  assert.equal(sameDay.decision.paid, 0);
  assert.equal(sameDay.book.cash, 1190);
  assert.equal(sameDay.book.pendingPayout, 10);
  const nextDay = assessSettlement(sameDay.book, DEFAULT_CONFIG, { ...opts, time: opts.time + 86400 });
  assert.equal(nextDay.decision.paid, 10);
  assert.equal(nextDay.book.paidOut, 20);
  assert.equal(nextDay.book.cash, 1180);
});
