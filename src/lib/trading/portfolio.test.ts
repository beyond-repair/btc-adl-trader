import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { LIVE_ORDER_ALLOWED } from "./risk.ts";
import {
  availableCash,
  averageCost,
  btcQty,
  createPortfolio,
  deposit,
  fillBuy,
  LOOSE_LIMITS,
  openBasis,
  reconcile,
  replay,
  reservedTotal,
  sell,
  stageBuy,
  withdraw,
  type Limits,
  type PortfolioState,
} from "./portfolio.ts";

const T0 = 1_700_000_000;

function funded(): PortfolioState {
  const depositResult = deposit(createPortfolio(), { id: "seed", time: T0, amount: 1000 });
  assert.equal(depositResult.status, "accepted");
  return depositResult.state;
}

function buy(state: PortfolioState, id: string, sleeve: string, qty: number, price: number, fee: number, mark: number, limits: Limits = LOOSE_LIMITS) {
  const staged = stageBuy(state, limits, { id, time: T0 + 1, sleeveId: sleeve, qty, price, fee, mark });
  assert.equal(staged.status, "accepted", staged.error ?? undefined);
  const filled = fillBuy(staged.state, { id: `${id}-fill`, time: T0 + 2, orderId: id, qty, fee, mark });
  assert.equal(filled.status, "accepted", filled.error ?? undefined);
  return filled.state;
}

test("two sleeves share cash and cannot spend another sleeve's reserve", () => {
  let state = funded();
  const staged = stageBuy(state, LOOSE_LIMITS, { id: "a", time: T0 + 1, sleeveId: "alpha", qty: 9, price: 100, fee: 0, mark: 100 });
  assert.equal(staged.status, "accepted");
  state = staged.state;
  assert.equal(reservedTotal(state), 900);
  assert.equal(availableCash(state), 100);
  const blocked = stageBuy(state, LOOSE_LIMITS, { id: "b", time: T0 + 1, sleeveId: "beta", qty: 2, price: 100, fee: 0, mark: 100 });
  assert.equal(blocked.status, "rejected");
  assert.equal(blocked.state.cash, 1000);
  assert.ok(blocked.state.events.some((event) => event.type === "ORDER_REJECTED"));
  assert.equal(availableCash(blocked.state), 100);
});

test("partial fill keeps the remainder reserved and opens one lot", () => {
  const staged = stageBuy(funded(), LOOSE_LIMITS, { id: "p", time: T0 + 1, sleeveId: "alpha", qty: 2, price: 100, fee: 2, mark: 100 });
  const partial = fillBuy(staged.state, { id: "p1", time: T0 + 2, orderId: "p", qty: 0.5, fee: 0.5, mark: 100 });
  assert.equal(partial.status, "accepted");
  assert.equal(partial.state.cash, 949.5);
  assert.equal(reservedTotal(partial.state), 151.5);
  assert.equal(btcQty(partial.state, "alpha"), 0.5);
  assert.equal(averageCost(partial.state, "alpha"), 101);
  assert.equal(partial.state.fees, 0.5);
  assert.ok(partial.state.events.some((event) => event.type === "FILL_PARTIAL"));
  assert.ok(partial.state.events.some((event) => event.type === "POSITION_OPENED"));
  const blocked = stageBuy(partial.state, LOOSE_LIMITS, { id: "other", time: T0 + 3, sleeveId: "beta", qty: 8, price: 100, fee: 0, mark: 100 });
  assert.equal(blocked.status, "rejected");
});

test("FIFO lots record a partial disposal and the realized gain", () => {
  let state = buy(funded(), "l1", "alpha", 1, 100, 0, 100);
  state = buy(state, "l2", "alpha", 1, 200, 0, 200);
  assert.equal(state.lots.length, 2);
  const sold = sell(state, LOOSE_LIMITS, { id: "s", time: T0 + 5, sleeveId: "alpha", qty: 1.5, price: 300, fee: 0, mark: 300 });
  assert.equal(sold.status, "accepted", sold.error ?? undefined);
  assert.equal(sold.state.realized, 250);
  assert.equal(btcQty(sold.state, "alpha"), 0.5);
  assert.equal(openBasis(sold.state, "alpha"), 100);
  const first = sold.state.lots[0]!;
  const second = sold.state.lots[1]!;
  assert.equal(first.remaining, 0);
  assert.equal(first.disposals.length, 1);
  assert.equal(first.disposals[0]!.costBasis, 100);
  assert.equal(second.remaining, 0.5);
  assert.equal(second.disposals[0]!.qty, 0.5);
  assert.equal(second.disposals[0]!.costBasis, 100);
  assert.ok(sold.state.events.some((event) => event.type === "POSITION_REDUCED"));
  const books = reconcile(sold.state, 300);
  assert.equal(books.status, "balanced");
  assert.equal(books.residual, 0);
  assert.equal(books.unrealized, 50);
});

test("fees move unrealized into realized only when the lot is closed", () => {
  const state = buy(funded(), "f", "alpha", 1, 100, 1, 110);
  const open = reconcile(state, 110);
  assert.equal(open.status, "balanced");
  assert.equal(state.realized, 0);
  assert.equal(open.unrealized, 9);
  assert.equal(state.fees, 1);
  const closed = sell(state, LOOSE_LIMITS, { id: "fs", time: T0 + 6, sleeveId: "alpha", qty: 1, price: 110, fee: 1, mark: 110 });
  assert.equal(closed.status, "accepted", closed.error ?? undefined);
  assert.equal(closed.state.realized, 8);
  assert.equal(btcQty(closed.state), 0);
  const flat = reconcile(closed.state, 110);
  assert.equal(flat.unrealized, 0);
  assert.equal(flat.status, "balanced");
  assert.equal(flat.equity, 1008);
  assert.ok(closed.state.events.some((event) => event.type === "POSITION_CLOSED"));
  const disposal = closed.state.lots[0]!.disposals[0]!;
  assert.equal(disposal.fee, 1);
  assert.equal(disposal.realized, 8);
  assert.equal(disposal.disposedAt, T0 + 6);
});

