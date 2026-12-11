import { createServerFn } from "@tanstack/react-start";
import type { Candle } from "./trading/types.ts";
import { buildHookRequest, inspectWebhookUrl, isPrivateAddress, sanitizeEvent, type HookEvent } from "./trading/webhooks.ts";

function parseCandles(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return [];
  const rows: Candle[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const time = Number(row[0]);
    const low = Number(row[1]);
    const high = Number(row[2]);
    const open = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (![time, low, high, open, close, volume].every(Number.isFinite)) continue;
    if (high < low || close <= 0) continue;
    rows.push({ time, open, high, low, close, volume });
  }
  const byTime = new Map<number, Candle>();
  for (const row of rows) byTime.set(row.time, row);
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

async function pull(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "adl-btc-trader" },
  });
  if (!res.ok) throw new Error(`Coinbase returned ${res.status}`);
  return res.json();
}

async function pullKraken(): Promise<VenueBook> {
  try {
    const res = await fetch("https://api.kraken.com/0/public/Ticker?pair=XBTUSD", {
      headers: { accept: "application/json", "user-agent": "adl-btc-trader" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, error: `Kraken returned ${res.status}` };
    const body = (await res.json()) as {
      error?: string[];
      result?: Record<string, { a?: string[]; b?: string[]; c?: string[]; v?: string[] }>;
    };
    if (body.error && body.error.length > 0) return { ok: false, error: "Kraken rejected the ticker" };
    const row = body.result ? Object.values(body.result)[0] : undefined;
    const ask = Number(row?.a?.[0]);
    const bid = Number(row?.b?.[0]);
    const last = Number(row?.c?.[0]);
    const volume24h = Number(row?.v?.[1]);
    if (![bid, ask, last].every((n) => Number.isFinite(n) && n > 0) || ask < bid) {
      return { ok: false, error: "Kraken ticker had no book" };
    }
    return { ok: true, bid, ask, last, volume24h: Number.isFinite(volume24h) ? volume24h : 0 };
  } catch {
    return { ok: false, error: "Kraken could not be reached" };
  }
}

export type VenueBook =
  | { ok: true; bid: number; ask: number; last: number; volume24h: number }
  | { ok: false; error: string };

export type MarketSnapshot = {
  ok: true;
  fetchedAt: string;
  price: number;
  bid: number;
  ask: number;
  open24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  change24h: number;
  hourly: Candle[];
  source: "coinbase-exchange-public";
  product: "BTC-USD";
  kraken: VenueBook;
};

export const fetchMarket = createServerFn({ method: "GET" }).handler(async (): Promise<
  MarketSnapshot | { ok: false; error: string }
> => {
  try {
    const [tickerRaw, statsRaw, candlesRaw, kraken] = await Promise.all([
      pull("https://api.exchange.coinbase.com/products/BTC-USD/ticker"),
      pull("https://api.exchange.coinbase.com/products/BTC-USD/stats"),
      pull("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600"),
      pullKraken(),
    ]);
    const ticker = tickerRaw as { price?: string; bid?: string; ask?: string; volume?: string };
    const stats = statsRaw as { open?: string; high?: string; low?: string; last?: string; volume?: string };
    const price = Number(ticker.price);
    const open24h = Number(stats.open);
    if (!Number.isFinite(price) || price <= 0) throw new Error("Ticker had no price");
    return {
      ok: true,
      fetchedAt: new Date().toISOString(),
      price,
      bid: Number(ticker.bid) || price,
      ask: Number(ticker.ask) || price,
      open24h: Number.isFinite(open24h) ? open24h : price,
      high24h: Number(stats.high) || price,
      low24h: Number(stats.low) || price,
      volume24h: Number(stats.volume ?? ticker.volume) || 0,
      change24h: Number.isFinite(open24h) && open24h > 0 ? price / open24h - 1 : 0,
      hourly: parseCandles(candlesRaw),
      source: "coinbase-exchange-public",
      product: "BTC-USD",
      kraken,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Market data failed" };
  }
});

export const fetchDaily = createServerFn({ method: "GET" }).handler(async (): Promise<
  { ok: true; daily: Candle[] } | { ok: false; error: string }
> => {
  try {
    const now = Math.floor(Date.now() / 1000);
    const span = 280 * 86400;
    const batches = await Promise.all(
      [0, 1, 2].map(async (i) => {
        const end = now - i * span;
        const start = end - span;
        return pull(
          `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${start}&end=${end}`,
        );
      }),
    );
    const daily = parseCandles(batches.flat());
    if (daily.length < 80) throw new Error("Not enough daily history returned");
    return { ok: true, daily };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "History failed" };
  }
});

export const explainBook = createServerFn({ method: "POST" })
  .validator((input: { brief: string }) => {
    if (!input || typeof input.brief !== "string" || input.brief.trim().length < 20) {
      throw new Error("Brief is required");
    }
    return { brief: input.brief.slice(0, 3500) };
  })
  .handler(async ({ data }): Promise<{ ok: true; text: string } | { ok: false; error: string }> => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: "AI review is unavailable in this environment." };
    try {
      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "grok-4.5",
          max_tokens: 380,
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content:
                "You review a Bitcoin paper desk. Explain the regime, conflicts, and whether the deterministic rules are being conservative. You cannot change risk limits, authorize withdrawals, place orders, or promise returns. Do not invent performance. Plain prose under 150 words.",
            },
            { role: "user", content: data.brief },
          ],
        }),
      });
      if (!res.ok) return { ok: false, error: `AI review failed (${res.status}).` };
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = body.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) return { ok: false, error: "AI review returned an empty note." };
      return { ok: true, text };
    } catch {
      return { ok: false, error: "AI review could not be reached." };
    }
  });

export const dispatchHook = createServerFn({ method: "POST" })
  .validator((input: { url: string; event: HookEvent }) => {
    const inspected = inspectWebhookUrl(input?.url ?? "");
    if (!inspected.ok) throw new Error(inspected.error);
    return { url: inspected.url, host: inspected.host, kind: inspected.kind, event: sanitizeEvent(input.event) };
  })
  .handler(async ({ data }): Promise<{ ok: true; status: number; kind: string; host: string } | { ok: false; error: string; host: string }> => {
    try {
      const { lookup } = await import("node:dns/promises");
      const records = await lookup(data.host, { all: true, verbatim: true });
      if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) {
        return { ok: false, error: "Webhook host is not a public address.", host: data.host };
      }
      const request = buildHookRequest(data.kind, data.event);
      const res = await fetch(data.url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          accept: "application/json, text/plain, */*",
          "content-type": request.contentType,
          "user-agent": "adl-btc-trader",
          ...request.headers,
        },
        body: request.body,
      });
      if (!res.ok) return { ok: false, error: `Webhook returned ${res.status}.`, host: data.host };
      return { ok: true, status: res.status, kind: data.kind, host: data.host };
    } catch {
      return { ok: false, error: "Webhook could not be reached.", host: data.host };
    }
  });
