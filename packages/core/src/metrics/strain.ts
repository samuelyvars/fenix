// Strain of a day, 0 to 21: Garmin's training load of the day's activities on a scale that saturates,
// so each extra point costs more than the last. Only recorded activities count, not the rest of the day.

import { bandOf } from "../readiness/score.ts";

export const STRAIN_MAX = 21;
/** Load that gives 63 % of the scale: an ordinary session (load 100 to 200) reads 9 to 14, a race above 18. */
const STRAIN_LOAD = 180;

/** Strain of a day's training load, with one decimal. */
export const strain = (load: number) => Math.round(STRAIN_MAX * (1 - Math.exp(-Math.max(0, load) / STRAIN_LOAD)) * 10) / 10;

/** Strain range that suits a recovery score: hard when recovered, light when not. */
export function strainTarget(recovery: number | null): [low: number, high: number] | null {
  if (recovery == null) return null;
  return { high: [14, 18], medium: [8, 14], low: [0, 8] }[bandOf(recovery).key] as [number, number];
}

/** Where today's strain stands against its target, in plain words. */
export function strainAdvice(value: number, recovery: number | null): { title: string; text: string } | null {
  const target = strainTarget(recovery);
  if (!target) return null;
  const [lo, hi] = target;
  const aim = lo === 0 ? `stay under ${hi}` : `aim for ${lo} to ${hi}`;
  const text = `At ${recovery} % recovery, ${aim} today.`;
  if (value > hi) return { title: "Above your target", text: `${text} You are past it: the rest of the day is for recovery.` };
  if (value >= lo) return { title: lo === 0 ? "Within your limit" : "Target reached", text: `${text} Nothing more is needed.` };
  return { title: `${(lo - value).toFixed(1)} below your target`, text };
}
