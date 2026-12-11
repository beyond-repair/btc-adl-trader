import { assertApprovedDestination } from "./address.ts";
import { analyzeAt, buildSnapshot, type Snapshot } from "./analyze.ts";
import { applyNews } from "./guide.ts";
import { buildScale } from "./build.ts";
import { roundTo } from "./indicators.ts";
import {
  APPROVED_SOLANA_USDC,
  DEFAULT_CONFIG,
  SOLANA_USDC_MINT,
  type Analysis,
  type BacktestReport,
  type Book,
  type Candle,
  type EngineConfig,
  type FoldReport,
  type LedgerEvent,
  type LocalOrder,
  type OpenPosition,
  type RemoteOrderView,
  type SettlementDecision,
  type StepOptions,
  type TradeRecord,
} from "./types.ts";

const GENESIS = "00000000";

export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function stable(value: Record<string, string | number | boolean | null>): string {
  const keys = Object.keys(value).sort();
  return keys.map((k) => `${k}:${String(value[k])}`).join("|");
}

export function dayKeyFromUnix(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 10);
}

export function createBook(capital: number, now = 0): Book {
  const key = now > 0 ? dayKeyFromUnix(now) : "1970-01-01";
  return {
    cash: roundTo(capital, 8),
    position: null,
    realizedNet: 0,
    feesPaid: 0,
    peakEquity: roundTo(capital, 8),
    dayKey: key,
    dayStartEquity: roundTo(capital, 8),
    halts: [],
    emergency: false,
    events: [],
    seenOrderIds: [],
    settlementWatermark: 0,
    pendingPayout: 0,
    paidOut: 0,
    settlementIds: [],
    lastSweepDay: "",
    closedTrades: 0,
    wins: 0,
  };
}

function equityOf(book: Book, price: number): number {
  return book.cash + (book.position?.qty ?? 0) * price;
}

function append(
  book: Book,
  time: number,
  type: string,
  source: LedgerEvent["source"],
  payload: LedgerEvent["payload"],
): Book {
  const prev = book.events.length > 0 ? book.events[book.events.length - 1]!.hash : GENESIS;
  const id = `${type}-${time}-${book.events.length}`;
  const event: LedgerEvent = {
    id,
    time,
    type,
    source,
    payload,
    prevHash: prev,
    hash: "",
  };
  event.hash = fnv1a(`${prev}|${id}|${time}|${type}|${stable(payload)}`);
  return { ...book, events: [...book.events, event] };
}

export function verifyChain(events: LedgerEvent[]): boolean {
  let prev = GENESIS;
  for (const event of events) {
    const expect = fnv1a(`${prev}|${event.id}|${event.time}|${event.type}|${stable(event.payload)}`);
    if (event.prevHash !== prev || event.hash !== expect) return false;
    prev = event.hash;
  }
  return true;
}

function withHalts(book: Book, price: number, time: number, config: EngineConfig, source: LedgerEvent["source"]): Book {
  let next = book;
  const key = dayKeyFromUnix(time);
  const eq = equityOf(next, price);
  if (key !== next.dayKey) {
    next = {
      ...next,
      dayKey: key,
      dayStartEquity: roundTo(eq, 8),
      halts: next.halts.filter((h) => h !== "DAILY_LOSS"),
    };
  }
  const dayLoss = next.dayStartEquity > 0 ? (next.dayStartEquity - eq) / next.dayStartEquity : 0;
  const peak = Math.max(next.peakEquity, eq);
  const dd = peak > 0 ? (peak - eq) / peak : 0;
  const halts = new Set(next.halts);
  const hadDaily = halts.has("DAILY_LOSS");
  const hadDd = halts.has("DRAWDOWN");
  if (dayLoss >= config.maxDailyLoss) halts.add("DAILY_LOSS");
  if (dd >= config.maxDrawdown) halts.add("DRAWDOWN");
  next = { ...next, peakEquity: roundTo(peak, 8), halts: [...halts] };
  if (!hadDaily && halts.has("DAILY_LOSS")) {
    next = append(next, time, "RISK_HALT", source, {
      code: "DAILY_LOSS",
      dayLoss: roundTo(dayLoss, 6),
      limit: config.maxDailyLoss,
    });
  }
  if (!hadDd && halts.has("DRAWDOWN")) {
    next = append(next, time, "RISK_HALT", source, {
      code: "DRAWDOWN",
      drawdown: roundTo(dd, 6),
      limit: config.maxDrawdown,
    });
  }
  return next;
}

