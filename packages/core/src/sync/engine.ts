// Health sync: history backfill + incremental sync, resumable.
//
// For each dataset (sync_state row):
// 1. Recent: from 2 days before `syncedThrough` up to today. Sleep and HRV are finalised after
//    waking up and Garmin can correct a day afterwards, so the last 3 days are always fetched again.
// 2. History: backwards from `backfilledFrom`, one chunk at a time (maximum range of the endpoint).
//    `backfilledFrom` is saved after each chunk: an interrupted import resumes where it stopped.
//    Heart rate comes one day per call, so only for days the watch measured one (from the daily
//    summaries), 60 requests per sync at most, and its history stops once Garmin no longer has any.
//    Daily summaries go first and find where the history starts (two empty years in a row);
//    the other datasets then stop at that date (`historyStart` setting).
//
// Each chunk replaces the rows of its date range: a day Garmin no longer returns is deleted.
// Requests go through the client: 1 per second, retries on 429 / 5xx.

import { and, eq, gte, lte, min, sql } from "drizzle-orm";
import { writeAll, type Db, type Write } from "../db/driver.ts";
import { rawPayload, syncState } from "../db/schema.ts";
import { getSetting, setSetting } from "../db/settings.ts";
import { describeGarminError, type GarminClient } from "../garmin/client.ts";
import { addDays, localToday, maxDate } from "./dates.ts";
import { DATASETS, type Dataset, type DatasetId } from "./datasets.ts";
import { parseHeartRateZones } from "./parse.ts";
import { activitiesToFetch, fetchActivityFile, syncActivityList } from "../activities/sync.ts";
import { computeActivityMetrics } from "../metrics/store.ts";
import { packTracks } from "../activities/pack.ts";

export const RECENT_DAYS = 3;
const HR_ZONES_PATH = "/biometric-service/heartRateZones/v2";
const HR_ZONES_MAX_AGE_MS = 7 * 86_400_000;
/** Daily summaries: the history is over after this many empty chunks (years) in a row. */
const EMPTY_CHUNKS_TO_STOP = 2;
const INSERT_BATCH = 100;

export type SyncProgress = {
  dataset: DatasetId | "heart_rate_zones" | "activities";
  label: string;
  phase: "recent" | "history";
  /** Range being fetched. */
  start: string;
  end: string;
  /** Requests sent so far in this run. */
  requests: number;
};

export type SyncResult = {
  requests: number;
  /** Rows written per dataset during this run. */
  rows: Record<DatasetId | "activities", number>;
  historyStart: string | null;
};

export type SyncOptions = {
  db: Db;
  client: Pick<GarminClient, "get" | "download">;
  /** Local date of today (YYYY-MM-DD). Defaults to the machine's date. */
  today?: string;
  onProgress?: (p: SyncProgress) => void;
  signal?: AbortSignal;
};

export type SyncStateRow = typeof syncState.$inferSelect;

export async function getSyncStates(db: Db): Promise<SyncStateRow[]> {
  return db.select().from(syncState);
}

async function saveState(db: Db, dataset: DatasetId | "activities", patch: Partial<SyncStateRow>) {
  await db
    .insert(syncState)
    .values({ dataset, ...patch })
    .onConflictDoUpdate({ target: syncState.dataset, set: patch });
}

/**
 * Replaces the rows (and raw responses) of [start, end] with what Garmin just returned, in one
 * transaction: the range is never seen empty, nor left half written.
 */
async function store(db: Db, ds: Dataset, start: string, end: string, items: { date: string; raw: unknown }[]) {
  const table = ds.table as any;
  const rows = items.flatMap((i) => ds.parse(i.raw));
  const raws = items.map((i) => ({ endpoint: ds.endpoint, itemKey: i.date, status: 200, body: JSON.stringify(i.raw) }));
  const writes: Write[] = [
    db.delete(table).where(and(gte(table.date, start), lte(table.date, end))),
    db.delete(rawPayload).where(and(eq(rawPayload.endpoint, ds.endpoint), gte(rawPayload.itemKey, start), lte(rawPayload.itemKey, end))),
  ];
  for (let i = 0; i < rows.length; i += INSERT_BATCH) writes.push(db.insert(table).values(rows.slice(i, i + INSERT_BATCH)));
  for (let i = 0; i < raws.length; i += INSERT_BATCH)
    writes.push(
      db
        .insert(rawPayload)
        .values(raws.slice(i, i + INSERT_BATCH))
        .onConflictDoUpdate({
          target: [rawPayload.endpoint, rawPayload.itemKey],
          set: { body: sql`excluded.body`, fetchedAt: sql`excluded.fetched_at` },
        }),
    );
  await writeAll(db, writes);
  return rows.length;
}

