// Daily readiness score (0-100), from what the watch measured, each signal against your own normal.
//
// Factors and weights (a missing factor is left out and the others are scaled up):
// - HRV last night (30): ln(rMSSD) vs the nights of the previous BASELINE_DAYS, as a z-score.
// - Sleep last night (25): duration vs Garmin's estimated need, averaged with Garmin's sleep score.
// - Resting HR (15): last night's value vs the usual one, in bpm.
// - Training load (20): form this morning (fitness − fatigue), lowered when the load ratio spikes.
// - Stress yesterday (10): average stress vs the usual one, only when the watch was worn ≥ 12 h.
// Without a recorded night the score rests on load (and stress): it is marked partial.

import type { HealthDay } from "../health/days.ts";
import { mean } from "../health/stats.ts";
import type { LoadDay } from "../metrics/load.ts";
import { formVerdict } from "../metrics/load.ts";
import { addDays } from "../sync/dates.ts";

/** Days of history behind each "usual" value. */
export const BASELINE_DAYS = 90;
/** Readings needed in those days for a usual value. */
export const MIN_BASELINE = { hrv: 7, rhr: 5, stress: 5 } as const;
/** Lowest score of the load factor. */
export const LOAD_FLOOR = 10;
/** Sleep need when Garmin gives none: 8 h. */
export const DEFAULT_NEED_MIN = 480;

export const FACTORS = [
  { key: "hrv", label: "HRV", weight: 30 },
  { key: "sleep", label: "Sleep", weight: 25 },
  { key: "rhr", label: "Resting HR", weight: 15 },
  { key: "load", label: "Training load", weight: 20 },
  { key: "stress", label: "Stress", weight: 10 },
] as const;
export type FactorKey = (typeof FACTORS)[number]["key"];

export type Factor = {
  key: FactorKey;
  label: string;
  weight: number;
  /** 0-100, null when it could not be measured. */
  score: number | null;
  /** What was measured, in plain words ("95 ms, usual 88 ms"). */
  detail: string;
};

export type Band = { key: "high" | "medium" | "low"; label: string; tone: "good" | "warn" | "bad" };

export type Readiness = {
  date: string;
  /** 0-100, null without any factor. */
  score: number | null;
  band: Band | null;
  factors: Factor[];
  /** Share of the full weight that was measured, 0-1. Below 1 the score is partial. */
  coverage: number;
  /** A night was recorded (sleep, HRV and resting HR can count). */
  night: boolean;
};

export function bandOf(score: number): Band {
  if (score >= 67) return { key: "high", label: "Ready", tone: "good" };
  if (score >= 34) return { key: "medium", label: "Moderate", tone: "warn" };
  return { key: "low", label: "Low", tone: "bad" };
}

const clamp = (v: number) => Math.max(0, Math.min(100, v));
const sd = (v: number[], m: number) => Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, v.length - 1));
const signed = (v: number, digits = 0) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(digits)}`;
const hm = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, "0")}`;

/** Values of the BASELINE_DAYS before `date` (the day itself excluded). */
function before<T>(days: HealthDay[], date: string, pick: (d: HealthDay) => T | null | undefined): T[] {
  const from = addDays(date, -BASELINE_DAYS);
  return days.filter((d) => d.date >= from && d.date < date).map(pick).filter((v): v is T => v != null);
}

export function hrvFactor(days: HealthDay[], day: HealthDay | undefined): Pick<Factor, "score" | "detail"> {
  const v = day?.hrv?.lastNightAvg;
  if (!v) return { score: null, detail: day?.sleep ? "No HRV reading last night" : "No night recorded" };
  const base = before(days, day.date, (d) => d.hrv?.lastNightAvg).filter((x) => x > 0);
  if (base.length < MIN_BASELINE.hrv)
    return { score: null, detail: `${v} ms · your usual needs ${MIN_BASELINE.hrv} nights in ${BASELINE_DAYS} days (${base.length} so far)` };
  const logs = base.map(Math.log);
  const m = mean(logs)!;
  // A floor on the spread: a few very similar nights must not turn 3 ms into an alarm.
  const z = (Math.log(v) - m) / Math.max(sd(logs, m), 0.05);
  const usual = Math.exp(m);
  return { score: clamp(70 + 25 * z), detail: `${v} ms, usual ${Math.round(usual)} ms (${signed(((v - usual) / usual) * 100)} %)` };
}

