export const INCOME_TARGET_PER_MIN = 1;

export const BUILD_RUNGS = [
  { realized: 0, scale: 0.2 },
  { realized: 10, scale: 0.4 },
  { realized: 25, scale: 0.6 },
  { realized: 50, scale: 0.8 },
  { realized: 100, scale: 1 },
] as const;

export type BuildPlan = {
  scale: number;
  step: number;
  steps: number;
  nextRealized: number | null;
  progress: number;
  pace: number;
  target: number;
  met: boolean;
  realized: number;
};

export function buildScale(realizedNet: number): number {
  const net = Number.isFinite(realizedNet) ? realizedNet : 0;
  let scale: number = BUILD_RUNGS[0].scale;
  for (const rung of BUILD_RUNGS) {
    if (net >= rung.realized) scale = rung.scale;
  }
  return scale;
}

export function buildPlan(realizedNet: number, startedAtSec: number, nowSec: number): BuildPlan {
  const net = Number.isFinite(realizedNet) ? realizedNet : 0;
  let index = 0;
  for (let i = 0; i < BUILD_RUNGS.length; i++) {
    if (net >= BUILD_RUNGS[i].realized) index = i;
  }
  const current = BUILD_RUNGS[index]!;
  const next = BUILD_RUNGS[index + 1] ?? null;
  const span = next ? next.realized - current.realized : 1;
  const progress = next ? Math.min(1, Math.max(0, (net - current.realized) / span)) : 1;
  const minutes = Math.max(0, nowSec - startedAtSec) / 60;
  const pace = net > 0 && minutes > 0 ? net / minutes : 0;
  return {
    scale: current.scale,
    step: index + 1,
    steps: BUILD_RUNGS.length,
    nextRealized: next?.realized ?? null,
    progress,
    pace,
    target: INCOME_TARGET_PER_MIN,
    met: pace >= INCOME_TARGET_PER_MIN,
    realized: net,
  };
}
