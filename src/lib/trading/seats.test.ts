import assert from "node:assert/strict";
import test from "node:test";
import { seatSplit } from "./seats.ts";

test("the operator seat keeps its own sweep and pays no platform fee", () => {
  const split = seatSplit(100, "operator");
  assert.equal(split.feeRate, 0);
  assert.equal(split.toOperator, 10);
  assert.equal(split.traderKeeps, 90);
  assert.equal(seatSplit(-40, "operator").toOperator, 0);
});

test("a guest marks 10 percent for the operator and keeps the rest", () => {
  const split = seatSplit(100, "guest");
  assert.equal(split.feeRate, 0.1);
  assert.equal(split.toOperator, 10);
  assert.equal(split.traderKeeps, 90);
  assert.equal(seatSplit(0, "guest").toOperator, 0);
});
