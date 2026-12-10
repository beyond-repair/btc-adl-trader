import { entryTier } from "./fees.ts";
import { roundTo } from "./indicators.ts";
import { authorizeExecution, type RiskSnapshot } from "./risk.ts";
import { wilderRsi, rsiVote, type RsiVote, FORTITRADE_RSI_PERIOD } from "./rsi-rule.ts";
import type { Candle } from "./types.ts";
import { dayKeyFromUnix } from "./book.ts";

/**
 * Cost-aware FortiTrade RSI paper simulator.
 *
 * Signal is the close of bar t. The fill, if any, is the open of the next
 * valid bar. No close is filled on the bar that produced it.
 *
 * Spread is not in the source. Assumption: total spread equals slippageBps.
 * Bid = mid * (1 - bps/2), ask = mid * (1 + bps/2). Buys pay the ask,
 * sells hit the bid. Fee is the US entry taker rate unless overridden.
 */
export type RsiSimConfig = {
  startingCapital: number;
  takerFee: number;
  slippageBps: number;
  rsiPeriod: number;
  maxPositionPct: number;
  maxOrderNotional: number;
  maxPositionNotional: number;
  minNotionalUsd: number;
  maxDailyLoss: number;
  maxDrawdown: number;
  maxSignalAgeSec: number;
  systemHalted: boolean;
};

export const DEFAULT_RSI_SIM: RsiSimConfig = {
  startingCapital: 1000,
  takerFee: entryTier("US").taker,
  slippageBps: 5,
  rsiPeriod: FORTITRADE_RSI_PERIOD,
  maxPositionPct: 0.25,
  maxOrderNotional: 250,
  maxPositionNotional: 250,
  minNotionalUsd: 10,
  maxDailyLoss: 0.02,
  maxDrawdown: 0.05,
  maxSignalAgeSec: 7_200,
  systemHalted: false,
};

export type SimRow = {
  time: number;
  marketPrice: number | null;
  bid: number | null;
  ask: number | null;
  signal: RsiVote | null;
  signalTime: number | null;
  rsi: number | null;
  requestedSide: "BUY" | "SELL" | null;
  requestedQty: number | null;
  fillQty: number;
  fillPrice: number | null;
  fee: number;
  slippage: number;
  realizedPnl: number | null;
  positionQty: number;
  cash: number;
  partial: boolean;
  rejection: string | null;
};

export type RsiPosition = {
  qty: number;
  avgPrice: number;
  cost: number;
  openedAt: number;
};

type Pending = { signalTime: number; vote: RsiVote; rsi: number | null };

export type RsiSimState = {
  config: RsiSimConfig;
  cash: number;
  position: RsiPosition | null;
  realized: number;
  fees: number;
  peakEquity: number;
  dayKey: string;
  dayStartEquity: number;
  closes: number[];
  times: number[];
  lastTime: number | null;
  pending: Pending | null;
  seenSignals: number[];
  rows: SimRow[];
  equity: { time: number; equity: number; positionQty: number }[];
};

export type SimSummary = {
  label: string;
  bars: number;
  tradeCount: number;
  netExpectancy: number | null;
  profitFactor: number | null;
  sharpePerBar: number | null;
  sharpeAnnualized: number | null;
  sortinoPerBar: number | null;
  maxDrawdown: number | null;
  winRate: number | null;
  exposure: number | null;
  turnover: number | null;
  totalFees: number;
  realizedPnl: number;
  note: string;
};

function emptyState(config: RsiSimConfig, now = 0): RsiSimState {
  const cash = roundTo(config.startingCapital, 8);
  return {
    config,
    cash,
    position: null,
    realized: 0,
    fees: 0,
    peakEquity: cash,
    dayKey: now > 0 ? dayKeyFromUnix(now) : "1970-01-01",
    dayStartEquity: cash,
    closes: [],
    times: [],
    lastTime: null,
    pending: null,
    seenSignals: [],
    rows: [],
    equity: [],
  };
}

