// Activity queries for the screens (and, later, the MCP server).

import { and, desc, eq, gte, lte } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activity, activityTrack } from "../db/schema.ts";
import type { Lap, Track } from "./fit.ts";
import type { Sport } from "./parse.ts";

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
): Promise<{ activity: Activity; track: Track | null; laps: Lap[]; error: string | null } | null> {
  const a = (await db.select().from(activity).where(eq(activity.id, id)))[0];
  if (!a) return null;
  const t = (await db.select({ track: activityTrack.track, laps: activityTrack.laps, error: activityTrack.error })
    .from(activityTrack)
    .where(eq(activityTrack.activityId, id)))[0];
  return {
    activity: a,
    track: t?.track ? (JSON.parse(t.track) as Track) : null,
    laps: t?.laps ? (JSON.parse(t.laps) as Lap[]) : [],
    error: t?.error ?? null,
  };
}

/** Seconds per km from m/s (null when not moving). */
export const paceSecPerKm = (speed: number | null | undefined) => (speed && speed > 0.3 ? 1000 / speed : null);
