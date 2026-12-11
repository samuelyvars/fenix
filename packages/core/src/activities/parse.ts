// Activity list items and details → activity rows.

import type { activity } from "../db/schema.ts";
import { num } from "../sync/parse.ts";

export type ActivityRow = typeof activity.$inferInsert;
export type Sport = ActivityRow["sport"];

type Json = Record<string, any>;

const ROAD = new Set(["running", "street_running", "track_running", "treadmill_running", "indoor_running", "virtual_run"]);

export function sportOf(typeKey: string): Sport {
  if (typeKey === "trail_running" || typeKey === "ultra_run") return "trail";
  return ROAD.has(typeKey) ? "road" : "other";
}

/** "2026-12-10 16:43:43" → "2026-12-10T16:43:43" */
const localIso = (v: unknown) => (typeof v === "string" ? v.replace(" ", "T").slice(0, 19) : null);
/** "2026-12-10 15:43:43" (GMT) → ISO instant */
const utcIso = (v: unknown) => (typeof v === "string" ? `${v.replace(" ", "T").slice(0, 19)}.000Z` : null);
const int = (v: unknown) => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Fields of an item of /activitylist-service/activities/search/activities. Null if unusable. */
export function parseActivityListItem(a: Json): Omit<ActivityRow, "rpe" | "feel" | "detailFetchedAt"> | null {
  const id = a?.activityId;
  const startLocal = localIso(a?.startTimeLocal);
  const startAt = utcIso(a?.startTimeGMT);
  const typeKey = str(a?.activityType?.typeKey);
  if (typeof id !== "number" || !startLocal || !startAt || !typeKey) return null;
  const zones = [1, 2, 3, 4, 5].map((i) => num(a[`hrTimeInZone_${i}`]));
  return {
    id,
    date: startLocal.slice(0, 10),
    startLocal,
    startAt,
    name: str(a.activityName),
    typeKey,
    sport: sportOf(typeKey),
    location: str(a.locationName),
    distanceM: num(a.distance),
    durationS: num(a.duration),
    movingS: num(a.movingDuration),
    elevationGainM: num(a.elevationGain),
    elevationLossM: num(a.elevationLoss),
    minElevationM: typeof a.minElevation === "number" ? a.minElevation : null,
    maxElevationM: typeof a.maxElevation === "number" ? a.maxElevation : null,
    avgHr: int(a.averageHR),
    maxHr: int(a.maxHR),
    avgSpeed: num(a.averageSpeed),
    gapSpeed: num(a.avgGradeAdjustedSpeed),
    avgCadence: num(a.averageRunningCadenceInStepsPerMinute),
    avgPower: int(a.avgPower),
    calories: int(a.calories),
    aerobicEffect: num(a.aerobicTrainingEffect),
    anaerobicEffect: num(a.anaerobicTrainingEffect),
    effectLabel: str(a.trainingEffectLabel),
    trainingLoad: num(a.activityTrainingLoad),
    vo2max: num(a.vO2MaxValue),
    hrZonesS: zones.some((z) => z !== null) ? JSON.stringify(zones.map((z) => z ?? 0)) : null,
    bodyBatteryDelta: typeof a.differenceBodyBattery === "number" ? a.differenceBodyBattery : null,
    startLat: typeof a.startLatitude === "number" ? a.startLatitude : null,
    startLon: typeof a.startLongitude === "number" ? a.startLongitude : null,
    lapCount: int(a.lapCount),
  };
}

/** Perceived effort and feel from /activity-service/activity/{id}. Garmin stores the effort ×10 (20 = 2/10). */
export function parseActivityDetail(d: Json): { rpe: number | null; feel: number | null } {
  const s = d?.summaryDTO ?? {};
  const rpe = num(s.directWorkoutRpe);
  return { rpe: rpe === null || rpe === 0 ? null : rpe / 10, feel: int(s.directWorkoutFeel) };
}
