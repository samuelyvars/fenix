// Messages of the day written by Claude (see packages/core/src/insights): asked after each sync, only when
// the facts changed (a new night, an activity, the plan of the day), never blocking the sync itself.

import { getSetting, insightRequest, localToday, settleInsights, type Settings } from "@fenix/core";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getDb } from "./db";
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
      const date = localToday();
      const req = await insightRequest(db, date, force);
      if (!req) return;
      insightStatus.writing = true;
      let answer: { stdout: string } | { error: string };
      try {
        answer = { stdout: await invoke<string>("run_claude", req) };
      } catch (e) {
        answer = { error: errorMessage(e) };
      }
      insightStatus.last = await settleInsights(db, date, req, answer);
      if (insightStatus.last.ok) syncStatus.version++;
    } catch (e) {
      console.error("Messages of the day:", errorMessage(e));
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
