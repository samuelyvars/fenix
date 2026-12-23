// Access to the local SQLite database through Tauri's SQL plugin.
// fenix.db is created in ~/Library/Application Support/fr.fenix.desktop/ on macOS, ~/.fenix/ on Windows
// (data_dir in src-tauri/src/lib.rs).

import { invoke, isTauri } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import { createDb, migrate, pendingMigrations, type Db, type SqlDriver } from "@fenix/core";
import { backUp } from "./backup.svelte";

type AppDb = { driver: SqlDriver; db: Db; path: string };

let ready: Promise<AppDb> | null = null;

async function open(): Promise<AppDb> {
  const path = await invoke<string>("database_path");
  const sqlite = await Database.load(`sqlite:${path}`);
  const driver: SqlDriver = {
    async execute(sql, params = []) {
      const r = await sqlite.execute(sql, params);
      return { rowsAffected: r.rowsAffected };
    },
    select: (sql, params = []) => sqlite.select(sql, params),
    // One transaction, opened on the native side (src-tauri/src/db.rs).
    batch: (statements) => invoke("db_batch", { db: sqlite.path, statements }),
  };
  // WAL: lets the MCP server read the database while the app writes.
  await driver.select("PRAGMA journal_mode = WAL");
  // A copy before any schema change. If it fails, the database is left as it is.
  const pending = await pendingMigrations(driver);
  if (pending?.length) await backUp(driver, `before-${pending[0]}`);
  await migrate(driver);
  return { driver, db: createDb(driver), path };
}

/** Open, up-to-date database (migrations applied). Opened only once. */
export function getDb(): Promise<AppDb> {
  if (!isTauri()) return Promise.reject(new Error("The database is only available in the Tauri app."));
  ready ??= open().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
