// Estimated finish of a goal race, in words.

import { BEST_EFFORT_LABELS, type RaceEstimate } from "@fenix/core";
import { formatDuration, formatHms, formatShortDay } from "./format";

/** "4 h 50": to 5 minutes from an hour, the estimate is not more precise than that. */
export const estimateLabel = (e: RaceEstimate) => formatDuration(e.timeS >= 3600 ? Math.round(e.timeS / 300) * 300 : e.timeS);

/** What the estimate starts from, for a tooltip. */
export function estimateBasis(e: RaceEstimate): string {
  const parts = [`From your ${BEST_EFFORT_LABELS[e.from.distanceM] ?? `${e.from.distanceM / 1000} km`} in ${formatHms(e.from.timeS)} on ${formatShortDay(e.from.date)}, your best road effort of the last 6 months`];
  if (e.vo2max && e.vo2max.then !== e.vo2max.now) parts.push(`VO2 max ${e.vo2max.then} → ${e.vo2max.now} since`);
  if (e.trailFactor != null)
    parts.push(
      `${Math.round((e.trailFactor - 1) * 100)} % slower on trail ${e.trailRuns ? `(your ${e.trailRuns === 1 ? "trail run" : `${e.trailRuns} trail runs`} of 2 h or more this year)` : "(usual figure: no trail run of 2 h or more this year)"}`,
    );
  return `${parts.join(", ")}. Climbing counts 1 km per 100 m.`;
}
