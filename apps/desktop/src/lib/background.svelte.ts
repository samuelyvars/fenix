// What runs while the app is open, window visible or not (closing the window leaves it in the menu bar):
// sync, daily backup, menu bar texts. Driven by a heartbeat from the native side, every minute.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getSetting, listPlanned, loadTodayReadiness, localToday, syncDue } from "@fenix/core";
import { backUp, hasBackup, refreshBackups } from "./backup.svelte";
import { getDb } from "./db";
import { errorMessage, formatClock } from "./format";
import { log } from "./log";
import { appState } from "./state.svelte";
import { lastAttempt, syncNow, syncStatus } from "./sync.svelte";

/** Readiness, today's sessions and last sync, in the menu bar. */
async function updateTray() {
  const { db } = await getDb();
  const today = localToday();
  const [{ readiness: r }, sessions] = await Promise.all([loadTodayReadiness(db, today), listPlanned(db, today, today)]);
  const last = syncStatus.last;
  await invoke("update_tray", {
    title: r.score === null ? "" : String(r.score),
    readiness: r.score === null ? "Recovery: no data" : `Recovery ${r.score} % · ${r.band!.label}${r.coverage < 1 ? " (partial)" : ""}`,
    session: sessions.length ? `Today: ${sessions.map((s) => s.title).join(" + ")}` : "No session planned today",
    sync: !last ? "Not synced yet" : last.ok ? `Last sync ${formatClock(localIso(last.at))}` : "Last sync failed",
  });
}

/** Local "YYYY-MM-DDTHH:MM" of an instant, as formatClock expects. */
function localIso(iso: string) {
  const d = new Date(iso);
  return `${localToday(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Runs a job without letting its failure stop the others. */
const attempt = (name: string, job: Promise<unknown>) => job.catch((e) => log.error(`${name} failed: ${errorMessage(e)}`));

let retryBackupAt = 0;

async function beat() {
  appState.today = localToday(); // the app stays open for days: screens reload on a new day
  if (syncDue(Date.now(), lastAttempt(), syncStatus.last?.ok ?? true)) await syncNow();
  if (!syncStatus.running && !hasBackup(appState.today) && Date.now() >= retryBackupAt) {
    retryBackupAt = Date.now() + 60 * 60_000; // after a failure (disk full…), not every minute
    await attempt("Backup", backUp((await getDb()).driver, appState.today));
  }
  await attempt("Menu bar", updateTray());
}

let started = false;

/** Call once, at launch. */
export async function startBackground() {
  if (started) return;
  started = true;
  const { db } = await getDb();
  syncStatus.last = await getSetting(db, "lastSync");
  await attempt("Backup list", refreshBackups());
  await listen("tick", () => void attempt("Background", beat()));
  await listen("sync-now", () => void attempt("Sync", syncNow().then(updateTray)));
  await attempt("Menu bar", updateTray()); // before the first sync, which may be slow or offline
  await attempt("Background", beat());
}
