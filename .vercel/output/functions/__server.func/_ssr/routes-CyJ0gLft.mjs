import { i as __toESM } from "../_runtime.mjs";
import { b as require_jsx_runtime, q as require_react } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as TSS_SERVER_FUNCTION, r as getServerFnById, t as createServerFn } from "./ssr.mjs";
import { a as NEXT_TIER_VOLUME_USD, c as entryTier, i as FEE_SCHEDULE_AS_OF, n as DEFAULT_CONFIG, o as SOLANA_USDC_MINT, r as ENTRY_TIERS, s as STRATEGY_VERSION, t as APPROVED_SOLANA_USDC } from "./types-C1sg_twV.mjs";
import { a as maskHookUrl, n as hookKindLabel, o as sanitizeEvent, r as inspectWebhookUrl } from "./webhooks-CTMcEZJM.mjs";
import { a as latestAnalysis, c as roundTo, i as emaSeries, l as rsiSeries, n as applyNews, o as macdSeries, r as buildSnapshot, t as analyzeAt } from "./analyze-DQu0Dy5p.mjs";
import { a as ShieldAlert, c as Pause, d as Download, f as Ban, i as Square, l as Lock, n as Unplug, o as Plug, p as Activity, s as Play, t as Webhook, u as ExternalLink } from "../_libs/lucide-react.mjs";
import { a as ResponsiveContainer, i as Area, n as YAxis, o as Tooltip, r as XAxis, t as AreaChart } from "../_libs/recharts+[...].mjs";
import { n as create, t as persist } from "../_libs/zustand.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-CyJ0gLft.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
var DEFAULT_DESK_SCRIPT = `entry when crossover(ema(close, 9), ema(close, 21)) and rsi(close, 14) < 60
exit when crossunder(ema(close, 9), ema(close, 21)) or rsi(close, 14) > 70
`;
var OPS = /* @__PURE__ */ new Set([
	">",
	"<",
	">=",
	"<=",
	"(",
	")",
	","
]);
function tokenize(source) {
	const out = [];
	const text = source.replace(/#.+$/gm, "");
	let i = 0;
	while (i < text.length) {
		const c = text[i];
		if (c <= " ") {
			i += 1;
			continue;
		}
		if (c === ">" || c === "<") {
			const two = text.slice(i, i + 2);
			if (two === ">=" || two === "<=") {
				out.push({
					k: "op",
					v: two
				});
				i += 2;
				continue;
			}
			out.push({
				k: "op",
				v: c
			});
			i += 1;
			continue;
		}
		if (OPS.has(c)) {
			out.push({
				k: "op",
				v: c
			});
			i += 1;
			continue;
		}
		if (c >= "0" && c <= "9" || c === "." && text[i + 1] >= "0" && text[i + 1] <= "9") {
			let j = i + 1;
			while (j < text.length && (text[j] >= "0" && text[j] <= "9" || text[j] === ".")) j += 1;
			out.push({
				k: "num",
				v: text.slice(i, j)
			});
			i = j;
			continue;
		}
		if (c >= "a" && c <= "z" || c >= "A" && c <= "Z" || c === "_") {
			let j = i + 1;
			while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j += 1;
			out.push({
				k: "id",
				v: text.slice(i, j)
			});
			i = j;
			continue;
		}
		throw new Error(`Unexpected '${c}' in the script.`);
	}
	out.push({
		k: "end",
		v: ""
	});
	return out;
}
function parse(source) {
	const toks = tokenize(source);
	let i = 0;
	const peek = () => toks[i];
	const eat = (k, v) => {
		const t = peek();
		if (k && t.k !== k) throw new Error(`Expected ${v ?? k}, found '${t.v || "end"}'.`);
		if (v && t.v !== v) throw new Error(`Expected ${v}, found '${t.v || "end"}'.`);
		i += 1;
		return t;
	};
	const expr = () => or();
	const or = () => {
		let left = and();
		while (peek().k === "id" && peek().v === "or") {
			eat("id", "or");
			left = {
				k: "or",
				left,
				right: and()
			};
		}
		return left;
	};
	const and = () => {
		let left = cmp();
		while (peek().k === "id" && peek().v === "and") {
			eat("id", "and");
			left = {
				k: "and",
				left,
				right: cmp()
			};
		}
		return left;
	};
	const cmp = () => {
		const left = primary();
		const op = peek();
		if (op.k === "op" && (op.v === ">" || op.v === "<" || op.v === ">=" || op.v === "<=")) {
			eat("op");
			return {
				k: "cmp",
				op: op.v,
				left,
				right: primary()
			};
		}
		return left;
	};
	const primary = () => {
		const t = peek();
		if (t.k === "num") {
			eat("num");
			const v = Number(t.v);
			if (!Number.isFinite(v)) throw new Error(`Bad number ${t.v}.`);
			return {
				k: "num",
				v
			};
		}
		if (t.k === "id" && (t.v === "open" || t.v === "high" || t.v === "low" || t.v === "close" || t.v === "volume")) {
			eat("id");
			return {
				k: "src",
				name: t.v
			};
		}
		if (t.k === "id") {
			const name = eat("id").v;
			eat("op", "(");
			const args = [];
			if (!(peek().k === "op" && peek().v === ")")) {
				args.push(expr());
				while (peek().k === "op" && peek().v === ",") {
					eat("op", ",");
					args.push(expr());
				}
			}
			eat("op", ")");
			return {
				k: "call",
				name,
				args
			};
		}
		throw new Error(`Unexpected '${t.v || "end"}' in the script.`);
	};
	const entry = [];
	const exit = [];
	while (peek().k !== "end") {
		const which = eat("id").v;
		if (which !== "entry" && which !== "exit") throw new Error(`Expected entry or exit, found '${which}'.`);
		eat("id", "when");
		const node = expr();
		(which === "entry" ? entry : exit).push(node);
	}
	if (entry.length === 0 || exit.length === 0) throw new Error("The script needs one entry line and one exit line.");
	return {
		entry,
		exit
	};
}
function smaSeries(values, period) {
	const out = Array(values.length).fill(null);
	if (period < 1) return out;
	let sum = 0;
	for (let i = 0; i < values.length; i++) {
		sum += values[i];
		if (i >= period) sum -= values[i - period];
		if (i >= period - 1) out[i] = sum / period;
	}
	return out;
}
function numSeries(node, candles, memo) {
	const hit = memo.get(node);
	if (hit) return hit;
	let out;
	if (node.k === "num") out = candles.map(() => node.v);
	else if (node.k === "src") out = candles.map((c) => c[node.name]);
	else if (node.k === "call" && (node.name === "ema" || node.name === "sma" || node.name === "rsi")) {
		const src = numSeries(node.args[0], candles, memo);
		const period = literal(node.args[1]);
		const values = src.map((v) => v ?? NaN);
		if (values.some((v) => !Number.isFinite(v))) throw new Error(`${node.name} needs a price series.`);
		if (node.name === "ema") out = emaSeries(values, period);
		else if (node.name === "sma") out = smaSeries(values, period);
		else out = rsiSeries(values, period);
	} else if (node.k === "call" && node.name === "macd") {
		const src = numSeries(node.args[0], candles, memo).map((v) => v ?? NaN);
		const fast = literal(node.args[1]);
		const slow = literal(node.args[2]);
		const signal = literal(node.args[3]);
		out = macdSeries(src, fast, slow, signal).map((p) => p?.hist ?? null);
	} else if (node.k === "call" && (node.name === "crossover" || node.name === "crossunder")) throw new Error(`${node.name} is a condition, not a price.`);
	else throw new Error("That expression is not a price.");
	memo.set(node, out);
	return out;
}
function literal(node) {
	if (node.k !== "num" || !Number.isInteger(node.v) || node.v < 1) throw new Error("A length must be a whole number.");
	return node.v;
}
function boolSeries(node, candles, memo) {
	if (node.k === "and" || node.k === "or") {
		const left = boolSeries(node.left, candles, memo);
		const right = boolSeries(node.right, candles, memo);
		return left.map((v, i) => node.k === "and" ? v && right[i] : v || right[i]);
	}
	if (node.k === "cmp") {
		const left = numSeries(node.left, candles, memo);
		const right = numSeries(node.right, candles, memo);
		return left.map((v, i) => {
			const b = right[i];
			if (v == null || b == null) return false;
			if (node.op === ">") return v > b;
			if (node.op === "<") return v < b;
			if (node.op === ">=") return v >= b;
			return v <= b;
		});
	}
	if (node.k === "call" && (node.name === "crossover" || node.name === "crossunder")) {
		const left = numSeries(node.args[0], candles, memo);
		const right = numSeries(node.args[1], candles, memo);
		return candles.map((_, i) => {
			if (i === 0) return false;
			const a0 = left[i - 1];
			const b0 = right[i - 1];
			const a1 = left[i];
			const b1 = right[i];
			if (a0 == null || b0 == null || a1 == null || b1 == null) return false;
			return node.name === "crossover" ? a0 <= b0 && a1 > b1 : a0 >= b0 && a1 < b1;
		});
	}
	throw new Error("A condition has to compare two values, or use and, or, crossover, or crossunder.");
}
/** Run an in-house script on candles already in memory. No network. */
function runDeskScript(source, candles, takerFee = .009, capital = 1e3) {
	try {
		const program = parse(source);
		const memo = /* @__PURE__ */ new Map();
		const entry = candles.map(() => false);
		const exit = candles.map(() => false);
		for (const rule of program.entry) boolSeries(rule, candles, memo).forEach((on, i) => {
			if (on) entry[i] = true;
		});
		for (const rule of program.exit) boolSeries(rule, candles, memo).forEach((on, i) => {
			if (on) exit[i] = true;
		});
		let cash = capital;
		let qty = 0;
		let basis = 0;
		let entryPrice = 0;
		let entryTime = 0;
		let feeIn = 0;
		let fees = 0;
		const trades = [];
		for (let i = 0; i < candles.length; i++) {
			const price = candles[i].close;
			const rate = Math.max(0, takerFee);
			if (qty === 0 && entry[i]) {
				feeIn = roundTo(cash * rate / (1 + rate), 8);
				const qtyNext = roundTo((cash - feeIn) / price, 8);
				if (qtyNext > 0 && cash > 0) {
					qty = qtyNext;
					basis = cash;
					entryPrice = price;
					entryTime = candles[i].time;
					fees = roundTo(fees + feeIn, 8);
					cash = 0;
				}
			} else if (qty > 0 && (exit[i] || i === candles.length - 1)) {
				const gross = qty * price;
				const feeOut = roundTo(gross * rate, 8);
				const proceeds = roundTo(gross - feeOut, 8);
				trades.push({
					entryTime,
					exitTime: candles[i].time,
					entry: entryPrice,
					exit: price,
					qty,
					fees: roundTo(feeIn + feeOut, 8),
					pnl: roundTo(proceeds - basis, 8)
				});
				fees = roundTo(fees + feeOut, 8);
				cash = proceeds;
				qty = 0;
			}
		}
		const closedNet = roundTo(trades.reduce((sum, trade) => sum + trade.pnl, 0), 2);
		return {
			ok: true,
			trades,
			net: closedNet,
			fees: roundTo(fees, 2),
			markedUsdc: roundTo(Math.max(0, closedNet) * .1, 2),
			bars: candles.length
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "The script failed."
		};
	}
}
/** A fixed sample so the desk can run with the network off. */
function sampleCandles() {
	const out = [];
	let price = 100;
	for (let i = 0; i < 80; i++) {
		const drift = i < 40 ? -.4 : .8;
		const wave = Math.sin(i / 3) * .6;
		const next = Math.max(1, price + drift + wave);
		out.push({
			time: 17e8 + i * 3600,
			open: roundTo(price, 2),
			high: roundTo(Math.max(price, next) + .2, 2),
			low: roundTo(Math.min(price, next) - .2, 2),
			close: roundTo(next, 2),
			volume: 10 + i % 5
		});
		price = next;
	}
	return out;
}
function usd$1(n) {
	return n.toLocaleString("en-US", {
		style: "currency",
		currency: "USD"
	});
}
function ScriptDesk({ candles }) {
	const [source, setSource] = (0, import_react.useState)(DEFAULT_DESK_SCRIPT);
	const [run, setRun] = (0, import_react.useState)(null);
	const [error, setError] = (0, import_react.useState)(null);
	const [where, setWhere] = (0, import_react.useState)(null);
	function go(next, kind) {
		const result = runDeskScript(source, next);
		setWhere(kind);
		if (!result.ok) {
			setRun(null);
			setError(result.error);
			return;
		}
		setError(null);
		setRun(result);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-3 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "font-medium",
				children: "In-house desk"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-muted",
				children: "This script runs here, on Bitcoin against USD. It does not call TradingView, Pine, or an exchange. A profit mark is 10% in USDC on paper. Nothing is sent to Cash App."
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
				value: source,
				onChange: (event) => setSource(event.target.value),
				spellCheck: false,
				className: "min-h-40 w-full rounded-md border border-border bg-surface p-3 font-mono text-xs",
				"aria-label": "Desk script"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md bg-accent px-3 text-accent-fg",
					onClick: () => go(sampleCandles(), "sample"),
					children: "Run offline sample"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md border border-border px-3 disabled:opacity-40",
					disabled: candles.length < 30,
					onClick: () => go(candles, "loaded"),
					children: "Run loaded hours"
				})]
			}),
			error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-down",
				children: error
			}) : null,
			run && where ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-md border border-border p-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
						where === "sample" ? "Offline sample" : "Loaded hours",
						" · ",
						run.bars,
						" bars · ",
						run.trades.length,
						" closed trades"
					] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2",
						children: [
							"Net ",
							usd$1(run.net),
							" after ",
							usd$1(run.fees),
							" in fees. USDC mark for Cash App ",
							usd$1(run.markedUsdc),
							". Not sent."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-muted",
						children: "An open position is closed on the last bar so the test can finish. That close is not an order."
					})
				]
			}) : null
		]
	});
}
var BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
function inspectAddress(address) {
	const reasons = [];
	if (address.startsWith("0x")) reasons.push("Ethereum-style address rejected. USDC must settle on Solana.");
	if (!BASE58.test(address)) reasons.push("Address is not Solana base58.");
	if (address.length < 32 || address.length > 44) reasons.push(`Unexpected length ${address.length}.`);
	if (address !== "9dgmpqcPC9iRRiJvEc2i8AHKoMkiM8fosH4muuRETegY") reasons.push("Address is not the owner-approved Cash App Solana destination.");
	return {
		ok: reasons.length === 0,
		reasons
	};
}
function assertApprovedDestination(address, network, asset, mint) {
	const reasons = [];
	const base = inspectAddress(address);
	reasons.push(...base.reasons);
	if (network.toLowerCase() !== "solana") reasons.push(`Network ${network} rejected. Only Solana is approved.`);
	if (asset.toUpperCase() !== "USDC") reasons.push(`Asset ${asset} rejected. Only USDC is approved.`);
	if (mint !== "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v") reasons.push("USDC mint does not match the Solana USDC mint.");
	return {
		ok: reasons.length === 0,
		reasons
	};
}
var BUILD_RUNGS = [
	{
		realized: 0,
		scale: .2
	},
	{
		realized: 10,
		scale: .4
	},
	{
		realized: 25,
		scale: .6
	},
	{
		realized: 50,
		scale: .8
	},
	{
		realized: 100,
		scale: 1
	}
];
function buildScale(realizedNet) {
	const net = Number.isFinite(realizedNet) ? realizedNet : 0;
	let scale = BUILD_RUNGS[0].scale;
	for (const rung of BUILD_RUNGS) if (net >= rung.realized) scale = rung.scale;
	return scale;
}
function buildPlan(realizedNet, startedAtSec, nowSec) {
	const net = Number.isFinite(realizedNet) ? realizedNet : 0;
	let index = 0;
	for (let i = 0; i < BUILD_RUNGS.length; i++) if (net >= BUILD_RUNGS[i].realized) index = i;
	const current = BUILD_RUNGS[index];
	const next = BUILD_RUNGS[index + 1] ?? null;
	const span = next ? next.realized - current.realized : 1;
	const progress = next ? Math.min(1, Math.max(0, (net - current.realized) / span)) : 1;
	const minutes = Math.max(0, nowSec - startedAtSec) / 60;
	const pace = net > 0 && minutes > 0 ? net / minutes : 0;
	return {
		scale: current.scale,
		step: index + 1,
		steps: BUILD_RUNGS.length,
		nextRealized: next?.realized ?? null,
		progress,
		pace,
		target: 1,
		met: pace >= 1,
		realized: net
	};
}
var GENESIS = "00000000";
function fnv1a(input) {
	let h = 2166136261;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0).toString(16).padStart(8, "0");
}
function stable(value) {
	return Object.keys(value).sort().map((k) => `${k}:${String(value[k])}`).join("|");
}
function dayKeyFromUnix(unix) {
	return (/* @__PURE__ */ new Date(unix * 1e3)).toISOString().slice(0, 10);
}
function createBook(capital, now = 0) {
	const key = now > 0 ? dayKeyFromUnix(now) : "1970-01-01";
	return {
		cash: roundTo(capital, 8),
		position: null,
		realizedNet: 0,
		feesPaid: 0,
		peakEquity: roundTo(capital, 8),
		dayKey: key,
		dayStartEquity: roundTo(capital, 8),
		halts: [],
		emergency: false,
		events: [],
		seenOrderIds: [],
		settlementWatermark: 0,
		pendingPayout: 0,
		paidOut: 0,
		settlementIds: [],
		lastSweepDay: "",
		closedTrades: 0,
		wins: 0
	};
}
function equityOf(book, price) {
	return book.cash + (book.position?.qty ?? 0) * price;
}
function append(book, time, type, source, payload) {
	const prev = book.events.length > 0 ? book.events[book.events.length - 1].hash : GENESIS;
	const id = `${type}-${time}-${book.events.length}`;
	const event = {
		id,
		time,
		type,
		source,
		payload,
		prevHash: prev,
		hash: ""
	};
	event.hash = fnv1a(`${prev}|${id}|${time}|${type}|${stable(payload)}`);
	return {
		...book,
		events: [...book.events, event]
	};
}
function verifyChain(events) {
	let prev = GENESIS;
	for (const event of events) {
		const expect = fnv1a(`${prev}|${event.id}|${event.time}|${event.type}|${stable(event.payload)}`);
		if (event.prevHash !== prev || event.hash !== expect) return false;
		prev = event.hash;
	}
	return true;
}
function withHalts(book, price, time, config, source) {
	let next = book;
	const key = dayKeyFromUnix(time);
	const eq = equityOf(next, price);
	if (key !== next.dayKey) next = {
		...next,
		dayKey: key,
		dayStartEquity: roundTo(eq, 8),
		halts: next.halts.filter((h) => h !== "DAILY_LOSS")
	};
	const dayLoss = next.dayStartEquity > 0 ? (next.dayStartEquity - eq) / next.dayStartEquity : 0;
	const peak = Math.max(next.peakEquity, eq);
	const dd = peak > 0 ? (peak - eq) / peak : 0;
	const halts = new Set(next.halts);
	const hadDaily = halts.has("DAILY_LOSS");
	const hadDd = halts.has("DRAWDOWN");
	if (dayLoss >= config.maxDailyLoss) halts.add("DAILY_LOSS");
	if (dd >= config.maxDrawdown) halts.add("DRAWDOWN");
	next = {
		...next,
		peakEquity: roundTo(peak, 8),
		halts: [...halts]
	};
	if (!hadDaily && halts.has("DAILY_LOSS")) next = append(next, time, "RISK_HALT", source, {
		code: "DAILY_LOSS",
		dayLoss: roundTo(dayLoss, 6),
		limit: config.maxDailyLoss
	});
	if (!hadDd && halts.has("DRAWDOWN")) next = append(next, time, "RISK_HALT", source, {
		code: "DRAWDOWN",
		drawdown: roundTo(dd, 6),
		limit: config.maxDrawdown
	});
	return next;
}
function clientOrderId(time, side, price) {
	return `adl-${time}-${side}-${Math.round(price * 100)}`;
}
function sizeEntry(book, analysis, config) {
	if (!analysis.ready || analysis.atr == null) return {
		ok: false,
		reason: "No ATR"
	};
	const slip = config.slippageBps / 1e4;
	const fill = roundTo(analysis.price * (1 + slip), 2);
	const stopDist = Math.max(analysis.atr * config.atrMult, fill * .004);
	const stop = roundTo(fill - stopDist, 2);
	if (!(stop > 0) || !(fill > stop)) return {
		ok: false,
		reason: "Stop is not below entry"
	};
	const eq = equityOf(book, analysis.price);
	const scale = buildScale(book.realizedNet);
	let qty = eq * config.riskPerTrade * scale / (fill - stop);
	const cap = eq * config.maxPositionPct * scale / fill;
	const room = book.cash - config.minCashBuffer;
	const affordable = room > 0 ? room / (fill * (1 + config.takerFee)) : 0;
	qty = Math.min(qty, cap, affordable);
	qty = roundTo(qty, 8);
	if (!(qty > 0) || qty * fill < config.minNotionalUsd) return {
		ok: false,
		reason: "Size below minimum notional or cash buffer"
	};
	const feeIn = roundTo(qty * fill * config.takerFee, 8);
	const riskAmt = (fill - stop) * qty + feeIn + stop * qty * config.takerFee;
	let target = roundTo((config.minRewardRisk * riskAmt + fill * qty + feeIn) / (qty * (1 - config.takerFee)), 2);
	let reward = (target - fill) * qty - feeIn - target * qty * config.takerFee;
	let rewardRisk = riskAmt > 0 ? reward / riskAmt : 0;
	let guard = 0;
	while (rewardRisk + 1e-9 < config.minRewardRisk && guard < 8) {
		target = roundTo(target + .01, 2);
		reward = (target - fill) * qty - feeIn - target * qty * config.takerFee;
		rewardRisk = riskAmt > 0 ? reward / riskAmt : 0;
		guard += 1;
	}
	if (rewardRisk + 1e-9 < config.minRewardRisk) return {
		ok: false,
		reason: "Post-fee reward-to-risk is below the minimum"
	};
	if (book.position) return {
		ok: false,
		reason: "A position is already open"
	};
	if (book.halts.length > 0) return {
		ok: false,
		reason: `Halted: ${book.halts.join(",")}`
	};
	if (book.emergency) return {
		ok: false,
		reason: "Emergency shutdown"
	};
	return {
		ok: true,
		qty,
		fill,
		stop,
		target,
		feeIn,
		rewardRisk
	};
}
function closeAt(book, exitPrice, time, reason, config, source) {
	const pos = book.position;
	if (!pos) return book;
	const px = roundTo(exitPrice, 2);
	const proceeds = px * pos.qty;
	const feeOut = roundTo(proceeds * config.takerFee, 8);
	const cost = pos.entryPrice * pos.qty;
	const pnl = roundTo(proceeds - feeOut - cost - pos.feeIn, 8);
	let next = {
		...book,
		cash: roundTo(book.cash + proceeds - feeOut, 8),
		position: null,
		realizedNet: roundTo(book.realizedNet + pnl, 8),
		feesPaid: roundTo(book.feesPaid + feeOut, 8),
		closedTrades: book.closedTrades + 1,
		wins: book.wins + (pnl > 0 ? 1 : 0)
	};
	const orderId = clientOrderId(time, "SELL", px);
	next = recordOrderCycle(next, time, "SELL", orderId, pos.qty, px, feeOut, source, reason);
	next = append(next, time, "POSITION_CLOSED", source, {
		positionId: pos.id,
		exit: px,
		qty: pos.qty,
		pnl,
		feeOut,
		reason,
		setupScore: pos.setupScore
	});
	return next;
}
function recordOrderCycle(book, time, side, orderId, qty, price, fee, source, reason) {
	if (book.seenOrderIds.includes(orderId)) return append(book, time, "ORDER_REJECTED", source, {
		clientOrderId: orderId,
		reason: "duplicate client order id"
	});
	let next = append(book, time, "ORDER_PROPOSED", source, {
		clientOrderId: orderId,
		side,
		reason
	});
	next = append(next, time, "ORDER_AUTHORIZED", source, {
		clientOrderId: orderId,
		side,
		authority: "paper-risk-engine"
	});
	next = append(next, time, "ORDER_SUBMITTED", source, {
		clientOrderId: orderId,
		side
	});
	const filled = markFilled({
		clientOrderId: orderId,
		productId: "BTC-USD",
		side,
		status: "SUBMITTED",
		fill: null
	}, {
		price,
		qty,
		fee
	});
	next = append(next, time, "ORDER_FILLED", source, {
		clientOrderId: orderId,
		side,
		price: filled.fill.price,
		qty: filled.fill.qty,
		fee: filled.fill.fee
	});
	return {
		...next,
		seenOrderIds: [...next.seenOrderIds, orderId]
	};
}
function markFilled(order, fill) {
	if (!fill || !(fill.qty > 0) || !(fill.price > 0) || !Number.isFinite(fill.fee) || fill.fee < 0) throw new Error("Refuse fill: price, size, and fee were not confirmed");
	return {
		...order,
		status: "FILLED",
		fill: {
			price: fill.price,
			qty: fill.qty,
			fee: fill.fee
		}
	};
}
function openFrom(book, analysis, config, source) {
	const sized = sizeEntry(book, analysis, config);
	if (!sized.ok) {
		const last = book.events[book.events.length - 1];
		if (last?.type === "ENTRY_REJECTED" && last.payload.reason === sized.reason) return book;
		return append(book, analysis.time, "ENTRY_REJECTED", source, { reason: sized.reason });
	}
	const orderId = clientOrderId(analysis.time, "BUY", sized.fill);
	if (book.seenOrderIds.includes(orderId)) return append(book, analysis.time, "ORDER_REJECTED", source, {
		clientOrderId: orderId,
		reason: "duplicate client order id"
	});
	const position = {
		id: `pos-${analysis.time}`,
		openedAt: analysis.time,
		qty: sized.qty,
		entryPrice: sized.fill,
		feeIn: sized.feeIn,
		stop: sized.stop,
		target: sized.target,
		clientOrderId: orderId,
		strategyVersion: config.strategyVersion,
		reasons: analysis.reasons.slice(0, 6),
		setupScore: analysis.setupScore
	};
	let next = {
		...book,
		cash: roundTo(book.cash - sized.qty * sized.fill - sized.feeIn, 8),
		position,
		feesPaid: roundTo(book.feesPaid + sized.feeIn, 8)
	};
	next = recordOrderCycle(next, analysis.time, "BUY", orderId, sized.qty, sized.fill, sized.feeIn, source, analysis.freshTrigger ?? "entry");
	next = append(next, analysis.time, "POSITION_OPENED", source, {
		positionId: position.id,
		qty: position.qty,
		entry: position.entryPrice,
		stop: position.stop,
		target: position.target,
		rewardRisk: roundTo(sized.rewardRisk, 4),
		setupScore: analysis.setupScore
	});
	return next;
}
function applyAnalysis(book, analysis, candle, config, opts) {
	if (!verifyChain(book.events)) return book;
	let next = withHalts(book, candle.close, candle.time, config, opts.source);
	const openedAtStart = book.position;
	const slip = config.slippageBps / 1e4;
	if (next.position && opts.protect) {
		const pos = next.position;
		const stopHit = candle.low <= pos.stop;
		const targetHit = candle.high >= pos.target;
		if (stopHit) {
			const exit = (candle.open < pos.stop ? Math.min(pos.stop, candle.open) : pos.stop) * (1 - slip);
			next = closeAt(next, exit, candle.time, "STOP", config, opts.source);
		} else if (targetHit) next = closeAt(next, pos.target, candle.time, "TARGET", config, opts.source);
		else if (analysis.action === "EXIT_LONG" || analysis.regime === "CRASH") {
			const why = analysis.regime === "CRASH" ? "CRASH" : analysis.reasons[0] ?? "EXIT";
			next = closeAt(next, candle.close * (1 - slip), candle.time, why, config, opts.source);
		}
	}
	if (openedAtStart && !next.position) return next;
	if (!next.position && opts.allowEntries && analysis.action === "ENTER_LONG") {
		if (next.emergency || next.halts.length > 0) {
			const reason = next.emergency ? "Emergency shutdown" : `Halted: ${next.halts.join(",")}`;
			const last = next.events[next.events.length - 1];
			if (last?.type === "ENTRY_REJECTED" && last.payload.reason === reason) return next;
			return append(next, candle.time, "ENTRY_REJECTED", opts.source, { reason });
		}
		return openFrom(next, analysis, config, opts.source);
	}
	return next;
}
function stepCandle(book, snap, index, config, opts) {
	return applyAnalysis(book, applyNews(analyzeAt(snap, index), opts.newsShock === true, opts.newsNote ?? "News shock"), snap.candles[index], config, opts);
}
function runSequence(candles, config, opts, from = 60) {
	const snap = buildSnapshot(candles);
	let book = createBook(config.startingCapital, candles[0]?.time ?? 0);
	for (let i = from; i < candles.length; i++) book = stepCandle(book, snap, i, config, opts);
	return book;
}
function foldStats(trades, name, from, to, equityPath) {
	const wins = trades.filter((t) => t.pnl > 0);
	const losses = trades.filter((t) => t.pnl < 0);
	const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
	const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
	let peak = equityPath[0] ?? 0;
	let maxDd = 0;
	for (const eq of equityPath) {
		peak = Math.max(peak, eq);
		if (peak > 0) maxDd = Math.max(maxDd, (peak - eq) / peak);
	}
	return {
		name,
		from,
		to,
		trades: trades.length,
		wins: wins.length,
		net: roundTo(trades.reduce((s, t) => s + t.pnl, 0), 2),
		fees: roundTo(trades.reduce((s, t) => s + t.fees, 0), 2),
		maxDrawdown: roundTo(maxDd, 4),
		profitFactor: grossLoss > 0 ? roundTo(grossWin / grossLoss, 3) : grossWin > 0 ? 999 : 0
	};
}
function runBacktest(candles, config = DEFAULT_CONFIG) {
	const warmup = 60;
	const snap = buildSnapshot(candles);
	const start = Math.min(warmup, Math.max(0, candles.length - 1));
	let book = createBook(config.startingCapital, candles[start]?.time ?? 0);
	const trades = [];
	const path = [];
	let openFee = 0;
	for (let i = start; i < candles.length; i++) {
		const before = book.position;
		book = stepCandle(book, snap, i, config, {
			allowEntries: true,
			protect: true,
			source: "backtest"
		});
		path.push(equityOf(book, candles[i].close));
		if (!before && book.position) openFee = book.position.feeIn;
		if (before && !book.position) {
			const closed = book.events.filter((e) => e.type === "POSITION_CLOSED").at(-1);
			const pnl = Number(closed?.payload.pnl ?? 0);
			const feeOut = Number(closed?.payload.feeOut ?? 0);
			trades.push({
				openedAt: before.openedAt,
				closedAt: candles[i].time,
				entry: before.entryPrice,
				exit: Number(closed?.payload.exit ?? candles[i].close),
				qty: before.qty,
				pnl,
				fees: roundTo(openFee + feeOut, 8),
				reason: String(closed?.payload.reason ?? ""),
				setupScore: before.setupScore,
				fold: 0
			});
		}
	}
	const usableFrom = start;
	const usableTo = candles.length - 1;
	const span = Math.max(1, usableTo - usableFrom);
	const cut = usableFrom + Math.floor(span * .7);
	const markFold = (t) => {
		t.fold = t.closedAt <= (candles[cut]?.time ?? 0) ? 0 : 1;
	};
	trades.forEach(markFold);
	const foldCount = 3;
	const foldSize = Math.floor(span / foldCount);
	const folds = [];
	for (let f = 0; f < foldCount; f++) {
		const a = usableFrom + f * foldSize;
		const b = f === 2 ? usableTo : usableFrom + (f + 1) * foldSize - 1;
		const fromT = candles[a]?.time ?? 0;
		const toT = candles[b]?.time ?? 0;
		const subset = trades.filter((t) => t.closedAt >= fromT && t.closedAt <= toT);
		folds.push(foldStats(subset, `Fold ${f + 1}`, fromT, toT, path.slice(a - start, b - start + 1)));
	}
	const inTrades = trades.filter((t) => t.fold === 0);
	const outTrades = trades.filter((t) => t.fold === 1);
	const calibration = [
		1,
		2,
		3,
		4,
		5
	].map((score) => {
		const rows = trades.filter((t) => t.setupScore === score);
		return {
			score,
			trades: rows.length,
			wins: rows.filter((t) => t.pnl > 0).length
		};
	});
	return {
		strategyVersion: config.strategyVersion,
		bars: candles.length,
		warmup,
		feeRate: config.takerFee,
		slippageBps: config.slippageBps,
		folds,
		inSample: foldStats(inTrades, "In-sample 70%", candles[usableFrom]?.time ?? 0, candles[cut]?.time ?? 0, path.slice(0, Math.max(1, cut - start))),
		outOfSample: foldStats(outTrades, "Out-of-sample 30%", candles[cut]?.time ?? 0, candles[usableTo]?.time ?? 0, path.slice(Math.max(0, cut - start))),
		trades,
		calibration,
		note: "Fixed rules. Fees and slippage are charged. Folds are evaluation windows, not optimized parameters. This is not a forecast and not a profit claim."
	};
}
function assessSettlement(book, config, opts) {
	const check = assertApprovedDestination(APPROVED_SOLANA_USDC, "solana", "USDC", SOLANA_USDC_MINT);
	const net = roundTo(book.realizedNet, 2);
	const empty = {
		cumulativeNet: net,
		increment: 0,
		share: 0,
		pending: book.pendingPayout,
		freeCash: roundTo(Math.max(0, book.cash - config.minCashBuffer), 2),
		paid: 0,
		destination: APPROVED_SOLANA_USDC,
		network: "solana",
		asset: "USDC",
		mint: SOLANA_USDC_MINT,
		txSignature: null
	};
	if (!verifyChain(book.events)) return {
		book,
		decision: {
			...empty,
			status: "CHAIN_BROKEN",
			note: "The ledger hash chain does not check out. No payout was recorded."
		}
	};
	const increment = roundTo(net - book.settlementWatermark, 2);
	const share = increment > 0 ? roundTo(increment * config.payoutRatio, 2) : 0;
	const entitled = roundTo(Math.max(0, net) * config.payoutRatio - book.paidOut, 2);
	let pending = roundTo(Math.max(0, entitled), 2);
	let watermark = book.settlementWatermark;
	let next = book;
	const room = roundTo(net - book.paidOut, 2);
	if (net > watermark) watermark = net;
	if (pending > Math.max(0, room)) pending = roundTo(Math.max(0, room), 2);
	const base = {
		cumulativeNet: net,
		increment,
		share,
		pending,
		freeCash: roundTo(Math.max(0, book.cash - config.minCashBuffer), 2),
		paid: 0,
		destination: APPROVED_SOLANA_USDC,
		network: "solana",
		asset: "USDC",
		mint: SOLANA_USDC_MINT,
		txSignature: null
	};
	if (!check.ok) return {
		book,
		decision: {
			...base,
			status: "BLOCKED_DESTINATION",
			note: check.reasons.join(" ")
		}
	};
	if (pending < book.pendingPayout) {
		next = {
			...book,
			pendingPayout: pending
		};
		if (opts.record && pending !== book.pendingPayout) next = append(next, opts.time, "PAYOUT_CLAWBACK", opts.source, {
			pending,
			realizedNet: net
		});
		return {
			book: next,
			decision: {
				...base,
				pending,
				status: increment < 0 ? "LOSS_RECOVERY" : "CLAWED_BACK",
				note: "Losses are recovered before any new profit is distributable. Principal is not withdrawn."
			}
		};
	}
	if (increment < 0 && pending <= book.pendingPayout) return {
		book,
		decision: {
			...base,
			status: "LOSS_RECOVERY",
			note: "Losses are recovered before any new profit is distributable. Principal is not withdrawn."
		}
	};
	if (increment <= 0 && pending <= 0) return {
		book,
		decision: {
			...base,
			status: "NO_PROFIT",
			note: "No new realized profit. Nothing is withdrawn."
		}
	};
	next = {
		...book,
		pendingPayout: pending,
		settlementWatermark: watermark
	};
	if (!opts.destinationVerified) return {
		book: opts.record ? next : book,
		decision: {
			...base,
			status: "BLOCKED_DESTINATION",
			note: "Owner has not confirmed the Cash App Solana address."
		}
	};
	if (!opts.authorized) return {
		book: opts.record ? next : book,
		decision: {
			...base,
			status: "BLOCKED_AUTH",
			note: "Automated paper settlement is not authorized. Profit stays pending."
		}
	};
	if (!opts.record) return {
		book,
		decision: {
			...base,
			status: pending + share >= config.minWithdrawalUsd ? "ACCUMULATING" : "BELOW_MINIMUM",
			note: "Preview only. Ledger not updated."
		}
	};
	if (pending < config.minWithdrawalUsd) {
		if (pending !== book.pendingPayout || watermark !== book.settlementWatermark) next = append(next, opts.time, "PAYOUT_ACCRUED", opts.source, {
			pending,
			minimum: config.minWithdrawalUsd,
			destination: APPROVED_SOLANA_USDC,
			network: "solana",
			asset: "USDC"
		});
		return {
			book: next,
			decision: {
				...base,
				pending,
				status: "BELOW_MINIMUM",
				note: `Pending ${pending.toFixed(2)} is below the ${config.minWithdrawalUsd.toFixed(2)} minimum.`
			}
		};
	}
	const free = roundTo(Math.max(0, next.cash - config.minCashBuffer), 2);
	if (free < config.minWithdrawalUsd) {
		if (pending !== book.pendingPayout || watermark !== book.settlementWatermark) next = append(next, opts.time, "PAYOUT_ACCRUED", opts.source, {
			pending,
			free,
			reason: "cash reserved"
		});
		return {
			book: next,
			decision: {
				...base,
				freeCash: free,
				status: "INSUFFICIENT_CASH",
				note: "Cash is reserved for the buffer or an open position."
			}
		};
	}
	const pay = roundTo(Math.min(pending, free), 2);
	const sweepDay = dayKeyFromUnix(opts.time);
	if ((next.lastSweepDay ?? "") === sweepDay) {
		if (pending !== book.pendingPayout || watermark !== book.settlementWatermark) next = append({
			...next,
			pendingPayout: pending,
			settlementWatermark: watermark
		}, opts.time, "PAYOUT_ACCRUED", opts.source, {
			pending,
			sweepDay,
			reason: "one sweep per UTC day"
		});
		else next = {
			...next,
			pendingPayout: pending,
			settlementWatermark: watermark
		};
		return {
			book: next,
			decision: {
				...base,
				pending,
				freeCash: free,
				status: "WAITING_NEXT_DAY",
				note: "A sweep was already marked today. The rest waits for the next UTC day. Nothing was sent."
			}
		};
	}
	const id = `stl-${Math.round(watermark * 100)}-${Math.round(pay * 100)}-${next.paidOut.toFixed(2)}`;
	if (next.settlementIds.includes(id)) return {
		book: next,
		decision: {
			...base,
			status: "DUPLICATE",
			note: "This settlement id was already recorded."
		}
	};
	next = {
		...next,
		cash: roundTo(next.cash - pay, 8),
		pendingPayout: roundTo(pending - pay, 2),
		paidOut: roundTo(next.paidOut + pay, 2),
		settlementIds: [...next.settlementIds, id],
		lastSweepDay: sweepDay
	};
	next = append(next, opts.time, "USDC_CONVERT", opts.source, {
		usd: pay,
		usdc: pay,
		rate: 1,
		note: "paper mark"
	});
	next = append(next, opts.time, "WITHDRAWAL_RECORDED", opts.source, {
		settlementId: id,
		amount: pay,
		asset: "USDC",
		network: "solana",
		destination: APPROVED_SOLANA_USDC,
		mint: SOLANA_USDC_MINT,
		txSignature: null,
		status: "PAPER_LEDGER_ONLY"
	});
	return {
		book: next,
		decision: {
			...base,
			pending: next.pendingPayout,
			paid: pay,
			freeCash: roundTo(Math.max(0, next.cash - config.minCashBuffer), 2),
			status: "RECORDED_PAPER",
			note: "Paper ledger only. No Solana transaction was broadcast."
		}
	};
}
function setEmergency(book, on, time) {
	if (!verifyChain(book.events)) return book;
	if (book.emergency === on) return book;
	return append({
		...book,
		emergency: on
	}, time, on ? "EMERGENCY_ON" : "EMERGENCY_CLEARED", "owner", { emergency: on });
}
function unrealized(book, price, takerFee = 0) {
	if (!book.position) return 0;
	const pos = book.position;
	const gross = (price - pos.entryPrice) * pos.qty;
	const exitFee = price * pos.qty * Math.max(0, takerFee);
	return roundTo(gross - exitFee, 2);
}
function drawdown(book, price) {
	const eq = equityOf(book, price);
	const peak = Math.max(book.peakEquity, eq);
	if (peak <= 0) return 0;
	return (peak - eq) / peak;
}
var createSsrRpc = (functionId) => {
	const url = "/_serverFn/" + functionId;
	const serverFnMeta = { id: functionId };
	const fn = async (...args) => {
		return (await getServerFnById(functionId, { origin: "server" }))(...args);
	};
	return Object.assign(fn, {
		url,
		serverFnMeta,
		[TSS_SERVER_FUNCTION]: true
	});
};
var fetchMarket = createServerFn({ method: "GET" }).handler(createSsrRpc("a6eda8ba56e67e5554ad9d89a791655f45c97cbd7c37c474b0f994145e7ab731"));
var fetchDaily = createServerFn({ method: "GET" }).handler(createSsrRpc("75067c53d566cb559ff3c8920e074ac245ca8b19fb9cbf5f1aa57658ba421d0e"));
var explainBook = createServerFn({ method: "POST" }).validator((input) => {
	if (!input || typeof input.brief !== "string" || input.brief.trim().length < 20) throw new Error("Brief is required");
	return { brief: input.brief.slice(0, 3500) };
}).handler(createSsrRpc("688c351c1f0517834a3e1f4ea02aa2b169ef472996e8c60e2df576f1a196e646"));
var dispatchHook = createServerFn({ method: "POST" }).validator((input) => {
	const inspected = inspectWebhookUrl(input?.url ?? "");
	if (!inspected.ok) throw new Error(inspected.error);
	return {
		url: inspected.url,
		host: inspected.host,
		kind: inspected.kind,
		event: sanitizeEvent(input.event)
	};
}).handler(createSsrRpc("1c67beb2d100fd4f9362850c1c5ce3d6d993be82561322a315adf3ef85efa6f3"));
var fetchCoinbaseLink = createServerFn({ method: "GET" }).handler(createSsrRpc("9f524c90d3373fb302ec1383c9a3b2e6ab41608bece97af06f92e8021da836ec"));
var fetchGuide = createServerFn({ method: "GET" }).handler(createSsrRpc("ff1376017ec8b2fd2aed6280bc1b77f3fa92cce6e2c9530233372b2518be6798"));
function closedOnly(candles, nowSec, seconds) {
	const bucket = nowSec - nowSec % seconds;
	return candles.filter((c) => c.time < bucket);
}
function settleIf(book, config, time, verified, authorized) {
	return assessSettlement(book, config, {
		record: verified && authorized,
		destinationVerified: verified,
		authorized,
		time,
		source: "live"
	});
}
var useDesk = create()(persist((set, get) => ({
	hydrated: false,
	config: DEFAULT_CONFIG,
	mode: "STOPPED",
	book: createBook(DEFAULT_CONFIG.startingCapital),
	armedThrough: null,
	destinationVerified: false,
	firstTestAcknowledged: false,
	automatedPayoutsAuthorized: false,
	backtest: null,
	lastSettlement: null,
	feedLive: true,
	newsShock: false,
	newsNote: "",
	hooks: [],
	setHydrated: () => set({ hydrated: true }),
	setMode: (mode) => {
		const time = Math.floor(Date.now() / 1e3);
		const prev = get().mode;
		if (mode === "EMERGENCY") {
			set({
				mode,
				book: setEmergency(get().book, true, time)
			});
			return;
		}
		set({
			mode,
			book: get().book.emergency ? setEmergency(get().book, false, time) : get().book,
			armedThrough: mode === "STOPPED" || prev === "STOPPED" ? null : get().armedThrough
		});
	},
	setFeedLive: (on) => set({ feedLive: on }),
	setNews: (shock, note) => set({
		newsShock: shock,
		newsNote: note
	}),
	addHook: (url) => {
		const inspected = inspectWebhookUrl(url);
		if (!inspected.ok) return inspected;
		const current = get().hooks;
		if (current.some((hook) => hook.url === inspected.url)) return {
			ok: false,
			error: "That webhook is already saved."
		};
		if (current.length >= 4) return {
			ok: false,
			error: "Four webhooks is the limit."
		};
		set({ hooks: [...current, {
			id: `h-${Date.now().toString(36)}`,
			url: inspected.url,
			kind: inspected.kind
		}] });
		return { ok: true };
	},
	removeHook: (id) => set({ hooks: get().hooks.filter((hook) => hook.id !== id) }),
	updateConfig: (patch) => {
		const next = {
			...get().config,
			...patch
		};
		next.riskPerTrade = clamp(next.riskPerTrade, .001, .02);
		next.maxDailyLoss = clamp(next.maxDailyLoss, .005, .1);
		next.maxDrawdown = clamp(next.maxDrawdown, .01, .25);
		next.maxConcurrent = 1;
		next.minRewardRisk = clamp(next.minRewardRisk, 1, 4);
		next.maxPositionPct = clamp(next.maxPositionPct, .05, .5);
		next.takerFee = clamp(next.takerFee, entryTier("US").taker, .02);
		next.slippageBps = clamp(next.slippageBps, 0, 50);
		next.atrMult = clamp(next.atrMult, .5, 4);
		next.payoutRatio = clamp(next.payoutRatio, 0, 1);
		next.minWithdrawalUsd = clamp(next.minWithdrawalUsd, 1, 1e3);
		next.minCashBuffer = clamp(next.minCashBuffer, 0, 1e5);
		next.startingCapital = clamp(next.startingCapital, 100, 1e6);
		set({
			config: next,
			book: get().book.events.length === 0 ? createBook(next.startingCapital) : get().book
		});
	},
	resetPaper: () => {
		const capital = get().config.startingCapital;
		set({
			book: createBook(capital, Math.floor(Date.now() / 1e3)),
			mode: "STOPPED",
			armedThrough: null,
			lastSettlement: null,
			backtest: null
		});
	},
	armIfNeeded: (hourly, nowSec) => {
		if (get().armedThrough != null) return;
		set({ armedThrough: closedOnly(hourly, nowSec, 3600).at(-1)?.time ?? null });
	},
	onMarket: (hourly, nowSec) => {
		const state = get();
		if (state.mode === "STOPPED") return;
		if (!verifyChain(state.book.events)) return;
		const closed = closedOnly(hourly, nowSec, 3600);
		if (state.armedThrough == null) {
			set({ armedThrough: closed.at(-1)?.time ?? null });
			return;
		}
		const fresh = closed.filter((c) => c.time > state.armedThrough);
		if (fresh.length === 0) return;
		let book = state.book;
		const allow = state.mode === "RUNNING";
		for (const candle of fresh) {
			const history = hourly.filter((c) => c.time <= candle.time).sort((a, b) => a.time - b.time);
			if (history.length < 61) continue;
			const snap = buildSnapshot(history);
			book = stepCandle(book, snap, history.length - 1, state.config, {
				allowEntries: allow,
				protect: true,
				source: "live",
				newsShock: state.newsShock,
				newsNote: state.newsNote
			});
			const settled = settleIf(book, state.config, candle.time, state.destinationVerified, state.automatedPayoutsAuthorized && state.firstTestAcknowledged);
			book = settled.book;
			set({ lastSettlement: settled.decision });
		}
		set({
			book,
			armedThrough: fresh[fresh.length - 1].time
		});
	},
	replayRecent: (hourly, nowSec, bars) => {
		const closed = closedOnly(hourly, nowSec, 3600);
		if (closed.length < 70) return;
		if (!verifyChain(get().book.events)) return;
		const from = Math.max(60, closed.length - bars);
		const traded = runSequence(closed.slice(0, closed.length), get().config, {
			allowEntries: true,
			protect: true,
			source: "replay"
		}, from);
		const time = latestAnalysis(closed)?.time ?? nowSec;
		const settled = settleIf(traded, get().config, time, get().destinationVerified, get().automatedPayoutsAuthorized && get().firstTestAcknowledged);
		set({
			book: settled.book,
			lastSettlement: settled.decision,
			armedThrough: closed[closed.length - 1].time,
			mode: "PAUSED"
		});
	},
	verifyDestination: (checked) => set({ destinationVerified: checked }),
	acknowledgeFirstTest: (checked) => set({
		firstTestAcknowledged: checked,
		automatedPayoutsAuthorized: checked ? get().automatedPayoutsAuthorized : false
	}),
	setAutomated: (on) => {
		if (on && (!get().destinationVerified || !get().firstTestAcknowledged)) return;
		set({ automatedPayoutsAuthorized: on });
	},
	settle: (time) => {
		const state = get();
		if (!verifyChain(state.book.events)) return;
		const result = assessSettlement(state.book, state.config, {
			record: state.destinationVerified && state.automatedPayoutsAuthorized && state.firstTestAcknowledged,
			destinationVerified: state.destinationVerified,
			authorized: state.automatedPayoutsAuthorized && state.firstTestAcknowledged,
			time,
			source: "owner"
		});
		set({
			book: result.book,
			lastSettlement: result.decision
		});
	},
	storeBacktest: (report) => set({ backtest: report })
}), {
	name: "adl-btc-trader-v1",
	partialize: (state) => ({
		config: state.config,
		mode: state.mode === "RUNNING" ? "PAUSED" : state.mode,
		book: state.book,
		armedThrough: state.armedThrough,
		destinationVerified: state.destinationVerified,
		firstTestAcknowledged: state.firstTestAcknowledged,
		automatedPayoutsAuthorized: state.automatedPayoutsAuthorized,
		backtest: state.backtest ? {
			...state.backtest,
			trades: state.backtest.trades.slice(-40)
		} : null,
		lastSettlement: state.lastSettlement,
		feedLive: state.feedLive,
		newsShock: state.newsShock,
		newsNote: state.newsNote,
		hooks: state.hooks
	}),
	onRehydrateStorage: () => (state) => {
		state?.setHydrated();
		if (!state) return;
		const patch = {};
		if (state.config.takerFee === .006) patch.takerFee = entryTier("US").taker;
		if (state.config.payoutRatio === .5) patch.payoutRatio = .1;
		if (patch.takerFee != null || patch.payoutRatio != null) state.updateConfig(patch);
	}
}));
function clamp(n, min, max) {
	if (!Number.isFinite(n)) return min;
	return Math.min(max, Math.max(min, n));
}
var PLATFORM_FEE = .1;
function cents(value) {
	return Math.round(value * 100) / 100;
}
/** Closed profit only. A loss marks nothing. Nothing in this split is transferred. */
function seatSplit(closedProfit, seat) {
	const profit = cents(Math.max(0, closedProfit));
	if (seat === "operator") {
		const toOperator = cents(profit * PLATFORM_FEE);
		return {
			seat,
			feeRate: 0,
			toOperator,
			traderKeeps: cents(profit - toOperator),
			note: "Operator seat. No platform fee. The 10% mark is this account's own Cash App sweep, and it is not sent."
		};
	}
	const toOperator = cents(profit * PLATFORM_FEE);
	return {
		seat,
		feeRate: PLATFORM_FEE,
		toOperator,
		traderKeeps: cents(profit - toOperator),
		note: "Guest seat. 10% of closed profit is marked for the operator. The guest keeps the rest. Nothing is sent."
	};
}
var KRAKEN_STARTER_TAKER = .004;
function betterCross(coinbase, kraken, coinbaseFee, krakenFee, slippageBps) {
	const coinbaseToKraken = leg("coinbase", coinbase.ask, coinbaseFee, "kraken", kraken.bid, krakenFee, slippageBps);
	const krakenToCoinbase = leg("kraken", kraken.ask, krakenFee, "coinbase", coinbase.bid, coinbaseFee, slippageBps);
	return coinbaseToKraken.netPerBtc >= krakenToCoinbase.netPerBtc ? coinbaseToKraken : krakenToCoinbase;
}
/** What one max-size cross would pay if repeated every minute. A loss is not income. */
function paceAtSize(netPerBtc, equity, maxPositionPct, price) {
	const notional = Math.max(0, equity) * Math.max(0, maxPositionPct);
	const btc = price > 0 ? notional / price : 0;
	const perCross = btc * netPerBtc;
	const earnedPerMinute = perCross > 0 ? perCross : 0;
	return {
		notional,
		btc,
		perCross,
		earnedPerMinute,
		meetsDollar: earnedPerMinute >= 1
	};
}
function leg(buyVenue, buyAsk, buyFee, sellVenue, sellBid, sellFee, slippageBps) {
	const grossPerBtc = sellBid - buyAsk;
	const feePerBtc = buyAsk * buyFee + sellBid * sellFee;
	const slipPerBtc = (buyAsk + sellBid) * (slippageBps / 1e4);
	return {
		buyVenue,
		sellVenue,
		grossPerBtc,
		feePerBtc,
		slipPerBtc,
		netPerBtc: grossPerBtc - feePerBtc - slipPerBtc
	};
}
var TABS = [
	{
		id: "position",
		label: "Position"
	},
	{
		id: "ledger",
		label: "Ledger"
	},
	{
		id: "test",
		label: "Backtest"
	},
	{
		id: "settle",
		label: "USDC"
	},
	{
		id: "audit",
		label: "Audit"
	},
	{
		id: "hooks",
		label: "Hooks"
	},
	{
		id: "rules",
		label: "Rules"
	},
	{
		id: "script",
		label: "Script"
	},
	{
		id: "coinbase",
		label: "Accounts"
	}
];
var DOORS = [
	{
		name: "Coinbase API keys",
		href: "https://portal.cdp.coinbase.com/api-keys/secret",
		detail: "Opens Coinbase and asks you to sign in. The key page is Secret API keys. This app never sees the password."
	},
	{
		name: "Kraken API keys",
		href: "https://www.kraken.com/u/security/api",
		detail: "Opens Kraken Settings → API and asks you to sign in. This desk only reads Kraken's public price."
	},
	{
		name: "Cash App",
		href: "https://cash.app/login",
		detail: "Opens Cash App sign-in. Copy the Solana address that receives USDC. Cash App has no API on this desk."
	},
	{
		name: "Stripe API keys",
		href: "https://dashboard.stripe.com/apikeys",
		detail: "Opens Stripe and asks you to sign in, then shows API keys. Stripe is not connected to trading."
	},
	{
		name: "Plaid",
		href: "https://dashboard.plaid.com/developers/keys",
		detail: "Opens Plaid and asks you to sign in, then shows the client id and secret. This desk has no Plaid keys, so no bank is linked."
	},
	{
		name: "PayPal",
		href: "https://www.paypal.com/signin",
		detail: "Opens PayPal sign-in. PayPal is not connected to trading."
	}
];
function Terminal() {
	const desk = useDesk();
	const [market, setMarket] = (0, import_react.useState)(null);
	const [marketError, setMarketError] = (0, import_react.useState)(null);
	const [tab, setTab] = (0, import_react.useState)("position");
	const [ai, setAi] = (0, import_react.useState)(null);
	const [aiError, setAiError] = (0, import_react.useState)(null);
	const [aiBusy, setAiBusy] = (0, import_react.useState)(false);
	const [testBusy, setTestBusy] = (0, import_react.useState)(false);
	const [testError, setTestError] = (0, import_react.useState)(null);
	const [confirmStop, setConfirmStop] = (0, import_react.useState)(false);
	const [confirmReplay, setConfirmReplay] = (0, import_react.useState)(false);
	const [confirmReset, setConfirmReset] = (0, import_react.useState)(false);
	const [hookBusy, setHookBusy] = (0, import_react.useState)(false);
	const [hookNote, setHookNote] = (0, import_react.useState)(null);
	const [link, setLink] = (0, import_react.useState)(null);
	const [linkError, setLinkError] = (0, import_react.useState)(null);
	const [linkBusy, setLinkBusy] = (0, import_react.useState)(false);
	const [guide, setGuide] = (0, import_react.useState)(null);
	async function checkLink() {
		setLinkBusy(true);
		setLinkError(null);
		try {
			setLink(await fetchCoinbaseLink());
		} catch {
			setLinkError("Coinbase could not be checked.");
		}
		setLinkBusy(false);
	}
	(0, import_react.useEffect)(() => {
		if (!desk.hydrated || !desk.feedLive) return;
		let stop = false;
		const load = async () => {
			const result = await fetchMarket();
			if (stop) return;
			if (result.ok) {
				setMarket(result);
				setMarketError(null);
			} else setMarketError(result.error);
		};
		load();
		const id = window.setInterval(() => void load(), 3e4);
		return () => {
			stop = true;
			window.clearInterval(id);
		};
	}, [desk.hydrated, desk.feedLive]);
	(0, import_react.useEffect)(() => {
		if (!desk.hydrated) return;
		let stop = false;
		const load = async () => {
			try {
				const next = await fetchGuide();
				if (stop) return;
				setGuide(next);
				useDesk.getState().setNews(next.shock, next.note);
			} catch {
				if (!stop) setGuide(null);
			}
		};
		load();
		const id = window.setInterval(() => void load(), 6e5);
		return () => {
			stop = true;
			window.clearInterval(id);
		};
	}, [desk.hydrated]);
	(0, import_react.useEffect)(() => {
		if (tab !== "coinbase" || link || linkBusy) return;
		checkLink();
	}, [
		tab,
		link,
		linkBusy
	]);
	(0, import_react.useEffect)(() => {
		if (!market || !desk.hydrated || !desk.feedLive) return;
		useDesk.getState().onMarket(market.hourly, Math.floor(Date.now() / 1e3));
	}, [
		market,
		desk.mode,
		desk.hydrated,
		desk.feedLive
	]);
	const closed = (0, import_react.useMemo)(() => {
		if (!market) return [];
		const now = Math.floor(Date.now() / 1e3);
		const hour = now - now % 3600;
		return market.hourly.filter((c) => c.time < hour);
	}, [market]);
	const analysis = (0, import_react.useMemo)(() => closed.length ? latestAnalysis(closed) : null, [closed]);
	const price = market?.price ?? analysis?.price ?? 0;
	const equity = price > 0 ? equityOf(desk.book, price) : desk.book.cash;
	const openPnl = price > 0 ? unrealized(desk.book, price, desk.config.takerFee) : 0;
	const dd = price > 0 ? drawdown(desk.book, price) : 0;
	const chainOk = verifyChain(desk.book.events);
	const chart = closed.slice(-72).map((c) => ({
		label: (/* @__PURE__ */ new Date(c.time * 1e3)).toLocaleString("en-US", {
			month: "short",
			day: "numeric",
			hour: "numeric"
		}),
		close: c.close
	}));
	async function review() {
		if (!analysis || !market) return;
		setAiBusy(true);
		setAiError(null);
		const brief = [
			`BTC-USD ${market.price.toFixed(2)}, 24h ${(market.change24h * 100).toFixed(2)}%.`,
			`Regime ${analysis.regime}. Setup ${analysis.setupScore}/5. Action ${analysis.action}.`,
			`RSI ${analysis.rsi?.toFixed(1) ?? "n/a"}. ATR ${analysis.atr?.toFixed(2) ?? "n/a"}.`,
			`Reasons: ${analysis.reasons.join("; ") || "none"}.`,
			`Conflicts: ${analysis.conflicts.join("; ") || "none"}.`,
			`Votes: ${analysis.votes.map((v) => `${v.name}=${v.side}`).join(", ")}.`,
			desk.backtest ? `Daily simulation out-of-sample net ${desk.backtest.outOfSample.net} on ${desk.backtest.outOfSample.trades} trades. Not a forecast.` : "No backtest has been run this session.",
			`Paper equity ${equity.toFixed(2)}. Halts ${desk.book.halts.join(",") || "none"}. Emergency ${desk.book.emergency}.`,
			"Risk defaults: 0.5% per trade, 2% daily loss, 5% drawdown, one position, no leverage."
		].join(" ");
		try {
			const result = await explainBook({ data: { brief } });
			setAiBusy(false);
			if (result.ok) setAi(result.text);
			else setAiError(result.error);
		} catch {
			setAiBusy(false);
			setAiError("AI review could not be reached.");
		}
	}
	async function runTest() {
		setTestBusy(true);
		setTestError(null);
		const history = await fetchDaily();
		if (!history.ok) {
			setTestBusy(false);
			setTestError(history.error);
			return;
		}
		const report = runBacktest(history.daily, desk.config);
		desk.storeBacktest(report);
		setTestBusy(false);
		setTab("test");
	}
	function snapshotEvent(name, note) {
		return {
			event: name,
			mode: useDesk.getState().mode,
			price: price > 0 ? price : null,
			equity: price > 0 ? equity : null,
			cash: desk.book.cash,
			realizedNet: desk.book.realizedNet,
			note,
			time: (/* @__PURE__ */ new Date()).toISOString()
		};
	}
	async function pushHooks(name, note) {
		const hooks = useDesk.getState().hooks;
		if (hooks.length === 0) return name === "desk.disconnected" ? "Desk disconnected. Add a webhook under Hooks to notify Discord, Slack, Teams, ntfy, or any JSON endpoint." : "No webhooks saved.";
		const event = snapshotEvent(name, note);
		const lines = [];
		for (const hook of hooks) try {
			const result = await dispatchHook({ data: {
				url: hook.url,
				event
			} });
			lines.push(result.ok ? `${hookKindLabel(hook.kind)} sent` : `${hookKindLabel(hook.kind)} failed: ${result.error}`);
		} catch {
			lines.push(`${hookKindLabel(hook.kind)} failed`);
		}
		return lines.join(" · ");
	}
	async function disconnect() {
		const state = useDesk.getState();
		if (state.mode !== "EMERGENCY" && state.mode !== "STOPPED") state.setMode("STOPPED");
		state.setFeedLive(false);
		setHookBusy(true);
		setHookNote(null);
		const note = await pushHooks("desk.disconnected", "Operator disconnected the desk and cut the market feed. No new paper entries.");
		setHookBusy(false);
		setHookNote(note);
	}
	async function reconnect(alsoRun) {
		const state = useDesk.getState();
		state.setFeedLive(true);
		if (alsoRun && state.mode !== "EMERGENCY") state.setMode("RUNNING");
		setHookBusy(true);
		setHookNote(null);
		const note = await pushHooks("desk.reconnected", alsoRun ? "Operator started the desk and restored the market feed." : "Operator restored the market feed. The desk stays stopped until Start.");
		setHookBusy(false);
		setHookNote(note);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
		className: "mx-auto min-h-screen max-w-6xl px-4 py-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
				className: "flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs tracking-widest text-accent",
						children: "ATOMIC DREAM LABS"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-2xl font-semibold leading-tight",
						children: "ADL BTC Trader"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-sm text-muted",
						children: ["BTC-USD · paper desk · Coinbase + Kraken · ", STRATEGY_VERSION]
					})
				] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "text-left sm:text-right",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: `num text-3xl font-medium ${tone(market?.change24h ?? 0)}`,
						children: price > 0 ? usd(price) : "—"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-muted",
						children: !desk.feedLive ? "Feed cut · last price stays on screen" : market ? `${pct(market.change24h)} 24h · ${market.kraken.ok ? "Coinbase + Kraken" : "Kraken down"}` : marketError ?? "Connecting to Coinbase and Kraken"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(VenueGap, {
				market,
				equity,
				price,
				fee: desk.config.takerFee,
				slip: desk.config.slippageBps,
				maxPct: desk.config.maxPositionPct
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(BuildUp, { book: desk.book }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "mt-4 flex flex-wrap gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: "Start",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Play, { size: 16 }),
						onClick: () => {
							if (desk.mode === "EMERGENCY") return;
							if (!desk.feedLive) reconnect(true);
							else desk.setMode("RUNNING");
						},
						disabled: desk.mode === "RUNNING" || desk.mode === "EMERGENCY" || hookBusy,
						primary: desk.mode !== "RUNNING"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: "Pause",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pause, { size: 16 }),
						onClick: () => desk.setMode("PAUSED"),
						disabled: desk.mode !== "RUNNING"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: "Stop",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Square, { size: 16 }),
						onClick: () => desk.setMode("STOPPED"),
						disabled: desk.mode === "STOPPED"
					}),
					desk.feedLive ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: hookBusy ? "Sending" : "Disconnect",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Unplug, { size: 16 }),
						onClick: () => void disconnect(),
						disabled: hookBusy,
						danger: true
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: hookBusy ? "Sending" : "Reconnect",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plug, { size: 16 }),
						onClick: () => void reconnect(false),
						disabled: hookBusy,
						primary: true
					}),
					confirmStop ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: "Confirm shutdown",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ban, { size: 16 }),
						onClick: () => {
							desk.setMode("EMERGENCY");
							setConfirmStop(false);
						},
						danger: true
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Control, {
						label: "Emergency",
						icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldAlert, { size: 16 }),
						onClick: () => setConfirmStop(true),
						disabled: desk.mode === "EMERGENCY",
						danger: true
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "inline-flex h-11 items-center rounded-md border border-border px-3 text-sm text-muted",
						children: [
							desk.mode === "EMERGENCY" ? "Emergency" : desk.mode === "RUNNING" ? "Running paper" : desk.mode === "PAUSED" ? "Paused" : "Stopped",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lock, {
								size: 14,
								className: "ml-2"
							}),
							"Paper only",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "mx-2 text-border",
								children: "/"
							}),
							desk.feedLive ? "Feed on" : "Feed cut"
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-3 text-sm text-muted",
				children: "This is a paper desk sized as a Coinbase market order. Each fill is charged the US entry taker fee, 0.90% a side, until a linked account reports its own rate. Once a UTC day, 10% of closed profit is marked for the Cash App address. That mark is not a transfer, and no order is sent."
			}),
			hookNote && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm",
				children: hookNote
			}),
			desk.mode === "EMERGENCY" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-down px-3 py-3 text-sm",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Emergency shutdown. New entries are blocked. Existing stops still protect while the desk is open." }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md border border-border px-3",
					onClick: () => desk.setMode("PAUSED"),
					children: "Clear emergency"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "mt-4 grid gap-3 lg:grid-cols-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-md border border-border bg-surface p-3 lg:col-span-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "mb-2 flex items-center justify-between text-sm text-muted",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "inline-flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Activity, { size: 16 }), " Hourly close"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "num",
							children: market ? market.fetchedAt.slice(11, 19) + " UTC" : ""
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "h-52",
						children: chart.length > 2 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ResponsiveContainer, {
							width: "100%",
							height: "100%",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(AreaChart, {
								data: chart,
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(XAxis, {
										dataKey: "label",
										hide: true
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(YAxis, {
										domain: ["auto", "auto"],
										width: 64,
										tick: {
											fill: "var(--color-muted)",
											fontSize: 12
										},
										tickFormatter: (v) => v.toFixed(0)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tooltip, {
										contentStyle: {
											background: "var(--color-surface)",
											border: "1px solid var(--color-border)",
											color: "var(--color-fg)"
										},
										formatter: (value) => [usd(Number(value)), "Close"]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Area, {
										type: "monotone",
										dataKey: "close",
										stroke: "var(--color-accent)",
										fill: "var(--color-surface-2)",
										strokeWidth: 2
									})
								]
							})
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-sm text-muted",
							children: marketError ?? "Waiting for candles."
						})
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SignalCard, {
					analysis,
					guide
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Paper equity",
						value: usd(equity)
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Paper cash",
						value: usd(desk.book.cash)
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Unrealized",
						value: usd(openPnl),
						tone: openPnl
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Realized",
						value: usd(desk.book.realizedNet),
						tone: desk.book.realizedNet
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Fees",
						value: usd(desk.book.feesPaid)
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "From peak",
						value: pct(-dd),
						tone: dd > 0 ? -1 : 0
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Paper pending",
						value: usd(desk.book.pendingPayout)
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Paper paid",
						value: usd(desk.book.paidOut)
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-muted",
				children: link?.balances.state === "read" ? `Coinbase can spend ${usd(link.balances.cash.quoteCash)} of USD and USDC, plus ${link.balances.cash.btc} BTC. This book is still sized from paper cash until you apply that on Connect. No order is sent.` : "This book is sized from paper cash. Coinbase quote cash has not been read, so your account balance is not the capital."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("nav", {
				className: "mt-4 flex gap-2 overflow-x-auto",
				children: TABS.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => setTab(item.id),
					className: `h-11 shrink-0 rounded-md px-3 text-sm ${tab === item.id ? "bg-accent text-accent-fg" : "border border-border text-muted"}`,
					children: item.label
				}, item.id))
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "mt-3 rounded-md border border-border bg-surface p-3",
				children: [
					tab === "position" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PositionTab, {
						analysis,
						price,
						deskMode: desk.mode,
						book: desk.book,
						equity,
						confirmReplay,
						onAskReplay: () => setConfirmReplay(true),
						onReplay: () => {
							if (market) desk.replayRecent(market.hourly, Math.floor(Date.now() / 1e3), 48);
							setConfirmReplay(false);
						},
						onCancelReplay: () => setConfirmReplay(false)
					}),
					tab === "ledger" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LedgerTab, { book: desk.book }),
					tab === "test" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TestTab, {
						busy: testBusy,
						error: testError,
						report: desk.backtest,
						onRun: () => void runTest()
					}),
					tab === "settle" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SettleTab, {
						desk,
						price,
						onSettle: () => desk.settle(Math.floor(Date.now() / 1e3))
					}),
					tab === "audit" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AuditTab, {
						chainOk,
						book: desk.book,
						ai,
						aiError,
						aiBusy,
						onReview: () => void review(),
						confirmReset,
						onAskReset: () => setConfirmReset(true),
						onReset: () => {
							desk.resetPaper();
							setConfirmReset(false);
						},
						onCancelReset: () => setConfirmReset(false)
					}),
					tab === "hooks" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(HooksTab, {
						desk,
						busy: hookBusy,
						onTest: async (url) => {
							setHookBusy(true);
							setHookNote(null);
							const event = snapshotEvent("desk.test", "Test ping from the paper desk. Nothing was stopped.");
							let line = "Test failed";
							try {
								const result = await dispatchHook({ data: {
									url,
									event
								} });
								line = result.ok ? `Test accepted by ${result.host}` : result.error;
							} catch {
								line = "Test could not be sent.";
							}
							setHookBusy(false);
							setHookNote(line);
						}
					}),
					tab === "rules" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RulesTab, {
						config: desk.config,
						onConfig: desk.updateConfig,
						locked: desk.book.events.length > 0
					}),
					tab === "script" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ScriptDesk, { candles: closed }),
					tab === "coinbase" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CoinbaseTab, {
						link,
						error: linkError,
						busy: linkBusy,
						realized: desk.book.realizedNet,
						bookEmpty: desk.book.events.length === 0 && desk.book.position == null,
						onApplyCash: (amount) => desk.updateConfig({ startingCapital: amount }),
						onCheck: () => void checkLink()
					})
				]
			})
		]
	});
}
function CoinbaseTab({ link, error, busy, realized, bookEmpty, onApplyCash, onCheck }) {
	const book = link?.publicBook;
	const account = link?.account;
	const balances = link?.balances;
	const destination = link?.destination;
	const operator = seatSplit(realized, "operator");
	const guest = seatSplit(100, "guest");
	const quote = balances?.state === "read" ? balances.cash.quoteCash : null;
	const btc = balances?.state === "read" ? balances.cash.btc : null;
	const price = book?.ok ? book.price : null;
	const btcValue = btc != null && price != null ? Math.round(btc * price * 100) / 100 : null;
	const sized = quote != null ? quote + (btcValue ?? 0) : null;
	const canApply = bookEmpty && sized != null && sized >= 100 && sized <= 1e6;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "font-medium",
					children: "Connect Coinbase and Cash App"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md border border-border px-3",
					onClick: onCheck,
					disabled: busy,
					children: busy ? "Checking" : "Check again"
				})]
			}),
			error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-down",
				children: error
			}) : null,
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-md border border-border p-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
					className: "font-medium",
					children: "Production status"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
					className: "mt-2 space-y-1 text-muted",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Live orders are off. This page has no Coinbase key, so it cannot buy or sell." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "The Coinbase phone wallet and the Advanced Trade portfolio are not the same balance. A screenshot of Your crypto does not fund this desk." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Cash App is a 10% paper mark. Nothing is sent." })
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid gap-2",
				children: DOORS.map((door) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
					href: door.href,
					target: "_blank",
					rel: "noopener noreferrer",
					className: "flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3 py-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "block font-medium",
						children: door.name
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "mt-1 block text-muted",
						children: door.detail
					})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ExternalLink, {
						size: 16,
						className: "shrink-0"
					})]
				}, door.href))
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-md border border-border p-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "font-medium",
						children: "Keys, by hand"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ol", {
						className: "mt-2 list-decimal space-y-1 pl-5 text-muted",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Open Coinbase API keys and sign in on Coinbase. Create a Secret API key." }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Turn View on and Trade on. Leave Transfer off. Transfer is not a Cash App send." }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Coinbase shows the secret once. Put the name and secret in the server as COINBASE_API_KEY_NAME and COINBASE_API_KEY_SECRET. Do not paste them into this page." }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Press Check again. Until that key is on the server, the account stays Not linked and no order can be sent." })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-muted",
						children: "Kraken, if a key is created there: Query Funds and Create & Modify Orders. Leave Withdraw Funds off. This desk does not accept a Kraken key. It only reads the public price."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-muted",
						children: "Plaid is the bank link. It opens its own window and never asks this page for a bank password. The products that would matter are Balance and Transactions. Auth, which can see routing numbers, stays off. No Plaid client id or secret is on this server, so no bank is linked."
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-2 sm:grid-cols-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-md border border-border p-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted",
							children: "Public price"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "num mt-1 text-lg",
							children: book?.ok ? usd(book.price) : "No price"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-muted",
							children: book?.ok ? "No key used for this price." : book?.error ?? "Not checked yet."
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-md border border-border p-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted",
							children: "Coinbase account"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-lg",
							children: account?.state === "linked" ? "Linked" : account?.state === "rejected" ? "Key refused" : "Not linked"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-muted",
							children: account?.state === "linked" ? `View ${account.permissions.canView ? "yes" : "no"}, trade ${account.permissions.canTrade ? "yes" : "no"}. Orders stay off.` : account?.state === "rejected" ? account.error : "No key is on the server."
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-2 sm:grid-cols-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-md border border-border p-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted",
							children: "Coinbase cash"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "num mt-1 text-lg",
							children: quote == null ? "Not read" : usd(quote)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-muted",
							children: balances?.state === "read" ? `USD ${usd(balances.cash.usd)}, USDC ${usd(balances.cash.usdc)}, BTC ${balances.cash.btc}${btcValue == null ? "" : ` (${usd(btcValue)})`}. This is available balance, not a trade.` : balances?.state === "needs_view" ? "The key cannot view accounts." : balances?.state === "rejected" ? balances.error : "No key, so the balance is unknown."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "mt-3 h-11 rounded-md border border-border px-3 disabled:opacity-40",
							disabled: !canApply,
							onClick: () => sized != null && onApplyCash(sized),
							children: "Size the empty book from this cash"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-2 text-muted",
							children: !bookEmpty ? "The paper book already has history. Reset it before changing the capital." : sized == null ? "Waiting for a Coinbase balance. Orders stay off." : sized < 100 ? "USD, USDC, and Bitcoin value are under $100, which this book will not size." : "This replaces the paper starting cash. It does not send an order."
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-md border border-border p-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted",
							children: "Cash App on Solana"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-lg",
							children: destination?.state === "read" ? destination.read.accountExists ? "Address seen" : "Nothing received yet" : "Not checked"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "mt-1 text-muted",
							children: destination?.state === "read" ? `USDC at this address: ${usd(destination.read.usdc)}. An empty address is normal until the first transfer. This is not a Cash App screen check, and nothing was sent.` : "The Solana network could not be read."
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
					className: "font-medium",
					children: "Coinbase"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ol", {
					className: "mt-2 list-decimal space-y-1 pl-5 text-muted",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Open Coinbase API keys above. Turn on View and Trade. Leave Transfer off." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Put the key name and secret in the server environment as COINBASE_API_KEY_NAME and COINBASE_API_KEY_SECRET. Do not paste them here." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Check again. One server holds one key. Other people need their own installation and their own key." })
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
					className: "mt-2 space-y-1 text-muted",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "View reads balances, fills, and the key itself. It cannot place an order." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Trade places, edits, and cancels orders, and can quote a USDC conversion. This desk does not send those calls." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Transfer moves funds between Coinbase portfolios. It is not a Cash App or Solana send, so it stays off." })
					]
				})
			] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
					className: "font-medium",
					children: "Cash App"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ol", {
					className: "mt-2 list-decimal space-y-1 pl-5 text-muted",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "In Cash App, copy the Solana address that receives USDC. It is base58, not an Ethereum address." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "The operator address is below. A guest uses their own address on their own installation." }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Allowlist that address in Coinbase before any real send. Advanced Trade has no Cash App transfer." })
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 break-all num text-xs",
					children: APPROVED_SOLANA_USDC
				})
			] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-md border border-border p-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "font-medium",
						children: "Who pays"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2 text-muted",
						children: [
							"This installation is the operator seat, so it trades without a platform fee. On the current closed profit, ",
							usd(operator.toOperator),
							" is marked for this Cash App and ",
							usd(operator.traderKeeps),
							" stays in the book."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2 text-muted",
						children: [
							"A guest seat is not free. On ",
							usd(100),
							" of guest profit, ",
							usd(guest.toOperator),
							" is marked for the operator and ",
							usd(guest.traderKeeps),
							" stays with the guest. No guest is connected, and neither mark is sent."
						]
					})
				]
			})
		]
	});
}
function BuildUp({ book }) {
	const now = Math.floor(Date.now() / 1e3);
	const started = book.events[0]?.time ?? now;
	const plan = buildPlan(book.realizedNet, started, now);
	const left = plan.nextRealized == null ? 0 : Math.max(0, plan.nextRealized - plan.realized);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "mt-3 rounded-md border border-border bg-surface p-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-sm font-medium",
					children: "Paper size ladder"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: `num text-sm ${plan.met ? "text-up" : "text-muted"}`,
					children: [
						usd(plan.pace),
						"/min of ",
						usd(plan.target)
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-2 text-sm text-muted",
				children: [
					"Step ",
					plan.step,
					" of ",
					plan.steps,
					". New paper size is ",
					Math.round(plan.scale * 100),
					"% of the risk cap.",
					plan.nextRealized == null ? " Full size is unlocked. The pace above is closed paper profit, not a deposit." : ` The next step needs ${usd(left)} more closed paper profit.`,
					" ",
					"A loss holds the ladder. Nothing is sent to Cash App."
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-3 h-2 overflow-hidden rounded-md bg-surface-2",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "h-full bg-accent",
					style: { width: `${Math.round(plan.progress * 100)}%` }
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
				className: "mt-2 flex justify-between gap-2 text-xs text-muted",
				children: BUILD_RUNGS.map((rung) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", {
					className: plan.realized >= rung.realized ? "text-fg" : "",
					children: rung.realized === 0 ? "Start" : usd(rung.realized)
				}, rung.realized))
			})
		]
	});
}
function VenueGap({ market, equity, price, fee, slip, maxPct }) {
	if (!market) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
		className: "mt-4 rounded-md border border-border bg-surface p-3 text-sm text-muted",
		children: "Waiting for Coinbase and Kraken quotes. No order is sent."
	});
	if (!market.kraken.ok) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "mt-4 rounded-md border border-border bg-surface p-3 text-sm",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
			"Coinbase quotes are in. Kraken is not: ",
			market.kraken.error,
			"."
		] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "mt-1 text-muted",
			children: "The size ladder still measures closed paper profit. This gap is not that measurement."
		})]
	});
	const cross = betterCross({
		bid: market.bid,
		ask: market.ask
	}, {
		bid: market.kraken.bid,
		ask: market.kraken.ask
	}, fee, KRAKEN_STARTER_TAKER, slip);
	const pace = paceAtSize(cross.netPerBtc, equity, maxPct, price);
	const buy = cross.buyVenue === "coinbase" ? "Coinbase" : "Kraken";
	const sell = cross.sellVenue === "coinbase" ? "Coinbase" : "Kraken";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "mt-4 rounded-md border border-border bg-surface p-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-sm font-medium",
					children: "Exchange gap"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: `text-sm ${cross.netPerBtc >= 0 ? "text-up" : "text-down"}`,
					children: cross.netPerBtc >= 0 ? "Gap covers fees" : "Not a trade"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
				className: "mt-2 grid gap-2 text-sm sm:grid-cols-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
					className: "text-muted",
					children: "Coinbase BTC-USD"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
					className: "num",
					children: [
						"bid ",
						usd(market.bid),
						" · ask ",
						usd(market.ask)
					]
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
					className: "text-muted",
					children: "Kraken XBT/USD"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", {
					className: "num",
					children: [
						"bid ",
						usd(market.kraken.bid),
						" · ask ",
						usd(market.kraken.ask)
					]
				})] })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-2 text-sm",
				children: [
					"Buy ",
					buy,
					", sell ",
					sell,
					". Gross gap ",
					usd(cross.grossPerBtc),
					" per BTC. Fees and slip ",
					usd(cross.feePerBtc + cross.slipPerBtc),
					". Net ",
					usd(cross.netPerBtc),
					" per BTC."
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-sm text-muted",
				children: [
					"The desk does not buy one exchange and sell the other. A paper position of ",
					usd(pace.notional),
					" would ",
					pace.perCross >= 0 ? "make" : "lose",
					" ",
					usd(Math.abs(pace.perCross)),
					" on that gap. Nothing was filled."
				]
			})
		]
	});
}
function Control({ label, icon, onClick, disabled, primary, danger }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
		type: "button",
		disabled,
		onClick,
		className: `inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium disabled:opacity-40 ${danger ? "border border-down text-down" : primary ? "bg-accent text-accent-fg" : "border border-border text-fg"}`,
		children: [icon, label]
	});
}
function Stat({ label, value, tone: n }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-md border border-border bg-surface px-3 py-2",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "text-xs text-muted",
			children: label
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: `num text-lg ${n == null ? "" : n > 0 ? "text-up" : n < 0 ? "text-down" : ""}`,
			children: value
		})]
	});
}
function SignalCard({ analysis, guide }) {
	if (!analysis) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "rounded-md border border-border bg-surface p-3 lg:col-span-2",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "text-sm text-muted",
			children: "Indicators appear after the hourly history loads."
		})
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-md border border-border bg-surface p-3 lg:col-span-2",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-baseline justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-lg font-medium",
					children: labelAction(analysis.action)
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: `text-sm ${regimeTone(analysis.regime)}`,
					children: analysis.regime.replace("_", " ")
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-sm text-muted",
				children: [
					"Technique ",
					analysis.technique.replace("_", " "),
					". Setup score ",
					analysis.setupScore,
					"/5. Not a probability of profit."
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-sm text-muted",
				children: guide ? guide.note : "News has not been read yet."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "mt-3 space-y-1 text-sm",
				children: analysis.votes.map((vote) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "flex justify-between gap-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-muted",
						children: vote.name
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: vote.side === "BUY" ? "text-up" : vote.side === "SELL" ? "text-down" : "",
						children: vote.side
					})]
				}, vote.id))
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-3 text-sm",
				children: analysis.reasons[0]
			}),
			analysis.conflicts.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-accent",
				children: analysis.conflicts[0]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
				className: "mt-3 grid grid-cols-2 gap-2 text-sm",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
						k: "RSI",
						v: analysis.rsi?.toFixed(1) ?? "—"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
						k: "ATR",
						v: analysis.atr ? usd(analysis.atr) : "—"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
						k: "VWAP",
						v: analysis.vwap ? usd(analysis.vwap) : "—"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
						k: "Volume",
						v: analysis.volumeRatio ? `${analysis.volumeRatio.toFixed(2)}×` : "—"
					})
				]
			})
		]
	});
}
function Metric({ k, v }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", {
		className: "text-muted",
		children: k
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", {
		className: "num",
		children: v
	})] });
}
function PositionTab({ analysis, price, book, deskMode, equity, confirmReplay, onAskReplay, onReplay, onCancelReplay }) {
	const pos = book.position;
	const dayLoss = book.dayStartEquity > 0 ? (book.dayStartEquity - equity) / book.dayStartEquity : 0;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-3 text-sm",
		children: [
			pos ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-lg font-medium",
					children: "Open long"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", {
					className: "mt-2 grid grid-cols-2 gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
							k: "Size",
							v: `${pos.qty.toFixed(6)} BTC`
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
							k: "Entry",
							v: usd(pos.entryPrice)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
							k: "Stop",
							v: usd(pos.stop)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
							k: "Target",
							v: usd(pos.target)
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
							k: "Mark",
							v: price ? usd(price) : "—"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Metric, {
							k: "Opened",
							v: stamp(pos.openedAt)
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-muted",
					children: pos.reasons.join(" · ")
				})
			] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "No open position. Maximum concurrent positions is 1. Shorting is disabled." }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted",
				children: [
					"Day change ",
					pct(-dayLoss),
					" · halts ",
					book.halts.length ? book.halts.join(", ") : "none",
					" · desk ",
					deskMode.toLowerCase(),
					analysis?.freshTrigger ? ` · watch ${analysis.freshTrigger}` : ""
				]
			}),
			confirmReplay ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md bg-accent px-3 text-accent-fg",
					onClick: onReplay,
					children: "Replace book with 48h replay"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md border border-border px-3",
					onClick: onCancelReplay,
					children: "Cancel"
				})]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				className: "h-11 rounded-md border border-border px-3",
				onClick: onAskReplay,
				children: "Replay last 48 closed hours"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted",
				children: "Replay rebuilds the paper account from starting capital on recent Coinbase hours. It is labeled replay in the ledger. It is not live profit."
			})
		]
	});
}
function LedgerTab({ book }) {
	const rows = [...book.events].reverse().slice(0, 12).filter((e) => [
		"POSITION_OPENED",
		"POSITION_CLOSED",
		"ORDER_FILLED",
		"WITHDRAWAL_RECORDED",
		"RISK_HALT",
		"ENTRY_REJECTED"
	].includes(e.type));
	if (rows.length === 0) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
		className: "text-sm text-muted",
		children: "No fills yet. The ledger starts when the paper engine acts."
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
		className: "space-y-2 text-sm",
		children: rows.map((event) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
			className: "border-b border-border pb-2",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex justify-between gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: event.type.replaceAll("_", " ") }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "num text-muted",
					children: stamp(event.time)
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted",
				children: [
					summarize(event.payload),
					" · ",
					event.source
				]
			})]
		}, event.id))
	});
}
function TestTab({ busy, error, report, onRun }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-3 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Daily Coinbase history, fixed rules, taker fee and slippage charged. The first 70% and the last 30% are reported separately. This is not a forecast." }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				disabled: busy,
				onClick: onRun,
				className: "h-11 rounded-md bg-accent px-3 text-accent-fg disabled:opacity-40",
				children: busy ? "Running simulation…" : "Run daily simulation"
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-down",
				children: error
			}),
			report && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-muted",
						children: report.note
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FoldTable, { row: report.inSample }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FoldTable, { row: report.outOfSample }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid gap-2 sm:grid-cols-3",
						children: report.folds.map((fold) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FoldTable, { row: fold }, fold.name))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "font-medium",
						children: "Hit rate by setup score"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "mt-1 text-muted",
						children: report.calibration.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
							"Score ",
							row.score,
							": ",
							row.trades === 0 ? "no trades" : `${row.wins}/${row.trades}`
						] }, row.score))
					})] })
				]
			})
		]
	});
}
function FoldTable({ row }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-md border border-border bg-bg p-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "font-medium",
				children: row.name
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: `num ${row.net > 0 ? "text-up" : row.net < 0 ? "text-down" : ""}`,
				children: [usd(row.net), " net"]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted",
				children: [
					row.trades,
					" trades · ",
					row.trades ? Math.round(row.wins / row.trades * 100) : 0,
					"% wins · fees ",
					usd(row.fees),
					" · max DD ",
					pct(-row.maxDrawdown)
				]
			})
		]
	});
}
function SettleTab({ desk, price, onSettle }) {
	const preview = desk.lastSettlement;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-3 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "Eligible profit is realized net after fees, minus earlier losses, then the payout ratio. Losing trades do not withdraw principal. Nothing here is broadcast on Solana." }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "break-all num text-xs",
				children: APPROVED_SOLANA_USDC
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted",
				children: ["USDC on Solana · mint ", SOLANA_USDC_MINT]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
				className: "flex items-start gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					type: "checkbox",
					className: "mt-1 h-5 w-5",
					checked: desk.destinationVerified,
					onChange: (e) => desk.verifyDestination(e.target.checked)
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "I confirm this matches my Cash App USDC receiving address on Solana." })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
				className: "flex items-start gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					type: "checkbox",
					className: "mt-1 h-5 w-5",
					checked: desk.firstTestAcknowledged,
					onChange: (e) => desk.acknowledgeFirstTest(e.target.checked)
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "I understand the first real transfer has to be tested by me outside this desk. This app will not send it." })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
				className: "flex items-start gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					type: "checkbox",
					className: "mt-1 h-5 w-5",
					disabled: !desk.destinationVerified || !desk.firstTestAcknowledged,
					checked: desk.automatedPayoutsAuthorized,
					onChange: (e) => desk.setAutomated(e.target.checked)
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Authorize paper settlement records after that confirmation. Still not a chain transfer." })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				className: "h-11 rounded-md border border-border px-3",
				onClick: onSettle,
				children: "Assess settlement"
			}),
			preview && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-md border border-border bg-bg p-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "font-medium",
						children: preview.status.replaceAll("_", " ")
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-muted",
						children: preview.note
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "num mt-1",
						children: [
							"Share ",
							usd(preview.share),
							" · pending ",
							usd(preview.pending),
							" · paid ",
							usd(preview.paid),
							" · signature none"
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted",
				children: [
					"Mark price used for equity only, currently ",
					price > 0 ? usd(price) : "unavailable",
					"."
				]
			})
		]
	});
}
function AuditTab({ chainOk, book, ai, aiError, aiBusy, onReview, confirmReset, onAskReset, onReset, onCancelReset }) {
	const tail = [...book.events].reverse().slice(0, 8);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-3 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
				"Local integrity chain ",
				chainOk ? "checks out" : "is broken",
				". It is an FNV-1a hash chain on this device, not a third-party attestation. Live Coinbase orders stay locked: this desk does not accept API secrets."
			] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					className: "inline-flex h-11 items-center gap-2 rounded-md border border-border px-3",
					onClick: () => download(book),
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { size: 16 }), " Download ledger"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					disabled: aiBusy,
					onClick: onReview,
					className: "h-11 rounded-md border border-border px-3 disabled:opacity-40",
					children: aiBusy ? "Reviewing…" : "Ask Grok to review conflicts"
				})]
			}),
			aiError && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-down",
				children: aiError
			}),
			ai && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "rounded-md bg-bg p-3",
				children: ai
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "space-y-2",
				children: tail.map((event) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "num text-xs text-muted",
					children: [
						event.hash,
						" ",
						event.type,
						" ← ",
						event.prevHash
					]
				}, event.id))
			}),
			confirmReset ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md border border-down px-3 text-down",
					onClick: onReset,
					children: "Reset paper account"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "h-11 rounded-md border border-border px-3",
					onClick: onCancelReset,
					children: "Cancel"
				})]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
				type: "button",
				className: "h-11 rounded-md border border-border px-3",
				onClick: onAskReset,
				children: "Reset paper account"
			})
		]
	});
}
function HooksTab({ desk, busy, onTest }) {
	const [draft, setDraft] = (0, import_react.useState)("");
	const [error, setError] = (0, import_react.useState)(null);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-3 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Webhook, { size: 16 }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-lg font-medium",
					children: "Disconnect webhooks"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted",
				children: "Disconnect posts one message to every URL saved here. Discord, Slack, Teams, and ntfy get their own format. Anything else gets JSON. The address stays in this browser."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				className: "flex flex-col gap-2 sm:flex-row",
				onSubmit: (event) => {
					event.preventDefault();
					const result = desk.addHook(draft);
					if (!result.ok) {
						setError(result.error);
						return;
					}
					setDraft("");
					setError(null);
				},
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
					type: "url",
					inputMode: "url",
					autoComplete: "off",
					spellCheck: false,
					placeholder: "https://discord.com/api/webhooks/…",
					value: draft,
					onChange: (event) => setDraft(event.target.value),
					className: "h-11 min-w-0 flex-1 rounded-md border border-border bg-bg px-3 text-fg"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					className: "h-11 rounded-md bg-accent px-3 font-medium text-accent-fg",
					children: "Save webhook"
				})]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-down",
				children: error
			}),
			desk.hooks.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted",
				children: "No webhooks yet. Disconnect still stops the desk and cuts the feed."
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "space-y-2",
				children: desk.hooks.map((hook) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
					className: "flex flex-col gap-2 rounded-md border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "min-w-0",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs tracking-wide text-muted",
							children: hookKindLabel(hook.kind)
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "truncate num text-sm",
							children: maskHookUrl(hook.url)
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: busy,
							className: "h-11 rounded-md border border-border px-3 disabled:opacity-40",
							onClick: () => onTest(hook.url),
							children: "Test"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							className: "h-11 rounded-md border border-border px-3",
							onClick: () => desk.removeHook(hook.id),
							children: "Remove"
						})]
					})]
				}, hook.id))
			})
		]
	});
}
function RulesTab({ config, onConfig, locked }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4 text-sm",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "text-lg font-medium",
				children: "What was kept"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-muted",
				children: "FortiTrade's RSI rule is one vote: buy below 30, sell above 70. EMA 9/21, MACD, a 10% crash flat, and ATR stops come from the Pine sketch. The archived repos did not place Coinbase orders, did not contain a working neural net or PPO module, and are not treated as proof of profit."
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "font-medium",
				children: "What was not restored"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-muted",
				children: "Shorts, leverage, the 30k–40k grid, volatility-scaled moving-average lengths, and any external model signal as an order. A removed exchange credential was not copied back. High volatility blocks new entries instead of switching to scalping."
			})] }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 sm:grid-cols-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Starting capital (USD)",
						value: config.startingCapital,
						disabled: locked,
						onChange: (v) => onConfig({ startingCapital: v })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Risk per trade %",
						value: config.riskPerTrade * 100,
						step: .1,
						onChange: (v) => onConfig({ riskPerTrade: v / 100 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Max daily loss %",
						value: config.maxDailyLoss * 100,
						step: .1,
						onChange: (v) => onConfig({ maxDailyLoss: v / 100 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Max drawdown %",
						value: config.maxDrawdown * 100,
						step: .1,
						onChange: (v) => onConfig({ maxDrawdown: v / 100 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Minimum reward / risk",
						value: config.minRewardRisk,
						step: .1,
						onChange: (v) => onConfig({ minRewardRisk: v })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Max position %",
						value: config.maxPositionPct * 100,
						step: 1,
						onChange: (v) => onConfig({ maxPositionPct: v / 100 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Taker fee %",
						value: config.takerFee * 100,
						step: .01,
						onChange: (v) => onConfig({ takerFee: v / 100 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Slippage bps",
						value: config.slippageBps,
						step: 1,
						onChange: (v) => onConfig({ slippageBps: v })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Daily profit sweep %",
						value: config.payoutRatio * 100,
						step: 1,
						onChange: (v) => onConfig({ payoutRatio: v / 100 })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Minimum withdrawal USD",
						value: config.minWithdrawalUsd,
						step: 1,
						onChange: (v) => onConfig({ minWithdrawalUsd: v })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, {
						label: "Cash buffer USD",
						value: config.minCashBuffer,
						step: 1,
						onChange: (v) => onConfig({ minCashBuffer: v })
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
					className: "font-medium",
					children: ["Advanced Trade fees, ", FEE_SCHEDULE_AS_OF]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-1 text-muted",
					children: [
						"Immediate fills pay taker on the buy and taker on the sell. The next published tier starts at $",
						NEXT_TIER_VOLUME_USD.toLocaleString("en-US"),
						" of 30-day volume. Rates above that are account-specific and are not invented here."
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
					className: "mt-2 space-y-1 text-muted",
					children: ENTRY_TIERS.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
						row.label,
						": maker ",
						(row.maker * 100).toFixed(2),
						"%, taker ",
						(row.taker * 100).toFixed(2),
						"%",
						row.region === "US" ? ". This desk charges the taker rate." : ""
					] }, row.region))
				})
			] }),
			locked && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted",
				children: "Starting capital is locked until the paper account is reset."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted",
				children: "The taker field cannot be set below the US entry rate. Five basis points of slippage are still added. Long only. No margin. No averaging down. A daily-loss halt lasts until the next UTC day. A drawdown halt lasts until the paper account is reset. A broken ledger accepts no new entries and no payout records."
			})
		]
	});
}
function Field({ label, value, onChange, step = 1, disabled }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
		className: "flex flex-col gap-1",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
			className: "text-muted",
			children: label
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
			type: "number",
			disabled,
			step,
			value: Number(value.toFixed(4)),
			onChange: (e) => onChange(Number(e.target.value)),
			className: "h-11 rounded-md border border-border bg-bg px-3 num text-fg disabled:opacity-40"
		})]
	});
}
function summarize(payload) {
	return Object.entries(payload).filter(([, v]) => v != null && v !== "").slice(0, 4).map(([k, v]) => `${k} ${v}`).join(" · ");
}
function download(book) {
	const blob = new Blob([JSON.stringify(book, null, 2)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = "adl-btc-ledger.json";
	link.click();
	URL.revokeObjectURL(url);
}
function usd(n) {
	return n.toLocaleString("en-US", {
		style: "currency",
		currency: "USD"
	});
}
function pct(n) {
	return `${n > 0 ? "+" : ""}${(n * 100).toFixed(2)}%`;
}
function stamp(unix) {
	return (/* @__PURE__ */ new Date(unix * 1e3)).toLocaleString("en-US", {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit"
	});
}
function tone(n) {
	if (n > 0) return "text-up";
	if (n < 0) return "text-down";
	return "";
}
function regimeTone(regime) {
	if (regime === "TREND_UP") return "text-up";
	if (regime === "TREND_DOWN" || regime === "CRASH") return "text-down";
	if (regime === "HIGH_VOL") return "text-accent";
	return "text-muted";
}
function labelAction(action) {
	if (action === "ENTER_LONG") return "Long setup";
	if (action === "EXIT_LONG") return "Exit long";
	return "Stand aside";
}
function Home() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Terminal, {});
}
//#endregion
export { Home as component };
