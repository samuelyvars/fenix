import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { bodyBattery, dailySummary, sleep } from "../db/schema.ts";
import { parseDailySummary, parseSleep } from "../sync/parse.ts";
import * as f from "../sync/fixtures.ts";
import { bucketDays } from "./buckets.ts";
import { lastNight, listBodyBattery, loadHealthDays, wornMinutes } from "./days.ts";
import { clockLabel, clockMinutes, mean, rollingMean } from "./stats.ts";

test("mean and rolling mean ignore missing days", () => {
  assert.equal(mean([null, 10, undefined, 20]), 15);
  assert.equal(mean([null]), null);
  assert.deepEqual(rollingMean([10, null, 20, null], 2), [10, 10, 20, 20]);
  assert.deepEqual(rollingMean([10, null, 20], 3, 2), [null, null, 15]);
});

test("bedtimes on either side of midnight average correctly", () => {
  const bed = [clockMinutes("2026-03-01T23:30:00", 18), clockMinutes("2026-03-02T00:30:00", 18)];
  assert.deepEqual(bed, [330, 390]);
  assert.equal(clockLabel(mean(bed)!, 18), "00:00");
  assert.equal(clockMinutes(null, 18), null);
});

test("days are grouped into Monday-start weeks", () => {
  const days = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-14"].map((date) => ({ date }));
  const weeks = bucketDays(days, "week");
  assert.deepEqual(weeks.map((w) => [w.start, w.items.length]), [["2026-11-30", 1], ["2026-12-07", 2], ["2026-12-14", 1]]);
});

test("resting HR is kept only with a recorded night; wear time from stress categories", async () => {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  await db.insert(dailySummary).values([
    parseDailySummary(f.dailySummaryItem("2026-03-01", 51))!,
    parseDailySummary(f.dailySummaryItem("2026-03-02", 88))!,
  ]);
  await db.insert(sleep).values(parseSleep(f.sleepItem("2026-03-01"))!);
  const days = await loadHealthDays(db, "2026-02-28", "2026-03-02");
  assert.deepEqual(days.map((d) => d.date), ["2026-02-28", "2026-03-01", "2026-03-02"]);
  assert.equal(days[0]!.daily, null);
  assert.equal(days[1]!.restingHr, 51);
  assert.equal(days[2]!.restingHr, null); // no night: skewed value dropped
  assert.equal(days[1]!.wornMin, 1200); // 24 h minus 240 min without a reading
  assert.equal(days[1]!.fullDay, true);
  assert.equal(wornMinutes(null), null);
  assert.equal((await lastNight(db, "2026-03-05"))?.date, "2026-03-01");
  driver.close();
});

test("Body Battery levels of a period, oldest first", async () => {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  await db.insert(bodyBattery).values([
    { date: "2026-03-03", samples: "[[2000,40],[1000,60]]" },
    { date: "2026-03-02", samples: "[[500,80]]" },
    { date: "2026-02-01", samples: "[[100,90]]" },
  ]);
  assert.deepEqual(await listBodyBattery(db, "2026-03-01", "2026-03-31"), [
    { date: "2026-03-02", samples: [[500, 80]] },
    { date: "2026-03-03", samples: [[1000, 60], [2000, 40]] },
  ]);
});
