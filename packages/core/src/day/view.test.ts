import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { activity, dailySummary, hrv, sleep } from "../db/schema.ts";
import { strain, strainTarget } from "../metrics/strain.ts";
import { addDays } from "../sync/dates.ts";
import { RANGE_READINGS, normalRange } from "../health/range.ts";
import { loadDay, trend } from "./view.ts";

const TODAY = "2026-06-30";

test("strain grows with load and never passes 21", () => {
  assert.equal(strain(0), 0);
  assert.equal(strain(180), 13.3);
  assert.ok(strain(100) - strain(0) > strain(300) - strain(200));
  assert.ok(strain(5000) <= 21);
});

test("strain target follows recovery", () => {
  assert.deepEqual(strainTarget(80), [14, 18]);
  assert.deepEqual(strainTarget(20), [0, 8]);
  assert.equal(strainTarget(null), null);
});

test("a trend needs enough readings and knows which way is better", () => {
  assert.equal(trend(50, [50, 50, null, 50], "down"), null);
  assert.equal(trend(51, [50, 50, 50, 50, 50], "down")!.direction, "same");
  // A flat history still gets a range: ±5 % of the usual value.
  assert.deepEqual(trend(60, [50, 50, 50, 50, 50], "down"), { value: 60, usual: 50, low: 47.5, high: 52.5, direction: "up", tone: "bad" });
  assert.equal(trend(60, [50, 50, 50, 50, 50], null)!.tone, "neutral");
});

test("the normal range holds 8 readings out of 10, from the most recent ones", () => {
  const r = normalRange([40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50])!;
  assert.equal(r.usual, 45);
  assert.equal(r.low, 41);
  assert.equal(r.high, 49);
  // Only the last RANGE_READINGS count: an old period of other values is forgotten.
  const old = Array(100).fill(30);
  assert.equal(normalRange([...old, ...Array(RANGE_READINGS).fill(60)])!.usual, 60);
  assert.equal(normalRange([1, 2, null, 3]), null);
  // Inside the range, neither better nor worse.
  assert.deepEqual(trend(47, [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50], "up")!.tone, "neutral");
});

async function fixture() {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  // 10 usual days, then a better night today and one session.
  for (let i = 10; i >= 0; i--) {
    const date = addDays(TODAY, -i);
    await db.insert(dailySummary).values({ date, steps: 8000, hrResting: i ? 50 : 44 });
    await db.insert(sleep).values({ date, sleepS: (i ? 7 : 8) * 3600, awakeS: 1200, needMin: 480, score: 75, startLocal: `${addDays(date, -1)}T23:00:00`, endLocal: `${date}T07:00:00` });
    await db.insert(hrv).values({ date, lastNightAvg: i ? 80 : 95 });
  }
  const session = (id: number, date: string, load: number) => ({
    id, date, startLocal: `${date}T12:00:00`, startAt: `${date}T10:00:00Z`, typeKey: "running", sport: "road" as const,
    trainingLoad: load, elevationGainM: 100, hrZonesS: "[60,600,300,120,0]",
  });
  await db.insert(activity).values([session(1, addDays(TODAY, -2), 100), session(2, TODAY, 180), session(3, addDays(TODAY, 1), 400)]);
  return db;
}

test("a day gathers recovery, sleep, strain and comparisons", async () => {
  const d = await loadDay(await fixture(), TODAY, TODAY);
  assert.deepEqual(d.sleep, { performance: 100, needMin: 480, efficiency: 96 });
  assert.equal(d.effort.strain, 13.3);
  assert.deepEqual([d.effort.lowZonesS, d.effort.highZonesS], [960, 120]);
  assert.equal(d.trends.hrv!.tone, "good");
  assert.deepEqual([d.trends.restingHr!.direction, d.trends.restingHr!.tone], ["down", "good"]);
  assert.equal(d.trends.load, null, "one earlier session is not enough to compare");
  assert.equal(d.week.length, 7);
  assert.deepEqual([d.week[4]!.strain, d.week[5]!.strain, d.week[6]!.strain], [strain(100), 0, 13.3]);
});

test("a past day ignores what came later", async () => {
  const d = await loadDay(await fixture(), addDays(TODAY, -1), TODAY);
  assert.equal(d.activities.length, 0);
  assert.equal(d.effort.strain, 0);
  assert.equal(d.recovery.date, addDays(TODAY, -1));
});

test("a day without a night keeps the last recorded one", async () => {
  const d = await loadDay(await fixture(), addDays(TODAY, 3), addDays(TODAY, 3));
  assert.equal(d.sleep, null);
  assert.equal(d.lastNight!.date, TODAY);
  assert.equal(d.recovery.night, false);
  assert.equal(d.trends.hrv, null);
});
