// Readiness from the database: one day (with its advice) or a series of days.

import { and, desc, isNotNull, lte } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activity, sleep } from "../db/schema.ts";
import { loadHealthDays } from "../health/days.ts";
import { clockMinutes } from "../health/stats.ts";
import { loadSeries, type LoadDay } from "../metrics/load.ts";
import { addDays, daysBetween, minDate } from "../sync/dates.ts";
import { dailyAdvice, WAKE_PIVOT, type Advice } from "./advice.ts";
import { BASELINE_DAYS, DEFAULT_NEED_MIN, readiness, type Readiness } from "./score.ts";

/** Recorded nights behind the usual wake-up time. */
const WAKE_NIGHTS = 30;

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : null;
};

/** Readiness of each day from `start` to `end`, with the load days of the same dates. */
export async function loadReadiness(db: Db, start: string, end: string): Promise<{ days: Readiness[]; load: LoadDay[] }> {
  const [health, acts] = await Promise.all([
    loadHealthDays(db, addDays(start, -BASELINE_DAYS), end),
    db.select({ date: activity.date, load: activity.trainingLoad }).from(activity),
  ]);
  const first = acts.reduce((m, a) => minDate(m, a.date), start);
  const load = loadSeries(acts, first, end).filter((l) => l.date >= start);
  const byDate = new Map(load.map((l) => [l.date, l]));
  const days: Readiness[] = [];
  // health holds one entry per day from start − BASELINE_DAYS: each day only needs its own window.
  for (let d = start, i = BASELINE_DAYS; d <= end; d = addDays(d, 1), i++)
    days.push(readiness(d, health.slice(i - BASELINE_DAYS, i + 1), byDate.get(d)));
  return { days, load };
}

/** Advice for the morning of `date`, from its readiness and load. */
export async function adviceOf(db: Db, date: string, r: Readiness, load: LoadDay | undefined): Promise<Advice[]> {
  const [nights, lastAct] = await Promise.all([
    db.select({ end: sleep.endLocal, need: sleep.needMin }).from(sleep)
      .where(and(isNotNull(sleep.endLocal), lte(sleep.date, date))).orderBy(desc(sleep.date)).limit(WAKE_NIGHTS),
    db.select({ date: activity.date }).from(activity).where(lte(activity.date, date)).orderBy(desc(activity.date)).limit(1),
  ]);
  const wakes = nights.map((n) => clockMinutes(n.end, WAKE_PIVOT)).filter((m): m is number => m !== null);
  return dailyAdvice({
    readiness: r,
    load,
    daysSinceTraining: lastAct[0] ? daysBetween(lastAct[0].date, date) : null,
    usualWake: median(wakes),
    needMin: nights.find((n) => n.need != null)?.need ?? DEFAULT_NEED_MIN,
  });
}

/** Today's readiness and advice. */
export async function loadTodayReadiness(db: Db, today: string): Promise<{ readiness: Readiness; load: LoadDay | undefined; advice: Advice[] }> {
  const { days, load } = await loadReadiness(db, today, today);
  const r = days[0]!;
  const todayLoad = load.at(-1);
  return { readiness: r, load: todayLoad, advice: await adviceOf(db, today, r, todayLoad) };
}
