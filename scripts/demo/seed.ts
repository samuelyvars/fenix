// Fills a database with a fictional runner for the demo app (run.sh): 200 days of health data,
// four runs a week, this week's plan and two goal races. Nothing here comes from real data.
// Usage: node scripts/demo/seed.ts <path to fenix.db>

import { addDays, createDb, migrate, packTrack, schema, setSetting, weekStart } from "../../packages/core/src/index.ts";
import { nodeSqliteDriver } from "../../packages/core/src/db/node-driver.ts";

const DAYS = 200;
const HOUR_MS = 3_600_000;
const INSERT_BATCH = 40;

const driver = nodeSqliteDriver(process.argv[2]!);
await migrate(driver);
const db = createDb(driver);
const today = new Date().toLocaleDateString("sv"); // "sv" writes YYYY-MM-DD
const monday = weekStart(today);

// ---------- Helpers ----------

/** Always the same sequence, so that two seeds of a day look the same. */
let state = 7;
const random = () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
/** Around `mean`, bell-shaped. */
const around = (mean: number, spread: number) => mean + spread * (random() + random() + random() - 1.5) * 1.6;
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const round = Math.round;

const twoDigits = (n: number) => String(Math.floor(n)).padStart(2, "0");
/** Minutes since midnight → "HH:MM:00". */
const clock = (min: number) => `${twoDigits(min / 60)}:${twoDigits(min % 60)}:00`;
/** Monday 0 to Sunday 6. */
const weekday = (date: string) => (new Date(`${date}T12:00Z`).getUTCDay() + 6) % 7;

async function insert(table: any, rows: object[]) {
  for (let i = 0; i < rows.length; i += INSERT_BATCH) await db.insert(table).values(rows.slice(i, i + INSERT_BATCH));
}

// ---------- Days, nights and runs ----------

type Run = { name: string; typeKey: string; sport: "road" | "trail"; km: number; paceS: number; climbPerKm: number; load: number; zones: number[] };
/** The week's runs, by weekday. `zones`: share of the time in heart rate zones 1 to 5. */
const RUNS: Record<number, Run> = {
  1: { name: "Track intervals", typeKey: "running", sport: "road", km: 9.5, paceS: 292, climbPerKm: 5, load: 158, zones: [0.12, 0.3, 0.2, 0.25, 0.13] },
  2: { name: "Easy run", typeKey: "running", sport: "road", km: 8, paceS: 348, climbPerKm: 6, load: 62, zones: [0.25, 0.65, 0.1, 0, 0] },
  4: { name: "Tempo run", typeKey: "running", sport: "road", km: 11, paceS: 296, climbPerKm: 6, load: 138, zones: [0.08, 0.32, 0.3, 0.28, 0.02] },
  6: { name: "Long trail run", typeKey: "trail_running", sport: "trail", km: 19, paceS: 425, climbPerKm: 42, load: 214, zones: [0.1, 0.45, 0.32, 0.12, 0.01] },
};

const daily: object[] = [], nights: object[] = [], hrv: object[] = [], battery: object[] = [], vo2max: object[] = [], metrics: object[] = [];
const activities: { id: number }[] = [];
const hrvReadings: number[] = [];

/** The night before `date`, shorter when `tired`. */
function addNight(date: string, tired: number) {
  const sleepS = round(clamp(around(7.6 - 0.1 * tired, 0.7), 5.8, 9.2) * 3600);
  const bed = round(around(22 * 60 + 55, 25));
  const wake = bed + round(sleepS / 60) + 22;
  /** Minutes since the evening's midnight → local time. */
  const at = (min: number) => `${min >= 1440 ? date : addDays(date, -1)}T${clock(min % 1440)}`;
  const deepS = round(sleepS * around(0.19, 0.03));
  const remS = round(sleepS * around(0.23, 0.03));
  nights.push({
    date, startAt: `${at(bed)}Z`, endAt: `${at(wake)}Z`, startLocal: at(bed), endLocal: at(wake),
    sleepS, deepS, remS, lightS: sleepS - deepS - remS, awakeS: round(around(1300, 300)), awakeCount: 2,
    respirationAvg: Number(around(13.4, 0.4).toFixed(1)), score: round(clamp(82 + (sleepS / 3600 - 7.6) * 12, 50, 95)), needMin: 480,
  });
}

function addHrv(date: string, tired: number, progress: number) {
  const lastNightAvg = round(around(64 - 6 * tired + 4 * progress, 4));
  hrvReadings.push(lastNightAvg);
  const week = hrvReadings.slice(-7);
  hrv.push({
    date, lastNightAvg, weeklyAvg: round(week.reduce((a, b) => a + b, 0) / week.length),
    baselineLowUpper: 54, baselineBalancedLow: 57, baselineBalancedUpper: 73, status: "BALANCED",
  });
}

