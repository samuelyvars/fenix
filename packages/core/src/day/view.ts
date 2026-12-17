// One calendar day with everything the screens show about it: recovery, sleep, strain, plan,
// and how each measure compares with the runner's normal range (health/range.ts).

import type { Db } from "../db/driver.ts";
import { listActivities, type Activity } from "../activities/queries.ts";
import { heartRateOn, lastNight, loadHealthDays, type HealthDay, type HeartRateDay, type Sleep } from "../health/days.ts";
import { RANGE_DAYS, normalRange, statusOf } from "../health/range.ts";
import type { Maybe } from "../health/stats.ts";
import type { LoadDay } from "../metrics/load.ts";
import { strain, strainTarget } from "../metrics/strain.ts";
import { intensity } from "../metrics/summary.ts";
import { matchPlan, type SessionResult } from "../plan/match.ts";
import { listPlanned } from "../plan/queries.ts";
import { messagesOn, type DayMessages } from "../insights/messages.ts";
import { loadReadiness } from "../readiness/queries.ts";
import { DEFAULT_NEED_MIN, type Readiness } from "../readiness/score.ts";
import { addDays } from "../sync/dates.ts";

/** Days of training compared with: training volume changes with the block, a year back would say little. */
export const TRAINING_COMPARE_DAYS = 30;

export type Trend = {
  value: number;
  /** The runner's usual value (median) and normal range: 8 readings out of 10 fall in it. */
  usual: number;
  low: number;
  high: number;
  /** Outside the range, up or down; "same" inside it. */
  direction: "up" | "down" | "same";
  /** "neutral" when neither way is better (training volume) or inside the range. */
  tone: "good" | "bad" | "neutral";
};

/** A value against the normal range of the earlier readings (oldest first); null without enough of them. `margin`: see normalRange. */
export function trend(value: Maybe, earlier: Maybe[], better: "up" | "down" | null, margin = 0.05): Trend | null {
  const r = value == null ? null : normalRange(earlier, margin);
  if (value == null || !r) return null;
  const s = statusOf(value, r);
  const direction = s === "high" ? "up" : s === "low" ? "down" : "same";
  const tone = direction === "same" || better == null ? "neutral" : direction === better ? "good" : "bad";
  return { value, usual: r.usual, low: r.low, high: r.high, direction, tone };
}

export type SleepFigures = {
  /** Time asleep against the need, 0-100. */
  performance: number;
  needMin: number;
  /** Time asleep against time in bed, 0-100; null without the time awake. */
  efficiency: number | null;
};

export function sleepFigures(s: Sleep): SleepFigures {
  const needMin = s.needMin ?? DEFAULT_NEED_MIN;
  const inBed = s.awakeS == null ? null : s.sleepS + s.awakeS;
  return {
    performance: Math.min(100, Math.round((s.sleepS / 60 / needMin) * 100)),
    needMin,
    efficiency: inBed ? Math.round((s.sleepS / inBed) * 100) : null,
  };
}

/** What a day's activities add up to. */
export type Effort = { strain: number; load: number; lowZonesS: number; highZonesS: number; ascentM: number };

export function effortOf(acts: Activity[]): Effort {
  const zones = intensity(acts);
  const load = acts.reduce((sum, a) => sum + (a.trainingLoad ?? 0), 0);
  return {
    strain: strain(load),
    load,
    lowZonesS: zones.easy + zones.moderate,
    highZonesS: zones.hard,
    ascentM: acts.reduce((sum, a) => sum + (a.elevationGainM ?? 0), 0),
  };
}

