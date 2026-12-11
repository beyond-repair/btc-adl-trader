import { n as DEFAULT_CONFIG, o as SOLANA_USDC_MINT, t as APPROVED_SOLANA_USDC } from "./types-C1sg_twV.mjs";
import { c as roundTo, n as applyNews, r as buildSnapshot, t as analyzeAt } from "./analyze-DQu0Dy5p.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/portfolio-C9l6-xsc.js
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
var GENESIS$1 = "00000000";
function fnv1a(input) {
	let h = 2166136261;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0).toString(16).padStart(8, "0");
}
function stable$1(value) {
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
	const prev = book.events.length > 0 ? book.events[book.events.length - 1].hash : GENESIS$1;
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
	event.hash = fnv1a(`${prev}|${id}|${time}|${type}|${stable$1(payload)}`);
	return {
		...book,
		events: [...book.events, event]
	};
}
function verifyChain(events) {
	let prev = GENESIS$1;
	for (const event of events) {
		const expect = fnv1a(`${prev}|${event.id}|${event.time}|${event.type}|${stable$1(event.payload)}`);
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
var GENESIS = "00000000";
var SCALE = 1e8;
function money(value) {
	return Math.round(value * SCALE) / SCALE;
}
/** Operator limits used by the server. Client-supplied limits are ignored there. */
var SERVER_PORTFOLIO_LIMITS = {
	maxPortfolioExposure: 1e6,
	maxSleeveExposure: 25e4,
	maxConcentration: .5,
	maxDrawdown: .2
};
function createPortfolio() {
	return {
		events: [],
		ids: [],
		cash: 0,
		reservedCash: {},
		contributed: 0,
		adjustments: 0,
		realized: 0,
		fees: 0,
		lots: [],
		orders: {},
		sleeves: [],
		peakEquity: null,
		lastMark: null
	};
}
function stable(payload) {
	return Object.keys(payload).sort().map((key) => `${key}:${String(payload[key])}`).join("|");
}
function num(payload, key) {
	const value = payload[key];
	if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${key} is unknown`);
	return value;
}
function text(payload, key) {
	const value = payload[key];
	if (typeof value !== "string" || value.length === 0) throw new Error(`${key} is unknown`);
	return value;
}
function reservedTotal(state) {
	return money(Object.values(state.reservedCash).reduce((sum, value) => sum + value, 0));
}
function availableCash(state) {
	return money(state.cash - reservedTotal(state));
}
function btcQty(state, sleeveId) {
	return money(state.lots.reduce((sum, lot) => sum + (sleeveId == null || lot.sleeveId === sleeveId ? lot.remaining : 0), 0));
}
function openBasis(state, sleeveId) {
	return money(state.lots.reduce((sum, lot) => sum + (sleeveId == null || lot.sleeveId === sleeveId ? lot.remainingBasis : 0), 0));
}
function averageCost(state, sleeveId) {
	const qty = btcQty(state, sleeveId);
	if (!(qty > 0)) return null;
	return money(openBasis(state, sleeveId) / qty);
}
function reservedBtc(state, sleeveId) {
	return money(Object.values(state.orders).reduce((sum, order) => {
		if (order.sleeveId !== sleeveId || order.side !== "SELL" || order.status !== "open") return sum;
		return sum + (order.qty - order.filled);
	}, 0));
}
function seal(state, draft) {
	const seq = state.events.length;
	const prevHash = state.events.at(-1)?.hash ?? GENESIS;
	const event = {
		...draft,
		seq,
		prevHash,
		hash: ""
	};
	event.hash = fnv1a(`${prevHash}|${event.id}|${seq}|${event.time}|${event.type}|${event.sleeveId ?? ""}|${stable(event.payload)}`);
	return event;
}
function addReserve(state, sleeveId, amount) {
	return {
		...state.reservedCash,
		[sleeveId]: money((state.reservedCash[sleeveId] ?? 0) + amount)
	};
}
function consumeFifo(lots, sleeveId, qty, price, time, eventId) {
	let need = qty;
	let basis = 0;
	let proceeds = 0;
	const next = lots.map((lot) => ({
		...lot,
		disposals: [...lot.disposals]
	}));
	for (const lot of next) {
		if (need <= 0) break;
		if (lot.sleeveId !== sleeveId || !(lot.remaining > 0)) continue;
		const take = money(Math.min(lot.remaining, need));
		const takeBasis = money(lot.remainingBasis * (take / lot.remaining));
		const takeProceeds = money(take * price);
		lot.remaining = money(lot.remaining - take);
		lot.remainingBasis = money(lot.remainingBasis - takeBasis);
		lot.disposals.push({
			eventId,
			disposedAt: time,
			qty: take,
			proceeds: takeProceeds,
			fee: 0,
			costBasis: takeBasis,
			realized: money(takeProceeds - takeBasis)
		});
		basis = money(basis + takeBasis);
		proceeds = money(proceeds + takeProceeds);
		need = money(need - take);
	}
	if (need > 0) throw new Error("insufficient btc");
	return {
		lots: next,
		basis,
		proceeds
	};
}
function markPeak(state, payload) {
	const mark = payload.mark;
	if (typeof mark !== "number" || !Number.isFinite(mark) || mark <= 0) return state;
	const equity = money(state.cash + btcQty(state) * mark);
	return {
		...state,
		lastMark: mark,
		peakEquity: state.peakEquity == null ? equity : Math.max(state.peakEquity, equity)
	};
}
function effect(state, event) {
	const payload = event.payload;
	let next = state;
	switch (event.type) {
		case "DEPOSIT": {
			const amount = num(payload, "amount");
			if (!(amount > 0)) throw new Error("deposit must be positive");
			next = {
				...state,
				cash: money(state.cash + amount),
				contributed: money(state.contributed + amount)
			};
			break;
		}
		case "WITHDRAWAL": {
			const amount = num(payload, "amount");
			if (!(amount > 0)) throw new Error("withdrawal must be positive");
			if (amount > availableCash(state) + 1e-9) throw new Error("insufficient balance");
			next = {
				...state,
				cash: money(state.cash - amount),
				contributed: money(state.contributed - amount)
			};
			break;
		}
		case "RECONCILIATION_ADJUSTMENT": {
			const amount = num(payload, "amount");
			if (!Number.isFinite(amount) || amount === 0) throw new Error("adjustment is unknown");
			next = {
				...state,
				cash: money(state.cash + amount),
				adjustments: money(state.adjustments + amount)
			};
			break;
		}
		case "ORDER_REQUESTED": {
			const orderId = text(payload, "orderId");
			const sleeveId = event.sleeveId;
			if (!sleeveId) throw new Error("sleeve is unknown");
			if (state.orders[orderId]) throw new Error("duplicate order");
			const side = text(payload, "side");
			if (side !== "BUY" && side !== "SELL") throw new Error("side is unknown");
			const qty = num(payload, "qty");
			const price = num(payload, "price");
			const fee = num(payload, "fee");
			if (!(qty > 0) || !(price > 0) || fee < 0) throw new Error("order terms are invalid");
			const order = {
				id: orderId,
				sleeveId,
				side,
				qty,
				filled: 0,
				price,
				feeBudget: fee,
				feeCharged: 0,
				reservedCash: 0,
				status: "requested"
			};
			next = {
				...state,
				orders: {
					...state.orders,
					[orderId]: order
				},
				sleeves: state.sleeves.includes(sleeveId) ? state.sleeves : [...state.sleeves, sleeveId]
			};
			break;
		}
		case "ORDER_ACCEPTED": {
			const order = state.orders[text(payload, "orderId")];
			if (!order || order.status !== "requested") throw new Error("order is not acceptable");
			if (order.side === "BUY") {
				const reserve = money(order.qty * order.price + order.feeBudget);
				if (reserve > availableCash(state) + 1e-9) throw new Error("insufficient balance");
				next = {
					...state,
					reservedCash: addReserve(state, order.sleeveId, reserve),
					orders: {
						...state.orders,
						[order.id]: {
							...order,
							status: "open",
							reservedCash: reserve
						}
					}
				};
			} else {
				const free = money(btcQty(state, order.sleeveId) - reservedBtc(state, order.sleeveId));
				if (order.qty > free + 1e-9) throw new Error("insufficient btc");
				next = {
					...state,
					orders: {
						...state.orders,
						[order.id]: {
							...order,
							status: "open"
						}
					}
				};
			}
			break;
		}
		case "ORDER_REJECTED": {
			const order = state.orders[text(payload, "orderId")];
			if (!order || order.status === "done" || order.status === "rejected") throw new Error("order cannot be rejected");
			let reservedCash = state.reservedCash;
			if (order.reservedCash > 0) reservedCash = addReserve(state, order.sleeveId, -order.reservedCash);
			next = {
				...state,
				reservedCash,
				orders: {
					...state.orders,
					[order.id]: {
						...order,
						status: "rejected",
						reservedCash: 0
					}
				}
			};
			break;
		}
		case "FILL_PARTIAL":
		case "FILL_COMPLETE": {
			const order = state.orders[text(payload, "orderId")];
			if (!order || order.status !== "open") throw new Error("order is not open");
			const qty = num(payload, "qty");
			const price = num(payload, "price");
			if (!(qty > 0) || !(price > 0)) throw new Error("fill is invalid");
			const remaining = money(order.qty - order.filled);
			if (qty > remaining + 1e-9) throw new Error("fill exceeds order");
			if (event.type === "FILL_PARTIAL" && !(qty < remaining)) throw new Error("partial fill must leave a remainder");
			if (event.type === "FILL_COMPLETE" && money(qty - remaining) !== 0) throw new Error("complete fill must finish the order");
			if (order.side === "BUY") {
				const cost = money(qty * price);
				if (cost > state.cash + 1e-9) throw new Error("insufficient balance");
				const lot = {
					id: `${event.id}:lot`,
					orderId: order.id,
					sleeveId: order.sleeveId,
					acquiredAt: event.time,
					price,
					qty,
					remaining: qty,
					fees: 0,
					costBasis: cost,
					remainingBasis: cost,
					disposals: []
				};
				next = {
					...state,
					cash: money(state.cash - cost),
					reservedCash: addReserve(state, order.sleeveId, -cost),
					lots: [...state.lots, lot],
					orders: {
						...state.orders,
						[order.id]: {
							...order,
							filled: money(order.filled + qty),
							reservedCash: money(order.reservedCash - cost),
							status: event.type === "FILL_COMPLETE" ? "done" : "open"
						}
					}
				};
			} else {
				const sold = consumeFifo(state.lots, order.sleeveId, qty, price, event.time, event.id);
				next = {
					...state,
					cash: money(state.cash + sold.proceeds),
					realized: money(state.realized + sold.proceeds - sold.basis),
					lots: sold.lots,
					orders: {
						...state.orders,
						[order.id]: {
							...order,
							filled: money(order.filled + qty),
							status: event.type === "FILL_COMPLETE" ? "done" : "open"
						}
					}
				};
			}
			break;
		}
		case "FEE_CHARGED": {
			const order = state.orders[text(payload, "orderId")];
			if (!order) throw new Error("fee order is unknown");
			const amount = num(payload, "amount");
			if (amount < 0) throw new Error("fee is invalid");
			if (amount > state.cash + 1e-9) throw new Error("insufficient balance");
			if (order.side === "BUY") {
				const fresh = state.lots.filter((lot) => lot.orderId === order.id && lot.fees === 0 && lot.remaining === lot.qty);
				const base = fresh.reduce((sum, lot) => sum + lot.qty, 0);
				if (!(base > 0) && amount > 0) throw new Error("fee has no lot");
				const lots = state.lots.map((lot) => {
					if (!fresh.includes(lot) || !(base > 0)) return lot;
					const share = money(amount * (lot.qty / base));
					return {
						...lot,
						fees: money(lot.fees + share),
						costBasis: money(lot.costBasis + share),
						remainingBasis: money(lot.remainingBasis + share)
					};
				});
				const reservedCut = Math.min(order.reservedCash, amount);
				let reservedCash = addReserve(state, order.sleeveId, -reservedCut);
				let reservedLeft = money(order.reservedCash - reservedCut);
				if (order.status === "done" && reservedLeft > 0) {
					reservedCash = {
						...reservedCash,
						[order.sleeveId]: money((reservedCash[order.sleeveId] ?? 0) - reservedLeft)
					};
					reservedLeft = 0;
				}
				next = {
					...state,
					cash: money(state.cash - amount),
					fees: money(state.fees + amount),
					lots,
					reservedCash,
					orders: {
						...state.orders,
						[order.id]: {
							...order,
							feeCharged: money(order.feeCharged + amount),
							reservedCash: reservedLeft
						}
					}
				};
			} else next = {
				...state,
				cash: money(state.cash - amount),
				fees: money(state.fees + amount),
				realized: money(state.realized - amount),
				lots: attributeSellFee(state.lots, order.id, amount),
				orders: {
					...state.orders,
					[order.id]: {
						...order,
						feeCharged: money(order.feeCharged + amount)
					}
				}
			};
			break;
		}
		case "POSITION_OPENED": {
			const sleeveId = event.sleeveId;
			if (!sleeveId) throw new Error("sleeve is unknown");
			if (money(btcQty(state, sleeveId) - num(payload, "qty")) !== 0) throw new Error("position open qty mismatch");
			const avg = averageCost(state, sleeveId);
			if (avg == null || money(avg - num(payload, "avgPrice")) !== 0) throw new Error("average cost mismatch");
			next = state;
			break;
		}
		case "POSITION_REDUCED": {
			const sleeveId = event.sleeveId;
			if (!sleeveId) throw new Error("sleeve is unknown");
			if (money(btcQty(state, sleeveId) - num(payload, "remaining")) !== 0) throw new Error("reduced position mismatch");
			next = state;
			break;
		}
		case "POSITION_CLOSED": {
			const sleeveId = event.sleeveId;
			if (!sleeveId) throw new Error("sleeve is unknown");
			if (btcQty(state, sleeveId) !== 0) throw new Error("position is still open");
			next = state;
			break;
		}
		default: throw new Error("event type is unknown");
	}
	return markPeak(next, payload);
}
function attributeSellFee(lots, orderId, amount) {
	const next = lots.map((lot) => ({
		...lot,
		disposals: lot.disposals.map((row) => ({ ...row }))
	}));
	if (!(amount > 0)) return next;
	for (let lotIndex = next.length - 1; lotIndex >= 0; lotIndex--) {
		const lot = next[lotIndex];
		for (let i = lot.disposals.length - 1; i >= 0; i--) {
			const row = lot.disposals[i];
			if (!row.eventId.startsWith(`${orderId}:`) || row.fee > 0) continue;
			row.fee = money(amount);
			row.realized = money(row.realized - amount);
			return next;
		}
	}
	return next;
}
function commit(state, drafts, status = "accepted") {
	let next = state;
	const appended = [];
	try {
		for (const draft of drafts) {
			if (next.ids.includes(draft.id)) return {
				status: "ignored",
				error: "duplicate event",
				state,
				appended: []
			};
			const event = seal(next, draft);
			next = effect(next, event);
			next = {
				...next,
				events: [...next.events, event],
				ids: [...next.ids, event.id]
			};
			appended.push(event);
		}
	} catch (error) {
		return {
			status: "ignored",
			error: error instanceof Error ? error.message : "rejected",
			state,
			appended: []
		};
	}
	return {
		status,
		error: status === "rejected" ? "rejected" : null,
		state: next,
		appended
	};
}
function replay(events) {
	let state = createPortfolio();
	for (const event of events) {
		if (state.ids.includes(event.id)) throw new Error("duplicate event");
		const expected = seal(state, {
			id: event.id,
			time: event.time,
			type: event.type,
			sleeveId: event.sleeveId,
			payload: event.payload
		});
		if (event.seq !== expected.seq || event.prevHash !== expected.prevHash || event.hash !== expected.hash) throw new Error("ledger hash mismatch");
		state = effect(state, event);
		state = {
			...state,
			events: [...state.events, event],
			ids: [...state.ids, event.id]
		};
	}
	return state;
}
function reconcile(state, mark) {
	const base = {
		cash: state.cash,
		available: availableCash(state),
		reserved: reservedTotal(state)
	};
	if (mark == null || !Number.isFinite(mark) || mark < 0) return {
		...base,
		mark: null,
		marketValue: null,
		unrealized: null,
		equity: null,
		residual: null,
		status: "unknown"
	};
	const marketValue = money(btcQty(state) * mark);
	const unrealized = money(marketValue - openBasis(state));
	const equity = money(state.cash + marketValue);
	const residual = money(equity - money(state.contributed + state.adjustments + state.realized + unrealized));
	return {
		...base,
		mark,
		marketValue,
		unrealized,
		equity,
		residual,
		status: residual === 0 ? "balanced" : "discrepancy"
	};
}
function authorizeAllocation(state, limits, input) {
	const reasons = [];
	if (!input.sleeveId) reasons.push("sleeve is unknown");
	if (!(input.qty > 0) || !Number.isFinite(input.qty)) reasons.push("quantity is unknown");
	if (!(input.price > 0) || !Number.isFinite(input.price)) reasons.push("price is unknown");
	if (!(input.fee >= 0) || !Number.isFinite(input.fee)) reasons.push("fee is unknown");
	if (input.side === "SELL") {
		const free = money(btcQty(state, input.sleeveId) - reservedBtc(state, input.sleeveId));
		if (!(input.qty > 0) || input.qty > free + 1e-9) reasons.push("insufficient btc");
		return {
			allowed: reasons.length === 0,
			reasons
		};
	}
	const notional = Number.isFinite(input.qty) && Number.isFinite(input.price) ? money(input.qty * input.price) : NaN;
	const reserve = Number.isFinite(notional) && Number.isFinite(input.fee) ? money(notional + input.fee) : NaN;
	if (!Number.isFinite(reserve) || reserve > availableCash(state) + 1e-9) reasons.push("insufficient balance");
	if (input.mark == null || !Number.isFinite(input.mark) || input.mark <= 0) {
		reasons.push("mark is unknown");
		return {
			allowed: false,
			reasons
		};
	}
	const held = money(btcQty(state) * input.mark);
	const sleeveHeld = money(btcQty(state, input.sleeveId) * input.mark);
	const equity = money(state.cash + held);
	if (!(equity > 0)) reasons.push("equity is unknown");
	if (Number.isFinite(notional) && held + notional > limits.maxPortfolioExposure + 1e-9) reasons.push("portfolio exposure breach");
	if (Number.isFinite(notional) && sleeveHeld + notional > limits.maxSleeveExposure + 1e-9) reasons.push("sleeve exposure breach");
	if (equity > 0 && Number.isFinite(notional) && (sleeveHeld + notional) / equity > limits.maxConcentration + 1e-12) reasons.push("concentration breach");
	const peak = state.peakEquity ?? equity;
	if ((peak > 0 ? (peak - equity) / peak : 0) >= limits.maxDrawdown) reasons.push("drawdown breach");
	return {
		allowed: reasons.length === 0,
		reasons
	};
}
function deposit(state, cmd) {
	return commit(state, [{
		id: `${cmd.id}:deposit`,
		time: cmd.time,
		type: "DEPOSIT",
		sleeveId: null,
		payload: { amount: cmd.amount }
	}]);
}
function withdraw(state, cmd) {
	if (!(cmd.amount > 0) || cmd.amount > availableCash(state) + 1e-9) return {
		status: "rejected",
		error: "insufficient balance",
		state,
		appended: []
	};
	return commit(state, [{
		id: `${cmd.id}:withdraw`,
		time: cmd.time,
		type: "WITHDRAWAL",
		sleeveId: null,
		payload: { amount: cmd.amount }
	}]);
}
function adjust(state, cmd) {
	return commit(state, [{
		id: `${cmd.id}:adjust`,
		time: cmd.time,
		type: "RECONCILIATION_ADJUSTMENT",
		sleeveId: null,
		payload: {
			amount: cmd.amount,
			reason: cmd.reason
		}
	}]);
}
function stageBuy(state, limits, cmd) {
	const decision = authorizeAllocation(state, limits, {
		...cmd,
		side: "BUY"
	});
	const requested = {
		id: `${cmd.id}:requested`,
		time: cmd.time,
		type: "ORDER_REQUESTED",
		sleeveId: cmd.sleeveId,
		payload: {
			orderId: cmd.id,
			side: "BUY",
			qty: cmd.qty,
			price: cmd.price,
			fee: cmd.fee,
			mark: cmd.mark
		}
	};
	if (!decision.allowed) return commit(state, [requested, {
		id: `${cmd.id}:rejected`,
		time: cmd.time,
		type: "ORDER_REJECTED",
		sleeveId: cmd.sleeveId,
		payload: {
			orderId: cmd.id,
			reason: decision.reasons[0] ?? "rejected",
			mark: cmd.mark
		}
	}], "rejected");
	return commit(state, [requested, {
		id: `${cmd.id}:accepted`,
		time: cmd.time,
		type: "ORDER_ACCEPTED",
		sleeveId: cmd.sleeveId,
		payload: {
			orderId: cmd.id,
			mark: cmd.mark
		}
	}]);
}
function fillBuy(state, cmd) {
	const order = state.orders[cmd.orderId];
	if (!order || order.status !== "open" || order.side !== "BUY") return {
		status: "ignored",
		error: "order is not open",
		state,
		appended: []
	};
	const remaining = money(order.qty - order.filled);
	if (!(cmd.qty > 0) || cmd.qty > remaining + 1e-9) return {
		status: "rejected",
		error: "fill exceeds order",
		state,
		appended: []
	};
	const kind = cmd.qty < remaining ? "FILL_PARTIAL" : "FILL_COMPLETE";
	const fill = {
		id: `${cmd.id}:fill`,
		time: cmd.time,
		type: kind,
		sleeveId: order.sleeveId,
		payload: {
			orderId: order.id,
			qty: cmd.qty,
			price: order.price,
			mark: cmd.mark
		}
	};
	const fee = {
		id: `${cmd.id}:fee`,
		time: cmd.time,
		type: "FEE_CHARGED",
		sleeveId: order.sleeveId,
		payload: {
			orderId: order.id,
			amount: cmd.fee,
			mark: cmd.mark
		}
	};
	const scratch = commit(state, [fill, fee]);
	if (scratch.status !== "accepted") return scratch;
	if (!(money(btcQty(state, order.sleeveId)) === 0)) return scratch;
	const avg = averageCost(scratch.state, order.sleeveId);
	const qty = btcQty(scratch.state, order.sleeveId);
	if (avg == null) return scratch;
	return commit(state, [
		fill,
		fee,
		{
			id: `${cmd.id}:position`,
			time: cmd.time,
			type: "POSITION_OPENED",
			sleeveId: order.sleeveId,
			payload: {
				qty,
				avgPrice: avg,
				mark: cmd.mark
			}
		}
	]);
}
function sell(state, limits, cmd) {
	const decision = authorizeAllocation(state, limits, {
		...cmd,
		side: "SELL"
	});
	const requested = {
		id: `${cmd.id}:requested`,
		time: cmd.time,
		type: "ORDER_REQUESTED",
		sleeveId: cmd.sleeveId,
		payload: {
			orderId: cmd.id,
			side: "SELL",
			qty: cmd.qty,
			price: cmd.price,
			fee: cmd.fee,
			mark: cmd.mark
		}
	};
	if (!decision.allowed) return commit(state, [requested, {
		id: `${cmd.id}:rejected`,
		time: cmd.time,
		type: "ORDER_REJECTED",
		sleeveId: cmd.sleeveId,
		payload: {
			orderId: cmd.id,
			reason: decision.reasons[0] ?? "rejected",
			mark: cmd.mark
		}
	}], "rejected");
	const after = money(btcQty(state, cmd.sleeveId) - cmd.qty);
	const positionType = after === 0 ? "POSITION_CLOSED" : "POSITION_REDUCED";
	return commit(state, [
		requested,
		{
			id: `${cmd.id}:accepted`,
			time: cmd.time,
			type: "ORDER_ACCEPTED",
			sleeveId: cmd.sleeveId,
			payload: {
				orderId: cmd.id,
				mark: cmd.mark
			}
		},
		{
			id: `${cmd.id}:fill`,
			time: cmd.time,
			type: "FILL_COMPLETE",
			sleeveId: cmd.sleeveId,
			payload: {
				orderId: cmd.id,
				qty: cmd.qty,
				price: cmd.price,
				mark: cmd.mark
			}
		},
		{
			id: `${cmd.id}:fee`,
			time: cmd.time,
			type: "FEE_CHARGED",
			sleeveId: cmd.sleeveId,
			payload: {
				orderId: cmd.id,
				amount: cmd.fee,
				mark: cmd.mark
			}
		},
		{
			id: `${cmd.id}:position`,
			time: cmd.time,
			type: positionType,
			sleeveId: cmd.sleeveId,
			payload: positionType === "POSITION_CLOSED" ? {
				qty: cmd.qty,
				mark: cmd.mark
			} : {
				qty: cmd.qty,
				remaining: after,
				mark: cmd.mark
			}
		}
	]);
}
function applyCommand(state, command) {
	switch (command.kind) {
		case "deposit": return deposit(state, command);
		case "withdraw": return withdraw(state, command);
		case "adjust": return adjust(state, command);
		case "stage-buy": return stageBuy(state, command.limits, command);
		case "fill-buy": return fillBuy(state, command);
		case "sell": return sell(state, command.limits, command);
		default: return {
			status: "ignored",
			error: "command is unknown",
			state,
			appended: []
		};
	}
}
//#endregion
export { stepCandle as _, availableCash as a, createBook as c, reconcile as d, replay as f, setEmergency as g, runSequence as h, assessSettlement as i, drawdown as l, runBacktest as m, SERVER_PORTFOLIO_LIMITS as n, btcQty as o, reservedTotal as p, applyCommand as r, buildPlan as s, BUILD_RUNGS as t, equityOf as u, unrealized as v, verifyChain as y };
