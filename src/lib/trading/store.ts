import { create } from "zustand";
import { persist } from "zustand/middleware";
import { entryTier } from "./fees.ts";
import { latestAnalysis } from "./analyze.ts";
import {
  assessSettlement,
  createBook,
  runBacktest,
  runSequence,
  setEmergency,
  stepCandle,
  verifyChain,
} from "./book.ts";
import { buildSnapshot } from "./analyze.ts";
import { inspectWebhookUrl, type HookKind } from "./webhooks.ts";
import {
  DEFAULT_CONFIG,
  type BacktestReport,
  type Book,
  type Candle,
  type EngineConfig,
  type SettlementDecision,
} from "./types.ts";

export type DeskMode = "STOPPED" | "PAUSED" | "RUNNING" | "EMERGENCY";

export type SavedHook = { id: string; url: string; kind: HookKind };

export type Desk = {
  hydrated: boolean;
  config: EngineConfig;
  mode: DeskMode;
  book: Book;
  armedThrough: number | null;
  destinationVerified: boolean;
  firstTestAcknowledged: boolean;
  automatedPayoutsAuthorized: boolean;
  backtest: BacktestReport | null;
  lastSettlement: SettlementDecision | null;
  feedLive: boolean;
  newsShock: boolean;
  newsNote: string;
  hooks: SavedHook[];
  setHydrated: () => void;
  setMode: (mode: DeskMode) => void;
  setFeedLive: (on: boolean) => void;
  setNews: (shock: boolean, note: string) => void;
  addHook: (url: string) => { ok: true } | { ok: false; error: string };
  removeHook: (id: string) => void;
  updateConfig: (patch: Partial<EngineConfig>) => void;
  resetPaper: () => void;
  armIfNeeded: (hourly: Candle[], nowSec: number) => void;
  onMarket: (hourly: Candle[], nowSec: number) => void;
  replayRecent: (hourly: Candle[], nowSec: number, bars: number) => void;
  verifyDestination: (checked: boolean) => void;
  acknowledgeFirstTest: (checked: boolean) => void;
  setAutomated: (on: boolean) => void;
  settle: (time: number) => void;
  storeBacktest: (report: BacktestReport) => void;
};

function closedOnly(candles: Candle[], nowSec: number, seconds: number): Candle[] {
  const bucket = nowSec - (nowSec % seconds);
  return candles.filter((c) => c.time < bucket);
}

function settleIf(book: Book, config: EngineConfig, time: number, verified: boolean, authorized: boolean) {
  return assessSettlement(book, config, {
    record: verified && authorized,
    destinationVerified: verified,
    authorized,
    time,
    source: "live",
  });
}

