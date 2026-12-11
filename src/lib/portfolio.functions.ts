import { createServerFn } from "@tanstack/react-start";
import type { PortfolioCommand } from "./trading/portfolio.ts";
import { appendCommand, loadLedger, readHalt, setHalted } from "./ledger.server.ts";
import { getSql } from "./db.ts";

/**
 * Server-authoritative portfolio API.
 *
 * The browser sends only a command. The server replays the durable ledger,
 * applies the command, and persists the resulting events itself. Event
 * histories from the client are never accepted, so deposits, fills, and
 * balances cannot be fabricated from the browser.
 *
 * DEPOSIT / WITHDRAWAL / RECONCILIATION_ADJUSTMENT are owner actions on this
 * single-operator app: the dashboard is the owner's console. They remain
 * server-validated (positive amounts, available cash checks) and permanently
 * visible in the hash-chained ledger.
 */

export type PortfolioCommandResult = {
  ok: boolean;
  status: "accepted" | "rejected" | "ignored";
  error: string | null;
  seq: number;
};

function asFinite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Shape and validate a client command. Unknown fields reject. Trading limits
 * are replaced server-side; the client's `limits` value is never used.
 */
/**
 * Shape and validate a client command; throws on anything unknown or
 * malformed. Trading limits are replaced server-side; the client's `limits`
 * value is never used.
 */
export function validateCommand(input: unknown): PortfolioCommand {
  const fail = (error: string): never => {
    throw new Error(error);
  };
  if (typeof input !== "object" || input == null) fail("command is unknown");
  const raw = input as Record<string, unknown>;
  const kind = asText(raw.kind) ?? fail("command kind is unknown");
  const id = asText(raw.id) ?? fail("command id is unknown");
  const time = asFinite(raw.time) ?? fail("command time is unknown");
  switch (kind) {
    case "deposit":
    case "withdraw": {
      const amount = asFinite(raw.amount) ?? fail("amount is unknown");
      if (amount <= 0) fail("amount is unknown");
      return { kind, id, time, amount } as PortfolioCommand;
    }
    case "adjust": {
      const amount = asFinite(raw.amount) ?? fail("adjustment is unknown");
      if (amount === 0) fail("adjustment is unknown");
      const reason = asText(raw.reason) ?? fail("adjustment reason is unknown");
      return { kind, id, time, amount, reason } as PortfolioCommand;
    }
    case "stage-buy":
    case "sell": {
      const sleeveId = asText(raw.sleeveId) ?? fail("sleeve is unknown");
      const qty = asFinite(raw.qty) ?? fail("quantity is unknown");
      if (qty <= 0) fail("quantity is unknown");
      const price = asFinite(raw.price) ?? fail("price is unknown");
      if (price <= 0) fail("price is unknown");
      const fee = asFinite(raw.fee) ?? fail("fee is unknown");
      if (fee < 0) fail("fee is unknown");
      const mark = asFinite(raw.mark) ?? fail("mark is unknown");
      if (mark <= 0) fail("mark is unknown");
      return { kind, id, time, sleeveId, qty, price, fee, mark } as PortfolioCommand;
    }
    default:
      return fail("command kind is unknown");
  }
}

export const submitPortfolioCommand = createServerFn({ method: "POST" })
  .inputValidator(validateCommand)
  .handler(async ({ data }): Promise<PortfolioCommandResult> => {
    const sql = await getSql();
    const result = await appendCommand(sql, data);
    return {
      ok: result.status === "accepted",
      status: result.status,
      error: result.error,
      seq: result.state.events.length,
    };
  });

export const fetchPortfolio = createServerFn({ method: "GET" }).handler(async () => {
  const sql = await getSql();
  const load = await loadLedger(sql);
  if (!load.ok) return { ok: false as const, error: load.error, halt: null, eventsCount: 0, state: null };
  const halt = await readHalt(sql);
  return {
    ok: true as const,
    error: null,
    halt,
    eventsCount: load.events.length,
    state: {
      cash: load.state.cash,
      reservedCash: load.state.reservedCash,
      contributed: load.state.contributed,
      adjustments: load.state.adjustments,
      realized: load.state.realized,
      fees: load.state.fees,
      sleeves: load.state.sleeves,
      lots: load.state.lots,
      orders: load.state.orders,
      peakEquity: load.state.peakEquity,
      lastMark: load.state.lastMark,
    },
  };
});

export const setEmergencyHalt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const raw = (typeof input === "object" && input != null ? input : {}) as Record<string, unknown>;
    const halted = raw.halted === true;
    const reason = asText(raw.reason) ?? (halted ? "owner emergency halt" : "halt cleared by owner");
    return { halted, reason };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; halt: { halted: boolean; reason: string } }> => {
    const sql = await getSql();
    await setHalted(sql, data.halted, data.reason);
    return { ok: true, halt: { halted: data.halted, reason: data.reason } };
  });
