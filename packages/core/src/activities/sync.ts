// Activity sync, run by runSync after the health datasets.
//
// 1. List: pages of /activitylist-service/activities/search/activities, newest first.
//    First import: every page. Afterwards: small pages until one only holds known activities.
//    Each item refreshes its row (names, loads and the like can change on Garmin's side).
// 2. Files: for each activity without a decoded FIT (newest first), the detail (perceived effort)
//    and the FIT file. Activities of the last RECENT_DAYS days get their detail again,
//    because the effort can be entered on the watch afterwards.
// Progress is saved after each activity: an interrupted import resumes where it stopped.

import { desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activity, activityTrack, rawPayload } from "../db/schema.ts";
import type { GarminClient } from "../garmin/client.ts";
import { addDays } from "../sync/dates.ts";
import { decodeFit, extractFit, toBase64 } from "./fit.ts";
import { parseActivityDetail, parseActivityListItem } from "./parse.ts";

export const ACTIVITY_LIST_PATH = "/activitylist-service/activities/search/activities";
export const ACTIVITY_DETAIL_PATH = "/activity-service/activity";
export const ACTIVITY_DOWNLOAD_PATH = "/download-service/files/activity";
const FIRST_PAGE = 100;
const NEXT_PAGE = 20;
const RECENT_DAYS = 3;

export type ActivityProgress = { done: number; total: number; date: string };

type Client = Pick<GarminClient, "get" | "download">;

async function saveRaw(db: Db, endpoint: string, itemKey: string, body: unknown) {
  const json = JSON.stringify(body);
  await db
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
    for (const item of items) {
      const row = parseActivityListItem(item as Record<string, unknown>);
      if (!row) continue;
      const { id, ...fields } = row;
      await db
        .insert(activity)
        .values(row)
        .onConflictDoUpdate({ target: activity.id, set: { ...fields, updatedAt: new Date().toISOString() } });
      await saveRaw(db, ACTIVITY_LIST_PATH, String(id), item);
    }
    const allKnown = items.every((i: any) => known.has(i?.activityId));
    if (items.length < limit || (!firstImport && allKnown)) return requests;
  }
}

/** Activities whose files are missing (all) or whose detail should be fetched again (recent). */
export async function activitiesToFetch(db: Db, today: string) {
  return db
    .select({ id: activity.id, date: activity.date, hasTrack: activityTrack.activityId })
    .from(activity)
    .leftJoin(activityTrack, eq(activityTrack.activityId, activity.id))
    .where(or(isNull(activityTrack.activityId), gte(activity.date, addDays(today, -(RECENT_DAYS - 1)))))
    .orderBy(desc(activity.startAt));
}

/** Step 2 for one activity: detail, then the FIT file if it is not stored yet. Returns requests sent. */
export async function fetchActivityFiles(db: Db, client: Client, id: number, withFit: boolean): Promise<number> {
  const detail = (await client.get(`${ACTIVITY_DETAIL_PATH}/${id}`)).data;
  await saveRaw(db, ACTIVITY_DETAIL_PATH, String(id), detail);
  await db
    .update(activity)
    .set({ ...parseActivityDetail(detail as Record<string, unknown>), detailFetchedAt: new Date().toISOString() })
    .where(eq(activity.id, id));
  if (!withFit) return 1;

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
    fit: toBase64(fit ?? bytes),
    track: decoded ? JSON.stringify(decoded.track) : null,
    laps: decoded ? JSON.stringify(decoded.laps) : null,
    error,
    fetchedAt: new Date().toISOString(),
  };
  const { activityId, ...rest } = values;
  await db.insert(activityTrack).values(values).onConflictDoUpdate({ target: activityTrack.activityId, set: rest });
  return 2;
}
