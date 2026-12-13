// Race time estimates, at today's form. A race is measured in effort-km (km + climbing / 100).
// 1. Road form: the fastest road best effort (5 km or more) of the last 6 months, carried to the
//    race's effort-km with Riegel's formula, and adjusted by how VO2 max moved since that effort.
// 2. Trail: road form × the runner's trail factor, how much slower their trail runs of 2 h or more
//    were than their road form at the time (median of the last year).
// Checked against real races: within about 5 %.

import type { Db } from "../db/driver.ts";
import { loadActivityStats, vo2maxHistory, type ActivityStats } from "../metrics/summary.ts";
import { addDays } from "../sync/dates.ts";
import type { GoalRace } from "./queries.ts";

/** Riegel: time grows as distance ^ 1.06. */
export const RIEGEL = 1.06;
/** Road efforts that count: the last 6 months. */
export const FORM_DAYS = 182;
/** Shorter best efforts are left out: they carry badly to long races. */
export const MIN_EFFORT_M = 5000;
/** Trail runs that set the trail factor: 2 h or more, in the last year. */
export const TRAIL_DAYS = 365;
export const TRAIL_MIN_S = 2 * 3600;
/** Trail factor without such a run. */
export const DEFAULT_TRAIL_FACTOR = 1.15;

/** km + elevation gain / 100: 100 m of climbing costs about 1 km (ITRA's rule). */
export const effortKm = (distanceM: number, gainM: number | null | undefined) => distanceM / 1000 + (gainM ?? 0) / 100;

type Vo2 = { date: string; value: number }[];

export type RoadForm = {
  timeS: number;
  /** The best effort it comes from. */
  from: { activityId: number; date: string; distanceM: number; timeS: number };
  /** VO2 max on the day of that effort and now; null when unknown (no adjustment). */
  vo2max: { then: number; now: number } | null;
};

export type RaceEstimate = RoadForm & {
  /** Trail only: road form × this factor, set by `trailRuns` runs (0: the default). */
  trailFactor: number | null;
  trailRuns: number;
};

/** Latest value on or before `date` (history oldest first). */
function vo2On(history: Vo2, date: string): number | null {
  let v: number | null = null;
  for (const x of history) {
    if (x.date > date) break;
    v = x.value;
  }
  return v;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Fastest time over `km` effort-km from the road best efforts of the 6 months up to `day`, at the VO2 max of `day`. */
export function roadForm(acts: ActivityStats[], vo2: Vo2, day: string, km: number): RoadForm | null {
  const start = addDays(day, -FORM_DAYS);
  const now = vo2On(vo2, day);
  let best: RoadForm | null = null;
  for (const a of acts) {
    if (a.sport !== "road" || a.date < start || a.date > day || !a.metrics?.bestEfforts) continue;
    const then = vo2On(vo2, a.date);
    const vo2max = then && now ? { then, now } : null;
    for (const [m, s] of Object.entries(JSON.parse(a.metrics.bestEfforts) as Record<string, number>)) {
      const distanceM = Number(m);
      if (distanceM < MIN_EFFORT_M) continue;
      const timeS = s * (km / (distanceM / 1000)) ** RIEGEL * (vo2max ? vo2max.then / vo2max.now : 1);
      if (!best || timeS < best.timeS) best = { timeS, from: { activityId: a.id, date: a.date, distanceM, timeS: s }, vo2max };
    }
  }
  return best;
}

/** How much slower than their road form the runner's long trail runs of the last year were. */
export function trailFactor(acts: ActivityStats[], vo2: Vo2, day: string): { factor: number; runs: number } {
  const start = addDays(day, -TRAIL_DAYS);
  const ratios = acts.flatMap((a) => {
    if (a.sport !== "trail" || a.date < start || a.date > day || !a.distanceM || !a.durationS || a.durationS < TRAIL_MIN_S) return [];
    const road = roadForm(acts, vo2, a.date, effortKm(a.distanceM, a.elevationGainM));
    return road ? [a.durationS / road.timeS] : [];
  });
  return ratios.length ? { factor: median(ratios), runs: ratios.length } : { factor: DEFAULT_TRAIL_FACTOR, runs: 0 };
}

/** Finish time at today's form; null without a distance or a road best effort in the last 6 months. */
export function estimateRace(
  race: Pick<GoalRace, "sport" | "distanceM" | "elevationGainM">,
  acts: ActivityStats[],
  vo2: Vo2,
  today: string,
): RaceEstimate | null {
  if (!race.distanceM) return null;
  const road = roadForm(acts, vo2, today, effortKm(race.distanceM, race.elevationGainM));
  if (!road) return null;
  if (race.sport === "road") return { ...road, trailFactor: null, trailRuns: 0 };
  const trail = trailFactor(acts, vo2, today);
  return { ...road, timeS: road.timeS * trail.factor, trailFactor: trail.factor, trailRuns: trail.runs };
}

/** Estimates of the given races, by race id (races without one are left out). */
export async function raceEstimates(db: Db, races: GoalRace[], today: string): Promise<Map<number, RaceEstimate>> {
  if (!races.length) return new Map();
  const [acts, vo2] = await Promise.all([loadActivityStats(db, addDays(today, -(TRAIL_DAYS + FORM_DAYS)), today), vo2maxHistory(db)]);
  const out = new Map<number, RaceEstimate>();
  for (const r of races) {
    const e = estimateRace(r, acts, vo2, today);
    if (e) out.set(r.id, e);
  }
  return out;
}
