// Training facts for Claude, next to the day's (facts.ts): the week against its plan, and the latest
// activities in detail, to be debriefed against the runner's similar runs.

import { inArray } from "drizzle-orm";
import type { Db } from "../db/driver.ts";
import { activityTrack } from "../db/schema.ts";
import type { Lap } from "../activities/fit.ts";
import { paceSecPerKm } from "../activities/queries.ts";
import { strain } from "../metrics/strain.ts";
import { efficiency, loadActivityStats, totals, weekStart, type ActivityStats, type Totals } from "../metrics/summary.ts";
import { KIND_INFO } from "../plan/kinds.ts";
import { matchPlan } from "../plan/match.ts";
import { listPlanned } from "../plan/queries.ts";
import { addDays } from "../sync/dates.ts";

/** Activities of today and yesterday get a debrief (an evening run may sync after midnight). */
export const DEBRIEF_DAYS = 2;
/** Similar runs are looked for in this many days before. */
const SIMILAR_DAYS = 90;
const SIMILAR_MAX = 10;
const LAPS_MAX = 25;

const round = (v: number | null | undefined, digits = 0) => (v == null ? null : Number(v.toFixed(digits)));
const minutes = (s: number | null | undefined) => (s == null ? null : Math.round(s / 60));
const km = (m: number | null | undefined) => round(m == null ? null : m / 1000, 1);
const mean = (v: (number | null)[]) => {
  const x = v.filter((n): n is number => n != null);
  return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null;
};
/** "5:12" per km. */
export function paceLabel(speed: number | null | undefined): string | null {
  const s = paceSecPerKm(speed);
  return s == null || s > 1200 ? null : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}
const sums = (t: Totals, share = 1) => ({
  runs: round(t.runs * share, 1),
  km: km(t.distanceM * share),
  ascentM: Math.round(t.ascentM * share),
  hours: round((t.timeS * share) / 3600, 1),
  load: Math.round(t.load * share),
});

export type WeekFacts = Awaited<ReturnType<typeof weekFacts>>;

/** The week of `date`, Monday to Sunday: sessions planned and how they went, against the 4 weeks before. */
export async function weekFacts(db: Db, date: string) {
  const start = weekStart(date);
  const end = addDays(start, 6);
  const [acts, planned] = await Promise.all([loadActivityStats(db, addDays(start, -28), end), listPlanned(db, start, end)]);
  const inWeek = acts.filter((a) => a.date >= start && a.date <= date);
  const plan = matchPlan(planned, inWeek, date);
  return {
    start,
    end,
    sessions: plan.results
      .filter((r) => r.status !== "rest")
      .map((r) => ({
        id: r.session.id,
        date: r.session.date,
        title: r.session.title,
        kind: KIND_INFO[r.session.kind].label,
        km: km(r.session.distanceM),
        minutes: minutes(r.session.durationS),
        target: r.session.target,
        status: r.status,
        completionPct: r.completion == null ? null : Math.round(r.completion * 100),
        done: r.activity && { name: r.activity.name, km: km(r.activity.distanceM), minutes: minutes(r.activity.movingS ?? r.activity.durationS) },
      })),
    notPlanned: plan.unplanned.map((a) => ({ date: a.date, name: a.name, km: km(a.distanceM), minutes: minutes(a.movingS ?? a.durationS) })),
    soFar: sums(totals(inWeek)),
    usualWeek: sums(totals(acts.filter((a) => a.date < start)), 1 / 4),
  };
}

export type DebriefFacts = Awaited<ReturnType<typeof debriefFacts>>[number];

/** The activities of the last DEBRIEF_DAYS in detail: laps, effort, the session planned, and similar runs before. */
export async function debriefFacts(db: Db, date: string) {
  const from = addDays(date, -(DEBRIEF_DAYS - 1));
  const [acts, planned] = await Promise.all([loadActivityStats(db, addDays(date, -SIMILAR_DAYS), date), listPlanned(db, from, date)]);
  const recent = acts.filter((a) => a.date >= from);
  if (!recent.length) return [];
  const tracks = await db.select({ id: activityTrack.activityId, laps: activityTrack.laps }).from(activityTrack).where(inArray(activityTrack.activityId, recent.map((a) => a.id)));
  const lapsOf = new Map(tracks.map((t) => [t.id, t.laps ? (JSON.parse(t.laps) as Lap[]) : []]));
  const sessionOf = new Map(matchPlan(planned, recent, date).results.filter((r) => r.activity).map((r) => [r.activity!.id, r]));

  return recent.map((a) => {
    const s = sessionOf.get(a.id);
    const laps = lapsOf.get(a.id) ?? [];
    const similar = similarRuns(a, acts);
    return {
      id: a.id,
      date: a.date,
      start: a.startLocal.slice(11, 16),
      name: a.name,
      sport: a.typeKey,
      km: km(a.distanceM),
      movingMin: minutes(a.movingS ?? a.durationS),
      elapsedMin: minutes(a.durationS),
      pacePerKm: paceLabel(a.avgSpeed),
      gradeAdjustedPacePerKm: paceLabel(a.metrics?.gapSpeed ?? a.gapSpeed),
      ascentM: round(a.elevationGainM),
      descentM: round(a.elevationLossM),
      avgHr: a.avgHr,
      maxHr: a.maxHr,
      load: round(a.trainingLoad),
      strain: a.trainingLoad == null ? null : strain(a.trainingLoad),
      garminEffect: a.effectLabel,
      aerobicEffect: a.aerobicEffect,
      anaerobicEffect: a.anaerobicEffect,
      zonesMin: a.hrZonesS ? (JSON.parse(a.hrZonesS) as number[]).map((x) => Math.round(x / 60)) : null,
      metresPerHeartbeat: round(efficiency(a), 2),
      hrDriftPct: round(a.metrics?.decouplingPct, 1),
      climbingMetresPerHour: round(a.metrics?.climbVam),
      planned: s && {
        title: s.session.title,
        kind: KIND_INFO[s.session.kind].label,
        km: km(s.session.distanceM),
        minutes: minutes(s.session.durationS),
        target: s.session.target,
        completionPct: s.completion == null ? null : Math.round(s.completion * 100),
      },
      laps: laps.slice(0, LAPS_MAX).map((l) => ({
        km: km(l.distanceM),
        min: round(l.timerS == null ? null : l.timerS / 60, 1),
        pacePerKm: paceLabel(l.avgSpeed),
        avgHr: l.avgHr,
        ascentM: round(l.ascentM),
      })),
      similarBefore: similar.length
        ? {
            count: similar.length,
            pacePerKm: paceLabel(mean(similar.map((x) => x.avgSpeed))),
            avgHr: round(mean(similar.map((x) => x.avgHr))),
            metresPerHeartbeat: round(mean(similar.map(efficiency)), 2),
            ascentM: round(mean(similar.map((x) => x.elevationGainM))),
          }
        : null,
    };
  });
}

/** Earlier activities of the same type and a distance within 30 %, latest first. */
function similarRuns(a: ActivityStats, all: ActivityStats[]): ActivityStats[] {
  const d = a.distanceM ?? 0;
  return all
    .filter((x) => x.date < a.date && x.typeKey === a.typeKey && d > 0 && Math.abs((x.distanceM ?? 0) - d) <= d * 0.3)
    .sort((x, y) => y.date.localeCompare(x.date))
    .slice(0, SIMILAR_MAX);
}
