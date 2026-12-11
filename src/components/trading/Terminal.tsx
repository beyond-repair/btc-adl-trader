import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Ban,
  Download,
  ExternalLink,
  Lock,
  Pause,
  Play,
  Plug,
  ShieldAlert,
  Square,
  Unplug,
  Webhook,
} from "lucide-react";
import { ScriptDesk } from "@/components/trading/ScriptDesk";
import { TreasuryTab } from "@/components/trading/TreasuryTab";
import { latestAnalysis } from "@/lib/trading/analyze";
import { drawdown, equityOf, runBacktest, unrealized, verifyChain } from "@/lib/trading/book";
import { explainBook, dispatchHook, fetchDaily, fetchMarket, type MarketSnapshot } from "@/lib/market.functions";
import { fetchCoinbaseLink, placeMarketOrder, type CoinbaseLink } from "@/lib/coinbase.functions";
import { fetchGuide, type GuideState } from "@/lib/news.functions";
import { useDesk, type Desk } from "@/lib/trading/store";
import { hookKindLabel, maskHookUrl, type HookEvent, type HookEventName } from "@/lib/trading/webhooks";
import { ENTRY_TIERS, FEE_SCHEDULE_AS_OF, NEXT_TIER_VOLUME_USD } from "@/lib/trading/fees";
import { seatSplit } from "@/lib/trading/seats";
import { betterCross, KRAKEN_STARTER_TAKER, paceAtSize } from "@/lib/trading/venues";
import { BUILD_RUNGS, buildPlan } from "@/lib/trading/build";
import {
  APPROVED_SOLANA_USDC,
  SOLANA_USDC_MINT,
  STRATEGY_VERSION,
  type Analysis,
  type FoldReport,
} from "@/lib/trading/types";

type Tab = "position" | "ledger" | "test" | "settle" | "audit" | "treasury" | "hooks" | "rules" | "script" | "coinbase";

const TABS: { id: Tab; label: string }[] = [
  { id: "position", label: "Position" },
  { id: "ledger", label: "Ledger" },
  { id: "test", label: "Backtest" },
  { id: "settle", label: "USDC" },
  { id: "audit", label: "Audit" },
  { id: "treasury", label: "Treasury" },
  { id: "hooks", label: "Hooks" },
  { id: "rules", label: "Rules" },
  { id: "script", label: "Script" },
  { id: "coinbase", label: "Accounts" },
];

const DOORS: { name: string; href: string; detail: string }[] = [
  {
    name: "Coinbase API keys",
    href: "https://portal.cdp.coinbase.com/api-keys/secret",
    detail: "Opens Coinbase and asks you to sign in. The key page is Secret API keys. This app never sees the password.",
  },
  {
    name: "Kraken API keys",
    href: "https://www.kraken.com/u/security/api",
    detail: "Opens Kraken Settings → API and asks you to sign in. This desk only reads Kraken's public price.",
  },
  {
    name: "Cash App",
    href: "https://cash.app/login",
    detail: "Opens Cash App sign-in. Copy the Solana address that receives USDC. Cash App has no API on this desk.",
  },
  {
    name: "Stripe API keys",
    href: "https://dashboard.stripe.com/apikeys",
    detail: "Opens Stripe and asks you to sign in, then shows API keys. Stripe is not connected to trading.",
  },
  {
    name: "Plaid",
    href: "https://dashboard.plaid.com/developers/keys",
    detail: "Opens Plaid and asks you to sign in, then shows the client id and secret. This desk has no Plaid keys, so no bank is linked.",
  },
  {
    name: "PayPal",
    href: "https://www.paypal.com/signin",
    detail: "Opens PayPal sign-in. PayPal is not connected to trading.",
  },
];

