// Analysis of one activity's 1 Hz track: grade-adjusted pace, best efforts, cardiac drift,
// climbing and descending speed, pace at an easy heart rate.
// Pure functions: the track comes from activities/fit.ts, nothing else is read.

import type { Track } from "../activities/fit.ts";

/** Distances of the best efforts, metres. */
export const BEST_EFFORT_DISTANCES = [1000, 5000, 10000, 21097.5, 42195] as const;
export const BEST_EFFORT_LABELS: Record<number, string> = {
  1000: "1 km",
  5000: "5 km",
  10000: "10 km",
  21097.5: "Half marathon",
  42195: "Marathon",
};

/** Moving below this speed (m/s) counts as stopped. Steep walking uphill stays above it. */
const MOVING = 0.3;
/** Grade computed over ±25 m of distance: smooth enough for barometric altitude. */
const GRADE_HALF_WINDOW_M = 25;
/** Slopes steeper than this (8 %) count as climbing or descending. */
const STEEP = 0.08;

export type TrackMetrics = {
  /** Grade-adjusted speed over moving time, m/s. */
  gapSpeed: number | null;
  /** Fastest time (s) over each distance of BEST_EFFORT_DISTANCES covered. */
  bestEfforts: Record<string, number>;
  /** Aerobic decoupling (%): drop in speed per heartbeat from the 1st to the 2nd half. Runs ≥ 60 min. */
  decouplingPct: number | null;
  /** Climbing on slopes ≥ 8 %: vertical speed (m/h) and time (s). */
  climbVam: number | null;
  climbS: number;
  /** Descending on slopes ≤ −8 %: speed (m/s) and time (s). */
  descentSpeed: number | null;
  descentS: number;
  /** Grade-adjusted speed (m/s) while heart rate is in zone 2, and time (s) spent there. */
  z2Speed: number | null;
  z2S: number;
};

/**
 * How much harder running on a slope is than on the flat, at the same speed (1 on the flat).
 * Polynomial fit of Strava's grade-adjusted pace curve (2017, from heart rate data), grade in %.
 * Gentler than Minetti's metabolic model on steep climbs, which made hiking pace look like racing.
 */
export function gradeFactor(grade: number) {
  const g = Math.max(-35, Math.min(35, grade * 100));
  const f = 0.98462 + 0.030266 * g + 0.0018814 * g ** 2 - 3.3882e-6 * g ** 3 - 4.5704e-7 * g ** 4;
  return f / 0.98462;
}

/** Grade of each point, from the altitude ±25 m of distance around it (null without altitude). */
export function grades(track: Track): (number | null)[] {
  const { dist, alt } = track;
  const n = dist.length;
  const out: (number | null)[] = new Array(n).fill(null);
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    const d = dist[i];
    if (d == null || alt[i] == null) continue;
    while (lo < i && (dist[lo] == null || alt[lo] == null || dist[lo]! < d - GRADE_HALF_WINDOW_M)) lo++;
    if (hi < i) hi = i;
    while (hi + 1 < n && (dist[hi + 1] == null || dist[hi + 1]! <= d + GRADE_HALF_WINDOW_M)) hi++;
    let h = hi;
    while (h > i && (dist[h] == null || alt[h] == null)) h--;
    const run = dist[h]! - dist[lo]!;
    if (run >= GRADE_HALF_WINDOW_M) out[i] = (alt[h]! - alt[lo]!) / run;
  }
  return out;
}

/** Seconds each point stands for: time to the next point, capped, as a pause is not moving time. */
export function durations(t: number[], cap = 5) {
  return t.map((v, i) => (i + 1 < t.length ? Math.min(Math.max(t[i + 1]! - v, 0), cap) : 1));
}