export async function runSync(opts: SyncOptions): Promise<SyncResult> {
  const { db, client } = opts;
  const today = opts.today ?? localToday();
  const result: SyncResult = {
    requests: 0,
    rows: { daily_summary: 0, sleep: 0, hrv: 0, body_battery: 0, vo2max: 0, heart_rate: 0, activities: 0 },
    historyStart: await getSetting(db, "historyStart"),
  };
  const progress = (p: Omit<SyncProgress, "requests">) => opts.onProgress?.({ ...p, requests: result.requests });
  const checkAbort = () => {
    if (opts.signal?.aborted) throw new Error("Sync cancelled.");
  };

  let current: DatasetId | "activities" | null = null;
  try {
    // Heart rate profile: once a week.
    const profile = await getSetting(db, "heartRateProfile");
    if (!profile || Date.now() - Date.parse(profile.fetchedAt) > HR_ZONES_MAX_AGE_MS) {
      progress({ dataset: "heart_rate_zones", label: "Heart rate zones", phase: "recent", start: today, end: today });
      result.requests++;
      const zones = parseHeartRateZones((await client.get(HR_ZONES_PATH)).data, new Date().toISOString());
      if (zones) await setSetting(db, "heartRateProfile", zones);
    }

    for (const ds of DATASETS) {
      current = ds.id;
      const state = (await db.select().from(syncState).where(eq(syncState.dataset, ds.id)))[0];
      await saveState(db, ds.id, { status: "running", error: null });

      const fetchChunk = async (phase: SyncProgress["phase"], start: string, end: string) => {
        checkAbort();
        progress({ dataset: ds.id, label: ds.label, phase, start, end });
        result.requests++;
        const items = await ds.fetch(client, start, end);
        result.rows[ds.id] += await store(db, ds, start, end, items);
        return items.length;
      };

      const wanted = ds.dayByDay ? await ds.dayByDay.wanted(db) : null;

      // 1. Recent days.
      let syncedThrough = state?.syncedThrough ?? null;
      if (syncedThrough) {
        for (let start = addDays(syncedThrough, -(RECENT_DAYS - 1)); start <= today; start = addDays(start, ds.maxDays)) {
          if (wanted && !wanted.has(start)) continue;
          const end = addDays(start, ds.maxDays - 1);
          await fetchChunk("recent", start, end < today ? end : today);
        }
        syncedThrough = today;
        await saveState(db, ds.id, { syncedThrough });
      }

      // 2. History, backwards.
      const isDaily = ds.id === "daily_summary";
      const floor = isDaily ? null : result.historyStart;
      let backfilledFrom = state?.backfilledFrom ?? null;
      const historyDone = () =>
        backfilledFrom !== null && result.historyStart !== null && backfilledFrom <= result.historyStart;
      if (isDaily || floor) {
        let emptyInARow = 0;
        let requests = 0;
        while (!historyDone()) {
          const end = backfilledFrom ? addDays(backfilledFrom, -1) : today;
          if (floor && end < floor) break;
          const start = floor ? maxDate(addDays(end, -(ds.maxDays - 1)), floor) : addDays(end, -(ds.maxDays - 1));
          if (!syncedThrough) syncedThrough = today; // the first chunk ends today
          if (wanted && !wanted.has(start)) {
            backfilledFrom = start; // nothing to fetch that day: saved with the next request or at the end
            continue;
          }
          if (ds.dayByDay && requests++ >= ds.dayByDay.historyPerSync) break;
          const count = await fetchChunk("history", start, end);
          backfilledFrom = start;
          await saveState(db, ds.id, { backfilledFrom, syncedThrough });
          if (ds.dayByDay) {
            emptyInARow = count ? 0 : emptyInARow + 1;
            if (emptyInARow >= ds.dayByDay.stopAfterEmpty && floor) backfilledFrom = floor; // Garmin has no older data
            continue;
          }
          if (isDaily) {
            emptyInARow = count ? 0 : emptyInARow + 1;
            if (emptyInARow >= EMPTY_CHUNKS_TO_STOP) {
              const first = (await db.select({ d: min((ds.table as any).date) }).from(ds.table))[0]?.d as string | null;
              // No data at all: history starts today, so the other datasets stop right away.
              result.historyStart = first ?? today;
              await setSetting(db, "historyStart", result.historyStart);
            }
          }
        }
      }
      await saveState(db, ds.id, { status: "idle", backfilledFrom, syncedThrough, lastRunAt: new Date().toISOString() });
    }

    // Activities: list, then the FIT file of each one not stored yet.
    current = "activities";
    const actState = (await db.select().from(syncState).where(eq(syncState.dataset, "activities")))[0];
    await saveState(db, "activities", { status: "running", error: null });
    result.requests += await syncActivityList(db, client, () =>
      progress({ dataset: "activities", label: "Activities", phase: "recent", start: today, end: today }),
    );
    const todo = await activitiesToFetch(db);
    const firstImport = !actState?.backfilledFrom;
    for (const a of todo) {
      checkAbort();
      progress({ dataset: "activities", label: "Activities", phase: firstImport ? "history" : "recent", start: a.date, end: a.date });
      await fetchActivityFile(db, client, a.id);
      result.requests++;
      result.rows.activities++;
    }
    const oldest = todo.at(-1)?.date ?? actState?.backfilledFrom ?? today;
    await saveState(db, "activities", {
      status: "idle",
      syncedThrough: today,
      backfilledFrom: actState?.backfilledFrom && actState.backfilledFrom < oldest ? actState.backfilledFrom : oldest,
      lastRunAt: new Date().toISOString(),
    });
    current = null;

    // Local work, no request: tracks stored before packing existed, then the metrics missing or outdated.
    await packTracks(db);
    await computeActivityMetrics(db, await getSetting(db, "heartRateProfile"));

    // Recent days are fetched again every time, so rows written say little: new activities do.
    const fresh = result.rows.activities;
    await setSetting(db, "lastSync", {
      at: new Date().toISOString(),
      ok: true,
      message: fresh ? `${fresh} new ${fresh === 1 ? "activity" : "activities"}.` : "Up to date.",
      requests: result.requests,
    });
    return result;
  } catch (e) {
    const message = describeGarminError(e);
    if (current) await saveState(db, current, { status: "error", error: message, lastRunAt: new Date().toISOString() });
    await setSetting(db, "lastSync", { at: new Date().toISOString(), ok: false, message, requests: result.requests });
    throw e;
  }
}