export function Terminal() {
  const desk = useDesk();
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("position");
  const [ai, setAi] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [confirmReplay, setConfirmReplay] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [hookBusy, setHookBusy] = useState(false);
  const [hookNote, setHookNote] = useState<string | null>(null);
  const [link, setLink] = useState<CoinbaseLink | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [guide, setGuide] = useState<GuideState | null>(null);

  async function checkLink() {
    setLinkBusy(true);
    setLinkError(null);
    try {
      setLink(await fetchCoinbaseLink());
    } catch {
      setLinkError("Coinbase could not be checked.");
    }
    setLinkBusy(false);
  }

  useEffect(() => {
    if (!desk.hydrated || !desk.feedLive) return;
    let stop = false;
    const load = async () => {
      const result = await fetchMarket();
      if (stop) return;
      if (result.ok) {
        setMarket(result);
        setMarketError(null);
      } else {
        setMarketError(result.error);
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 30_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [desk.hydrated, desk.feedLive]);

  useEffect(() => {
    if (!desk.hydrated) return;
    let stop = false;
    const load = async () => {
      try {
        const next = await fetchGuide();
        if (stop) return;
        setGuide(next);
        useDesk.getState().setNews(next.shock, next.note);
      } catch {
        if (!stop) setGuide(null);
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 10 * 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [desk.hydrated]);

  useEffect(() => {
    if (tab !== "coinbase" || link || linkBusy) return;
    void checkLink();
  }, [tab, link, linkBusy]);

  useEffect(() => {
    if (!market || !desk.hydrated || !desk.feedLive) return;
    useDesk.getState().onMarket(market.hourly, Math.floor(Date.now() / 1000));
  }, [market, desk.mode, desk.hydrated, desk.feedLive]);

  const closed = useMemo(() => {
    if (!market) return [];
    const now = Math.floor(Date.now() / 1000);
    const hour = now - (now % 3600);
    return market.hourly.filter((c) => c.time < hour);
  }, [market]);

  const analysis = useMemo(() => (closed.length ? latestAnalysis(closed) : null), [closed]);
  const price = market?.price ?? analysis?.price ?? 0;
  const equity = price > 0 ? equityOf(desk.book, price) : desk.book.cash;
  const openPnl = price > 0 ? unrealized(desk.book, price, desk.config.takerFee) : 0;
  const dd = price > 0 ? drawdown(desk.book, price) : 0;
  const chainOk = verifyChain(desk.book.events);

  const chart = closed.slice(-72).map((c) => ({
    label: new Date(c.time * 1000).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
    }),
    close: c.close,
  }));

  async function review() {
    if (!analysis || !market) return;
    setAiBusy(true);
    setAiError(null);
    const brief = [
      `BTC-USD ${market.price.toFixed(2)}, 24h ${(market.change24h * 100).toFixed(2)}%.`,
      `Regime ${analysis.regime}. Setup ${analysis.setupScore}/5. Action ${analysis.action}.`,
      `RSI ${analysis.rsi?.toFixed(1) ?? "n/a"}. ATR ${analysis.atr?.toFixed(2) ?? "n/a"}.`,
      `Reasons: ${analysis.reasons.join("; ") || "none"}.`,
      `Conflicts: ${analysis.conflicts.join("; ") || "none"}.`,
      `Votes: ${analysis.votes.map((v) => `${v.name}=${v.side}`).join(", ")}.`,
      desk.backtest
        ? `Daily simulation out-of-sample net ${desk.backtest.outOfSample.net} on ${desk.backtest.outOfSample.trades} trades. Not a forecast.`
        : "No backtest has been run this session.",
      `Paper equity ${equity.toFixed(2)}. Halts ${desk.book.halts.join(",") || "none"}. Emergency ${desk.book.emergency}.`,
      "Risk defaults: 0.5% per trade, 2% daily loss, 5% drawdown, one position, no leverage.",
    ].join(" ");
    try {
      const result = await explainBook({ data: { brief } });
      setAiBusy(false);
      if (result.ok) setAi(result.text);
      else setAiError(result.error);
    } catch {
      setAiBusy(false);
      setAiError("AI review could not be reached.");
    }
  }

  async function runTest() {
    setTestBusy(true);
    setTestError(null);
    const history = await fetchDaily();
    if (!history.ok) {
      setTestBusy(false);
      setTestError(history.error);
      return;
    }
    const report = runBacktest(history.daily, desk.config);
    desk.storeBacktest(report);
    setTestBusy(false);
    setTab("test");
  }

  function snapshotEvent(name: HookEventName, note: string): HookEvent {
    return {
      event: name,
      mode: useDesk.getState().mode,
      price: price > 0 ? price : null,
      equity: price > 0 ? equity : null,
      cash: desk.book.cash,
      realizedNet: desk.book.realizedNet,
      note,
      time: new Date().toISOString(),
    };
  }

  async function pushHooks(name: HookEventName, note: string): Promise<string> {
    const hooks = useDesk.getState().hooks;
    if (hooks.length === 0) {
      return name === "desk.disconnected"
        ? "Desk disconnected. Add a webhook under Hooks to notify Discord, Slack, Teams, ntfy, or any JSON endpoint."
        : "No webhooks saved.";
    }
    const event = snapshotEvent(name, note);
    const lines: string[] = [];
    for (const hook of hooks) {
      try {
        const result = await dispatchHook({ data: { url: hook.url, event } });
        lines.push(
          result.ok
            ? `${hookKindLabel(hook.kind)} sent`
            : `${hookKindLabel(hook.kind)} failed: ${result.error}`,
        );
      } catch {
        lines.push(`${hookKindLabel(hook.kind)} failed`);
      }
    }
    return lines.join(" · ");
  }

  async function disconnect() {
    const state = useDesk.getState();
    if (state.mode !== "EMERGENCY" && state.mode !== "STOPPED") state.setMode("STOPPED");
    state.setFeedLive(false);
    setHookBusy(true);
    setHookNote(null);
    const note = await pushHooks(
      "desk.disconnected",
      "Operator disconnected the desk and cut the market feed. No new paper entries.",
    );
    setHookBusy(false);
    setHookNote(note);
  }

  async function reconnect(alsoRun: boolean) {
    const state = useDesk.getState();
    state.setFeedLive(true);
    if (alsoRun && state.mode !== "EMERGENCY") state.setMode("RUNNING");
    setHookBusy(true);
    setHookNote(null);
    const note = await pushHooks(
      "desk.reconnected",
      alsoRun ? "Operator started the desk and restored the market feed." : "Operator restored the market feed. The desk stays stopped until Start.",
    );
    setHookBusy(false);
    setHookNote(note);
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-4">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-xs tracking-widest text-accent">ATOMIC DREAM LABS</p>
          <h1 className="text-2xl font-semibold leading-tight">ADL BTC Trader</h1>
          <p className="text-sm text-muted">BTC-USD · paper desk · Coinbase + Kraken · {STRATEGY_VERSION}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className={`num text-3xl font-medium ${tone(market?.change24h ?? 0)}`}>
            {price > 0 ? usd(price) : "—"}
          </p>
          <p className="text-sm text-muted">
            {!desk.feedLive
              ? "Feed cut · last price stays on screen"
              : market
                ? `${pct(market.change24h)} 24h · ${market.kraken.ok ? "Coinbase + Kraken" : "Kraken down"}`
                : marketError ?? "Connecting to Coinbase and Kraken"}
          </p>
        </div>
      </header>

      <VenueGap market={market} equity={equity} price={price} fee={desk.config.takerFee} slip={desk.config.slippageBps} maxPct={desk.config.maxPositionPct} />
      <BuildUp book={desk.book} />

      <section className="mt-4 flex flex-wrap gap-2">
        <Control
          label="Start"
          icon={<Play size={16} />}
          onClick={() => {
            if (desk.mode === "EMERGENCY") return;
            if (!desk.feedLive) void reconnect(true);
            else desk.setMode("RUNNING");
          }}
          disabled={desk.mode === "RUNNING" || desk.mode === "EMERGENCY" || hookBusy}
          primary={desk.mode !== "RUNNING"}
        />
        <Control
          label="Pause"
          icon={<Pause size={16} />}
          onClick={() => desk.setMode("PAUSED")}
          disabled={desk.mode !== "RUNNING"}
        />
        <Control
          label="Stop"
          icon={<Square size={16} />}
          onClick={() => desk.setMode("STOPPED")}
          disabled={desk.mode === "STOPPED"}
        />
        {desk.feedLive ? (
          <Control
            label={hookBusy ? "Sending" : "Disconnect"}
            icon={<Unplug size={16} />}
            onClick={() => void disconnect()}
            disabled={hookBusy}
            danger
          />
        ) : (
          <Control
            label={hookBusy ? "Sending" : "Reconnect"}
            icon={<Plug size={16} />}
            onClick={() => void reconnect(false)}
            disabled={hookBusy}
            primary
          />
        )}
        {confirmStop ? (
          <Control
            label="Confirm shutdown"
            icon={<Ban size={16} />}
            onClick={() => {
              desk.setMode("EMERGENCY");
              setConfirmStop(false);
            }}
            danger
          />
        ) : (
          <Control
            label="Emergency"
            icon={<ShieldAlert size={16} />}
            onClick={() => setConfirmStop(true)}
            disabled={desk.mode === "EMERGENCY"}
            danger
          />
        )}
        <span className="inline-flex h-11 items-center rounded-md border border-border px-3 text-sm text-muted">
          {desk.mode === "EMERGENCY" ? "Emergency" : desk.mode === "RUNNING" ? "Running paper" : desk.mode === "PAUSED" ? "Paused" : "Stopped"}
          <Lock size={14} className="ml-2" />
          Paper only
          <span className="mx-2 text-border">/</span>
          {desk.feedLive ? "Feed on" : "Feed cut"}
        </span>
      </section>

      <p className="mt-3 text-sm text-muted">
        This is a paper desk sized as a Coinbase market order. Each fill is charged the US entry taker fee, 0.90% a side, until a linked account reports its own rate. Once a UTC day, 10% of closed profit is marked for the Cash App address. That mark is not a transfer, and no order is sent.
      </p>
      {hookNote && <p className="mt-2 text-sm">{hookNote}</p>}

      {desk.mode === "EMERGENCY" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-down px-3 py-3 text-sm">
          <span>Emergency shutdown. New entries are blocked. Existing stops still protect while the desk is open.</span>
          <button
            type="button"
            className="h-11 rounded-md border border-border px-3"
            onClick={() => desk.setMode("PAUSED")}
          >
            Clear emergency
          </button>
        </div>
      )}

      <section className="mt-4 grid gap-3 lg:grid-cols-5">
        <div className="rounded-md border border-border bg-surface p-3 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between text-sm text-muted">
            <span className="inline-flex items-center gap-2">
              <Activity size={16} /> Hourly close
            </span>
            <span className="num">{market ? market.fetchedAt.slice(11, 19) + " UTC" : ""}</span>
          </div>
          <div className="h-52">
            {chart.length > 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart}>
                  <XAxis dataKey="label" hide />
                  <YAxis
                    domain={["auto", "auto"]}
                    width={64}
                    tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                    tickFormatter={(v: number) => v.toFixed(0)}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      color: "var(--color-fg)",
                    }}
                    formatter={(value) => [usd(Number(value)), "Close"]}
                  />
                  <Area
                    type="monotone"
                    dataKey="close"
                    stroke="var(--color-accent)"
                    fill="var(--color-surface-2)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-muted">{marketError ?? "Waiting for candles."}</p>
            )}
          </div>
        </div>
        <SignalCard analysis={analysis} guide={guide} />
      </section>

      <section className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Paper equity" value={usd(equity)} />
        <Stat label="Paper cash" value={usd(desk.book.cash)} />
        <Stat label="Unrealized" value={usd(openPnl)} tone={openPnl} />
        <Stat label="Realized" value={usd(desk.book.realizedNet)} tone={desk.book.realizedNet} />
        <Stat label="Fees" value={usd(desk.book.feesPaid)} />
        <Stat label="From peak" value={pct(-dd)} tone={dd > 0 ? -1 : 0} />
        <Stat label="Paper pending" value={usd(desk.book.pendingPayout)} />
        <Stat label="Paper paid" value={usd(desk.book.paidOut)} />
      </section>
      <p className="mt-2 text-sm text-muted">
        {link?.balances.state === "read"
          ? `Coinbase can spend ${usd(link.balances.cash.quoteCash)} of USD and USDC, plus ${link.balances.cash.btc} BTC. Live orders remain disabled pending acceptance gates and owner authorization.`
          : "This book is sized from paper cash. Coinbase quote cash has not been read, so your account balance is not the capital."}
      </p>

      <nav className="mt-4 flex gap-2 overflow-x-auto">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`h-11 shrink-0 rounded-md px-3 text-sm ${
              tab === item.id ? "bg-accent text-accent-fg" : "border border-border text-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <section className="mt-3 rounded-md border border-border bg-surface p-3">
        {tab === "position" && (
          <PositionTab
            analysis={analysis}
            price={price}
            deskMode={desk.mode}
            book={desk.book}
            equity={equity}
            confirmReplay={confirmReplay}
            onAskReplay={() => setConfirmReplay(true)}
            onReplay={() => {
              if (market) desk.replayRecent(market.hourly, Math.floor(Date.now() / 1000), 48);
              setConfirmReplay(false);
            }}
            onCancelReplay={() => setConfirmReplay(false)}
          />
        )}
        {tab === "ledger" && <LedgerTab book={desk.book} />}
        {tab === "test" && (
          <TestTab
            busy={testBusy}
            error={testError}
            report={desk.backtest}
            onRun={() => void runTest()}
          />
        )}
        {tab === "settle" && (
          <SettleTab
            desk={desk}
            price={price}
            onSettle={() => desk.settle(Math.floor(Date.now() / 1000))}
          />
        )}
        {tab === "audit" && (
          <AuditTab
            chainOk={chainOk}
            book={desk.book}
            ai={ai}
            aiError={aiError}
            aiBusy={aiBusy}
            onReview={() => void review()}
            confirmReset={confirmReset}
            onAskReset={() => setConfirmReset(true)}
            onReset={() => {
              desk.resetPaper();
              setConfirmReset(false);
            }}
            onCancelReset={() => setConfirmReset(false)}
          />
        )}
        {tab === "hooks" && (
          <HooksTab
            desk={desk}
            busy={hookBusy}
            onTest={async (url) => {
              setHookBusy(true);
              setHookNote(null);
              const event = snapshotEvent("desk.test", "Test ping from the paper desk. Nothing was stopped.");
              let line = "Test failed";
              try {
                const result = await dispatchHook({ data: { url, event } });
                line = result.ok ? `Test accepted by ${result.host}` : result.error;
              } catch {
                line = "Test could not be sent.";
              }
              setHookBusy(false);
              setHookNote(line);
            }}
          />
        )}
        {tab === "rules" && <RulesTab config={desk.config} onConfig={desk.updateConfig} locked={desk.book.events.length > 0} />}
        {tab === "script" && <ScriptDesk candles={closed} />}
        {tab === "treasury" && <TreasuryTab />}
        {tab === "coinbase" && (
          <CoinbaseTab
            link={link}
            error={linkError}
            busy={linkBusy}
            realized={desk.book.realizedNet}
            bookEmpty={desk.book.events.length === 0 && desk.book.position == null}
            onApplyCash={(amount) => desk.updateConfig({ startingCapital: amount })}
            onCheck={() => void checkLink()}
          />
        )}
      </section>
    </main>
  );
}

function CoinbaseTab({
  link,
  error,
  busy,
  realized,
  bookEmpty,
  onApplyCash,
  onCheck,
}: {
  link: CoinbaseLink | null;
  error: string | null;
  busy: boolean;
  realized: number;
  bookEmpty: boolean;
  onApplyCash: (amount: number) => void;
  onCheck: () => void;
}) {
  const book = link?.publicBook;
  const account = link?.account;
  const balances = link?.balances;
  const destination = link?.destination;
  const operator = seatSplit(realized, "operator");
  const guest = seatSplit(100, "guest");
  const quote = balances?.state === "read" ? balances.cash.quoteCash : null;
  const btc = balances?.state === "read" ? balances.cash.btc : null;
  const price = book?.ok ? book.price : null;
  const btcValue = btc != null && price != null ? Math.round(btc * price * 100) / 100 : null;
  const sized = quote != null ? quote + (btcValue ?? 0) : null;
  const canApply = bookEmpty && sized != null && sized >= 1 && sized <= 1_000_000;
  return (
    <div className="grid gap-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Connect Coinbase and Cash App</h2>
        <button type="button" className="h-11 rounded-md border border-border px-3" onClick={onCheck} disabled={busy}>
          {busy ? "Checking" : "Check again"}
        </button>
      </div>
      {error ? <p className="text-down">{error}</p> : null}
      <div className="rounded-md border border-border p-3">
        <h3 className="font-medium">Production status</h3>
        <ul className="mt-2 space-y-1 text-muted">
          <li>
            Live orders are disabled. API Trade permission is capability only. Acceptance gates and explicit owner authorization are required before any order can be submitted.
          </li>
          <li>The Coinbase phone wallet and the Advanced Trade portfolio are not the same balance. A screenshot of Your crypto does not fund this desk.</li>
          <li>Cash App is a 10% paper mark. Nothing is sent. Withdrawals require Transfer permission and a separate path that is not enabled.</li>
        </ul>
      </div>
      <div className="grid gap-2">
        {DOORS.map((door) => (
          <a
            key={door.href}
            href={door.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3 py-3"
          >
            <span>
              <span className="block font-medium">{door.name}</span>
              <span className="mt-1 block text-muted">{door.detail}</span>
            </span>
            <ExternalLink size={16} className="shrink-0" />
          </a>
        ))}
      </div>
      <div className="rounded-md border border-border p-3">
        <h3 className="font-medium">Keys, by hand</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
          <li>Open Coinbase API keys and sign in on Coinbase. Create a Secret API key.</li>
          <li>Turn View on and Trade on. Leave Transfer off. Transfer is not a Cash App send.</li>
          <li>Coinbase shows the secret once. Put the name and secret in the server as COINBASE_API_KEY_NAME and COINBASE_API_KEY_SECRET. Do not paste them into this page.</li>
          <li>Press Check again. Until that key is on the server, the account stays Not linked and no order can be sent.</li>
        </ol>
        <p className="mt-2 text-muted">
          Kraken, if a key is created there: Query Funds and Create & Modify Orders. Leave Withdraw Funds off. This desk does not accept a Kraken key. It only reads the public price.
        </p>
        <p className="mt-2 text-muted">
          Plaid is the bank link. It opens its own window and never asks this page for a bank password. The products that would matter are Balance and Transactions. Auth, which can see routing numbers, stays off. No Plaid client id or secret is on this server, so no bank is linked.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted">Public price</p>
          <p className="num mt-1 text-lg">{book?.ok ? usd(book.price) : "No price"}</p>
          <p className="mt-1 text-muted">
            {book?.ok ? "No key used for this price." : (book?.error ?? "Not checked yet.")}
          </p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted">Coinbase account</p>
          <p className="mt-1 text-lg">{account?.state === "linked" ? "Linked" : account?.state === "rejected" ? "Key refused" : "Not linked"}</p>
          <p className="mt-1 text-muted">
            {account?.state === "linked"
              ? `View ${account.permissions.canView ? "yes" : "no"}, trade ${account.permissions.canTrade ? "yes" : "no"}. Live orders remain disabled pending gates and owner authorization.`
              : account?.state === "rejected"
                ? account.error
                : "No key is on the server."}
          </p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted">Coinbase cash</p>
          <p className="num mt-1 text-lg">{quote == null ? "Not read" : usd(quote)}</p>
          <p className="mt-1 text-muted">
            {balances?.state === "read"
              ? `USD ${usd(balances.cash.usd)}, USDC ${usd(balances.cash.usdc)}, BTC ${balances.cash.btc}${btcValue == null ? "" : ` (${usd(btcValue)})`}. This is available balance, not a trade.`
              : balances?.state === "needs_view"
                ? "The key cannot view accounts."
                : balances?.state === "rejected"
                  ? balances.error
                  : "No key, so the balance is unknown."}
          </p>
          <button
            type="button"
            className="mt-3 h-11 rounded-md border border-border px-3 disabled:opacity-40"
            disabled={!canApply}
            onClick={() => sized != null && onApplyCash(sized)}
          >
            Size the empty book from this cash
          </button>
          <p className="mt-2 text-muted">
            {!bookEmpty
              ? "The paper book already has history. Reset it before changing the capital."
              : sized == null
                ? "Waiting for a Coinbase balance."
                : sized < 1
                  ? "USD, USDC, and Bitcoin value are under $1."
                  : "This replaces the paper starting cash. It does not send an order."}
          </p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted">Cash App on Solana</p>
          <p className="mt-1 text-lg">
            {destination?.state === "read" ? (destination.read.accountExists ? "Address seen" : "Nothing received yet") : "Not checked"}
          </p>
          <p className="mt-1 text-muted">
            {destination?.state === "read"
              ? `USDC at this address: ${usd(destination.read.usdc)}. An empty address is normal until the first transfer. This is not a Cash App screen check, and nothing was sent.`
              : "The Solana network could not be read."}
          </p>
        </div>
      </div>
      <div>
        <h3 className="font-medium">Coinbase</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
          <li>Open Coinbase API keys above. Turn on View and Trade. Leave Transfer off.</li>
          <li>Put the key name and secret in the server environment as COINBASE_API_KEY_NAME and COINBASE_API_KEY_SECRET. Do not paste them here.</li>
          <li>Check again. One server holds one key. Other people need their own installation and their own key.</li>
        </ol>
        <ul className="mt-2 space-y-1 text-muted">
          <li>View reads balances, fills, and the key itself. It cannot place an order.</li>
          <li>Trade places, edits, and cancels orders, and can quote a USDC conversion. Live market orders can be sent from this page when the key has Trade.</li>
          <li>Transfer moves funds between Coinbase portfolios. It is not a Cash App or Solana send, so it stays off.</li>
        </ul>
      </div>
      <div>
        <h3 className="font-medium">Cash App</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
          <li>In Cash App, copy the Solana address that receives USDC. It is base58, not an Ethereum address.</li>
          <li>The operator address is below. A guest uses their own address on their own installation.</li>
          <li>Allowlist that address in Coinbase before any real send. Advanced Trade has no Cash App transfer.</li>
        </ol>
        <p className="mt-2 break-all num text-xs">{APPROVED_SOLANA_USDC}</p>
      </div>
      <div className="rounded-md border border-border p-3">
        <h3 className="font-medium">Who pays</h3>
        <p className="mt-2 text-muted">
          This installation is the operator seat, so it trades without a platform fee. On the current closed profit, {usd(operator.toOperator)} is marked for this Cash App and {usd(operator.traderKeeps)} stays in the book.
        </p>
        <p className="mt-2 text-muted">
          A guest seat is not free. On {usd(100)} of guest profit, {usd(guest.toOperator)} is marked for the operator and {usd(guest.traderKeeps)} stays with the guest. No guest is connected, and neither mark is sent.
        </p>
      </div>
      {link?.ordersArmed && balances?.state === "read" && (
        <LiveOrderPanel quote={quote ?? 0} btc={btc ?? 0} price={price} />
      )}
    </div>
  );
}

function LiveOrderPanel({ quote, btc, price }: { quote: number; btc: number; price: number | null }) {
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [size, setSize] = useState("1.00");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const maxBuy = quote;
  const maxSell = price != null && btc > 0 ? Math.round(btc * price * 100) / 100 : 0;

  async function place() {
    setBusy(true);
    setResult(null);
    const num = Number(size);
    if (!Number.isFinite(num) || num <= 0) {
      setResult("Enter a positive size.");
      setBusy(false);
      return;
    }
    if (side === "BUY" && num > maxBuy) {
      setResult(`Buy size exceeds available quote cash (${usd(maxBuy)}).`);
      setBusy(false);
      return;
    }
    if (side === "SELL" && price != null && num > btc) {
      setResult(`Sell size exceeds available BTC (${btc}).`);
      setBusy(false);
      return;
    }
    const clientOrderId = `adl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const res = await placeMarketOrder({ data: { side, size: num, clientOrderId } });
      setResult(res.success ? `Order accepted: ${res.orderId}` : `Rejected: ${res.error ?? "unknown"}`);
    } catch (err) {
      setResult(err instanceof Error ? err.message : "Request failed");
    }
    setBusy(false);
  }

  return (
    <div className="rounded-md border border-border p-3">
      <h3 className="font-medium">Place live market order</h3>
      <p className="mt-1 text-muted">
        This sends a real market IOC order on Coinbase Advanced Trade for BTC-USD. Buy size is in USD (quote). Sell size is in BTC (base). Fees apply. Confirm before pressing Place. Maximum buy {usd(maxBuy)}, sell {btc} BTC{price != null ? ` (~${usd(maxSell)})` : ""}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={`h-11 rounded-md px-3 ${side === "BUY" ? "bg-up text-white" : "border border-border"}`}
          onClick={() => setSide("BUY")}
        >
          Buy
        </button>
        <button
          type="button"
          className={`h-11 rounded-md px-3 ${side === "SELL" ? "bg-down text-white" : "border border-border"}`}
          onClick={() => setSide("SELL")}
        >
          Sell
        </button>
        <input
          type="text"
          inputMode="decimal"
          value={size}
          onChange={(e) => setSize(e.target.value)}
          className="h-11 w-32 rounded-md border border-border px-2 num"
          placeholder={side === "BUY" ? "USD amount" : "BTC amount"}
        />
        <button
          type="button"
          className="h-11 rounded-md bg-accent px-3 text-accent-fg disabled:opacity-40"
          disabled={busy}
          onClick={() => void place()}
        >
          {busy ? "Placing" : "Place order"}
        </button>
      </div>
      {result ? <p className="mt-2 text-sm">{result}</p> : null}
    </div>
  );
}