/** Adds the run of the day and returns its training load. */
function addRun(date: string, run: Run, growth: number): number {
  const id = 1000 + activities.length;
  const km = run.km * growth * around(1, 0.05);
  const movingS = km * run.paceS * around(1, 0.02);
  const speed = (km * 1000) / movingS;
  const climb = round(km * run.climbPerKm);
  const load = round(run.load * growth * around(1, 0.08));
  const trail = run.sport === "trail";
  const start = weekday(date) >= 5 ? 9 * 60 + 5 : 18 * 60 + 10;
  activities.push({
    id, date, startLocal: `${date}T${clock(start)}`, startAt: `${date}T${clock(start - 60)}Z`, name: run.name, typeKey: run.typeKey, sport: run.sport,
    distanceM: round(km * 1000), durationS: round(movingS * 1.03), movingS: round(movingS), elevationGainM: climb, elevationLossM: climb,
    avgHr: round(130 + run.load / 6), maxHr: round(150 + run.load / 6), avgSpeed: speed, gapSpeed: speed * (trail ? 1.12 : 1.01),
    trainingLoad: load, aerobicEffect: 3.2, effectLabel: run.load > 140 ? "TEMPO" : "AEROBIC_BASE",
    hrZonesS: JSON.stringify(run.zones.map((share) => round(share * movingS))), startLat: 44.9, startLon: 6.6,
  } as { id: number });
  const bestEfforts = {
    1000: round(238 + random() * 14),
    5000: round(1300 + random() * 60),
    ...(km >= 10 && { 10000: round(2720 + random() * 90) }),
  };
  metrics.push({
    activityId: id, version: 99, gapSpeed: speed * 1.02, bestEfforts: trail ? "{}" : JSON.stringify(bestEfforts),
    climbVam: trail ? round(around(760, 40)) : null, climbS: trail ? 1500 : null, z2Speed: 2.95, z2S: 1200, z2Zone: "[124,141]",
  });
  return load;
}

/** A day worn about 22 h: minutes at each stress level, more of them high when the average is. */
function stressMinutes(avg: number) {
  const high = round(20 + (avg - 20) * 3), medium = round(90 + (avg - 20) * 4), low = round(420 - (avg - 20) * 4);
  const activity = 70, unmeasured = 120;
  return {
    stressRestMin: 1440 - high - medium - low - activity - unmeasured,
    stressLowMin: low, stressMediumMin: medium, stressHighMin: high, stressActivityMin: activity, stressUnmeasuredMin: unmeasured,
  };
}

function addDaySummary(date: string, load: number, tired: number) {
  const stressAvg = round(Math.max(17, around(28 + 5 * tired, 4)));
  const high = round(Math.min(100, 70 + around(18, 6)));
  const low = round(Math.max(8, around(26 - load / 18, 5)));
  daily.push({
    date, steps: round(around(load ? 12800 : 7600, 1500)), stepGoal: 9000,
    hrMin: 44, hrMax: load ? 178 : 118, hrResting: round(around(47 + 2.5 * tired, 1)),
    stressAvg, stressMax: 88, ...stressMinutes(stressAvg), bodyBatteryMin: low, bodyBatteryMax: high, respirationAvg: 14,
  });
  const midnight = Date.parse(`${date}T00:00:00`);
  const levels = [[0, high - 40], [7, high], [13, round((high + low) / 2) + 6], [19, low + 5], [23, low]] as const;
  battery.push({ date, samples: JSON.stringify(levels.map(([hour, level]) => [midnight + hour * HOUR_MS, level])) });
}

let lastLoad = 0;
for (let ago = DAYS; ago >= 0; ago--) {
  const date = addDays(today, -ago);
  /** 0 to 1 over the history: the runner gets fitter. */
  const progress = (DAYS - ago) / DAYS;
  const tired = lastLoad / 220;
  addNight(date, tired);
  addHrv(date, tired, progress);
  const run = RUNS[weekday(date)];
  // Today's run is only done on interval days, so other days show a session still to do. One in ten was skipped, long ago.
  const done = run && (ago > 0 || weekday(date) === 1) && (random() > 0.1 || ago < 10);
  lastLoad = done ? addRun(date, run, 0.8 + 0.2 * progress) : 0;
  addDaySummary(date, lastLoad, tired);
  if (weekday(date) === 3) vo2max.push({ date, sport: "running", value: Number((51 + 3 * progress).toFixed(1)) });
}

// ---------- Heart rate through the last days ----------