export function candleProblems(candle: Candle, previousTime: number | null): string | null {
  const nums = [candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume];
  if (nums.some((n) => !Number.isFinite(n))) return "missing or non-finite candle field";
  if (candle.high < candle.low) return "invalid candle: high below low";
  if (candle.high < candle.open || candle.high < candle.close) return "invalid candle: high below open or close";
  if (candle.low > candle.open || candle.low > candle.close) return "invalid candle: low above open or close";
  if (candle.volume < 0) return "invalid candle: negative volume";
  if (previousTime != null && candle.time <= previousTime) return "invalid candle: time did not advance";
  return null;
}

function quote(mid: number, bps: number): { bid: number; ask: number } {
  const half = bps / 2 / 10_000;
  return {
    bid: roundTo(mid * (1 - half), 8),
    ask: roundTo(mid * (1 + half), 8),
  };
}

function markEquity(state: RsiSimState, mark: number): number {
  return roundTo(state.cash + (state.position?.qty ?? 0) * mark, 8);
}

function lossFractions(state: RsiSimState, mark: number): { dailyLoss: number; drawdown: number; equity: number } {
  const equity = markEquity(state, mark);
  const dailyLoss = state.dayStartEquity > 0 ? Math.max(0, (state.dayStartEquity - equity) / state.dayStartEquity) : 0;
  const peak = Math.max(state.peakEquity, equity);
  const drawdown = peak > 0 ? (peak - equity) / peak : 0;
  return { dailyLoss, drawdown, equity };
}

function paperSnapshot(
  state: RsiSimState,
  orderNotional: number,
  positionNotional: number,
  ageMs: number,
  duplicate: boolean,
  dailyLoss: number,
  drawdown: number,
): RiskSnapshot {
  const cfg = state.config;
  return {
    positionNotional,
    maxPositionNotional: cfg.maxPositionNotional,
    orderNotional,
    maxOrderNotional: cfg.maxOrderNotional,
    availableBalance: roundTo(state.cash, 8),
    dailyLoss,
    maxDailyLoss: cfg.maxDailyLoss,
    drawdown,
    maxDrawdown: cfg.maxDrawdown,
    marketDataAgeMs: ageMs,
    maxMarketDataAgeMs: cfg.maxSignalAgeSec * 1000,
    duplicate,
    systemHalted: cfg.systemHalted,
    gatesPassed: false,
    ownerAuthorized: false,
  };
}

function pushRow(state: RsiSimState, row: SimRow): RsiSimState {
  return { ...state, rows: [...state.rows, row] };
}

