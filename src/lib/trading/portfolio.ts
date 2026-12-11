import { fnv1a } from "./book.ts";

/**
 * Portfolio ledger and treasury.
 *
 * Balances move only inside `effect`, and only from immutable events.
 * Replaying those events rebuilds the same cash, reserves, lots, and P&L.
 *
 * FIFO lot records are an audit trail. They are not a tax return and have
 * not been checked against any jurisdiction's reporting rules.
 *
 * This module does not place live orders and does not read LIVE_ORDER_ALLOWED.
 */
export const TAX_LOT_NOTE =
  "FIFO lots are an audit trail. Not a tax filing and not validated against reporting rules.";

const GENESIS = "00000000";
const SCALE = 1e8;

export function money(value: number): number {
  return Math.round(value * SCALE) / SCALE;
}

export type Side = "BUY" | "SELL";

export type PortfolioEventType =
  | "ORDER_REQUESTED"
  | "ORDER_ACCEPTED"
  | "ORDER_REJECTED"
  | "FILL_PARTIAL"
  | "FILL_COMPLETE"
  | "FEE_CHARGED"
  | "POSITION_OPENED"
  | "POSITION_REDUCED"
  | "POSITION_CLOSED"
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "RECONCILIATION_ADJUSTMENT";

export type Payload = Record<string, string | number | boolean | null>;

export type PortfolioEvent = {
  id: string;
  seq: number;
  time: number;
  type: PortfolioEventType;
  sleeveId: string | null;
  payload: Payload;
  prevHash: string;
  hash: string;
};

export type Disposal = {
  eventId: string;
  disposedAt: number;
  qty: number;
  proceeds: number;
  fee: number;
  costBasis: number;
  realized: number;
};

export type Lot = {
  id: string;
  orderId: string;
  sleeveId: string;
  acquiredAt: number;
  price: number;
  qty: number;
  remaining: number;
  fees: number;
  costBasis: number;
  remainingBasis: number;
  disposals: Disposal[];
};

export type ReservedOrder = {
  id: string;
  sleeveId: string;
  side: Side;
  qty: number;
  filled: number;
  price: number;
  feeBudget: number;
  feeCharged: number;
  reservedCash: number;
  status: "requested" | "open" | "done" | "rejected";
};

export type PortfolioState = {
  events: PortfolioEvent[];
  ids: string[];
  cash: number;
  reservedCash: Record<string, number>;
  contributed: number;
  adjustments: number;
  realized: number;
  fees: number;
  lots: Lot[];
  orders: Record<string, ReservedOrder>;
  sleeves: string[];
  peakEquity: number | null;
  lastMark: number | null;
};

export type Limits = {
  maxPortfolioExposure: number;
  maxSleeveExposure: number;
  maxConcentration: number;
  maxDrawdown: number;
};

/** Operator limits used by the server. Client-supplied limits are ignored there. */
export const SERVER_PORTFOLIO_LIMITS: Limits = {
  maxPortfolioExposure: 1_000_000,
  maxSleeveExposure: 250_000,
  maxConcentration: 0.5,
  maxDrawdown: 0.2,
};

export const LOOSE_LIMITS: Limits = {
  maxPortfolioExposure: 1_000_000,
  maxSleeveExposure: 1_000_000,
  maxConcentration: 1,
  maxDrawdown: 1,
};

export type CommandResult = {
  status: "accepted" | "rejected" | "ignored";
  error: string | null;
  state: PortfolioState;
  appended: PortfolioEvent[];
};

type Draft = {
  id: string;
  time: number;
  type: PortfolioEventType;
  sleeveId: string | null;
  payload: Payload;
};

export function createPortfolio(): PortfolioState {
  return {
    events: [],
    ids: [],
    cash: 0,
    reservedCash: {},
    contributed: 0,
    adjustments: 0,
    realized: 0,
    fees: 0,
    lots: [],
    orders: {},
    sleeves: [],
    peakEquity: null,
    lastMark: null,
  };
}

function stable(payload: Payload): string {
  return Object.keys(payload)
    .sort()
    .map((key) => `${key}:${String(payload[key])}`)
    .join("|");
}