test("deposits and withdrawals change only external capital", () => {
  let state = funded();
  const added = deposit(state, { id: "more", time: T0 + 1, amount: 25 });
  state = added.state;
  assert.equal(state.contributed, 1025);
  const removed = withdraw(state, { id: "out", time: T0 + 2, amount: 25 });
  assert.equal(removed.status, "accepted");
  assert.equal(removed.state.cash, 1000);
  assert.equal(removed.state.contributed, 1000);
  const tooMuch = withdraw(removed.state, { id: "too", time: T0 + 3, amount: 1000.01 });
  assert.equal(tooMuch.status, "rejected");
  assert.equal(tooMuch.state.cash, 1000);
  assert.equal(tooMuch.appended.length, 0);
});

test("replay, restart, and duplicate ids keep one ledger", () => {
  const state = buy(funded(), "r", "alpha", 1, 100, 1, 100);
  const again = replay(state.events);
  assert.equal(again.cash, state.cash);
  assert.equal(again.realized, state.realized);
  assert.equal(again.fees, state.fees);
  assert.deepEqual(again.lots, state.lots);
  assert.deepEqual(again.reservedCash, state.reservedCash);
  assert.equal(again.events.length, state.events.length);
  const dup = deposit(state, { id: "seed", time: T0, amount: 1000 });
  assert.equal(dup.status, "ignored");
  assert.equal(dup.state.cash, state.cash);
  assert.equal(dup.appended.length, 0);
  const tampered = state.events.map((event, index) => (index === 0 ? { ...event, payload: { ...event.payload, amount: 5 } } : event));
  assert.throws(() => replay(tampered), /hash mismatch|duplicate event/);
});

test("unknown marks stay unknown and a cash edit is a discrepancy", () => {
  const state = buy(funded(), "m", "alpha", 1, 100, 0, 100);
  const unknown = reconcile(state, null);
  assert.equal(unknown.status, "unknown");
  assert.equal(unknown.marketValue, null);
  assert.equal(unknown.unrealized, null);
  assert.equal(unknown.residual, null);
  const broken = reconcile({ ...state, cash: state.cash + 5 }, 100);
  assert.equal(broken.status, "discrepancy");
  assert.equal(broken.residual, 5);
});

test("exposure, concentration, and drawdown rejects are server-side checks", () => {
  const rich = funded();
  const exposure = stageBuy(rich, { ...LOOSE_LIMITS, maxPortfolioExposure: 50 }, { id: "e", time: T0, sleeveId: "alpha", qty: 1, price: 100, fee: 0, mark: 100 });
  assert.equal(exposure.status, "rejected");
  assert.equal(exposure.state.events.at(-1)?.payload.reason, "portfolio exposure breach");
  const sleeve = stageBuy(rich, { ...LOOSE_LIMITS, maxSleeveExposure: 40 }, { id: "sv", time: T0, sleeveId: "alpha", qty: 1, price: 100, fee: 0, mark: 100 });
  assert.equal(sleeve.status, "rejected");
  assert.equal(sleeve.state.events.at(-1)?.payload.reason, "sleeve exposure breach");
  const concentration = stageBuy(rich, { ...LOOSE_LIMITS, maxConcentration: 0.1 }, { id: "c", time: T0, sleeveId: "alpha", qty: 2, price: 100, fee: 0, mark: 100 });
  assert.equal(concentration.status, "rejected");
  assert.equal(concentration.state.events.at(-1)?.payload.reason, "concentration breach");
  const held = buy(rich, "held", "alpha", 1, 100, 0, 100);
  const drawn = stageBuy(held, { ...LOOSE_LIMITS, maxDrawdown: 0.05 }, { id: "d", time: T0 + 9, sleeveId: "beta", qty: 0.1, price: 100, fee: 0, mark: 10 });
  assert.equal(drawn.status, "rejected");
  assert.equal(drawn.state.events.at(-1)?.payload.reason, "drawdown breach");
  const blind = stageBuy(rich, LOOSE_LIMITS, { id: "u", time: T0, sleeveId: "alpha", qty: 1, price: 100, fee: 0, mark: null });
  assert.equal(blind.status, "rejected");
  assert.equal(blind.state.events.at(-1)?.payload.reason, "mark is unknown");
});

test("live authorization is unchanged and the ledger is server-authoritative", () => {
  assert.equal(LIVE_ORDER_ALLOWED, false);
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
  const fnSrc = readFileSync(join(dir, "portfolio.functions.ts"), "utf8");
  const ledgerSrc = readFileSync(join(dir, "ledger.server.ts"), "utf8");
  // Server limits, never client limits.
  assert.match(ledgerSrc, /SERVER_PORTFOLIO_LIMITS/);
  // The client can never submit event history — commands only.
  assert.doesNotMatch(fnSrc, /replay\(data\.events\)/);
  assert.doesNotMatch(fnSrc, /events:\s*PortfolioEvent\[\]/);
  assert.doesNotMatch(fnSrc, /LIVE_ORDER_ALLOWED\s*=\s*true/);
  assert.doesNotMatch(fnSrc, /placeMarketOrder/);
});
