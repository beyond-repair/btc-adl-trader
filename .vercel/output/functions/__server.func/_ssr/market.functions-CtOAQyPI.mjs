import { t as createServerFn } from "./ssr.mjs";
import { t as createServerRpc } from "./createServerRpc-A6pJPYTF.mjs";
import { i as isPrivateAddress, o as sanitizeEvent, r as inspectWebhookUrl, t as buildHookRequest } from "./webhooks-CTMcEZJM.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/market.functions-CtOAQyPI.js
function parseCandles(raw) {
	if (!Array.isArray(raw)) return [];
	const rows = [];
	for (const row of raw) {
		if (!Array.isArray(row) || row.length < 6) continue;
		const time = Number(row[0]);
		const low = Number(row[1]);
		const high = Number(row[2]);
		const open = Number(row[3]);
		const close = Number(row[4]);
		const volume = Number(row[5]);
		if (![
			time,
			low,
			high,
			open,
			close,
			volume
		].every(Number.isFinite)) continue;
		if (high < low || close <= 0) continue;
		rows.push({
			time,
			open,
			high,
			low,
			close,
			volume
		});
	}
	const byTime = /* @__PURE__ */ new Map();
	for (const row of rows) byTime.set(row.time, row);
	return [...byTime.values()].sort((a, b) => a.time - b.time);
}
async function pull(url) {
	const res = await fetch(url, { headers: {
		accept: "application/json",
		"user-agent": "adl-btc-trader"
	} });
	if (!res.ok) throw new Error(`Coinbase returned ${res.status}`);
	return res.json();
}
async function pullKraken() {
	try {
		const res = await fetch("https://api.kraken.com/0/public/Ticker?pair=XBTUSD", {
			headers: {
				accept: "application/json",
				"user-agent": "adl-btc-trader"
			},
			signal: AbortSignal.timeout(8e3)
		});
		if (!res.ok) return {
			ok: false,
			error: `Kraken returned ${res.status}`
		};
		const body = await res.json();
		if (body.error && body.error.length > 0) return {
			ok: false,
			error: "Kraken rejected the ticker"
		};
		const row = body.result ? Object.values(body.result)[0] : void 0;
		const ask = Number(row?.a?.[0]);
		const bid = Number(row?.b?.[0]);
		const last = Number(row?.c?.[0]);
		const volume24h = Number(row?.v?.[1]);
		if (![
			bid,
			ask,
			last
		].every((n) => Number.isFinite(n) && n > 0) || ask < bid) return {
			ok: false,
			error: "Kraken ticker had no book"
		};
		return {
			ok: true,
			bid,
			ask,
			last,
			volume24h: Number.isFinite(volume24h) ? volume24h : 0
		};
	} catch {
		return {
			ok: false,
			error: "Kraken could not be reached"
		};
	}
}
var fetchMarket_createServerFn_handler = createServerRpc({
	id: "a6eda8ba56e67e5554ad9d89a791655f45c97cbd7c37c474b0f994145e7ab731",
	name: "fetchMarket",
	filename: "src/lib/market.functions.ts"
}, (opts) => fetchMarket.__executeServer(opts));
var fetchMarket = createServerFn({ method: "GET" }).handler(fetchMarket_createServerFn_handler, async () => {
	try {
		const [tickerRaw, statsRaw, candlesRaw, kraken] = await Promise.all([
			pull("https://api.exchange.coinbase.com/products/BTC-USD/ticker"),
			pull("https://api.exchange.coinbase.com/products/BTC-USD/stats"),
			pull("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600"),
			pullKraken()
		]);
		const ticker = tickerRaw;
		const stats = statsRaw;
		const price = Number(ticker.price);
		const open24h = Number(stats.open);
		if (!Number.isFinite(price) || price <= 0) throw new Error("Ticker had no price");
		return {
			ok: true,
			fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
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
			kraken
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Market data failed"
		};
	}
});
var fetchDaily_createServerFn_handler = createServerRpc({
	id: "75067c53d566cb559ff3c8920e074ac245ca8b19fb9cbf5f1aa57658ba421d0e",
	name: "fetchDaily",
	filename: "src/lib/market.functions.ts"
}, (opts) => fetchDaily.__executeServer(opts));
var fetchDaily = createServerFn({ method: "GET" }).handler(fetchDaily_createServerFn_handler, async () => {
	try {
		const now = Math.floor(Date.now() / 1e3);
		const span = 24192e3;
		const daily = parseCandles((await Promise.all([
			0,
			1,
			2
		].map(async (i) => {
			const end = now - i * span;
			return pull(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${end - span}&end=${end}`);
		}))).flat());
		if (daily.length < 80) throw new Error("Not enough daily history returned");
		return {
			ok: true,
			daily
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "History failed"
		};
	}
});
var explainBook_createServerFn_handler = createServerRpc({
	id: "688c351c1f0517834a3e1f4ea02aa2b169ef472996e8c60e2df576f1a196e646",
	name: "explainBook",
	filename: "src/lib/market.functions.ts"
}, (opts) => explainBook.__executeServer(opts));
var explainBook = createServerFn({ method: "POST" }).validator((input) => {
	if (!input || typeof input.brief !== "string" || input.brief.trim().length < 20) throw new Error("Brief is required");
	return { brief: input.brief.slice(0, 3500) };
}).handler(explainBook_createServerFn_handler, async ({ data }) => {
	const apiKey = process.env.XAI_API_KEY;
	if (!apiKey) return {
		ok: false,
		error: "AI review is unavailable in this environment."
	};
	try {
		const res = await fetch("https://api.x.ai/v1/chat/completions", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`
			},
			body: JSON.stringify({
				model: "grok-4.5",
				max_tokens: 380,
				temperature: .2,
				messages: [{
					role: "system",
					content: "You review a Bitcoin paper desk. Explain the regime, conflicts, and whether the deterministic rules are being conservative. You cannot change risk limits, authorize withdrawals, place orders, or promise returns. Do not invent performance. Plain prose under 150 words."
				}, {
					role: "user",
					content: data.brief
				}]
			})
		});
		if (!res.ok) return {
			ok: false,
			error: `AI review failed (${res.status}).`
		};
		const text = (await res.json()).choices?.[0]?.message?.content?.trim() ?? "";
		if (!text) return {
			ok: false,
			error: "AI review returned an empty note."
		};
		return {
			ok: true,
			text
		};
	} catch {
		return {
			ok: false,
			error: "AI review could not be reached."
		};
	}
});
var dispatchHook_createServerFn_handler = createServerRpc({
	id: "1c67beb2d100fd4f9362850c1c5ce3d6d993be82561322a315adf3ef85efa6f3",
	name: "dispatchHook",
	filename: "src/lib/market.functions.ts"
}, (opts) => dispatchHook.__executeServer(opts));
var dispatchHook = createServerFn({ method: "POST" }).validator((input) => {
	const inspected = inspectWebhookUrl(input?.url ?? "");
	if (!inspected.ok) throw new Error(inspected.error);
	return {
		url: inspected.url,
		host: inspected.host,
		kind: inspected.kind,
		event: sanitizeEvent(input.event)
	};
}).handler(dispatchHook_createServerFn_handler, async ({ data }) => {
	try {
		const { lookup } = await import("node:dns/promises");
		const records = await lookup(data.host, {
			all: true,
			verbatim: true
		});
		if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) return {
			ok: false,
			error: "Webhook host is not a public address.",
			host: data.host
		};
		const request = buildHookRequest(data.kind, data.event);
		const res = await fetch(data.url, {
			method: "POST",
			redirect: "error",
			signal: AbortSignal.timeout(8e3),
			headers: {
				accept: "application/json, text/plain, */*",
				"content-type": request.contentType,
				"user-agent": "adl-btc-trader",
				...request.headers
			},
			body: request.body
		});
		if (!res.ok) return {
			ok: false,
			error: `Webhook returned ${res.status}.`,
			host: data.host
		};
		return {
			ok: true,
			status: res.status,
			kind: data.kind,
			host: data.host
		};
	} catch {
		return {
			ok: false,
			error: "Webhook could not be reached.",
			host: data.host
		};
	}
});
//#endregion
export { dispatchHook_createServerFn_handler, explainBook_createServerFn_handler, fetchDaily_createServerFn_handler, fetchMarket_createServerFn_handler };
