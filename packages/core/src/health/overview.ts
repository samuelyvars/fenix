// The Health screen: the runner's markers over the last 7 days against their normal range, sleep debt
// and regularity, stress, VO2 max, and what moves their HRV, from their own nights.

import type { Db } from "../db/driver.ts";
import { loadDays, vo2maxHistory } from "../metrics/summary.ts";
import { strain } from "../metrics/strain.ts";
import { DEFAULT_NEED_MIN } from "../readiness/score.ts";
import { addDays } from "../sync/dates.ts";
import { loadHealthDays, type HealthDay } from "./days.ts";
import { RANGE_DAYS, normalRange, percentile, statusOf, type NormalRange, type Status } from "./range.ts";
import { clockLabel, clockMinutes, mean, rollingMean, type Maybe } from "./stats.ts";

/** Days the markers' recent value averages. */
export const MARKER_DAYS = 7;

export const MARKERS = {
  hrv: { label: "HRV", unit: "ms", digits: 0, better: "up", margin: 0.05, pick: (d: HealthDay) => d.hrv?.lastNightAvg },
  restingHr: { label: "Resting HR", unit: "bpm", digits: 0, better: "down", margin: 0.02, pick: (d: HealthDay) => d.restingHr },
  // A breathing rate up at night is one of the first signs of an illness.
  respiration: { label: "Breathing", unit: "/min", digits: 1, better: "down", margin: 0.02, pick: (d: HealthDay) => d.sleep?.respirationAvg },
  asleep: { label: "Sleep", unit: "h", digits: 1, better: "up", margin: 0.03, pick: (d: HealthDay) => (d.sleep ? d.sleep.sleepS / 3600 : null) },
  stress: { label: "Stress", unit: "", digits: 0, better: "down", margin: 0.05, pick: (d: HealthDay) => (d.fullDay ? d.daily?.stressAvg : null) },
  steps: { label: "Steps", unit: "", digits: 0, better: "up", margin: 0.1, pick: (d: HealthDay) => d.daily?.steps },
} as const satisfies Record<string, { label: string; unit: string; digits: number; better: "up" | "down"; margin: number; pick: (d: HealthDay) => Maybe }>;
export type MarkerId = keyof typeof MARKERS;

export type HealthMarker = {
  id: MarkerId;
  /** Average of the readings of the last MARKER_DAYS days, and how many there were. */
  recent: number | null;
  recentCount: number;
  /** Normal range of the readings before those days. */
  range: NormalRange | null;
  status: Status | null;
  /** Outside the range in the direction that matters ("bad"), the other way ("good"), or inside. */
  tone: "good" | "bad" | "neutral";
  /** Daily readings over the period shown, and their 7-day average. */
  daily: (number | null)[];
  smooth: (number | null)[];
};

export type SleepHabits = {
  /** Need minus time asleep, summed over the nights recorded in the last 7 days (negative: slept more). */
  debtMin: number | null;
  nights: number;
  /** Usual bedtime and wake-up ("HH:MM") and how far a night strays from them on average (minutes), over the last 14 nights recorded within 60 days. */
  bed: { usual: string; spreadMin: number } | null;
  wake: { usual: string; spreadMin: number } | null;
};

export type StressSplit = { restMin: number; lowMin: number; mediumMin: number; highMin: number; days: number };

/** Next-morning HRV on nights after a condition, against the other nights, in % of the usual HRV. */
export type Lever = { label: string; effectPct: number; nights: number; others: number };
/** Nights needed on each side for a lever to show. */
export const MIN_LEVER_NIGHTS = 5;

export type HealthOverview = {
  /** Period the charts show. */
  dates: string[];
  /** Nights recorded in the period. */
  nights: number;
  markers: HealthMarker[];
  sleep: SleepHabits;
  stress: StressSplit | null;
  vo2max: { value: number; date: string; change12w: number | null } | null;
  /** Strongest first; nights with HRV over the last year. */
  levers: Lever[];
  hrvNights: number;
};

const BED_PIVOT = 18; // bedtimes either side of midnight compare (stats.ts)
const WAKE_PIVOT = 0;

export async function loadHealthOverview(db: Db, today: string, days: number): Promise<HealthOverview> {
  const start = addDays(today, -(days - 1));
  const from = addDays(today, -Math.max(days, RANGE_DAYS + MARKER_DAYS));
  const [health, loads, vo2] = await Promise.all([loadHealthDays(db, from, today), loadDays(db, addDays(from, -1), today), vo2maxHistory(db)]);
  return overviewOf(health, loads, vo2, start, today);
}

