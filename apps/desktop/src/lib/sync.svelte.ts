// Health sync in the app: on launch, then every 30 minutes while the app is open,
// or on demand ("Sync now"). Only one sync runs at a time.

import { getSetting, runSync, type SyncProgress, type Settings } from "@fenix/core";
import { getDb } from "./db";
import { apiKey, getGarminClient } from "./garmin";
import { errorMessage } from "./format";

const AUTO_SYNC_EVERY_MS = 30 * 60_000;

export const syncStatus = $state({
  running: false,
  progress: null as SyncProgress | null,
  last: null as Settings["lastSync"] | null,
  /** Set when there is no key to sync with. */
  noKey: false,
  /** Incremented after each sync (and when the window regains focus), so screens can reload their data. */
  version: 0,
});

let current: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  current ??= (async () => {
    syncStatus.running = true;
    syncStatus.progress = null;
    try {
      const { db } = await getDb();
      syncStatus.noKey = !(await apiKey.status()).exists;
      if (syncStatus.noKey) return;
      await runSync({ db, client: await getGarminClient(), onProgress: (p) => (syncStatus.progress = p) });
    } catch (e) {
      // runSync has already saved the error in lastSync; this covers failures before it starts.
      console.error("Sync failed:", errorMessage(e));
    } finally {
      try {
        syncStatus.last = await getSetting((await getDb()).db, "lastSync");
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

let timer: ReturnType<typeof setInterval> | null = null;

/** Starts automatic sync (call once, at launch). */
export async function startAutoSync() {
  if (timer) return;
  syncStatus.last = await getSetting((await getDb()).db, "lastSync");
  void syncNow();
  timer = setInterval(() => void syncNow(), AUTO_SYNC_EVERY_MS);
}
