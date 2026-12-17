import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { activity, activityTrack } from "../db/schema.ts";
import { decodeFit, extractFit, fromBase64, toBase64 } from "./fit.ts";
import { packTracks, unpackFit } from "./pack.ts";
import { getActivity } from "./queries.ts";
import { parseActivityDetails } from "./details.ts";
import { parseActivityListItem, sportOf } from "./parse.ts";
import { activityFitZip, activityListItem } from "./fixtures.ts";

test("activity list item → row", () => {
  const r = parseActivityListItem(activityListItem(42, "2026-03-02", "trail_running"))!;
  assert.equal(r.id, 42);
  assert.equal(r.date, "2026-03-02");
  assert.equal(r.startLocal, "2026-03-02T08:00:00");
  assert.equal(r.startAt, "2026-03-02T07:00:00.000Z");
  assert.equal(r.sport, "trail");
  assert.equal(r.trainingLoad, 95.5);
  assert.deepEqual(JSON.parse(r.hrZonesS!), [60, 900, 1500, 500, 40]);
  assert.equal(parseActivityListItem({ activityId: "x" }), null);
});

test("sports: road groups road, track and treadmill", () => {
  assert.equal(sportOf("running"), "road");
  assert.equal(sportOf("track_running"), "road");
  assert.equal(sportOf("trail_running"), "trail");
  assert.equal(sportOf("soccer"), "other");
});

test("FIT file in a ZIP → 1 Hz track and laps", () => {
  const { track, laps } = decodeFit(extractFit(activityFitZip("2026-03-02")));
  assert.equal(track.t.length, 120);
  assert.equal(track.t[0], 0);
  assert.equal(track.t[119], 119);
  assert.ok(Math.abs(track.lat[0]! - 43.9) < 1e-5);
  assert.ok(Math.abs(track.lon[0]! - 4.8) < 1e-5);
  assert.equal(track.hr[8], 122);
  assert.equal(track.cadence[0], 172); // 86 strides/min = 172 steps/min
  assert.equal(laps.length, 2);
  assert.equal(laps[1]!.startS, 60);
  assert.equal(laps[1]!.avgHr, 140);
  assert.equal(laps[0]!.avgCadence, 172);
});

test("not a FIT file is rejected; base64 round trip", () => {
  assert.throws(() => decodeFit(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])));
  const bytes = activityFitZip("2026-03-02");
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});

test("details for the Stats tab come from Garmin's list item", () => {
  const d = parseActivityDetails(activityListItem(1, "2026-03-02"));
  assert.equal(d.elapsedS, 3120);
  assert.equal(d.maxSpeed, 5.1);
  assert.equal(d.strideCm, 112.5);
  assert.deepEqual(d.powerZonesS, [600, 0, 1200, 0, 0]);
  assert.equal(d.maxPower, null);
  assert.equal(parseActivityDetails({}).powerZonesS, null);
});

test("tracks stored plain are packed at the next sync, and read back the same", async () => {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  const fit = extractFit(activityFitZip("2026-06-30"));
  const { track, laps } = decodeFit(fit);
  await db.insert(activity).values({ id: 1, date: "2026-06-30", startLocal: "2026-06-30T18:00:00", startAt: "2026-06-30T16:00:00Z", typeKey: "running", sport: "road" });
  await db.insert(activityTrack).values({ activityId: 1, fit: toBase64(fit), track: JSON.stringify(track), laps: JSON.stringify(laps) });
  assert.deepEqual((await getActivity(db, 1))!.track, track, "plain rows are read as they are");

  assert.equal(await packTracks(db), 1);
  const row = (await db.select().from(activityTrack))[0]!;
  assert.equal(row.packed, true);
  assert.ok(row.track!.length < JSON.stringify(track).length / 2);
  assert.deepEqual(unpackFit(row.fit!, true), fit);
  assert.deepEqual((await getActivity(db, 1))!.track, track);
  assert.equal(await packTracks(db), 0, "nothing left to pack");
});
