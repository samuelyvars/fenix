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
import { dailySummary, rawPayload, syncState } from "../db/schema.ts";
import { getSetting, setSetting } from "../db/settings.ts";
import { describeGarminError, type GarminClient } from "../garmin/client.ts";
import { addDays, localToday, maxDate, minDate } from "./dates.ts";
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

/** What the steps of one sync share. */
type Run = {
  db: Db;
  client: SyncOptions["client"];
  today: string;
  result: SyncResult;
  progress: (p: Omit<SyncProgress, "requests">) => void;
  checkAbort: () => void;
};

/** Runs the sync of one dataset and keeps its state row: running, then idle with what `work` returns, or the error. */
async function tracked(
  { db }: Run,
  dataset: DatasetId | "activities",
  work: (before: SyncStateRow | undefined) => Promise<Pick<SyncStateRow, "backfilledFrom" | "syncedThrough">>,
) {
  const before = (await db.select().from(syncState).where(eq(syncState.dataset, dataset)))[0];
  await saveState(db, dataset, { status: "running", error: null });
  try {
    const reached = await work(before);
    await saveState(db, dataset, { status: "idle", ...reached, lastRunAt: new Date().toISOString() });
  } catch (e) {
    await saveState(db, dataset, { status: "error", error: describeGarminError(e), lastRunAt: new Date().toISOString() });
    throw e;
  }
}

/** Max, threshold and resting heart rate, with the zones: once a week. */
async function syncHeartRateProfile({ db, client, today, result, progress }: Run) {
  const profile = await getSetting(db, "heartRateProfile");
  if (profile && Date.now() - Date.parse(profile.fetchedAt) <= HR_ZONES_MAX_AGE_MS) return;
  progress({ dataset: "heart_rate_zones", label: "Heart rate zones", phase: "recent", start: today, end: today });
  result.requests++;
  const zones = parseHeartRateZones((await client.get(HR_ZONES_PATH)).data, new Date().toISOString());
  if (zones) await setSetting(db, "heartRateProfile", zones);
}

/** One request: replaces [start, end] with Garmin's answer. Returns the number of days it held. */
async function fetchChunk(run: Run, ds: Dataset, phase: SyncProgress["phase"], start: string, end: string) {
  run.checkAbort();
  run.progress({ dataset: ds.id, label: ds.label, phase, start, end });
  run.result.requests++;
  const items = await ds.fetch(run.client, start, end);
  run.result.rows[ds.id] += await store(run.db, ds, start, end, items);
  return items.length;
}

/** Goes back year by year from `from` until two empty years, which sets where the history starts. */
async function backfillDailySummaries(run: Run, ds: Dataset, from: string | null) {
  const { db, today, result } = run;
  let emptyInARow = 0;
  while (from === null || result.historyStart === null || from > result.historyStart) {
    const end = from ? addDays(from, -1) : today;
    const start = addDays(end, 1 - ds.maxDays);
    const count = await fetchChunk(run, ds, "history", start, end);
    from = start;
    await saveState(db, ds.id, { backfilledFrom: from, syncedThrough: today });
    emptyInARow = count ? 0 : emptyInARow + 1;
    if (emptyInARow < EMPTY_CHUNKS_TO_STOP) continue;
    const first = (await db.select({ d: min(dailySummary.date) }).from(dailySummary))[0]?.d;
    // No data at all: history starts today, so the other datasets stop right away.
    result.historyStart = first ?? today;
    await setSetting(db, "historyStart", result.historyStart);
  }
  return from;
}

