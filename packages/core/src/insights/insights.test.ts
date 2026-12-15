import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db/driver.ts";
import { migrate } from "../db/migrate.ts";
import { nodeSqliteDriver } from "../db/node-driver.ts";
import { activity, hrv, dailySummary, sleep } from "../db/schema.ts";
import { getSetting, setSetting } from "../db/settings.ts";
import { loadDay } from "../day/view.ts";
import { addDays } from "../sync/dates.ts";
import { basisOf, dayFacts } from "./facts.ts";
import { insightRequest, messagesOn, readClaudeOutput, settleInsights, type Messages } from "./messages.ts";

const TODAY = "2026-06-30";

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
  return db;
}

const run = (id: number, date: string) => ({
  id, date, name: "Easy run", startLocal: `${date}T18:00:00`, startAt: `${date}T16:00:00Z`, typeKey: "running", sport: "road" as const,
  distanceM: 8000, movingS: 2700, trainingLoad: 70,
});

const MESSAGES: Messages = {
  today: { title: "Keep it easy today", text: "A short night and a low HRV: an easy 40 minutes at most." },
  tonight: { title: "Bed by 22:30", text: "Make up for last night: 8 h 30 in bed, lights out at 22:30." },
  recovery: { title: "Short night, low HRV", text: "5 h 30 asleep and HRV at 62 against your usual 80 pull recovery down." },
};
const claudeSays = (structured: unknown, extra: object = {}) => JSON.stringify({ type: "result", is_error: false, result: "", structured_output: structured, ...extra });

test("the facts put today next to the runner's usual values", async () => {
  const db = await fixture();
  await setSetting(db, "insights", { enabled: true, about: "I run in the evening." });
  const f = await dayFacts(db, TODAY, "I run in the evening.");
  assert.equal(f.weekday, "Tuesday");
  assert.equal(f.aboutRunner, "I run in the evening.");
  assert.deepEqual(f.measures.hrvMs, { value: 62, usual: 80, vs: "below usual" });
  assert.deepEqual(f.measures.restingHrBpm, { value: 56, usual: 50, vs: "above usual" });
  assert.deepEqual(f.measures.asleepMin, { value: 330, usual: 450, vs: "below usual" });
  assert.equal(f.lastNight!.wake, "07:00");
  assert.equal(f.last7Days.length, 7);
  assert.ok(f.appRules.length > 0, "the fixed rules come along");
  assert.equal(f.recovery.partial, false);
});

test("the basis changes with an activity, not with steps", async () => {
  const db = await fixture();
  const before = basisOf(await dayFacts(db, TODAY, ""));
  await db.update(dailySummary).set({ steps: 15000 });
  assert.equal(basisOf(await dayFacts(db, TODAY, "")), before);
  await db.insert(activity).values(run(1, TODAY));
  assert.notEqual(basisOf(await dayFacts(db, TODAY, "")), before);
});

test("Claude's output: messages, or an error in plain words", () => {
  assert.deepEqual(readClaudeOutput(claudeSays(MESSAGES)), MESSAGES);
  assert.throws(() => readClaudeOutput(JSON.stringify({ is_error: true, result: "Not logged in · Please run /login" })), /not signed in/);
  assert.throws(() => readClaudeOutput(claudeSays({ today: MESSAGES.today })), /missing a message/);
  assert.throws(() => readClaudeOutput("oops"), /unexpected/);
  const long = readClaudeOutput(claudeSays({ ...MESSAGES, today: { title: "  Easy  ", text: "x".repeat(400) } }));
  assert.deepEqual([long.today.title, long.today.text.length], ["Easy", 280]);
});

test("messages are written once per set of facts, and show with the day", async () => {
  const db = await fixture();
  const req = (await insightRequest(db, TODAY))!;
  assert.match(req.prompt, /"hrvMs":\{"value":62/);
  await settleInsights(db, TODAY, req, { stdout: claudeSays(MESSAGES) });
  assert.deepEqual(await messagesOn(db, TODAY), MESSAGES);
  assert.deepEqual((await loadDay(db, TODAY, TODAY)).messages, MESSAGES);
  assert.equal(await insightRequest(db, TODAY), null, "same facts: nothing to write");
  assert.ok(await insightRequest(db, TODAY, true), "unless asked again");

  await db.insert(activity).values(run(2, TODAY));
  const next = (await insightRequest(db, TODAY))!;
  assert.match(next.prompt, /Easy run/);
  // A failure is kept, and the same facts are not tried again straight away.
  const failed = await settleInsights(db, TODAY, next, { error: "Claude Code not found." });
  assert.equal(failed.ok, false);
  assert.equal((await getSetting(db, "lastInsights"))!.message, "Claude Code not found.");
  assert.equal(await insightRequest(db, TODAY), null);
  assert.deepEqual(await messagesOn(db, TODAY), MESSAGES, "earlier messages stay");
});

test("turned off: nothing is asked", async () => {
  const db = await fixture();
  await setSetting(db, "insights", { enabled: false, about: "" });
  assert.equal(await insightRequest(db, TODAY), null);
  // Yesterday's messages follow along, to be continued rather than repeated.
  await setSetting(db, "insights", { enabled: true, about: "" });
  await settleInsights(db, addDays(TODAY, -1), (await insightRequest(db, addDays(TODAY, -1)))!, { stdout: claudeSays(MESSAGES) });
  const f = await dayFacts(db, TODAY, "");
  assert.equal(f.previousMessages.length, 3);
  assert.equal(f.previousMessages[0]!.date, addDays(TODAY, -1));
});