function executePending(state: RsiSimState, bar: Candle): RsiSimState {
  const pending = state.pending;
  if (!pending) return state;
  const mid = bar.open;
  const { bid, ask } = quote(mid, state.config.slippageBps);
  const ageMs = Math.max(0, (bar.time - pending.signalTime) * 1000);
  const duplicate = state.seenSignals.includes(pending.signalTime);
  const marked = lossFractions(state, mid);
  let next: RsiSimState = {
    ...state,
    pending: null,
    seenSignals: duplicate ? state.seenSignals : [...state.seenSignals, pending.signalTime],
    peakEquity: roundTo(Math.max(state.peakEquity, marked.equity), 8),
  };
  const base = {
    time: bar.time,
    marketPrice: mid,
    bid,
    ask,
    signal: pending.vote,
    signalTime: pending.signalTime,
    rsi: pending.rsi,
    fee: 0,
    slippage: 0,
    realizedPnl: null as number | null,
    partial: false,
    cash: next.cash,
    positionQty: next.position?.qty ?? 0,
  };

  if (duplicate && pending.vote !== "NEUTRAL") {
    return pushRow(next, {
      ...base,
      requestedSide: pending.vote,
      requestedQty: null,
      fillQty: 0,
      fillPrice: null,
      rejection: "duplicate execution",
    });
  }

  if (ageMs > next.config.maxSignalAgeSec * 1000) {
    return pushRow(next, {
      ...base,
      requestedSide: pending.vote === "NEUTRAL" ? null : pending.vote,
      requestedQty: null,
      fillQty: 0,
      fillPrice: null,
      rejection: "stale market data",
    });
  }

  if (pending.vote === "NEUTRAL") {
    return pushRow(next, { ...base, requestedSide: null, requestedQty: null, fillQty: 0, fillPrice: null, rejection: null });
  }

  const reducing = pending.vote === "SELL" && next.position != null;
  if (pending.vote === "SELL" && !next.position) {
    return pushRow(next, {
      ...base,
      requestedSide: "SELL",
      requestedQty: 0,
      fillQty: 0,
      fillPrice: null,
      rejection: "long-only: SELL vote while flat is not a short",
    });
  }
  if (pending.vote === "BUY" && next.position) {
    return pushRow(next, {
      ...base,
      requestedSide: "BUY",
      requestedQty: 0,
      fillQty: 0,
      fillPrice: null,
      rejection: "position already open",
    });
  }

  if (reducing && next.position) {
    const pos = next.position;
    const requestedQty = pos.qty;
    let fillQty = requestedQty;
    const requestedNotional = roundTo(requestedQty * bid, 8);
    let orderNotional = requestedNotional;
    if (orderNotional > next.config.maxOrderNotional) {
      fillQty = roundTo(next.config.maxOrderNotional / bid, 8);
      orderNotional = roundTo(fillQty * bid, 8);
    }
    const decision = authorizeExecution(
      paperSnapshot(next, orderNotional, 0, ageMs, duplicate, 0, 0),
      "paper",
      "reduce",
    );
    if (!decision.allowed || !(fillQty > 0)) {
      return pushRow(next, {
        ...base,
        requestedSide: "SELL",
        requestedQty,
        fillQty: 0,
        fillPrice: null,
        rejection: decision.reasons[0] ?? "rejected",
      });
    }
    const fee = roundTo(fillQty * bid * next.config.takerFee, 8);
    const fraction = fillQty / pos.qty;
    const costOut = roundTo(pos.cost * fraction, 8);
    const proceeds = roundTo(fillQty * bid - fee, 8);
    const pnl = roundTo(proceeds - costOut, 8);
    const qtyLeft = roundTo(pos.qty - fillQty, 8);
    next = {
      ...next,
      cash: roundTo(next.cash + proceeds, 8),
      fees: roundTo(next.fees + fee, 8),
      realized: roundTo(next.realized + pnl, 8),
      position: qtyLeft > 1e-10 ? { ...pos, qty: qtyLeft, cost: roundTo(pos.cost - costOut, 8) } : null,
    };
    return pushRow(next, {
      ...base,
      requestedSide: "SELL",
      requestedQty,
      fillQty,
      fillPrice: bid,
      fee,
      slippage: roundTo(Math.abs(bid - mid) * fillQty, 8),
      realizedPnl: pnl,
      partial: fillQty + 1e-10 < requestedQty,
      positionQty: next.position?.qty ?? 0,
      cash: next.cash,
      rejection: null,
    });
  }

  const equity = marked.equity;
  const targetNotional = Math.min(next.config.maxOrderNotional, equity * next.config.maxPositionPct);
  const requestedQty = roundTo(targetNotional / ask, 8);
  const room = next.cash;
  const affordable = room > 0 ? roundTo(room / (ask * (1 + next.config.takerFee)), 8) : 0;
  let fillQty = Math.min(requestedQty, affordable);
  const notionalCap = Math.min(next.config.maxOrderNotional, next.config.maxPositionNotional);
  if (fillQty * ask > notionalCap) fillQty = Math.floor((notionalCap / ask) * 1e8) / 1e8;
  if (!(fillQty > 0) || fillQty * ask < next.config.minNotionalUsd) {
    return pushRow(next, {
      ...base,
      requestedSide: "BUY",
      requestedQty,
      fillQty: 0,
      fillPrice: null,
      rejection: "insufficient balance",
    });
  }
  const orderNotional = roundTo(fillQty * ask, 8);
  const decision = authorizeExecution(
    paperSnapshot(next, orderNotional, 0, ageMs, duplicate, marked.dailyLoss, marked.drawdown),
    "paper",
    "increase",
  );
  if (!decision.allowed) {
    return pushRow(next, {
      ...base,
      requestedSide: "BUY",
      requestedQty,
      fillQty: 0,
      fillPrice: null,
      rejection: decision.reasons[0] ?? "rejected",
    });
  }
  const fee = roundTo(fillQty * ask * next.config.takerFee, 8);
  const cost = roundTo(fillQty * ask + fee, 8);
  next = {
    ...next,
    cash: roundTo(next.cash - cost, 8),
    fees: roundTo(next.fees + fee, 8),
    position: { qty: fillQty, avgPrice: ask, cost, openedAt: bar.time },
  };
  return pushRow(next, {
    ...base,
    requestedSide: "BUY",
    requestedQty,
    fillQty,
    fillPrice: ask,
    fee,
    slippage: roundTo(Math.abs(ask - mid) * fillQty, 8),
    partial: fillQty + 1e-10 < requestedQty,
    positionQty: fillQty,
    cash: next.cash,
    rejection: null,
  });
}

