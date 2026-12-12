import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Db } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import type { Activity } from "../activities/queries.ts";
import type { Readiness } from "../readiness/score.ts";
import { bandOf } from "../readiness/score.ts";
import { adaptation } from "./kinds.ts";
import { matchPlan } from "./match.ts";
import { createSessions, deleteGoalRace, deleteSessions, listGoalRaces, listPlanned, markSession, nextGoalRace, saveGoalRace, updateSession, type PlannedSession } from "./queries.ts";

async function freshDb(): Promise<Db> {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  return createDb(driver);
}

test("sessions: create, replace a day, update, delete", async () => {
  const db = await freshDb();
  const ids = await createSessions(db, [
    { date: "2026-12-14", sport: "road", kind: "easy", title: "Easy 8 km", distanceM: 8000, target: "zone 2" },
    { date: "2026-12-16", sport: "road", kind: "intervals", title: "6 × 1 km", description: "15 min warm-up, 6 × 1 km at 4:00 /km, 2 min jog" },
  ]);
  assert.equal(ids.length, 2);
  // Replacing the 14th leaves the 16th alone.
  await createSessions(db, [{ date: "2026-12-14", sport: "trail", kind: "long", title: "Long trail", distanceM: 18000, elevationGainM: 700 }], true);
  const all = await listPlanned(db, "2026-12-14", "2026-12-20");
  assert.deepEqual(all.map((s) => s.title), ["Long trail", "6 × 1 km"]);

  const up = await updateSession(db, all[1]!.id, { date: "2026-12-17", target: "4:00 /km" });
  assert.equal(up?.date, "2026-12-17");
  assert.equal(up?.title, "6 × 1 km");
  assert.notEqual(up?.updatedAt, up?.createdAt);
  assert.equal(await updateSession(db, 999, { title: "x" }), null);

  await assert.rejects(createSessions(db, [{ date: "14/12/2026", sport: "road", kind: "easy", title: "x" }]), /Invalid date/);
  await assert.rejects(createSessions(db, [{ date: "2026-12-14", sport: "road", kind: "easy", title: "x", distanceM: -5 }]), /positive/);
  await assert.rejects(deleteSessions(db, {}), /Give ids/);

  assert.equal(await deleteSessions(db, { start: "2026-12-15", end: "2026-12-31" }), 1);
  assert.equal(await deleteSessions(db, { ids: [all[0]!.id, 12345] }), 1);
  assert.equal((await listPlanned(db, "2026-01-01", "2027-01-01")).length, 0);
});

test("goal races: create, update, next one, delete", async () => {
  const db = await freshDb();
  const a = await saveGoalRace(db, { name: "Mountain Trail 42K", date: "2027-04-18", sport: "trail", distanceM: 42000, elevationGainM: 2200 });
  const c = await saveGoalRace(db, { name: "City Half Marathon", date: "2027-02-07", sport: "road", distanceM: 21097, priority: "C" });
  assert.equal(a?.priority, "A");
  await assert.rejects(saveGoalRace(db, { name: "No date" }), /needs a name, a date and a sport/);
  const moved = await saveGoalRace(db, { id: c!.id, targetTimeS: 5400 });
  assert.equal(moved?.targetTimeS, 5400);
  assert.equal(moved?.name, "City Half Marathon");
  const next = await nextGoalRace(db, "2026-12-12");
  assert.equal(next?.name, "City Half Marathon");
  assert.equal(next?.daysLeft, 57);
  assert.deepEqual((await listGoalRaces(db, "2027-03-01")).map((r) => r.name), ["Mountain Trail 42K"]);
  assert.equal(await deleteGoalRace(db, c!.id), true);
  assert.equal(await deleteGoalRace(db, c!.id), false);
  assert.equal(await nextGoalRace(db, "2027-05-01"), null);
});

const session = (id: number, date: string, kind: PlannedSession["kind"], distanceM: number | null, sport: PlannedSession["sport"] = "road"): PlannedSession =>
  ({ id, date, sport, kind, title: kind, description: null, distanceM, durationS: null, elevationGainM: null, target: null, doneAt: null, createdAt: "", updatedAt: "" });
