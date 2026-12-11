import { useState } from "react";
import { DEFAULT_DESK_SCRIPT, runDeskScript, sampleCandles, type ScriptRun } from "@/lib/trading/script";
import type { Candle } from "@/lib/trading/types";

function usd(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function ScriptDesk({ candles }: { candles: Candle[] }) {
  const [source, setSource] = useState(DEFAULT_DESK_SCRIPT);
  const [run, setRun] = useState<ScriptRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [where, setWhere] = useState<"sample" | "loaded" | null>(null);

  function go(next: Candle[], kind: "sample" | "loaded") {
    const result = runDeskScript(source, next);
    setWhere(kind);
    if (!result.ok) {
      setRun(null);
      setError(result.error);
      return;
    }
    setError(null);
    setRun(result);
  }

  return (
    <div className="grid gap-3 text-sm">
      <div>
        <h2 className="font-medium">In-house desk</h2>
        <p className="mt-1 text-muted">
          This script runs here, on Bitcoin against USD. It does not call TradingView, Pine, or an exchange. A profit mark is 10% in USDC on paper. Nothing is sent to Cash App.
        </p>
      </div>
      <textarea
        value={source}
        onChange={(event) => setSource(event.target.value)}
        spellCheck={false}
        className="min-h-40 w-full rounded-md border border-border bg-surface p-3 font-mono text-xs"
        aria-label="Desk script"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="h-11 rounded-md bg-accent px-3 text-accent-fg" onClick={() => go(sampleCandles(), "sample")}>
          Run offline sample
        </button>
        <button
          type="button"
          className="h-11 rounded-md border border-border px-3 disabled:opacity-40"
          disabled={candles.length < 30}
          onClick={() => go(candles, "loaded")}
        >
          Run loaded hours
        </button>
      </div>
      {error ? <p className="text-down">{error}</p> : null}
      {run && where ? (
        <div className="rounded-md border border-border p-3">
          <p>
            {where === "sample" ? "Offline sample" : "Loaded hours"} · {run.bars} bars · {run.trades.length} closed trades
          </p>
          <p className="mt-2">
            Net {usd(run.net)} after {usd(run.fees)} in fees. USDC mark for Cash App {usd(run.markedUsdc)}. Not sent.
          </p>
          <p className="mt-2 text-muted">An open position is closed on the last bar so the test can finish. That close is not an order.</p>
        </div>
      ) : null}
    </div>
  );
}
