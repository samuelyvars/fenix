// Daily messages use the locally authenticated provider selected in Settings.
import { AI_PROVIDERS, getSetting, insightRequest, localToday, selectProvider, settleInsights, type AiProvider, type Settings } from "@fenix/core";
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
  settings: { enabled: true, about: "", provider: "auto" } as Settings["insights"],
  connections: { openai: null, claude: null } as Record<AiProvider, CoachStatus | null>,
  errors: { openai: null, claude: null } as Record<AiProvider, string | null>,
  last: null as Settings["lastInsights"] | null,
  failure: null as string | null,
});

export function activeProvider(): AiProvider | null {
  return selectProvider(insightStatus.settings.provider ?? "auto", insightStatus.connections);
}

let checking: Promise<void> | null = null;
export function refreshProviders(): Promise<void> {
  if (!isTauri() || DEMO) return Promise.resolve();
  if (!checking) {
    insightStatus.checking = true;
    checking = Promise.all((["openai", "claude"] as const).map(async (provider) => {
      try {
        insightStatus.connections[provider] = await coach.status(provider);
        insightStatus.errors[provider] = null;
      } catch (e) {
        insightStatus.connections[provider] = null;
        insightStatus.errors[provider] = errorMessage(e);
      }
    })).then(() => {}).finally(() => {
      insightStatus.checking = false;
      checking = null;
    });
  }
  return checking;
}

export async function loadInsightStatus(): Promise<void> {
  const { db } = await getDb();
  const [settings, last] = await Promise.all([getSetting(db, "insights"), getSetting(db, "lastInsights")]);
  insightStatus.settings = settings ?? { enabled: true, about: "", provider: "auto" };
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
      await refreshProviders();
      const provider = DEMO ? "openai" : activeProvider();
      if (!provider) return;
      const { db } = await getDb();
      const req = await insightRequest(db, localToday(), force, provider);
      if (!req) return;
      insightStatus.failure = null;
      insightStatus.writing = true;
      let answer: { stdout: string } | { error: string };
      try {
        const { system, prompt, schema, model, effort } = req;
        answer = { stdout: await invoke<string>(provider === "claude" ? "run_claude" : "run_openai", { system, prompt, schema, model, effort }) };
      } catch (e) {
        answer = { error: errorMessage(e) };
      }
      insightStatus.last = await settleInsights(db, req, answer);
      (insightStatus.last.ok ? log.info : log.error)(`${AI_PROVIDERS[provider].name} messages: ${insightStatus.last.message}`);
      if (insightStatus.last.ok) syncStatus.version++;
    } catch (e) {
      insightStatus.failure = errorMessage(e);
      log.error(`AI messages: ${insightStatus.failure}`);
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
  if (!insightStatus.settings.enabled) return missing ? { text: "Personalized AI messages are turned off.", warning: false } : null;
  if (insightStatus.writing) return missing ? { text: "Writing your personalized AI message…", warning: false } : null;
  if (insightStatus.checking && !activeProvider()) return missing ? { text: "Checking the AI connection…", warning: false } : null;
  if (!activeProvider()) {
    const preference = insightStatus.settings.provider ?? "auto";
    const preferred = preference !== "auto" ? preference : insightStatus.connections.claude?.connected && !insightStatus.connections.openai?.connected ? "claude" : insightStatus.connections.openai?.connected && !insightStatus.connections.claude?.connected ? "openai" : null;
    const name = preferred ? AI_PROVIDERS[preferred].client : "AI provider";
    return { text: `Personalized AI messages are unavailable. Check your ${name} connection.`, warning: true };
  }
  const failure = insightStatus.failure ?? (insightStatus.last && !insightStatus.last.ok ? insightStatus.last.message : null);
  if (failure) return { text: `Could not update AI messages. ${failure}`, warning: true };
  if (!missing) return null;
  const writtenToday = insightStatus.last?.ok && new Date(insightStatus.last.at).toDateString() === new Date().toDateString();
  return writtenToday
    ? { text: "No personalized AI message was returned here. You can try writing messages again.", warning: true }
    : { text: "Your personalized AI message is waiting to be generated.", warning: false };
}
