// Messages AI writes across the app, its only advice: the day (training, tonight's
// sleep, the last nights, recovery, strain, training load), the week against its plan, advice on the
// sessions ahead, a debrief of each new activity, and an alert when something needs attention.
// The app runs the selected local AI CLI with the facts (facts.ts) and this prompt.
//
// Stored in the table `insight` by date and place: the day's places on the day, "week" on its Monday,
// "session:<id>" on the session's date, "activity:<id>" on the activity's date.

import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { writeAll, type Db, type Write } from "../db/driver.ts";
import { insight } from "../db/schema.ts";
import { getSetting, setSetting, type Settings } from "../db/settings.ts";
import { addDays } from "../sync/dates.ts";
import { AI_PROVIDERS, type AiProvider } from "./providers.ts";
import { basisOf, dayFacts, type DayFacts } from "./facts.ts";

/** The day's messages, one per place in the app. */
export const PLACES = ["today", "tonight", "sleep", "recovery", "strain", "load", "health"] as const;
export type Place = (typeof PLACES)[number];
export type Message = { title: string; text: string; provider?: AiProvider };

/** What the AI answers. */
export type Answer = Record<Place, Message> & {
  week: Message;
  /** Empty unless something needs attention today. */
  alert: Message[];
  /** Advice for the sessions to adapt; the others are left out. */
  sessions: { id: number; text: string }[];
  activities: ({ id: number } & Message)[];
};

/** What a screen shows of a day. */
export type DayMessages = Partial<Record<Place | "alert", Message>> & {
  /** Advice by planned session id. */
  sessions: Record<number, string>;
  sessionProviders?: Record<number, AiProvider>;
};

/** Model and reasoning effort for the daily coaching messages. */
export const INSIGHT_MODEL = AI_PROVIDERS.openai.model;
export const INSIGHT_EFFORT = AI_PROVIDERS.openai.effort;
export const TITLE_MAX = 40;
export const TEXT_MAX = 280;
export const DEBRIEF_MAX = 420;

export const INSIGHT_SYSTEM = `You write the messages of Fenix, a personal health and training app fed by one runner's Garmin watch (road and trail running).
You receive the facts of the runner's day as JSON and return:
- today (Home): what to do with training today, given recovery and the session planned today, if any.
- tonight (Home and Sleep screen): sleep tonight: how long and when to go to bed, from their usual wake-up and last nights.
- sleep (Sleep screen): what to make of last night against the week (recentNights): time asleep against the need, bed and wake times and how regular they are, deep and REM sleep, time awake. Point out one pattern worth knowing, and what it changes. Leave tonight's bedtime to "tonight". If no night was recorded lately, say since when and why it matters.
- recovery (Recovery screen): why recovery is where it is today: the one or two things that drive it.
- strain (Strain screen): today's effort against the target recovery calls for. Before training: where the day stands and what the planned session will add. After: read the effort (how hard, which zones, against their usual days and the week).
- load (Home, training load): what form, fitness, fatigue and the load ratio mean for them now, with the next race and the plan in view. Explain a surprising figure (a high ratio after a break is not an overload).
- health (Health screen): the health markers over the last weeks (health): which sit in the runner's usual range, which moved and which way, sleep debt and regularity, stress, VO2 max, what their own nights say moves their HRV (hrvLevers). One thing to keep or to watch. If few nights were recorded, say what wearing the watch at night would add.
- week (Plan screen): the week so far against its plan (week): sessions done, partial or missed, distance and climbing against the plan and the usual week, what is left. From Saturday, a review and what to carry into next week.
- alert: empty, unless something needs attention today: resting HR well up together with HRV well down for days (possible illness), a load spike with poor recovery, nights much shorter for days. Then one message. Rare: most days have none.
- sessions: for the sessions of plan.today not done yet and plan.nextDays, advice only for those the facts call to adapt (ease, shorten, move, swap), with the session's id: one or two sentences on what to change and why. Leave out the sessions that are fine; often none.
- activities: a debrief for each activity of toDebrief, with its id: how it went against the session planned (planned) and against their similar runs before (similarBefore): pace, heart rate, metres per heartbeat, drift, climbing, laps. End with one takeaway. Up to ${DEBRIEF_MAX} characters.

How to write:
- Find what matters most and connect the facts: a short night and a falling HRV before intervals; a high load ratio that only comes from a return after a break; a run planned tomorrow that today's choice affects.
- Compare with the runner's own usual values (the "usual" fields, usualWeek, similarBefore), never with population norms. Use only figures from the facts; never invent one.
- If recovery is partial (no night recorded), say so only where it changes the advice.
- Each text: one or two sentences, at most ${TEXT_MAX} characters, except debriefs. Each title: two to five words that already say the point (not "Training" or "Sleep").
- Each message says something of its own: do not repeat across them.
- Plain, warm and direct, like a coach who knows them; second person; English. No jargon (say form, fitness, fatigue), no emoji, no lists, no em dashes, en dashes or decorative dot separators.
- appRules is what simple fixed rules would say: a baseline to agree with, refine or contradict. The runner never sees them: never mention them, nor "the app's" advice or session type.
- previousMessages are what you wrote the last days: follow on from them when it helps, never repeat them.
- aboutRunner is what the runner wrote about themself: take it into account.
- No medical diagnosis. If signs suggest illness, suggest easing off and watching how it evolves.`;