export type DayView = {
  date: string;
  health: HealthDay;
  sleep: SleepFigures | null;
  /** Most recent recorded night, this one included. */
  lastNight: Sleep | null;
  recovery: Readiness;
  /** Heart rate through the day, null if the watch was not worn. */
  heartRate: HeartRateDay | null;
  load: LoadDay | undefined;
  /** Messages Claude wrote about the day, when it did (insights/). */
  messages: DayMessages;
  activities: Activity[];
  plan: SessionResult[];
  effort: Effort;
  strainTarget: [low: number, high: number] | null;
  trends: Record<
    "hrv" | "restingHr" | "respiration" | "stress" | "asleep" | "sleepPerformance" | "sleepScore" | "efficiency" | "lowZones" | "highZones" | "load" | "ascent" | "steps",
    Trend | null
  >;
  /** The 7 days up to this one. */
  week: { date: string; recovery: number | null; partial: boolean; strain: number; /** Sleep against the need, 0-100. */ sleep: number | null }[];
};

export async function loadDay(db: Db, date: string, today: string): Promise<DayView> {
  const start = addDays(date, -TRAINING_COMPARE_DAYS);
  const [health, ready, acts, night, planned, heartRate, messages] = await Promise.all([
    loadHealthDays(db, addDays(date, -RANGE_DAYS), date),
    loadReadiness(db, start, date),
    listActivities(db, start, date),
    lastNight(db, date),
    listPlanned(db, date, date),
    heartRateOn(db, date),
    messagesOn(db, date),
  ]);
  const day = health.at(-1)!;
  const recovery = ready.days.at(-1)!;
  const load = ready.load.at(-1);
  const activities = acts.filter((a) => a.date === date).reverse();
  const effort = effortOf(activities);
  const sleep = day.sleep ? sleepFigures(day.sleep) : null;

  const nights = new Map(health.map((d) => [d.date, d.sleep]));
  const sleepOn = (d: string) => {
    const n = nights.get(d);
    return n ? sleepFigures(n).performance : null;
  };
  const before = health.slice(0, -1);
  const past = (pick: (d: HealthDay) => Maybe) => before.map(pick);
  const pastSleep = (pick: (s: Sleep) => Maybe) => before.map((d) => (d.sleep ? pick(d.sleep) : null));
  // Training is compared with training days: rest days would make every session look big.
  const trainingDays = [...new Set(acts.map((a) => a.date))].filter((d) => d < date);
  const pastEffort = trainingDays.map((d) => effortOf(acts.filter((a) => a.date === d)));
  const trained = activities.length > 0;
  const volume = (pick: (e: Effort) => number) => (trained ? trend(pick(effort), pastEffort.map(pick), null, 0.1) : null);

  return {
    date,
    health: day,
    sleep,
    lastNight: night,
    recovery,
    heartRate,
    load,
    messages,
    activities,
    plan: matchPlan(planned, activities, today).results,
    effort,
    strainTarget: strainTarget(recovery.score),
    trends: {
      hrv: trend(day.hrv?.lastNightAvg, past((d) => d.hrv?.lastNightAvg), "up"),
      restingHr: trend(day.restingHr, past((d) => d.restingHr), "down", 0.02),
      // Breathing up at night is one of the first signs of an illness.
      respiration: trend(day.sleep?.respirationAvg, pastSleep((s) => s.respirationAvg), "down", 0.02),
      stress: trend(day.fullDay ? day.daily?.stressAvg : null, past((d) => (d.fullDay ? d.daily?.stressAvg : null)), "down"),
      asleep: trend(day.sleep?.sleepS, pastSleep((s) => s.sleepS), "up"),
      sleepPerformance: trend(sleep?.performance, pastSleep((s) => sleepFigures(s).performance), "up"),
      sleepScore: trend(day.sleep?.score, pastSleep((s) => s.score), "up"),
      efficiency: trend(sleep?.efficiency, pastSleep((s) => sleepFigures(s).efficiency), "up", 0.02),
      lowZones: volume((e) => e.lowZonesS),
      highZones: volume((e) => e.highZonesS),
      load: volume((e) => e.load),
      ascent: volume((e) => e.ascentM),
      steps: trend(day.daily?.steps, past((d) => d.daily?.steps), null, 0.1),
    },
    week: ready.days.slice(-7).map((r, i) => ({
      date: r.date,
      recovery: r.score,
      partial: !r.night,
      strain: strain(ready.load.slice(-7)[i]?.load ?? 0),
      sleep: sleepOn(r.date),
    })),
  };
}
