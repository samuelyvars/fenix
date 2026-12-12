// Figures for team sports and downhill skiing, from the activity's track.
// Pure functions, computed when an activity is opened: nothing is stored.

import type { Track } from "../activities/fit.ts";
import { durations } from "./track.ts";

const KMH = 1 / 3.6;
/** Team sports: running fast from 15 km/h, sprinting from 20 km/h (FIFA's high-speed running starts at 19.8). */
export const FAST_KMH = 15;
export const SPRINT_KMH = 20;
/** Lower limit of each speed band, km/h: walking, jogging, fast running, sprinting. */
export const SPEED_BANDS = [0, 7, FAST_KMH, SPRINT_KMH] as const;
/** The watch skips points while little changes (standing, walking): gaps up to this long count. */
const MAX_GAP_S = 30;
/** Dips shorter than this do not split a sprint in two. */
const SPRINT_GAP_S = 2;

/** Highest speed recorded, m/s (the watch already filters its GPS speed). Same value as Garmin Connect. */
export function topSpeed(track: Track, from = 0, to = track.t.length - 1): number | null {
  let best: number | null = null;
  for (let i = from; i <= to; i++) if (track.speed[i] != null && track.speed[i]! > (best ?? 0)) best = track.speed[i]!;
  return best;
}

export type FieldStats = {
  topSpeed: number | null;
  sprints: number;
  /** Distance run above FAST_KMH, m. */
  fastM: number;
  /** Time in each of SPEED_BANDS, s. */
  bandsS: number[];
  /** Whole distance over the whole time, breaks included. */
  metresPerMin: number | null;
};

export function fieldStats(track: Track): FieldStats {
  const { t, speed, dist } = track;
  const dt = durations(t);
  const recorded = durations(t, MAX_GAP_S);
  const bandsS = SPEED_BANDS.map(() => 0);
  let sprints = 0, lastSprintAt = -Infinity, fastM = 0;
  for (let i = 0; i < t.length; i++) {
    const v = speed[i] ?? 0;
    bandsS[SPEED_BANDS.findLastIndex((from) => v >= from * KMH)]! += recorded[i]!;
    if (v >= FAST_KMH * KMH) fastM += v * dt[i]!;
    if (v < SPRINT_KMH * KMH) continue;
    if (t[i]! - lastSprintAt > SPRINT_GAP_S) sprints++;
    lastSprintAt = t[i]! + dt[i]!;
  }
  const minutes = ((t.at(-1) ?? 0) - (t[0] ?? 0)) / 60;
  const total = dist.findLast((d) => d != null) ?? 0;
  return { topSpeed: topSpeed(track), sprints, fastM, bandsS, metresPerMin: minutes >= 1 && total ? total / minutes : null };
}

/** A descent must lose this much altitude to count as a run; a climb this high (a lift) ends it. */
const RUN_DROP_M = 40;
/** Below this speed (m/s) the skier is standing. */
const SKIING = 1;

export type SkiRun = {
  /** Seconds since the start of the activity. */
  startS: number;
  dropM: number;
  distanceM: number;
  /** Time moving, s. */
  movingS: number;
  topSpeed: number | null;
  avgSpeed: number | null;
};

/** Ski runs: from each top to the next bottom, read on the altitude. Lifts and waiting are left out. */
export function skiRuns(track: Track): SkiRun[] {
  const { alt } = track;
  const runs: SkiRun[] = [];
  let top = -1, bottom = -1, descending = false;
  const close = () => runs.push(skiRun(track, top, bottom));
  for (let i = 0; i < alt.length; i++) {
    const a = alt[i];
    if (a == null) continue;
    if (top < 0) top = bottom = i;
    if (descending) {
      if (a < alt[bottom]!) bottom = i;
      else if (a - alt[bottom]! >= RUN_DROP_M) {
        close();
        descending = false;
        top = i;
      }
    } else if (a >= alt[top]!) top = i; // the last point at the top: waiting there is not skiing
    else if (alt[top]! - a >= RUN_DROP_M) {
      descending = true;
      bottom = i;
    }
  }
  if (descending) close();
  return runs;
}

function skiRun(track: Track, from: number, to: number): SkiRun {
  const { t, alt, speed } = track;
  const dt = durations(t);
  let distanceM = 0, movingS = 0;
  for (let i = from; i < to; i++) {
    if ((speed[i] ?? 0) < SKIING) continue;
    distanceM += speed[i]! * dt[i]!;
    movingS += dt[i]!;
  }
  return {
    startS: t[from]!,
    dropM: alt[from]! - alt[to]!,
    distanceM,
    movingS,
    topSpeed: topSpeed(track, from, to),
    avgSpeed: movingS ? distanceM / movingS : null,
  };
}

/** Totals of a ski day, runs only. */
export function skiTotals(runs: SkiRun[]) {
  const sum = (pick: (r: SkiRun) => number) => runs.reduce((s, r) => s + pick(r), 0);
  const distanceM = sum((r) => r.distanceM), movingS = sum((r) => r.movingS);
  return {
    distanceM,
    movingS,
    dropM: sum((r) => r.dropM),
    avgSpeed: movingS ? distanceM / movingS : null,
    topSpeed: runs.length ? Math.max(...runs.map((r) => r.topSpeed ?? 0)) : null,
  };
}
