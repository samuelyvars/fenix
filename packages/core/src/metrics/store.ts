// Computes and stores the metrics of each activity's track (no request to Garmin).

import { eq } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activity, activityMetrics, activityTrack } from "../db/schema.ts";
import { unpackTrack } from "../activities/pack.ts";
import type { HeartRateProfile } from "../sync/parse.ts";
import { analyseTrack } from "./track.ts";

/** Bump when analyseTrack changes: every activity is computed again at the next sync. */
export const METRICS_VERSION = 2;

/** Heart rate zone 2 [lower, upper) from Garmin's zones, if known. */
export function zone2Of(profile: HeartRateProfile | null): [number, number] | null {
  const [, lo, hi] = profile?.zoneFloors ?? [];
  return lo != null && hi != null ? [lo, hi] : null;
}

/** Computes the metrics that are missing, outdated, or based on other heart rate zones. Returns how many. */
export async function computeActivityMetrics(db: Db, profile: HeartRateProfile | null, onProgress?: (done: number, total: number) => void) {
  const zone2 = zone2Of(profile);
  const zoneKey = zone2 ? JSON.stringify(zone2) : null;
  const rows = await db
    .select({ id: activity.id, sport: activity.sport, version: activityMetrics.version, zone: activityMetrics.z2Zone })
    .from(activity)
    .innerJoin(activityTrack, eq(activityTrack.activityId, activity.id))
    .leftJoin(activityMetrics, eq(activityMetrics.activityId, activity.id));
  const todo = rows.filter((r) => r.version !== METRICS_VERSION || r.zone !== zoneKey);
  let done = 0;
  for (const r of todo) {
    // Tracks are large: read one at a time.
    const t = (await db.select({ track: activityTrack.track, packed: activityTrack.packed }).from(activityTrack).where(eq(activityTrack.activityId, r.id)))[0];
    const track = t ? unpackTrack(t) : null;
    const m = track ? analyseTrack(track, { zone2: zone2 ?? undefined, running: r.sport !== "other" }) : null;
    const values = {
      activityId: r.id,
      version: METRICS_VERSION,
      gapSpeed: m?.gapSpeed ?? null,
      bestEfforts: m && Object.keys(m.bestEfforts).length ? JSON.stringify(m.bestEfforts) : null,
      decouplingPct: m?.decouplingPct ?? null,
      climbVam: m?.climbVam ?? null,
      climbS: m?.climbS ?? null,
      descentSpeed: m?.descentSpeed ?? null,
      descentS: m?.descentS ?? null,
      z2Speed: m?.z2Speed ?? null,
      z2S: m?.z2S ?? null,
      z2Zone: zoneKey,
      computedAt: new Date().toISOString(),
    };
    const { activityId, ...rest } = values;
    await db.insert(activityMetrics).values(values).onConflictDoUpdate({ target: activityMetrics.activityId, set: rest });
    onProgress?.(++done, todo.length);
  }
  return todo.length;
}