const message = (max = TEXT_MAX) => ({
  type: "object",
  properties: { title: { type: "string", maxLength: TITLE_MAX }, text: { type: "string", maxLength: max } },
  required: ["title", "text"],
  additionalProperties: false,
});

/** JSON Schema of the answer used by both providers. */
export const INSIGHT_SCHEMA = {
  type: "object",
  properties: {
    ...Object.fromEntries(PLACES.map((p) => [p, message()])),
    week: message(),
    alert: { type: "array", maxItems: 1, items: message() },
    sessions: {
      type: "array",
      items: { type: "object", properties: { id: { type: "integer" }, text: { type: "string", maxLength: TEXT_MAX } }, required: ["id", "text"], additionalProperties: false },
    },
    activities: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "integer" }, title: { type: "string", maxLength: TITLE_MAX }, text: { type: "string", maxLength: DEBRIEF_MAX } },
        required: ["id", "title", "text"],
        additionalProperties: false,
      },
    },
  },
  required: [...PLACES, "week", "alert", "sessions", "activities"],
  additionalProperties: false,
} as const;

export const insightPrompt = (facts: DayFacts) => `The facts of ${facts.weekday} ${facts.date}:\n${JSON.stringify(facts)}`;

/** Reads the structured final answer returned by either native runner. Process failures are handled by the native runner. */
export function readOpenAIOutput(stdout: string): Answer {
  let answer: unknown;
  try {
    answer = JSON.parse(stdout);
  } catch {
    throw new Error("The AI returned unexpected output.");
  }
  return checkAnswer(answer);
}

