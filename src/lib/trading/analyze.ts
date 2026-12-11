import { fortitradeDecision } from "./fortitrade.ts";
import { chooseTechnique } from "./guide.ts";
import {
  atrSeries,
  emaSeries,
  macdSeries,
  mean,
  rollingVwap,
  rsiSeries,
  swings,
  volumeRatio,
} from "./indicators.ts";
import type { Analysis, Candle, Regime, Vote } from "./types.ts";

export type Snapshot = {
  candles: Candle[];
  rsi: (number | null)[];
  emaFast: (number | null)[];
  emaSlow: (number | null)[];
  macd: ReturnType<typeof macdSeries>;
  atr: (number | null)[];
};

export function buildSnapshot(candles: Candle[]): Snapshot {
  const closes = candles.map((c) => c.close);
  return {
    candles,
    rsi: rsiSeries(closes, 14),
    emaFast: emaSeries(closes, 9),
    emaSlow: emaSeries(closes, 21),
    macd: macdSeries(closes, 12, 26, 9),
    atr: atrSeries(candles, 14),
  };
}

function regimeAt(snap: Snapshot, i: number): Regime {
  const c = snap.candles;
  if (i < 26 || snap.emaFast[i] == null || snap.emaSlow[i] == null || snap.atr[i] == null) {
    return "WARMUP";
  }
  if (i >= 24) {
    const past = c[i - 24]!.close;
    if (past > 0 && c[i]!.close / past - 1 <= -0.1) return "CRASH";
  }
  const atrWindow: number[] = [];
  for (let k = Math.max(0, i - 13); k <= i; k++) {
    if (snap.atr[k] != null) atrWindow.push(snap.atr[k]!);
  }
  const atrAvg = mean(atrWindow);
  const highVol = atrAvg != null && snap.atr[i]! > atrAvg * 1.5;
  const fast = snap.emaFast[i]!;
  const slow = snap.emaSlow[i]!;
  const prevFast = i >= 3 ? snap.emaFast[i - 3] : null;
  const rising = prevFast != null && fast > prevFast;
  const falling = prevFast != null && fast < prevFast;
  if (highVol) return "HIGH_VOL";
  if (fast > slow && rising) return "TREND_UP";
  if (fast < slow && falling) return "TREND_DOWN";
  return "RANGE";
}