export function clientOrderId(time: number, side: "BUY" | "SELL", price: number): string {
  return `adl-${time}-${side}-${Math.round(price * 100)}`;
}

export type SizeDecision =
  | {
      ok: true;
      qty: number;
      fill: number;
      stop: number;
      target: number;
      feeIn: number;
      rewardRisk: number;
    }
  | { ok: false; reason: string };

export function sizeEntry(
  book: Book,
  analysis: Analysis,
  config: EngineConfig,
): SizeDecision {
  if (!analysis.ready || analysis.atr == null) return { ok: false, reason: "No ATR" };
  const slip = config.slippageBps / 10_000;
  const fill = roundTo(analysis.price * (1 + slip), 2);
  const stopDist = Math.max(analysis.atr * config.atrMult, fill * 0.004);
  const stop = roundTo(fill - stopDist, 2);
  if (!(stop > 0) || !(fill > stop)) return { ok: false, reason: "Stop is not below entry" };
  const eq = equityOf(book, analysis.price);
  const scale = buildScale(book.realizedNet);
  const riskBudget = eq * config.riskPerTrade * scale;
  let qty = riskBudget / (fill - stop);
  const cap = (eq * config.maxPositionPct * scale) / fill;
  const room = book.cash - config.minCashBuffer;
  const affordable = room > 0 ? room / (fill * (1 + config.takerFee)) : 0;
  qty = Math.min(qty, cap, affordable);
  qty = roundTo(qty, 8);
  if (!(qty > 0) || qty * fill < config.minNotionalUsd) {
    return { ok: false, reason: "Size below minimum notional or cash buffer" };
  }
  const feeIn = roundTo(qty * fill * config.takerFee, 8);
  const riskAmt = (fill - stop) * qty + feeIn + stop * qty * config.takerFee;
  let target = roundTo(
    (config.minRewardRisk * riskAmt + fill * qty + feeIn) / (qty * (1 - config.takerFee)),
    2,
  );
  let reward = (target - fill) * qty - feeIn - target * qty * config.takerFee;
  let rewardRisk = riskAmt > 0 ? reward / riskAmt : 0;
  let guard = 0;
  while (rewardRisk + 1e-9 < config.minRewardRisk && guard < 8) {
    target = roundTo(target + 0.01, 2);
    reward = (target - fill) * qty - feeIn - target * qty * config.takerFee;
    rewardRisk = riskAmt > 0 ? reward / riskAmt : 0;
    guard += 1;
  }
  if (rewardRisk + 1e-9 < config.minRewardRisk) {
    return { ok: false, reason: "Post-fee reward-to-risk is below the minimum" };
  }
  if (book.position) return { ok: false, reason: "A position is already open" };
  if (book.halts.length > 0) return { ok: false, reason: `Halted: ${book.halts.join(",")}` };
  if (book.emergency) return { ok: false, reason: "Emergency shutdown" };
  return { ok: true, qty, fill, stop, target, feeIn, rewardRisk };
}

function closeAt(
  book: Book,
  exitPrice: number,
  time: number,
  reason: string,
  config: EngineConfig,
  source: LedgerEvent["source"],
): Book {
  const pos = book.position;
  if (!pos) return book;
  const px = roundTo(exitPrice, 2);
  const proceeds = px * pos.qty;
  const feeOut = roundTo(proceeds * config.takerFee, 8);
  const cost = pos.entryPrice * pos.qty;
  const pnl = roundTo(proceeds - feeOut - cost - pos.feeIn, 8);
  let next: Book = {
    ...book,
    cash: roundTo(book.cash + proceeds - feeOut, 8),
    position: null,
    realizedNet: roundTo(book.realizedNet + pnl, 8),
    feesPaid: roundTo(book.feesPaid + feeOut, 8),
    closedTrades: book.closedTrades + 1,
    wins: book.wins + (pnl > 0 ? 1 : 0),
  };
  const orderId = clientOrderId(time, "SELL", px);
  next = recordOrderCycle(next, time, "SELL", orderId, pos.qty, px, feeOut, source, reason);
  next = append(next, time, "POSITION_CLOSED", source, {
    positionId: pos.id,
    exit: px,
    qty: pos.qty,
    pnl,
    feeOut,
    reason,
    setupScore: pos.setupScore,
  });
  return next;
}

