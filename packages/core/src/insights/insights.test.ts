import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { activity, activityTrack, dailySummary, hrv, insight, plannedSession, sleep } from "../db/schema.ts";
import { getSetting, setSetting } from "../db/settings.ts";
import { loadDay } from "../day/view.ts";
import { strain } from "../metrics/strain.ts";
import { addDays } from "../sync/dates.ts";
import { basisOf, dayFacts } from "./facts.ts";
import { activityMessage, insightRequest, messagesOn, readAnswer, settleInsights, weekMessages, type Answer } from "./messages.ts";

const TODAY = "2026-06-30"; // a Tuesday
const MONDAY = "2026-06-29";

async function fixture() {
  const driver = nodeSqliteDriver(":memory:");
  await migrate(driver);
  const db = createDb(driver);
  for (let i = 10; i >= 0; i--) {
    const date = addDays(TODAY, -i);
    await db.insert(dailySummary).values({ date, steps: 8000, hrResting: i ? 50 : 56 });
    await db.insert(sleep).values({ date, sleepS: (i ? 7.5 : 5.5) * 3600, awakeS: 900, needMin: 480, startLocal: `${addDays(date, -1)}T23:10:00`, endLocal: `${date}T07:00:00` });
    await db.insert(hrv).values({ date, lastNightAvg: i ? 80 : 62 });
  }
  await db.insert(plannedSession).values([
    { id: 1, date: TODAY, kind: "easy", sport: "road", title: "Easy run", distanceM: 8000 },
    { id: 2, date: addDays(TODAY, 1), kind: "intervals", sport: "road", title: "6 × 1 km", distanceM: 10000 },
  ]);
  return db;
}

const run = (id: number, date: string, o: { km?: number; min?: number } = {}) => ({
  id, date, name: "Easy run", startLocal: `${date}T18:00:00`, startAt: `${date}T16:00:00Z`, typeKey: "running", sport: "road" as const,
  distanceM: (o.km ?? 8) * 1000, movingS: (o.min ?? 45) * 60, durationS: (o.min ?? 45) * 60, avgSpeed: ((o.km ?? 8) * 1000) / ((o.min ?? 45) * 60),
  avgHr: 140, trainingLoad: 70,
});

const m = (title: string) => ({ title, text: `${title}: what the facts say.` });
const ANSWER: Answer = {
  today: m("Keep it easy today"),
  tonight: m("Bed by 22:30"),
  sleep: m("Two hours short"),
  recovery: m("Short night, low HRV"),
  strain: m("Room for the easy run"),
  load: m("Fitness holding"),
  health: m("Markers steady"),
  week: m("One session in"),
  alert: [],
  sessions: [{ id: 2, text: "Move the intervals to Thursday: two short nights in a row." }],
  activities: [],
};
const claudeSays = (answer: unknown) => JSON.stringify(answer);

test("the facts put today next to the runner's usual values", async () => {
  const db = await fixture();
  const f = await dayFacts(db, TODAY, "I run in the evening.");
  assert.equal(f.weekday, "Tuesday");
  assert.equal(f.aboutRunner, "I run in the evening.");
  assert.deepEqual(f.measures.hrvMs, { value: 62, usual: 80, usualRange: [76, 84], vs: "below usual range" });
  assert.deepEqual(f.measures.restingHrBpm, { value: 56, usual: 50, usualRange: [49, 51], vs: "above usual range" });
  assert.deepEqual(f.measures.asleepMin, { value: 330, usual: 450, usualRange: [428, 473], vs: "below usual range" });
  assert.equal(f.lastNight!.wake, "07:00");
  assert.equal(f.recentNights.length, 7);
  assert.deepEqual([f.recentNights.at(-1)!.date, f.recentNights.at(-1)!.asleepMin, f.recentNights.at(-1)!.bed], [TODAY, 330, "23:10"]);
  assert.equal(f.last7Days.length, 7);
  assert.ok(f.appRules.length > 0, "the fixed rules come along");
  assert.deepEqual(f.plan.today.map((s) => s.id), [1]);
  assert.deepEqual(f.plan.nextDays.map((s) => s.id), [2]);
  assert.equal(f.week.start, MONDAY);
  assert.deepEqual(f.week.sessions.map((s) => [s.id, s.status]), [[1, "today"], [2, "upcoming"]]);
});

