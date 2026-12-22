// The facts Claude reads to write the day's messages: one compact object, the runner's own usual values
// next to today's, and what changed since the last messages (the basis).

import type { Db } from "../db/driver.ts";
import { insight, sleep } from "../db/schema.ts";
import type { Sleep } from "../health/days.ts";
import { MARKERS, loadHealthOverview, type HealthOverview } from "../health/overview.ts";
import { listActivities, type Activity } from "../activities/queries.ts";
import { formVerdict, ratioVerdict } from "../metrics/load.ts";
import { strain } from "../metrics/strain.ts";
import { raceEstimates } from "../plan/estimate.ts";
import { KIND_INFO } from "../plan/kinds.ts";
import { listPlanned, nextGoalRace } from "../plan/queries.ts";
import type { Advice } from "../readiness/advice.ts";
import { adviceOf } from "../readiness/queries.ts";
import { addDays } from "../sync/dates.ts";
import { loadDay, type DayView, type Trend } from "../day/view.ts";
import { and, asc, desc, gte, lt, lte, notLike } from "drizzle-orm";
import { byClaude } from "./claude.ts";
import { debriefFacts, weekFacts, type DebriefFacts, type WeekFacts } from "./training.ts";

/** Days of activities and nights, of earlier messages and of the plan ahead Claude sees. */
const ACTIVITY_DAYS = 7;
const PREVIOUS_DAYS = 3;
const AHEAD_DAYS = 3;

/** A measure against the runner's usual value and range (8 readings out of 10 fall in it). */
type Measure = { value: number; usual: number | null; usualRange: [number, number] | null; vs: "above usual range" | "below usual range" | "in usual range" | null };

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
  /** The nights of the last week, oldest first: duration against the need, bed and wake times, stages. */
  recentNights: NightFacts[];
  /** Today's measures against the 30 days before. Steps and Body Battery are partial until the day ends. */
  measures: Record<string, Measure>;
  /** Strain of the day (0-21, from training load) and the range recovery calls for. */
  strain: {
    today: number;
    target: [low: number, high: number] | null;
    load: number;
    /** Minutes in heart rate zones 1-3 and 4-5 today. */
    easyMin: number;
    hardMin: number;
    /** Today's load against the usual training day. */
    loadVsUsual: string | null;
  };
  load: { form: number; formReading: string; fitness: number; fatigue: number; ratio: number | null; ratioReading: string | null } | null;
  last7Days: { date: string; recovery: number | null; sleepShareOfNeed: number | null; strain: number }[];
  recentActivities: ReturnType<typeof activityFacts>[];
  plan: {
    today: { id: number; title: string; kind: string; km: number | null; minutes: number | null; target: string | null; status: string }[];
    nextDays: { id: number; date: string; title: string; kind: string; km: number | null; minutes: number | null; target: string | null }[];
  };
  /** This week, Monday to Sunday: sessions planned and how they went, against the 4 weeks before. */
  week: WeekFacts;
  /** The activities of today and yesterday in detail, to debrief. */
  toDebrief: DebriefFacts[];
  nextRace: { name: string; date: string; daysLeft: number; km: number | null; ascentM: number | null; estimatedFinish: string | null } | null;
  /** The health markers: the last 7 days against the runner's normal range, sleep habits, stress, VO2 max, what moves their HRV. */
  health: HealthFacts;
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
    usualRange: t ? [round(t.low, digits)!, round(t.high, digits)!] : null,
    vs: t ? ({ up: "above usual range", down: "below usual range", same: "in usual range" } as const)[t.direction] : null,
  };
}

type NightFacts = ReturnType<typeof nightFacts>;
const nightFacts = (n: Sleep) => ({
  date: n.date,
  asleepMin: minutes(n.sleepS)!,
  needMin: n.needMin,
  bed: clock(n.startLocal),
  wake: clock(n.endLocal),
  deepMin: minutes(n.deepS),
  remMin: minutes(n.remS),
  awakeMin: minutes(n.awakeS),
  timesAwake: n.awakeCount,
  garminScore: n.score,
});

