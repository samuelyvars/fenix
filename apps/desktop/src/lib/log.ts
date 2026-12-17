// The app's log file, to see afterwards what went wrong and when (sync, Claude's messages, backups):
// ~/Library/Logs/fr.fenix.desktop/Fenix.log, 1 MB, the last 3 files kept (src-tauri/src/lib.rs).
// Health data never goes in it: only what happened, counts and error messages.

import { isTauri } from "@tauri-apps/api/core";
import { error, info, warn } from "@tauri-apps/plugin-log";

const write = (to: (m: string) => Promise<void>, show: (m: string) => void) => (message: string) => {
  show(message);
  if (isTauri()) void to(message).catch(() => {});
};

export const log = {
  info: write(info, console.info),
  warn: write(warn, console.warn),
  error: write(error, console.error),
};

/** Errors no code caught, in the log too. */
export function logUncaught() {
  window.addEventListener("error", (e) => log.error(`Uncaught: ${e.message}`));
  window.addEventListener("unhandledrejection", (e) => log.error(`Unhandled: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`));
}
