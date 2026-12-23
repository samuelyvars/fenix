// SqlDriver for Node, built on the built-in node:sqlite module (no native dependency).
// Used by tests, scripts and the MCP server.

import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SqlDriver, SqlParam } from "./driver.ts";

/** The app's database: same place as data_dir in apps/desktop/src-tauri/src/lib.rs. */
export const APP_DB = join(homedir(), process.platform === "win32" ? ".fenix" : "Library/Application Support/fr.fenix.desktop", "fenix.db");

export function nodeSqliteDriver(path: string): SqlDriver & { close(): void } {
  const db = new DatabaseSync(path);
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  // The app and the MCP server share the file: wait for the other one instead of failing.
  db.exec("PRAGMA busy_timeout = 5000");
  const norm = (params: SqlParam[] = []) => params.map((p) => (typeof p === "boolean" ? Number(p) : p)) as never[];
  return {
    async execute(sql, params) {
      const r = db.prepare(sql).run(...norm(params));
      return { rowsAffected: Number(r.changes) };
    },
    async select<T>(sql: string, params?: SqlParam[]) {
      return db.prepare(sql).all(...norm(params)) as T[];
    },
    async batch(statements) {
      db.exec("BEGIN");
      try {
        for (const s of statements) db.prepare(s.sql).run(...norm(s.params));
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    close: () => db.close(),
  };
}
