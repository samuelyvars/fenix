// Converts Garmin responses into table rows. Pure functions, tested on
// synthetic fixtures shaped like the real responses.
//
// Garmin uses negative values (-1, -2) and null for "no reading": they all become null.

import type { bodyBattery, dailySummary, heartRateDay, hrv, sleep, vo2max } from "../db/schema.ts";

export type DailySummaryRow = typeof dailySummary.$inferInsert;
export type SleepRow = typeof sleep.$inferInsert;
export type HrvRow = typeof hrv.$inferInsert;
export type BodyBatteryRow = typeof bodyBattery.$inferInsert;
export type HeartRateDayRow = typeof heartRateDay.$inferInsert;
export type Vo2maxRow = typeof vo2max.$inferInsert;

// Garmin payloads are loosely typed: we read them defensively.
type Json = Record<string, any>;

/** Number ≥ 0, otherwise null. */
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
export const int = (v: unknown) => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const minutes = (ms: unknown) => {
  const n = num(ms);
  return n === null ? null : Math.round(n / 60_000);
};
export const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const isoUtc = (ms: unknown) => (typeof ms === "number" ? new Date(ms).toISOString() : null);
/** Garmin's "local" timestamps are local wall-clock times encoded as if they were UTC. */
const isoLocal = (ms: unknown) => (typeof ms === "number" ? new Date(ms).toISOString().slice(0, 19) : null);

export function parseDailySummary(d: Json): DailySummaryRow | null {
  const date = str(d?.calendarDate);
  if (!date) return null;
  const mv = d.movement ?? {};
  const hr = d.heartRate ?? {};
  const st = d.stress ?? {};
  const bb = d.bodyBattery ?? {};
  const rs = d.respiration ?? {};
  const ox = d.pulseOx ?? {};
  return {
    date,
    steps: int(mv.steps?.value),
    stepGoal: int(mv.steps?.goal),
    distanceM: num(mv.steps?.distanceInMeters),
    floorsUp: int(mv.floorsAscended?.value),
    floorsDown: int(mv.floorsDescended?.value),
    caloriesTotal: int(d.calories?.burnedTotal),
    caloriesActive: int(d.calories?.burnedActive),
    caloriesResting: int(d.calories?.burnedResting),
    hrMin: int(hr.minValue),
    hrMax: int(hr.maxValue),
    hrResting: int(hr.restingValue),
    intensityModerateMin: int(d.intensityMinutes?.moderate),
    intensityVigorousMin: int(d.intensityMinutes?.vigorous),
    stressAvg: int(st.avgLevel),
    stressMax: int(st.maxLevel),
    stressRestMin: minutes(st.restDurationInMillis),
    stressLowMin: minutes(st.lowStressDurationInMillis),
    stressMediumMin: minutes(st.mediumStressDurationInMillis),
    stressHighMin: minutes(st.highStressDurationInMillis),
    stressActivityMin: minutes(st.activityDurationInMillis),
    stressUnmeasuredMin: minutes(st.uncategorizedDurationInMillis),
    bodyBatteryMin: int(bb.minValue),
    bodyBatteryMax: int(bb.maxValue),
    bodyBatteryCharged: int(bb.chargedValue),
    bodyBatteryDrained: int(bb.drainedValue),
    bodyBatteryLatest: int(bb.latestValue),
    respirationAvg: num(rs.avgValue),
    respirationMin: num(rs.minValue),
    respirationMax: num(rs.maxValue),
    spo2Avg: num(ox.avgValue),
    spo2Min: num(ox.minValue),
  };
}

/** Null for nights without data (Garmin still returns an item, with every field null). */
export function parseSleep(s: Json): SleepRow | null {
  const date = str(s?.calendarDate);
  const sleepS = int(s?.sleepTimeSeconds);
  if (!date || !sleepS) return null;
  const overall = s.sleepScores?.overall ?? {};
  return {
    date,
    startAt: isoUtc(s.sleepStartTimestampGMT),
    endAt: isoUtc(s.sleepEndTimestampGMT),
    startLocal: isoLocal(s.sleepStartTimestampLocal),
    endLocal: isoLocal(s.sleepEndTimestampLocal),
    sleepS,
    deepS: int(s.deepSleepSeconds),
    lightS: int(s.lightSleepSeconds),
    remS: int(s.remSleepSeconds),
    awakeS: int(s.awakeSleepSeconds),
    napS: int(s.napTimeSeconds),
    unmeasurableS: int(s.unmeasurableSleepSeconds),
    awakeCount: int(s.awakeCount),
    respirationAvg: num(s.averageRespirationValue),
    respirationMin: num(s.lowestRespirationValue),
    respirationMax: num(s.highestRespirationValue),
    stressAvg: num(s.avgSleepStress),
    score: int(overall.value),
    scoreQualifier: str(overall.qualifierKey),
    needMin: int(s.sleepNeed?.actual),
    needBaselineMin: int(s.sleepNeed?.baseline),
  };
}

