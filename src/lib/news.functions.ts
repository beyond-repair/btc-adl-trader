import { createServerFn } from "@tanstack/react-start";
import { mkdir, writeFile } from "node:fs/promises";
import { analyzeAt, buildSnapshot } from "./trading/analyze.ts";
import { applyNews, parseRssTitles, scoreNews } from "./trading/guide.ts";
import type { Candle } from "./trading/types.ts";

const NEWS_URL = "https://www.coindesk.com/arc/outboundfeeds/rss/";

export type GuideState = {
  checkedAt: string;
  shock: boolean;
  note: string;
  headlines: string[];
  technique: "trend" | "range" | "stand_aside";
  action: "ENTER_LONG" | "EXIT_LONG" | "HOLD";
  reason: string;
  plaidConfigured: boolean;
  ordersArmed: false;
};

async function readHeadlines(): Promise<string[]> {
  const res = await fetch(NEWS_URL, {
    headers: { accept: "application/rss+xml, application/xml, text/xml", "user-agent": "adl-btc-trader" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`News returned ${res.status}`);
  return parseRssTitles(await res.text()).map((item) => item.title);
}

function parseCandles(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return [];
  const out: Candle[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [time, low, high, open, close, volume] = row.map(Number);
    if (time > 0 && close > 0 && high >= low) out.push({ time, open, high, low, close, volume });
  }
  const seen = new Set<number>();
  return out.filter((c) => (seen.has(c.time) ? false : (seen.add(c.time), true))).sort((a, b) => a.time - b.time);
}

export const fetchGuide = createServerFn({ method: "GET" }).handler(async (): Promise<GuideState> => {
  const checkedAt = new Date().toISOString();
  const plaidConfigured = Boolean(process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim());
  let headlines: string[] = [];
  let note = "News could not be read.";
  let shock = false;
  try {
    headlines = await readHeadlines();
    const scored = scoreNews(headlines.map((title) => ({ title })));
    shock = scored.shock;
    note = scored.note;
  } catch {
    note = "News could not be read.";
  }
  let technique: GuideState["technique"] = "stand_aside";
  let action: GuideState["action"] = "HOLD";
  let reason = note;
  try {
    const res = await fetch("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600", {
      headers: { accept: "application/json", "user-agent": "adl-btc-trader" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const now = Math.floor(Date.now() / 1000);
      const candles = parseCandles(await res.json()).filter((c) => now - c.time >= 3600);
      if (candles.length > 61) {
        const snap = buildSnapshot(candles);
        const guided = applyNews(analyzeAt(snap, candles.length - 1), shock, note);
        technique = guided.technique;
        action = guided.action;
        reason = guided.reasons[0] ?? note;
      }
    }
  } catch {
    reason = note;
  }
  const state: GuideState = {
    checkedAt,
    shock,
    note,
    headlines: headlines.slice(0, 5),
    technique,
    action,
    reason,
    plaidConfigured,
    ordersArmed: false,
  };
  try {
    await mkdir("data", { recursive: true });
    await writeFile("data/guide-state.json", JSON.stringify(state));
  } catch {
    // The decision is still returned. The file is only a record for a closed page.
  }
  return state;
});
