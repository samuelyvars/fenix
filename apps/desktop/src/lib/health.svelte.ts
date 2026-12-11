// Loads health days for the screens, and the period shared by Sleep and Recovery.

import { addDays, firstDataDay, loadHealthDays, localToday, type HealthDay } from "@fenix/core";
import { getDb } from "./db";

export const RANGES = [
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "1y", label: "1 year", days: 365 },
  { id: "all", label: "All", days: null },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];

/** Period selected on Sleep and Recovery (kept when switching screens). */
export const period = $state({ range: "90d" as RangeId });

export async function loadRange(range: RangeId): Promise<{ days: HealthDay[]; start: string; end: string }> {
  const { db } = await getDb();
  const end = localToday();
  const preset = RANGES.find((r) => r.id === range)!;
  const start = preset.days ? addDays(end, -(preset.days - 1)) : ((await firstDataDay(db)) ?? end);
  return { days: await loadHealthDays(db, start, end), start, end };
}
