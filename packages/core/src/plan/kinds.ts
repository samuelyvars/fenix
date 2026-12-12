// Planned session kinds: how demanding each one is, and how to adapt it to the day's readiness.

import { SESSION_KINDS } from "../db/schema.ts";
import type { Readiness } from "../readiness/score.ts";

export { SESSION_KINDS };
export type SessionKind = (typeof SESSION_KINDS)[number];
export type Demand = "rest" | "easy" | "hard";

export const KIND_INFO: Record<SessionKind, { label: string; demand: Demand }> = {
  rest: { label: "Rest", demand: "rest" },
  recovery: { label: "Recovery run", demand: "easy" },
  easy: { label: "Easy run", demand: "easy" },
  long: { label: "Long run", demand: "hard" },
  tempo: { label: "Tempo", demand: "hard" },
  intervals: { label: "Intervals", demand: "hard" },
  hills: { label: "Hills", demand: "hard" },
  race: { label: "Race", demand: "hard" },
  strength: { label: "Strength", demand: "easy" },
  cross: { label: "Cross-training", demand: "easy" },
};

/**
 * What to change in a planned session given the day's readiness, or null to keep it.
 * A race is never adapted: only flagged when readiness is low.
 */
export function adaptation(kind: SessionKind, r: Readiness | null): string | null {
  const band = r?.band?.key;
  if (!band || band === "high" || KIND_INFO[kind].demand !== "hard") return null;
  const partial = r!.night ? "" : " (score from training load only)";
  if (kind === "race") return band === "low" ? `Readiness is low${partial}: start conservatively and adjust the pace to how you feel.` : null;
  if (band === "low")
    return kind === "long"
      ? `Readiness is low${partial}: cut it to about two thirds, all in zone 2, or move it to a better day.`
      : `Readiness is low${partial}: swap for 30-40 min easy or rest, and move this session to a better day.`;
  return kind === "long"
    ? `Readiness is moderate${partial}: keep the long run easy, in zone 2, and drop any fast finish.`
    : `Readiness is moderate${partial}: do about two thirds of the work, or ease the target pace.`;
}
