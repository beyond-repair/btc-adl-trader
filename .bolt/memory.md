# Project memory

## Product intent & audience

- ADL BTC Trader: a Bitcoin trading dashboard with a server-authoritative portfolio ledger, Treasury dashboard, paper (RSI) trading engine, and a risk governor (emergency halt).
- Single-owner operator audience; the browser is untrusted — only the server may move money or alter state.
- Milestone progression is checkpoint-driven: M7 (ledger security) complete; M8 planned (wire RSI paper engine signals through the durable server ledger).

## Brand personality & voice

- Security-first, verification-driven culture: "passing tests are not proof"; every milestone ends with a verified commit (SHA, test results, migration status, outstanding risks).
- Honest limitation reporting is expected (e.g., browser smoke test couldn't run — say so plainly).

## Visual design & UX direction

- Dashboard layout includes a Treasury panel showing authoritative server state: cash, reserved vs. available capital, BTC held, realized/unrealized P&L, fees, FIFO tax lots, reconciliation status, owner deposit/withdrawal controls, and the halt switch.
- A `fmtUsd` formatter must be null-tolerant (do not narrow its parameter type).
- `eventsCount` is exposed from `fetchPortfolio` instead of shipping full event rows to the browser — minimal payload pattern preferred.
- Rendering verified via HTTP/SSR only (sandbox lacks Chromium graphics deps); live browser visual confirmation remains outstanding.

## Decisions, constraints & rationale

- **Server-authoritative ledger**: browser sends only limited command types ("record a deposit", "stage a buy", etc.); it can never invent balances, fills, or history.
- **Append-only ledger at the DB level**: triggers reject UPDATE/DELETE/TRUNCATE on the event table; events are hash-chained and the full chain is re-verified on load — tampering makes the ledger refuse to load.
- **Concurrency**: commands run inside a locked DB transaction; duplicate commands are ignored; crash mid-write leaves zero partial events; restart rebuilds balances from stored events.
- **Emergency halt fails closed**: kill switch lives in the database, not the dashboard; active halt refuses all trading commands (owner cash movements still record); clearing requires explicit owner action. A browser must never disable the risk governor or re-enable live trading.
- **Live execution hard-disabled**: `LIVE_ORDER_ALLOWED = false`, enforced by tests.
- **Stage vs. fill semantics**: `stage-buy` only reserves cash; the deduction happens at fill — assertions/UX must reflect that cash is unchanged after staging.
- **PGlite quirks**: use `.query()` with `$n` params (tagged-template wrapper hung); inside a transaction, queries must run on the transaction handle, not the base `pg` instance (routing to base deadlocks).
- **Embedded Postgres (PGlite)** is the real runtime DB; migrations must be verified against it, not just test doubles.
- Verification gate per milestone: full test suite, typecheck, production build, migration verification, DB restart/recovery test, emergency-halt authorization test, browser-to-server command boundary test.

## Open questions & assumptions

- Visual confirmation of the Treasury tab in a live browser is still pending (sandbox limitation).
- Paper desk and durable ledger are currently two separate books; M8 is to route RSI paper-engine trades through the server ledger.
- Clearing the emergency halt requires "an explicit owner action" — the exact owner-auth mechanism (beyond a server command) is not yet specified.