const heartRate: object[] = [];
for (let ago = 3; ago >= 0; ago--) {
  const date = addDays(today, -ago);
  const midnight = Date.parse(`${date}T00:00:00`);
  const samples: [at: number, bpm: number][] = [];
  // Worn from waking up, off at lunch, a run in the evening.
  for (let min = 7 * 60 + 10; min <= 22 * 60 + 40; min += 2) {
    if (min > 12 * 60 + 30 && min < 13 * 60 + 40) continue;
    const running = min >= 18 * 60 + 10 && min <= 19 * 60;
    const bpm = running ? 150 + 12 * Math.sin(min / 3) : 64 + 7 * Math.sin(min / 50);
    samples.push([midnight + min * 60_000, round(around(bpm, 2))]);
  }
  const bpms = samples.map(([, bpm]) => bpm);
  heartRate.push({ date, minHr: Math.min(...bpms), maxHr: Math.max(...bpms), samples: JSON.stringify(samples) });
}

// ---------- A made-up loop in the mountains, for every activity ----------

const POINTS = 900;
/** One value per point, from its index and its angle around the loop. */
const channel = (f: (i: number, angle: number) => number | null) => Array.from({ length: POINTS }, (_, i) => f(i, (i / (POINTS - 1)) * 2 * Math.PI));
const track = packTrack({
  t: channel((i) => i * 4),
  dist: channel((i) => i * 11.3),
  lat: channel((_, a) => 44.905 + 0.0125 * Math.sin(a) + 0.0035 * Math.sin(2 * a + 0.6)),
  lon: channel((_, a) => 6.615 + 0.018 * Math.cos(a) + 0.0025 * Math.cos(3 * a)),
  alt: channel((_, a) => 1380 + 130 * (1 - Math.cos(a)) + 25 * Math.sin(4 * a)),
  hr: channel((_, a) => round(140 + 15 * Math.sin(a))),
  speed: channel(() => 2.9),
  cadence: channel(() => 172),
  power: channel(() => null),
} as Parameters<typeof packTrack>[0]);

// ---------- The plan: last week and this one ----------

const session = (day: number, kind: string, sport: string, title: string, km: number | null, min: number | null, target: string | null = null, description: string | null = null) =>
  ({ date: addDays(monday, day), kind, sport, title, distanceM: km && km * 1000, durationS: min && min * 60, target, description });
const sessions = [
  session(-6, "intervals", "road", "6 × 1 km", 10, 55, "4:05 /km, 2 min jog"),
  session(-5, "easy", "road", "Easy run", 8, 45, "zone 2"),
  session(-4, "strength", "other", "Gym: legs and core", null, 45, "3 × 10, moderate"),
  session(-3, "tempo", "road", "Tempo 3 × 10 min", 12, 60, "4:30 /km"),
  session(-1, "long", "trail", "Long trail run", 22, 150, "zone 2"),
  session(0, "rest", "other", "Rest", null, null),
  session(1, "intervals", "road", "8 × 400 m", 9, 50, "400 m in 1:25, 1:15 jog", "15 min warm-up, 8 × 400 m, 10 min cool-down"),
  session(2, "easy", "road", "Easy run", 7.5, 45, "zone 2"),
  session(3, "strength", "other", "Gym: legs and core", null, 45, "3 × 10, moderate"),
  session(4, "tempo", "road", "Tempo 2 × 15 min", 11, 55, "4:30 /km"),
  session(5, "recovery", "road", "Shake-out", 5, 30, "very easy"),
  session(6, "long", "trail", "Long trail run", 20, 140, "zone 2, walk the steep parts"),
];

// ---------- Write ----------

await insert(schema.dailySummary, daily);
await insert(schema.sleep, nights);
await insert(schema.hrv, hrv);
await insert(schema.bodyBattery, battery);
await insert(schema.vo2max, vo2max);
await insert(schema.heartRateDay, heartRate);
await insert(schema.activity, activities);
await insert(schema.activityMetrics, metrics);
await insert(schema.activityTrack, activities.map((a) => ({ activityId: a.id, fit: null, track, laps: "[]", packed: true })));
await insert(schema.plannedSession, sessions);
await insert(schema.goalRace, [
  { name: "City Half Marathon", date: addDays(today, 90), sport: "road", distanceM: 21097, priority: "B" },
  { name: "Mountain Trail 42K", date: addDays(today, 125), sport: "trail", distanceM: 42000, elevationGainM: 2400, priority: "A" },
]);

const now = new Date().toISOString();
await setSetting(db, "historyStart", addDays(today, -DAYS));
await setSetting(db, "apiKeyExpiresOn", addDays(today, 300));
await setSetting(db, "lastSync", { at: now, ok: true, message: "Up to date.", requests: 10 });
await setSetting(db, "heartRateProfile", { maxHr: 190, thresholdHr: 172, restingHr: 47, method: null, zoneFloors: [95, 114, 133, 152, 171], fetchedAt: now });
driver.close();
console.log(`Demo data: ${daily.length} days, ${activities.length} activities.`);
