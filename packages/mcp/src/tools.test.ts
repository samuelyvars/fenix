// The tools through a real MCP client, on a synthetic database (no personal data).

import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { addDays, createDb, migrate, newerSchema, parseActivityListItem, parseDailySummary, parseHrv, parseSleep, schema, setSetting } from "@fenix/core";
import { nodeSqliteDriver } from "@fenix/core/db/node";
import { activityListItem } from "../../core/src/activities/fixtures.ts";
import { dailySummaryItem, hrvItem, sleepItem } from "../../core/src/sync/fixtures.ts";
import { INSTRUCTIONS } from "./info.ts";
import { registerTools } from "./tools.ts";

const TODAY = "2026-12-12"; // a Saturday

async function setup(check?: () => Promise<void>) {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  // Ten weeks of runs every other day, health days with a night on the last 10 days.
  for (let i = 70, id = 1; i >= 1; i -= 2, id++) {
    const row = parseActivityListItem(activityListItem(id, addDays(TODAY, -i), id % 4 ? "running" : "trail_running"))!;
    await db.insert(schema.activity).values(row);
  }
  for (let i = 30; i >= 0; i--) {
    const d = addDays(TODAY, -i);
    await db.insert(schema.dailySummary).values(parseDailySummary(dailySummaryItem(d))!);
    if (i < 10) {
      await db.insert(schema.sleep).values(parseSleep(sleepItem(d))!);
      await db.insert(schema.hrv).values(parseHrv(hrvItem(d, 80 + (i % 3)))!);
    }
  }
  await setSetting(db, "heartRateProfile", { method: "HR_MAX", maxHr: 190, thresholdHr: 172, restingHr: 50, zoneFloors: [100, 120, 140, 160, 175], fetchedAt: TODAY });

  const server = new McpServer({ name: "test", version: "0" }, { instructions: INSTRUCTIONS });
  registerTools(server, db, { today: () => TODAY, check });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    return { error: r.isError ?? false, text: r.content[0]!.text, data: r.isError ? null : JSON.parse(r.content[0]!.text) };
  };
  return { client, call, db };
}

test("lists the tools, with read-only hints on reads", async () => {
  const { client } = await setup();
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "delete_goal_race", "delete_sessions", "get_activity", "get_athlete_profile", "get_health", "get_today",
    "get_training_load", "get_week", "list_activities", "list_goal_races", "plan_sessions", "save_goal_race", "update_session",
  ]);
  for (const t of tools) assert.equal(t.annotations?.readOnlyHint, t.name.startsWith("get_") || t.name.startsWith("list_"), t.name);
});

test("read tools answer with plain units", async () => {
  const { call } = await setup();
  const today = await call("get_today");
  assert.equal(today.data.date, TODAY);
  assert.equal(typeof today.data.readiness.score, "number");
  assert.equal(today.data.readiness.factors.length, 5);
  assert.ok(today.data.trainingLoad.fitness > 0);
  assert.ok(today.data.advice.some((a: { topic: string }) => a.topic === "Sleep"));

  const profile = await call("get_athlete_profile");
  assert.deepEqual(profile.data.heartRate.zones[1], { zone: 2, fromBpm: 120, toBpm: 139 });
  assert.equal(profile.data.weeklyAverage4Weeks.weeks, 4);
  assert.ok(profile.data.weeklyAverage4Weeks.distanceKm > 20);

  const list = await call("list_activities", { limit: 3 });
  assert.equal(list.data.activities.length, 3);
  const a = list.data.activities[0];
  assert.equal(a.date, addDays(TODAY, -2));
  assert.equal(a.distanceKm, 10);
  assert.match(a.pace, /^\d+:\d{2} \/km$/);

  const one = await call("get_activity", { id: a.id });
  assert.equal(one.data.id, a.id);
  assert.match((await call("get_activity", { id: 999 })).text, /No activity 999/);

  const load = await call("get_training_load", { days: 14 });
  assert.equal(load.data.days.length, 14);
  assert.equal(load.data.days.at(-1).date, TODAY);
  // A long range: days of the last 6 weeks, every week with its figures on its last day.
  const long = await call("get_training_load", { days: 70 });
  assert.equal(long.data.days.length, 42);
  assert.equal(long.data.weeks.length, 11);
  assert.ok(long.data.weeks.every((w: { fitness?: number }) => typeof w.fitness === "number"));
  assert.equal(long.data.weeks.at(-1).fitness, long.data.days.at(-1).fitness);

  const health = await call("get_health", { days: 3 });
  assert.equal(health.data.length, 3);
  assert.ok(health.data[2].sleep.duration);
  assert.ok(health.data[2].hrvMs >= 80);
});