export function rhrFactor(days: HealthDay[], day: HealthDay | undefined): Pick<Factor, "score" | "detail"> {
  const v = day?.restingHr;
  if (v == null) return { score: null, detail: "Needs a recorded night" };
  const base = before(days, day!.date, (d) => d.restingHr);
  if (base.length < MIN_BASELINE.rhr)
    return { score: null, detail: `${v} bpm · your usual needs ${MIN_BASELINE.rhr} nights in ${BASELINE_DAYS} days (${base.length} so far)` };
  const usual = mean(base)!;
  const delta = v - usual;
  return { score: clamp(70 - 8 * delta), detail: `${v} bpm, usual ${Math.round(usual)} (${signed(delta)} bpm)` };
}

export function sleepFactor(day: HealthDay | undefined): Pick<Factor, "score" | "detail"> {
  const s = day?.sleep;
  if (!s) return { score: null, detail: "No night recorded" };
  const need = s.needMin ?? DEFAULT_NEED_MIN;
  const slept = s.sleepS / 60;
  const duration = clamp(((slept / need - 0.5) / 0.5) * 100);
  const score = s.score != null ? (duration + s.score) / 2 : duration;
  return { score, detail: `${hm(slept)} of ${hm(need)} needed${s.score != null ? ` · Garmin score ${s.score}` : ""}` };
}

export function loadFactor(load: LoadDay | undefined): Pick<Factor, "score" | "detail"> {
  if (!load || load.fitness + load.fatigue === 0) return { score: null, detail: "No training recorded" };
  const f = load.form;
  // Fresher than +10 adds nothing: after a break, form keeps rising while fitness fades.
  // Below −20 the slope halves, and the floor is LOAD_FLOOR: load alone estimates fatigue, it never measures it.
  const g = Math.min(f, 10);
  let score = g >= -20 ? 80 + 1.5 * g : 50 + (g + 20);
  if (load.ratio != null && load.ratio > 1.5) score -= 10;
  else if (load.ratio != null && load.ratio > 1.3) score -= 5;
  const ratio = load.ratio != null ? ` · load ratio ${load.ratio.toFixed(2)}` : "";
  return { score: Math.max(LOAD_FLOOR, clamp(score)), detail: `Form ${signed(Math.round(f))} (${formVerdict(f).label})${ratio}` };
}

export function stressFactor(days: HealthDay[], yesterday: HealthDay | undefined): Pick<Factor, "score" | "detail"> {
  const v = yesterday?.fullDay ? yesterday.daily?.stressAvg : null;
  if (v == null) return { score: null, detail: "Watch not worn all day yesterday" };
  const base = before(days, yesterday!.date, (d) => (d.fullDay ? d.daily?.stressAvg : null));
  if (base.length < MIN_BASELINE.stress)
    return { score: null, detail: `Average ${v} · your usual needs ${MIN_BASELINE.stress} full days in ${BASELINE_DAYS} (${base.length} so far)` };
  const usual = mean(base)!;
  return { score: clamp(70 - 2 * (v - usual)), detail: `Average ${v}, usual ${Math.round(usual)}` };
}

/**
 * Readiness of `date`. `days`: health days covering at least the BASELINE_DAYS before `date`
 * (any order, gaps allowed). `load`: the load day of `date` (its form is the morning value).
 */
export function readiness(date: string, days: HealthDay[], load: LoadDay | undefined): Readiness {
  const day = days.find((d) => d.date === date);
  const yesterday = days.find((d) => d.date === addDays(date, -1));
  const parts: Record<FactorKey, Pick<Factor, "score" | "detail">> = {
    hrv: hrvFactor(days, day),
    sleep: sleepFactor(day),
    rhr: rhrFactor(days, day),
    load: loadFactor(load),
    stress: stressFactor(days, yesterday),
  };
  const factors = FACTORS.map((f) => ({ ...f, ...parts[f.key] }));
  const measured = factors.filter((f) => f.score != null);
  const weight = measured.reduce((a, f) => a + f.weight, 0);
  const total = FACTORS.reduce((a, f) => a + f.weight, 0);
  const score = weight ? Math.round(measured.reduce((a, f) => a + f.score! * f.weight, 0) / weight) : null;
  return { date, score, band: score == null ? null : bandOf(score), factors, coverage: weight / total, night: !!day?.sleep };
}
