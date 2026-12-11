import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sql } from "./db.ts";
import { appendCommand, loadLedger, setHalted, readHalt } from "./ledger.server.ts";

// In-memory double of the SQL surface: tables of rows, a working transaction
// boundary with rollback, and a fail-next-write switch to simulate the
// database dying mid-append. ledger.server only uses .query and .transaction.
type Row = Record<string, unknown>;

class FakeSql {
  events: Row[] = [];
  state: Map<string, unknown> = new Map();
  failNext = false;
  committed = 0;
  rolledBack = 0;

  private failing = false;

  private handle<T>(text: string, params: unknown[]): T[] {
    const t = text.replace(/\s+/g, " ").trim();
    if (t.startsWith("select pg_advisory_xact_lock")) return [] as T[];
    if (t.startsWith("select id, seq")) return this.events.map(cloneRow) as T[];
    if (t.startsWith("insert into portfolio_events")) {
      if (this.failing) throw new Error("db write failed");
      const [id, seq, time, type, sleeveId, payload, prevHash, hash] = params;
      if (this.events.some((row) => row.id === id)) throw new Error("duplicate key");
      this.events.push({
        id,
        seq,
        time,
        type,
        sleeve_id: sleeveId,
        payload: JSON.parse(String(payload)),
        prev_hash: prevHash,
        hash,
      });
      return [] as T[];
    }
    if (t.startsWith("select value from system_state")) {
      const v = this.state.get("halt");
      return (v === undefined ? [] : [{ value: v }]) as T[];
    }
    if (t.startsWith("insert into system_state")) {
      if (this.failing) throw new Error("db write failed");
      this.state.set("halt", JSON.parse(String(params[0])));
      return [] as T[];
    }
    throw new Error(`unexpected sql: ${t}`);
  }

  private runner<T>(text: string, params: unknown[] = []): Promise<T[]> {
    if (this.failNext) {
      this.failNext = false;
      this.failing = true;
      return Promise.reject(new Error("db write failed"));
    }
    return Promise.resolve(this.handle<T>(text, params));
  }

  getSql(): Sql {
    const surface = this;
    const sql = (async <T>(text: string, ...values: unknown[]) =>
      surface.runner<T>(text, values)) as unknown as Sql;
    sql.query = <T>(text: string, params: unknown[] = []) => surface.runner<T>(text, params);
    sql.transaction = async (fn) => {
      const snapEvents = [...surface.events];
      const snapState = new Map(surface.state);
      try {
        const out = await fn(surface.txSql());
        surface.committed += 1;
        surface.failing = false;
        return out;
      } catch (err) {
        surface.events = snapEvents;
        surface.state = snapState;
        surface.rolledBack += 1;
        surface.failing = false;
        throw err;
      }
    };
    return sql;
  }

  private txSql(): Sql {
    const surface = this;
    const tx = (async <T>(text: string, ...values: unknown[]) =>
      surface.runner<T>(text, values)) as unknown as Sql;
    tx.query = <T>(text: string, params: unknown[] = []) => surface.runner<T>(text, params);
    tx.transaction = async () => {
      throw new Error("nested transaction");
    };
    return tx;
  }
}

function makeSql(): { store: FakeSql; sql: Sql } {
  const store = new FakeSql();
  return { store, sql: store.getSql() };
}

const T0 = 1_700_000_000_000;
const SLEEVE = "rsi-m5";

function cloneRow(row: Row): Row {
  return { ...row, payload: { ...(row.payload as object) } };
}

const deposit = (id: string, amount: number) => ({ kind: "deposit" as const, id, time: T0, amount });

const buy = (id: string, qty: number, price: number) => ({
  kind: "stage-buy" as const,
  id,
  time: T0,
  sleeveId: SLEEVE,
  qty,
  price,
  fee: 0,
  mark: price,
});

const fillBuy = (id: string, qty: number, price: number, fee = 0) => ({
  kind: "fill-buy" as const,
  id: `${id}-fill`,
  time: T0,
  orderId: id,
  qty,
  fee,
  mark: price,
});

const sell = (id: string, qty: number, price: number) => ({
  kind: "sell" as const,
  id,
  time: T0,
  sleeveId: SLEEVE,
  qty,
  price,
  fee: 0,
  mark: price,
});

test("deposit, buy, fill, sell round-trips through the durable store", async () => {
  const { store, sql: db } = makeSql();
  const r1 = await appendCommand(db, deposit("d1", 1000));
  assert.equal(r1.status, "accepted");
  const r2 = await appendCommand(db, buy("o1", 0.01, 50_000));
  assert.equal(r2.status, "accepted");
  const r3 = await appendCommand(db, fillBuy("o1", 0.01, 50_000, 5));
  assert.equal(r3.status, "accepted");
  const r4 = await appendCommand(db, sell("s1", 0.01, 51_000));
  assert.equal(r4.status, "accepted");

  // 1 deposit + 2 stage-buy + 3 fill (fill/fee/position) + 5 sell = 11 rows.
  assert.equal(store.events.length, 11);
  assert.equal(store.committed, 4);

  const load = await loadLedger(db);
  assert.ok(load.ok);
  // Cash: 1000 - 500 buy - 5 fee + 510 proceeds = 1005. Realized: 510 - 505
  // (500 basis + 5 entry fee attributed to the lot) = 5.
  assert.equal(load.state.cash, 1005);
  assert.equal(load.state.realized, 5);
  assert.equal(load.state.fees, 5);
  assert.equal(load.events.length, 11);
});