/** Goes back from `from` to `historyStart`. Returns how far it got: day by day datasets take several syncs. */
async function backfill(run: Run, ds: Dataset, from: string | null, historyStart: string, wanted: Set<string> | null) {
  let emptyInARow = 0;
  let requests = 0;
  for (let end = from ? addDays(from, -1) : run.today; end >= historyStart; end = addDays(from, -1)) {
    const start = maxDate(addDays(end, 1 - ds.maxDays), historyStart);
    if (wanted && !wanted.has(start)) {
      from = start; // nothing to fetch that day: saved with the next request or at the end
      continue;
    }
    if (ds.dayByDay && requests++ >= ds.dayByDay.historyPerSync) break;
    const count = await fetchChunk(run, ds, "history", start, end);
    from = start;
    await saveState(run.db, ds.id, { backfilledFrom: from, syncedThrough: run.today });
    emptyInARow = count ? 0 : emptyInARow + 1;
    if (ds.dayByDay && emptyInARow >= ds.dayByDay.stopAfterEmpty) return historyStart; // Garmin has no older data
  }
  return from;
}

async function syncDataset(run: Run, ds: Dataset) {
  const { db, today, result } = run;
  await tracked(run, ds.id, async (before) => {
    const wanted = ds.dayByDay ? await ds.dayByDay.wanted(db) : null;
    if (before?.syncedThrough) {
      for (let start = addDays(before.syncedThrough, 1 - RECENT_DAYS); start <= today; start = addDays(start, ds.maxDays)) {
        if (wanted && !wanted.has(start)) continue;
        await fetchChunk(run, ds, "recent", start, minDate(addDays(start, ds.maxDays - 1), today));
      }
      await saveState(db, ds.id, { syncedThrough: today });
    }
    let backfilledFrom = before?.backfilledFrom ?? null;
    if (ds.id === "daily_summary") backfilledFrom = await backfillDailySummaries(run, ds, backfilledFrom);
    else if (result.historyStart) backfilledFrom = await backfill(run, ds, backfilledFrom, result.historyStart, wanted);
    return { backfilledFrom, syncedThrough: today };
  });
}

/** The list of activities, then the FIT file of each one not stored yet. */
async function syncActivities(run: Run) {
  const { db, client, today, result, progress } = run;
  await tracked(run, "activities", async (before) => {
    result.requests += await syncActivityList(db, client, () =>
      progress({ dataset: "activities", label: "Activities", phase: "recent", start: today, end: today }),
    );
    const todo = await activitiesToFetch(db);
    const phase = before?.backfilledFrom ? "recent" : "history";
    for (const a of todo) {
      run.checkAbort();
      progress({ dataset: "activities", label: "Activities", phase, start: a.date, end: a.date });
      await fetchActivityFile(db, client, a.id);
      result.requests++;
      result.rows.activities++;
    }
    const oldest = todo.at(-1)?.date ?? today;
    return { backfilledFrom: before?.backfilledFrom ? minDate(before.backfilledFrom, oldest) : oldest, syncedThrough: today };
  });
}

export async function runSync(opts: SyncOptions): Promise<SyncResult> {
  const { db, client } = opts;
  const result: SyncResult = {
    requests: 0,
    rows: { daily_summary: 0, sleep: 0, hrv: 0, body_battery: 0, vo2max: 0, heart_rate: 0, activities: 0 },
    historyStart: await getSetting(db, "historyStart"),
  };
  const run: Run = {
    db,
    client,
    today: opts.today ?? localToday(),
    result,
    progress: (p) => opts.onProgress?.({ ...p, requests: result.requests }),
    checkAbort: () => {
      if (opts.signal?.aborted) throw new Error("Sync cancelled.");
    },
  };
  const finish = (ok: boolean, message: string) =>
    setSetting(db, "lastSync", { at: new Date().toISOString(), ok, message, requests: result.requests });

  try {
    await syncHeartRateProfile(run);
    for (const ds of DATASETS) await syncDataset(run, ds);
    await syncActivities(run);

    // Local work, no request: tracks stored before packing existed, then the metrics missing or outdated.
    await packTracks(db);
    await computeActivityMetrics(db, await getSetting(db, "heartRateProfile"));

    // Recent days are fetched again every time, so rows written say little: new activities do.
    const fresh = result.rows.activities;
    await finish(true, fresh ? `${fresh} new ${fresh === 1 ? "activity" : "activities"}.` : "Up to date.");
    return result;
  } catch (e) {
    await finish(false, describeGarminError(e));
    throw e;
  }
}
