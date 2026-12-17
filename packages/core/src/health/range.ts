// The runner's own normal range of a measure: where 8 readings out of 10 fall. Every screen shows a
// value against it, so "48 bpm" reads as "usual for you" or "higher than usual" at a glance.
//
// Nights are often not recorded (the watch is worn for workouts only): the range is taken from the most
// recent readings, up to RANGE_READINGS within a year, not from a fixed number of days.

import type { Maybe } from "./stats.ts";

/** Readings the range is taken from: the most recent ones, at most. */
export const RANGE_READINGS = 60;
/** Readings needed for a range. */
export const MIN_READINGS = 5;
/** How far back readings are looked for. */
export const RANGE_DAYS = 365;

export type NormalRange = {
  /** Median of the readings. */
  usual: number;
  /** 10th and 90th percentiles, widened to ±margin of the usual value. */
  low: number;
  high: number;
  /** Readings it was taken from. */
  count: number;
};

/** Value at share `p` (0-1) of sorted values, interpolated. */
export function percentile(sorted: number[], p: number): number {
  const at = (sorted.length - 1) * p;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/**
 * Range of the most recent readings (`earlier` oldest first; missing ones skipped), null with fewer than
 * MIN_READINGS. `margin`: share of the usual value always inside the range, so that a measure that barely
 * varies (resting HR in whole beats) does not leave it for a single beat.
 */
export function normalRange(earlier: Maybe[], margin = 0.05): NormalRange | null {
  const values = earlier.filter((v): v is number => typeof v === "number" && Number.isFinite(v)).slice(-RANGE_READINGS);
  if (values.length < MIN_READINGS) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const usual = percentile(sorted, 0.5);
  const pad = Math.abs(usual) * margin;
  return { usual, low: Math.min(percentile(sorted, 0.1), usual - pad), high: Math.max(percentile(sorted, 0.9), usual + pad), count: values.length };
}

export type Status = "low" | "usual" | "high";
export const statusOf = (value: number, r: NormalRange): Status => (value < r.low ? "low" : value > r.high ? "high" : "usual");