/** Null when there is neither a night reading nor a weekly average. */
export function parseHrv(h: Json): HrvRow | null {
  const date = str(h?.calendarDate);
  if (!date) return null;
  const row: HrvRow = {
    date,
    lastNightAvg: int(h.lastNightAvg),
    lastNight5MinHigh: int(h.lastNight5MinHigh),
    weeklyAvg: int(h.weeklyAvg),
    baselineLowUpper: int(h.baseline?.lowUpper),
    baselineBalancedLow: int(h.baseline?.balancedLow),
    baselineBalancedUpper: int(h.baseline?.balancedUpper),
    status: str(h.status),
    feedback: str(h.feedbackPhrase),
  };
  return row.lastNightAvg === null && row.weeklyAvg === null ? null : row;
}

/** Keeps [timestamp, level] pairs that have a level. Null if there are none. */
export function parseBodyBattery(b: Json): BodyBatteryRow | null {
  const date = str(b?.date);
  if (!date || !Array.isArray(b.bodyBatteryValuesArray)) return null;
  const keys: Json[] = b.bodyBatteryValueDescriptorDTOList ?? [];
  const idx = (key: string, fallback: number) =>
    keys.find((k) => k.bodyBatteryValueDescriptorKey === key)?.bodyBatteryValueDescriptorIndex ?? fallback;
  const [ti, li] = [idx("timestamp", 0), idx("bodyBatteryLevel", 1)];
  const samples = (b.bodyBatteryValuesArray as unknown[][])
    .map((v) => [v?.[ti], v?.[li]])
    .filter(([t, l]) => typeof t === "number" && num(l) !== null) as [number, number][];
  return samples.length ? { date, samples: JSON.stringify(samples) } : null;
}

export function parseHeartRateDay(b: Json): HeartRateDayRow | null {
  const date = str(b?.calendarDate);
  if (!date || !Array.isArray(b.heartRateValues)) return null;
  const keys: Json[] = b.heartRateValueDescriptors ?? [];
  const idx = (key: string, fallback: number) => keys.find((k) => k.key === key)?.index ?? fallback;
  const [ti, hi] = [idx("timestamp", 0), idx("heartrate", 1)];
  const samples = (b.heartRateValues as unknown[][])
    .map((v) => [v?.[ti], v?.[hi]])
    .filter(([t, hr]) => typeof t === "number" && (num(hr) ?? 0) > 0) as [number, number][];
  return samples.length ? { date, minHr: num(b.minHeartRate), maxHr: num(b.maxHeartRate), samples: JSON.stringify(samples) } : null;
}

/** One item can hold a running ("generic") and a cycling estimate. */
export function parseVo2max(v: Json): Vo2maxRow[] {
  const rows: Vo2maxRow[] = [];
  for (const [entry, sport] of [
    [v?.generic, "running"],
    [v?.cycling, "cycling"],
  ] as const) {
    const date = str(entry?.calendarDate);
    const value = num(entry?.vo2MaxPreciseValue) ?? num(entry?.vo2MaxValue);
    if (date && value) rows.push({ date, sport, value });
  }
  return rows;
}

/** Heart rate profile used by Garmin (/biometric-service/heartRateZones/v2). */
export type HeartRateProfile = {
  method: string | null;
  maxHr: number | null;
  thresholdHr: number | null;
  restingHr: number | null;
  /** Lower bound of zones 1 to 5 (bpm). */
  zoneFloors: (number | null)[];
  fetchedAt: string;
};

export function parseHeartRateZones(body: unknown, fetchedAt: string): HeartRateProfile | null {
  if (!Array.isArray(body) || !body.length) return null;
  const z: Json = body.find((x: Json) => x?.sport === "DEFAULT") ?? body[0];
  return {
    method: str(z.trainingMethod),
    maxHr: int(z.maxHeartRateUsed),
    thresholdHr: int(z.lactateThresholdHeartRateUsed),
    restingHr: int(z.restingHeartRateUsed),
    zoneFloors: [1, 2, 3, 4, 5].map((i) => int(z[`zone${i}Floor`])),
    fetchedAt,
  };
}
