import assert from "node:assert/strict";
import test from "node:test";
import { applyNews, chooseTechnique, parseRssTitles, scoreNews } from "./guide.ts";
import type { Analysis } from "./types.ts";

test("trend and range are different techniques", () => {
  assert.equal(
    chooseTechnique({ regime: "TREND_UP", ready: true, setupScore: 4, freshTrigger: "EMA 9 crossed above EMA 21", rsi: 48 }).technique,
    "trend",
  );
  assert.equal(
    chooseTechnique({ regime: "RANGE", ready: true, setupScore: 4, freshTrigger: "RSI reclaimed 30", rsi: 32 }).technique,
    "range",
  );
  assert.equal(
    chooseTechnique({ regime: "TREND_UP", ready: true, setupScore: 4, freshTrigger: "RSI reclaimed 30", rsi: 32 }).technique,
    "stand_aside",
  );
  assert.equal(
    chooseTechnique({ regime: "CRASH", ready: true, setupScore: 5, freshTrigger: "EMA 9 crossed above EMA 21", rsi: 20 }).technique,
    "stand_aside",
  );
});

test("one shock headline blocks an entry and nothing else", () => {
  const titles = parseRssTitles("<rss><item><title><![CDATA[Exchange withdrawals halted]]></title></item><item><title>Bitcoin steady</title></item></rss>");
  assert.equal(titles.length, 2);
  const scored = scoreNews(titles);
  assert.equal(scored.shock, true);
  const blocked = applyNews(stub("ENTER_LONG"), true, scored.note);
  assert.equal(blocked.action, "HOLD");
  assert.equal(blocked.technique, "stand_aside");
  assert.equal(applyNews(stub("EXIT_LONG"), true, scored.note).action, "EXIT_LONG");
  assert.equal(scoreNews([{ title: "Bitcoin steady" }]).shock, false);
});

function stub(action: Analysis["action"]): Analysis {
  return {
    index: 1,
    time: 1,
    ready: true,
    price: 1,
    rsi: 40,
    macd: null,
    prevHist: null,
    emaFast: null,
    emaSlow: null,
    prevEmaFast: null,
    prevEmaSlow: null,
    vwap: null,
    prevClose: null,
    prevVwap: null,
    atr: null,
    volumeRatio: null,
    support: null,
    resistance: null,
    regime: "TREND_UP",
    votes: [],
    setupScore: 4,
    setupParts: [],
    freshTrigger: null,
    action,
    technique: "trend",
    reasons: ["test"],
    conflicts: [],
  };
}