/** Fastest time over `meters`, in seconds (linear interpolation inside the first second). */
export function bestEffort(track: Track, meters: number): number | null {
  const { t, dist } = track;
  const pts: [number, number][] = [];
  for (let i = 0; i < t.length; i++) if (dist[i] != null) pts.push([t[i]!, dist[i]!]);
  if (!pts.length || pts.at(-1)![1] - pts[0]![1] < meters) return null;
  let best: number | null = null;
  let i = 0;
  for (let j = 1; j < pts.length; j++) {
    const target = pts[j]![1] - meters;
    if (target < pts[0]![1]) continue;
    while (i + 1 < j && pts[i + 1]![1] <= target) i++;
    const [t0, d0] = pts[i]!, [t1, d1] = pts[i + 1]!;
    const start = d1 > d0 ? t0 + ((target - d0) / (d1 - d0)) * (t1 - t0) : t0;
    const time = pts[j]![0] - start;
    if (time > 0 && (best === null || time < best)) best = time;
  }
  return best === null ? null : Math.round(best);
}

export function analyseTrack(track: Track, opts: { zone2?: [number, number]; running: boolean }): TrackMetrics {
  const { t, speed, hr, alt } = track;
  const n = t.length;
  const g = grades(track);
  const dt = durations(t);
  const gap = speed.map((v, i) => (v != null && v >= MOVING ? v * (g[i] != null ? gradeFactor(g[i]!) : 1) : null));

  // Grade-adjusted speed: equivalent flat distance over moving time.
  let flatDist = 0, moving = 0;
  for (let i = 0; i < n; i++) if (gap[i] != null) (flatDist += gap[i]! * dt[i]!, (moving += dt[i]!));
  const gapSpeed = moving > 60 ? flatDist / moving : null;

  // Climbing and descending on steep slopes.
  let climbUp = 0, climbS = 0, descDist = 0, descentS = 0;
  for (let i = 0; i + 1 < n; i++) {
    if (g[i] == null || speed[i] == null || speed[i]! < MOVING) continue;
    if (g[i]! >= STEEP) {
      climbS += dt[i]!;
      if (alt[i] != null && alt[i + 1] != null && alt[i + 1]! > alt[i]!) climbUp += alt[i + 1]! - alt[i]!;
    } else if (g[i]! <= -STEEP) {
      descentS += dt[i]!;
      descDist += speed[i]! * dt[i]!;
    }
  }
  // Under 5 minutes, a few bridges and ramps would give noisy values.
  const climbVam = climbS >= 300 ? (climbUp / climbS) * 3600 : null;
  const descentSpeed = descentS >= 300 ? descDist / descentS : null;

  // Pace at an easy heart rate: zone 2, after the first 5 minutes (heart rate lags at the start).
  let z2Dist = 0, z2S = 0;
  if (opts.zone2) {
    const [lo, hi] = opts.zone2;
    for (let i = 0; i < n; i++)
      if (t[i]! >= 300 && gap[i] != null && hr[i] != null && hr[i]! >= lo && hr[i]! < hi) (z2Dist += gap[i]! * dt[i]!, (z2S += dt[i]!));
  }
  const z2Speed = z2S >= 600 ? z2Dist / z2S : null;

  // Aerobic decoupling: grade-adjusted speed per beat, 1st half vs 2nd half of the moving time
  // after a 10-minute warm-up. Under 5 %, the aerobic base holds the effort.
  let decouplingPct: number | null = null;
  if (moving >= 3600) {
    const idx = [...Array(n).keys()].filter((i) => t[i]! >= 600 && gap[i] != null && hr[i] != null && hr[i]! > 0);
    const total = idx.reduce((s, i) => s + dt[i]!, 0);
    let acc = 0;
    const half = [{ d: 0, beats: 0 }, { d: 0, beats: 0 }];
    for (const i of idx) {
      const h = acc < total / 2 ? 0 : 1;
      half[h]!.d += gap[i]! * dt[i]!;
      half[h]!.beats += hr[i]! * dt[i]!;
      acc += dt[i]!;
    }
    const ef = half.map((x) => (x.beats ? x.d / x.beats : 0));
    if (ef[0]! > 0 && ef[1]! > 0) decouplingPct = ((ef[0]! - ef[1]!) / ef[0]!) * 100;
  }

  const bestEfforts: Record<string, number> = {};
  if (opts.running)
    for (const m of BEST_EFFORT_DISTANCES) {
      const s = bestEffort(track, m);
      if (s !== null) bestEfforts[String(m)] = s;
    }

  return { gapSpeed, bestEfforts, decouplingPct, climbVam, climbS, descentSpeed, descentS, z2Speed, z2S };
}