function recordOrderCycle(
  book: Book,
  time: number,
  side: "BUY" | "SELL",
  orderId: string,
  qty: number,
  price: number,
  fee: number,
  source: LedgerEvent["source"],
  reason: string,
): Book {
  if (book.seenOrderIds.includes(orderId)) {
    return append(book, time, "ORDER_REJECTED", source, {
      clientOrderId: orderId,
      reason: "duplicate client order id",
    });
  }
  let next = append(book, time, "ORDER_PROPOSED", source, { clientOrderId: orderId, side, reason });
  next = append(next, time, "ORDER_AUTHORIZED", source, {
    clientOrderId: orderId,
    side,
    authority: "paper-risk-engine",
  });
  next = append(next, time, "ORDER_SUBMITTED", source, { clientOrderId: orderId, side });
  const filled = markFilled(
    {
      clientOrderId: orderId,
      productId: "BTC-USD",
      side,
      status: "SUBMITTED",
      fill: null,
    },
    { price, qty, fee },
  );
  next = append(next, time, "ORDER_FILLED", source, {
    clientOrderId: orderId,
    side,
    price: filled.fill!.price,
    qty: filled.fill!.qty,
    fee: filled.fill!.fee,
  });
  return { ...next, seenOrderIds: [...next.seenOrderIds, orderId] };
}

export function markFilled(
  order: LocalOrder,
  fill: { price: number; qty: number; fee: number } | null,
): LocalOrder {
  if (!fill || !(fill.qty > 0) || !(fill.price > 0) || !Number.isFinite(fill.fee) || fill.fee < 0) {
    throw new Error("Refuse fill: price, size, and fee were not confirmed");
  }
  return { ...order, status: "FILLED", fill: { price: fill.price, qty: fill.qty, fee: fill.fee } };
}

export function buildOrderPayload(input: {
  side: "BUY" | "SELL";
  clientOrderId: string;
  quoteSize?: string;
  baseSize?: string;
}): Record<string, unknown> {
  if (input.side === "BUY" && !input.quoteSize) {
    throw new Error("BUY requires quote_size");
  }
  if (input.side === "SELL" && !input.baseSize) {
    throw new Error("SELL requires base_size");
  }
  const configuration =
    input.side === "BUY"
      ? { market_market_ioc: { quote_size: input.quoteSize } }
      : { market_market_ioc: { base_size: input.baseSize } };
  return {
    client_order_id: input.clientOrderId,
    product_id: "BTC-USD",
    side: input.side,
    order_configuration: configuration,
  };
}

export function reconcileRemote(order: LocalOrder, remote: RemoteOrderView | null): LocalOrder {
  if (!remote) return { ...order, status: order.status === "FILLED" ? "FILLED" : "SUBMITTED" };
  const status = remote.status.toUpperCase();
  if (status === "CANCELLED" || status === "CANCELED" || status === "EXPIRED") {
    return { ...order, status: "CANCELED", fill: null };
  }
  if (status === "FAILED" || status === "REJECTED") {
    return { ...order, status: "REJECTED", fill: null };
  }
  const size = remote.filledSize ?? 0;
  const price = remote.averagePrice ?? 0;
  if (status === "FILLED" || size > 0) {
    if (!(size > 0) || !(price > 0) || remote.fee == null || remote.fee < 0) {
      return { ...order, status: "SUBMITTED", fill: null };
    }
    return markFilled(order, { price, qty: size, fee: remote.fee });
  }
  return { ...order, status: "SUBMITTED", fill: null };
}

