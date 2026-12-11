// SqlDriver for Node, built on the built-in node:sqlite module (no native dependency).
// Used by tests, scripts and, later, the MCP server.

import { DatabaseSync } from "node:sqlite";
import type { SqlDriver, SqlParam } from "./driver.ts";

export function nodeSqliteDriver(path: string): SqlDriver & { close(): void } {
  const db = new DatabaseSync(path);
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  const norm = (params: SqlParam[] = []) => params.map((p) => (typeof p === "boolean" ? Number(p) : p)) as never[];
  return {
    async execute(sql, params) {
      const r = db.prepare(sql).run(...norm(params));
      return { rowsAffected: Number(r.changes) };
    },
    async select<T>(sql: string, params?: SqlParam[]) {
      return db.prepare(sql).all(...norm(params)) as T[];
    },
    close: () => db.close(),
  };
}
