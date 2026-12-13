// Health data assembled per calendar day, with its reliability rules.
//
// A watch worn only for workouts skews some values:
// - Resting HR reads far too high without a recorded night: kept only with one.
// - Stress and Body Battery describe the day only if the watch was worn most of it:
//   kept from FULL_DAY_WEAR_MIN minutes of wear.

import { and, asc, desc, eq, gte, isNotNull, lte } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { bodyBattery, dailySummary, heartRateDay, hrv, sleep } from "../db/schema.ts";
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

export type BodyBatteryDay = { date: string; /** [epoch ms, level 0-100], oldest first. */ samples: [number, number][] };

/** Body Battery through each day from start to end (inclusive); days without a level are left out. */
export async function listBodyBattery(db: Db, start: string, end: string): Promise<BodyBatteryDay[]> {
  const rows = await db.select().from(bodyBattery).where(and(gte(bodyBattery.date, start), lte(bodyBattery.date, end))).orderBy(asc(bodyBattery.date));
  return rows.map((r) => ({ date: r.date, samples: (JSON.parse(r.samples) as [number, number][]).sort((a, b) => a[0] - b[0]) }));
}

/** Two heart rate readings further apart than this: the watch was off in between. */
export const HR_GAP_MS = 10 * 60_000;

export type HeartRateDay = {
  date: string;
  minHr: number | null;
  maxHr: number | null;
  /** [epoch ms, bpm] every 2 minutes while the watch was worn, oldest first. */
  samples: [number, number][];
  /** Time worn, s: the gaps between readings, up to HR_GAP_MS. */
  wornS: number;
};

/** Heart rate through one day, null if the watch was not worn. */
export async function heartRateOn(db: Db, date: string): Promise<HeartRateDay | null> {
  const r = (await db.select().from(heartRateDay).where(eq(heartRateDay.date, date)))[0];
  if (!r) return null;
  const samples = (JSON.parse(r.samples) as [number, number][]).sort((a, b) => a[0] - b[0]);
  let wornMs = 0;
  for (let i = 1; i < samples.length; i++) {
    const gap = samples[i]![0] - samples[i - 1]![0];
    if (gap <= HR_GAP_MS) wornMs += gap;
  }
  return { date: r.date, minHr: r.minHr, maxHr: r.maxHr, samples, wornS: wornMs / 1000 };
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
