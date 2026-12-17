// The MCP tools: read the Fenix database, and write the plan (planned sessions, goal races).
// The plan is the only thing written: health and activity data come from Garmin through the app's sync.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  BEST_EFFORT_LABELS,
  SESSION_KINDS,
  addDays,
  createSessions,
  deleteGoalRace,
  deleteSessions,
  getActivity,
  getSetting,
  intensity,
  listActivities,
  listGoalRaces,
  listPlanned,
  loadActivityStats,
  loadHealthDays,
  loadReadiness,
  loadDays,
  loadTodayReadiness,
  markSession,
  matchPlan,
  nextGoalRace,
  raceEstimates,
  records,
  saveGoalRace,
  totals,
  updateSession,
  usesPace,
  vo2maxHistory,
  weekStart,
  weeks,
  type Db,
  type LoadDay,
  type NewSession,
} from "@fenix/core";
import { compact, hms, km, pace, parseHms, round } from "./format.ts";
import { KINDS_HELP, activitySummary, detailsView, lapView, loadView, metricsView, raceView, readinessView, resultView, sessionView, sportView } from "./views.ts";

export type ToolOptions = {
  today: () => string;
  /** Throws when the database no longer matches this server's code (the app was updated meanwhile). */
  check?: () => Promise<void>;
};

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };
// No indentation: Claude reads it just as well, for about a third fewer tokens.
const ok = (data: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
const fail = (e: unknown): Result => ({ content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });

/** Daily rows of get_training_load: beyond, weeks are enough. */
const LOAD_DAYS = 42;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const READ = { readOnlyHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const DELETE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

const sessionFields = {
  sport: z.enum(["road", "trail", "other"]).describe("road or trail for runs, other for strength, cycling…"),
  kind: z.enum(SESSION_KINDS).describe(`Kind of session: ${KINDS_HELP}`),
  title: z.string().min(1).max(80).describe('Short title shown in the app, e.g. "6 × 1 km at threshold"'),
  description: z.string().max(2000).optional().describe("Structure in plain words: warm-up, sets, recoveries, cool-down"),
  distance_km: z.number().positive().max(300).optional(),
  duration_min: z.number().positive().max(1500).optional(),
  elevation_gain_m: z.number().min(0).max(15000).optional(),
  target: z.string().max(200).optional().describe('Target intensity, e.g. "zone 2", "4:00 /km", "HR 165-172"'),
};

function toSession(s: { [K in keyof typeof sessionFields]?: unknown } & { date?: string }): Partial<NewSession> {
  const v = s as Record<string, never>;
  return {
    date: v.date,
    sport: v.sport,
    kind: v.kind,
    title: v.title,
    description: v.description,
    distanceM: v.distance_km != null ? Number(v.distance_km) * 1000 : undefined,
    durationS: v.duration_min != null ? Number(v.duration_min) * 60 : undefined,
    elevationGainM: v.elevation_gain_m,
    target: v.target,
  };
}

/** Averages per week over the `n` full weeks before the current one. */
function weeklyAverages(acts: Awaited<ReturnType<typeof loadActivityStats>>, today: string, n: number) {
  const end = addDays(weekStart(today), -1);
  const ws = weeks(acts, addDays(weekStart(today), -7 * n), end);
  const t = ws.map((w) => totals(w.acts));
  const avg = (pick: (x: (typeof t)[number]) => number, digits = 1) => round(t.reduce((a, x) => a + pick(x), 0) / n, digits);
  return {
    weeks: n,
    from: ws[0]!.start,
    to: end,
    distanceKm: avg((x) => x.distanceM / 1000),
    ascentM: avg((x) => x.ascentM, 0),
    timeH: avg((x) => x.timeS / 3600),
    runs: avg((x) => x.runs),
    load: avg((x) => x.load, 0),
    effortKm: avg((x) => x.effortKm),
    longestWeekKm: round(Math.max(...t.map((x) => x.distanceM / 1000)), 1),
  };
}

export function registerTools(server: McpServer, db: Db, opts: ToolOptions) {
  /** Runs a handler and turns a thrown error into an MCP error answer. */
  const safe = <A>(fn: (args: A) => Promise<unknown>) => async (args: A): Promise<Result> => {
    try {
      await opts.check?.();
      return ok(await fn(args));
    } catch (e) {
      return fail(e);
    }
  };

  // ---------- Read ----------

  server.registerTool(
    "get_today",
    {
      title: "Today",
      description:
        "Today's readiness score (0-100) with its factors, the day's advice, training load (fitness, fatigue, form, load ratio), " +
        "the sessions planned today with an adaptation when readiness is not high, and the next goal race. Start here.",
      annotations: READ,
    },
    safe(async () => {
      const today = opts.today();
      const [{ readiness, load, advice }, planned, acts, race] = await Promise.all([
        loadTodayReadiness(db, today),
        listPlanned(db, today, today),
        listActivities(db, today, today),
        nextGoalRace(db, today),
      ]);
      const { results, unplanned } = matchPlan(planned, acts, today);
      return compact({
        date: today,
        readiness: readinessView(readiness),
        advice: advice.map((a) => ({ topic: a.title, text: a.text })),
        trainingLoad: loadView(load),
        plannedToday: results.map((r) => resultView(r, readiness)),
        doneToday: unplanned.length ? unplanned.map(activitySummary) : null,
        nextRace: race ? raceView(race, race.daysLeft, (await raceEstimates(db, [race], today)).get(race.id)) : null,
      });
    }),
  );

  server.registerTool(
    "get_athlete_profile",
    {
      title: "Athlete profile",
      description:
        "Who the runner is today: heart rate zones, VO2 max and its trend, weekly averages over 4 and 12 weeks, " +
        "intensity split of the last 4 weeks, road and trail records, current training load.",
      annotations: READ,
    },
    safe(async () => {
      const today = opts.today();
      const [profile, acts, vo2, loads] = await Promise.all([getSetting(db, "heartRateProfile"), loadActivityStats(db), vo2maxHistory(db), loadDays(db, today, today)]);
      const rec = records(acts);
      const recent = intensity(acts.filter((a) => a.date > addDays(today, -28)));
      const total = recent.easy + recent.moderate + recent.hard;
      const pct = (v: number) => (total ? round((v / total) * 100) : null);
      const load = acts.length ? loads.at(-1) : undefined;
      const latestVo2 = vo2.at(-1);
      const vo2Before = [...vo2].reverse().find((v) => v.date <= addDays(today, -84));
      const floors = profile?.zoneFloors ?? [];
      const rec_ = (r: (typeof rec)["longest"], value: unknown) => (r ? { value, date: r.activity.date, activityId: r.activity.id, name: r.activity.name } : null);
      return compact({
        date: today,
        heartRate: profile
          ? compact({
              maxHr: profile.maxHr,
              thresholdHr: profile.thresholdHr,
              zones: floors.map((lo, i) => ({ zone: i + 1, fromBpm: lo, toBpm: floors[i + 1] != null ? floors[i + 1]! - 1 : profile.maxHr })),
              source: "Garmin heart rate zones",
            })
          : null,
        vo2max: latestVo2 ? compact({ latest: latestVo2.value, date: latestVo2.date, twelveWeeksBefore: vo2Before?.value }) : null,
        trainingLoad: loadView(load),
        weeklyAverage4Weeks: weeklyAverages(acts, today, 4),
        weeklyAverage12Weeks: weeklyAverages(acts, today, 12),
        intensityLast4WeeksPct: total ? { easy: pct(recent.easy), moderate: pct(recent.moderate), hard: pct(recent.hard), note: "easy = zones 1-2, moderate = zone 3, hard = zones 4-5" } : null,
        roadRecords: Object.fromEntries(
          [...rec.efforts].map(([d, r]) => [BEST_EFFORT_LABELS[d as keyof typeof BEST_EFFORT_LABELS] ?? `${d} m`, { time: hms(r.value), pace: pace(d / r.value), date: r.activity.date, activityId: r.activity.id }]),
        ),
        trailRecords: compact({
          longest: rec_(rec.longest, `${km(rec.longest?.value)} km`),
          mostAscent: rec_(rec.mostAscent, `${round(rec.mostAscent?.value)} m`),
          fastestClimbing: rec_(rec.bestClimb, `${round(rec.bestClimb?.value)} m/h`),
          fastestDescent: rec_(rec.bestDescent, pace(rec.bestDescent?.value)),
        }),
        history: { activities: acts.length, firstActivity: acts[0]?.date ?? null },
      });
    }),
  );

  server.registerTool(
    "get_training_load",
    {
      title: "Training load",
      description:
        "Daily training load (Garmin's, EPOC based) with fitness (42-day), fatigue (7-day), form (fitness − fatigue, morning value) " +
        `and load ratio (7 days vs 4 weeks) over the last ${LOAD_DAYS} days at most, and week by week over the whole range: totals and the load figures on the week's last day. ` +
        "Form: > +5 fresh, −10 to +5 neutral, −30 to −10 building, < −30 overreaching.",
      inputSchema: { days: z.number().int().min(7).max(365).default(42).describe("Days back from today") },
      annotations: READ,
    },
    safe(async ({ days }: { days: number }) => {
      const today = opts.today();
      const start = addDays(today, -(days - 1));
      const [acts, series] = await Promise.all([loadActivityStats(db, weekStart(start), today), loadDays(db, start, today)]);
      const figures = (d: LoadDay) => compact({ fitness: round(d.fitness, 1), fatigue: round(d.fatigue, 1), form: round(d.form, 1), loadRatio: round(d.ratio, 2) });
      const byDate = new Map(series.map((d) => [d.date, d]));
      return {
        days: series.slice(-LOAD_DAYS).map((d) => ({ date: d.date, load: round(d.load), ...figures(d) })),
        weeks: weeks(acts, start, today).map((w) => {
          const t = totals(w.acts);
          const last = byDate.get(addDays(w.start, 6) < today ? addDays(w.start, 6) : today);
          return { weekOf: w.start, runs: t.runs, sessions: t.count, distanceKm: round(t.distanceM / 1000, 1), ascentM: round(t.ascentM), time: hms(t.timeS), load: round(t.load), ...(last ? figures(last) : {}) };
        }),
      };
    }),
  );

  server.registerTool(
    "get_health",
    {
      title: "Health",
      description:
        "Day by day: readiness score, sleep (duration, Garmin score and need, bedtime, wake-up), HRV, resting HR, " +
        "stress and Body Battery. Resting HR only counts with a recorded night; stress and Body Battery only when the watch was worn 12 h or more. " +
        "The runner often does not wear the watch at night: missing nights are normal.",
      inputSchema: { days: z.number().int().min(1).max(90).default(14).describe("Days back from today") },
      annotations: READ,
    },
    safe(async ({ days }: { days: number }) => {
      const today = opts.today();
      const start = addDays(today, -(days - 1));
      const [health, { days: ready }] = await Promise.all([loadHealthDays(db, start, today), loadReadiness(db, start, today)]);
      const score = new Map(ready.map((r) => [r.date, r]));
      return health.map((d) => {
        const s = d.sleep;
        const r = score.get(d.date);
        return compact({
          date: d.date,
          readiness: r?.score,
          readinessPartial: r && r.score != null ? r.coverage < 1 : null,
          sleep: s
            ? compact({
                duration: hms(s.sleepS)?.replace(/:\d{2}$/, ""),
                score: s.score,
                needH: round(s.needMin == null ? null : s.needMin / 60, 1),
                bedtime: s.startLocal?.slice(11, 16),
                wakeUp: s.endLocal?.slice(11, 16),
                deepMin: round(s.deepS == null ? null : s.deepS / 60),
                remMin: round(s.remS == null ? null : s.remS / 60),
                awakeMin: round(s.awakeS == null ? null : s.awakeS / 60),
              })
            : null,
          hrvMs: d.hrv?.lastNightAvg,
          hrvBalancedRange: d.hrv?.baselineBalancedLow != null ? `${d.hrv.baselineBalancedLow}-${d.hrv.baselineBalancedUpper}` : null,
          restingHr: d.restingHr,
          stressAvg: d.fullDay ? d.daily?.stressAvg : null,
          bodyBattery: d.fullDay && d.daily?.bodyBatteryMin != null ? `${d.daily.bodyBatteryMin}-${d.daily.bodyBatteryMax}` : null,
          steps: d.daily?.steps,
          wornHours: round(d.wornMin == null ? null : d.wornMin / 60, 1),
        });
      });
    }),
  );

  server.registerTool(
    "list_activities",
    {
      title: "Activities",
      description: "Activities, newest first: distance, time, pace, grade-adjusted pace, elevation, heart rate, training load and effect.",
      inputSchema: {
        start: date.optional().describe("First date (default: 90 days ago)"),
        end: date.optional().describe("Last date (default: today)"),
        sport: z.enum(["road", "trail", "other"]).optional(),
        limit: z.number().int().min(1).max(200).default(30),
      },
      annotations: READ,
    },
    safe(async ({ start, end, sport, limit }: { start?: string; end?: string; sport?: "road" | "trail" | "other"; limit: number }) => {
      const today = opts.today();
      const acts = await listActivities(db, start ?? addDays(today, -89), end ?? today, sport);
      return { count: acts.length, activities: acts.slice(0, limit).map(activitySummary) };
    }),
  );

  server.registerTool(
    "get_activity",
    {
      title: "Activity detail",
      description:
        "One activity in detail: summary, time in heart rate zones, laps, and computed metrics (best efforts, cardiac drift, " +
        "climbing speed, descent pace, pace in zone 2), running form and power. Team sports: top speed, sprints. Skiing: top speed, vertical drop, runs. Cardiac drift only means something on steady road runs.",
      inputSchema: { id: z.number().int().describe("Activity id, from list_activities") },
      annotations: READ,
    },
    safe(async ({ id }: { id: number }) => {
      const d = await getActivity(db, id);
      if (!d) throw new Error(`No activity ${id}`);
      const zones = d.activity.hrZonesS ? (JSON.parse(d.activity.hrZonesS) as number[]) : null;
      return compact({
        ...activitySummary(d.activity),
        location: d.activity.location,
        calories: d.activity.calories,
        avgCadence: usesPace(d.activity.typeKey) ? round(d.activity.avgCadence) : null,
        avgPowerW: d.activity.avgPower,
        details: detailsView(d.activity.typeKey, d.details),
        timeInHrZonesMin: zones ? Object.fromEntries(zones.map((s, i) => [`zone${i + 1}`, round(s / 60)])) : null,
        metrics: usesPace(d.activity.typeKey) ? metricsView(d.metrics) : null,
        speed: sportView(d.activity.typeKey, d.track),
        laps: d.laps.length > 1 ? d.laps.map(lapView(d.activity.typeKey)) : null,
      });
    }),
  );

  server.registerTool(
    "get_week",
    {
      title: "Week: planned vs done",
      description:
        "A week (Monday to Sunday): planned sessions with their status (done, partial, missed, today, upcoming, rest), " +
        "the activity that matched each one and the completion (markedDone: ticked by hand, the watch may have recorded nothing), unplanned activities, and planned vs done totals.",
      inputSchema: { date: date.optional().describe("Any day of the week (default: today)") },
      annotations: READ,
    },
    safe(async ({ date: d }: { date?: string }) => {
      const today = opts.today();
      const start = weekStart(d ?? today);
      const end = addDays(start, 6);
      const [planned, acts, { readiness }] = await Promise.all([listPlanned(db, start, end), listActivities(db, start, end), loadTodayReadiness(db, today)]);
      const { results, unplanned } = matchPlan(planned, [...acts].reverse(), today);
      const runs = planned.filter((s) => s.kind !== "rest");
      const done = results.filter((r) => r.status === "done" || r.status === "partial");
      return {
        week: { start, end },
        sessions: results.map((r) => resultView(r, r.session.date === today ? readiness : null)),
        unplannedActivities: unplanned.map(activitySummary),
        totals: {
          planned: { sessions: runs.length, distanceKm: round(runs.reduce((a, s) => a + (s.distanceM ?? 0), 0) / 1000, 1), ascentM: round(runs.reduce((a, s) => a + (s.elevationGainM ?? 0), 0)) },
          done: { sessions: done.length, activities: acts.length, distanceKm: round(acts.reduce((a, x) => a + (x.distanceM ?? 0), 0) / 1000, 1), ascentM: round(acts.reduce((a, x) => a + (x.elevationGainM ?? 0), 0)) },
        },
      };
    }),
  );

  server.registerTool(
    "list_goal_races",
    {
      title: "Goal races",
      description:
        "The races being prepared (A: main goal, B: important, C: preparation), with the days left and an estimated finish time " +
        "at today's form (from the best road efforts, VO2 max and, on trail, the runner's own trail factor).",
      inputSchema: { include_past: z.boolean().default(false) },
      annotations: READ,
    },
    safe(async ({ include_past }: { include_past: boolean }) => {
      const today = opts.today();
      const races = await listGoalRaces(db, include_past ? undefined : today);
      const estimates = await raceEstimates(db, races.filter((r) => r.date >= today), today);
      const days = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
      return races.map((r) => raceView(r, days(r.date), estimates.get(r.id)));
    }),
  );

  // ---------- Write: the plan ----------

  server.registerTool(
    "plan_sessions",
    {
      title: "Plan sessions",
      description:
        "Adds planned sessions; they appear in the Fenix app (Home, Plan). With replace_days, the sessions already planned on " +
        "those dates are removed first: use it to rewrite days. Sessions are not sent to the watch (Garmin's API is read-only). " +
        "Plan rest days too (kind rest).",
      inputSchema: {
        sessions: z.array(z.object({ date, ...sessionFields })).min(1).max(60),
        replace_days: z.boolean().default(false),
      },
      annotations: WRITE,
    },
    safe(async ({ sessions, replace_days }: { sessions: Record<string, unknown>[]; replace_days: boolean }) => {
      const ids = await createSessions(db, sessions.map((s) => toSession(s) as NewSession), replace_days);
      const dates = sessions.map((s) => s.date as string).sort();
      const saved = (await listPlanned(db, dates[0]!, dates.at(-1)!)).filter((s) => ids.includes(s.id));
      return { created: saved.map(sessionView) };
    }),
  );

  server.registerTool(
    "update_session",
    {
      title: "Update a planned session",
      description: "Changes some fields of a planned session (move it, change its distance or structure), or marks it done. Only the given fields change.",
      inputSchema: { id: z.number().int(), date: date.optional(), ...Object.fromEntries(Object.entries(sessionFields).map(([k, v]) => [k, v.optional()])), done: z.boolean().optional().describe("true once the runner says they did it, for a session the watch did not record (gym…); false to take it back") },
      annotations: { ...WRITE, idempotentHint: true },
    },
    safe(async ({ id, done, ...patch }: { id: number; done?: boolean } & Record<string, unknown>) => {
      if (done !== undefined) await markSession(db, id, done);
      const s = await updateSession(db, id, toSession(patch));
      if (!s) throw new Error(`No planned session ${id}`);
      return { updated: sessionView(s) };
    }),
  );

  server.registerTool(
    "delete_sessions",
    {
      title: "Delete planned sessions",
      description: "Deletes planned sessions by id, or every session between two dates. Past activities are never touched.",
      inputSchema: { ids: z.array(z.number().int()).optional(), start: date.optional(), end: date.optional() },
      annotations: DELETE,
    },
    safe(async (by: { ids?: number[]; start?: string; end?: string }) => ({ deleted: await deleteSessions(db, by) })),
  );

  server.registerTool(
    "save_goal_race",
    {
      title: "Save a goal race",
      description: "Creates a goal race (without id: name, date and sport needed) or updates one (with id: only the given fields change).",
      inputSchema: {
        id: z.number().int().optional(),
        name: z.string().min(1).max(100).optional(),
        date: date.optional(),
        sport: z.enum(["road", "trail"]).optional(),
        distance_km: z.number().positive().max(500).optional(),
        elevation_gain_m: z.number().min(0).max(30000).optional(),
        priority: z.enum(["A", "B", "C"]).optional().describe("A: main goal, B: important, C: preparation race"),
        target_time: z.string().optional().describe('Target finish time, "H:MM:SS"'),
        location: z.string().max(100).optional(),
        notes: z.string().max(2000).optional(),
      },
      annotations: WRITE,
    },
    safe(async (r: {
      id?: number; name?: string; date?: string; sport?: "road" | "trail"; distance_km?: number; elevation_gain_m?: number;
      priority?: "A" | "B" | "C"; target_time?: string; location?: string; notes?: string;
    }) => {
      const saved = await saveGoalRace(db, {
        id: r.id,
        name: r.name,
        date: r.date,
        sport: r.sport,
        distanceM: r.distance_km != null ? Number(r.distance_km) * 1000 : undefined,
        elevationGainM: r.elevation_gain_m,
        priority: r.priority,
        targetTimeS: r.target_time != null ? parseHms(r.target_time) : undefined,
        location: r.location,
        notes: r.notes,
      });
      if (!saved) throw new Error(`No goal race ${r.id}`);
      return { saved: raceView(saved) };
    }),
  );

  server.registerTool(
    "delete_goal_race",
    {
      title: "Delete a goal race",
      description: "Deletes a goal race by id.",
      inputSchema: { id: z.number().int() },
      annotations: DELETE,
    },
    safe(async ({ id }: { id: number }) => {
      if (!(await deleteGoalRace(db, id))) throw new Error(`No goal race ${id}`);
      return { deleted: id };
    }),
  );
}