test("the plan: sessions and races, written then read back", async () => {
  const { call } = await setup();
  const planned = await call("plan_sessions", {
    sessions: [
      { date: "2026-12-12", sport: "road", kind: "intervals", title: "6 × 1 km", distance_km: 10, target: "4:00 /km" },
      { date: "2026-12-13", sport: "trail", kind: "long", title: "Long trail", distance_km: 18, elevation_gain_m: 700 },
      { date: "2026-12-10", sport: "road", kind: "easy", title: "Easy 10 km", distance_km: 10 },
      { date: "2026-12-11", sport: "other", kind: "rest", title: "Rest" },
    ],
  });
  assert.equal(planned.data.created.length, 4);
  const byTitle = (t: string) => planned.data.created.find((s: { title: string }) => s.title === t);
  assert.deepEqual(planned.data.created.map((s: { date: string }) => s.date), ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  assert.equal(byTitle("Long trail").distanceKm, 18);

  // The run of the 10th (10 km) matches the easy session; today's intervals wait.
  const week = await call("get_week");
  assert.deepEqual(week.data.week, { start: "2026-12-07", end: "2026-12-13" });
  const status = Object.fromEntries(week.data.sessions.map((s: { date: string; status: string }) => [s.date, s.status]));
  assert.deepEqual(status, { "2026-12-10": "done", "2026-12-11": "rest", "2026-12-12": "today", "2026-12-13": "upcoming" });
  assert.equal(week.data.sessions.find((s: { date: string }) => s.date === "2026-12-10").completionPct, 100);
  assert.equal(week.data.totals.planned.distanceKm, 38);

  const today = await call("get_today");
  assert.equal(today.data.plannedToday[0].title, "6 × 1 km");

  const id = byTitle("6 × 1 km").id;
  const moved = await call("update_session", { id, date: "2026-12-14", duration_min: 55 });
  assert.equal(moved.data.updated.date, "2026-12-14");
  assert.equal(moved.data.updated.durationMin, 55);
  assert.equal(moved.data.updated.title, "6 × 1 km");

  // A session the watch did not record: done once marked.
  const doneSession = async () => (await call("get_week", { date: "2026-12-14" })).data.sessions[0];
  await call("update_session", { id, date: "2026-12-14", done: true });
  assert.deepEqual([(await doneSession()).status, (await doneSession()).markedDone], ["done", true]);
  await call("update_session", { id, done: false });
  assert.equal((await doneSession()).status, "upcoming");

  // Rewriting the 13th replaces its session.
  await call("plan_sessions", { sessions: [{ date: "2026-12-13", sport: "road", kind: "easy", title: "Easy 8 km", distance_km: 8 }], replace_days: true });
  const after = await call("get_week", { date: "2026-12-13" });
  assert.deepEqual(after.data.sessions.map((s: { title: string }) => s.title), ["Easy 10 km", "Rest", "Easy 8 km"]);

  assert.equal((await call("delete_sessions", { start: "2026-12-01", end: "2026-12-31" })).data.deleted, 4);
  assert.ok((await call("delete_sessions", {})).error);

  const race = await call("save_goal_race", { name: "Mountain Trail 42K", date: "2027-04-18", sport: "trail", distance_km: 42, elevation_gain_m: 2200, target_time: "6:30:00" });
  assert.equal(race.data.saved.targetTime, "6:30:00");
  const races = await call("list_goal_races");
  assert.equal(races.data[0].daysLeft, 127);
  assert.equal((await call("get_today")).data.nextRace.name, "Mountain Trail 42K");
  assert.ok((await call("save_goal_race", { name: "x" })).error);
  assert.match((await call("save_goal_race", { name: "x", date: "2027-01-01", sport: "road", target_time: "soon" })).text, /Invalid time/);
  assert.equal((await call("delete_goal_race", { id: race.data.saved.id })).data.deleted, race.data.saved.id);
  assert.ok((await call("delete_goal_race", { id: race.data.saved.id })).error);
});

test("invalid input is refused before reaching the database", async () => {
  const { call } = await setup();
  const r = await call("plan_sessions", { sessions: [{ date: "12/12/2026", sport: "road", kind: "easy", title: "x" }] });
  assert.ok(r.error);
  const k = await call("plan_sessions", { sessions: [{ date: "2026-12-12", sport: "road", kind: "fartlek", title: "x" }] });
  assert.ok(k.error);
});

test("activity detail: laps from 1, speed for team sports", async () => {
  const { call, db } = await setup();
  const speed = [1, 2, 6, 6, 1, 1];
  const track = {
    t: speed.map((_, i) => i), speed, dist: speed.map((_, i) => i * 3),
    lat: speed.map(() => 45), lon: speed.map(() => 5),
    alt: speed.map(() => null), hr: speed.map(() => 150), cadence: speed.map(() => null), power: speed.map(() => null),
  };
  const lap = { startS: 0, timerS: 3, distanceM: 9, avgSpeed: 3, gapSpeed: null, avgHr: 150, maxHr: 160, ascentM: null, descentM: null, avgPower: null, avgCadence: null };
  await db.insert(schema.activity).values(parseActivityListItem(activityListItem(900, TODAY, "soccer"))!);
  await db.insert(schema.activityTrack).values({ activityId: 900, track: JSON.stringify(track), laps: JSON.stringify([{ ...lap, index: 1 }, { ...lap, index: 2 }]) });
  const { data } = await call("get_activity", { id: 900 });
  assert.deepEqual(data.laps.map((l: { lap: number }) => l.lap), [1, 2]);
  assert.equal(data.speed.topSpeedKmh, 21.6);
  assert.equal(data.speed.sprintsAbove20Kmh, 1);
  assert.equal(data.pace, undefined);
  assert.equal(data.laps[0].avgSpeedKmh, 10.8);
});

test("a database migrated by a newer app is refused, with what to do", async () => {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  assert.equal(await newerSchema(driver), false);
  await driver.execute("INSERT INTO __migrations (id, applied_at) VALUES ('9999_from_the_future', 0)", []);
  assert.equal(await newerSchema(driver), true);

  const { call } = await setup(async () => {
    if (await newerSchema(driver)) throw new Error("Fenix was updated: restart ChatGPT desktop.");
  });
  const r = await call("get_today");
  assert.equal(r.error, true);
  assert.match(r.text, /restart ChatGPT desktop/);
});
