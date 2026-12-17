// Minimal SQLite interface, implemented differently depending on where the code runs:
// - Tauri app: Tauri's SQL plugin (apps/desktop/src/lib/db.ts)
// - Node (tests, scripts, MCP server): node:sqlite (./node-driver.ts)

import type { BatchItem } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "./schema.ts";

export type SqlParam = string | number | bigint | boolean | null | Uint8Array;

export interface SqlDriver {
  /** Runs a statement without a result set (CREATE, INSERT, UPDATE, DELETE, PRAGMA…). */
  execute(sql: string, params?: SqlParam[]): Promise<{ rowsAffected: number }>;
  /** Runs a query and returns rows as { column: value } objects. */
  select<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  /** Runs write statements in one transaction: all of them, or none if one fails. */
  batch(statements: { sql: string; params: SqlParam[] }[]): Promise<void>;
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
      // Rows come as objects (Tauri's SQL plugin has no array mode): two selected columns with the
      // same name would collapse into one and shift the others. So a join never selects whole tables
      // that share a column name: select named fields, or run two queries (see metrics/summary.ts).
      const rows = (await driver.select(query, p)).map((r) => Object.values(r as object));
      return { rows: method === "get" ? (rows[0] ?? []) : rows };
    },
    async (queries) => {
      if (queries.some((q) => q.method !== "run")) throw new Error("A batch only holds writes.");
      await driver.batch(queries.map((q) => ({ sql: q.sql, params: q.params as SqlParam[] })));
      return queries.map(() => ({ rows: [] }));
    },
    { schema },
  );
}

export type Db = ReturnType<typeof createDb>;
export type Write = BatchItem<"sqlite">;

/** Runs writes as one: a crash or an error leaves the database as it was, and readers never see half of it. */
export async function writeAll(db: Db, writes: Write[]): Promise<void> {
  if (writes.length) await db.batch(writes as [Write, ...Write[]]);
}
