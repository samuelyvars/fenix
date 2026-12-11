// SQLite schema of Fenix.
// After any change: `npm run db:generate` (generates the SQL migration and bundles it).
//
// Step 1: technical tables only. Domain tables (health, activities, load, journal, plan)
// arrive with the steps that use them.

import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** Key → value settings (JSON-serialized values). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull().default(now),
});

/** Sync progress of each dataset (sleep, HRV, activities…). */
export const syncState = sqliteTable("sync_state", {
  dataset: text("dataset").primaryKey(),
  /** Last day (YYYY-MM-DD) fully imported. */
  syncedThrough: text("synced_through"),
  /** Earliest day imported (to resume the history backfill). */
  backfilledFrom: text("backfilled_from"),
  lastRunAt: text("last_run_at"),
  status: text("status", { enum: ["idle", "running", "error"] }).notNull().default("idle"),
  error: text("error"),
});

/**
 * Raw response of every Garmin API call.
 * Lets us recompute everything without calling Garmin again, and guards against undocumented formats.
 */
export const rawPayload = sqliteTable(
  "raw_payload",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Endpoint path, e.g. /sleep-service/sleep/dailySleepSummariesByDate */
    endpoint: text("endpoint").notNull(),
    /** Business key of the response: a date, a "start..end" range, or an activity id. */
    itemKey: text("item_key").notNull(),
    status: integer("status").notNull(),
    body: text("body"),
    fetchedAt: text("fetched_at").notNull().default(now),
  },
  (t) => [uniqueIndex("raw_payload_endpoint_item").on(t.endpoint, t.itemKey)],
);
