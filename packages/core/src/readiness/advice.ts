// Plain-words advice for the day, from the readiness score and its context.

import type { LoadDay } from "../metrics/load.ts";
import { clockLabel } from "../health/stats.ts";
import type { Readiness } from "./score.ts";
import { FACTORS } from "./score.ts";

/** Pivot of the wake-up clock minutes (see clockMinutes): 18:00. */
export const WAKE_PIVOT = 18;
/** Time to fall asleep, counted before the sleep target. */
export const FALL_ASLEEP_MIN = 15;
/** Extra sleep after a low score or heavy load. */
export const EXTRA_SLEEP_MIN = 30;

export type Advice = { key: "training" | "sleep" | "stress" | "watch"; title: string; text: string };

export type AdviceContext = {
  readiness: Readiness;
  /** Today's load day (form this morning, load ratio). */
  load: LoadDay | undefined;
  /** Days since the last activity, null without any. */
  daysSinceTraining: number | null;
  /** Usual wake-up time in clock minutes from WAKE_PIVOT, null if unknown. */
  usualWake: number | null;
  /** Sleep need in minutes (Garmin's latest estimate, or the default). */
  needMin: number;
};

const hm = (min: number) => (min % 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : `${min / 60} h`);

function training(c: AdviceContext): Advice | null {
  const band = c.readiness.band?.key;
  if (!band) return null;
  const parts: string[] = [];
  if (band === "high") {
    parts.push(
      (c.daysSinceTraining ?? 0) >= 4
        ? `Rested after ${c.daysSinceTraining} days off: ease back in with a moderate session, keep the hard one for tomorrow.`
        : "A good day for a hard session: intervals, tempo or a long run.",
    );
  } else if (band === "medium") {
    parts.push("Train easy to moderate: an endurance run in zones 1-2, or a short session. Keep intervals for a better day.");
  } else {
    parts.push("Rest, or 30 min very easy in zone 1. A hard session today would add fatigue without adding fitness.");
  }
  const r = c.load?.ratio;
  if (r != null && r > 1.5) parts.push(`Load ratio ${r.toFixed(2)}: keep this week's volume where it is.`);
  else if (r != null && r > 1.3) parts.push(`Load ratio ${r.toFixed(2)}: rising fast, don't add more this week.`);
  return { key: "training", title: "Training", text: parts.join(" ") };
}

function sleep(c: AdviceContext): Advice {
  const extra = c.readiness.band?.key === "low" || (c.load?.form ?? 0) < -20;
  const target = Math.round((c.needMin + (extra ? EXTRA_SLEEP_MIN : 0)) / 15) * 15;
  const why = extra ? ` (${EXTRA_SLEEP_MIN} min more than usual to absorb the load)` : "";
  if (c.usualWake == null) return { key: "sleep", title: "Sleep", text: `Aim for ${hm(target)} of sleep tonight${why}.` };
  const bed = c.usualWake - target - FALL_ASLEEP_MIN;
  return {
    key: "sleep",
    title: "Sleep",
    text: `Aim for ${hm(target)} of sleep tonight${why}: in bed by ${clockLabel(bed, WAKE_PIVOT)} for your usual ${clockLabel(c.usualWake, WAKE_PIVOT)} wake-up.`,
  };
}

function stress(c: AdviceContext): Advice | null {
  const f = c.readiness.factors.find((x) => x.key === "stress");
  if (f?.score == null || f.score >= 50) return null;
  return {
    key: "stress",
    title: "Stress",
    text: `Stress ran high yesterday (${f.detail.toLowerCase()}). Keep today calm: easy effort rather than intervals, and quiet time before bed.`,
  };
}

function watch(c: AdviceContext): Advice | null {
  if (c.readiness.night) return null;
  const nightWeight = FACTORS.filter((f) => f.key === "hrv" || f.key === "sleep" || f.key === "rhr").reduce((a, f) => a + f.weight, 0);
  const total = FACTORS.reduce((a, f) => a + f.weight, 0);
  return {
    key: "watch",
    title: "Tonight",
    text: `Wear the watch to bed: HRV, sleep and resting HR make up ${Math.round((nightWeight / total) * 100)} % of the score. Without a night it rests on training load alone.`,
  };
}

/** Advice of the day, most useful first. */
export function dailyAdvice(c: AdviceContext): Advice[] {
  return [training(c), stress(c), sleep(c), watch(c)].filter((a): a is Advice => a !== null);
}
