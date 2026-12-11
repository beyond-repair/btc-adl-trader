import type { Sql } from "./db.ts";
import {
  applyCommand,
  replay,
  SERVER_PORTFOLIO_LIMITS,
  type PortfolioCommand,
  type PortfolioEvent,
  type PortfolioState,
} from "./trading/portfolio.ts";

/**
 * Server-owned durable ledger.
 *
 * The browser never sends event history. Every command is applied against the
 * state replayed from the database inside one locked transaction, so two
 * concurrent commands serialize and a crash mid-append leaves nothing behind.
 * replay() re-verifies the hash chain on every load: a tampered row makes the
 * whole ledger refuse to load instead of silently accepting a rewritten
 * history.
 *
 * DEPOSIT / WITHDRAWAL / RECONCILIATION_ADJUSTMENT are explicitly recorded
 * owner actions (single-operator app). Fills only exist for orders the server
 * itself staged, so a client cannot mint balances or fills.
 */

type EventRow = {
  id: string;
  seq: number;
  time: number;
  type: string;
  sleeve_id: string | null;
  payload: PortfolioEvent["payload"];
  prev_hash: string;
  hash: string;
};

function rowToEvent(row: EventRow): PortfolioEvent {
  return {
    id: row.id,
    seq: Number(row.seq),
    time: Number(row.time),
    type: row.type as PortfolioEvent["type"],
    sleeveId: row.sleeve_id,
    payload: row.payload,
    prevHash: row.prev_hash,
    hash: row.hash,
  };
}

const EVENT_COLUMNS =
  "id, seq, time, type, sleeve_id, payload, prev_hash, hash";

function loadRows(tx: Sql): Promise<PortfolioEvent[]> {
  return tx
    .query<EventRow>(
      `select ${EVENT_COLUMNS} from portfolio_events order by seq`,
    )
    .then((rows) => rows.map(rowToEvent));
}

export type LedgerLoad =
  | { ok: true; state: PortfolioState; events: PortfolioEvent[] }
  | { ok: false; error: string };

export async function loadLedger(sql: Sql): Promise<LedgerLoad> {
  try {
    const events = await loadRows(sql);
    return { ok: true, state: replay(events), events };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "ledger rejected" };
  }
}

const TRADING_KINDS: PortfolioCommand["kind"][] = ["stage-buy", "fill-buy", "sell"];

async function haltedInside(tx: Sql): Promise<boolean> {
  const rows = await tx.query<{ value: { halted?: boolean } }>(
    "select value from system_state where key = 'halt'",
  );
  return rows[0]?.value?.halted === true;
}

export async function setHalted(
  sql: Sql,
  halted: boolean,
  reason: string,
): Promise<void> {
  await sql.query(
    `insert into system_state (key, value, changed_at)
     values ('halt', $1, now())
     on conflict (key) do update set value = $1, changed_at = now()`,
    [JSON.stringify({ halted, reason, at: Date.now() })],
  );
}

export async function readHalt(sql: Sql): Promise<{ halted: boolean; reason: string | null }> {
  const rows = await sql.query<{ value: { halted?: boolean; reason?: string } }>(
    "select value from system_state where key = 'halt'",
  );
  const value = rows[0]?.value;
  return { halted: value?.halted === true, reason: value?.reason ?? null };
}

export type AppendResult = {
  status: "accepted" | "rejected" | "ignored";
  error: string | null;
  state: PortfolioState;
  appended: PortfolioEvent[];
};

async function insertEvent(tx: Sql, event: PortfolioEvent): Promise<void> {
  await tx.query(
    `insert into portfolio_events (${EVENT_COLUMNS})
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      event.id,
      event.seq,
      event.time,
      event.type,
      event.sleeveId,
      JSON.stringify(event.payload),
      event.prevHash,
      event.hash,
    ],
  );
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Commands as the ledger accepts them: limits are supplied by the server, never the caller. */
export type LedgerCommand = DistributiveOmit<PortfolioCommand, "limits">;

/**
 * Apply one command against the durable ledger. Returns the pre-call state
 * when ignored/rejected; nothing is written unless every event applies.
 */
export async function appendCommand(sql: Sql, command: LedgerCommand): Promise<AppendResult> {
  return sql.transaction(async (tx) => {
    // Serialize appends across processes; held until the transaction ends.
    await tx.query("select pg_advisory_xact_lock(hashtext('portfolio_ledger'))");
    const events = await loadRows(tx);
    let state: PortfolioState;
    try {
      state = replay(events);
    } catch (error) {
      return {
        status: "ignored" as const,
        error: `ledger integrity failure: ${error instanceof Error ? error.message : "chain mismatch"}`,
        state: replay([]),
        appended: [],
      };
    }
    if (TRADING_KINDS.includes(command.kind) && (await haltedInside(tx))) {
      return { status: "ignored" as const, error: "emergency halt is active", state, appended: [] };
    }
    // Limits are the server's, never the caller's. Deposit/withdraw/adjust
    // carry no limits field, so the pass-through is safe.
    const effective =
      command.kind === "stage-buy" || command.kind === "sell"
        ? ({ ...command, limits: SERVER_PORTFOLIO_LIMITS } as PortfolioCommand)
        : command;
    const result = applyCommand(state, effective);
    for (const event of result.appended) await insertEvent(tx, event);
    return result;
  });
}