// Keep the display punctuation consistent, including in advice saved by earlier versions.
const prose = (s: string) => s.replace(/[ \t]*\u2014[ \t]*/g, ", ").replace(/(\d)\s*\u2013\s*(?=\d)/g, "$1 to ").replace(/[ \t]+\u2013[ \t]+/g, ", ").replace(/[ \t]*\u00b7[ \t]*/g, ", ");
const clean = (s: unknown, max: number) => (typeof s === "string" ? prose(s).trim().slice(0, max) : "");
const cleanMessage = (m: unknown, max = TEXT_MAX): Message => {
  const v = m as Partial<Message> | null | undefined;
  return { title: clean(v?.title, TITLE_MAX), text: clean(v?.text, max) };
};
const filled = (m: Message) => !!m.title && !!m.text;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function checkAnswer(value: unknown): Answer {
  const v = (value ?? {}) as Record<string, unknown>;
  const day = Object.fromEntries(PLACES.map((p) => [p, cleanMessage(v[p])])) as Record<Place, Message>;
  const week = cleanMessage(v.week);
  if (!PLACES.every((p) => filled(day[p])) || !filled(week)) throw new Error("The AI answer is missing a message.");
  return {
    ...day,
    week,
    alert: list(v.alert).map((m) => cleanMessage(m)).filter(filled).slice(0, 1),
    sessions: list(v.sessions)
      .map((s) => s as { id?: unknown; text?: unknown })
      .filter((s) => Number.isInteger(s?.id))
      .map((s) => ({ id: s.id as number, text: clean(s.text, TEXT_MAX) }))
      .filter((s) => s.text),
    activities: list(v.activities)
      .map((a) => a as { id?: unknown })
      .filter((a) => Number.isInteger(a?.id))
      .map((a) => ({ id: a.id as number, ...cleanMessage(a, DEBRIEF_MAX) }))
      .filter(filled),
  };
}

/** Where the answer goes: the day, its week, the sessions and activities it may speak of. */
export type Targets = {
  date: string;
  weekStart: string;
  sessions: { id: number; date: string }[];
  activities: { id: number; date: string }[];
};

export function targetsOf(f: DayFacts): Targets {
  return {
    date: f.date,
    weekStart: f.week.start,
    sessions: [...f.plan.today.filter((s) => s.status !== "done").map((s) => ({ id: s.id, date: f.date })), ...f.plan.nextDays.map((s) => ({ id: s.id, date: s.date }))],
    activities: f.toDebrief.map((a) => ({ id: a.id, date: a.date })),
  };
}

/** Saves an answer in one transaction: the screens never show half of it. */
export async function saveAnswer(db: Db, t: Targets, answer: Answer, basis: string): Promise<void> {
  const createdAt = new Date().toISOString();
  const put = (date: string, place: string, m: Message) => {
    const row = { title: m.title, text: m.text, basis, createdAt };
    return db.insert(insight).values({ date, place, ...row }).onConflictDoUpdate({ target: [insight.date, insight.place], set: row });
  };
  const sessionPlaces = t.sessions.map((s) => `session:${s.id}`);
  const writes: Write[] = [
    ...PLACES.map((place) => put(t.date, place, answer[place])),
    put(t.weekStart, "week", answer.week),
    // Alert and session advice are written again each time: what is not said any more goes.
    db.delete(insight).where(and(eq(insight.date, t.date), eq(insight.place, "alert"))),
  ];
  if (answer.alert[0]) writes.push(put(t.date, "alert", answer.alert[0]));
  if (sessionPlaces.length) writes.push(db.delete(insight).where(inArray(insight.place, sessionPlaces)));
  for (const s of answer.sessions) {
    const target = t.sessions.find((x) => x.id === s.id);
    if (target) writes.push(put(target.date, `session:${s.id}`, { title: "", text: s.text }));
  }
  for (const a of answer.activities) {
    const target = t.activities.find((x) => x.id === a.id);
    if (target) writes.push(put(target.date, `activity:${a.id}`, { title: a.title, text: a.text }));
  }
  await writeAll(db, writes);
}

