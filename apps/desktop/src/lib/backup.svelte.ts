// Database backups: one a day, and one before each schema change. The file is written by SQLite itself
// (VACUUM INTO): a consistent, compact copy, even while the Coach writes. See src-tauri/src/backup.rs for the files.

import { log } from "./log";
import { invoke } from "@tauri-apps/api/core";
import type { SqlDriver } from "@fenix/core";

export type Backup = { name: string; path: string; bytes: number; at: number };

export const backups = $state({ list: [] as Backup[], running: false, error: null as string | null });

/** Writes a backup. `label`: a date, replacing that day's backup, or "before-<migration>". */
export async function backUp(driver: SqlDriver, label: string): Promise<void> {
  if (backups.running) return;
  backups.running = true;
  try {
    const temp = await invoke<string>("backup_begin");
    await driver.execute("VACUUM INTO ?", [temp]);
    backups.list = await invoke<Backup[]>("backup_finish", { label });
    backups.error = null;
    log.info(`Backup made: ${label}`);
  } catch (e) {
    backups.error = e instanceof Error ? e.message : String(e);
    throw e;
  } finally {
    backups.running = false;
  }
}

export async function refreshBackups(): Promise<void> {
  backups.list = await invoke<Backup[]>("backup_list");
}

export const hasBackup = (label: string) => backups.list.some((b) => b.name === `fenix-${label}.db`);
