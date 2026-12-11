import { entryTier } from "./fees.ts";

export const STRATEGY_VERSION = "adl-btc-1.1.0";

export const APPROVED_SOLANA_USDC =
  "9dgmpqcPC9iRRiJvEc2i8AHKoMkiM8fosH4muuRETegY";

export const SOLANA_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type Side = "BUY" | "SELL" | "HOLD";

export type Regime =
  | "WARMUP"
  | "TREND_UP"
  | "TREND_DOWN"
  | "RANGE"
  | "HIGH_VOL"
  | "CRASH";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type EngineConfig = {
  strategyVersion: string;
  startingCapital: number;
  riskPerTrade: number;
  maxDailyLoss: number;
  maxDrawdown: number;
  maxConcurrent: number;
  minRewardRisk: number;
  maxPositionPct: number;
  takerFee: number;
  slippageBps: number;
  atrMult: number;
  payoutRatio: number;
  minWithdrawalUsd: number;
  minCashBuffer: number;
  minNotionalUsd: number;
};

export const DEFAULT_CONFIG: EngineConfig = {
  strategyVersion: STRATEGY_VERSION,
  startingCapital: 1000,
  riskPerTrade: 0.005,
  maxDailyLoss: 0.02,
  maxDrawdown: 0.05,
  maxConcurrent: 1,
  minRewardRisk: 1.5,
  maxPositionPct: 0.25,
  takerFee: entryTier("US").taker,
  slippageBps: 5,
  atrMult: 1.5,
  payoutRatio: 0.1,
  minWithdrawalUsd: 10,
  minCashBuffer: 25,
  minNotionalUsd: 10,
};

export type Vote = {
  id: string;
  name: string;
  side: Side;
  note: string;
};

export type MacdPoint = {
  macd: number;
  signal: number;
  hist: number;
};

export type Analysis = {
  index: number;
  time: number;
  ready: boolean;
  price: number;
  rsi: number | null;
  macd: MacdPoint | null;
  prevHist: number | null;
  emaFast: number | null;
  emaSlow: number | null;
  prevEmaFast: number | null;
  prevEmaSlow: number | null;
  vwap: number | null;
  prevClose: number | null;
  prevVwap: number | null;
  atr: number | null;
  volumeRatio: number | null;
  support: number | null;
  resistance: number | null;
  regime: Regime;
  votes: Vote[];
  setupScore: number;
  setupParts: string[];
  freshTrigger: string | null;
  technique: "trend" | "range" | "stand_aside";
  action: "ENTER_LONG" | "EXIT_LONG" | "HOLD";
  reasons: string[];
  conflicts: string[];
};

export type OpenPosition = {
  id: string;
  openedAt: number;
  qty: number;
  entryPrice: number;
  feeIn: number;
  stop: number;
  target: number;
  clientOrderId: string;
  strategyVersion: string;
  reasons: string[];
  setupScore: number;
};

export type LedgerEvent = {
  id: string;
  time: number;
  type: string;
  source: "live" | "replay" | "backtest" | "owner";
  payload: Record<string, string | number | boolean | null>;
  prevHash: string;
  hash: string;
};

export type Book = {
  cash: number;
  position: OpenPosition | null;
  realizedNet: number;
  feesPaid: number;
  peakEquity: number;
  dayKey: string;
  dayStartEquity: number;
  halts: string[];
  emergency: boolean;
  events: LedgerEvent[];
  seenOrderIds: string[];
  settlementWatermark: number;
  pendingPayout: number;
  paidOut: number;
  settlementIds: string[];
  lastSweepDay: string;
  closedTrades: number;
  wins: number;
};

export type StepOptions = {
  allowEntries: boolean;
  protect: boolean;
  source: LedgerEvent["source"];
  newsShock?: boolean;
  newsNote?: string;
};

export type SettlementStatus =
  | "NO_PROFIT"
  | "LOSS_RECOVERY"
  | "ACCUMULATING"
  | "BELOW_MINIMUM"
  | "INSUFFICIENT_CASH"
  | "BLOCKED_DESTINATION"
  | "BLOCKED_AUTH"
  | "RECORDED_PAPER"
  | "DUPLICATE"
  | "CLAWED_BACK"
  | "WAITING_NEXT_DAY"
  | "CHAIN_BROKEN";

export type SettlementDecision = {
  status: SettlementStatus;
  cumulativeNet: number;
  increment: number;
  share: number;
  pending: number;
  freeCash: number;
  paid: number;
  destination: string;
  network: "solana";
  asset: "USDC";
  mint: string;
  txSignature: null;
  note: string;
};

export type TradeRecord = {
  openedAt: number;
  closedAt: number;
  entry: number;
  exit: number;
  qty: number;
  pnl: number;
  fees: number;
  reason: string;
  setupScore: number;
  fold: number;
};

export type FoldReport = {
  name: string;
  from: number;
  to: number;
  trades: number;
  wins: number;
  net: number;
  fees: number;
  maxDrawdown: number;
  profitFactor: number;
};

export type BacktestReport = {
  strategyVersion: string;
  bars: number;
  warmup: number;
  feeRate: number;
  slippageBps: number;
  folds: FoldReport[];
  inSample: FoldReport;
  outOfSample: FoldReport;
  trades: TradeRecord[];
  calibration: { score: number; trades: number; wins: number }[];
  note: string;
};

export type RemoteOrderView = {
  status: string;
  filledSize?: number | null;
  averagePrice?: number | null;
  fee?: number | null;
};

export type LocalOrder = {
  clientOrderId: string;
  productId: "BTC-USD";
  side: "BUY" | "SELL";
  status:
    | "PROPOSED"
    | "AUTHORIZED"
    | "SUBMITTED"
    | "FILLED"
    | "REJECTED"
    | "CANCELED";
  requestedQuote?: number;
  requestedBase?: number;
  fill: { price: number; qty: number; fee: number } | null;
};
