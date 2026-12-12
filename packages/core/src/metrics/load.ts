// Training load over time: fitness, fatigue and form (CTL / ATL / TSB), and the acute / chronic ratio.
// The load of an activity is Garmin's training load (EPOC based), available for every activity.

import { addDays, daysBetween } from "../sync/dates.ts";

/** Days of the fitness and fatigue averages (exponentially weighted). */
export const FITNESS_DAYS = 42;
export const FATIGUE_DAYS = 7;
/** Training days needed in the last 28 for the load ratio to mean something. */
export const MIN_RATIO_SESSIONS = 4;

export type LoadDay = {
  date: string;
  /** Sum of the day's activity loads. */
  load: number;
  /** Fitness (CTL): 42-day weighted average of the daily load, at the end of the day. */
  fitness: number;
  /** Fatigue (ATL): 7-day weighted average, at the end of the day. */
  fatigue: number;
  /** Form (TSB) this morning: yesterday's fitness − yesterday's fatigue. */
  form: number;
  /**
   * Load of the last 7 days ÷ weekly average of the last 28 days. Null until 28 days of history,
   * and with fewer than MIN_RATIO_SESSIONS training days in those 28: one run after a break would read 4.
   */
  ratio: number | null;
};

/** One entry per calendar day from `start` to `end`, from activities { date, load }. */
export function loadSeries(activities: { date: string; load: number | null }[], start: string, end: string): LoadDay[] {
  const perDay = new Map<string, number>();
  for (const a of activities) perDay.set(a.date, (perDay.get(a.date) ?? 0) + (a.load ?? 0));
  const kFit = 1 - Math.exp(-1 / FITNESS_DAYS);
  const kFat = 1 - Math.exp(-1 / FATIGUE_DAYS);
  const out: LoadDay[] = [];
  const n = daysBetween(start, end) + 1;
  const loads: number[] = [];
  let fit = 0, fat = 0, sum7 = 0, sum28 = 0, days28 = 0;
  for (let i = 0; i < n; i++) {
    const date = addDays(start, i);
    const load = perDay.get(date) ?? 0;
    const form = fit - fat;
    fit += (load - fit) * kFit;
    fat += (load - fat) * kFat;
    loads.push(load);
    sum7 += load - (i >= 7 ? loads[i - 7]! : 0);
    sum28 += load - (i >= 28 ? loads[i - 28]! : 0);
    days28 += (load > 0 ? 1 : 0) - (i >= 28 && loads[i - 28]! > 0 ? 1 : 0);
    const ratio = i >= 27 && sum28 > 0 && days28 >= MIN_RATIO_SESSIONS ? sum7 / (sum28 / 4) : null;
    out.push({ date, load, fitness: fit, fatigue: fat, form, ratio });
  }
  return out;
}

export type Verdict = { label: string; tone: "good" | "neutral" | "warn" | "bad"; text: string };

/** Plain-words reading of the form (TSB). */
export function formVerdict(form: number): Verdict {
  if (form > 15) return { label: "Very fresh", tone: "neutral", text: "Rested for a while: fitness starts to fade if it lasts. Good before a race." };
  if (form > 5) return { label: "Fresh", tone: "good", text: "Fatigue is below your fitness: a good day for a hard session or a race." };
  if (form >= -10) return { label: "Neutral", tone: "good", text: "Load and recovery are balanced." };
  if (form >= -30) return { label: "Building", tone: "neutral", text: "Training harder than usual: this builds fitness, as long as recovery follows." };
  return { label: "Overreaching", tone: "bad", text: "Much more load than usual: plan easy days before the next hard one." };
}

/** Plain-words reading of the acute / chronic ratio. */
export function ratioVerdict(ratio: number | null): Verdict | null {
  if (ratio === null) return null;
  if (ratio < 0.8) return { label: "Low", tone: "neutral", text: "Less load than your recent habit: fitness may slip if it lasts." };
  if (ratio <= 1.3) return { label: "Steady", tone: "good", text: "The last 7 days match your last 4 weeks." };
  if (ratio <= 1.5) return { label: "High", tone: "warn", text: "Load rising fast compared with your last 4 weeks." };
  return { label: "Spike", tone: "bad", text: "Load far above your last 4 weeks: the zone where injuries are most frequent." };
}
