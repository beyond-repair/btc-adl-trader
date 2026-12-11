import assert from "node:assert/strict";
import test from "node:test";
import { betterCross, KRAKEN_STARTER_TAKER, paceAtSize } from "./venues.ts";

test("picks the richer direction and keeps fees", () => {
  const cross = betterCross(
    { bid: 58812.89, ask: 58812.9 },
    { bid: 58830.9, ask: 58831 },
    0.006,
    KRAKEN_STARTER_TAKER,
    5,
  );
  assert.equal(cross.buyVenue, "coinbase");
  assert.equal(cross.sellVenue, "kraken");
  assert.ok(cross.grossPerBtc > 0);
  assert.ok(cross.feePerBtc > cross.grossPerBtc);
  assert.ok(cross.netPerBtc < 0);
});

test("a losing cross does not count as a dollar a minute", () => {
  const pace = paceAtSize(-500, 1000, 0.25, 50_000);
  assert.ok(pace.perCross < 0);
  assert.equal(pace.earnedPerMinute, 0);
  assert.equal(pace.meetsDollar, false);
});

test("only a real positive edge can meet the dollar target", () => {
  const small = paceAtSize(10, 1000, 0.25, 50_000);
  assert.equal(small.meetsDollar, false);
  const large = paceAtSize(10, 1_000_000, 0.5, 50_000);
  assert.equal(large.meetsDollar, true);
});