export function stepRsi(state: RsiSimState, candle: Candle): RsiSimState {
  const problem = candleProblems(candle, state.lastTime);
  if (problem) {
    return pushRow(
      { ...state, pending: null },
      {
        time: Number.isFinite(candle.time) ? candle.time : state.lastTime ?? 0,
        marketPrice: null,
        bid: null,
        ask: null,
        signal: null,
        signalTime: state.pending?.signalTime ?? null,
        rsi: null,
        requestedSide: state.pending?.vote === "NEUTRAL" ? null : state.pending?.vote ?? null,
        requestedQty: null,
        fillQty: 0,
        fillPrice: null,
        fee: 0,
        slippage: 0,
        realizedPnl: null,
        positionQty: state.position?.qty ?? 0,
        cash: state.cash,
        partial: false,
        rejection: problem,
      },
    );
  }

  let next = executePending(state, candle);
  const closes = [...next.closes, candle.close];
  const rsi = wilderRsi(closes, next.config.rsiPeriod).at(-1) ?? null;
  const vote = rsiVote(rsi);
  const key = dayKeyFromUnix(candle.time);
  const equity = markEquity(next, candle.close);
  const peak = Math.max(next.peakEquity, equity);
  const dayStart = key === next.dayKey ? next.dayStartEquity : equity;
  next = {
    ...next,
    closes,
    times: [...next.times, candle.time],
    lastTime: candle.time,
    pending: { signalTime: candle.time, vote, rsi },
    dayKey: key,
    dayStartEquity: roundTo(dayStart, 8),
    peakEquity: roundTo(peak, 8),
    equity: [...next.equity, { time: candle.time, equity, positionQty: next.position?.qty ?? 0 }],
  };
  return next;
}

export function finishRsi(state: RsiSimState): RsiSimState {
  if (!state.pending) return state;
  return pushRow(
    { ...state, pending: null },
    {
      time: state.pending.signalTime,
      marketPrice: null,
      bid: null,
      ask: null,
      signal: state.pending.vote,
      signalTime: state.pending.signalTime,
      rsi: state.pending.rsi,
      requestedSide: state.pending.vote === "NEUTRAL" ? null : state.pending.vote,
      requestedQty: null,
      fillQty: 0,
      fillPrice: null,
      fee: 0,
      slippage: 0,
      realizedPnl: null,
      positionQty: state.position?.qty ?? 0,
      cash: state.cash,
      partial: false,
      rejection: "no subsequent bar; fill was not fabricated",
    },
  );
}

export function runRsiOpen(candles: readonly Candle[], config: RsiSimConfig = DEFAULT_RSI_SIM): RsiSimState {
  let state = emptyState(config, candles[0]?.time ?? 0);
  for (const candle of candles) state = stepRsi(state, candle);
  return state;
}

export function runRsi(candles: readonly Candle[], config: RsiSimConfig = DEFAULT_RSI_SIM): RsiSimState {
  return finishRsi(runRsiOpen(candles, config));
}

