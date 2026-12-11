import { useCallback, useEffect, useState } from "react";
import { fetchPortfolio, setEmergencyHalt, submitPortfolioCommand } from "@/lib/portfolio.functions";
import { reconcile, availableCash, reservedTotal, btcQty, openBasis } from "@/lib/trading/portfolio.ts";
import type { Lot } from "@/lib/trading/portfolio.ts";
import { usd } from "./shared";

function fmtUsd(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return usd(n);
}

type Snapshot = {
  ok: boolean;
  error: string | null;
  halt: { halted: boolean; reason: string | null } | null;
  eventsCount: number;
  state:
    | {
        cash: number;
        reservedCash: Record<string, number>;
        contributed: number;
        adjustments: number;
        realized: number;
        fees: number;
        sleeves: string[];
        lots: Lot[];
        orders: Record<string, unknown>;
        peakEquity: number | null;
        lastMark: number | null;
      }
    | null;
};

export function TreasuryTab() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [amount, setAmount] = useState("1000");

  const refresh = useCallback(async () => {
    try {
      setSnap(await fetchPortfolio());
      setError(null);
    } catch {
      setError("The server ledger could not be read.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(command: Record<string, unknown>, label: string) {
    setBusy(true);
    setNote(null);
    try {
      const result = await submitPortfolioCommand({ data: command });
      setNote(
        result.ok
          ? `${label} recorded on the server ledger.`
          : `${label} refused: ${result.error ?? "rejected"}`,
      );
      await refresh();
    } catch {
      setNote(`${label} refused: invalid command.`);
    }
    setBusy(false);
  }

  async function toggleHalt(halted: boolean) {
    setBusy(true);
    setNote(null);
    try {
      await setEmergencyHalt({ data: { halted, reason: halted ? "owner emergency halt" : "halt cleared by owner" } });
      setNote(halted ? "Emergency halt active. Trading commands are refused." : "Halt cleared. Trading may resume.");
      await refresh();
    } catch {
      setNote("The halt switch could not be reached.");
    }
    setBusy(false);
  }

  const st = snap?.state ?? null;
  const mark = st?.lastMark ?? null;
  const valuation = st ? reconcile(st as never, mark) : null;
  const reserved = st ? reservedTotal(st as never) : 0;
  const available = st ? availableCash(st as never) : 0;
  const held = st ? btcQty(st as never) : 0;
  const halted = snap?.halt?.halted === true;
  const eventsCount = snap?.eventsCount ?? 0;

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-medium">Treasury — server ledger</h2>
          <p className="mt-1 text-muted">
            One authoritative ledger, stored on the server. Every dollar movement is a hashed, chained event the browser cannot rewrite. The dashboard reads it; it does not own it.
          </p>
        </div>
        <button type="button" className="h-11 rounded-md border border-border px-3" onClick={() => void refresh()} disabled={busy}>
          Refresh
        </button>
      </div>

      {snap && !snap.ok ? <p className="text-down">Ledger integrity failure: {snap.error}. Trading is refused until this is resolved.</p> : null}
      {error ? <p className="text-down">{error}</p> : null}
      {snap?.halt?.halted ? (
        <p className="rounded-md border border-down p-3 text-down">
          Emergency halt is active: {snap.halt.reason}. All trading commands are refused by the server, independent of this page.
        </p>
      ) : null}
      {note ? <p>{note}</p> : null}

      {st && valuation ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Cash" value={fmtUsd(st.cash)} />
            <Stat label="Reserved" value={fmtUsd(reserved)} />
            <Stat label="Available" value={fmtUsd(available)} />
            <Stat label="BTC held" value={held.toFixed(8)} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Equity (mark)" value={fmtUsd(valuation.equity)} />
            <Stat label="Unrealized P&L" value={fmtUsd(valuation.unrealized)} />
            <Stat label="Realized P&L" value={fmtUsd(st.realized)} />
            <Stat label="Fees paid" value={fmtUsd(st.fees)} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Deposits" value={fmtUsd(st.contributed)} />
            <Stat label="Adjustments" value={fmtUsd(st.adjustments)} />
            <Stat
              label="Reconciliation"
              value={valuation.status === "balanced" ? "Balanced" : valuation.status === "unknown" ? "Unknown mark" : `Off by ${fmtUsd(valuation.residual)}`}
            />
            <Stat label="Ledger events" value={String(eventsCount)} />
          </div>

          <div className="rounded-md border border-border p-3">
            <h3 className="font-medium">Tax lots (FIFO)</h3>
            {st.lots.length === 0 ? (
              <p className="mt-1 text-muted">No open lots.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-muted">
                {st.lots
                  .filter((lot) => lot.remaining > 0)
                  .map((lot) => (
                    <li key={lot.id} className="num text-xs">
                      {lot.sleeveId} · {lot.remaining} BTC @ {usd(lot.price)} · basis {usd(lot.remainingBasis)}
                    </li>
                  ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">FIFO lots are an audit trail, not a tax filing.</p>
          </div>

          <div className="rounded-md border border-border p-3">
            <h3 className="font-medium">Owner actions</h3>
            <p className="mt-1 text-muted">Deposits and withdrawals are owner actions, recorded on the server ledger with a hash chain entry. Nothing is sent to or from any exchange by this page.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-11 w-36 rounded-md border border-border bg-bg px-3 num text-fg"
                aria-label="USD amount"
              />
              <button
                type="button"
                className="h-11 rounded-md bg-accent px-3 text-accent-fg disabled:opacity-40"
                disabled={busy}
                onClick={() => void run({ kind: "deposit", id: `dep-${Date.now().toString(36)}`, time: Date.now(), amount: Number(amount) }, "Deposit")}
              >
                Record deposit
              </button>
              <button
                type="button"
                className="h-11 rounded-md border border-border px-3 disabled:opacity-40"
                disabled={busy}
                onClick={() => void run({ kind: "withdraw", id: `wd-${Date.now().toString(36)}`, time: Date.now(), amount: Number(amount) }, "Withdrawal")}
              >
                Record withdrawal
              </button>
            </div>
            <p className="mt-2 text-muted">A paper profit is not a withdrawal. Nothing here sends funds.</p>
          </div>

          <div className="rounded-md border border-border p-3">
            <h3 className="font-medium">Emergency halt</h3>
            <p className="mt-1 text-muted">The halt lives on the server. When active, trading commands are refused even if this dashboard is down or tampered with.</p>
            <div className="mt-2 flex gap-2">
              {halted ? (
                <button type="button" className="h-11 rounded-md border border-border px-3 disabled:opacity-40" disabled={busy} onClick={() => void toggleHalt(false)}>
                  Clear halt
                </button>
              ) : (
                <button type="button" className="h-11 rounded-md border border-down px-3 text-down disabled:opacity-40" disabled={busy} onClick={() => void toggleHalt(true)}>
                  Trigger emergency halt
                </button>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 text-lg">{value}</p>
    </div>
  );
}