export const useDesk = create<Desk>()(
  persist(
    (set, get) => ({
      hydrated: false,
      config: DEFAULT_CONFIG,
      mode: "STOPPED",
      book: createBook(DEFAULT_CONFIG.startingCapital),
      armedThrough: null,
      destinationVerified: false,
      firstTestAcknowledged: false,
      automatedPayoutsAuthorized: false,
      backtest: null,
      lastSettlement: null,
      feedLive: true,
      newsShock: false,
      newsNote: "",
      hooks: [],
      setHydrated: () => set({ hydrated: true }),
      setMode: (mode) => {
        const time = Math.floor(Date.now() / 1000);
        const prev = get().mode;
        if (mode === "EMERGENCY") {
          set({ mode, book: setEmergency(get().book, true, time) });
          return;
        }
        const book = get().book.emergency ? setEmergency(get().book, false, time) : get().book;
        const armedThrough = mode === "STOPPED" || prev === "STOPPED" ? null : get().armedThrough;
        set({ mode, book, armedThrough });
      },
      setFeedLive: (on) => set({ feedLive: on }),
      setNews: (shock, note) => set({ newsShock: shock, newsNote: note }),
      addHook: (url) => {
        const inspected = inspectWebhookUrl(url);
        if (!inspected.ok) return inspected;
        const current = get().hooks;
        if (current.some((hook) => hook.url === inspected.url)) {
          return { ok: false, error: "That webhook is already saved." };
        }
        if (current.length >= 4) return { ok: false, error: "Four webhooks is the limit." };
        set({
          hooks: [
            ...current,
            { id: `h-${Date.now().toString(36)}`, url: inspected.url, kind: inspected.kind },
          ],
        });
        return { ok: true };
      },
      removeHook: (id) => set({ hooks: get().hooks.filter((hook) => hook.id !== id) }),
      updateConfig: (patch) => {
        const current = get().config;
        const next = { ...current, ...patch };
        next.riskPerTrade = clamp(next.riskPerTrade, 0.001, 0.02);
        next.maxDailyLoss = clamp(next.maxDailyLoss, 0.005, 0.1);
        next.maxDrawdown = clamp(next.maxDrawdown, 0.01, 0.25);
        next.maxConcurrent = 1;
        next.minRewardRisk = clamp(next.minRewardRisk, 1, 4);
        next.maxPositionPct = clamp(next.maxPositionPct, 0.05, 0.5);
        next.takerFee = clamp(next.takerFee, entryTier("US").taker, 0.02);
        next.slippageBps = clamp(next.slippageBps, 0, 50);
        next.atrMult = clamp(next.atrMult, 0.5, 4);
        next.payoutRatio = clamp(next.payoutRatio, 0, 1);
        next.minWithdrawalUsd = clamp(next.minWithdrawalUsd, 1, 1000);
        next.minCashBuffer = clamp(next.minCashBuffer, 0, 100000);
        next.startingCapital = clamp(next.startingCapital, 100, 1_000_000);
        const book =
          get().book.events.length === 0
            ? createBook(next.startingCapital)
            : get().book;
        set({ config: next, book });
      },
      resetPaper: () => {
        const capital = get().config.startingCapital;
        set({
          book: createBook(capital, Math.floor(Date.now() / 1000)),
          mode: "STOPPED",
          armedThrough: null,
          lastSettlement: null,
          backtest: null,
        });
      },
      armIfNeeded: (hourly, nowSec) => {
        if (get().armedThrough != null) return;
        const closed = closedOnly(hourly, nowSec, 3600);
        set({ armedThrough: closed.at(-1)?.time ?? null });
      },
      onMarket: (hourly, nowSec) => {
        const state = get();
        if (state.mode === "STOPPED") return;
        if (!verifyChain(state.book.events)) return;
        const closed = closedOnly(hourly, nowSec, 3600);
        if (state.armedThrough == null) {
          set({ armedThrough: closed.at(-1)?.time ?? null });
          return;
        }
        const fresh = closed.filter((c) => c.time > state.armedThrough!);
        if (fresh.length === 0) return;
        let book = state.book;
        const allow = state.mode === "RUNNING";
        for (const candle of fresh) {
          const history = hourly.filter((c) => c.time <= candle.time).sort((a, b) => a.time - b.time);
          if (history.length < 61) continue;
          const snap = buildSnapshot(history);
          book = stepCandle(book, snap, history.length - 1, state.config, {
            allowEntries: allow,
            protect: true,
            source: "live",
            newsShock: state.newsShock,
            newsNote: state.newsNote,
          });
          const settled = settleIf(
            book,
            state.config,
            candle.time,
            state.destinationVerified,
            state.automatedPayoutsAuthorized && state.firstTestAcknowledged,
          );
          book = settled.book;
          set({ lastSettlement: settled.decision });
        }
        set({ book, armedThrough: fresh[fresh.length - 1]!.time });
      },
      replayRecent: (hourly, nowSec, bars) => {
        const closed = closedOnly(hourly, nowSec, 3600);
        if (closed.length < 70) return;
        if (!verifyChain(get().book.events)) return;
        const from = Math.max(60, closed.length - bars);
        const slice = closed.slice(0, closed.length);
        const traded = runSequence(slice, get().config, {
          allowEntries: true,
          protect: true,
          source: "replay",
        }, from);
        // runSequence starts from a fresh book. Replay is an explicit simulation
        // of the recent window, replacing the paper book so it stays reproducible.
        const analysis = latestAnalysis(closed);
        const time = analysis?.time ?? nowSec;
        const settled = settleIf(
          traded,
          get().config,
          time,
          get().destinationVerified,
          get().automatedPayoutsAuthorized && get().firstTestAcknowledged,
        );
        set({
          book: settled.book,
          lastSettlement: settled.decision,
          armedThrough: closed[closed.length - 1]!.time,
          mode: "PAUSED",
        });
      },
      verifyDestination: (checked) => set({ destinationVerified: checked }),
      acknowledgeFirstTest: (checked) =>
        set({
          firstTestAcknowledged: checked,
          automatedPayoutsAuthorized: checked ? get().automatedPayoutsAuthorized : false,
        }),
      setAutomated: (on) => {
        if (on && (!get().destinationVerified || !get().firstTestAcknowledged)) return;
        set({ automatedPayoutsAuthorized: on });
      },
      settle: (time) => {
        const state = get();
        if (!verifyChain(state.book.events)) return;
        const result = assessSettlement(state.book, state.config, {
          record: state.destinationVerified && state.automatedPayoutsAuthorized && state.firstTestAcknowledged,
          destinationVerified: state.destinationVerified,
          authorized: state.automatedPayoutsAuthorized && state.firstTestAcknowledged,
          time,
          source: "owner",
        });
        set({ book: result.book, lastSettlement: result.decision });
      },
      storeBacktest: (report) => set({ backtest: report }),
    }),
    {
      name: "adl-btc-trader-v1",
      partialize: (state) => ({
        config: state.config,
        mode: state.mode === "RUNNING" ? "PAUSED" : state.mode,
        book: state.book,
        armedThrough: state.armedThrough,
        destinationVerified: state.destinationVerified,
        firstTestAcknowledged: state.firstTestAcknowledged,
        automatedPayoutsAuthorized: state.automatedPayoutsAuthorized,
        backtest: state.backtest
          ? { ...state.backtest, trades: state.backtest.trades.slice(-40) }
          : null,
        lastSettlement: state.lastSettlement,
        feedLive: state.feedLive,
        newsShock: state.newsShock,
        newsNote: state.newsNote,
        hooks: state.hooks,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
        if (!state) return;
        const patch: Partial<EngineConfig> = {};
        if (state.config.takerFee === 0.006) patch.takerFee = entryTier("US").taker;
        if (state.config.payoutRatio === 0.5) patch.payoutRatio = 0.1;
        if (patch.takerFee != null || patch.payoutRatio != null) state.updateConfig(patch);
      },
    },
  ),
);

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}