const activityFacts = (a: Activity) => ({
  date: a.date,
  name: a.name,
  sport: a.typeKey,
  km: round(a.distanceM && a.distanceM / 1000, 1),
  minutes: minutes(a.movingS ?? a.durationS) ?? 0,
  ascentM: round(a.elevationGainM),
  avgHr: a.avgHr,
  load: round(a.trainingLoad),
  strain: a.trainingLoad == null ? null : round(strain(a.trainingLoad), 1),
  /** Minutes in heart rate zones 1 to 5. */
  zonesMin: zones(a.hrZonesS),
});

function zones(json: string | null): number[] | null {
  try {
    const z = json ? (JSON.parse(json) as number[]) : null;
    return Array.isArray(z) ? z.map((s) => Math.round(s / 60)) : null;
  } catch {
    return null;
  }
}

/** Everything about `date` (today) Claude needs, from the database. */
export async function dayFacts(db: Db, date: string, aboutRunner: string): Promise<DayFacts> {
  const [v, recent, nights, ahead, race, previous, week, toDebrief, health] = await Promise.all([
    loadDay(db, date, date),
    listActivities(db, addDays(date, -(ACTIVITY_DAYS - 1)), date),
    db.select().from(sleep).where(and(gte(sleep.date, addDays(date, -(ACTIVITY_DAYS - 1))), lte(sleep.date, date))).orderBy(asc(sleep.date)),
    listPlanned(db, addDays(date, 1), addDays(date, AHEAD_DAYS)),
    nextGoalRace(db, date),
    // The day's own messages: debriefs and session advice are about one activity or session.
    db.select().from(insight)
      .where(and(gte(insight.date, addDays(date, -PREVIOUS_DAYS)), lt(insight.date, date), notLike(insight.place, "%:%")))
      .orderBy(desc(insight.date)),
    weekFacts(db, date),
    debriefFacts(db, date),
    loadHealthOverview(db, date, HEALTH_DAYS),
  ]);
  const [estimates, rules] = await Promise.all([race ? raceEstimates(db, [race], date) : null, adviceOf(db, date, v.recovery, v.load)]);
  const estimate = race && estimates?.get(race.id);
  return describeDay(v, {
    aboutRunner,
    recent,
    nights,
    ahead: ahead.filter((p) => KIND_INFO[p.kind].demand !== "rest"),
    race: race && { ...race, estimatedFinish: estimate ? hm(estimate.timeS) : null },
    previous: previous.filter(byClaude),
    week,
    toDebrief,
    rules,
    health,
  });
}

/** Period the health facts count nights over. */
const HEALTH_DAYS = 90;

type HealthFacts = ReturnType<typeof healthFacts>;
function healthFacts(o: HealthOverview) {
  const s = o.stress;
  const total = s ? s.restMin + s.lowMin + s.mediumMin + s.highMin : 0;
  const pct = (m: number) => (total ? Math.round((m / total) * 100) : null);
  return {
    nightsRecordedLast90Days: o.nights,
    markersLast7Days: Object.fromEntries(
      o.markers.filter((m) => m.recent != null).map((m) => {
        const d = MARKERS[m.id].digits;
        return [m.id, {
          average: round(m.recent, d),
          readings: m.recentCount,
          usual: round(m.range?.usual, d),
          usualRange: m.range ? [round(m.range.low, d), round(m.range.high, d)] : null,
          vs: m.status && ({ low: "below usual range", usual: "in usual range", high: "above usual range" } as const)[m.status],
        }];
      }),
    ),
    sleepDebtLast7NightsMin: o.sleep.debtMin,
    usualBedtime: o.sleep.bed && `${o.sleep.bed.usual} ± ${o.sleep.bed.spreadMin} min`,
    usualWakeUp: o.sleep.wake && `${o.sleep.wake.usual} ± ${o.sleep.wake.spreadMin} min`,
    stressLast7DaysPct: s && { rest: pct(s.restMin), low: pct(s.lowMin), medium: pct(s.mediumMin), high: pct(s.highMin), days: s.days },
    vo2max: o.vo2max && { value: o.vo2max.value, changeOver12Weeks: round(o.vo2max.change12w, 1) },
    /** Next-morning HRV after each condition against the other nights, in % of the usual HRV. */
    hrvLevers: o.levers.map((l) => ({ condition: l.label, hrvChangePct: l.effectPct, nights: l.nights })),
    nightsWithHrvLastYear: o.hrvNights,
  };
}

