// Messages Claude writes about the day, in place of the app's fixed rules: what to make of today's
// recovery, what to do with training, and when to go to bed. The app runs Claude Code (`claude -p`) with
// the facts (facts.ts) and this prompt; the rules stay as the fallback when no message is there.

import { eq } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { insight } from "../db/schema.ts";
import { getSetting, setSetting, type Settings } from "../db/settings.ts";
import { basisOf, dayFacts, type DayFacts } from "./facts.ts";

export const PLACES = ["today", "tonight", "recovery"] as const;
export type Place = (typeof PLACES)[number];
export type Message = { title: string; text: string };
export type Messages = Record<Place, Message>;

/** Claude Code model alias: fast enough to run after a sync, good enough to connect the dots. */
export const INSIGHT_MODEL = "sonnet";
export const TITLE_MAX = 40;
export const TEXT_MAX = 280;

export const INSIGHT_SYSTEM = `You write the short messages of Fenix, a personal health and training app fed by one runner's Garmin watch (road and trail running).
You receive the facts of the runner's day as JSON and return three messages:
- today (Home): what to do with training today, given recovery and the session planned today, if any.
- tonight (Home): sleep tonight: how long and when to go to bed, from their usual wake-up and last nights.
- recovery (Recovery screen): why recovery is where it is today: the one or two things that drive it.

How to write:
- Find what matters most today and connect the facts: a short night and a falling HRV before intervals; a high load ratio that only comes from a return after a break; a run planned tomorrow that today's choice affects.
- Compare with the runner's own usual values (the "usual" fields), never with population norms. Use only figures from the facts; never invent one.
- If recovery is partial (no night recorded), say so only where it changes the advice.
- Each text: one or two sentences, at most ${TEXT_MAX} characters. Each title: two to five words that already say the point (not "Training" or "Sleep").
- Plain, warm and direct, like a coach who knows them; second person; English. No jargon (say form, fitness, fatigue), no emoji, no lists.
- appRules is what the app's fixed rules say: agree, refine or contradict them when the facts call for it.
- previousMessages are what you wrote the last days: follow on from them when it helps, never repeat them.
- aboutRunner is what the runner wrote about themself: take it into account.
- No medical diagnosis. If signs suggest illness (resting HR well up, HRV well down), suggest easing off and watching how it evolves.`;

/** JSON Schema of the answer (Claude Code's --json-schema). */
export const INSIGHT_SCHEMA = {
  type: "object",
  properties: Object.fromEntries(
    PLACES.map((p) => [
      p,
      {
        type: "object",
        properties: { title: { type: "string", maxLength: TITLE_MAX }, text: { type: "string", maxLength: TEXT_MAX } },
        required: ["title", "text"],
        additionalProperties: false,
      },
    ]),
  ),
  required: [...PLACES],
  additionalProperties: false,
} as const;

export const insightPrompt = (facts: DayFacts) => `The facts of ${facts.weekday} ${facts.date}:\n${JSON.stringify(facts)}`;

/**
 * Reads what `claude -p --output-format json --json-schema …` printed: the messages, or an error in plain
 * words (not signed in, usage limit…).
 */
export function readClaudeOutput(stdout: string): Messages {
  let out: { is_error?: boolean; result?: string; structured_output?: unknown };
  try {
    out = JSON.parse(stdout);
  } catch {
    throw new Error(`Claude Code answered something unexpected: ${stdout.slice(0, 200)}`);
  }
  if (out.is_error) {
    const said = out.result ?? "unknown error";
    throw new Error(/not logged in|\/login/i.test(said) ? "Claude Code is not signed in: run `claude` once in Terminal and sign in." : `Claude Code: ${said}`);
  }
  return checkMessages(out.structured_output);
}

function checkMessages(value: unknown): Messages {
  const v = value as Record<string, Partial<Message>> | null;
  const clean = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
  const messages = Object.fromEntries(PLACES.map((p) => [p, { title: clean(v?.[p]?.title, TITLE_MAX), text: clean(v?.[p]?.text, TEXT_MAX) }])) as Messages;
  if (PLACES.some((p) => !messages[p].title || !messages[p].text)) throw new Error("Claude Code's answer is missing a message.");
  return messages;
}

export async function saveMessages(db: Db, date: string, messages: Messages, basis: string): Promise<void> {
  const createdAt = new Date().toISOString();
  for (const place of PLACES) {
    const row = { ...messages[place], basis, createdAt };
    await db.insert(insight).values({ date, place, ...row }).onConflictDoUpdate({ target: [insight.date, insight.place], set: row });
  }
}

/** The messages of a day, by place (none when Claude has not written any). */
export async function messagesOn(db: Db, date: string): Promise<Partial<Messages>> {
  const rows = await db.select().from(insight).where(eq(insight.date, date));
  return Object.fromEntries(rows.filter((r) => (PLACES as readonly string[]).includes(r.place)).map((r) => [r.place, { title: r.title, text: r.text }]));
}

/** Facts the latest messages of a day were written from; null without any. */
export async function basisOn(db: Db, date: string): Promise<string | null> {
  return (await db.select({ basis: insight.basis }).from(insight).where(eq(insight.date, date)).limit(1))[0]?.basis ?? null;
}

/** After a failed try, wait this long before trying again with the same facts. */
export const RETRY_MS = 60 * 60_000;

export type InsightRequest = { basis: string; system: string; prompt: string; schema: string; model: string };

/**
 * What to ask Claude for `date`, or null: turned off, messages already written from these facts, or the
 * same facts failed less than RETRY_MS ago. `force` asks again anyway (Settings, "Write now").
 */
export async function insightRequest(db: Db, date: string, force = false): Promise<InsightRequest | null> {
  const [settings, last] = await Promise.all([getSetting(db, "insights"), getSetting(db, "lastInsights")]);
  if (settings && !settings.enabled && !force) return null;
  const facts = await dayFacts(db, date, settings?.about ?? "");
  const basis = basisOf(facts);
  if (!force) {
    if ((await basisOn(db, date)) === basis) return null;
    if (last && !last.ok && last.basis === basis && Date.now() - Date.parse(last.at) < RETRY_MS) return null;
  }
  return { basis, system: INSIGHT_SYSTEM, prompt: insightPrompt(facts), schema: JSON.stringify(INSIGHT_SCHEMA), model: INSIGHT_MODEL };
}

/** Saves Claude's answer (or the error) for a request. Returns how it went, in plain words. */
export async function settleInsights(db: Db, date: string, req: InsightRequest, answer: { stdout: string } | { error: string }): Promise<Settings["lastInsights"]> {
  const at = new Date().toISOString();
  let result: Settings["lastInsights"];
  try {
    if ("error" in answer) throw new Error(answer.error);
    await saveMessages(db, date, readClaudeOutput(answer.stdout), req.basis);
    result = { at, ok: true, message: "Messages written.", basis: req.basis };
  } catch (e) {
    result = { at, ok: false, message: e instanceof Error ? e.message : String(e), basis: req.basis };
  }
  await setSetting(db, "lastInsights", result);
  return result;
}