export function analyzeAt(snap: Snapshot, i: number): Analysis {
  const candle = snap.candles[i]!;
  const rsi = snap.rsi[i] ?? null;
  const macd = snap.macd[i] ?? null;
  const prevMacd = i > 0 ? (snap.macd[i - 1] ?? null) : null;
  const emaFast = snap.emaFast[i] ?? null;
  const emaSlow = snap.emaSlow[i] ?? null;
  const prevEmaFast = i > 0 ? (snap.emaFast[i - 1] ?? null) : null;
  const prevEmaSlow = i > 0 ? (snap.emaSlow[i - 1] ?? null) : null;
  const vwap = rollingVwap(snap.candles, i, 48);
  const prevVwap = i > 0 ? rollingVwap(snap.candles, i - 1, 48) : null;
  const prevClose = i > 0 ? snap.candles[i - 1]!.close : null;
  const atr = snap.atr[i] ?? null;
  const vol = volumeRatio(snap.candles, i, 20);
  const { support, resistance } = swings(snap.candles, i, 3, 80);
  const regime = regimeAt(snap, i);
  const ready = regime !== "WARMUP" && rsi != null && macd != null && atr != null && vwap != null;

  const rsiVote = fortitradeDecision({ rsi: rsi ?? undefined, signal: "HOLD" });
  const macdCrossUp = prevMacd != null && macd != null && prevMacd.hist <= 0 && macd.hist > 0;
  const macdCrossDown = prevMacd != null && macd != null && prevMacd.hist >= 0 && macd.hist < 0;
  const emaCrossUp =
    prevEmaFast != null &&
    prevEmaSlow != null &&
    emaFast != null &&
    emaSlow != null &&
    prevEmaFast <= prevEmaSlow &&
    emaFast > emaSlow;
  const emaCrossDown =
    prevEmaFast != null &&
    prevEmaSlow != null &&
    emaFast != null &&
    emaSlow != null &&
    prevEmaFast >= prevEmaSlow &&
    emaFast < emaSlow;
  const vwapCrossUp =
    prevClose != null && prevVwap != null && vwap != null && prevClose <= prevVwap && candle.close > vwap;
  const vwapCrossDown =
    prevClose != null && prevVwap != null && vwap != null && prevClose >= prevVwap && candle.close < vwap;
  const supportBounce =
    support != null &&
    candle.low <= support * 1.002 &&
    candle.close > support &&
    candle.close > candle.open;
  const resistanceReject =
    resistance != null &&
    candle.high >= resistance * 0.998 &&
    candle.close < resistance &&
    candle.close < candle.open;

  const votes: Vote[] = [
    {
      id: "fortitrade_rsi",
      name: "RSI extreme",
      side: rsi == null ? "HOLD" : rsiVote,
      note:
        rsi == null
          ? "RSI warming up"
          : `RSI ${rsi.toFixed(1)}. FortiTrade rule: buy below 30, sell above 70.`,
    },
    {
      id: "macd",
      name: "MACD",
      side: macdCrossUp ? "BUY" : macdCrossDown ? "SELL" : "HOLD",
      note: macd
        ? `Histogram ${macd.hist.toFixed(2)}${macdCrossUp ? " crossed above zero" : macdCrossDown ? " crossed below zero" : ""}`
        : "MACD warming up",
    },
    {
      id: "ema",
      name: "EMA 9/21",
      side: emaCrossUp ? "BUY" : emaCrossDown ? "SELL" : "HOLD",
      note:
        emaFast != null && emaSlow != null
          ? `Fast ${emaFast.toFixed(2)} / slow ${emaSlow.toFixed(2)}`
          : "EMA warming up",
    },
    {
      id: "vwap",
      name: "VWAP",
      side: vwapCrossUp ? "BUY" : vwapCrossDown ? "SELL" : "HOLD",
      note: vwap != null ? `Rolling VWAP ${vwap.toFixed(2)}` : "VWAP unavailable",
    },
    {
      id: "structure",
      name: "Support / resistance",
      side: supportBounce ? "BUY" : resistanceReject ? "SELL" : "HOLD",
      note: `Support ${support?.toFixed(0) ?? "—"} · resistance ${resistance?.toFixed(0) ?? "—"}`,
    },
  ];

  const parts: string[] = [];
  if (emaFast != null && emaSlow != null && emaFast > emaSlow) parts.push("EMA stack up");
  if (macd != null && macd.hist > 0) parts.push("MACD histogram positive");
  if (vwap != null && candle.close > vwap) parts.push("Price above VWAP");
  if (rsi != null && rsi < 45) parts.push("RSI below 45");
  if (vol != null && vol >= 1) parts.push("Volume at or above average");
  const setupScore = parts.length;

  let freshTrigger: string | null = null;
  if (rsi != null && i > 0 && (snap.rsi[i - 1] ?? 100) < 30 && rsi >= 30) {
    freshTrigger = "RSI reclaimed 30";
  } else if (macdCrossUp) freshTrigger = "MACD histogram crossed above zero";
  else if (emaCrossUp) freshTrigger = "EMA 9 crossed above EMA 21";
  else if (vwapCrossUp) freshTrigger = "Price crossed above VWAP";
  else if (supportBounce) freshTrigger = "Support bounce";
  else if (rsi != null && rsi < 30) freshTrigger = "RSI still below 30";

  const reasons: string[] = [];
  let action: Analysis["action"] = "HOLD";

  const exitReasons: string[] = [];
  if (regime === "CRASH") exitReasons.push("24-bar drop reached 10%");
  if (rsi != null && rsi > 70) exitReasons.push("RSI above 70");
  if (emaCrossDown) exitReasons.push("EMA 9 crossed below EMA 21");
  if (macdCrossDown && vwap != null && candle.close < vwap) {
    exitReasons.push("MACD rolled over under VWAP");
  }

  const choice = chooseTechnique({ regime, ready, setupScore, freshTrigger, rsi });
  if (exitReasons.length > 0 && regime !== "WARMUP") {
    action = "EXIT_LONG";
    reasons.push(...exitReasons);
  } else if (choice.technique !== "stand_aside") {
    action = "ENTER_LONG";
    reasons.push(choice.reason, ...parts);
  } else {
    reasons.push(choice.reason);
  }

  const conflicts: string[] = [];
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
    conflicts,
  };
}

export function latestAnalysis(candles: Candle[]): Analysis | null {
  if (candles.length === 0) return null;
  const snap = buildSnapshot(candles);
  return analyzeAt(snap, candles.length - 1);
}