type Extras = {
  aboutRunner: string;
  /** What the fixed rules would say: a baseline Claude agrees with or refines. */
  rules: Advice[];
  recent: Activity[];
  nights: Sleep[];
  ahead: { id: number; date: string; title: string; kind: keyof typeof KIND_INFO; distanceM: number | null; durationS: number | null; target: string | null }[];
  race: { name: string; date: string; daysLeft: number; distanceM: number | null; elevationGainM: number | null; estimatedFinish: string | null } | null;
  previous: { date: string; place: string; title: string; text: string }[];
  week: WeekFacts;
  toDebrief: DebriefFacts[];
  health: HealthOverview;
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
      asleepMin: measure(minutes(night?.sleepS), t.asleep && { ...t.asleep, usual: t.asleep.usual / 60, low: t.asleep.low / 60, high: t.asleep.high / 60 }),
      stepsSoFarToday: measure(v.health.daily?.steps, t.steps),
    }).filter(([, m]) => m),
  ) as Record<string, Measure>;
  const bb = v.health.daily;
  if (bb?.bodyBatteryMin != null) measures.bodyBatteryLowestSoFar = { value: bb.bodyBatteryMin, usual: null, usualRange: null, vs: null };
  if (bb?.bodyBatteryMax != null) measures.bodyBatteryHighestSoFar = { value: bb.bodyBatteryMax, usual: null, usualRange: null, vs: null };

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
    strain: {
      today: round(v.effort.strain, 1)!,
      target: v.strainTarget,
      load: Math.round(v.effort.load),
      easyMin: Math.round(v.effort.lowZonesS / 60),
      hardMin: Math.round(v.effort.highZonesS / 60),
      loadVsUsual: t.load ? `${({ up: "above", down: "below", same: "at" } as const)[t.load.direction]} the usual training day (${Math.round(t.load.usual)})` : null,
    },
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
    recentNights: x.nights.map(nightFacts),
    recentActivities: x.recent.map(activityFacts),
    plan: {
      today: v.plan.map((r) => ({
        id: r.session.id,
        title: r.session.title,
        kind: KIND_INFO[r.session.kind].label,
        km: round(r.session.distanceM && r.session.distanceM / 1000, 1),
        minutes: minutes(r.session.durationS),
        target: r.session.target,
        status: r.status,
      })),
      nextDays: x.ahead.map((p) => ({
        id: p.id,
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
    appRules: x.rules.map((a) => ({ topic: a.key, text: a.text })),
    week: x.week,
    toDebrief: x.toDebrief,
    health: healthFacts(x.health),
    previousMessages: x.previous.map(({ date, place, title, text }) => ({ date, place, title, text })),
  };
}

/** Changes when the prompt asks for other messages, so that they are all written again. */
export const PROMPT_VERSION = 5;

/**
 * The facts whose change calls for new messages: a new night, a new score, an activity, the plan of the
 * next days, what the runner wrote about themself. Stress or steps creeping up through the day do not.
 */
export function basisOf(f: DayFacts): string {
  return JSON.stringify([
    PROMPT_VERSION,
    f.date,
    f.recovery.score,
    f.lastNight && [f.lastNight.date, f.lastNight.asleepMin],
    f.toDebrief.map((a) => [a.id, a.km, a.movingMin]),
    f.plan.today.map((s) => [s.id, s.title, s.status]),
    f.plan.nextDays.map((s) => [s.id, s.title, s.km, s.minutes]),
    f.aboutRunner,
  ]);
}
