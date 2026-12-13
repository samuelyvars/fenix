// What the MCP tools return: database rows turned into plain, readable objects.

import {
  BEST_EFFORT_LABELS,
  KIND_INFO,
  adaptation,
  fieldStats,
  formVerdict,
  ratioVerdict,
  skiRuns,
  skiTotals,
  sportKind,
  topSpeed,
  usesPace,
  type Activity,
  type ActivityDetails,
  type ActivityMetrics,
  type GoalRace,
  type Lap,
  type LoadDay,
  type PlannedSession,
  type RaceEstimate,
  type Readiness,
  type SessionResult,
  type Track,
} from "@fenix/core";
import { compact, hms, km, kmh, pace, round } from "./format.ts";

/** Pace on foot, km/h otherwise. */
const speedView = (typeKey: string, speed: number | null) => (usesPace(typeKey) ? { pace: pace(speed) } : { avgSpeedKmh: kmh(speed) });

export function activitySummary(a: Activity) {
  return compact({
    id: a.id,
    date: a.date,
    start: a.startLocal.slice(11, 16),
    name: a.name,
    sport: a.sport,
    type: a.typeKey,
    distanceKm: km(a.distanceM),
    movingTime: hms(a.movingS ?? a.durationS),
    elapsedTime: a.durationS && a.movingS && a.durationS - a.movingS > 60 ? hms(a.durationS) : null,
    ...speedView(a.typeKey, a.avgSpeed),
    gradeAdjustedPace: usesPace(a.typeKey) ? pace(a.gapSpeed) : null,
    ascentM: round(a.elevationGainM),
    descentM: round(a.elevationLossM),
    avgHr: a.avgHr,
    maxHr: a.maxHr,
    trainingLoad: round(a.trainingLoad),
    aerobicEffect: round(a.aerobicEffect, 1),
    anaerobicEffect: round(a.anaerobicEffect, 1),
    mainEffect: a.effectLabel,
  });
}

export function metricsView(m: ActivityMetrics | null) {
  if (!m) return null;
  const be = m.bestEfforts ? (JSON.parse(m.bestEfforts) as Record<string, number>) : {};
  return compact({
    bestEfforts: Object.keys(be).length
      ? Object.fromEntries(Object.entries(be).map(([d, s]) => [BEST_EFFORT_LABELS[Number(d) as keyof typeof BEST_EFFORT_LABELS] ?? `${d} m`, hms(s)]))
      : null,
    cardiacDriftPct: round(m.decouplingPct, 1),
    climbingSpeedMPerH: round(m.climbVam),
    climbingTime: hms(m.climbS),
    descentPace: pace(m.descentSpeed),
    descentTime: hms(m.descentS),
    zone2Pace: pace(m.z2Speed),
    zone2Time: hms(m.z2S),
  });
}

/** Running form, power and the like, from Garmin's own figures. */
export function detailsView(typeKey: string, d: ActivityDetails) {
  const onFoot = usesPace(typeKey);
  return compact({
    bestPace: onFoot ? pace(d.maxSpeed) : null,
    strideM: onFoot ? round(d.strideCm == null ? null : d.strideCm / 100, 2) : null,
    groundContactMs: round(d.groundContactMs),
    verticalOscillationCm: round(d.verticalOscillationCm, 1),
    verticalRatioPct: round(d.verticalRatioPct, 1),
    normalisedPowerW: round(d.normPower),
    maxPowerW: round(d.maxPower),
    vigorousMin: d.vigorousMin,
    moderateMin: d.moderateMin,
    sweatLossMl: round(d.sweatMl),
  });
}

/** Top speed, sprints or ski runs: sports read in speed only. */
export function sportView(typeKey: string, track: Track | null) {
  if (!track || usesPace(typeKey)) return null;
  const kind = sportKind(typeKey);
  if (kind === "field") {
    const s = fieldStats(track);
    return compact({ topSpeedKmh: kmh(s.topSpeed), sprintsAbove20Kmh: s.sprints, metresAbove15Kmh: round(s.fastM), metresPerMin: round(s.metresPerMin) });
  }
  const runs = kind === "downhill" ? skiRuns(track) : [];
  if (!runs.length) return compact({ topSpeedKmh: kmh(topSpeed(track)) });
  const t = skiTotals(runs);
  return compact({
    topSpeedKmh: kmh(t.topSpeed),
    avgSpeedSkiingKmh: kmh(t.avgSpeed),
    verticalDropM: round(t.dropM),
    distanceSkiedKm: km(t.distanceM),
    timeSkiing: hms(t.movingS),
    runs: runs.map((r) => compact({ dropM: round(r.dropM), distanceKm: km(r.distanceM), time: hms(r.movingS), topSpeedKmh: kmh(r.topSpeed) })),
  });
}

