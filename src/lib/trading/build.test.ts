import assert from "node:assert/strict";
import test from "node:test";
import { buildPlan, buildScale } from "./build.ts";

test("size stays on the first rung until realized net is positive enough", () => {
  assert.equal(buildScale(0), 0.2);
  assert.equal(buildScale(-25), 0.2);
  assert.equal(buildScale(9.99), 0.2);
  assert.equal(buildScale(10), 0.4);
  assert.equal(buildScale(100), 1);
});

test("pace is earned profit over time, and a loss is not a pace", () => {
  const start = 1_700_000_000;
  const early = buildPlan(0, start, start + 3600);
  assert.equal(early.step, 1);
  assert.equal(early.pace, 0);
  assert.equal(early.met, false);
  const built = buildPlan(60, start, start + 60 * 60);
  assert.equal(built.pace, 1);
  assert.equal(built.met, true);
  assert.equal(built.step, 4);
  const loss = buildPlan(-10, start, start + 600);
  assert.equal(loss.pace, 0);
  assert.equal(loss.step, 1);
});