test("an activity: strain, zones, and a debrief against similar runs", async () => {
  const db = await fixture();
  const before = basisOf(await dayFacts(db, TODAY, ""));
  await db.update(dailySummary).set({ steps: 15000 });
  assert.equal(basisOf(await dayFacts(db, TODAY, "")), before, "steps do not call for new messages");

  await db.insert(activity).values([run(10, addDays(TODAY, -20), { min: 48 }), { ...run(11, TODAY), hrZonesS: "[300,1800,600,0,0]" }]);
  await db.insert(activityTrack).values({ activityId: 11, laps: JSON.stringify([{ index: 0, startS: 0, timerS: 330, distanceM: 1000, avgSpeed: 1000 / 330, avgHr: 135, ascentM: 4 }]) });
  const f = await dayFacts(db, TODAY, "");
  assert.notEqual(basisOf(f), before);
  assert.deepEqual([f.strain.today, f.strain.easyMin, f.strain.hardMin], [strain(70), 45, 0]);
  const d = f.toDebrief.find((a) => a.id === 11)!;
  assert.deepEqual([d.pacePerKm, d.zonesMin, d.planned?.title, d.planned?.completionPct], ["5:38", [5, 30, 10, 0, 0], "Easy run", 100]);
  assert.deepEqual(d.laps, [{ km: 1, min: 5.5, pacePerKm: "5:30", avgHr: 135, ascentM: 4 }]);
  assert.deepEqual([d.similarBefore?.count, d.similarBefore?.pacePerKm], [1, "6:00"]);
  assert.equal(f.toDebrief.some((a) => a.id === 10), false, "older activities are not debriefed");
  assert.equal(f.week.sessions[0]!.status, "done");
});

test("Claude's structured output is checked before it is saved", () => {
  assert.deepEqual(readAnswer(claudeSays(ANSWER)), ANSWER);
  const punctuation = readAnswer(claudeSays({ ...ANSWER, today: { title: "Easy \u2014 steady", text: "Run 4\u20135 km \u2014 keep it easy \u00b7 finish relaxed." } }));
  assert.deepEqual(punctuation.today, { title: "Easy, steady", text: "Run 4 to 5 km, keep it easy, finish relaxed." });
  assert.throws(() => readAnswer(claudeSays({ today: ANSWER.today })), /missing a message/);
  assert.throws(() => readAnswer("oops"), /unexpected/);
  assert.throws(() => readAnswer("null"), /missing a message/);
  const odd = readAnswer(claudeSays({ ...ANSWER, today: { title: "  Easy  ", text: "x".repeat(400) }, sessions: [null, { id: "2", text: "?" }], alert: [m("A"), m("B")] }));
  assert.deepEqual([odd.today.title, odd.today.text.length, odd.sessions, odd.alert.length], ["Easy", 280, [], 1]);
});

