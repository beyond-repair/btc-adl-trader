import assert from "node:assert/strict";
import test from "node:test";
import { entryTier, NEXT_TIER_VOLUME_USD, takerRoundTrip } from "./fees.ts";

test("US entry tier is the published taker rate on both sides", () => {
  const us = entryTier("US");
  assert.equal(us.maker, 0.005);
  assert.equal(us.taker, 0.009);
  assert.equal(takerRoundTrip("US"), 0.018);
  assert.equal(NEXT_TIER_VOLUME_USD, 10_000);
});

test("cheaper regions stay on their published entry rates", () => {
  assert.equal(entryTier("EU_UK").taker, 0.005);
  assert.equal(entryTier("INTL").maker, 0.0009);
  assert.equal(entryTier("INTL").taker, 0.001);
});
