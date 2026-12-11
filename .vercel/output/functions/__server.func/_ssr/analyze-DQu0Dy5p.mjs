//#region node_modules/.nitro/vite/services/ssr/assets/analyze-DQu0Dy5p.js
var VALID = /* @__PURE__ */ new Set([
	"BUY",
	"SELL",
	"HOLD"
]);
function asFloat(value) {
	if (value == null) return null;
	const n = typeof value === "number" ? value : Number(value);
	return Number.isFinite(n) ? n : null;
}
function normalize(value) {
	if (value == null) return null;
	const text = String(value).trim().toUpperCase();
	return VALID.has(text) ? text : null;
}
/** Port of FortiTrade `rule_based_decision` (Claim-0). One vote, not the book. */
function fortitradeDecision(data) {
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
var SHOCK = /\b(hacked|exploit|insolvent|bankrupt|sec charges|withdrawals halted|trading halt)\b/i;
/** Pick one technique. Trend and range do not both trade the same bar. */
function chooseTechnique(input) {
	if (!input.ready || input.regime === "WARMUP") return {
		technique: "stand_aside",
		reason: "Indicators are still warming up."
	};
	if (input.regime === "CRASH" || input.regime === "HIGH_VOL" || input.regime === "TREND_DOWN") return {
		technique: "stand_aside",
		reason: `${input.regime} does not take a new long.`
	};
	const trigger = input.freshTrigger ?? "";
	if (input.regime === "TREND_UP" && input.setupScore >= 3 && input.rsi != null && input.rsi < 60 && /MACD|EMA|VWAP/.test(trigger)) return {
		technique: "trend",
		reason: `Trend technique: ${trigger}`
	};
	if (input.regime === "RANGE" && input.rsi != null && input.rsi < 40 && /RSI|Support/.test(trigger)) return {
		technique: "range",
		reason: `Range technique: ${trigger}`
	};
	return {
		technique: "stand_aside",
		reason: "No technique fits this bar."
	};
}
function parseRssTitles(xml) {
	const out = [];
	for (const match of xml.matchAll(/<item\b[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)) {
		const title = decode(match[1] ?? "").replace(/\s+/g, " ").trim();
		if (title) out.push({ title: title.slice(0, 180) });
		if (out.length >= 12) break;
	}
	return out;
}
function scoreNews(items) {
	const hits = items.filter((item) => SHOCK.test(item.title));
	if (hits.length > 0) return {
		shock: true,
		note: hits[0].title
	};
	if (items.length === 0) return {
		shock: false,
		note: "No headlines were read."
	};
	return {
		shock: false,
		note: "No shock wording in the latest headlines."
	};
}
/** News can only block a new long. It cannot create one, and it does not cancel an exit. */
function applyNews(analysis, shock, note) {
	if (!shock || analysis.action !== "ENTER_LONG") return analysis;
	return {
		...analysis,
		action: "HOLD",
		technique: "stand_aside",
		reasons: [`News stand-aside: ${note}`, ...analysis.reasons]
	};
}
function decode(value) {
	return value.replace(/&/g, "&").replace(/</g, "<").replace(/>/g, ">").replace(/"/g, "\"").replace(/&#39;/g, "'");
}
function roundTo(n, places) {
	const m = 10 ** places;
	return Math.round(n * m) / m;
}
function emaSeries(values, period) {
	const out = Array(values.length).fill(null);
	if (period < 1 || values.length < period) return out;
	let sum = 0;
	for (let i = 0; i < period; i++) sum += values[i];
	let prev = sum / period;
	out[period - 1] = prev;
	const k = 2 / (period + 1);
	for (let i = period; i < values.length; i++) {
		prev = values[i] * k + prev * (1 - k);
		out[i] = prev;
	}
	return out;
}
function rsiSeries(closes, period = 14) {
	const out = Array(closes.length).fill(null);
	if (closes.length < period + 1) return out;
	let gain = 0;
	let loss = 0;
	for (let i = 1; i <= period; i++) {
		const d = closes[i] - closes[i - 1];
		if (d >= 0) gain += d;
		else loss -= d;
	}
	let avgGain = gain / period;
	let avgLoss = loss / period;
	const rsiAt = () => {
		if (avgLoss === 0) return 100;
		return 100 - 100 / (1 + avgGain / avgLoss);
	};
	out[period] = rsiAt();
	for (let i = period + 1; i < closes.length; i++) {
		const d = closes[i] - closes[i - 1];
		const g = d > 0 ? d : 0;
		const l = d < 0 ? -d : 0;
		avgGain = (avgGain * (period - 1) + g) / period;
		avgLoss = (avgLoss * (period - 1) + l) / period;
		out[i] = rsiAt();
	}
	return out;
}
function macdSeries(closes, fast = 12, slow = 26, signal = 9) {
	const emaFast = emaSeries(closes, fast);
	const emaSlow = emaSeries(closes, slow);
	const line = closes.map((_, i) => emaFast[i] != null && emaSlow[i] != null ? emaFast[i] - emaSlow[i] : null);
	const out = line.map(() => null);
	const first = line.findIndex((v) => v != null);
	if (first < 0) return out;
	const vals = line.slice(first).map((v) => v ?? 0);
	const sig = emaSeries(vals, signal);
	for (let j = 0; j < sig.length; j++) {
		if (sig[j] == null) continue;
		const macd = vals[j];
		const signalV = sig[j];
		out[first + j] = {
			macd,
			signal: signalV,
			hist: macd - signalV
		};
	}
	return out;
}
function atrSeries(candles, period = 14) {
	const out = Array(candles.length).fill(null);
	if (candles.length < period + 1) return out;
	const tr = [candles[0].high - candles[0].low];
	for (let i = 1; i < candles.length; i++) {
		const c = candles[i];
		const prev = candles[i - 1].close;
		tr.push(Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev)));
	}
	let sum = 0;
	for (let i = 1; i <= period; i++) sum += tr[i];
	let prev = sum / period;
	out[period] = prev;
	for (let i = period + 1; i < candles.length; i++) {
		prev = (prev * (period - 1) + tr[i]) / period;
		out[i] = prev;
	}
	return out;
}
function rollingVwap(candles, index, window = 48) {
	if (index < 0 || index >= candles.length) return null;
	const start = Math.max(0, index - window + 1);
	let pv = 0;
	let v = 0;
	for (let i = start; i <= index; i++) {
		const c = candles[i];
		const tp = (c.high + c.low + c.close) / 3;
		pv += tp * c.volume;
		v += c.volume;
	}
	if (v <= 0) return candles[index].close;
	return pv / v;
}
function volumeRatio(candles, index, period = 20) {
	if (index < period) return null;
	let sum = 0;
	for (let i = index - period; i < index; i++) sum += candles[i].volume;
	const avg = sum / period;
	if (avg <= 0) return null;
	return candles[index].volume / avg;
}
function swings(candles, index, wing = 3, lookback = 80) {
	const last = index - wing;
	if (last < wing) return {
		support: null,
		resistance: null
	};
	const from = Math.max(wing, last - lookback);
	let support = null;
	let resistance = null;
	for (let i = from; i <= last; i++) {
		let pivotLow = true;
		let pivotHigh = true;
		for (let w = 1; w <= wing; w++) {
			if (candles[i].low > candles[i - w].low || candles[i].low > candles[i + w].low) pivotLow = false;
			if (candles[i].high < candles[i - w].high || candles[i].high < candles[i + w].high) pivotHigh = false;
		}
		if (pivotLow) support = candles[i].low;
		if (pivotHigh) resistance = candles[i].high;
	}
	return {
		support,
		resistance
	};
}
function mean(values) {
	if (values.length === 0) return null;
	return values.reduce((a, b) => a + b, 0) / values.length;
}
function buildSnapshot(candles) {
	const closes = candles.map((c) => c.close);
	return {
		candles,
		rsi: rsiSeries(closes, 14),
		emaFast: emaSeries(closes, 9),
		emaSlow: emaSeries(closes, 21),
		macd: macdSeries(closes, 12, 26, 9),
		atr: atrSeries(candles, 14)
	};
}
function regimeAt(snap, i) {
	const c = snap.candles;
	if (i < 26 || snap.emaFast[i] == null || snap.emaSlow[i] == null || snap.atr[i] == null) return "WARMUP";
	if (i >= 24) {
		const past = c[i - 24].close;
		if (past > 0 && c[i].close / past - 1 <= -.1) return "CRASH";
	}
	const atrWindow = [];
	for (let k = Math.max(0, i - 13); k <= i; k++) if (snap.atr[k] != null) atrWindow.push(snap.atr[k]);
	const atrAvg = mean(atrWindow);
	const highVol = atrAvg != null && snap.atr[i] > atrAvg * 1.5;
	const fast = snap.emaFast[i];
	const slow = snap.emaSlow[i];
	const prevFast = i >= 3 ? snap.emaFast[i - 3] : null;
	const rising = prevFast != null && fast > prevFast;
	const falling = prevFast != null && fast < prevFast;
	if (highVol) return "HIGH_VOL";
	if (fast > slow && rising) return "TREND_UP";
	if (fast < slow && falling) return "TREND_DOWN";
	return "RANGE";
}
function analyzeAt(snap, i) {
	const candle = snap.candles[i];
	const rsi = snap.rsi[i] ?? null;
	const macd = snap.macd[i] ?? null;
	const prevMacd = i > 0 ? snap.macd[i - 1] ?? null : null;
	const emaFast = snap.emaFast[i] ?? null;
	const emaSlow = snap.emaSlow[i] ?? null;
	const prevEmaFast = i > 0 ? snap.emaFast[i - 1] ?? null : null;
	const prevEmaSlow = i > 0 ? snap.emaSlow[i - 1] ?? null : null;
	const vwap = rollingVwap(snap.candles, i, 48);
	const prevVwap = i > 0 ? rollingVwap(snap.candles, i - 1, 48) : null;
	const prevClose = i > 0 ? snap.candles[i - 1].close : null;
	const atr = snap.atr[i] ?? null;
	const vol = volumeRatio(snap.candles, i, 20);
	const { support, resistance } = swings(snap.candles, i, 3, 80);
	const regime = regimeAt(snap, i);
	const ready = regime !== "WARMUP" && rsi != null && macd != null && atr != null && vwap != null;
	const rsiVote = fortitradeDecision({
		rsi: rsi ?? void 0,
		signal: "HOLD"
	});
	const macdCrossUp = prevMacd != null && macd != null && prevMacd.hist <= 0 && macd.hist > 0;
	const macdCrossDown = prevMacd != null && macd != null && prevMacd.hist >= 0 && macd.hist < 0;
	const emaCrossUp = prevEmaFast != null && prevEmaSlow != null && emaFast != null && emaSlow != null && prevEmaFast <= prevEmaSlow && emaFast > emaSlow;
	const emaCrossDown = prevEmaFast != null && prevEmaSlow != null && emaFast != null && emaSlow != null && prevEmaFast >= prevEmaSlow && emaFast < emaSlow;
	const vwapCrossUp = prevClose != null && prevVwap != null && vwap != null && prevClose <= prevVwap && candle.close > vwap;
	const vwapCrossDown = prevClose != null && prevVwap != null && vwap != null && prevClose >= prevVwap && candle.close < vwap;
	const supportBounce = support != null && candle.low <= support * 1.002 && candle.close > support && candle.close > candle.open;
	const resistanceReject = resistance != null && candle.high >= resistance * .998 && candle.close < resistance && candle.close < candle.open;
	const votes = [
		{
			id: "fortitrade_rsi",
			name: "RSI extreme",
			side: rsi == null ? "HOLD" : rsiVote,
			note: rsi == null ? "RSI warming up" : `RSI ${rsi.toFixed(1)}. FortiTrade rule: buy below 30, sell above 70.`
		},
		{
			id: "macd",
			name: "MACD",
			side: macdCrossUp ? "BUY" : macdCrossDown ? "SELL" : "HOLD",
			note: macd ? `Histogram ${macd.hist.toFixed(2)}${macdCrossUp ? " crossed above zero" : macdCrossDown ? " crossed below zero" : ""}` : "MACD warming up"
		},
		{
			id: "ema",
			name: "EMA 9/21",
			side: emaCrossUp ? "BUY" : emaCrossDown ? "SELL" : "HOLD",
			note: emaFast != null && emaSlow != null ? `Fast ${emaFast.toFixed(2)} / slow ${emaSlow.toFixed(2)}` : "EMA warming up"
		},
		{
			id: "vwap",
			name: "VWAP",
			side: vwapCrossUp ? "BUY" : vwapCrossDown ? "SELL" : "HOLD",
			note: vwap != null ? `Rolling VWAP ${vwap.toFixed(2)}` : "VWAP unavailable"
		},
		{
			id: "structure",
			name: "Support / resistance",
			side: supportBounce ? "BUY" : resistanceReject ? "SELL" : "HOLD",
			note: `Support ${support?.toFixed(0) ?? "—"} · resistance ${resistance?.toFixed(0) ?? "—"}`
		}
	];
	const parts = [];
	if (emaFast != null && emaSlow != null && emaFast > emaSlow) parts.push("EMA stack up");
	if (macd != null && macd.hist > 0) parts.push("MACD histogram positive");
	if (vwap != null && candle.close > vwap) parts.push("Price above VWAP");
	if (rsi != null && rsi < 45) parts.push("RSI below 45");
	if (vol != null && vol >= 1) parts.push("Volume at or above average");
	const setupScore = parts.length;
	let freshTrigger = null;
	if (rsi != null && i > 0 && (snap.rsi[i - 1] ?? 100) < 30 && rsi >= 30) freshTrigger = "RSI reclaimed 30";
	else if (macdCrossUp) freshTrigger = "MACD histogram crossed above zero";
	else if (emaCrossUp) freshTrigger = "EMA 9 crossed above EMA 21";
	else if (vwapCrossUp) freshTrigger = "Price crossed above VWAP";
	else if (supportBounce) freshTrigger = "Support bounce";
	else if (rsi != null && rsi < 30) freshTrigger = "RSI still below 30";
	const reasons = [];
	let action = "HOLD";
	const exitReasons = [];
	if (regime === "CRASH") exitReasons.push("24-bar drop reached 10%");
	if (rsi != null && rsi > 70) exitReasons.push("RSI above 70");
	if (emaCrossDown) exitReasons.push("EMA 9 crossed below EMA 21");
	if (macdCrossDown && vwap != null && candle.close < vwap) exitReasons.push("MACD rolled over under VWAP");
	const choice = chooseTechnique({
		regime,
		ready,
		setupScore,
		freshTrigger,
		rsi
	});
	if (exitReasons.length > 0 && regime !== "WARMUP") {
		action = "EXIT_LONG";
		reasons.push(...exitReasons);
	} else if (choice.technique !== "stand_aside") {
		action = "ENTER_LONG";
		reasons.push(choice.reason, ...parts);
	} else reasons.push(choice.reason);
	const conflicts = [];
	for (const vote of votes) {
		if (action === "ENTER_LONG" && vote.side === "SELL") conflicts.push(`${vote.name} disagrees with entry`);
		if (action === "EXIT_LONG" && vote.side === "BUY") conflicts.push(`${vote.name} still buys into the exit`);
		if (action === "HOLD" && vote.side !== "HOLD") conflicts.push(`${vote.name} is ${vote.side} while the book holds`);
	}
	return {
		index: i,
		time: candle.time,
		ready,
		price: candle.close,
		rsi,
		macd,
		prevHist: prevMacd?.hist ?? null,
		emaFast,
		emaSlow,
		prevEmaFast,
		prevEmaSlow,
		vwap,
		prevClose,
		prevVwap,
		atr,
		volumeRatio: vol,
		support,
		resistance,
		regime,
		votes,
		setupScore,
		setupParts: parts,
		freshTrigger,
		technique: action === "EXIT_LONG" ? "stand_aside" : choice.technique,
		action,
		reasons,
		conflicts
	};
}
function latestAnalysis(candles) {
	if (candles.length === 0) return null;
	return analyzeAt(buildSnapshot(candles), candles.length - 1);
}
//#endregion
export { latestAnalysis as a, roundTo as c, emaSeries as i, rsiSeries as l, applyNews as n, macdSeries as o, buildSnapshot as r, parseRssTitles as s, analyzeAt as t, scoreNews as u };
