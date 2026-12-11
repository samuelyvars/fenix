// Health data assembled per calendar day, with the reliability rules of step 3.
//
// A watch worn only for workouts skews some values:
// - Resting HR reads far too high without a recorded night: kept only with one.
// - Stress and Body Battery describe the day only if the watch was worn most of it:
//   kept from FULL_DAY_WEAR_MIN minutes of wear.

import { and, asc, desc, eq, gte, isNotNull, lte } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { bodyBattery, dailySummary, hrv, sleep } from "../db/schema.ts";
import { addDays } from "../sync/dates.ts";

export type DailySummary = typeof dailySummary.$inferSelect;
export type Sleep = typeof sleep.$inferSelect;
export type Hrv = typeof hrv.$inferSelect;

/** Wear needed for stress and Body Battery to describe the day: 12 h. */
export const FULL_DAY_WEAR_MIN = 720;

export type HealthDay = {
  date: string;
  daily: DailySummary | null;
  /** Night ending on the morning of `date`. */
  sleep: Sleep | null;
  hrv: Hrv | null;
  /** Minutes with a heart-rate based reading (stress categories), a proxy for wear time. */
  wornMin: number | null;
  /** Resting HR, only when the night was recorded (otherwise skewed). */
  restingHr: number | null;
  /** True when the watch was worn long enough for stress and Body Battery. */
  fullDay: boolean;
};

/** Minutes the watch was worn, estimated from the stress categories of the day. */
export function wornMinutes(d: DailySummary | null): number | null {
  if (!d) return null;
  const parts = [d.stressRestMin, d.stressLowMin, d.stressMediumMin, d.stressHighMin, d.stressActivityMin];
  return parts.every((p) => p === null) ? null : parts.reduce<number>((a, b) => a + (b ?? 0), 0);
}

export function toHealthDay(date: string, daily: DailySummary | null, night: Sleep | null, h: Hrv | null): HealthDay {
  const wornMin = wornMinutes(daily);
  return {
    date,
    daily,
    sleep: night,
    hrv: h,
    wornMin,
    restingHr: night ? (daily?.hrResting ?? null) : null,
    fullDay: (wornMin ?? 0) >= FULL_DAY_WEAR_MIN,
  };
}

/** One entry per calendar day from start to end (inclusive), days without data included. */
export async function loadHealthDays(db: Db, start: string, end: string): Promise<HealthDay[]> {
  const [d, s, h] = await Promise.all([
    db.select().from(dailySummary).where(and(gte(dailySummary.date, start), lte(dailySummary.date, end))),
    db.select().from(sleep).where(and(gte(sleep.date, start), lte(sleep.date, end))),
    db.select().from(hrv).where(and(gte(hrv.date, start), lte(hrv.date, end))),
  ]);
  const byDate = <T extends { date: string }>(rows: T[]) => new Map(rows.map((r) => [r.date, r]));
  const [dm, sm, hm] = [byDate(d), byDate(s), byDate(h)];
  const days: HealthDay[] = [];
  for (let date = start; date <= end; date = addDays(date, 1))
    days.push(toHealthDay(date, dm.get(date) ?? null, sm.get(date) ?? null, hm.get(date) ?? null));
  return days;
}

/** Most recent recorded night on or before `date`. */
export async function lastNight(db: Db, date: string): Promise<Sleep | null> {
  return (await db.select().from(sleep).where(lte(sleep.date, date)).orderBy(desc(sleep.date)).limit(1))[0] ?? null;
}

/** Most recent night with an HRV reading on or before `date`. */
export async function lastHrvReading(db: Db, date: string): Promise<Hrv | null> {
  const rows = await db.select().from(hrv).where(lte(hrv.date, date)).orderBy(desc(hrv.date)).limit(30);
  return rows.find((r) => r.lastNightAvg !== null) ?? null;
}

/** Body Battery samples ([epoch ms, level]) of one day, oldest first. */
export async function bodyBatterySamples(db: Db, date: string): Promise<[number, number][]> {
  const row = (await db.select().from(bodyBattery).where(eq(bodyBattery.date, date)))[0];
  return row ? (JSON.parse(row.samples) as [number, number][]).sort((a, b) => a[0] - b[0]) : [];
}

/** First day with data (history start), or null if the database is empty. */
export async function firstDataDay(db: Db): Promise<string | null> {
  return (await db.select({ d: dailySummary.date }).from(dailySummary).orderBy(asc(dailySummary.date)).limit(1))[0]?.d ?? null;
}

/** Reliable resting HR readings (days with a recorded night) on or before `until`, most recent first. */
export async function restingHrReadings(db: Db, until: string, limit: number): Promise<{ date: string; value: number }[]> {
  const rows = await db
    .select({ date: dailySummary.date, value: dailySummary.hrResting })
    .from(dailySummary)
    .innerJoin(sleep, eq(sleep.date, dailySummary.date))
    .where(and(lte(dailySummary.date, until), isNotNull(dailySummary.hrResting)))
    .orderBy(desc(dailySummary.date))
    .limit(limit);
  return rows as { date: string; value: number }[];
}
