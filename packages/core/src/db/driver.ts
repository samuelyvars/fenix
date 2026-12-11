// Minimal SQLite interface, implemented differently depending on where the code runs:
// - Tauri app: Tauri's SQL plugin (apps/desktop/src/lib/db.ts)
// - Node (tests, scripts, future MCP server): node:sqlite (./node-driver.ts)

import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "./schema.ts";

export type SqlParam = string | number | bigint | boolean | null | Uint8Array;

export interface SqlDriver {
  /** Runs a statement without a result set (CREATE, INSERT, UPDATE, DELETE, PRAGMA…). */
  execute(sql: string, params?: SqlParam[]): Promise<{ rowsAffected: number }>;
  /** Runs a query and returns rows as { column: value } objects. */
  select<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
}

/** Drizzle instance (typed queries) on top of any SqlDriver. */
export function createDb(driver: SqlDriver) {
  return drizzle(
    async (query, params, method) => {
      const p = params as SqlParam[];
      if (method === "run") {
        await driver.execute(query, p);
        return { rows: [] };
      }
      // Drizzle expects rows as arrays, in the query's column order.
      const rows = (await driver.select(query, p)).map((r) => Object.values(r as object));
      return { rows: method === "get" ? (rows[0] ?? []) : rows };
    },
    { schema },
  );
}

export type Db = ReturnType<typeof createDb>;
