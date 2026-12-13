import { test } from "node:test";
import assert from "node:assert/strict";
import * as f from "./fixtures.ts";
import {
  parseBodyBattery,
  parseDailySummary,
  parseHeartRateDay,
  parseHeartRateZones,
  parseHrv,
  parseSleep,
  parseVo2max,
} from "./parse.ts";

test("daily summary → row (durations in minutes)", () => {
  const r = parseDailySummary(f.dailySummaryItem("2026-03-02"))!;
  assert.equal(r.date, "2026-03-02");
  assert.equal(r.steps, 10234);
  assert.equal(r.hrResting, 52);
  assert.equal(r.stressAvg, 28);
  assert.equal(r.stressHighMin, 50);
  assert.equal(r.stressUnmeasuredMin, 240);
  assert.equal(r.bodyBatteryMax, 88);
  assert.equal(r.respirationAvg, 14);
  assert.equal(r.spo2Avg, null);
});

test("daily summary: Garmin's 'no reading' values become null, never 0", () => {
  const r = parseDailySummary(f.dailySummaryEmptyish("2026-03-02"))!;
  assert.equal(r.stressAvg, null); // -1 in Garmin's response
  assert.equal(r.hrResting, null);
  assert.equal(r.bodyBatteryMin, null);
  assert.equal(r.steps, 0); // a real 0
  assert.equal(parseDailySummary({}), null);
});

test("sleep → row, with UTC and local times", () => {
  const r = parseSleep(f.sleepItem("2026-03-02"))!;
  assert.equal(r.startAt, "2026-03-01T23:10:00.000Z");
  assert.equal(r.endAt, "2026-03-02T06:40:00.000Z");
  assert.equal(r.startLocal, "2026-03-02T00:10:00");
  assert.equal(r.sleepS, 25_200);
  assert.equal(r.score, 81);
  assert.equal(r.scoreQualifier, "GOOD");
  assert.equal(r.needMin, 500);
});

test("sleep: a night without the watch gives no row", () => {
  assert.equal(parseSleep(f.sleepEmptyItem()), null);
  assert.equal(parseSleep({ ...f.sleepItem("2026-03-02"), sleepTimeSeconds: 0 }), null);
});

test("HRV → row; nothing to keep without a reading or weekly average", () => {
  const r = parseHrv(f.hrvItem("2026-03-02"))!;
  assert.equal(r.lastNightAvg, 82);
  assert.equal(r.baselineBalancedLow, 68);
  assert.equal(r.status, "BALANCED");
  assert.ok(parseHrv(f.hrvItem("2026-03-02", null))); // weekly average only
  assert.equal(parseHrv({ ...f.hrvItem("2026-03-02", null), weeklyAvg: null }), null);
});

test("Body Battery: readings without a level are dropped", () => {
  const r = parseBodyBattery(f.bodyBatteryItem("2026-03-02", [40, null, 60]))!;
  const samples = JSON.parse(r.samples) as [number, number][];
  assert.deepEqual(samples.map((s) => s[1]), [40, 60]);
  assert.equal(parseBodyBattery(f.bodyBatteryItem("2026-03-02", [null, null])), null);
});

test("heart rate through the day: readings without a value removed", () => {
  const r = parseHeartRateDay(f.heartRateDayItem("2026-03-02"))!;
  assert.equal(r.date, "2026-03-02");
  assert.deepEqual([r.minHr, r.maxHr], [72, 140]);
  assert.deepEqual((JSON.parse(r.samples) as [number, number][]).map((s) => s[1]), [72, 95, 140, 88]);
  assert.equal(parseHeartRateDay(f.heartRateDayItem("2026-03-02", [null, null])), null);
  assert.equal(parseHeartRateDay({ calendarDate: "2026-03-02", heartRateValues: null }), null);
});

test("VO2 max: precise value, sport", () => {
  assert.deepEqual(parseVo2max(f.vo2maxItem("2026-03-02", 57.9)), [{ date: "2026-03-02", sport: "running", value: 57.9 }]);
  assert.deepEqual(parseVo2max({ generic: null, cycling: null }), []);
});

test("heart rate zones → profile", () => {
  const p = parseHeartRateZones(f.heartRateZones, "2026-03-02T08:00:00Z")!;
  assert.equal(p.maxHr, 200);
  assert.equal(p.thresholdHr, 178);
  assert.equal(p.restingHr, 50);
  assert.deepEqual(p.zoneFloors, [100, 120, 140, 160, 180]);
  assert.equal(parseHeartRateZones([], "x"), null);
});