function openFrom(
  book: Book,
  analysis: Analysis,
  config: EngineConfig,
  source: LedgerEvent["source"],
): Book {
  const sized = sizeEntry(book, analysis, config);
  if (!sized.ok) {
    const last = book.events[book.events.length - 1];
    if (last?.type === "ENTRY_REJECTED" && last.payload.reason === sized.reason) return book;
    return append(book, analysis.time, "ENTRY_REJECTED", source, { reason: sized.reason });
  }
  const orderId = clientOrderId(analysis.time, "BUY", sized.fill);
  if (book.seenOrderIds.includes(orderId)) {
    return append(book, analysis.time, "ORDER_REJECTED", source, {
      clientOrderId: orderId,
      reason: "duplicate client order id",
    });
  }
  const position: OpenPosition = {
    id: `pos-${analysis.time}`,
    openedAt: analysis.time,
    qty: sized.qty,
    entryPrice: sized.fill,
    feeIn: sized.feeIn,
    stop: sized.stop,
    target: sized.target,
    clientOrderId: orderId,
    strategyVersion: config.strategyVersion,
    reasons: analysis.reasons.slice(0, 6),
    setupScore: analysis.setupScore,
  };
  let next: Book = {
    ...book,
    cash: roundTo(book.cash - sized.qty * sized.fill - sized.feeIn, 8),
    position,
    feesPaid: roundTo(book.feesPaid + sized.feeIn, 8),
  };
  next = recordOrderCycle(
    next,
    analysis.time,
    "BUY",
    orderId,
    sized.qty,
    sized.fill,
    sized.feeIn,
    source,
    analysis.freshTrigger ?? "entry",
  );
  next = append(next, analysis.time, "POSITION_OPENED", source, {
    positionId: position.id,
    qty: position.qty,
    entry: position.entryPrice,
    stop: position.stop,
    target: position.target,
    rewardRisk: roundTo(sized.rewardRisk, 4),
    setupScore: analysis.setupScore,
  });
  return next;
}

export function applyAnalysis(
  book: Book,
  analysis: Analysis,
  candle: Candle,
  config: EngineConfig,
  opts: StepOptions,
): Book {
  if (!verifyChain(book.events)) return book;
  let next = withHalts(book, candle.close, candle.time, config, opts.source);
  const openedAtStart = book.position;
  const slip = config.slippageBps / 10_000;
  if (next.position && opts.protect) {
    const pos = next.position;
    const stopHit = candle.low <= pos.stop;
    const targetHit = candle.high >= pos.target;
    if (stopHit) {
      const raw = candle.open < pos.stop ? Math.min(pos.stop, candle.open) : pos.stop;
      const exit = raw * (1 - slip);
      next = closeAt(next, exit, candle.time, "STOP", config, opts.source);
    } else if (targetHit) {
      next = closeAt(next, pos.target, candle.time, "TARGET", config, opts.source);
    } else if (analysis.action === "EXIT_LONG" || analysis.regime === "CRASH") {
      const why = analysis.regime === "CRASH" ? "CRASH" : analysis.reasons[0] ?? "EXIT";
      next = closeAt(next, candle.close * (1 - slip), candle.time, why, config, opts.source);
    }
  }
  if (openedAtStart && !next.position) return next;
  if (!next.position && opts.allowEntries && analysis.action === "ENTER_LONG") {
    if (next.emergency || next.halts.length > 0) {
      const reason = next.emergency ? "Emergency shutdown" : `Halted: ${next.halts.join(",")}`;
      const last = next.events[next.events.length - 1];
      if (last?.type === "ENTRY_REJECTED" && last.payload.reason === reason) return next;
      return append(next, candle.time, "ENTRY_REJECTED", opts.source, { reason });
    }
    return openFrom(next, analysis, config, opts.source);
  }
  return next;
}

export function stepCandle(
  book: Book,
  snap: Snapshot,
  index: number,
  config: EngineConfig,
  opts: StepOptions,
): Book {
  const analysis = applyNews(analyzeAt(snap, index), opts.newsShock === true, opts.newsNote ?? "News shock");
  return applyAnalysis(book, analysis, snap.candles[index]!, config, opts);
}

export function runSequence(
  candles: Candle[],
  config: EngineConfig,
  opts: StepOptions,
  from = 60,
): Book {
  const snap = buildSnapshot(candles);
  let book = createBook(config.startingCapital, candles[0]?.time ?? 0);
  for (let i = from; i < candles.length; i++) {
    book = stepCandle(book, snap, i, config, opts);
  }
  return book;
}

