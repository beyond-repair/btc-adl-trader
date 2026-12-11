-- Server-owned portfolio ledger.
--
-- Rows are financial facts: they are inserted once by the server inside a
-- locked transaction and can never be updated, deleted, or truncated. The
-- hash chain over these rows is verified on every load by replay(); any
-- tampering that somehow reaches the table makes the whole ledger refuse to
-- load rather than silently accept a rewritten history.

CREATE TABLE portfolio_events (
  seq SERIAL PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  time DOUBLE PRECISION NOT NULL,
  type TEXT NOT NULL,
  sleeve_id TEXT,
  payload JSONB NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);

CREATE FUNCTION portfolio_events_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'portfolio_events is append-only (attempted %)', TG_OP;
END;
$$;

CREATE TRIGGER portfolio_events_no_update_delete
  BEFORE UPDATE OR DELETE ON portfolio_events
  FOR EACH ROW EXECUTE FUNCTION portfolio_events_append_only();

CREATE TRIGGER portfolio_events_no_truncate
  BEFORE TRUNCATE ON portfolio_events
  FOR EACH STATEMENT EXECUTE FUNCTION portfolio_events_append_only();

-- Single-row operational state: emergency halt flag. Trading commands are
-- rejected while halted. The kill switch is a server function, so it works
-- without the dashboard.
CREATE TABLE system_state (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