function BuildUp({ book }: { book: Desk["book"] }) {
  const now = Math.floor(Date.now() / 1000);
  const started = book.events[0]?.time ?? now;
  const plan = buildPlan(book.realizedNet, started, now);
  const left = plan.nextRealized == null ? 0 : Math.max(0, plan.nextRealized - plan.realized);
  return (
    <section className="mt-3 rounded-md border border-border bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">Paper size ladder</h2>
        <p className={`num text-sm ${plan.met ? "text-up" : "text-muted"}`}>
          {usd(plan.pace)}/min of {usd(plan.target)}
        </p>
      </div>
      <p className="mt-2 text-sm text-muted">
        Step {plan.step} of {plan.steps}. New paper size is {Math.round(plan.scale * 100)}% of the risk cap.
        {plan.nextRealized == null
          ? " Full size is unlocked. The pace above is closed paper profit, not a deposit."
          : ` The next step needs ${usd(left)} more closed paper profit.`}
        {" "}A loss holds the ladder. Nothing is sent to Cash App.
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-md bg-surface-2">
        <div className="h-full bg-accent" style={{ width: `${Math.round(plan.progress * 100)}%` }} />
      </div>
      <ol className="mt-2 flex justify-between gap-2 text-xs text-muted">
        {BUILD_RUNGS.map((rung) => (
          <li key={rung.realized} className={plan.realized >= rung.realized ? "text-fg" : ""}>
            {rung.realized === 0 ? "Start" : usd(rung.realized)}
          </li>
        ))}
      </ol>
    </section>
  );
}