export function continueRsi(state: RsiSimState, candles: readonly Candle[]): RsiSimState {
  let next = state;
  for (const candle of candles) next = stepRsi(next, candle);
  return next;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = mean(values)!;
  const v = values.reduce((s, x) => s + (x - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(v);
}

export function summarizeRsi(state: RsiSimState, label: string): SimSummary {
  const pnls = state.rows.map((row) => row.realizedPnl).filter((n): n is number => n != null);
  const wins = pnls.filter((n) => n > 0);
  const losses = pnls.filter((n) => n < 0);
  const grossWin = wins.reduce((s, n) => s + n, 0);
  const grossLoss = Math.abs(losses.reduce((s, n) => s + n, 0));
  const returns: number[] = [];
  for (let i = 1; i < state.equity.length; i++) {
    const prev = state.equity[i - 1]!.equity;
    if (prev > 0) returns.push(state.equity[i]!.equity / prev - 1);
  }
  const avg = mean(returns);
  const sd = stdev(returns);
  const downside = returns.map((r) => Math.min(r, 0));
  const downDev = downside.length > 1 ? Math.sqrt(downside.reduce((s, r) => s + r * r, 0) / (downside.length - 1)) : null;
  let barsPerYear: number | null = null;
  if (state.times.length >= 2) {
    const gaps: number[] = [];
    for (let i = 1; i < state.times.length; i++) gaps.push(state.times[i]! - state.times[i - 1]!);
    gaps.sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)]!;
    if (median > 0) barsPerYear = (365 * 24 * 3600) / median;
  }
  let peak = state.config.startingCapital;
  let maxDd = 0;
  for (const point of state.equity) {
    peak = Math.max(peak, point.equity);
    if (peak > 0) maxDd = Math.max(maxDd, (peak - point.equity) / peak);
  }
  const inPos = state.equity.filter((point) => point.positionQty > 0).length;
  const notionals = state.rows.filter((row) => row.fillQty > 0 && row.fillPrice != null).map((row) => row.fillQty * row.fillPrice!);
  const avgEquity = mean(state.equity.map((point) => point.equity));
  return {
    label,
    bars: state.equity.length,
    tradeCount: pnls.length,
    netExpectancy: pnls.length > 0 ? pnls.reduce((s, n) => s + n, 0) / pnls.length : null,
    profitFactor: pnls.length === 0 || grossLoss === 0 ? null : grossWin / grossLoss,
    sharpePerBar: avg == null || sd == null || sd === 0 ? null : avg / sd,
    sharpeAnnualized:
      avg == null || sd == null || sd === 0 || barsPerYear == null ? null : (avg / sd) * Math.sqrt(barsPerYear),
    sortinoPerBar: avg == null || downDev == null || downDev === 0 ? null : avg / downDev,
    maxDrawdown: state.equity.length > 0 ? maxDd : null,
    winRate: pnls.length > 0 ? wins.length / pnls.length : null,
    exposure: state.equity.length > 0 ? inPos / state.equity.length : null,
    turnover: avgEquity != null && avgEquity > 0 ? notionals.reduce((s, n) => s + n, 0) / avgEquity : null,
    totalFees: state.fees,
    realizedPnl: state.realized,
    note: "Descriptive paper simulation only. Not verified profitability and not a live result.",
  };
}

export type SplitReport = {
  train: SimSummary;
  validation: SimSummary;
  outOfSample: SimSummary;
  note: string;
};

/** Chronological 60/20/20. Each slice starts flat. Parameters are not fit. */
export function splitRsi(candles: readonly Candle[], config: RsiSimConfig = DEFAULT_RSI_SIM): SplitReport {
  const n = candles.length;
  const a = Math.floor(n * 0.6);
  const b = Math.floor(n * 0.8);
  return {
    train: summarizeRsi(runRsi(candles.slice(0, a), config), "train"),
    validation: summarizeRsi(runRsi(candles.slice(a, b), config), "validation"),
    outOfSample: summarizeRsi(runRsi(candles.slice(b), config), "out-of-sample"),
    note: "Fixed parameters. Slices are independent and chronological. A positive sample is not acceptance.",
  };
}