const act = (id: number, date: string, distanceM: number, sport: Activity["sport"] = "road") => ({ id, date, sport, distanceM, movingS: 3000, durationS: 3000 }) as Activity;

test("planned vs done: matching, completion and status", () => {
  const sessions = [
    session(1, "2026-12-07", "easy", 8000),
    session(2, "2026-12-08", "long", 20000, "trail"),
    session(3, "2026-12-08", "recovery", 5000),
    session(4, "2026-12-09", "intervals", 10000),
    session(5, "2026-12-10", "rest", null),
    session(6, "2026-12-12", "tempo", 10000),
    session(7, "2026-12-13", "easy", 8000),
    session(8, "2026-12-11", "strength", null, "other"),
  ];
  const acts = [
    act(101, "2026-12-07", 8200),
    act(102, "2026-12-08", 5100), // the shake-out
    act(103, "2026-12-08", 14000, "trail"), // the long run, cut short
    act(104, "2026-12-11", 6000), // a run on a strength day: unplanned
  ];
  const { results, unplanned } = matchPlan(sessions, acts, "2026-12-12");
  const by = Object.fromEntries(results.map((r) => [r.session.id, r]));
  assert.equal(by[1]!.status, "done");
  assert.equal(by[2]!.activity?.id, 103);
  assert.equal(by[2]!.status, "partial");
  assert.equal(by[2]!.completion, 0.7);
  assert.equal(by[3]!.activity?.id, 102);
  assert.equal(by[4]!.status, "missed");
  assert.equal(by[5]!.status, "rest");
  assert.equal(by[6]!.status, "today");
  assert.equal(by[7]!.status, "upcoming");
  assert.equal(by[8]!.status, "missed"); // a run does not count as strength
  assert.deepEqual(unplanned.map((a) => a.id), [104]);
});

test("a session marked done by hand counts without an activity", async () => {
  const db = await freshDb();
  const [gym] = await createSessions(db, [{ date: "2026-12-11", sport: "other", kind: "strength", title: "Gym" }]);
  const status = async (acts: Activity[] = []) => matchPlan(await listPlanned(db, "2026-12-11", "2026-12-11"), acts, "2026-12-12").results.map((r) => r.status);
  assert.deepEqual(await status(), ["missed"]);
  await markSession(db, gym!, true);
  assert.deepEqual(await status(), ["done"]);

  // Planned again the same day, the gym session stays done; the new run does not become done.
  const [again] = await createSessions(db, [
    { date: "2026-12-11", sport: "other", kind: "strength", title: "Gym, legs" },
    { date: "2026-12-11", sport: "road", kind: "easy", title: "Easy 8 km", distanceM: 8000 },
  ], true);
  assert.deepEqual(await status(), ["done", "missed"]);
  await markSession(db, again!, false);
  assert.deepEqual(await status(), ["missed", "missed"]);

  // A run cut short counts as done once marked.
  const cut = { ...session(1, "2026-12-11", "easy", 10000), doneAt: "2026-12-11T18:00:00Z" };
  const [r] = matchPlan([cut], [act(101, "2026-12-11", 5000)], "2026-12-12").results;
  assert.deepEqual([r!.status, r!.completion, r!.activity?.id], ["done", 0.5, 101]);
});

const ready = (score: number, night = true) => ({ score, band: bandOf(score), night }) as Readiness;

test("adaptation to readiness", () => {
  assert.equal(adaptation("intervals", ready(80)), null);
  assert.equal(adaptation("easy", ready(20)), null);
  assert.equal(adaptation("intervals", null), null);
  assert.match(adaptation("intervals", ready(20))!, /^Readiness is low: swap for 30-40 min easy/);
  assert.match(adaptation("long", ready(50, false))!, /^Readiness is moderate \(score from training load only\): keep the long run easy/);
  assert.match(adaptation("tempo", ready(50))!, /two thirds of the work/);
  assert.equal(adaptation("race", ready(50)), null);
  assert.match(adaptation("race", ready(20))!, /start conservatively/);
});
