import { test } from "node:test";
import assert from "node:assert/strict";
import { count } from "drizzle-orm";
import { createDb, type Db } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { dailySummary, hrv, rawPayload, sleep, syncState, vo2max, bodyBattery } from "../db/schema.ts";
import { getSetting } from "../db/settings.ts";
import { GarminHttpError, type GarminClient } from "../garmin/client.ts";
import { addDays, daysBetween } from "./dates.ts";
import { runSync, type SyncProgress } from "./engine.ts";
import * as f from "./fixtures.ts";

const TODAY = "2026-12-11";
const FIRST_DAY = "2025-01-10";

/**
 * Fake Personal API: data every day from FIRST_DAY to today, a night with the watch
 * every 3rd day, a VO2 max estimate every 7th day. Rejects ranges longer than Garmin's limits.
 */
function fakeGarmin(opts: { failOnCall?: number; firstDay?: string } = {}) {
  const firstDay = opts.firstDay ?? FIRST_DAY;
  const calls: string[] = [];
  const days = (start: string, end: string) => {
    const out: string[] = [];
    for (let d = start < firstDay ? firstDay : start; d <= end && d <= TODAY; d = addDays(d, 1)) out.push(d);
    return out;
  };
  const night = (d: string) => daysBetween(firstDay, d) % 3 === 0;
  const range = (path: string, params?: Record<string, unknown>) => {
    if (params?.startDate) return [String(params.startDate), String(params.endDate)];
    const parts = path.split("/");
    return [parts.at(-2)!, parts.at(-1)!];
  };
  const limit = (path: string, start: string, end: string, max: number) => {
    if (daysBetween(start, end) + 1 > max) throw new GarminHttpError(400, path, "range too long");
  };
  const client: Pick<GarminClient, "get"> = {
    async get<T>(path: string, params?: Record<string, string | number | boolean | undefined>) {
      calls.push(params?.startDate ? `${path}?${params.startDate}..${params.endDate}` : path);
      if (calls.length === opts.failOnCall) throw new GarminHttpError(504, path, "");
      const ok = (data: unknown, status = 200) => ({ status, contentType: "application/json", data: data as T });
      if (path.includes("heartRateZones")) return ok(f.heartRateZones);
      const [s, e] = range(path, params);
      if (path.includes("dailysummaries")) return limit(path, s, e, 366), ok({ data: days(s, e).map((d) => f.dailySummaryItem(d)) });
      if (path.includes("dailySleepSummariesByDate")) {
        limit(path, s, e, 32);
        return ok(days(s, e).map((d) => (night(d) ? f.sleepItem(d) : f.sleepEmptyItem())));
      }
      if (path.includes("/hrv/daily/")) {
        const items = days(s, e).filter(night).map((d) => f.hrvItem(d));
        return items.length ? ok({ hrvSummaries: items }) : ok(null, 204);
      }
      if (path.includes("bodyBattery")) return limit(path, s, e, 32), ok(days(s, e).map((d) => f.bodyBatteryItem(d)));
      if (path.includes("maxmet")) return ok(days(s, e).filter((d) => daysBetween(firstDay, d) % 7 === 0).map((d) => f.vo2maxItem(d)));
      throw new Error(`unexpected call ${path}`);
    },
  };
  return { client, calls };
}

async function freshDb(): Promise<Db> {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  return createDb(driver);
}

const rows = async (db: Db, table: any) => (await db.select({ n: count() }).from(table))[0]!.n;

