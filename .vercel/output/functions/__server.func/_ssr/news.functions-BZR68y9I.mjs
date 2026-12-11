import { t as createServerFn } from "./ssr.mjs";
import { t as createServerRpc } from "./createServerRpc-A6pJPYTF.mjs";
import { n as applyNews, r as buildSnapshot, s as parseRssTitles, t as analyzeAt, u as scoreNews } from "./analyze-DQu0Dy5p.mjs";
import { mkdir, writeFile } from "node:fs/promises";
//#region node_modules/.nitro/vite/services/ssr/assets/news.functions-BZR68y9I.js
var NEWS_URL = "https://www.coindesk.com/arc/outboundfeeds/rss/";
async function readHeadlines() {
	const res = await fetch(NEWS_URL, {
		headers: {
			accept: "application/rss+xml, application/xml, text/xml",
			"user-agent": "adl-btc-trader"
		},
		signal: AbortSignal.timeout(8e3)
	});
	if (!res.ok) throw new Error(`News returned ${res.status}`);
	return parseRssTitles(await res.text()).map((item) => item.title);
}
function parseCandles(raw) {
	if (!Array.isArray(raw)) return [];
	const out = [];
	for (const row of raw) {
		if (!Array.isArray(row) || row.length < 6) continue;
		const [time, low, high, open, close, volume] = row.map(Number);
		if (time > 0 && close > 0 && high >= low) out.push({
			time,
			open,
			high,
			low,
			close,
			volume
		});
	}
	const seen = /* @__PURE__ */ new Set();
	return out.filter((c) => seen.has(c.time) ? false : (seen.add(c.time), true)).sort((a, b) => a.time - b.time);
}
var fetchGuide_createServerFn_handler = createServerRpc({
	id: "ff1376017ec8b2fd2aed6280bc1b77f3fa92cce6e2c9530233372b2518be6798",
	name: "fetchGuide",
	filename: "src/lib/news.functions.ts"
}, (opts) => fetchGuide.__executeServer(opts));
var fetchGuide = createServerFn({ method: "GET" }).handler(fetchGuide_createServerFn_handler, async () => {
	const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
	const plaidConfigured = Boolean(process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim());
	let headlines = [];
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
	let technique = "stand_aside";
	let action = "HOLD";
	let reason = note;
	try {
		const res = await fetch("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=3600", {
			headers: {
				accept: "application/json",
				"user-agent": "adl-btc-trader"
			},
			signal: AbortSignal.timeout(8e3)
		});
		if (res.ok) {
			const now = Math.floor(Date.now() / 1e3);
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
	const state = {
		checkedAt,
		shock,
		note,
		headlines: headlines.slice(0, 5),
		technique,
		action,
		reason,
		plaidConfigured,
		ordersArmed: false
	};
	try {
		await mkdir("data", { recursive: true });
		await writeFile("data/guide-state.json", JSON.stringify(state));
	} catch {}
	return state;
});
//#endregion
export { fetchGuide_createServerFn_handler };