export const lapView = (typeKey: string) => (l: Lap) =>
  compact({
    lap: l.index,
    distanceKm: km(l.distanceM),
    time: hms(l.timerS),
    ...speedView(typeKey, l.avgSpeed),
    avgHr: l.avgHr,
    maxHr: l.maxHr,
    ascentM: round(l.ascentM),
    descentM: round(l.descentM),
    cadence: round(l.avgCadence),
  });

export function readinessView(r: Readiness) {
  return compact({
    score: r.score,
    band: r.band?.label ?? null,
    partial: r.coverage < 1,
    nightRecorded: r.night,
    factors: r.factors.map((f) => compact({ factor: f.label, weight: f.weight, score: round(f.score), detail: f.detail })),
  });
}

export function loadView(l: LoadDay | undefined) {
  if (!l) return null;
  return compact({
    fitness: round(l.fitness, 1),
    fatigue: round(l.fatigue, 1),
    form: round(l.form, 1),
    formReading: formVerdict(l.form).label,
    loadRatio: round(l.ratio, 2),
    loadRatioReading: ratioVerdict(l.ratio)?.label ?? null,
  });
}

export function sessionView(s: PlannedSession) {
  return compact({
    id: s.id,
    date: s.date,
    sport: s.sport,
    kind: s.kind,
    title: s.title,
    description: s.description,
    distanceKm: km(s.distanceM),
    durationMin: round(s.durationS == null ? null : s.durationS / 60),
    elevationGainM: round(s.elevationGainM),
    target: s.target,
  });
}

export function resultView(r: SessionResult, readiness?: Readiness | null) {
  return compact({
    ...sessionView(r.session),
    status: r.status,
    markedDone: r.session.doneAt ? true : null,
    completionPct: r.completion == null ? null : round(r.completion * 100),
    doneWith: r.activity ? activitySummary(r.activity) : null,
    adaptation: readiness && (r.status === "today" || r.status === "upcoming") ? adaptation(r.session.kind, readiness) : null,
  });
}

/** Estimated finish at today's form, and what it starts from. */
export function estimateView(e: RaceEstimate | undefined) {
  if (!e) return undefined;
  const from = `${BEST_EFFORT_LABELS[e.from.distanceM] ?? `${e.from.distanceM / 1000} km`} in ${hms(e.from.timeS)} on ${e.from.date} (best road effort of the last 6 months), carried to the race's effort-km (km + climbing / 100) with Riegel's formula`;
  const vo2 = e.vo2max && e.vo2max.then !== e.vo2max.now ? `; VO2 max ${e.vo2max.then} → ${e.vo2max.now} since` : "";
  const trail = e.trailFactor == null ? "" : `; × ${e.trailFactor.toFixed(2)} trail factor (${e.trailRuns ? `median of ${e.trailRuns} trail runs of 2 h or more this year` : "default: no trail run of 2 h or more this year"})`;
  return { finish: hms(Math.round(e.timeS / 60) * 60), basis: from + vo2 + trail, precision: "about ±5 %" };
}

export function raceView(r: GoalRace, daysLeft?: number, estimate?: RaceEstimate) {
  return compact({
    id: r.id,
    name: r.name,
    date: r.date,
    daysLeft,
    sport: r.sport,
    distanceKm: km(r.distanceM),
    elevationGainM: round(r.elevationGainM),
    priority: r.priority,
    targetTime: hms(r.targetTimeS),
    estimatedFinish: estimateView(estimate),
    location: r.location,
    notes: r.notes,
  });
}

export const KINDS_HELP = Object.entries(KIND_INFO)
  .map(([k, v]) => `${k} (${v.label.toLowerCase()}, ${v.demand})`)
  .join(", ");
