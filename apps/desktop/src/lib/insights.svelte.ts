// Messages written by GPT across the app (see packages/core/src/insights): asked after each sync, only when
// the facts changed (a new night, an activity, the plan of the day), never blocking the sync itself.

import { getSetting, insightRequest, localToday, settleInsights, type Settings } from "@fenix/core";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getDb } from "./db";
import { log } from "./log";
import { errorMessage } from "./format";
import { syncStatus } from "./sync.svelte";

export const insightStatus = $state({
  writing: false,
  last: null as Settings["lastInsights"] | null,
});

let current: Promise<void> | null = null;

/** Writes today's messages if needed; `force` writes them again (Settings). */
export function writeInsights(force = false): Promise<void> {
  if (!isTauri()) return Promise.resolve();
  current ??= (async () => {
    try {
      const { db } = await getDb();
      const req = await insightRequest(db, localToday(), force);
      if (!req) return;
      insightStatus.writing = true;
      let answer: { stdout: string } | { error: string };
      try {
        const { system, prompt, schema, model, effort } = req;
        answer = { stdout: await invoke<string>("run_openai", { system, prompt, schema, model, effort }) };
      } catch (e) {
        answer = { error: errorMessage(e) };
      }
      insightStatus.last = await settleInsights(db, req, answer);
      (insightStatus.last.ok ? log.info : log.error)(`GPT messages: ${insightStatus.last.message}`);
      if (insightStatus.last.ok) syncStatus.version++;
    } catch (e) {
      log.error(`GPT messages: ${errorMessage(e)}`);
    } finally {
      insightStatus.writing = false;
      current = null;
    }
  })();
  return current;
}

export async function loadInsightStatus(): Promise<void> {
  insightStatus.last = await getSetting((await getDb()).db, "lastInsights");
}
