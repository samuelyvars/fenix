// Synthetic Garmin responses, shaped like the real ones recorded in step 0
// (exploration/samples/, not in Git). Values and ids are made up.

export const dailySummaryItem = (date: string, restingHr = 52) => ({
  uuid: "00000000-0000-0000-0000-000000000000",
  calendarDate: date,
  source: "garmin",
  includesWellnessData: true,
  includesActivityData: false,
  wellnessChronology: { totalDurationInMillis: 86_400_000 },
  movement: {
    steps: { goal: 8000, value: 10234, distanceInMeters: 8120 },
    pushes: {},
    floorsAscended: { goal: 10, value: 7, distanceInMeters: 21.3 },
    floorsDescended: { value: 6, distanceInMeters: 18.2 },
  },
  calories: { burnedResting: 1800, burnedActive: 650, burnedTotal: 2450 },
  heartRate: { minValue: 48, maxValue: 151, restingValue: restingHr },
  intensityMinutes: { goal: 150, moderate: 12, vigorous: 31 },
  stress: {
    avgLevel: 28,
    maxLevel: 92,
    qualifier: "balanced",
    totalDurationInMillis: 86_400_000,
    restDurationInMillis: 30_000_000,
    lowStressDurationInMillis: 24_000_000,
    mediumStressDurationInMillis: 9_000_000,
    highStressDurationInMillis: 3_000_000,
    activityDurationInMillis: 6_000_000,
    uncategorizedDurationInMillis: 14_400_000,
  },
  bodyBattery: { minValue: 12, maxValue: 88, chargedValue: 70, drainedValue: 64, latestValue: 24 },
  hydration: {},
  respiration: { avgValue: 14, maxValue: 22, minValue: 9, latestValue: 13 },
  pulseOx: { avgAltitudeInMeters: 120 },
  jetLag: {},
});

/** A day where the watch recorded almost nothing: Garmin's "no reading" markers. */
export const dailySummaryEmptyish = (date: string) => ({
  calendarDate: date,
  movement: { steps: { goal: 8000, value: 0 } },
  calories: { burnedResting: 1800, burnedActive: 0, burnedTotal: 1800 },
  heartRate: {},
  stress: { avgLevel: -1, totalDurationInMillis: 86_400_000 },
  bodyBattery: {},
  respiration: {},
  pulseOx: {},
});

const DAY = 86_400_000;

export const sleepItem = (date: string) => {
  // Bedtime 23:10 UTC the day before, wake-up 06:40 UTC; the "local" times are UTC+1.
  const start = Date.parse(`${date}T00:00:00Z`) - 50 * 60_000;
  const end = start + 7.5 * 3_600_000;
  return {
    id: start,
    calendarDate: date,
    sleepTimeSeconds: 25_200,
    napTimeSeconds: 0,
    sleepWindowConfirmed: true,
    sleepStartTimestampGMT: start,
    sleepEndTimestampGMT: end,
    sleepStartTimestampLocal: start + 3_600_000,
    sleepEndTimestampLocal: end + 3_600_000,
    unmeasurableSleepSeconds: 0,
    deepSleepSeconds: 5_400,
    lightSleepSeconds: 14_400,
    remSleepSeconds: 5_400,
    awakeSleepSeconds: 1_800,
    awakeCount: 2,
    averageRespirationValue: 13,
    lowestRespirationValue: 9,
    highestRespirationValue: 17,
    avgSleepStress: 14,
    sleepScores: { overall: { value: 81, qualifierKey: "GOOD" } },
    sleepNeed: { baseline: 480, actual: 500 },
  };
};

/** Night without the watch: Garmin returns an item whose fields are all null. */
export const sleepEmptyItem = () => ({
  id: null,
  calendarDate: null,
  sleepTimeSeconds: null,
  deepSleepSeconds: null,
  sleepNeed: { baseline: 480, actual: 480 },
});

export const hrvItem = (date: string, lastNightAvg: number | null = 82) => ({
  calendarDate: date,
  weeklyAvg: 79,
  lastNightAvg,
  lastNight5MinHigh: lastNightAvg === null ? null : lastNightAvg + 40,
  baseline: { lowUpper: 62, balancedLow: 68, balancedUpper: 95, markerValue: 0.5 },
  status: "BALANCED",
  feedbackPhrase: "HRV_BALANCED_1",
  createTimeStamp: `${date}T06:30:00.000`,
});

export const bodyBatteryItem = (date: string, levels: (number | null)[] = [40, 85, 60]) => {
  const t0 = Date.parse(`${date}T00:00:00Z`);
  return {
    date,
    charged: 50,
    drained: 40,
    bodyBatteryValuesArray: levels.map((l, i) => [t0 + i * 3 * 3_600_000, l]),
    bodyBatteryValueDescriptorDTOList: [
      { bodyBatteryValueDescriptorIndex: 0, bodyBatteryValueDescriptorKey: "timestamp" },
      { bodyBatteryValueDescriptorIndex: 1, bodyBatteryValueDescriptorKey: "bodyBatteryLevel" },
    ],
  };
};

/** Heart rate every 2 minutes while worn; null before the watch is put on. */
export const heartRateDayItem = (date: string, bpm: (number | null)[] = [null, 72, 95, 140, 88]) => {
  const t0 = Date.parse(`${date}T08:00:00Z`);
  const values = bpm.filter((v): v is number => v !== null);
  return {
    calendarDate: date,
    minHeartRate: values.length ? Math.min(...values) : null,
    maxHeartRate: values.length ? Math.max(...values) : null,
    restingHeartRate: 60,
    heartRateValueDescriptors: [{ index: 0, key: "timestamp" }, { index: 1, key: "heartrate" }],
    heartRateValues: bpm.map((v, i) => [t0 + i * 120_000, v]),
  };
};

export const vo2maxItem = (date: string, value = 55.4) => ({
  generic: { calendarDate: date, vo2MaxPreciseValue: value, vo2MaxValue: Math.round(value), sport: "RUNNING", subSport: "GENERIC" },
  cycling: null,
});

export const heartRateZones = [
  {
    trainingMethod: "HR_MAX",
    restingHeartRateUsed: 50,
    lactateThresholdHeartRateUsed: 178,
    zone1Floor: 100,
    zone2Floor: 120,
    zone3Floor: 140,
    zone4Floor: 160,
    zone5Floor: 180,
    maxHeartRateUsed: 200,
    restingHrAutoUpdateUsed: false,
    sport: "DEFAULT",
  },
];

export { DAY };
