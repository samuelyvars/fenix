// Activity sync, run by runSync after the health datasets.
//
// 1. List: pages of /activitylist-service/activities/search/activities, newest first.
//    First import: every page. Afterwards: small pages until one only holds known activities.
//    Each item refreshes its row (names, loads and the like can change on Garmin's side).
// 2. Files: the FIT file of each activity not stored yet (newest first).
//    The perceived effort entered on the watch is not imported: it was not filled in reliably.
// Progress is saved after each activity: an interrupted import resumes where it stopped.

import { desc, eq, isNull, sql } from "drizzle-orm";
import { writeAll, type Db, type Write } from "../db/driver.ts";
import { activity, activityTrack, rawPayload } from "../db/schema.ts";
import type { GarminClient } from "../garmin/client.ts";
import { decodeFit, extractFit } from "./fit.ts";
import { packBytes, packTrack } from "./pack.ts";
import { parseActivityListItem } from "./parse.ts";

export const ACTIVITY_LIST_PATH = "/activitylist-service/activities/search/activities";
export const ACTIVITY_DOWNLOAD_PATH = "/download-service/files/activity";
const FIRST_PAGE = 100;
const NEXT_PAGE = 20;

export type ActivityProgress = { done: number; total: number; date: string };

type Client = Pick<GarminClient, "get" | "download">;

function saveRaw(db: Db, endpoint: string, itemKey: string, body: unknown) {
  const json = JSON.stringify(body);
  return db
    .insert(rawPayload)
    .values({ endpoint, itemKey, status: 200, body: json })
    .onConflictDoUpdate({ target: [rawPayload.endpoint, rawPayload.itemKey], set: { body: json, fetchedAt: sql`excluded.fetched_at` } });
}

/** Step 1: returns the number of list requests sent. */
export async function syncActivityList(db: Db, client: Client, onRequest: () => void): Promise<number> {
  const known = new Set((await db.select({ id: activity.id }).from(activity)).map((r) => r.id));
  const firstImport = known.size === 0;
  const limit = firstImport ? FIRST_PAGE : NEXT_PAGE;
  let requests = 0;
  for (let start = 0; ; start += limit) {
    onRequest();
    requests++;
    const page = (await client.get<unknown[]>(ACTIVITY_LIST_PATH, { start, limit })).data;
    const items = Array.isArray(page) ? page : [];
    // One page, one transaction.
    const writes: Write[] = [];
    for (const item of items) {
      const row = parseActivityListItem(item as Record<string, unknown>);
      if (!row) continue;
      const { id, ...fields } = row;
      writes.push(
        db.insert(activity).values(row).onConflictDoUpdate({ target: activity.id, set: { ...fields, updatedAt: new Date().toISOString() } }),
        saveRaw(db, ACTIVITY_LIST_PATH, String(id), item),
      );
    }
    await writeAll(db, writes);
    const allKnown = items.every((i: any) => known.has(i?.activityId));
    if (items.length < limit || (!firstImport && allKnown)) return requests;
  }
}

/** Activities whose FIT file is not stored yet, newest first. */
export async function activitiesToFetch(db: Db) {
  return db
    .select({ id: activity.id, date: activity.date })
    .from(activity)
    .leftJoin(activityTrack, eq(activityTrack.activityId, activity.id))
    .where(isNull(activityTrack.activityId))
    .orderBy(desc(activity.startAt));
}

/** Step 2 for one activity: downloads, decodes and stores its FIT file (one request). */
export async function fetchActivityFile(db: Db, client: Client, id: number): Promise<void> {
  const bytes = await client.download(`${ACTIVITY_DOWNLOAD_PATH}/${id}`);
  let fit: Uint8Array | null = null;
  let decoded: ReturnType<typeof decodeFit> | null = null;
  let error: string | null = null;
  try {
    fit = extractFit(bytes);
    decoded = decodeFit(fit);
  } catch (e) {
    // A file we cannot read must not block the sync: keep the bytes and the reason.
    error = e instanceof Error ? e.message : String(e);
  }
  const values = {
    activityId: id,
    fit: packBytes(fit ?? bytes),
    track: decoded ? packTrack(decoded.track) : null,
    packed: true,
    laps: decoded ? JSON.stringify(decoded.laps) : null,
    error,
    fetchedAt: new Date().toISOString(),
  };
  const { activityId, ...rest } = values;
  await db.insert(activityTrack).values(values).onConflictDoUpdate({ target: activityTrack.activityId, set: rest });
}
