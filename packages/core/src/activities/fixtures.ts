// Synthetic activities for tests: list items shaped like Garmin's, and a real (tiny) FIT file
// written with Garmin's own encoder, zipped like the download endpoint returns it.

import { Encoder, Profile, type FileIdMesg, type LapMesg, type RecordMesg, type SessionMesg } from "@garmin/fitsdk";
import { zipSync } from "fflate";

const DEG_TO_SEMICIRCLE = 2 ** 31 / 180;

export const activityListItem = (id: number, date: string, typeKey = "running") => ({
  activityId: id,
  activityName: `Test ${typeKey}`,
  startTimeLocal: `${date} 08:00:00`,
  startTimeGMT: `${date} 07:00:00`,
  activityType: { typeId: 1, typeKey, parentTypeId: 17 },
  locationName: "Testville",
  distance: 10_000,
  duration: 3_000,
  movingDuration: 2_990,
  elevationGain: 250,
  elevationLoss: 240,
  minElevation: 10.5,
  maxElevation: 180.2,
  averageHR: 148,
  maxHR: 171,
  averageSpeed: 3.333,
  avgGradeAdjustedSpeed: 3.6,
  averageRunningCadenceInStepsPerMinute: 172.4,
  avgPower: 290,
  calories: 700,
  aerobicTrainingEffect: 3.2,
  anaerobicTrainingEffect: 0.4,
  trainingEffectLabel: "TEMPO",
  activityTrainingLoad: 95.5,
  vO2MaxValue: 56,
  hrTimeInZone_1: 60,
  hrTimeInZone_2: 900,
  hrTimeInZone_3: 1500,
  hrTimeInZone_4: 500,
  hrTimeInZone_5: 40,
  differenceBodyBattery: -12,
  startLatitude: 43.9,
  startLongitude: 4.8,
  lapCount: 2,
});

export const activityDetail = (rpe = 40, feel = 75) => ({ summaryDTO: { directWorkoutRpe: rpe, directWorkoutFeel: feel } });

/** 120 one-second records heading north, 2 laps of 60 s, zipped. */
export function activityFitZip(date: string): Uint8Array {
  const start = new Date(`${date}T07:00:00Z`);
  const at = (s: number) => new Date(start.getTime() + s * 1000);
  const e = new Encoder();
  const fileId: FileIdMesg = { manufacturer: "development", product: 1, timeCreated: start, type: "activity" };
  e.onMesg(Profile.MesgNum.FILE_ID, fileId);
  for (let s = 0; s < 120; s++) {
    const record: RecordMesg = {
      timestamp: at(s),
      positionLat: Math.round((43.9 + s * 0.00003) * DEG_TO_SEMICIRCLE),
      positionLong: Math.round(4.8 * DEG_TO_SEMICIRCLE),
      enhancedAltitude: 100 + s * 0.5,
      heartRate: 120 + Math.floor(s / 4),
      enhancedSpeed: 3.3,
      distance: s * 3.3,
      cadence: 86,
      power: 280,
    };
    e.onMesg(Profile.MesgNum.RECORD, record);
  }
  for (const [i, s0] of [0, 60].entries()) {
    const lap: LapMesg = {
      messageIndex: i,
      timestamp: at(s0 + 59),
      startTime: at(s0),
      totalElapsedTime: 60,
      totalTimerTime: 60,
      totalDistance: 198,
      enhancedAvgSpeed: 3.3,
      avgHeartRate: 125 + i * 15,
      maxHeartRate: 135 + i * 15,
      totalAscent: 30,
      totalDescent: 0,
      avgCadence: 86,
    };
    e.onMesg(Profile.MesgNum.LAP, lap);
  }
  const session: SessionMesg = { timestamp: at(119), startTime: start, totalElapsedTime: 120, totalTimerTime: 120, sport: "running" };
  e.onMesg(Profile.MesgNum.SESSION, session);
  return zipSync({ "1_ACTIVITY.fit": e.close() });
}
