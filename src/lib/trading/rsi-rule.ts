import { rsiSeries } from "./indicators.ts";

/**
 * FortiTrade RSI vote, M5 port.
 *
 * Source: beyond-repair/FortiTrade_Multi-Strategy `fortitrade/decision.py`
 * (`rule_based_decision`) and Pine `rsiOversold`/`rsiOverbought` defaults.
 *
 * Exact vote semantics used here:
 * - RSI < 30 → BUY
 * - RSI > 70 → SELL
 * - otherwise, including exactly 30 and exactly 70 → NEUTRAL
 *
 * A vote is not an order. The paper adapter decides whether a vote becomes
 * a simulated fill.
 *
 * Ambiguities, recorded rather than invented:
 * - `decision.py` also confirms an incoming TradingView signal when
 *   30 ≤ RSI < 45 (BUY) or 55 < RSI ≤ 70 (SELL), and otherwise echoes the
 *   incoming signal. That path can turn a non-extreme RSI into BUY/SELL.
 *   M5's standalone rule does not. `fortitradeDecision` still implements the
 *   archived confirmation path for the multi-vote desk.
 * - Pine uses `ta.rsi` (Wilder) with default length 14, but the executable
 *   Pine conditions also require Bollinger position, EMA crosses, or a
 *   regime switch. Those filters are not part of this vote.
 * - Pine can open shorts. This desk's paper adapter is long-only; a SELL
 *   vote while flat is persisted and rejected, not filled as a short.
 * - Neither source publishes a spread, fee, or fill timestamp. Costs are
 *   the desk's US taker schedule plus an explicit slippage assumption.
 */
export const FORTITRADE_RSI_PERIOD = 14;
export const FORTITRADE_RSI_BUY_BELOW = 30;
export const FORTITRADE_RSI_SELL_ABOVE = 70;

export type RsiVote = "BUY" | "SELL" | "NEUTRAL";

export function rsiVote(rsi: number | null | undefined): RsiVote {
  if (rsi == null || !Number.isFinite(rsi)) return "NEUTRAL";
  if (rsi < FORTITRADE_RSI_BUY_BELOW) return "BUY";
  if (rsi > FORTITRADE_RSI_SELL_ABOVE) return "SELL";
  return "NEUTRAL";
}

/** Wilder RSI. Null until `period` changes exist. Does not read future closes. */
export function wilderRsi(closes: readonly number[], period = FORTITRADE_RSI_PERIOD): (number | null)[] {
  return rsiSeries([...closes], period);
}
