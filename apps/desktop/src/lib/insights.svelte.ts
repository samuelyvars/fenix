// Daily messages are written by the locally installed, signed-in Claude Code.
import { getSetting, insightRequest, localToday, settleInsights, type Settings } from "@fenix/core";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { coach, type CoachStatus } from "./coach";
import { getDb } from "./db";
import { log } from "./log";
import { errorMessage } from "./format";
import { syncStatus } from "./sync.svelte";
import { DEMO } from "./state.svelte";

export const insightStatus = $state({
  writing: false,
  loaded: false,
  checking: false,
  settings: { enabled: true, about: "" } as Settings["insights"],
  connection: null as CoachStatus | null,
  connectionError: null as string | null,
  last: null as Settings["lastInsights"] | null,
  failure: null as string | null,
});

/** Claude Code is installed and signed in: messages can be written. The demo app has a stand-in. */
export const claudeReady = (): boolean => DEMO || !!insightStatus.connection?.signedIn;

let checking: Promise<void> | null = null;
export function refreshConnection(): Promise<void> {
  if (!isTauri() || DEMO) return Promise.resolve();
  if (!checking) {
    insightStatus.checking = true;
    checking = coach.status()
      .then((status) => {
        insightStatus.connection = status;
        insightStatus.connectionError = null;
      })
      .catch((e) => {
        insightStatus.connection = null;
        insightStatus.connectionError = errorMessage(e);
      })
      .finally(() => {
        insightStatus.checking = false;
        checking = null;
      });
  }
  return checking;
}

export async function loadInsightStatus(): Promise<void> {
  const { db } = await getDb();
  const [settings, last] = await Promise.all([getSetting(db, "insights"), getSetting(db, "lastInsights")]);
  insightStatus.settings = settings ?? { enabled: true, about: "" };
  insightStatus.last = last;
  insightStatus.loaded = true;
}

let current: Promise<void> | null = null;

/** Writes today's messages if needed; `force` writes them again (Settings). */
export function writeInsights(force = false): Promise<void> {
  if (!isTauri()) return Promise.resolve();
  current ??= (async () => {
    try {
      await loadInsightStatus();
      if (!insightStatus.settings.enabled) return;
      await refreshConnection();
      if (!claudeReady()) return;
      const { db } = await getDb();
      const req = await insightRequest(db, localToday(), force);
      if (!req) return;
      insightStatus.failure = null;
      insightStatus.writing = true;
      let answer: { stdout: string } | { error: string };
      try {
        const { system, prompt, schema, model, effort } = req;
        answer = { stdout: await invoke<string>("run_claude", { system, prompt, schema, model, effort }) };
      } catch (e) {
        answer = { error: errorMessage(e) };
      }
      insightStatus.last = await settleInsights(db, req, answer);
      (insightStatus.last.ok ? log.info : log.error)(`Claude messages: ${insightStatus.last.message}`);
      if (insightStatus.last.ok) syncStatus.version++;
    } catch (e) {
      insightStatus.failure = errorMessage(e);
      log.error(`Claude messages: ${insightStatus.failure}`);
    } finally {
      insightStatus.writing = false;
      current = null;
    }
  })();
  return current;
}

/** Status for expected messages only. Optional alerts and session advice may be absent by design. */
export function messageNotice(missing: boolean): { text: string; warning: boolean } | null {
  if (!insightStatus.loaded || DEMO || !isTauri()) return null;
  if (!insightStatus.settings.enabled) return missing ? { text: "Personalized messages are turned off.", warning: false } : null;
  if (insightStatus.writing) return missing ? { text: "Claude is writing your message…", warning: false } : null;
  if (insightStatus.checking && !claudeReady()) return missing ? { text: "Checking the Claude connection…", warning: false } : null;
  if (!claudeReady()) return { text: "Personalized messages are unavailable. Check your Claude Code connection.", warning: true };
  const failure = insightStatus.failure ?? (insightStatus.last && !insightStatus.last.ok ? insightStatus.last.message : null);
  if (failure) return { text: `Could not update Claude's messages. ${failure}`, warning: true };
  if (!missing) return null;
  const writtenToday = insightStatus.last?.ok && new Date(insightStatus.last.at).toDateString() === new Date().toDateString();
  return writtenToday
    ? { text: "Claude returned no message here. You can try writing messages again.", warning: true }
    : { text: "Your personalized message is waiting to be generated.", warning: false };
}
