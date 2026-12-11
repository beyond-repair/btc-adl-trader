import type { Side } from "./types.ts";

const VALID = new Set<Side>(["BUY", "SELL", "HOLD"]);

function asFloat(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalize(value: unknown): Side | null {
  if (value == null) return null;
  const text = String(value).trim().toUpperCase();
  return VALID.has(text as Side) ? (text as Side) : null;
}

/** Port of FortiTrade `rule_based_decision` (Claim-0). One vote, not the book. */
export function fortitradeDecision(
  data: { rsi?: unknown; signal?: unknown } | null | undefined,
): Side {
  const payload = data ?? {};
  const rsi = asFloat(payload.rsi);
  const incoming = normalize(payload.signal);
  if (rsi != null) {
    if (rsi < 30) return "BUY";
    if (rsi > 70) return "SELL";
    if (incoming === "BUY" && rsi < 45) return "BUY";
    if (incoming === "SELL" && rsi > 55) return "SELL";
  }
  if (incoming === "BUY" || incoming === "SELL" || incoming === "HOLD") return incoming;
  return "HOLD";
}
