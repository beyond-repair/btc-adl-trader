import assert from "node:assert/strict";
import test from "node:test";
import { EXPERIMENT_REGISTRY, GATE_STATUS, getStrategy } from "./registry.ts";

test("experiment registry contains the three legacy sources", () => {
  const ids = EXPERIMENT_REGISTRY.map((s) => s.id);
  assert.ok(ids.includes("btc-trading-kucoin-nn"));
  assert.ok(ids.includes("fortitrade-elite-pine"));
  assert.ok(ids.includes("fortitrade-rule-decision"));
  assert.ok(ids.includes("fantom-trading-bot-2"));
  for (const row of EXPERIMENT_REGISTRY) {
    assert.equal(row.claimClassification, "Claim 0 — not claimed for profit or live execution");
    assert.equal(row.performanceEvidence, "none");
  }
});

test("gate status keeps live orders disarmed", () => {
  assert.equal(GATE_STATUS.liveOrdersArmed, false);
  assert.equal(GATE_STATUS.ownerAuthorizationRequired, true);
  assert.equal(getStrategy("fantom-trading-bot-2")?.reconstructionStatus, "stub-only");
});