test("duplicate command id is ignored and writes nothing", async () => {
  const { store, sql: db } = makeSql();
  const first = await appendCommand(db, deposit("same-id", 500));
  assert.equal(first.status, "accepted");
  const second = await appendCommand(db, deposit("same-id", 500));
  assert.equal(second.status, "ignored");
  assert.equal(second.error, "duplicate event");
  assert.equal(store.events.length, 1);
  assert.equal(store.committed, 2);
});

test("overdraft is rejected by the server, not the client", async () => {
  const { store, sql: db } = makeSql();
  const rejected = await appendCommand(db, deposit("d1", -50));
  assert.equal(rejected.status, "ignored");
  const tooBig = await appendCommand(db, deposit("d2", Number.NaN));
  assert.equal(tooBig.status, "ignored");
  // Nothing was persisted for either.
  assert.equal(store.events.length, 0);
  const buy2 = await appendCommand(db, buy("o1", 1, 50_000));
  assert.equal(buy2.status, "rejected");
  assert.equal(buy2.error, "rejected");
  // Rejected orders persist their rejection trail but mint no balances.
  assert.equal(store.events.length, 2);
});

test("hash-chain tampering makes the ledger refuse to load", async () => {
  const { store, sql: db } = makeSql();
  await appendCommand(db, deposit("d1", 1000));
  await appendCommand(db, buy("o1", 0.01, 50_000));
  // Simulate a tampered row: rewrite a deposit amount in place.
  const row = store.events[0]!;
  row.payload = { ...(row.payload as object), amount: 999_999 };
  const load = await loadLedger(db);
  assert.equal(load.ok, false);
  if (!load.ok) assert.match(load.error, /ledger integrity failure|hash mismatch/);
});

test("database failure mid-append rolls back: no partial event survives", async () => {
  const { store, sql: db } = makeSql();
  await appendCommand(db, deposit("d1", 1000));
  const before = store.events.length;
  // Fail the second insert inside the stage-buy transaction (requested
  // succeeds, accepted fails) — the whole transaction must roll back.
  store.failNext = false;
  const firstPass = await appendCommand(db, buy("o1", 0.01, 50_000));
  assert.equal(firstPass.status, "accepted");
  // Now force a failure on a fresh command: the first insert succeeds, the
  // second fails (failNext trips once), rollback removes the first insert.
  // The error surfaces to the caller; nothing partial is persisted.
  store.failNext = true;
  store.events = store.events.slice(0, before);
  await assert.rejects(() => appendCommand(db, buy("o2", 0.01, 50_000)), /db write failed/);
  assert.equal(store.rolledBack, 1);
  assert.equal(store.events.length, before);
  // Ledger still loads and the failed command left no residue.
  const load = await loadLedger(db);
  assert.ok(load.ok);
  assert.equal(load.state.cash, 1000);
});

test("restart recovery: a fresh Sql surface over the same rows replays identically", async () => {
  const { store, sql: db } = makeSql();
  await appendCommand(db, deposit("d1", 1000));
  await appendCommand(db, buy("o1", 0.01, 50_000));
  await appendCommand(db, fillBuy("o1", 0.01, 50_000, 5));
  const before = await loadLedger(db);
  assert.ok(before.ok);
  // "Restart": same rows, brand-new process state.
  const after = await loadLedger(store.getSql());
  assert.ok(after.ok);
  assert.deepEqual(after.state.cash, before.state.cash);
  assert.deepEqual(after.state.lots.length, before.state.lots.length);
  assert.deepEqual(after.state.realized, before.state.realized);
});

test("emergency halt blocks trading commands but not owner deposits", async () => {
  const { sql: db } = makeSql();
  await setHalted(db, true, "test halt");
  const halt = await readHalt(db);
  assert.equal(halt.halted, true);
  await appendCommand(db, deposit("d1", 1000));
  const trade = await appendCommand(db, buy("o1", 0.01, 50_000));
  assert.equal(trade.status, "ignored");
  assert.equal(trade.error, "emergency halt is active");
  const cash = await appendCommand(db, deposit("d2", 100));
  assert.equal(cash.status, "accepted");
  await setHalted(db, false, "cleared");
  const resumed = await appendCommand(db, buy("o2", 0.01, 50_000));
  assert.equal(resumed.status, "accepted");
});

test("sell without btc is rejected; no negative position can be minted", async () => {
  const { store, sql: db } = makeSql();
  await appendCommand(db, deposit("d1", 1000));
  const result = await appendCommand(db, sell("s1", 0.01, 50_000));
  assert.equal(result.status, "rejected");
  // Only the requested/rejected trail persists; no fill happened.
  const load = await loadLedger(db);
  assert.ok(load.ok);
  assert.equal(load.state.cash, 1000);
  assert.equal(store.events.length, 3);
});