function foldStats(trades: TradeRecord[], name: string, from: number, to: number, equityPath: number[]): FoldReport {
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  let peak = equityPath[0] ?? 0;
  let maxDd = 0;
  for (const eq of equityPath) {
    peak = Math.max(peak, eq);
    if (peak > 0) maxDd = Math.max(maxDd, (peak - eq) / peak);
  }
  return {
    name,
    from,
    to,
    trades: trades.length,
    wins: wins.length,
    net: roundTo(trades.reduce((s, t) => s + t.pnl, 0), 2),
    fees: roundTo(trades.reduce((s, t) => s + t.fees, 0), 2),
    maxDrawdown: roundTo(maxDd, 4),
    profitFactor: grossLoss > 0 ? roundTo(grossWin / grossLoss, 3) : grossWin > 0 ? 999 : 0,
  };
}

export function runBacktest(candles: Candle[], config: EngineConfig = DEFAULT_CONFIG): BacktestReport {
  const warmup = 60;
  const snap = buildSnapshot(candles);
  const start = Math.min(warmup, Math.max(0, candles.length - 1));
  let book = createBook(config.startingCapital, candles[start]?.time ?? 0);
  const trades: TradeRecord[] = [];
  const path: number[] = [];
  let openFee = 0;
  for (let i = start; i < candles.length; i++) {
    const before = book.position;
    book = stepCandle(book, snap, i, config, {
      allowEntries: true,
      protect: true,
      source: "backtest",
    });
    path.push(equityOf(book, candles[i]!.close));
    if (!before && book.position) openFee = book.position.feeIn;
    if (before && !book.position) {
      const closed = book.events.filter((e) => e.type === "POSITION_CLOSED").at(-1);
      const pnl = Number(closed?.payload.pnl ?? 0);
      const feeOut = Number(closed?.payload.feeOut ?? 0);
      trades.push({
        openedAt: before.openedAt,
        closedAt: candles[i]!.time,
        entry: before.entryPrice,
        exit: Number(closed?.payload.exit ?? candles[i]!.close),
        qty: before.qty,
        pnl,
        fees: roundTo(openFee + feeOut, 8),
        reason: String(closed?.payload.reason ?? ""),
        setupScore: before.setupScore,
        fold: 0,
      });
    }
  }
  const usableFrom = start;
  const usableTo = candles.length - 1;
  const span = Math.max(1, usableTo - usableFrom);
  const cut = usableFrom + Math.floor(span * 0.7);
  const markFold = (t: TradeRecord) => {
    t.fold = t.closedAt <= (candles[cut]?.time ?? 0) ? 0 : 1;
  };
  trades.forEach(markFold);
  const foldCount = 3;
  const foldSize = Math.floor(span / foldCount);
  const folds: FoldReport[] = [];
  for (let f = 0; f < foldCount; f++) {
    const a = usableFrom + f * foldSize;
    const b = f === foldCount - 1 ? usableTo : usableFrom + (f + 1) * foldSize - 1;
    const fromT = candles[a]?.time ?? 0;
    const toT = candles[b]?.time ?? 0;
    const subset = trades.filter((t) => t.closedAt >= fromT && t.closedAt <= toT);
    folds.push(foldStats(subset, `Fold ${f + 1}`, fromT, toT, path.slice(a - start, b - start + 1)));
  }
  const inTrades = trades.filter((t) => t.fold === 0);
  const outTrades = trades.filter((t) => t.fold === 1);
  const calibration = [1, 2, 3, 4, 5].map((score) => {
    const rows = trades.filter((t) => t.setupScore === score);
    return { score, trades: rows.length, wins: rows.filter((t) => t.pnl > 0).length };
  });
  return {
    strategyVersion: config.strategyVersion,
    bars: candles.length,
    warmup,
    feeRate: config.takerFee,
    slippageBps: config.slippageBps,
    folds,
    inSample: foldStats(inTrades, "In-sample 70%", candles[usableFrom]?.time ?? 0, candles[cut]?.time ?? 0, path.slice(0, Math.max(1, cut - start))),
    outOfSample: foldStats(outTrades, "Out-of-sample 30%", candles[cut]?.time ?? 0, candles[usableTo]?.time ?? 0, path.slice(Math.max(0, cut - start))),
    trades,
    calibration,
    note: "Fixed rules. Fees and slippage are charged. Folds are evaluation windows, not optimized parameters. This is not a forecast and not a profit claim.",
  };
}

