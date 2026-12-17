// SQLite schema of Fenix.
// After any change: `npm run db:generate` (generates the SQL migration and bundles it).
//
// Technical tables (settings, sync state, raw responses), health tables, activities,
// activity metrics, planned sessions and goal races.
// Health tables hold one row per day (or night) that actually has data: a missing day has no row,
// it is never stored as zeros.

import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

// ---------- Health ----------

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

/** Heart rate through the day, while the watch was worn: /wellness-service/wellness/dailyHeartRate. */
export const heartRateDay = sqliteTable("heart_rate_day", {
  date: text("date").primaryKey(),
  minHr: integer("min_hr"),
  maxHr: integer("max_hr"),
  /** JSON array of [epoch ms, bpm] every 2 minutes, readings without a value removed. */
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

// ---------- Activities ----------

/** One row per activity, from the activity list (/activitylist-service). */
export const activity = sqliteTable(
  "activity",
  {
    id: integer("id").primaryKey(),
    /** Local start date (YYYY-MM-DD), used to join with daily data. */
    date: text("date").notNull(),
    /** Local wall-clock start (YYYY-MM-DDTHH:MM:SS) and UTC instant. */
    startLocal: text("start_local").notNull(),
    startAt: text("start_at").notNull(),
    name: text("name"),
    /** Garmin type key: running, trail_running, track_running… */
    typeKey: text("type_key").notNull(),
    /** road (road, track, treadmill), trail or other. */
    sport: text("sport", { enum: ["road", "trail", "other"] }).notNull(),
    location: text("location"),
    distanceM: real("distance_m"),
    durationS: real("duration_s"),
    movingS: real("moving_s"),
    elevationGainM: real("elevation_gain_m"),
    elevationLossM: real("elevation_loss_m"),
    minElevationM: real("min_elevation_m"),
    maxElevationM: real("max_elevation_m"),
    avgHr: integer("avg_hr"),
    maxHr: integer("max_hr"),
    /** m/s */
    avgSpeed: real("avg_speed"),
    /** Grade-adjusted speed (m/s): pace corrected for slopes. */
    gapSpeed: real("gap_speed"),
    avgCadence: real("avg_cadence"),
    avgPower: integer("avg_power"),
    calories: integer("calories"),
    aerobicEffect: real("aerobic_effect"),
    anaerobicEffect: real("anaerobic_effect"),
    effectLabel: text("effect_label"),
    /** Garmin training load of the activity. */
    trainingLoad: real("training_load"),
    vo2max: real("vo2max"),
    /** Seconds in heart rate zones 1 to 5 (JSON array). */
    hrZonesS: text("hr_zones_s"),
    bodyBatteryDelta: integer("body_battery_delta"),
    startLat: real("start_lat"),
    startLon: real("start_lon"),
    lapCount: integer("lap_count"),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [index("activity_date").on(t.date)],
);

/** FIT file of an activity and what we decoded from it (1 Hz track, laps). */
export const activityTrack = sqliteTable("activity_track", {
  activityId: integer("activity_id")
    .primaryKey()
    .references(() => activity.id, { onDelete: "cascade" }),
  /** Raw .fit file, base64 (deflated first when `packed`). */
  fit: text("fit"),
  /** Columnar JSON track (see activities/fit.ts), deflated and base64 when `packed`. Null if decoding failed. */
  track: text("track"),
  /** fit and track are compressed (activities/pack.ts). Rows from before are packed at the next sync. */
  packed: integer("packed", { mode: "boolean" }).notNull().default(false),
  /** JSON array of laps. */
  laps: text("laps"),
  error: text("error"),
  fetchedAt: text("fetched_at").notNull().default(now),
});

// ---------- Metrics ----------

/** What we compute from an activity's track (metrics/track.ts). Recomputed when METRICS_VERSION changes. */
export const activityMetrics = sqliteTable("activity_metrics", {
  activityId: integer("activity_id")
    .primaryKey()
    .references(() => activity.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  /** Grade-adjusted speed over moving time, m/s. */
  gapSpeed: real("gap_speed"),
  /** JSON { "<metres>": seconds } of the fastest efforts. */
  bestEfforts: text("best_efforts"),
  decouplingPct: real("decoupling_pct"),
  /** m/h on slopes ≥ 8 %. */
  climbVam: real("climb_vam"),
  climbS: real("climb_s"),
  /** m/s on slopes ≤ −8 %. */
  descentSpeed: real("descent_speed"),
  descentS: real("descent_s"),
  /** Grade-adjusted speed (m/s) in heart rate zone 2, and the zone used (bpm, JSON [lo, hi]). */
  z2Speed: real("z2_speed"),
  z2S: real("z2_s"),
  z2Zone: text("z2_zone"),
  computedAt: text("computed_at").notNull().default(now),
});

// ---------- Plan ----------

/** Kinds of planned session. Their demand (rest, easy, hard) is in plan/kinds.ts. */
export const SESSION_KINDS = ["rest", "recovery", "easy", "long", "tempo", "intervals", "hills", "race", "strength", "cross"] as const;

/** A planned session, written by the coach (Claude, through the MCP server). */
export const plannedSession = sqliteTable(
  "planned_session",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(),
    /** road, trail or other (strength, cycling…). */
    sport: text("sport", { enum: ["road", "trail", "other"] }).notNull(),
    kind: text("kind", { enum: SESSION_KINDS }).notNull(),
    title: text("title").notNull(),
    /** Structure of the session in plain words (warm-up, sets, cool-down). */
    description: text("description"),
    distanceM: real("distance_m"),
    durationS: real("duration_s"),
    elevationGainM: real("elevation_gain_m"),
    /** Target intensity in plain words: "zone 2", "6 × 1 km at 4:00 /km". */
    target: text("target"),
    /** When the runner marked it done by hand: a session the watch did not record (gym…). */
    doneAt: text("done_at"),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [index("planned_session_date").on(t.date)],
);

/** A race you are preparing. */
export const goalRace = sqliteTable("goal_race", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  date: text("date").notNull(),
  sport: text("sport", { enum: ["road", "trail"] }).notNull(),
  distanceM: real("distance_m"),
  elevationGainM: real("elevation_gain_m"),
  /** A: main goal, B: important, C: preparation race. */
  priority: text("priority", { enum: ["A", "B", "C"] }).notNull().default("A"),
  targetTimeS: real("target_time_s"),
  location: text("location"),
  notes: text("notes"),
  createdAt: text("created_at").notNull().default(now),
  updatedAt: text("updated_at").notNull().default(now),
});

/** Messages Claude wrote about a day (see insights/), one per place in the app: the latest wins. */
export const insight = sqliteTable(
  "insight",
  {
    date: text("date").notNull(),
    /** Where it shows: "today" and "tonight" on Home, "recovery" on Recovery. */
    place: text("place").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    /** The facts it was written from: it is written again only when they change. */
    basis: text("basis").notNull(),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.date, t.place] })],
);
