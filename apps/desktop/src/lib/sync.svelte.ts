// Health sync in the app: automatic (see background.svelte.ts) or on demand ("Sync now").
// Only one sync runs at a time. After it, Claude writes the messages of the day if the facts changed.

import { getSetting, runSync, type SyncProgress, type Settings } from "@fenix/core";
import { getDb } from "./db";
import { apiKey, getGarminClient } from "./garmin";
import { errorMessage } from "./format";
import { writeInsights } from "./insights.svelte";
import { DEMO } from "./state.svelte";
import { log } from "./log";

export const syncStatus = $state({
  running: false,
  progress: null as SyncProgress | null,
  last: null as Settings["lastSync"] | null,
  /** Set when there is no key to sync with. */
  noKey: false,
  /** Incremented when the data changes: after each sync, when a session is marked done, when the window regains focus, so screens can reload their data. */
  version: 0,
});

let current: Promise<void> | null = null;
let attemptedAt: number | null = null;
/** Start of the last sync since launch (epoch ms). */
export const lastAttempt = () => attemptedAt;

export function syncNow(): Promise<void> {
  current ??= (async () => {
    attemptedAt = Date.now();
    syncStatus.running = true;
    syncStatus.progress = null;
    try {
      if (DEMO) return;
      const { db } = await getDb();
      syncStatus.noKey = !(await apiKey.status()).exists;
      if (syncStatus.noKey) return;
      await runSync({ db, client: await getGarminClient(), onProgress: (p) => (syncStatus.progress = p) });
      void writeInsights();
    } catch (e) {
      // runSync has already saved the error in lastSync; this covers failures before it starts.
      log.error(`Sync failed: ${errorMessage(e)}`);
    } finally {
      try {
        syncStatus.last = await getSetting((await getDb()).db, "lastSync");
        const last = syncStatus.last;
        if (last && !DEMO && !syncStatus.noKey) (last.ok ? log.info : log.error)(`Sync: ${last.message} (${last.requests} requests)`);
      } catch {
        /* database unavailable: shown elsewhere */
      }
      syncStatus.running = false;
      syncStatus.progress = null;
      syncStatus.version++;
      current = null;
    }
  })();
  return current;
}
