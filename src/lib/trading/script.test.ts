import assert from "node:assert/strict";
import test from "node:test";
import { runDeskScript, sampleCandles } from "./script.ts";
import type { Candle } from "./types.ts";

function flat(closes: number[]): Candle[] {
  return closes.map((close, i) => ({
    time: 1_700_000_000 + i * 3600,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));
}

test("the script runs on local candles and does not need a network", () => {
  const run = runDeskScript(
    "entry when close > 10\nexit when close > 12\n",
    flat([9, 11, 12, 13]),
    0,
    1000,
  );
  assert.equal(run.ok, true);
  if (!run.ok) return;
  assert.equal(run.trades.length, 1);
  assert.equal(run.trades[0]!.entry, 11);
  assert.equal(run.trades[0]!.exit, 13);
  assert.ok(run.net > 0);
  assert.equal(run.markedUsdc, Math.round(run.net * 0.1 * 100) / 100);
});

test("a fee comes out of the trade and a bad script is refused", () => {
  const run = runDeskScript("entry when close > 1\nexit when close > 1\n", flat([2, 2]), 0.009, 100);
  assert.equal(run.ok, true);
  if (!run.ok) return;
  assert.ok(run.fees > 0);
  assert.ok(run.net < 0);
  const bad = runDeskScript("buy the top", sampleCandles());
  assert.equal(bad.ok, false);
});
