// Groups days into chart buckets: one per day for short ranges, one per week (Monday start) beyond.

import { addDays, daysBetween } from "../sync/dates.ts";

export type Bucket<T> = { start: string; end: string; items: T[] };

/** Longest range still drawn day by day. */
export const MAX_DAILY_BUCKETS = 92;

export function bucketDays<T extends { date: string }>(days: T[], unit: "day" | "week"): Bucket<T>[] {
  if (unit === "day") return days.map((d) => ({ start: d.date, end: d.date, items: [d] }));
  const out: Bucket<T>[] = [];
  for (const d of days) {
    const dow = (new Date(`${d.date}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    const start = addDays(d.date, -dow);
    const last = out.at(-1);
    if (last?.start === start) last.items.push(d);
    else out.push({ start, end: addDays(start, 6), items: [d] });
  }
  return out;
}

export const bucketUnit = (start: string, end: string): "day" | "week" =>
  daysBetween(start, end) + 1 <= MAX_DAILY_BUCKETS ? "day" : "week";
