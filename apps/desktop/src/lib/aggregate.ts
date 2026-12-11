import { bucketDays, bucketUnit, mean, type Bucket, type HealthDay } from "@fenix/core";

/** Days grouped into chart slots (per day up to ~3 months, per week beyond). */
export function slots(days: HealthDay[], start: string, end: string) {
  const unit = bucketUnit(start, end);
  const buckets = bucketDays(days, unit);
  return { unit, buckets, dates: buckets.map((b) => b.start) };
}

/** Mean of a value over the days of each slot that have it (null when none). */
export const per = (buckets: Bucket<HealthDay>[], pick: (d: HealthDay) => number | null | undefined) =>
  buckets.map((b) => mean(b.items.map(pick)));

/** "3 nights" / "1 night" */
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
