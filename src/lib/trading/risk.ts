/**
 * Server-side risk authorization.
 *
 * Live execution stays impossible. `LIVE_ORDER_ALLOWED` is a constant false,
 * not a client flag. API `can_trade` is not an input and cannot authorize.
 * Unknown snapshot fields reject. Paper mode uses the same checks so the
 * simulator cannot skip them.
 */
export const LIVE_ORDER_ALLOWED = false as const;

export type RiskMode = "paper" | "live";

export type RiskSnapshot = {
  positionNotional: number | null;
  maxPositionNotional: number | null;
  orderNotional: number | null;
  maxOrderNotional: number | null;
  availableBalance: number | null;
  /** Fraction of day-start equity already lost. Positive means a loss. */
  dailyLoss: number | null;
  maxDailyLoss: number | null;
  /** Peak-to-current drawdown fraction. */
  drawdown: number | null;
  maxDrawdown: number | null;
  marketDataAgeMs: number | null;
  maxMarketDataAgeMs: number | null;
  duplicate: boolean | null;
  systemHalted: boolean | null;
  gatesPassed: boolean | null;
  ownerAuthorized: boolean | null;
};

export type RiskDecision = {
  allowed: boolean;
  reasons: string[];
};

function finite(value: number | null): value is number {
  return value != null && Number.isFinite(value);
}

export function authorizeExecution(
  snapshot: RiskSnapshot,
  mode: RiskMode,
  intent: "increase" | "reduce" = "increase",
): RiskDecision {
  const reasons: string[] = [];
  const reducing = intent === "reduce";

  if (!finite(snapshot.orderNotional) || snapshot.orderNotional < 0) {
    reasons.push("order size is unknown");
  }
  if (!finite(snapshot.maxOrderNotional) || snapshot.maxOrderNotional < 0) {
    reasons.push("maximum order size is unknown");
  } else if (finite(snapshot.orderNotional) && snapshot.orderNotional > snapshot.maxOrderNotional + 1e-9) {
    reasons.push("order exceeds maximum size");
  }

  if (!reducing) {
    if (!finite(snapshot.positionNotional) || snapshot.positionNotional < 0) {
      reasons.push("position exposure is unknown");
    }
    if (!finite(snapshot.maxPositionNotional) || snapshot.maxPositionNotional < 0) {
      reasons.push("maximum position is unknown");
    } else if (
      finite(snapshot.positionNotional) &&
      finite(snapshot.orderNotional) &&
      snapshot.positionNotional + snapshot.orderNotional > snapshot.maxPositionNotional + 1e-9
    ) {
      reasons.push("order exceeds position exposure");
    }

    if (!finite(snapshot.availableBalance) || snapshot.availableBalance < 0) {
      reasons.push("available balance is unknown");
    } else if (finite(snapshot.orderNotional) && snapshot.orderNotional > snapshot.availableBalance + 1e-9) {
      reasons.push("insufficient balance");
    }

    if (!finite(snapshot.dailyLoss)) reasons.push("daily loss is unknown");
    else if (!finite(snapshot.maxDailyLoss)) reasons.push("daily loss limit is unknown");
    else if (snapshot.dailyLoss >= snapshot.maxDailyLoss) reasons.push("daily loss breach");

    if (!finite(snapshot.drawdown)) reasons.push("drawdown is unknown");
    else if (!finite(snapshot.maxDrawdown)) reasons.push("drawdown limit is unknown");
    else if (snapshot.drawdown >= snapshot.maxDrawdown) reasons.push("drawdown breach");

    if (snapshot.systemHalted == null) reasons.push("halt state is unknown");
    else if (snapshot.systemHalted) reasons.push("system halt");
  } else if (snapshot.systemHalted == null) {
    reasons.push("halt state is unknown");
  }

  if (!finite(snapshot.marketDataAgeMs) || snapshot.marketDataAgeMs < 0) {
    reasons.push("market data freshness is unknown");
  } else if (!finite(snapshot.maxMarketDataAgeMs)) {
    reasons.push("market data age limit is unknown");
  } else if (snapshot.marketDataAgeMs > snapshot.maxMarketDataAgeMs) {
    reasons.push("stale market data");
  }

  if (snapshot.duplicate == null) reasons.push("duplicate status is unknown");
  else if (snapshot.duplicate) reasons.push("duplicate execution");

  if (snapshot.gatesPassed == null || snapshot.ownerAuthorized == null) {
    reasons.push("authorization state is unknown");
  } else if (mode === "live" && (snapshot.gatesPassed !== true || snapshot.ownerAuthorized !== true)) {
    reasons.push("acceptance gates have not passed or owner has not authorized");
  }

  if (mode === "live") {
    if (!LIVE_ORDER_ALLOWED) reasons.push("LIVE_ORDER_ALLOWED is false");
    return { allowed: false, reasons };
  }

  return { allowed: reasons.length === 0, reasons };
}

/** Healthy paper snapshot. Live mode still rejects this. */
export function healthyPaperSnapshot(patch: Partial<RiskSnapshot> = {}): RiskSnapshot {
  return {
    positionNotional: 0,
    maxPositionNotional: 250,
    orderNotional: 25,
    maxOrderNotional: 250,
    availableBalance: 1000,
    dailyLoss: 0,
    maxDailyLoss: 0.02,
    drawdown: 0,
    maxDrawdown: 0.05,
    marketDataAgeMs: 0,
    maxMarketDataAgeMs: 120_000,
    duplicate: false,
    systemHalted: false,
    gatesPassed: false,
    ownerAuthorized: false,
    ...patch,
  };
}
