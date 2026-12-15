// The facts Claude reads to write the day's messages: one compact object, the runner's own usual values
// next to today's, and what changed since the last messages (the basis).

import type { Db } from "../db/driver.ts";
import { insight } from "../db/schema.ts";
import { listActivities, type Activity } from "../activities/queries.ts";
import { formVerdict, ratioVerdict } from "../metrics/load.ts";
import { raceEstimates } from "../plan/estimate.ts";
import { KIND_INFO } from "../plan/kinds.ts";
import { listPlanned, nextGoalRace } from "../plan/queries.ts";
import { addDays } from "../sync/dates.ts";
import { loadDay, type DayView, type Trend } from "../day/view.ts";
import { and, desc, gte, lt } from "drizzle-orm";

/** Days of activities, of earlier messages and of the plan ahead Claude sees. */
const ACTIVITY_DAYS = 7;
const PREVIOUS_DAYS = 3;
const AHEAD_DAYS = 3;

type Measure = { value: number; usual: number | null; vs: "above usual" | "below usual" | "usual" | null };

export type DayFacts = {
  date: string;
  weekday: string;
  /** What the runner wrote about themself in Settings. */
  aboutRunner: string | null;
  recovery: {
    score: number | null;
    band: string | null;
    /** No night recorded: the score rests on training load alone. */
    partial: boolean;
    factors: { name: string; score: number | null; detail: string }[];
  };
  lastNight: {
    date: string;
    asleepMin: number;
    needMin: number;
    shareOfNeed: number;
    bed: string | null;
    wake: string | null;
    deepMin: number | null;
    remMin: number | null;
    awakeMin: number | null;
  } | null;
  /** Today's measures against the 30 days before. Steps and Body Battery are partial until the day ends. */
  measures: Record<string, Measure>;
  load: { form: number; formReading: string; fitness: number; fatigue: number; ratio: number | null; ratioReading: string | null } | null;
  last7Days: { date: string; recovery: number | null; sleepShareOfNeed: number | null; strain: number }[];
  recentActivities: { date: string; name: string | null; sport: string; km: number | null; minutes: number; ascentM: number | null; avgHr: number | null; load: number | null }[];
  plan: {
    today: { title: string; kind: string; km: number | null; minutes: number | null; target: string | null; status: string }[];
    nextDays: { date: string; title: string; kind: string; km: number | null; minutes: number | null; target: string | null }[];
  };
  nextRace: { name: string; date: string; daysLeft: number; km: number | null; ascentM: number | null; estimatedFinish: string | null } | null;
  /** What the app's fixed rules say today: a starting point, not a script. */
  appRules: { topic: string; text: string }[];
  /** Messages of the last days, to follow on from them rather than repeat them. */
  previousMessages: { date: string; place: string; title: string; text: string }[];
};

const round = (v: number | null | undefined, digits = 0) => (v == null ? null : Number(v.toFixed(digits)));
const clock = (local: string | null) => local?.slice(11, 16) ?? null;
const minutes = (s: number | null | undefined) => (s == null ? null : Math.round(s / 60));
const hm = (s: number) => `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, "0")}`;

function measure(value: number | null | undefined, t: Trend | null, digits = 0): Measure | null {
  if (value == null) return null;
  return {
    value: round(value, digits)!,
    usual: round(t?.usual, digits),
    vs: t ? ({ up: "above usual", down: "below usual", same: "usual" } as const)[t.direction] : null,
  };
}

const activityFacts = (a: Activity) => ({
  date: a.date,
  name: a.name,
  sport: a.typeKey,
  km: round(a.distanceM && a.distanceM / 1000, 1),
  minutes: minutes(a.movingS ?? a.durationS) ?? 0,
  ascentM: round(a.elevationGainM),
  avgHr: a.avgHr,
  load: round(a.trainingLoad),
});

/** Everything about `date` (today) Claude needs, from the database. */
export async function dayFacts(db: Db, date: string, aboutRunner: string): Promise<DayFacts> {
  const [v, recent, ahead, race, previous] = await Promise.all([
    loadDay(db, date, date),
    listActivities(db, addDays(date, -(ACTIVITY_DAYS - 1)), date),
    listPlanned(db, addDays(date, 1), addDays(date, AHEAD_DAYS)),
    nextGoalRace(db, date),
    db.select().from(insight).where(and(gte(insight.date, addDays(date, -PREVIOUS_DAYS)), lt(insight.date, date))).orderBy(desc(insight.date)),
  ]);
  const estimate = race && (await raceEstimates(db, [race], date)).get(race.id);
  return describeDay(v, {
    aboutRunner,
    recent,
    ahead: ahead.filter((p) => KIND_INFO[p.kind].demand !== "rest"),
    race: race && { ...race, estimatedFinish: estimate ? hm(estimate.timeS) : null },
    previous,
  });
}

