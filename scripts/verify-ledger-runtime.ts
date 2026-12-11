// Runtime verification against the real embedded Postgres (not the test double).
// Run: node --experimental-strip-types scripts/verify-ledger-runtime.ts
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { appendCommand, loadLedger, setHalted, readHalt } from "../src/lib/ledger.server.ts";
import type { Sql } from "../src/lib/db.ts";

const pg = new PGlite();
await pg.waitReady;
const migration = await readFile("migrations/0001_portfolio_ledger.sql", "utf8");
await pg.exec(migration);

const makeSql = (exec: (text: string, params: unknown[]) => Promise<{ rows: unknown[] }>): Sql => {
  const s = (async <T>(text: string, ...values: unknown[]) => {
    const res = await exec(text, values);
    return res.rows as T[];
  }) as unknown as Sql;
  s.query = <T>(text: string, params: unknown[] = []) =>
    exec(text, params).then((r) => r.rows as T[]);
  return s;
};

const sql = makeSql((text, params) => pg.query(text, params));
sql.transaction = (fn) =>
  pg.transaction(async (tx) => {
    const txSql = makeSql((text, params) => tx.query(text, params));
    txSql.transaction = async () => {
      throw new Error("nested transaction");
    };
    return fn(txSql);
  });

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const T0 = 1_700_000_000_000;
const deposit = (id: string, amount: number) => ({ kind: "deposit" as const, id, time: T0, amount });
const buy = (id: string, qty: number, price: number) => ({
  kind: "stage-buy" as const, id, time: T0, sleeveId: "rsi-m5", qty, price, fee: 0, mark: price,
});

// 1. Commands persist and load back.
const r1 = await appendCommand(sql, deposit("d1", 1000));
check("deposit accepted", r1.status === "accepted");
const r2 = await appendCommand(sql, buy("o1", 0.01, 50_000));
check("buy accepted", r2.status === "accepted");
const loaded = await loadLedger(sql);
check("ledger loads with hash chain intact", loaded.ok && loaded.state.cash === 1000);

// 2. Append-only trigger: UPDATE, DELETE, and TRUNCATE are database-enforced.
let updateBlocked = false;
try {
  await pg.query("update portfolio_events set amount = 1 where id like '%deposit%'");
} catch {
  updateBlocked = true;
}
check("database rejects UPDATE on ledger", updateBlocked);
let deleteBlocked = false;
try {
  await pg.query("delete from portfolio_events");
} catch {
  deleteBlocked = true;
}
check("database rejects DELETE on ledger", deleteBlocked);
let truncateBlocked = false;
try {
  await pg.query("truncate portfolio_events");
} catch {
  truncateBlocked = true;
}
check("database rejects TRUNCATE on ledger", truncateBlocked);

// 3. Replay over the persisted rows is deterministic.
const cashBefore = loaded.ok ? loaded.state.cash : -1;
const reloaded = await loadLedger(sql);
check("restart replay is identical", reloaded.ok && reloaded.state.cash === cashBefore);

// 4. Emergency halt blocks trading; owner deposits still allowed.
await setHalted(sql, true, "runtime verification");
const haltedState = await readHalt(sql);
check("halt persisted", haltedState.halted === true);
const blocked = await appendCommand(sql, buy("o2", 0.01, 50_000));
check("halted trade refused", blocked.status === "ignored" && blocked.error === "emergency halt is active");
const ownerCash = await appendCommand(sql, deposit("d2", 100));
check("halted deposit still allowed", ownerCash.status === "accepted");
await setHalted(sql, false, "cleared");
const resumed = await appendCommand(sql, buy("o3", 0.01, 50_000));
check("clearing halt resumes trading", resumed.status === "accepted");

// 5. Duplicate command id is ignored against the real database.
const dup = await appendCommand(sql, deposit("d1", 1000));
check("duplicate id ignored", dup.status === "ignored");

console.log(failures === 0 ? "ALL RUNTIME CHECKS PASSED" : `${failures} RUNTIME CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