// Version 5 was the first GPT prompt. New Claude messages carry an explicit basis prefix.
function messageProvider(basis: string): AiProvider | undefined {
  if (basis.startsWith("claude:") || /^\[[1-4],/.test(basis)) return "claude";
  return undefined; // GPT, including the untagged messages written by version 5.
}

function savedMessage(row: { title: string; text: string; basis: string }): Message {
  const provider = messageProvider(row.basis);
  return { title: prose(row.title), text: prose(row.text), ...(provider ? { provider } : {}) };
}

/** The messages of a day: its places, its alert, and advice for its sessions. */
export async function messagesOn(db: Db, date: string): Promise<DayMessages> {
  const rows = await db.select().from(insight).where(eq(insight.date, date));
  const out: DayMessages = { sessions: {} };
  for (const r of rows) {
    if (r.place.startsWith("session:")) {
      const id = Number(r.place.slice(8));
      out.sessions[id] = prose(r.text);
      const provider = messageProvider(r.basis);
      if (provider) (out.sessionProviders ??= {})[id] = provider;
    }
    else if (r.place === "alert" || (PLACES as readonly string[]).includes(r.place)) out[r.place as Place | "alert"] = savedMessage(r);
  }
  return out;
}

/** The message about a week (stored on its Monday), and advice for its sessions. */
export async function weekMessages(db: Db, start: string): Promise<{ week: Message | null; sessions: Record<number, string>; sessionProviders?: Record<number, AiProvider> }> {
  const rows = await db.select().from(insight).where(and(gte(insight.date, start), lte(insight.date, addDays(start, 6))));
  const week = rows.find((r) => r.date === start && r.place === "week");
  const sessions = rows.filter((r) => r.place.startsWith("session:"));
  const sessionProviders = Object.fromEntries(sessions.flatMap((r) => {
    const provider = messageProvider(r.basis);
    return provider ? [[Number(r.place.slice(8)), provider]] : [];
  }));
  return {
    week: week ? savedMessage(week) : null,
    sessions: Object.fromEntries(sessions.map((r) => [Number(r.place.slice(8)), prose(r.text)])),
    ...(Object.keys(sessionProviders).length ? { sessionProviders } : {}),
  };
}

/** AI debrief of an activity, if it wrote one. */
export async function activityMessage(db: Db, id: number): Promise<Message | null> {
  const r = (await db.select().from(insight).where(eq(insight.place, `activity:${id}`)).limit(1))[0];
  return r ? savedMessage(r) : null;
}

/** After a failed try, wait this long before trying again with the same facts. */
export const RETRY_MS = 60 * 60_000;

export type InsightRequest = { basis: string; targets: Targets; system: string; prompt: string; schema: string; model: string; effort: string };

/**
 * What to ask the AI for `date`, or null: turned off, messages already written from these facts, or the
 * same facts failed less than RETRY_MS ago. `force` asks again anyway (Settings, "Write now").
 */
export async function insightRequest(db: Db, date: string, force = false, provider: AiProvider = "openai"): Promise<InsightRequest | null> {
  const [settings, last] = await Promise.all([getSetting(db, "insights"), getSetting(db, "lastInsights")]);
  if (settings && !settings.enabled && !force) return null;
  const facts = await dayFacts(db, date, settings?.about ?? "");
  const basis = (provider === "claude" ? "claude:" : "") + basisOf(facts);
  if (!force && last?.basis === basis && (last.ok || Date.now() - Date.parse(last.at) < RETRY_MS)) return null;
  return { basis, targets: targetsOf(facts), system: INSIGHT_SYSTEM, prompt: insightPrompt(facts), schema: JSON.stringify(INSIGHT_SCHEMA), model: AI_PROVIDERS[provider].model, effort: AI_PROVIDERS[provider].effort };
}

/** Saves the AI answer (or the error) for a request. Returns how it went, in plain words. */
export async function settleInsights(db: Db, req: InsightRequest, answer: { stdout: string } | { error: string }): Promise<Settings["lastInsights"]> {
  const at = new Date().toISOString();
  let result: Settings["lastInsights"];
  try {
    if ("error" in answer) throw new Error(answer.error);
    await saveAnswer(db, req.targets, readOpenAIOutput(answer.stdout), req.basis);
    result = { at, ok: true, message: "Messages written.", basis: req.basis };
  } catch (e) {
    result = { at, ok: false, message: e instanceof Error ? e.message : String(e), basis: req.basis };
  }
  await setSetting(db, "lastInsights", result);
  return result;
}
