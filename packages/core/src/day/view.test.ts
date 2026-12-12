import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { activity, dailySummary, hrv, sleep } from "../db/schema.ts";
import { strain, strainAdvice, strainTarget } from "../metrics/strain.ts";
import { addDays } from "../sync/dates.ts";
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
  assert.equal(strainAdvice(10, 80)!.title, "4.0 below your target");
  assert.equal(strainAdvice(15, 80)!.title, "Target reached");
  assert.equal(strainAdvice(0, 20)!.title, "Within your limit");
  assert.equal(strainAdvice(12, 20)!.title, "Above your target");
});

test("a trend needs enough readings and knows which way is better", () => {
  assert.equal(trend(50, [50, 50, null, 50], "down"), null);
  assert.equal(trend(51, [50, 50, 50, 50, 50], "down")!.direction, "same");
  assert.deepEqual(trend(60, [50, 50, 50, 50, 50], "down"), { usual: 50, direction: "up", tone: "bad" });
  assert.equal(trend(60, [50, 50, 50, 50, 50], null)!.tone, "neutral");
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
  assert.ok(d.advice.length > 0);
});

test("a past day ignores what came later and gives no advice", async () => {
  const d = await loadDay(await fixture(), addDays(TODAY, -1), TODAY);
  assert.equal(d.activities.length, 0);
  assert.equal(d.effort.strain, 0);
  assert.equal(d.recovery.date, addDays(TODAY, -1));
  assert.deepEqual(d.advice, []);
});

test("a day without a night keeps the last recorded one", async () => {
  const d = await loadDay(await fixture(), addDays(TODAY, 3), addDays(TODAY, 3));
  assert.equal(d.sleep, null);
  assert.equal(d.lastNight!.date, TODAY);
  assert.equal(d.recovery.night, false);
  assert.equal(d.trends.hrv, null);
});
