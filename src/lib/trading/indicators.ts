import type { Candle, MacdPoint } from "./types.ts";

export function roundTo(n: number, places: number): number {
  const m = 10 ** places;
  return Math.round(n * m) / m;
}

export function emaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i]!;
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  const rsiAt = () => {
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
  };
  out[period] = rsiAt();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = rsiAt();
  }
  return out;
}

export function macdSeries(
  closes: number[],
  fast = 12,
  slow = 26,
  signal = 9,
): (MacdPoint | null)[] {
  const emaFast = emaSeries(closes, fast);
  const emaSlow = emaSeries(closes, slow);
  const line: (number | null)[] = closes.map((_, i) =>
    emaFast[i] != null && emaSlow[i] != null ? emaFast[i]! - emaSlow[i]! : null,
  );
  const out: (MacdPoint | null)[] = line.map(() => null);
  const first = line.findIndex((v) => v != null);
  if (first < 0) return out;
  const vals = line.slice(first).map((v) => v ?? 0);
  const sig = emaSeries(vals, signal);
  for (let j = 0; j < sig.length; j++) {
    if (sig[j] == null) continue;
    const macd = vals[j]!;
    const signalV = sig[j]!;
    out[first + j] = { macd, signal: signalV, hist: macd - signalV };
  }
  return out;
}

export function atrSeries(candles: Candle[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(candles.length).fill(null);
  if (candles.length < period + 1) return out;
  const tr: number[] = [candles[0]!.high - candles[0]!.low];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i]!;
    const prev = candles[i - 1]!.close;
    tr.push(
      Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev)),
    );
  }
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i]!;
  let prev = sum / period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]!) / period;
    out[i] = prev;
  }
  return out;
}

export function rollingVwap(candles: Candle[], index: number, window = 48): number | null {
  if (index < 0 || index >= candles.length) return null;
  const start = Math.max(0, index - window + 1);
  let pv = 0;
  let v = 0;
  for (let i = start; i <= index; i++) {
    const c = candles[i]!;
    const tp = (c.high + c.low + c.close) / 3;
    pv += tp * c.volume;
    v += c.volume;
  }
  if (v <= 0) return candles[index]!.close;
  return pv / v;
}

export function volumeRatio(candles: Candle[], index: number, period = 20): number | null {
  if (index < period) return null;
  let sum = 0;
  for (let i = index - period; i < index; i++) sum += candles[i]!.volume;
  const avg = sum / period;
  if (avg <= 0) return null;
  return candles[index]!.volume / avg;
}

export function swings(
  candles: Candle[],
  index: number,
  wing = 3,
  lookback = 80,
): { support: number | null; resistance: number | null } {
  const last = index - wing;
  if (last < wing) return { support: null, resistance: null };
  const from = Math.max(wing, last - lookback);
  let support: number | null = null;
  let resistance: number | null = null;
  for (let i = from; i <= last; i++) {
    let pivotLow = true;
    let pivotHigh = true;
    for (let w = 1; w <= wing; w++) {
      if (candles[i]!.low > candles[i - w]!.low || candles[i]!.low > candles[i + w]!.low) {
        pivotLow = false;
      }
      if (
        candles[i]!.high < candles[i - w]!.high ||
        candles[i]!.high < candles[i + w]!.high
      ) {
        pivotHigh = false;
      }
    }
    if (pivotLow) support = candles[i]!.low;
    if (pivotHigh) resistance = candles[i]!.high;
  }
  return { support, resistance };
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
