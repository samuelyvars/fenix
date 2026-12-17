// Aggregates over activities for the Strain and Plan screens: totals, weeks, intensity, records.

import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activity, activityMetrics, vo2max } from "../db/schema.ts";
import { addDays, minDate } from "../sync/dates.ts";
import { loadSeries, type LoadDay } from "./load.ts";
import { BEST_EFFORT_DISTANCES } from "./track.ts";

export type ActivityMetrics = typeof activityMetrics.$inferSelect;
export type ActivityStats = typeof activity.$inferSelect & { metrics: ActivityMetrics | null };

/** Activities with their computed metrics, oldest first (all of them without dates). */
export async function loadActivityStats(db: Db, start?: string, end?: string): Promise<ActivityStats[]> {
  const where = [start ? gte(activity.date, start) : undefined, end ? lte(activity.date, end) : undefined].filter((w) => w !== undefined);
  const inRange = where.length ? and(...where) : undefined;
  // Two queries, not a join: both tables have a gap_speed column (see db/driver.ts).
  const [acts, metrics] = await Promise.all([
    db.select().from(activity).where(inRange).orderBy(asc(activity.startAt)),
    db.select().from(activityMetrics).where(inRange && inArray(activityMetrics.activityId, db.select({ id: activity.id }).from(activity).where(inRange))),
  ]);
  const byId = new Map(metrics.map((m) => [m.activityId, m]));
  return acts.map((a) => ({ ...a, metrics: byId.get(a.id) ?? null }));
}

/**
 * Training load of each day from `start` to `end`. Fitness and fatigue build up from the first activity,
 * so every activity is read, but only its date and load: light, however long the history.
 */
export async function loadDays(db: Db, start: string, end: string): Promise<LoadDay[]> {
  const acts = await db.select({ date: activity.date, load: activity.trainingLoad }).from(activity).where(lte(activity.date, end));
  const first = acts.reduce((m, a) => minDate(m, a.date), start);
  return loadSeries(acts, first, end).filter((d) => d.date >= start);
}

export const isRun = (a: { sport: string }) => a.sport !== "other";

export type Totals = {
  count: number;
  runs: number;
  distanceM: number;
  ascentM: number;
  /** Moving time, s. */
  timeS: number;
  load: number;
  /** Running only: km + elevation gain / 100 (a 10 km run with 500 m of climbing = 15 effort-km). */
  effortKm: number;
};

export function totals(acts: ActivityStats[]): Totals {
  const t: Totals = { count: 0, runs: 0, distanceM: 0, ascentM: 0, timeS: 0, load: 0, effortKm: 0 };
  for (const a of acts) {
    t.count++;
    t.distanceM += a.distanceM ?? 0;
    t.ascentM += a.elevationGainM ?? 0;
    t.timeS += a.movingS ?? a.durationS ?? 0;
    t.load += a.trainingLoad ?? 0;
    if (isRun(a)) {
      t.runs++;
      t.effortKm += (a.distanceM ?? 0) / 1000 + (a.elevationGainM ?? 0) / 100;
    }
  }
  return t;
}

/** Monday of the week of `date`. */
export function weekStart(date: string) {
  return addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** One entry per week (Monday start) from the week of `start` to the week of `end`, empty weeks included. */
export function weeks(acts: ActivityStats[], start: string, end: string) {
  const out: { start: string; acts: ActivityStats[] }[] = [];
  for (let w = weekStart(start); w <= end; w = addDays(w, 7)) out.push({ start: w, acts: [] });
  const index = new Map(out.map((w, i) => [w.start, i]));
  for (const a of acts) {
    const i = index.get(weekStart(a.date));
    if (i !== undefined) out[i]!.acts.push(a);
  }
  return out;
}

/** Time (s) in easy (zones 1-2), moderate (zone 3) and hard (zones 4-5) heart rate. */
export function intensity(acts: { hrZonesS: string | null }[]) {
  const out = { easy: 0, moderate: 0, hard: 0 };
  for (const a of acts) {
    if (!a.hrZonesS) continue;
    const z = JSON.parse(a.hrZonesS) as number[];
    out.easy += (z[0] ?? 0) + (z[1] ?? 0);
    out.moderate += z[2] ?? 0;
    out.hard += (z[3] ?? 0) + (z[4] ?? 0);
  }
  return out;
}

export type Record_ = { value: number; activity: ActivityStats };

/**
 * Personal bests. Road: fastest times over the classic distances (trail times would only add noise).
 * Trail: longest, most climbing, fastest climbing (≥ 10 min on slopes) and descending (≥ 5 min).
 */
export function records(acts: ActivityStats[]) {
  const efforts = new Map<number, Record_>();
  let longest: Record_ | null = null, mostAscent: Record_ | null = null, bestClimb: Record_ | null = null, bestDescent: Record_ | null = null;
  const better = (r: Record_ | null, v: number | null | undefined, a: ActivityStats, lower = false) =>
    v == null ? r : !r || (lower ? v < r.value : v > r.value) ? { value: v, activity: a } : r;
  for (const a of acts) {
    if (a.sport === "road") {
      const be = a.metrics?.bestEfforts ? (JSON.parse(a.metrics.bestEfforts) as Record<string, number>) : {};
      for (const m of BEST_EFFORT_DISTANCES) {
        const s = be[String(m)];
        if (s != null && (!efforts.has(m) || s < efforts.get(m)!.value)) efforts.set(m, { value: s, activity: a });
      }
    }
    if (a.sport !== "trail") continue;
    longest = better(longest, a.distanceM, a);
    mostAscent = better(mostAscent, a.elevationGainM, a);
    if ((a.metrics?.climbS ?? 0) >= 600) bestClimb = better(bestClimb, a.metrics?.climbVam, a);
    bestDescent = better(bestDescent, a.metrics?.descentSpeed, a);
  }
  return { efforts, longest, mostAscent, bestClimb, bestDescent };
}

/** Speed per heartbeat (m per beat): grade-adjusted speed (Garmin's) ÷ average heart rate. Higher = fitter. */
export function efficiency(a: ActivityStats): number | null {
  const v = a.gapSpeed ?? a.avgSpeed;
  return v != null && a.avgHr ? (v * 60) / a.avgHr : null;
}

/** Steady runs (Garmin's main training effect), where drift and efficiency mean something: not intervals. */
const STEADY_EFFECTS = new Set(["AEROBIC_BASE", "RECOVERY", "TEMPO"]);
export const isSteady = (a: ActivityStats) => STEADY_EFFECTS.has(a.effectLabel ?? "");

/** Garmin's running VO2 max estimates, oldest first. */
export async function vo2maxHistory(db: Db): Promise<{ date: string; value: number }[]> {
  return db.select({ date: vo2max.date, value: vo2max.value }).from(vo2max).where(eq(vo2max.sport, "running")).orderBy(asc(vo2max.date));
}
