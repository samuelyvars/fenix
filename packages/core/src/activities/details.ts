// The figures of an activity shown on its Stats tab only. They are read from Garmin's stored answer
// (raw_payload) rather than kept in columns: nothing filters or adds them up.

import { num } from "../sync/parse.ts";

export type ActivityDetails = {
  /** Start to finish, breaks included, s. */
  elapsedS: number | null;
  /** m/s */
  maxSpeed: number | null;
  avgElevationM: number | null;
  /** Fastest climb, m/s. */
  maxVerticalSpeed: number | null;
  /** Steps per minute. */
  maxCadence: number | null;
  steps: number | null;
  strideCm: number | null;
  verticalOscillationCm: number | null;
  verticalRatioPct: number | null;
  groundContactMs: number | null;
  maxPower: number | null;
  normPower: number | null;
  /** Seconds in power zones 1 to 5. */
  powerZonesS: number[] | null;
  restingCalories: number | null;
  sweatMl: number | null;
  moderateMin: number | null;
  vigorousMin: number | null;
};

/** From an item of Garmin's activity list. */
export function parseActivityDetails(raw: Record<string, unknown>): ActivityDetails {
  const powerZones = [1, 2, 3, 4, 5].map((i) => num(raw[`powerTimeInZone_${i}`]));
  return {
    elapsedS: num(raw.elapsedDuration),
    maxSpeed: num(raw.maxSpeed),
    avgElevationM: typeof raw.avgElevation === "number" ? raw.avgElevation : null,
    maxVerticalSpeed: num(raw.maxVerticalSpeed),
    maxCadence: num(raw.maxRunningCadenceInStepsPerMinute),
    steps: num(raw.steps),
    strideCm: num(raw.avgStrideLength),
    verticalOscillationCm: num(raw.avgVerticalOscillation),
    verticalRatioPct: num(raw.avgVerticalRatio),
    groundContactMs: num(raw.avgGroundContactTime),
    maxPower: num(raw.maxPower),
    normPower: num(raw.normPower),
    powerZonesS: powerZones.some((z) => z !== null) ? powerZones.map((z) => z ?? 0) : null,
    restingCalories: num(raw.bmrCalories),
    sweatMl: num(raw.waterEstimated),
    moderateMin: num(raw.moderateIntensityMinutes),
    vigorousMin: num(raw.vigorousIntensityMinutes),
  };
}
