import { t as createServerFn } from "./ssr.mjs";
import { t as createServerRpc } from "./createServerRpc-A6pJPYTF.mjs";
import { f as replay, n as SERVER_PORTFOLIO_LIMITS, r as applyCommand } from "./portfolio-C9l6-xsc.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/portfolio.functions-BqRF6FG2.js
function rowToEvent(row) {
	return {
		id: row.id,
		seq: Number(row.seq),
		time: Number(row.time),
		type: row.type,
		sleeveId: row.sleeve_id,
		payload: row.payload,
		prevHash: row.prev_hash,
		hash: row.hash
	};
}
var EVENT_COLUMNS = "id, seq, time, type, sleeve_id, payload, prev_hash, hash";
function loadRows(tx) {
	return tx.query(`select ${EVENT_COLUMNS} from portfolio_events order by seq`).then((rows) => rows.map(rowToEvent));
}
async function loadLedger(sql) {
	try {
		const events = await loadRows(sql);
		return {
			ok: true,
			state: replay(events),
			events
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "ledger rejected"
		};
	}
}
var TRADING_KINDS = [
	"stage-buy",
	"fill-buy",
	"sell"
];
async function haltedInside(tx) {
	return (await tx.query("select value from system_state where key = 'halt'"))[0]?.value?.halted === true;
}
async function setHalted(sql, halted, reason) {
	await sql.query(`insert into system_state (key, value, changed_at)
     values ('halt', $1, now())
     on conflict (key) do update set value = $1, changed_at = now()`, [JSON.stringify({
		halted,
		reason,
		at: Date.now()
	})]);
}
async function readHalt(sql) {
	const value = (await sql.query("select value from system_state where key = 'halt'"))[0]?.value;
	return {
		halted: value?.halted === true,
		reason: value?.reason ?? null
	};
}
async function insertEvent(tx, event) {
	await tx.query(`insert into portfolio_events (${EVENT_COLUMNS})
     values ($1, $2, $3, $4, $5, $6, $7, $8)`, [
		event.id,
		event.seq,
		event.time,
		event.type,
		event.sleeveId,
		JSON.stringify(event.payload),
		event.prevHash,
		event.hash
	]);
}
/**
* Apply one command against the durable ledger. Returns the pre-call state
* when ignored/rejected; nothing is written unless every event applies.
*/
async function appendCommand(sql, command) {
	return sql.transaction(async (tx) => {
		await tx.query("select pg_advisory_xact_lock(hashtext('portfolio_ledger'))");
		const events = await loadRows(tx);
		let state;
		try {
			state = replay(events);
		} catch (error) {
			return {
				status: "ignored",
				error: `ledger integrity failure: ${error instanceof Error ? error.message : "chain mismatch"}`,
				state: replay([]),
				appended: []
			};
		}
		if (TRADING_KINDS.includes(command.kind) && await haltedInside(tx)) return {
			status: "ignored",
			error: "emergency halt is active",
			state,
			appended: []
		};
		const effective = command.kind === "stage-buy" || command.kind === "sell" ? {
			...command,
			limits: SERVER_PORTFOLIO_LIMITS
		} : command;
		const result = applyCommand(state, effective);
		for (const event of result.appended) await insertEvent(tx, event);
		return result;
	});
}
var _0001_portfolio_ledger_default = "-- Server-owned portfolio ledger.\n--\n-- Rows are financial facts: they are inserted once by the server inside a\n-- locked transaction and can never be updated, deleted, or truncated. The\n-- hash chain over these rows is verified on every load by replay(); any\n-- tampering that somehow reaches the table makes the whole ledger refuse to\n-- load rather than silently accept a rewritten history.\n\nCREATE TABLE portfolio_events (\n  seq SERIAL PRIMARY KEY,\n  id TEXT NOT NULL UNIQUE,\n  time DOUBLE PRECISION NOT NULL,\n  type TEXT NOT NULL,\n  sleeve_id TEXT,\n  payload JSONB NOT NULL,\n  prev_hash TEXT NOT NULL,\n  hash TEXT NOT NULL\n);\n\nCREATE FUNCTION portfolio_events_append_only() RETURNS trigger\nLANGUAGE plpgsql AS $$\nBEGIN\n  RAISE EXCEPTION 'portfolio_events is append-only (attempted %)', TG_OP;\nEND;\n$$;\n\nCREATE TRIGGER portfolio_events_no_update_delete\n  BEFORE UPDATE OR DELETE ON portfolio_events\n  FOR EACH ROW EXECUTE FUNCTION portfolio_events_append_only();\n\nCREATE TRIGGER portfolio_events_no_truncate\n  BEFORE TRUNCATE ON portfolio_events\n  FOR EACH STATEMENT EXECUTE FUNCTION portfolio_events_append_only();\n\n-- Single-row operational state: emergency halt flag. Trading commands are\n-- rejected while halted. The kill switch is a server function, so it works\n-- without the dashboard.\nCREATE TABLE system_state (\n  key TEXT PRIMARY KEY,\n  value JSONB NOT NULL,\n  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()\n);\n";
/**
* Migration bookkeeping shared by the two appliers — `scripts/migrate.mjs`
* (deploy, `readdir`) and `src/lib/db.ts` (PGLite preview, `import.meta.glob`).
*
* Applied files are keyed by BASENAME, so the same file applies once no matter
* which directory it is globbed from. That is what makes the auth schema safe to
* copy from `migrations/auth/` into `migrations/` when an app turns sign-in on:
* a database that already has `0001_auth.sql` will not re-run it.
*
* Neither applier descends into subdirectories, so `migrations/auth/*.sql` is
* out of scope for both until it is copied up.
*/
/**
* The `_migrations` key for a migration path (or bare filename).
* @param {string} path
* @returns {string}
*/
function migrationName(path) {
	return path.split("/").pop() ?? path;
}
/**
* @param {string} path
* @returns {boolean}
*/
function isMigrationFile(path) {
	return path.endsWith(".sql");
}
/**
* Migrations in `paths` that are not yet in `applied`, in apply order.
* Non-`.sql` entries (a `readdir` also yields `migrations/auth/`) are dropped.
* @param {Iterable<string>} paths
* @param {Iterable<string>} applied
* @returns {Array<{ name: string, path: string }>}
*/
function pendingMigrations(paths, applied) {
	const done = new Set(applied);
	return [...paths].filter(isMigrationFile).map((path) => ({
		name: migrationName(path),
		path
	})).sort((a, b) => a.name.localeCompare(b.name)).filter(({ name }) => !done.has(name));
}
var rawDatabaseUrl = typeof process !== "undefined" ? process.env.DATABASE_URL : void 0;
var databaseUrl = rawDatabaseUrl && rawDatabaseUrl.trim() ? rawDatabaseUrl : void 0;
/**
* Active backend: real **Neon** when `DATABASE_URL` is set (deployed / configured
* sandbox), otherwise a local embedded **PGLite** (Postgres compiled to WASM) so
* the app has a working database even with nothing configured — the live preview
* included. Swap in Neon later by just setting `DATABASE_URL`; no code changes.
*/
var dbSource = databaseUrl ? "neon" : "pglite";
/**
* Init state lives on globalThis as promises: dev HMR creates new instances of
* this module, and two instances racing module-level state would open a second
* pool or run two concurrent PGLite migration passes (whose duplicate
* `_migrations` insert rejects — and would get memoized, poisoning every later
* `getSql()`). A failed init clears its slot so the next call retries.
*/
var globalRef = globalThis;
/**
* Result-type parity: Postgres sends every value as text plus a type OID — the
* JS value is the DRIVER's parsing choice, and pg and PGLite disagree (pg:
* int8 -> string, date -> local-midnight Date; PGLite: int8 -> BigInt, which
* JSON.stringify rejects, date -> UTC Date). Normalize both so preview and
* production return identical, JSON-safe shapes:
*   int8/bigint (incl. count(*)) -> number (past 2^53 loses precision — cast
*                                   `::text` if you ever need huge integers)
*   date                         -> 'YYYY-MM-DD' string
*   interval                     -> Postgres interval text
* numeric already comes back as a string on both (arbitrary precision).
*/
var OID_INT8 = 20;
var OID_DATE = 1082;
var OID_INTERVAL = 1186;
var identity = (v) => v;
/** Wrap a query runner in the tagged-template + `.query()` `Sql` surface. */
function toSql(run, transact) {
	const sql = (async (strings, ...values) => {
		let text = strings[0];
		for (let i = 0; i < values.length; i += 1) text += `${i + 1}${strings[i + 1]}`;
		return run(text, values);
	});
	sql.query = (text, params = []) => run(text, params);
	sql.transaction = async (fn) => {
		if (transact) return transact(fn);
		return fn(toSql(run));
	};
	return sql;
}
function createNeonSql() {
	globalRef.__pgSqlPromise__ ??= (async () => {
		const { Pool, types } = await import("../_libs/pg.mjs").then((n) => n.t);
		types.setTypeParser(OID_INT8, Number);
		types.setTypeParser(OID_DATE, identity);
		types.setTypeParser(OID_INTERVAL, identity);
		const pool = new Pool({ connectionString: databaseUrl });
		const run = async (text, params) => {
			return (await pool.query(text, params)).rows;
		};
		const transact = async (fn) => {
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				const out = await fn(toSql(async (text, params) => {
					return (await client.query(text, params)).rows;
				}));
				await client.query("COMMIT");
				return out;
			} catch (err) {
				try {
					await client.query("ROLLBACK");
				} catch {}
				throw err;
			} finally {
				client.release();
			}
		};
		return toSql(run, transact);
	})().catch((err) => {
		globalRef.__pgSqlPromise__ = void 0;
		throw err;
	});
	return globalRef.__pgSqlPromise__;
}
async function createPgliteSql() {
	globalRef.__pgliteInstance__ ??= (async () => {
		const { PGlite } = await import("../_libs/electric-sql__pglite.mjs").then((n) => n.t);
		const pg = new PGlite({ parsers: {
			[OID_INT8]: Number,
			[OID_DATE]: identity,
			[OID_INTERVAL]: identity
		} });
		await pg.waitReady;
		await pg.exec("create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())");
		return pg;
	})().catch((err) => {
		globalRef.__pgliteInstance__ = void 0;
		throw err;
	});
	const pg = await globalRef.__pgliteInstance__;
	const migrate = async () => {
		const migrations = /* #__PURE__ */ Object.assign({ "/migrations/0001_portfolio_ledger.sql": _0001_portfolio_ledger_default });
		const done = (await pg.query("select name from _migrations")).rows.map((r) => r.name);
		for (const { name, path } of pendingMigrations(Object.keys(migrations), done)) await pg.transaction(async (tx) => {
			await tx.exec(migrations[path]);
			await tx.query("insert into _migrations (name) values ($1)", [name]);
		});
	};
	const pass = (globalRef.__pgliteMigrateChain__ ?? Promise.resolve()).catch(() => void 0).then(migrate);
	globalRef.__pgliteMigrateChain__ = pass;
	await pass;
	const run = async (text, params) => {
		return (await pg.query(text, params)).rows;
	};
	const transact = async (fn) => pg.transaction(async (tx) => fn(toSql(async (text, params) => {
		return (await tx.query(text, params)).rows;
	})));
	return toSql(run, transact);
}
var sqlPromise = null;
async function createSql() {
	if (typeof window !== "undefined") throw new Error("@/lib/db is server-only — call getSql() from a createServerFn handler or a server route loader, never from client code.");
	return dbSource === "neon" ? createNeonSql() : createPgliteSql();
}
/**
* Get the shared, **server-only** SQL client. Neon when `DATABASE_URL` is set,
* otherwise the local PGLite fallback. Memoized — safe to call per request.
*
* Schema comes from `migrations/*.sql`, auto-applied before the first query on
* both backends — define tables there, never inline in server functions.
*/
function getSql() {
	sqlPromise ??= createSql().catch((err) => {
		sqlPromise = null;
		throw err;
	});
	return sqlPromise;
}
/**
* Finish DB bootstrap before the server handles traffic.
*
* - **PGLite** (preview / no `DATABASE_URL`): open the in-memory DB and apply
*   `migrations/*.sql`. Idempotent — concurrent callers share one promise.
* - **Neon**: no-op (pool is created lazily on first query).
*
* Vite `configureServer` awaits this at dev startup; production imports of this
* module kick it off immediately (see bottom of file).
*/
function ensureDbReady() {
	if (dbSource !== "pglite") return Promise.resolve();
	return getSql().then(() => void 0);
}
var globalBoot = globalThis;
if (typeof window === "undefined" && dbSource === "pglite") globalBoot.__pgBootstrapPromise__ ??= ensureDbReady().catch((err) => {
	globalBoot.__pgBootstrapPromise__ = void 0;
	console.error("[db] PGLite bootstrap failed:", err);
	throw err;
});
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
function asFinite(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function asText(value) {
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
function validateCommand(input) {
	const fail = (error) => {
		throw new Error(error);
	};
	if (typeof input !== "object" || input == null) fail("command is unknown");
	const raw = input;
	const kind = asText(raw.kind) ?? fail("command kind is unknown");
	const id = asText(raw.id) ?? fail("command id is unknown");
	const time = asFinite(raw.time) ?? fail("command time is unknown");
	switch (kind) {
		case "deposit":
		case "withdraw": {
			const amount = asFinite(raw.amount) ?? fail("amount is unknown");
			if (amount <= 0) fail("amount is unknown");
			return {
				kind,
				id,
				time,
				amount
			};
		}
		case "adjust": {
			const amount = asFinite(raw.amount) ?? fail("adjustment is unknown");
			if (amount === 0) fail("adjustment is unknown");
			return {
				kind,
				id,
				time,
				amount,
				reason: asText(raw.reason) ?? fail("adjustment reason is unknown")
			};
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
			return {
				kind,
				id,
				time,
				sleeveId,
				qty,
				price,
				fee,
				mark
			};
		}
		default: return fail("command kind is unknown");
	}
}
var submitPortfolioCommand_createServerFn_handler = createServerRpc({
	id: "5e92d3c6ce342a66bdb5b5b4bb5e333a6b8c88d94ca02308317b2ae2d5ee7164",
	name: "submitPortfolioCommand",
	filename: "src/lib/portfolio.functions.ts"
}, (opts) => submitPortfolioCommand.__executeServer(opts));
var submitPortfolioCommand = createServerFn({ method: "POST" }).inputValidator(validateCommand).handler(submitPortfolioCommand_createServerFn_handler, async ({ data }) => {
	const result = await appendCommand(await getSql(), data);
	return {
		ok: result.status === "accepted",
		status: result.status,
		error: result.error,
		seq: result.state.events.length
	};
});
var fetchPortfolio_createServerFn_handler = createServerRpc({
	id: "3a36df56e0070ae1ca2044384fd1f2e970a140f9abfe92b570352f6ff22ce9f8",
	name: "fetchPortfolio",
	filename: "src/lib/portfolio.functions.ts"
}, (opts) => fetchPortfolio.__executeServer(opts));
var fetchPortfolio = createServerFn({ method: "GET" }).handler(fetchPortfolio_createServerFn_handler, async () => {
	const sql = await getSql();
	const load = await loadLedger(sql);
	if (!load.ok) return {
		ok: false,
		error: load.error,
		halt: null,
		eventsCount: 0,
		state: null
	};
	return {
		ok: true,
		error: null,
		halt: await readHalt(sql),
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
			lastMark: load.state.lastMark
		}
	};
});
var setEmergencyHalt_createServerFn_handler = createServerRpc({
	id: "0d973b9e006053ed3b0568f910fb373af8ed00ae3adb6f78dd7995767185e098",
	name: "setEmergencyHalt",
	filename: "src/lib/portfolio.functions.ts"
}, (opts) => setEmergencyHalt.__executeServer(opts));
var setEmergencyHalt = createServerFn({ method: "POST" }).inputValidator((input) => {
	const raw = typeof input === "object" && input != null ? input : {};
	const halted = raw.halted === true;
	return {
		halted,
		reason: asText(raw.reason) ?? (halted ? "owner emergency halt" : "halt cleared by owner")
	};
}).handler(setEmergencyHalt_createServerFn_handler, async ({ data }) => {
	await setHalted(await getSql(), data.halted, data.reason);
	return {
		ok: true,
		halt: {
			halted: data.halted,
			reason: data.reason
		}
	};
});
//#endregion
export { fetchPortfolio_createServerFn_handler, setEmergencyHalt_createServerFn_handler, submitPortfolioCommand_createServerFn_handler };
