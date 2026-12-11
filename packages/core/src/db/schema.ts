// SQLite schema of Fenix.
// After any change: `npm run db:generate` (generates the SQL migration and bundles it).
//
// Technical tables (settings, sync state, raw responses) + health tables (step 2).
// Activities, load, journal and plan tables arrive with the steps that use them.
// Health tables hold one row per day (or night) that actually has data: a missing day has no row,
// it is never stored as zeros.

import { sql } from "drizzle-orm";
import { integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

// ---------- Health (step 2) ----------

/** One row per day: /usersummary-service/v2/dailysummaries. Durations in minutes. */
export const dailySummary = sqliteTable("daily_summary", {
  date: text("date").primaryKey(),
  steps: integer("steps"),
  stepGoal: integer("step_goal"),
  distanceM: real("distance_m"),
  floorsUp: integer("floors_up"),
  floorsDown: integer("floors_down"),
  caloriesTotal: integer("calories_total"),
  caloriesActive: integer("calories_active"),
  caloriesResting: integer("calories_resting"),
  hrMin: integer("hr_min"),
  hrMax: integer("hr_max"),
  hrResting: integer("hr_resting"),
  intensityModerateMin: integer("intensity_moderate_min"),
  intensityVigorousMin: integer("intensity_vigorous_min"),
  stressAvg: integer("stress_avg"),
  stressMax: integer("stress_max"),
  stressRestMin: integer("stress_rest_min"),
  stressLowMin: integer("stress_low_min"),
  stressMediumMin: integer("stress_medium_min"),
  stressHighMin: integer("stress_high_min"),
  stressActivityMin: integer("stress_activity_min"),
  /** Time without a stress reading (watch not worn, or moving): helps judge how long the watch was worn. */
  stressUnmeasuredMin: integer("stress_unmeasured_min"),
  bodyBatteryMin: integer("body_battery_min"),
  bodyBatteryMax: integer("body_battery_max"),
  bodyBatteryCharged: integer("body_battery_charged"),
  bodyBatteryDrained: integer("body_battery_drained"),
  bodyBatteryLatest: integer("body_battery_latest"),
  respirationAvg: real("respiration_avg"),
  respirationMin: real("respiration_min"),
  respirationMax: real("respiration_max"),
  spo2Avg: real("spo2_avg"),
  spo2Min: real("spo2_min"),
  updatedAt: text("updated_at").notNull().default(now),
});

/** One row per night that has sleep data, keyed by the wake-up day: dailySleepSummariesByDate. */
export const sleep = sqliteTable("sleep", {
  date: text("date").primaryKey(),
  /** UTC instants (ISO 8601). */
  startAt: text("start_at"),
  endAt: text("end_at"),
  /** Local wall-clock times (YYYY-MM-DDTHH:MM:SS, no time zone). */
  startLocal: text("start_local"),
  endLocal: text("end_local"),
  sleepS: integer("sleep_s").notNull(),
  deepS: integer("deep_s"),
  lightS: integer("light_s"),
  remS: integer("rem_s"),
  awakeS: integer("awake_s"),
  napS: integer("nap_s"),
  unmeasurableS: integer("unmeasurable_s"),
  awakeCount: integer("awake_count"),
  respirationAvg: real("respiration_avg"),
  respirationMin: real("respiration_min"),
  respirationMax: real("respiration_max"),
  stressAvg: real("stress_avg"),
  /** Garmin sleep score (0-100). Absent on some nights. */
  score: integer("score"),
  scoreQualifier: text("score_qualifier"),
  /** Sleep need estimated by Garmin for that night, in minutes. */
  needMin: integer("need_min"),
  needBaselineMin: integer("need_baseline_min"),
  updatedAt: text("updated_at").notNull().default(now),
});

/** One row per night with an HRV reading or a weekly average: /hrv-service/hrv/daily. Values in ms. */
export const hrv = sqliteTable("hrv", {
  date: text("date").primaryKey(),
  lastNightAvg: integer("last_night_avg"),
  lastNight5MinHigh: integer("last_night_5min_high"),
  weeklyAvg: integer("weekly_avg"),
  baselineLowUpper: integer("baseline_low_upper"),
  baselineBalancedLow: integer("baseline_balanced_low"),
  baselineBalancedUpper: integer("baseline_balanced_upper"),
  /** BALANCED, UNBALANCED, LOW, POOR or NONE. */
  status: text("status"),
  feedback: text("feedback"),
  updatedAt: text("updated_at").notNull().default(now),
});

/** Body Battery through the day: /wellness-service/wellness/bodyBattery/reports/daily. */
export const bodyBattery = sqliteTable("body_battery", {
  date: text("date").primaryKey(),
  /** JSON array of [epoch ms, level 0-100], readings without a level removed. */
  samples: text("samples").notNull(),
  updatedAt: text("updated_at").notNull().default(now),
});

/** VO2 max estimates: /metrics-service/metrics/maxmet/daily. */
export const vo2max = sqliteTable(
  "vo2max",
  {
    date: text("date").notNull(),
    /** "running" or "cycling". */
    sport: text("sport").notNull(),
    value: real("value").notNull(),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.date, t.sport] })],
);