test("first sync imports the whole history, chunked within Garmin's limits", async () => {
  const db = await freshDb();
  const { client, calls } = fakeGarmin();
  const progress: SyncProgress[] = [];
  const r = await runSync({ db, client, today: TODAY, onProgress: (p) => progress.push(p) });

  const totalDays = daysBetween(FIRST_DAY, TODAY) + 1; // 701
  assert.equal(r.historyStart, FIRST_DAY);
  assert.equal(await getSetting(db, "historyStart"), FIRST_DAY);
  assert.equal(await rows(db, dailySummary), totalDays);
  assert.equal(await rows(db, bodyBattery), totalDays);
  assert.equal(await rows(db, sleep), Math.ceil(totalDays / 3));
  assert.equal(await rows(db, hrv), Math.ceil(totalDays / 3));
  assert.equal(await rows(db, vo2max), Math.ceil(totalDays / 7));
  assert.equal((await getSetting(db, "heartRateProfile"))?.maxHr, 200);

  // Daily summaries: 2 years with data, then 2 empty years. Others stop at the first day.
  assert.equal(calls.filter((c) => c.includes("dailysummaries")).length, 4);
  assert.equal(calls.filter((c) => c.includes("dailySleep")).length, Math.ceil(totalDays / 31));
  assert.equal(calls.filter((c) => c.includes("/hrv/daily/")).length, Math.ceil(totalDays / 60));
  assert.equal(r.requests, calls.length);
  assert.equal(progress.length, calls.length);

  // No request before the first day, except the daily summaries that look for it.
  for (const c of calls.filter((c) => !c.includes("dailysummaries") && !c.includes("heartRate")))
    assert.ok(!c.includes("2024-"), c);

  const states = await db.select().from(syncState);
  assert.equal(states.length, 5);
  for (const s of states) {
    assert.equal(s.status, "idle");
    assert.equal(s.syncedThrough, TODAY);
    assert.ok(s.backfilledFrom! <= FIRST_DAY, `${s.dataset} backfilled from ${s.backfilledFrom}`);
  }
  assert.equal((await getSetting(db, "lastSync"))?.ok, true);
  assert.ok((await rows(db, rawPayload)) > 0);
});

test("next sync only fetches the last days again", async () => {
  const db = await freshDb();
  await runSync({ db, client: fakeGarmin().client, today: "2026-12-10" });
  const { client, calls } = fakeGarmin();
  await runSync({ db, client, today: TODAY });
  // One request per dataset (zones are less than a week old), from 2026-12-08 to 2026-12-11.
  assert.equal(calls.length, 5);
  assert.ok(calls.every((c) => c.includes("2026-12-08") && c.includes(TODAY)), calls.join("\n"));
  assert.equal(await rows(db, dailySummary), daysBetween(FIRST_DAY, TODAY) + 1);
});

test("a day Garmin no longer returns is removed on the next sync", async () => {
  const db = await freshDb();
  await runSync({ db, client: fakeGarmin().client, today: TODAY });
  // The night of FIRST_DAY + 699 days (2026-12-10) is in the sample; Garmin now says "no sleep".
  const night = addDays(FIRST_DAY, 699);
  assert.equal((await db.select().from(sleep)).some((s) => s.date === night), true);
  const fake = fakeGarmin({ firstDay: addDays(FIRST_DAY, 1) }); // shifts nights by one day
  await runSync({ db, client: fake.client, today: TODAY });
  const recent = (await db.select().from(sleep)).filter((s) => s.date >= "2026-12-09").map((s) => s.date);
  assert.ok(!recent.includes(night), recent.join(","));
});

test("an interrupted import resumes where it stopped", async () => {
  const db = await freshDb();
  const first = fakeGarmin({ failOnCall: 12 });
  await assert.rejects(runSync({ db, client: first.client, today: TODAY }), GarminHttpError);
  const failed = (await db.select().from(syncState)).find((s) => s.status === "error");
  assert.equal(failed?.dataset, "sleep");
  assert.match(failed!.error!, /not responding/);
  assert.equal((await getSetting(db, "lastSync"))?.ok, false);

  const second = fakeGarmin();
  await runSync({ db, client: second.client, today: TODAY });
  // Chunks already imported are not fetched again.
  const done = first.calls.slice(0, 11);
  assert.ok(!second.calls.some((c) => done.includes(c) && c.includes("dailySleep") && !c.includes(TODAY)), second.calls.join("\n"));
  assert.equal(await rows(db, sleep), Math.ceil((daysBetween(FIRST_DAY, TODAY) + 1) / 3));
  assert.ok((await db.select().from(syncState)).every((s) => s.status === "idle"));
});

test("an account without any data does not loop", async () => {
  const db = await freshDb();
  const { client, calls } = fakeGarmin({ firstDay: "2099-01-01" });
  const r = await runSync({ db, client, today: TODAY });
  assert.equal(r.historyStart, TODAY);
  assert.ok(calls.length <= 8, calls.join("\n"));
});