export function assessSettlement(
  book: Book,
  config: EngineConfig,
  opts: {
    record: boolean;
    destinationVerified: boolean;
    authorized: boolean;
    time: number;
    source: LedgerEvent["source"];
  },
): { book: Book; decision: SettlementDecision } {
  const check = assertApprovedDestination(
    APPROVED_SOLANA_USDC,
    "solana",
    "USDC",
    SOLANA_USDC_MINT,
  );
  const net = roundTo(book.realizedNet, 2);
  const empty = {
    cumulativeNet: net,
    increment: 0,
    share: 0,
    pending: book.pendingPayout,
    freeCash: roundTo(Math.max(0, book.cash - config.minCashBuffer), 2),
    paid: 0,
    destination: APPROVED_SOLANA_USDC,
    network: "solana" as const,
    asset: "USDC" as const,
    mint: SOLANA_USDC_MINT,
    txSignature: null,
  };
  if (!verifyChain(book.events)) {
    return {
      book,
      decision: {
        ...empty,
        status: "CHAIN_BROKEN",
        note: "The ledger hash chain does not check out. No payout was recorded.",
      },
    };
  }
  const increment = roundTo(net - book.settlementWatermark, 2);
  const share = increment > 0 ? roundTo(increment * config.payoutRatio, 2) : 0;
  const entitled = roundTo(Math.max(0, net) * config.payoutRatio - book.paidOut, 2);
  let pending = roundTo(Math.max(0, entitled), 2);
  let watermark = book.settlementWatermark;
  let next = book;
  const room = roundTo(net - book.paidOut, 2);
  if (net > watermark) watermark = net;
  if (pending > Math.max(0, room)) pending = roundTo(Math.max(0, room), 2);

  const base = {
    cumulativeNet: net,
    increment,
    share,
    pending,
    freeCash: roundTo(Math.max(0, book.cash - config.minCashBuffer), 2),
    paid: 0,
    destination: APPROVED_SOLANA_USDC,
    network: "solana" as const,
    asset: "USDC" as const,
    mint: SOLANA_USDC_MINT,
    txSignature: null,
  };

  if (!check.ok) {
    return {
      book,
      decision: { ...base, status: "BLOCKED_DESTINATION", note: check.reasons.join(" ") },
    };
  }

  const claw = pending < book.pendingPayout;
  if (claw) {
    next = { ...book, pendingPayout: pending };
    if (opts.record && pending !== book.pendingPayout) {
      next = append(next, opts.time, "PAYOUT_CLAWBACK", opts.source, {
        pending,
        realizedNet: net,
      });
    }
    return {
      book: next,
      decision: {
        ...base,
        pending,
        status: increment < 0 ? "LOSS_RECOVERY" : "CLAWED_BACK",
        note: "Losses are recovered before any new profit is distributable. Principal is not withdrawn.",
      },
    };
  }

  if (increment < 0 && pending <= book.pendingPayout) {
    return {
      book,
      decision: {
        ...base,
        status: "LOSS_RECOVERY",
        note: "Losses are recovered before any new profit is distributable. Principal is not withdrawn.",
      },
    };
  }

  if (increment <= 0 && pending <= 0) {
    return {
      book,
      decision: {
        ...base,
        status: "NO_PROFIT",
        note: "No new realized profit. Nothing is withdrawn.",
      },
    };
  }

  next = { ...book, pendingPayout: pending, settlementWatermark: watermark };

  if (!opts.destinationVerified) {
    return {
      book: opts.record ? next : book,
      decision: {
        ...base,
        status: "BLOCKED_DESTINATION",
        note: "Owner has not confirmed the Cash App Solana address.",
      },
    };
  }
  if (!opts.authorized) {
    return {
      book: opts.record ? next : book,
      decision: {
        ...base,
        status: "BLOCKED_AUTH",
        note: "Automated paper settlement is not authorized. Profit stays pending.",
      },
    };
  }
  if (!opts.record) {
    return {
      book,
      decision: {
        ...base,
        status: pending + share >= config.minWithdrawalUsd ? "ACCUMULATING" : "BELOW_MINIMUM",
        note: "Preview only. Ledger not updated.",
      },
    };
  }

  if (pending < config.minWithdrawalUsd) {
    const changed = pending !== book.pendingPayout || watermark !== book.settlementWatermark;
    if (changed) {
      next = append(next, opts.time, "PAYOUT_ACCRUED", opts.source, {
        pending,
        minimum: config.minWithdrawalUsd,
        destination: APPROVED_SOLANA_USDC,
        network: "solana",
        asset: "USDC",
      });
    }
    return {
      book: next,
      decision: {
        ...base,
        pending,
        status: "BELOW_MINIMUM",
        note: `Pending ${pending.toFixed(2)} is below the ${config.minWithdrawalUsd.toFixed(2)} minimum.`,
      },
    };
  }

  const free = roundTo(Math.max(0, next.cash - config.minCashBuffer), 2);
  if (free < config.minWithdrawalUsd) {
    const changed = pending !== book.pendingPayout || watermark !== book.settlementWatermark;
    if (changed) {
      next = append(next, opts.time, "PAYOUT_ACCRUED", opts.source, {
        pending,
        free,
        reason: "cash reserved",
      });
    }
    return {
      book: next,
      decision: {
        ...base,
        freeCash: free,
        status: "INSUFFICIENT_CASH",
        note: "Cash is reserved for the buffer or an open position.",
      },
    };
  }

  const pay = roundTo(Math.min(pending, free), 2);
  const sweepDay = dayKeyFromUnix(opts.time);
  if ((next.lastSweepDay ?? "") === sweepDay) {
    const changed = pending !== book.pendingPayout || watermark !== book.settlementWatermark;
    if (changed) {
      next = append({ ...next, pendingPayout: pending, settlementWatermark: watermark }, opts.time, "PAYOUT_ACCRUED", opts.source, {
        pending,
        sweepDay,
        reason: "one sweep per UTC day",
      });
    } else {
      next = { ...next, pendingPayout: pending, settlementWatermark: watermark };
    }
    return {
      book: next,
      decision: {
        ...base,
        pending,
        freeCash: free,
        status: "WAITING_NEXT_DAY",
        note: "A sweep was already marked today. The rest waits for the next UTC day. Nothing was sent.",
      },
    };
  }
  const id = `stl-${Math.round(watermark * 100)}-${Math.round(pay * 100)}-${next.paidOut.toFixed(2)}`;
  if (next.settlementIds.includes(id)) {
    return {
      book: next,
      decision: { ...base, status: "DUPLICATE", note: "This settlement id was already recorded." },
    };
  }
  next = {
    ...next,
    cash: roundTo(next.cash - pay, 8),
    pendingPayout: roundTo(pending - pay, 2),
    paidOut: roundTo(next.paidOut + pay, 2),
    settlementIds: [...next.settlementIds, id],
    lastSweepDay: sweepDay,
  };
  next = append(next, opts.time, "USDC_CONVERT", opts.source, {
    usd: pay,
    usdc: pay,
    rate: 1,
    note: "paper mark",
  });
  next = append(next, opts.time, "WITHDRAWAL_RECORDED", opts.source, {
    settlementId: id,
    amount: pay,
    asset: "USDC",
    network: "solana",
    destination: APPROVED_SOLANA_USDC,
    mint: SOLANA_USDC_MINT,
    txSignature: null,
    status: "PAPER_LEDGER_ONLY",
  });
  return {
    book: next,
    decision: {
      ...base,
      pending: next.pendingPayout,
      paid: pay,
      freeCash: roundTo(Math.max(0, next.cash - config.minCashBuffer), 2),
      status: "RECORDED_PAPER",
      note: "Paper ledger only. No Solana transaction was broadcast.",
    },
  };
}

export function setEmergency(book: Book, on: boolean, time: number): Book {
  if (!verifyChain(book.events)) return book;
  if (book.emergency === on) return book;
  const next = append(
    { ...book, emergency: on },
    time,
    on ? "EMERGENCY_ON" : "EMERGENCY_CLEARED",
    "owner",
    { emergency: on },
  );
  return next;
}

export function unrealized(book: Book, price: number, takerFee = 0): number {
  if (!book.position) return 0;
  const pos = book.position;
  const gross = (price - pos.entryPrice) * pos.qty;
  const exitFee = price * pos.qty * Math.max(0, takerFee);
  return roundTo(gross - exitFee, 2);
}

export function drawdown(book: Book, price: number): number {
  const eq = equityOf(book, price);
  const peak = Math.max(book.peakEquity, eq);
  if (peak <= 0) return 0;
  return (peak - eq) / peak;
}

export { equityOf };