type Extras = {
  aboutRunner: string;
  recent: Activity[];
  ahead: { date: string; title: string; kind: keyof typeof KIND_INFO; distanceM: number | null; durationS: number | null; target: string | null }[];
  race: { name: string; date: string; daysLeft: number; distanceM: number | null; elevationGainM: number | null; estimatedFinish: string | null } | null;
  previous: { date: string; place: string; title: string; text: string }[];
};

/** The facts of a loaded day (pure, for tests). */
export function describeDay(v: DayView, x: Extras): DayFacts {
  const night = v.health.sleep;
  const t = v.trends;
  const measures = Object.fromEntries(
    Object.entries({
      hrvMs: measure(v.health.hrv?.lastNightAvg, t.hrv),
      restingHrBpm: measure(v.health.restingHr, t.restingHr),
      sleepBreathingPerMin: measure(night?.respirationAvg, t.respiration, 1),
      stressAvg: measure(v.health.fullDay ? v.health.daily?.stressAvg : null, t.stress),
      asleepMin: measure(minutes(night?.sleepS), t.asleep && { ...t.asleep, usual: t.asleep.usual / 60 }),
      stepsSoFarToday: measure(v.health.daily?.steps, t.steps),
    }).filter(([, m]) => m),
  ) as Record<string, Measure>;
  const bb = v.health.daily;
  if (bb?.bodyBatteryMin != null) measures.bodyBatteryLowestSoFar = { value: bb.bodyBatteryMin, usual: null, vs: null };
  if (bb?.bodyBatteryMax != null) measures.bodyBatteryHighestSoFar = { value: bb.bodyBatteryMax, usual: null, vs: null };

  const last = v.lastNight;
  return {
    date: v.date,
    weekday: new Date(`${v.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }),
    aboutRunner: x.aboutRunner.trim() || null,
    recovery: {
      score: v.recovery.score,
      band: v.recovery.band?.label ?? null,
      partial: !v.recovery.night,
      factors: v.recovery.factors.map((f) => ({ name: f.label, score: f.score, detail: f.detail })),
    },
    lastNight: last && {
      date: last.date,
      asleepMin: minutes(last.sleepS)!,
      needMin: last.needMin ?? v.sleep?.needMin ?? 480,
      shareOfNeed: v.sleep?.performance ?? Math.round((last.sleepS / 60 / (last.needMin ?? 480)) * 100),
      bed: clock(last.startLocal),
      wake: clock(last.endLocal),
      deepMin: minutes(last.deepS),
      remMin: minutes(last.remS),
      awakeMin: minutes(last.awakeS),
    },
    measures,
    load: v.load
      ? {
          form: Math.round(v.load.form),
          formReading: formVerdict(v.load.form).label,
          fitness: Math.round(v.load.fitness),
          fatigue: Math.round(v.load.fatigue),
          ratio: round(v.load.ratio, 2),
          ratioReading: ratioVerdict(v.load.ratio)?.label ?? null,
        }
      : null,
    last7Days: v.week.map((d) => ({ date: d.date, recovery: d.recovery, sleepShareOfNeed: d.sleep, strain: round(d.strain, 1)! })),
    recentActivities: x.recent.map(activityFacts),
    plan: {
      today: v.plan.map((r) => ({
        title: r.session.title,
        kind: KIND_INFO[r.session.kind].label,
        km: round(r.session.distanceM && r.session.distanceM / 1000, 1),
        minutes: minutes(r.session.durationS),
        target: r.session.target,
        status: r.status,
      })),
      nextDays: x.ahead.map((p) => ({
        date: p.date,
        title: p.title,
        kind: KIND_INFO[p.kind].label,
        km: round(p.distanceM && p.distanceM / 1000, 1),
        minutes: minutes(p.durationS),
        target: p.target,
      })),
    },
    nextRace: x.race && {
      name: x.race.name,
      date: x.race.date,
      daysLeft: x.race.daysLeft,
      km: round(x.race.distanceM && x.race.distanceM / 1000, 1),
      ascentM: x.race.elevationGainM,
      estimatedFinish: x.race.estimatedFinish,
    },
    appRules: v.advice.map((a) => ({ topic: a.key, text: a.text })),
    previousMessages: x.previous.map(({ date, place, title, text }) => ({ date, place, title, text })),
  };
}

/**
 * The facts whose change calls for new messages: a new night, a new score, an activity, the plan of the
 * day, what the runner wrote about themself. Stress or steps creeping up through the day do not.
 */
export function basisOf(f: DayFacts): string {
  return JSON.stringify([
    f.date,
    f.recovery.score,
    f.lastNight && [f.lastNight.date, f.lastNight.asleepMin],
    f.recentActivities.filter((a) => a.date === f.date).map((a) => [a.name, a.km, a.minutes]),
    f.plan.today.map((s) => [s.title, s.status]),
    f.aboutRunner,
  ]);
}
