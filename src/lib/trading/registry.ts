/**
 * Experiment Registry — Gate 0 reconstruction of legacy strategies.
 *
 * All entries are Claim 0 historical sketches. None have demonstrated
 * positive net expectancy under realistic execution costs. None are
 * approved for live capital.
 *
 * Source: https://github.com/beyond-repair/{btc-trading,FortiTrade_Multi-Strategy,fantom_trading_bot_2}
 * Inspected: 2026-12-10
 */

export type ReconstructionStatus = "reconstructed" | "partial" | "stub-only" | "not-applicable";

export type StrategyRecord = {
  id: string;
  name: string;
  repository: string;
  sourcePath: string;
  description: string;
  inputs: string[];
  entryRules: string;
  exitRules: string;
  positionSizing: string;
  stopLoss: string;
  reconstructionStatus: ReconstructionStatus;
  tests: string;
  limitations: string[];
  performanceEvidence: "none" | "unverified" | "simulated-only";
  claimClassification: "Claim 0 — not claimed for profit or live execution";
};

export const EXPERIMENT_REGISTRY: readonly StrategyRecord[] = [
  {
    id: "btc-trading-kucoin-nn",
    name: "KuCoin / CSV NN+PPO sketch",
    repository: "beyond-repair/btc-trading",
    sourcePath: "kucoin btc.py",
    description:
      "Historical incomplete sketch attempting Keras dense network price prediction and Stable-Baselines3 PPO on a CSV. Missing numpy import. Network code only under __main__. No exchange client.",
    inputs: ["CSV Close series (expected btc_prices.csv; on-disk is BTC-USD.csv)"],
    entryRules: "None executable. Prediction and RL agent exist only as non-running main-block code.",
    exitRules: "None.",
    positionSizing: "None.",
    stopLoss: "None.",
    reconstructionStatus: "partial",
    tests: "tests/test_inventory.py (CSV row count only). No strategy tests.",
    limitations: [
      "Missing import (np).",
      "Expects absent filename.",
      "Prior credential removed from HEAD; remains in git history.",
      "No live path.",
      "No measured PnL.",
    ],
    performanceEvidence: "none",
    claimClassification: "Claim 0 — not claimed for profit or live execution",
  },
  {
    id: "fortitrade-elite-pine",
    name: "FortiTrade Elite multi-strategy (Pine)",
    repository: "beyond-repair/FortiTrade_Multi-Strategy",
    sourcePath: "pinescript/FortiTrade_Elite.pine",
    description:
      "TradingView strategy with dynamic RSI/BB scalping, EMA crossover trend, MACD reversal, fixed grid, crash protection, and hybrid fusion. Webhook to local FastAPI decision engine.",
    inputs: [
      "rsiLength, rsiOversold, rsiOverbought, bbLength, bbStdDev",
      "fastMALength, slowMALength",
      "gridLower, gridUpper, gridSpacing",
      "stopLossPerc, takeProfitPerc, atrMultiplierSL/TP",
      "externalSignal, externalSentiment",
    ],
    entryRules:
      "Regime-selected: scalp (RSI extreme + BB), trend (EMA cross), reversal (RSI + MACD cross), grid (price near grid level). Hybrid requires agreement when enabled.",
    exitRules: "ATR or fixed-% stop/take-profit on entry. Crash protection closes all.",
    positionSizing: "Inverse to volatility, capped at 10% equity.",
    stopLoss: "Dynamic ATR multiplier or fixed percent.",
    reconstructionStatus: "reconstructed",
    tests: "pytest covers decision rules, webhook, CSV paths. No Pine backtest results in repo.",
    limitations: [
      "Sandbox mode default.",
      "No exchange adapter.",
      "Grid bounds hardcoded.",
      "No walk-forward or cost-adjusted results published.",
      "External 'DeepSeek' path is stub.",
    ],
    performanceEvidence: "none",
    claimClassification: "Claim 0 — not claimed for profit or live execution",
  },
  {
    id: "fortitrade-rule-decision",
    name: "FortiTrade offline RSI rule engine",
    repository: "beyond-repair/FortiTrade_Multi-Strategy",
    sourcePath: "fortitrade/decision.py",
    description:
      "Deterministic BUY/SELL/HOLD from RSI extremes or incoming TradingView signal confirmation. Default path; transformers engine is reserved stub.",
    inputs: ["rsi (number)", "signal (BUY|SELL|HOLD)"],
    entryRules: "RSI < 30 → BUY; RSI > 70 → SELL; else confirm incoming signal against RSI bands; else HOLD.",
    exitRules: "None (decision only).",
    positionSizing: "None.",
    stopLoss: "None.",
    reconstructionStatus: "reconstructed",
    tests: "tests/test_decision.py",
    limitations: ["Heuristic only.", "No position or risk context.", "No costs."],
    performanceEvidence: "none",
    claimClassification: "Claim 0 — not claimed for profit or live execution",
  },
  {
    id: "fantom-trading-bot-2",
    name: "Fantom Trading Bot 2 strategy stubs",
    repository: "beyond-repair/fantom_trading_bot_2",
    sourcePath: "fantom 19.py",
    description:
      "2023-era sketch enumerating strategy names (TrendFollowing, Breakout, Swing, Scalping, FrontRunning, SandwichBot). All execute_* methods print and call placeholder helpers that return constants (0.0, True, False). No exchange, no tests.",
    inputs: ["None functional."],
    entryRules: "Placeholder only. FrontRunning and SandwichBot are unimplemented stubs and must not be treated as operational.",
    exitRules: "None.",
    positionSizing: "None.",
    stopLoss: "None.",
    reconstructionStatus: "stub-only",
    tests: "None.",
    limitations: [
      "Pure stubs.",
      "FrontRunning / SandwichBot names are unimplemented and not product features.",
      "No measured results.",
    ],
    performanceEvidence: "none",
    claimClassification: "Claim 0 — not claimed for profit or live execution",
  },
] as const;

export function getStrategy(id: string): StrategyRecord | undefined {
  return EXPERIMENT_REGISTRY.find((s) => s.id === id);
}

export const GATE_STATUS = {
  gate0_legacyReconstruction: "IN_PROGRESS — registry plus FortiTrade RSI paper port; no strategy approved",
  gate1_venueAdapters: "NOT_STARTED",
  gate2_statisticalAcceptance: "NOT_STARTED",
  gate3_fourWeekPaper: "NOT_STARTED",
  gate4_cappedLive: "NOT_AUTHORIZED",
  liveOrdersArmed: false,
  ownerAuthorizationRequired: true,
} as const;
