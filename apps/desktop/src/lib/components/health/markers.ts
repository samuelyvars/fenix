// How each health marker reads on screen: its value, and words for where it sits against the usual range.

import type { HealthMarker, MarkerId } from "@fenix/core";
import { formatDuration, formatInt } from "$lib/format";

export const MARKER_FORMAT: Record<MarkerId, (v: number) => string> = {
  hrv: (v) => `${Math.round(v)}`,
  restingHr: (v) => `${Math.round(v)}`,
  respiration: (v) => v.toFixed(1),
  asleep: (v) => formatDuration(v * 3600),
  stress: (v) => `${Math.round(v)}`,
  steps: (v) => formatInt(v),
};

export const STATUS_WORD = { low: "lower", usual: "usual", high: "higher" } as const;

/** Chip colours: green or orange outside the range, for better or worse; quiet inside it. */
export const toneClass = (m: Pick<HealthMarker, "tone" | "status">) =>
  m.tone === "good" ? "bg-good/15 text-good" : m.tone === "bad" ? "bg-warn/15 text-warn" : m.status && m.status !== "usual" ? "bg-white/8 text-ink" : "bg-white/5 text-muted";