/** The overview from loaded days (pure, for tests). `health` must reach back a year before `start` for the ranges. */
export function overviewOf(health: HealthDay[], loads: { date: string; load: number }[], vo2: { date: string; value: number }[], start: string, today: string): HealthOverview {
  const recentFrom = addDays(today, -(MARKER_DAYS - 1));
  const shown = health.filter((d) => d.date >= start);
  const before = health.filter((d) => d.date < recentFrom);
  const recentDays = health.filter((d) => d.date >= recentFrom);

  const markers = (Object.keys(MARKERS) as MarkerId[]).map((id): HealthMarker => {
    const m = MARKERS[id];
    const recentValues = recentDays.map(m.pick).filter((v): v is number => v != null);
    const recent = mean(recentValues);
    const range = normalRange(before.map(m.pick), m.margin);
    const status = recent != null && range ? statusOf(recent, range) : null;
    const tone = !status || status === "usual" ? "neutral" : (status === "high") === (m.better === "up") ? "good" : "bad";
    const daily = shown.map((d) => m.pick(d) ?? null);
    return { id, recent, recentCount: recentValues.length, range, status, tone, daily, smooth: rollingMean(daily, MARKER_DAYS, 2) };
  });

  const v = vo2.at(-1);
  const v12 = [...vo2].reverse().find((x) => x.date <= addDays(today, -84));
  return {
    dates: shown.map((d) => d.date),
    nights: shown.filter((d) => d.sleep).length,
    markers,
    sleep: sleepHabits(health, today),
    stress: stressSplit(recentDays),
    vo2max: v ? { value: v.value, date: v.date, change12w: v12 ? v.value - v12.value : null } : null,
    ...levers(health.filter((d) => d.date > addDays(today, -RANGE_DAYS)), new Map(loads.map((l) => [l.date, l.load]))),
  };
}

/** Sleep debt over the last 7 days and usual bed and wake times, from days reaching 60 days back. */
export function sleepHabits(health: HealthDay[], today: string): SleepHabits {
  const week = health.filter((d) => d.sleep && d.date > addDays(today, -MARKER_DAYS));
  const debt = week.map((d) => (d.sleep!.needMin ?? DEFAULT_NEED_MIN) - d.sleep!.sleepS / 60);
  const lately = health.filter((d) => d.sleep && d.date > addDays(today, -60)).slice(-14);
  const habit = (pick: (d: HealthDay) => string | null, pivot: number) => {
    const t = lately.map((d) => clockMinutes(pick(d), pivot)).filter((m): m is number => m != null);
    if (t.length < 4) return null;
    const usual = percentile([...t].sort((a, b) => a - b), 0.5);
    return { usual: clockLabel(usual, pivot), spreadMin: Math.round(mean(t.map((m) => Math.abs(m - usual)))!) };
  };
  return {
    debtMin: week.length ? Math.round(debt.reduce((a, b) => a + b, 0)) : null,
    nights: week.length,
    bed: habit((d) => d.sleep!.startLocal, BED_PIVOT),
    wake: habit((d) => d.sleep!.endLocal, WAKE_PIVOT),
  };
}

function stressSplit(days: HealthDay[]): StressSplit | null {
  const full = days.filter((d) => d.fullDay && d.daily);
  if (!full.length) return null;
  const sum = (pick: (d: NonNullable<HealthDay["daily"]>) => number | null) => full.reduce((a, d) => a + (pick(d.daily!) ?? 0), 0);
  return { restMin: sum((d) => d.stressRestMin), lowMin: sum((d) => d.stressLowMin), mediumMin: sum((d) => d.stressMediumMin), highMin: sum((d) => d.stressHighMin), days: full.length };
}

/** What comes with a better or worse HRV the next morning, from the runner's own nights. */
function levers(year: HealthDay[], load: Map<string, number>): { levers: Lever[]; hrvNights: number } {
  const byDate = new Map(year.map((d) => [d.date, d]));
  const nights = year.filter((d) => d.hrv?.lastNightAvg != null);
  const usualHrv = mean(nights.map((d) => d.hrv!.lastNightAvg));
  const stresses = year.filter((d) => d.fullDay).map((d) => d.daily?.stressAvg).filter((v): v is number => v != null);
  const usualStress = stresses.length ? percentile([...stresses].sort((a, b) => a - b), 0.5) : null;
  if (!usualHrv) return { levers: [], hrvNights: nights.length };

  const conditions: [label: string, test: (d: HealthDay, before: HealthDay | undefined, loadBefore: number) => boolean | null][] = [
    ["In bed before 23:00", (d) => (d.sleep?.startLocal ? clockMinutes(d.sleep.startLocal, BED_PIVOT)! < (23 - BED_PIVOT) * 60 : null)],
    ["Slept your full need", (d) => (d.sleep ? d.sleep.sleepS / 60 >= (d.sleep.needMin ?? DEFAULT_NEED_MIN) : null)],
    ["Hard training the day before", (_d, _b, l) => strain(l) >= 12],
    ["Rest day before", (_d, _b, l) => l === 0],
    ["More stress than usual the day before", (_d, b) => (usualStress != null && b?.fullDay && b.daily?.stressAvg != null ? b.daily.stressAvg > usualStress : null)],
  ];
  const out: Lever[] = [];
  for (const [label, test] of conditions) {
    const yes: number[] = [];
    const no: number[] = [];
    for (const d of nights) {
      const prev = addDays(d.date, -1);
      const r = test(d, byDate.get(prev), load.get(prev) ?? 0);
      if (r != null) (r ? yes : no).push(d.hrv!.lastNightAvg! / usualHrv - 1);
    }
    if (yes.length >= MIN_LEVER_NIGHTS && no.length >= MIN_LEVER_NIGHTS)
      out.push({ label, effectPct: Math.round((mean(yes)! - mean(no)!) * 100), nights: yes.length, others: no.length });
  }
  return { levers: out.sort((a, b) => Math.abs(b.effectPct) - Math.abs(a.effectPct)), hrvNights: nights.length };
}