function VenueGap({
  market,
  equity,
  price,
  fee,
  slip,
  maxPct,
}: {
  market: MarketSnapshot | null;
  equity: number;
  price: number;
  fee: number;
  slip: number;
  maxPct: number;
}) {
  if (!market) {
    return (
      <section className="mt-4 rounded-md border border-border bg-surface p-3 text-sm text-muted">
        Waiting for Coinbase and Kraken quotes. No order is sent.
      </section>
    );
  }
  if (!market.kraken.ok) {
    return (
      <section className="mt-4 rounded-md border border-border bg-surface p-3 text-sm">
        <p>Coinbase quotes are in. Kraken is not: {market.kraken.error}.</p>
        <p className="mt-1 text-muted">The size ladder still measures closed paper profit. This gap is not that measurement.</p>
      </section>
    );
  }
  const cross = betterCross(
    { bid: market.bid, ask: market.ask },
    { bid: market.kraken.bid, ask: market.kraken.ask },
    fee,
    KRAKEN_STARTER_TAKER,
    slip,
  );
  const pace = paceAtSize(cross.netPerBtc, equity, maxPct, price);
  const buy = cross.buyVenue === "coinbase" ? "Coinbase" : "Kraken";
  const sell = cross.sellVenue === "coinbase" ? "Coinbase" : "Kraken";
  return (
    <section className="mt-4 rounded-md border border-border bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">Exchange gap</h2>
        <p className={`text-sm ${cross.netPerBtc >= 0 ? "text-up" : "text-down"}`}>
          {cross.netPerBtc >= 0 ? "Gap covers fees" : "Not a trade"}
        </p>
      </div>
      <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Coinbase BTC-USD</dt>
          <dd className="num">bid {usd(market.bid)} · ask {usd(market.ask)}</dd>
        </div>
        <div>
          <dt className="text-muted">Kraken XBT/USD</dt>
          <dd className="num">bid {usd(market.kraken.bid)} · ask {usd(market.kraken.ask)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm">
        Buy {buy}, sell {sell}. Gross gap {usd(cross.grossPerBtc)} per BTC. Fees and slip {usd(cross.feePerBtc + cross.slipPerBtc)}. Net {usd(cross.netPerBtc)} per BTC.
      </p>
      <p className="mt-1 text-sm text-muted">
        The desk does not buy one exchange and sell the other. A paper position of {usd(pace.notional)} would {pace.perCross >= 0 ? "make" : "lose"} {usd(Math.abs(pace.perCross))} on that gap. Nothing was filled.
      </p>
    </section>
  );
}

function Control({
  label,
  icon,
  onClick,
  disabled,
  primary,
  danger,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
}) {
  const tone = danger
    ? "border border-down text-down"
    : primary
      ? "bg-accent text-accent-fg"
      : "border border-border text-fg";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium disabled:opacity-40 ${tone}`}
    >
      {icon}
      {label}
    </button>
  );
}

function Stat({ label, value, tone: n }: { label: string; value: string; tone?: number }) {
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2">
      <p className="text-xs text-muted">{label}</p>
      <p className={`num text-lg ${n == null ? "" : n > 0 ? "text-up" : n < 0 ? "text-down" : ""}`}>{value}</p>
    </div>
  );
}

function SignalCard({ analysis, guide }: { analysis: Analysis | null; guide: GuideState | null }) {
  if (!analysis) {
    return (
      <div className="rounded-md border border-border bg-surface p-3 lg:col-span-2">
        <p className="text-sm text-muted">Indicators appear after the hourly history loads.</p>
      </div>
    );
  }
  return (
    <div className="rounded-md border border-border bg-surface p-3 lg:col-span-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-medium">{labelAction(analysis.action)}</h2>
        <span className={`text-sm ${regimeTone(analysis.regime)}`}>{analysis.regime.replace("_", " ")}</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        Technique {analysis.technique.replace("_", " ")}. Setup score {analysis.setupScore}/5. Not a probability of profit.
      </p>
      <p className="mt-1 text-sm text-muted">{guide ? guide.note : "News has not been read yet."}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {analysis.votes.map((vote) => (
          <li key={vote.id} className="flex justify-between gap-3">
            <span className="text-muted">{vote.name}</span>
            <span className={vote.side === "BUY" ? "text-up" : vote.side === "SELL" ? "text-down" : ""}>
              {vote.side}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">{analysis.reasons[0]}</p>
      {analysis.conflicts.length > 0 && (
        <p className="mt-2 text-sm text-accent">{analysis.conflicts[0]}</p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <Metric k="RSI" v={analysis.rsi?.toFixed(1) ?? "—"} />
        <Metric k="ATR" v={analysis.atr ? usd(analysis.atr) : "—"} />
        <Metric k="VWAP" v={analysis.vwap ? usd(analysis.vwap) : "—"} />
        <Metric k="Volume" v={analysis.volumeRatio ? `${analysis.volumeRatio.toFixed(2)}×` : "—"} />
      </dl>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-muted">{k}</dt>
      <dd className="num">{v}</dd>
    </div>
  );
}

function PositionTab({
  analysis,
  price,
  book,
  deskMode,
  equity,
  confirmReplay,
  onAskReplay,
  onReplay,
  onCancelReplay,
}: {
  analysis: Analysis | null;
  price: number;
  book: ReturnType<typeof useDesk.getState>["book"];
  deskMode: string;
  equity: number;
  confirmReplay: boolean;
  onAskReplay: () => void;
  onReplay: () => void;
  onCancelReplay: () => void;
}) {
  const pos = book.position;
  const dayLoss = book.dayStartEquity > 0 ? (book.dayStartEquity - equity) / book.dayStartEquity : 0;
  return (
    <div className="space-y-3 text-sm">
      {pos ? (
        <div>
          <h2 className="text-lg font-medium">Open long</h2>
          <dl className="mt-2 grid grid-cols-2 gap-2">
            <Metric k="Size" v={`${pos.qty.toFixed(6)} BTC`} />
            <Metric k="Entry" v={usd(pos.entryPrice)} />
            <Metric k="Stop" v={usd(pos.stop)} />
            <Metric k="Target" v={usd(pos.target)} />
            <Metric k="Mark" v={price ? usd(price) : "—"} />
            <Metric k="Opened" v={stamp(pos.openedAt)} />
          </dl>
          <p className="mt-2 text-muted">{pos.reasons.join(" · ")}</p>
        </div>
      ) : (
        <p>No open position. Maximum concurrent positions is 1. Shorting is disabled.</p>
      )}
      <p className="text-muted">
        Day change {pct(-dayLoss)} · halts {book.halts.length ? book.halts.join(", ") : "none"} · desk {deskMode.toLowerCase()}
        {analysis?.freshTrigger ? ` · watch ${analysis.freshTrigger}` : ""}
      </p>
      {confirmReplay ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="h-11 rounded-md bg-accent px-3 text-accent-fg" onClick={onReplay}>
            Replace book with 48h replay
          </button>
          <button type="button" className="h-11 rounded-md border border-border px-3" onClick={onCancelReplay}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="h-11 rounded-md border border-border px-3" onClick={onAskReplay}>
          Replay last 48 closed hours
        </button>
      )}
      <p className="text-muted">
        Replay rebuilds the paper account from starting capital on recent Coinbase hours. It is labeled replay in the ledger. It is not live profit.
      </p>
    </div>
  );
}

function LedgerTab({ book }: { book: ReturnType<typeof useDesk.getState>["book"] }) {
  const rows = [...book.events].reverse().slice(0, 12).filter((e) =>
    ["POSITION_OPENED", "POSITION_CLOSED", "ORDER_FILLED", "WITHDRAWAL_RECORDED", "RISK_HALT", "ENTRY_REJECTED"].includes(e.type),
  );
  if (rows.length === 0) return <p className="text-sm text-muted">No fills yet. The ledger starts when the paper engine acts.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((event) => (
        <li key={event.id} className="border-b border-border pb-2">
          <div className="flex justify-between gap-2">
            <span>{event.type.replaceAll("_", " ")}</span>
            <span className="num text-muted">{stamp(event.time)}</span>
          </div>
          <p className="text-muted">{summarize(event.payload)} · {event.source}</p>
        </li>
      ))}
    </ul>
  );
}

function TestTab({
  busy,
  error,
  report,
  onRun,
}: {
  busy: boolean;
  error: string | null;
  report: ReturnType<typeof useDesk.getState>["backtest"];
  onRun: () => void;
}) {
  return (
    <div className="space-y-3 text-sm">
      <p>
        Daily Coinbase history, fixed rules, taker fee and slippage charged. The first 70% and the last 30% are reported separately. This is not a forecast.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={onRun}
        className="h-11 rounded-md bg-accent px-3 text-accent-fg disabled:opacity-40"
      >
        {busy ? "Running simulation…" : "Run daily simulation"}
      </button>
      {error && <p className="text-down">{error}</p>}
      {report && (
        <div className="space-y-3">
          <p className="text-muted">{report.note}</p>
          <FoldTable row={report.inSample} />
          <FoldTable row={report.outOfSample} />
          <div className="grid gap-2 sm:grid-cols-3">
            {report.folds.map((fold) => (
              <FoldTable key={fold.name} row={fold} />
            ))}
          </div>
          <div>
            <h3 className="font-medium">Hit rate by setup score</h3>
            <ul className="mt-1 text-muted">
              {report.calibration.map((row) => (
                <li key={row.score}>
                  Score {row.score}: {row.trades === 0 ? "no trades" : `${row.wins}/${row.trades}`}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function FoldTable({ row }: { row: FoldReport }) {
  return (
    <div className="rounded-md border border-border bg-bg p-3">
      <p className="font-medium">{row.name}</p>
      <p className={`num ${row.net > 0 ? "text-up" : row.net < 0 ? "text-down" : ""}`}>{usd(row.net)} net</p>
      <p className="text-muted">
        {row.trades} trades · {row.trades ? Math.round((row.wins / row.trades) * 100) : 0}% wins · fees {usd(row.fees)} · max DD {pct(-row.maxDrawdown)}
      </p>
    </div>
  );
}

function SettleTab({
  desk,
  price,
  onSettle,
}: {
  desk: Desk;
  price: number;
  onSettle: () => void;
}) {
  const preview = desk.lastSettlement;
  return (
    <div className="space-y-3 text-sm">
      <p>
        Eligible profit is realized net after fees, minus earlier losses, then the payout ratio. Losing trades do not withdraw principal. Nothing here is broadcast on Solana.
      </p>
      <p className="break-all num text-xs">{APPROVED_SOLANA_USDC}</p>
      <p className="text-muted">USDC on Solana · mint {SOLANA_USDC_MINT}</p>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5"
          checked={desk.destinationVerified}
          onChange={(e) => desk.verifyDestination(e.target.checked)}
        />
        <span>I confirm this matches my Cash App USDC receiving address on Solana.</span>
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5"
          checked={desk.firstTestAcknowledged}
          onChange={(e) => desk.acknowledgeFirstTest(e.target.checked)}
        />
        <span>I understand the first real transfer has to be tested by me outside this desk. This app will not send it.</span>
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5"
          disabled={!desk.destinationVerified || !desk.firstTestAcknowledged}
          checked={desk.automatedPayoutsAuthorized}
          onChange={(e) => desk.setAutomated(e.target.checked)}
        />
        <span>Authorize paper settlement records after that confirmation. Still not a chain transfer.</span>
      </label>
      <button type="button" className="h-11 rounded-md border border-border px-3" onClick={onSettle}>
        Assess settlement
      </button>
      {preview && (
        <div className="rounded-md border border-border bg-bg p-3">
          <p className="font-medium">{preview.status.replaceAll("_", " ")}</p>
          <p className="text-muted">{preview.note}</p>
          <p className="num mt-1">
            Share {usd(preview.share)} · pending {usd(preview.pending)} · paid {usd(preview.paid)} · signature none
          </p>
        </div>
      )}
      <p className="text-muted">Mark price used for equity only, currently {price > 0 ? usd(price) : "unavailable"}.</p>
    </div>
  );
}

function AuditTab({
  chainOk,
  book,
  ai,
  aiError,
  aiBusy,
  onReview,
  confirmReset,
  onAskReset,
  onReset,
  onCancelReset,
}: {
  chainOk: boolean;
  book: ReturnType<typeof useDesk.getState>["book"];
  ai: string | null;
  aiError: string | null;
  aiBusy: boolean;
  onReview: () => void;
  confirmReset: boolean;
  onAskReset: () => void;
  onReset: () => void;
  onCancelReset: () => void;
}) {
  const tail = [...book.events].reverse().slice(0, 8);
  return (
    <div className="space-y-3 text-sm">
      <p>
        Local integrity chain {chainOk ? "checks out" : "is broken"}. It is an FNV-1a hash chain on this device, not a third-party attestation. Live Coinbase orders stay locked: this desk does not accept API secrets.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="inline-flex h-11 items-center gap-2 rounded-md border border-border px-3" onClick={() => download(book)}>
          <Download size={16} /> Download ledger
        </button>
        <button
          type="button"
          disabled={aiBusy}
          onClick={onReview}
          className="h-11 rounded-md border border-border px-3 disabled:opacity-40"
        >
          {aiBusy ? "Reviewing…" : "Ask Grok to review conflicts"}
        </button>
      </div>
      {aiError && <p className="text-down">{aiError}</p>}
      {ai && <p className="rounded-md bg-bg p-3">{ai}</p>}
      <ul className="space-y-2">
        {tail.map((event) => (
          <li key={event.id} className="num text-xs text-muted">
            {event.hash} {event.type} ← {event.prevHash}
          </li>
        ))}
      </ul>
      {confirmReset ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="h-11 rounded-md border border-down px-3 text-down" onClick={onReset}>
            Reset paper account
          </button>
          <button type="button" className="h-11 rounded-md border border-border px-3" onClick={onCancelReset}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="h-11 rounded-md border border-border px-3" onClick={onAskReset}>
          Reset paper account
        </button>
      )}
    </div>
  );
}

function HooksTab({
  desk,
  busy,
  onTest,
}: {
  desk: Desk;
  busy: boolean;
  onTest: (url: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2">
        <Webhook size={16} />
        <h2 className="text-lg font-medium">Disconnect webhooks</h2>
      </div>
      <p className="text-muted">
        Disconnect posts one message to every URL saved here. Discord, Slack, Teams, and ntfy get their own format. Anything else gets JSON.
        The address stays in this browser.
      </p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const result = desk.addHook(draft);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          setDraft("");
          setError(null);
        }}
      >
        <input
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://discord.com/api/webhooks/…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="h-11 min-w-0 flex-1 rounded-md border border-border bg-bg px-3 text-fg"
        />
        <button type="submit" className="h-11 rounded-md bg-accent px-3 font-medium text-accent-fg">
          Save webhook
        </button>
      </form>
      {error && <p className="text-down">{error}</p>}
      {desk.hooks.length === 0 ? (
        <p className="text-muted">No webhooks yet. Disconnect still stops the desk and cuts the feed.</p>
      ) : (
        <ul className="space-y-2">
          {desk.hooks.map((hook) => (
            <li key={hook.id} className="flex flex-col gap-2 rounded-md border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs tracking-wide text-muted">{hookKindLabel(hook.kind)}</p>
                <p className="truncate num text-sm">{maskHookUrl(hook.url)}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className="h-11 rounded-md border border-border px-3 disabled:opacity-40"
                  onClick={() => onTest(hook.url)}
                >
                  Test
                </button>
                <button
                  type="button"
                  className="h-11 rounded-md border border-border px-3"
                  onClick={() => desk.removeHook(hook.id)}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RulesTab({
  config,
  onConfig,
  locked,
}: {
  config: ReturnType<typeof useDesk.getState>["config"];
  onConfig: (patch: Partial<typeof config>) => void;
  locked: boolean;
}) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <h2 className="text-lg font-medium">What was kept</h2>
        <p className="mt-1 text-muted">
          FortiTrade's RSI rule is one vote: buy below 30, sell above 70. EMA 9/21, MACD, a 10% crash flat, and ATR stops come from the Pine sketch. The archived repos did not place Coinbase orders, did not contain a working neural net or PPO module, and are not treated as proof of profit.
        </p>
      </div>
      <div>
        <h2 className="font-medium">What was not restored</h2>
        <p className="mt-1 text-muted">
          Shorts, leverage, the 30k–40k grid, volatility-scaled moving-average lengths, and any external model signal as an order. A removed exchange credential was not copied back. High volatility blocks new entries instead of switching to scalping.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Starting capital (USD)" value={config.startingCapital} disabled={locked} onChange={(v) => onConfig({ startingCapital: v })} />
        <Field label="Risk per trade %" value={config.riskPerTrade * 100} step={0.1} onChange={(v) => onConfig({ riskPerTrade: v / 100 })} />
        <Field label="Max daily loss %" value={config.maxDailyLoss * 100} step={0.1} onChange={(v) => onConfig({ maxDailyLoss: v / 100 })} />
        <Field label="Max drawdown %" value={config.maxDrawdown * 100} step={0.1} onChange={(v) => onConfig({ maxDrawdown: v / 100 })} />
        <Field label="Minimum reward / risk" value={config.minRewardRisk} step={0.1} onChange={(v) => onConfig({ minRewardRisk: v })} />
        <Field label="Max position %" value={config.maxPositionPct * 100} step={1} onChange={(v) => onConfig({ maxPositionPct: v / 100 })} />
        <Field label="Taker fee %" value={config.takerFee * 100} step={0.01} onChange={(v) => onConfig({ takerFee: v / 100 })} />
        <Field label="Slippage bps" value={config.slippageBps} step={1} onChange={(v) => onConfig({ slippageBps: v })} />
        <Field label="Daily profit sweep %" value={config.payoutRatio * 100} step={1} onChange={(v) => onConfig({ payoutRatio: v / 100 })} />
        <Field label="Minimum withdrawal USD" value={config.minWithdrawalUsd} step={1} onChange={(v) => onConfig({ minWithdrawalUsd: v })} />
        <Field label="Cash buffer USD" value={config.minCashBuffer} step={1} onChange={(v) => onConfig({ minCashBuffer: v })} />
      </div>
      <div>
        <h2 className="font-medium">Advanced Trade fees, {FEE_SCHEDULE_AS_OF}</h2>
        <p className="mt-1 text-muted">
          Immediate fills pay taker on the buy and taker on the sell. The next published tier starts at ${NEXT_TIER_VOLUME_USD.toLocaleString("en-US")} of 30-day volume. Rates above that are account-specific and are not invented here.
        </p>
        <ul className="mt-2 space-y-1 text-muted">
          {ENTRY_TIERS.map((row) => (
            <li key={row.region}>
              {row.label}: maker {(row.maker * 100).toFixed(2)}%, taker {(row.taker * 100).toFixed(2)}%
              {row.region === "US" ? ". This desk charges the taker rate." : ""}
            </li>
          ))}
        </ul>
      </div>
      {locked && <p className="text-muted">Starting capital is locked until the paper account is reset.</p>}
      <p className="text-muted">
        The taker field cannot be set below the US entry rate. Five basis points of slippage are still added. Long only. No margin. No averaging down. A daily-loss halt lasts until the next UTC day. A drawdown halt lasts until the paper account is reset. A broken ledger accepts no new entries and no payout records.
      </p>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  step = 1,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-muted">{label}</span>
      <input
        type="number"
        disabled={disabled}
        step={step}
        value={Number(value.toFixed(4))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 rounded-md border border-border bg-bg px-3 num text-fg disabled:opacity-40"
      />
    </label>
  );
}

function summarize(payload: Record<string, string | number | boolean | null>): string {
  const parts = Object.entries(payload)
    .filter(([, v]) => v != null && v !== "")
    .slice(0, 4)
    .map(([k, v]) => `${k} ${v}`);
  return parts.join(" · ");
}

function download(book: unknown) {
  const blob = new Blob([JSON.stringify(book, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "adl-btc-ledger.json";
  link.click();
  URL.revokeObjectURL(url);
}

function usd(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function pct(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${(n * 100).toFixed(2)}%`;
}

function stamp(unix: number): string {
  return new Date(unix * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function tone(n: number): string {
  if (n > 0) return "text-up";
  if (n < 0) return "text-down";
  return "";
}

function regimeTone(regime: string): string {
  if (regime === "TREND_UP") return "text-up";
  if (regime === "TREND_DOWN" || regime === "CRASH") return "text-down";
  if (regime === "HIGH_VOL") return "text-accent";
  return "text-muted";
}

function labelAction(action: Analysis["action"]): string {
  if (action === "ENTER_LONG") return "Long setup";
  if (action === "EXIT_LONG") return "Exit long";
  return "Stand aside";
}