test("messages are written once per set of facts, each where it belongs", async () => {
  const db = await fixture();
  await db.insert(activity).values(run(11, TODAY));
  // The same facts, written by another model before: Claude writes them again.
  await setSetting(db, "lastInsights", { at: new Date().toISOString(), ok: true, message: "Messages written.", basis: basisOf(await dayFacts(db, TODAY, "")) });
  const req = (await insightRequest(db, TODAY))!;
  assert.equal(req.model, "sonnet");
  assert.equal(req.effort, "high");
  assert.match(req.prompt, /"hrvMs":\{"value":62/);
  assert.deepEqual(req.targets.sessions, [{ id: 2, date: addDays(TODAY, 1) }], "a session done needs no advice");
  const answer = { ...ANSWER, alert: [m("Resting HR up three days")], activities: [{ id: 11, ...m("Steady and easy") }, { id: 99, ...m("Not ours") }] };
  await settleInsights(db, req, { stdout: claudeSays(answer) });

  const day = await messagesOn(db, TODAY);
  assert.deepEqual([day.today, day.load, day.alert], [ANSWER.today, ANSWER.load, m("Resting HR up three days")]);
  assert.deepEqual((await loadDay(db, TODAY, TODAY)).messages.strain, ANSWER.strain);
  assert.deepEqual(await weekMessages(db, MONDAY), { week: ANSWER.week, sessions: { 2: ANSWER.sessions[0]!.text } });
  assert.deepEqual(await activityMessage(db, 11), m("Steady and easy"));
  assert.equal(await activityMessage(db, 99), null, "only activities it was asked about");
  assert.equal(await insightRequest(db, TODAY), null, "same facts: nothing to write");
  assert.ok(await insightRequest(db, TODAY, true), "unless asked again");

  // Written again: what is not said any more goes (alert, session advice); the rest is replaced.
  await db.insert(activity).values(run(12, TODAY, { km: 3, min: 20 }));
  const next = (await insightRequest(db, TODAY))!;
  await settleInsights(db, next, { stdout: claudeSays({ ...ANSWER, sessions: [] }) });
  const again = await messagesOn(db, TODAY);
  assert.equal(again.alert, undefined);
  assert.deepEqual((await weekMessages(db, MONDAY)).sessions, {});
  assert.deepEqual(await activityMessage(db, 11), m("Steady and easy"), "a debrief stays until it is rewritten");
});

test("a failure is kept and not tried again straight away", async () => {
  const db = await fixture();
  const req = (await insightRequest(db, TODAY))!;
  const failed = await settleInsights(db, req, { error: "Claude Code not found." });
  assert.equal(failed.ok, false);
  assert.equal((await getSetting(db, "lastInsights"))!.message, "Claude Code not found.");
  assert.equal(await insightRequest(db, TODAY), null);
  assert.deepEqual(await messagesOn(db, TODAY), { sessions: {} });
});

test("turned off: nothing is asked; yesterday's day messages follow along", async () => {
  const db = await fixture();
  await setSetting(db, "insights", { enabled: false, about: "" });
  assert.equal(await insightRequest(db, TODAY), null);
  await setSetting(db, "insights", { enabled: true, about: "" });
  await settleInsights(db, (await insightRequest(db, addDays(TODAY, -1)))!, { stdout: claudeSays(ANSWER) });
  const f = await dayFacts(db, TODAY, "");
  assert.deepEqual(f.previousMessages.map((x) => x.place).sort(), ["health", "load", "recovery", "sleep", "strain", "today", "tonight", "week"].sort());
});

test("messages from another model stay in the database but are neither shown nor sent to Claude", async () => {
  const db = await fixture();
  const yesterday = addDays(TODAY, -1);
  await settleInsights(db, (await insightRequest(db, yesterday))!, { stdout: claudeSays(ANSWER) });
  await settleInsights(db, (await insightRequest(db, TODAY))!, { stdout: claudeSays(ANSWER) });
  await db.insert(insight).values({ date: TODAY, place: "activity:11", ...m("Old debrief"), basis: "[5,1]", createdAt: "2026-06-30T08:00:00Z" });
  const old = await db.select().from(insight);
  for (const basis of ["[5,1]", "gpt-6.2-terra:[5,1]"]) {
    await db.update(insight).set({ basis });
    assert.deepEqual(await messagesOn(db, TODAY), { sessions: {} });
    assert.deepEqual(await weekMessages(db, MONDAY), { week: null, sessions: {} });
    assert.equal(await activityMessage(db, 11), null);
    assert.deepEqual((await dayFacts(db, TODAY, "")).previousMessages, []);
  }
  assert.equal((await db.select().from(insight)).length, old.length);

  await db.update(insight).set({ basis: "[4,1]" });
  assert.deepEqual((await messagesOn(db, TODAY)).today, ANSWER.today, "Claude's first messages had no prefix");
});
