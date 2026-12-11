import type { Analysis, Regime } from "./types.ts";

export type Technique = "trend" | "range" | "stand_aside";

export type Headline = { title: string };

const SHOCK = /\b(hacked|exploit|insolvent|bankrupt|sec charges|withdrawals halted|trading halt)\b/i;

/** Pick one technique. Trend and range do not both trade the same bar. */
export function chooseTechnique(input: {
  regime: Regime;
  ready: boolean;
  setupScore: number;
  freshTrigger: string | null;
  rsi: number | null;
}): { technique: Technique; reason: string } {
  if (!input.ready || input.regime === "WARMUP") {
    return { technique: "stand_aside", reason: "Indicators are still warming up." };
  }
  if (input.regime === "CRASH" || input.regime === "HIGH_VOL" || input.regime === "TREND_DOWN") {
    return { technique: "stand_aside", reason: `${input.regime} does not take a new long.` };
  }
  const trigger = input.freshTrigger ?? "";
  if (
    input.regime === "TREND_UP" &&
    input.setupScore >= 3 &&
    input.rsi != null &&
    input.rsi < 60 &&
    /MACD|EMA|VWAP/.test(trigger)
  ) {
    return { technique: "trend", reason: `Trend technique: ${trigger}` };
  }
  if (input.regime === "RANGE" && input.rsi != null && input.rsi < 40 && /RSI|Support/.test(trigger)) {
    return { technique: "range", reason: `Range technique: ${trigger}` };
  }
  return { technique: "stand_aside", reason: "No technique fits this bar." };
}

export function parseRssTitles(xml: string): Headline[] {
  const out: Headline[] = [];
  const re = /<item\b[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi;
  for (const match of xml.matchAll(re)) {
    const title = decode(match[1] ?? "").replace(/\s+/g, " ").trim();
    if (title) out.push({ title: title.slice(0, 180) });
    if (out.length >= 12) break;
  }
  return out;
}

export function scoreNews(items: Headline[]): { shock: boolean; note: string } {
  const hits = items.filter((item) => SHOCK.test(item.title));
  if (hits.length > 0) {
    return { shock: true, note: hits[0]!.title };
  }
  if (items.length === 0) return { shock: false, note: "No headlines were read." };
  return { shock: false, note: "No shock wording in the latest headlines." };
}

/** News can only block a new long. It cannot create one, and it does not cancel an exit. */
export function applyNews(analysis: Analysis, shock: boolean, note: string): Analysis {
  if (!shock || analysis.action !== "ENTER_LONG") return analysis;
  return {
    ...analysis,
    action: "HOLD",
    technique: "stand_aside",
    reasons: [`News stand-aside: ${note}`, ...analysis.reasons],
  };
}

function decode(value: string): string {
  return value
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, '"')
    .replace(/&#39;/g, "'");
}
