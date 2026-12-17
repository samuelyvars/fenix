// Activity queries for the screens and the MCP server.

import { and, desc, eq, gte, lte } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activity, activityMetrics, activityTrack, rawPayload } from "../db/schema.ts";
import { unpackTrack } from "./pack.ts";
import { parseActivityDetails, type ActivityDetails } from "./details.ts";
import type { Lap, Track } from "./fit.ts";
import type { Sport } from "./parse.ts";
import { ACTIVITY_LIST_PATH } from "./sync.ts";

export type Activity = typeof activity.$inferSelect;

/** Activities between two local dates (inclusive), newest first, optionally of one sport. */
export async function listActivities(db: Db, start: string, end: string, sport?: Sport): Promise<Activity[]> {
  const where = [gte(activity.date, start), lte(activity.date, end)];
  if (sport) where.push(eq(activity.sport, sport));
  return db.select().from(activity).where(and(...where)).orderBy(desc(activity.startAt));
}

export async function getActivity(
  db: Db,
  id: number,
): Promise<{
  activity: Activity;
  details: ActivityDetails;
  metrics: typeof activityMetrics.$inferSelect | null;
  track: Track | null;
  laps: Lap[];
  error: string | null;
} | null> {
  const a = (await db.select().from(activity).where(eq(activity.id, id)))[0];
  if (!a) return null;
  const t = (await db.select({ track: activityTrack.track, packed: activityTrack.packed, laps: activityTrack.laps, error: activityTrack.error })
    .from(activityTrack)
    .where(eq(activityTrack.activityId, id)))[0];
  const metrics = (await db.select().from(activityMetrics).where(eq(activityMetrics.activityId, id)))[0] ?? null;
  const raw = (await db.select({ body: rawPayload.body }).from(rawPayload)
    .where(and(eq(rawPayload.endpoint, ACTIVITY_LIST_PATH), eq(rawPayload.itemKey, String(id)))))[0];
  return {
    activity: a,
    details: parseActivityDetails(raw?.body ? JSON.parse(raw.body) : {}),
    metrics,
    track: t ? unpackTrack(t) : null,
    laps: t?.laps ? (JSON.parse(t.laps) as Lap[]) : [],
    error: t?.error ?? null,
  };
}

/** Seconds per km from m/s (null when not moving). */
export const paceSecPerKm = (speed: number | null | undefined) => (speed && speed > 0.3 ? 1000 / speed : null);