function num(payload: Payload, key: string): number {
  const value = payload[key];
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${key} is unknown`);
  return value;
}

function text(payload: Payload, key: string): string {
  const value = payload[key];
  if (typeof value !== "string" || value.length === 0) throw new Error(`${key} is unknown`);
  return value;
}

export function reservedTotal(state: PortfolioState): number {
  return money(Object.values(state.reservedCash).reduce((sum, value) => sum + value, 0));
}

export function availableCash(state: PortfolioState): number {
  return money(state.cash - reservedTotal(state));
}

export function btcQty(state: PortfolioState, sleeveId?: string): number {
  return money(
    state.lots.reduce((sum, lot) => sum + (sleeveId == null || lot.sleeveId === sleeveId ? lot.remaining : 0), 0),
  );
}

export function openBasis(state: PortfolioState, sleeveId?: string): number {
  return money(
    state.lots.reduce((sum, lot) => sum + (sleeveId == null || lot.sleeveId === sleeveId ? lot.remainingBasis : 0), 0),
  );
}

export function averageCost(state: PortfolioState, sleeveId?: string): number | null {
  const qty = btcQty(state, sleeveId);
  if (!(qty > 0)) return null;
  return money(openBasis(state, sleeveId) / qty);
}

export function reservedBtc(state: PortfolioState, sleeveId: string): number {
  return money(
    Object.values(state.orders).reduce((sum, order) => {
      if (order.sleeveId !== sleeveId || order.side !== "SELL" || order.status !== "open") return sum;
      return sum + (order.qty - order.filled);
    }, 0),
  );
}

function seal(state: PortfolioState, draft: Draft): PortfolioEvent {
  const seq = state.events.length;
  const prevHash = state.events.at(-1)?.hash ?? GENESIS;
  const event: PortfolioEvent = { ...draft, seq, prevHash, hash: "" };
  event.hash = fnv1a(
    `${prevHash}|${event.id}|${seq}|${event.time}|${event.type}|${event.sleeveId ?? ""}|${stable(event.payload)}`,
  );
  return event;
}

function addReserve(state: PortfolioState, sleeveId: string, amount: number): Record<string, number> {
  return { ...state.reservedCash, [sleeveId]: money((state.reservedCash[sleeveId] ?? 0) + amount) };
}

function consumeFifo(
  lots: readonly Lot[],
  sleeveId: string,
  qty: number,
  price: number,
  time: number,
  eventId: string,
): { lots: Lot[]; basis: number; proceeds: number } {
  let need = qty;
  let basis = 0;
  let proceeds = 0;
  const next = lots.map((lot) => ({ ...lot, disposals: [...lot.disposals] }));
  for (const lot of next) {
    if (need <= 0) break;
    if (lot.sleeveId !== sleeveId || !(lot.remaining > 0)) continue;
    const take = money(Math.min(lot.remaining, need));
    const takeBasis = money(lot.remainingBasis * (take / lot.remaining));
    const takeProceeds = money(take * price);
    lot.remaining = money(lot.remaining - take);
    lot.remainingBasis = money(lot.remainingBasis - takeBasis);
    lot.disposals.push({
      eventId,
      disposedAt: time,
      qty: take,
      proceeds: takeProceeds,
      fee: 0,
      costBasis: takeBasis,
      realized: money(takeProceeds - takeBasis),
    });
    basis = money(basis + takeBasis);
    proceeds = money(proceeds + takeProceeds);
    need = money(need - take);
  }
  if (need > 0) throw new Error("insufficient btc");
  return { lots: next, basis, proceeds };
}

function markPeak(state: PortfolioState, payload: Payload): PortfolioState {
  const mark = payload.mark;
  if (typeof mark !== "number" || !Number.isFinite(mark) || mark <= 0) return state;
  const equity = money(state.cash + btcQty(state) * mark);
  return {
    ...state,
    lastMark: mark,
    peakEquity: state.peakEquity == null ? equity : Math.max(state.peakEquity, equity),
  };
}

function effect(state: PortfolioState, event: PortfolioEvent): PortfolioState {
  const payload = event.payload;
  let next = state;
  switch (event.type) {
    case "DEPOSIT": {
      const amount = num(payload, "amount");
      if (!(amount > 0)) throw new Error("deposit must be positive");
      next = { ...state, cash: money(state.cash + amount), contributed: money(state.contributed + amount) };
      break;
    }
    case "WITHDRAWAL": {
      const amount = num(payload, "amount");
      if (!(amount > 0)) throw new Error("withdrawal must be positive");
      if (amount > availableCash(state) + 1e-9) throw new Error("insufficient balance");
      next = { ...state, cash: money(state.cash - amount), contributed: money(state.contributed - amount) };
      break;
    }
    case "RECONCILIATION_ADJUSTMENT": {
      const amount = num(payload, "amount");
      if (!Number.isFinite(amount) || amount === 0) throw new Error("adjustment is unknown");
      next = { ...state, cash: money(state.cash + amount), adjustments: money(state.adjustments + amount) };
      break;
    }
    case "ORDER_REQUESTED": {
      const orderId = text(payload, "orderId");
      const sleeveId = event.sleeveId;
      if (!sleeveId) throw new Error("sleeve is unknown");
      if (state.orders[orderId]) throw new Error("duplicate order");
      const side = text(payload, "side");
      if (side !== "BUY" && side !== "SELL") throw new Error("side is unknown");
      const qty = num(payload, "qty");
      const price = num(payload, "price");
      const fee = num(payload, "fee");
      if (!(qty > 0) || !(price > 0) || fee < 0) throw new Error("order terms are invalid");
      const order: ReservedOrder = {
        id: orderId,
        sleeveId,
        side,
        qty,
        filled: 0,
        price,
        feeBudget: fee,
        feeCharged: 0,
        reservedCash: 0,
        status: "requested",
      };
      next = {
        ...state,
        orders: { ...state.orders, [orderId]: order },
        sleeves: state.sleeves.includes(sleeveId) ? state.sleeves : [...state.sleeves, sleeveId],
      };
      break;
    }
    case "ORDER_ACCEPTED": {
      const order = state.orders[text(payload, "orderId")];
      if (!order || order.status !== "requested") throw new Error("order is not acceptable");
      if (order.side === "BUY") {
        const reserve = money(order.qty * order.price + order.feeBudget);
        if (reserve > availableCash(state) + 1e-9) throw new Error("insufficient balance");
        next = {
          ...state,
          reservedCash: addReserve(state, order.sleeveId, reserve),
          orders: { ...state.orders, [order.id]: { ...order, status: "open", reservedCash: reserve } },
        };
      } else {
        const free = money(btcQty(state, order.sleeveId) - reservedBtc(state, order.sleeveId));
        if (order.qty > free + 1e-9) throw new Error("insufficient btc");
        next = { ...state, orders: { ...state.orders, [order.id]: { ...order, status: "open" } } };
      }
      break;
    }
    case "ORDER_REJECTED": {
      const order = state.orders[text(payload, "orderId")];
      if (!order || order.status === "done" || order.status === "rejected") throw new Error("order cannot be rejected");
      let reservedCash = state.reservedCash;
      if (order.reservedCash > 0) {
        reservedCash = addReserve(state, order.sleeveId, -order.reservedCash);
      }
      next = {
        ...state,
        reservedCash,
        orders: { ...state.orders, [order.id]: { ...order, status: "rejected", reservedCash: 0 } },
      };
      break;
    }
    case "FILL_PARTIAL":
    case "FILL_COMPLETE": {
      const order = state.orders[text(payload, "orderId")];
      if (!order || order.status !== "open") throw new Error("order is not open");
      const qty = num(payload, "qty");
      const price = num(payload, "price");
      if (!(qty > 0) || !(price > 0)) throw new Error("fill is invalid");
      const remaining = money(order.qty - order.filled);
      if (qty > remaining + 1e-9) throw new Error("fill exceeds order");
      if (event.type === "FILL_PARTIAL" && !(qty < remaining)) throw new Error("partial fill must leave a remainder");
      if (event.type === "FILL_COMPLETE" && money(qty - remaining) !== 0) throw new Error("complete fill must finish the order");
      if (order.side === "BUY") {
        const cost = money(qty * price);
        if (cost > state.cash + 1e-9) throw new Error("insufficient balance");
        const lot: Lot = {
          id: `${event.id}:lot`,
          orderId: order.id,
          sleeveId: order.sleeveId,
          acquiredAt: event.time,
          price,
          qty,
          remaining: qty,
          fees: 0,
          costBasis: cost,
          remainingBasis: cost,
          disposals: [],
        };
        next = {
          ...state,
          cash: money(state.cash - cost),
          reservedCash: addReserve(state, order.sleeveId, -cost),
          lots: [...state.lots, lot],
          orders: {
            ...state.orders,
            [order.id]: {
              ...order,
              filled: money(order.filled + qty),
              reservedCash: money(order.reservedCash - cost),
              status: event.type === "FILL_COMPLETE" ? "done" : "open",
            },
          },
        };
      } else {
        const sold = consumeFifo(state.lots, order.sleeveId, qty, price, event.time, event.id);
        next = {
          ...state,
          cash: money(state.cash + sold.proceeds),
          realized: money(state.realized + sold.proceeds - sold.basis),
          lots: sold.lots,
          orders: {
            ...state.orders,
            [order.id]: {
              ...order,
              filled: money(order.filled + qty),
              status: event.type === "FILL_COMPLETE" ? "done" : "open",
            },
          },
        };
      }
      break;
    }
    case "FEE_CHARGED": {
      const order = state.orders[text(payload, "orderId")];
      if (!order) throw new Error("fee order is unknown");
      const amount = num(payload, "amount");
      if (amount < 0) throw new Error("fee is invalid");
      if (amount > state.cash + 1e-9) throw new Error("insufficient balance");
      if (order.side === "BUY") {
        const fresh = state.lots.filter((lot) => lot.orderId === order.id && lot.fees === 0 && lot.remaining === lot.qty);
        const base = fresh.reduce((sum, lot) => sum + lot.qty, 0);
        if (!(base > 0) && amount > 0) throw new Error("fee has no lot");
        const lots = state.lots.map((lot) => {
          if (!fresh.includes(lot) || !(base > 0)) return lot;
          const share = money(amount * (lot.qty / base));
          return {
            ...lot,
            fees: money(lot.fees + share),
            costBasis: money(lot.costBasis + share),
            remainingBasis: money(lot.remainingBasis + share),
          };
        });
        const reservedCut = Math.min(order.reservedCash, amount);
        let reservedCash = addReserve(state, order.sleeveId, -reservedCut);
        let reservedLeft = money(order.reservedCash - reservedCut);
        if (order.status === "done" && reservedLeft > 0) {
          reservedCash = { ...reservedCash, [order.sleeveId]: money((reservedCash[order.sleeveId] ?? 0) - reservedLeft) };
          reservedLeft = 0;
        }
        next = {
          ...state,
          cash: money(state.cash - amount),
          fees: money(state.fees + amount),
          lots,
          reservedCash,
          orders: { ...state.orders, [order.id]: { ...order, feeCharged: money(order.feeCharged + amount), reservedCash: reservedLeft } },
        };
      } else {
        next = {
          ...state,
          cash: money(state.cash - amount),
          fees: money(state.fees + amount),
          realized: money(state.realized - amount),
          lots: attributeSellFee(state.lots, order.id, amount),
          orders: { ...state.orders, [order.id]: { ...order, feeCharged: money(order.feeCharged + amount) } },
        };
      }
      break;
    }
    case "POSITION_OPENED": {
      const sleeveId = event.sleeveId;
      if (!sleeveId) throw new Error("sleeve is unknown");
      const qty = btcQty(state, sleeveId);
      if (money(qty - num(payload, "qty")) !== 0) throw new Error("position open qty mismatch");
      const avg = averageCost(state, sleeveId);
      if (avg == null || money(avg - num(payload, "avgPrice")) !== 0) throw new Error("average cost mismatch");
      next = state;
      break;
    }
    case "POSITION_REDUCED": {
      const sleeveId = event.sleeveId;
      if (!sleeveId) throw new Error("sleeve is unknown");
      if (money(btcQty(state, sleeveId) - num(payload, "remaining")) !== 0) throw new Error("reduced position mismatch");
      next = state;
      break;
    }
    case "POSITION_CLOSED": {
      const sleeveId = event.sleeveId;
      if (!sleeveId) throw new Error("sleeve is unknown");
      if (btcQty(state, sleeveId) !== 0) throw new Error("position is still open");
      next = state;
      break;
    }
    default:
      throw new Error("event type is unknown");
  }
  return markPeak(next, payload);
}

function attributeSellFee(lots: readonly Lot[], orderId: string, amount: number): Lot[] {
  const next = lots.map((lot) => ({ ...lot, disposals: lot.disposals.map((row) => ({ ...row })) }));
  if (!(amount > 0)) return next;
  for (let lotIndex = next.length - 1; lotIndex >= 0; lotIndex--) {
    const lot = next[lotIndex]!;
    for (let i = lot.disposals.length - 1; i >= 0; i--) {
      const row = lot.disposals[i]!;
      if (!row.eventId.startsWith(`${orderId}:`) || row.fee > 0) continue;
      row.fee = money(amount);
      row.realized = money(row.realized - amount);
      return next;
    }
  }
  return next;
}

function commit(state: PortfolioState, drafts: Draft[], status: "accepted" | "rejected" = "accepted"): CommandResult {
  let next = state;
  const appended: PortfolioEvent[] = [];
  try {
    for (const draft of drafts) {
      if (next.ids.includes(draft.id)) return { status: "ignored", error: "duplicate event", state, appended: [] };
      const event = seal(next, draft);
      next = effect(next, event);
      next = { ...next, events: [...next.events, event], ids: [...next.ids, event.id] };
      appended.push(event);
    }
  } catch (error) {
    return { status: "ignored", error: error instanceof Error ? error.message : "rejected", state, appended: [] };
  }
  return { status, error: status === "rejected" ? "rejected" : null, state: next, appended };
}

export function replay(events: readonly PortfolioEvent[]): PortfolioState {
  let state = createPortfolio();
  for (const event of events) {
    if (state.ids.includes(event.id)) throw new Error("duplicate event");
    const expected = seal(
      state,
      { id: event.id, time: event.time, type: event.type, sleeveId: event.sleeveId, payload: event.payload },
    );
    if (event.seq !== expected.seq || event.prevHash !== expected.prevHash || event.hash !== expected.hash) {
      throw new Error("ledger hash mismatch");
    }
    state = effect(state, event);
    state = { ...state, events: [...state.events, event], ids: [...state.ids, event.id] };
  }
  return state;
}

export type Valuation = {
  mark: number | null;
  cash: number;
  available: number;
  reserved: number;
  marketValue: number | null;
  unrealized: number | null;
  equity: number | null;
  residual: number | null;
  status: "balanced" | "discrepancy" | "unknown";
};

export function reconcile(state: PortfolioState, mark: number | null): Valuation {
  const base = {
    cash: state.cash,
    available: availableCash(state),
    reserved: reservedTotal(state),
  };
  if (mark == null || !Number.isFinite(mark) || mark < 0) {
    return { ...base, mark: null, marketValue: null, unrealized: null, equity: null, residual: null, status: "unknown" };
  }
  const marketValue = money(btcQty(state) * mark);
  const unrealized = money(marketValue - openBasis(state));
  const equity = money(state.cash + marketValue);
  const explained = money(state.contributed + state.adjustments + state.realized + unrealized);
  const residual = money(equity - explained);
  return {
    ...base,
    mark,
    marketValue,
    unrealized,
    equity,
    residual,
    status: residual === 0 ? "balanced" : "discrepancy",
  };
}

export function authorizeAllocation(
  state: PortfolioState,
  limits: Limits,
  input: { sleeveId: string; side: Side; qty: number; price: number; fee: number; mark: number | null },
): { allowed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!input.sleeveId) reasons.push("sleeve is unknown");
  if (!(input.qty > 0) || !Number.isFinite(input.qty)) reasons.push("quantity is unknown");
  if (!(input.price > 0) || !Number.isFinite(input.price)) reasons.push("price is unknown");
  if (!(input.fee >= 0) || !Number.isFinite(input.fee)) reasons.push("fee is unknown");
  if (input.side === "SELL") {
    const free = money(btcQty(state, input.sleeveId) - reservedBtc(state, input.sleeveId));
    if (!(input.qty > 0) || input.qty > free + 1e-9) reasons.push("insufficient btc");
    return { allowed: reasons.length === 0, reasons };
  }
  const notional = Number.isFinite(input.qty) && Number.isFinite(input.price) ? money(input.qty * input.price) : Number.NaN;
  const reserve = Number.isFinite(notional) && Number.isFinite(input.fee) ? money(notional + input.fee) : Number.NaN;
  if (!Number.isFinite(reserve) || reserve > availableCash(state) + 1e-9) reasons.push("insufficient balance");
  if (input.mark == null || !Number.isFinite(input.mark) || input.mark <= 0) {
    reasons.push("mark is unknown");
    return { allowed: false, reasons };
  }
  const held = money(btcQty(state) * input.mark);
  const sleeveHeld = money(btcQty(state, input.sleeveId) * input.mark);
  const equity = money(state.cash + held);
  if (!(equity > 0)) reasons.push("equity is unknown");
  if (Number.isFinite(notional) && held + notional > limits.maxPortfolioExposure + 1e-9) reasons.push("portfolio exposure breach");
  if (Number.isFinite(notional) && sleeveHeld + notional > limits.maxSleeveExposure + 1e-9) reasons.push("sleeve exposure breach");
  if (equity > 0 && Number.isFinite(notional) && (sleeveHeld + notional) / equity > limits.maxConcentration + 1e-12) {
    reasons.push("concentration breach");
  }
  const peak = state.peakEquity ?? equity;
  const drawdown = peak > 0 ? (peak - equity) / peak : 0;
  if (drawdown >= limits.maxDrawdown) reasons.push("drawdown breach");
  return { allowed: reasons.length === 0, reasons };
}

export function deposit(state: PortfolioState, cmd: { id: string; time: number; amount: number }): CommandResult {
  return commit(state, [
    { id: `${cmd.id}:deposit`, time: cmd.time, type: "DEPOSIT", sleeveId: null, payload: { amount: cmd.amount } },
  ]);
}

export function withdraw(state: PortfolioState, cmd: { id: string; time: number; amount: number }): CommandResult {
  if (!(cmd.amount > 0) || cmd.amount > availableCash(state) + 1e-9) {
    return { status: "rejected", error: "insufficient balance", state, appended: [] };
  }
  return commit(state, [
    { id: `${cmd.id}:withdraw`, time: cmd.time, type: "WITHDRAWAL", sleeveId: null, payload: { amount: cmd.amount } },
  ]);
}

export function adjust(
  state: PortfolioState,
  cmd: { id: string; time: number; amount: number; reason: string },
): CommandResult {
  return commit(state, [
    {
      id: `${cmd.id}:adjust`,
      time: cmd.time,
      type: "RECONCILIATION_ADJUSTMENT",
      sleeveId: null,
      payload: { amount: cmd.amount, reason: cmd.reason },
    },
  ]);
}

export function stageBuy(
  state: PortfolioState,
  limits: Limits,
  cmd: { id: string; time: number; sleeveId: string; qty: number; price: number; fee: number; mark: number | null },
): CommandResult {
  const decision = authorizeAllocation(state, limits, { ...cmd, side: "BUY" });
  const requested: Draft = {
    id: `${cmd.id}:requested`,
    time: cmd.time,
    type: "ORDER_REQUESTED",
    sleeveId: cmd.sleeveId,
    payload: {
      orderId: cmd.id,
      side: "BUY",
      qty: cmd.qty,
      price: cmd.price,
      fee: cmd.fee,
      mark: cmd.mark,
    },
  };
  if (!decision.allowed) {
    return commit(
      state,
      [
        requested,
        {
          id: `${cmd.id}:rejected`,
          time: cmd.time,
          type: "ORDER_REJECTED",
          sleeveId: cmd.sleeveId,
          payload: { orderId: cmd.id, reason: decision.reasons[0] ?? "rejected", mark: cmd.mark },
        },
      ],
      "rejected",
    );
  }
  return commit(state, [
    requested,
    {
      id: `${cmd.id}:accepted`,
      time: cmd.time,
      type: "ORDER_ACCEPTED",
      sleeveId: cmd.sleeveId,
      payload: { orderId: cmd.id, mark: cmd.mark },
    },
  ]);
}

export function fillBuy(
  state: PortfolioState,
  cmd: { id: string; time: number; orderId: string; qty: number; fee: number; mark: number | null },
): CommandResult {
  const order = state.orders[cmd.orderId];
  if (!order || order.status !== "open" || order.side !== "BUY") {
    return { status: "ignored", error: "order is not open", state, appended: [] };
  }
  const remaining = money(order.qty - order.filled);
  if (!(cmd.qty > 0) || cmd.qty > remaining + 1e-9) {
    return { status: "rejected", error: "fill exceeds order", state, appended: [] };
  }
  const kind: PortfolioEventType = cmd.qty < remaining ? "FILL_PARTIAL" : "FILL_COMPLETE";
  const fill: Draft = {
    id: `${cmd.id}:fill`,
    time: cmd.time,
    type: kind,
    sleeveId: order.sleeveId,
    payload: { orderId: order.id, qty: cmd.qty, price: order.price, mark: cmd.mark },
  };
  const fee: Draft = {
    id: `${cmd.id}:fee`,
    time: cmd.time,
    type: "FEE_CHARGED",
    sleeveId: order.sleeveId,
    payload: { orderId: order.id, amount: cmd.fee, mark: cmd.mark },
  };
  const scratch = commit(state, [fill, fee]);
  if (scratch.status !== "accepted") return scratch;
  const openedFromZero = money(btcQty(state, order.sleeveId)) === 0;
  if (!openedFromZero) return scratch;
  const avg = averageCost(scratch.state, order.sleeveId);
  const qty = btcQty(scratch.state, order.sleeveId);
  if (avg == null) return scratch;
  return commit(state, [
    fill,
    fee,
    {
      id: `${cmd.id}:position`,
      time: cmd.time,
      type: "POSITION_OPENED",
      sleeveId: order.sleeveId,
      payload: { qty, avgPrice: avg, mark: cmd.mark },
    },
  ]);
}

export function sell(
  state: PortfolioState,
  limits: Limits,
  cmd: { id: string; time: number; sleeveId: string; qty: number; price: number; fee: number; mark: number | null },
): CommandResult {
  const decision = authorizeAllocation(state, limits, { ...cmd, side: "SELL" });
  const requested: Draft = {
    id: `${cmd.id}:requested`,
    time: cmd.time,
    type: "ORDER_REQUESTED",
    sleeveId: cmd.sleeveId,
    payload: { orderId: cmd.id, side: "SELL", qty: cmd.qty, price: cmd.price, fee: cmd.fee, mark: cmd.mark },
  };
  if (!decision.allowed) {
    return commit(
      state,
      [
        requested,
        {
          id: `${cmd.id}:rejected`,
          time: cmd.time,
          type: "ORDER_REJECTED",
          sleeveId: cmd.sleeveId,
          payload: { orderId: cmd.id, reason: decision.reasons[0] ?? "rejected", mark: cmd.mark },
        },
      ],
      "rejected",
    );
  }
  const before = btcQty(state, cmd.sleeveId);
  const after = money(before - cmd.qty);
  const positionType: PortfolioEventType = after === 0 ? "POSITION_CLOSED" : "POSITION_REDUCED";
  return commit(state, [
    requested,
    {
      id: `${cmd.id}:accepted`,
      time: cmd.time,
      type: "ORDER_ACCEPTED",
      sleeveId: cmd.sleeveId,
      payload: { orderId: cmd.id, mark: cmd.mark },
    },
    {
      id: `${cmd.id}:fill`,
      time: cmd.time,
      type: "FILL_COMPLETE",
      sleeveId: cmd.sleeveId,
      payload: { orderId: cmd.id, qty: cmd.qty, price: cmd.price, mark: cmd.mark },
    },
    {
      id: `${cmd.id}:fee`,
      time: cmd.time,
      type: "FEE_CHARGED",
      sleeveId: cmd.sleeveId,
      payload: { orderId: cmd.id, amount: cmd.fee, mark: cmd.mark },
    },
    {
      id: `${cmd.id}:position`,
      time: cmd.time,
      type: positionType,
      sleeveId: cmd.sleeveId,
      payload: positionType === "POSITION_CLOSED" ? { qty: cmd.qty, mark: cmd.mark } : { qty: cmd.qty, remaining: after, mark: cmd.mark },
    },
  ]);
}

export type PortfolioCommand =
  | { kind: "deposit"; id: string; time: number; amount: number }
  | { kind: "withdraw"; id: string; time: number; amount: number }
  | { kind: "adjust"; id: string; time: number; amount: number; reason: string }
  | { kind: "stage-buy"; limits: Limits; id: string; time: number; sleeveId: string; qty: number; price: number; fee: number; mark: number | null }
  | { kind: "fill-buy"; id: string; time: number; orderId: string; qty: number; fee: number; mark: number | null }
  | { kind: "sell"; limits: Limits; id: string; time: number; sleeveId: string; qty: number; price: number; fee: number; mark: number | null };

export function applyCommand(state: PortfolioState, command: PortfolioCommand): CommandResult {
  switch (command.kind) {
    case "deposit":
      return deposit(state, command);
    case "withdraw":
      return withdraw(state, command);
    case "adjust":
      return adjust(state, command);
    case "stage-buy":
      return stageBuy(state, command.limits, command);
    case "fill-buy":
      return fillBuy(state, command);
    case "sell":
      return sell(state, command.limits, command);
    default:
      return { status: "ignored", error: "command is unknown", state, appended: [] };
  }
}
