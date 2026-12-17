// Fills a database with a fictional runner for the demo app (run.sh): 200 days of health data,
// four runs a week, this week's plan and two goal races. Nothing here comes from real data.
// Usage: node scripts/demo/seed.ts <path to fenix.db>

import { addDays, createDb, migrate, packTrack, schema, setSetting } from "../../packages/core/src/index.ts";
import { nodeSqliteDriver } from "../../packages/core/src/db/node-driver.ts";

const driver = nodeSqliteDriver(process.argv[2]!); await migrate(driver); const db = createDb(driver);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const g = (m: number, s: number) => m + s * (rnd() + rnd() + rnd() - 1.5) * 1.6; const r = Math.round;
const today = new Date().toLocaleDateString("sv"); const N = 200;
const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
const clock = (min: number) => `${pad(min / 60)}:${pad(min % 60)}:00`;
const wk = (d: string) => (new Date(`${d}T12:00Z`).getUTCDay() + 6) % 7; // Monday 0
const ins = async (t: any, rows: any[]) => { for (let i = 0; i < rows.length; i += 40) await db.insert(t).values(rows.slice(i, i + 40)); };
/** A day worn about 22 h: minutes at each stress level, more of them high when the average is. */
const stressMinutes = (avg: number) => {
  const high = r(20 + (avg - 20) * 3), medium = r(90 + (avg - 20) * 4), activity = 70, unmeasured = 120;
  const low = r(420 - (avg - 20) * 4), rest = 1440 - high - medium - low - activity - unmeasured;
  return { stressRestMin: rest, stressLowMin: low, stressMediumMin: medium, stressHighMin: high, stressActivityMin: activity, stressUnmeasuredMin: unmeasured };
};
const daily: any[] = [], sleep: any[] = [], hrv: any[] = [], bb: any[] = [], vo2: any[] = [], acts: any[] = [], metrics: any[] = [];
// weekday → name, type, sport, km, pace s/km, climb m/km, load, zones share
const PLAN: Record<number, [string, string, string, number, number, number, number, number[]]> = {
  1: ["Track intervals", "running", "road", 9.5, 292, 5, 158, [0.12, 0.3, 0.2, 0.25, 0.13]],
  2: ["Easy run", "running", "road", 8, 348, 6, 62, [0.25, 0.65, 0.1, 0, 0]],
  4: ["Tempo run", "running", "road", 11, 296, 6, 138, [0.08, 0.32, 0.3, 0.28, 0.02]],
  6: ["Long trail run", "trail_running", "trail", 19, 425, 42, 214, [0.1, 0.45, 0.32, 0.12, 0.01]],
};
let id = 1000, lastLoad = 0; const hist: number[] = [];
for (let i = N; i >= 0; i--) {
  const date = addDays(today, -i), yday = addDays(date, -1), w = wk(date), grow = 0.8 + 0.2 * ((N - i) / N), tired = lastLoad / 220;
  const s = r(Math.min(9.2, Math.max(5.8, g(7.6 - 0.1 * tired, 0.7))) * 3600), bed = r(g(22 * 60 + 55, 25)), wake = bed + r(s / 60) + 22;
  const at = (m: number) => `${m >= 1440 ? date : yday}T${clock(m % 1440)}`;
  const deep = r(s * g(0.19, 0.03)), rem = r(s * g(0.23, 0.03));
  sleep.push({ date, startAt: `${at(bed)}Z`, endAt: `${at(wake)}Z`, startLocal: at(bed), endLocal: at(wake), sleepS: s, deepS: deep, remS: rem, lightS: s - deep - rem, awakeS: r(g(1300, 300)), awakeCount: 2, respirationAvg: +g(13.4, 0.4).toFixed(1), score: r(Math.max(50, Math.min(95, 82 + (s / 3600 - 7.6) * 12))), needMin: 480 });
  const h = r(g(64 - 6 * tired + 4 * ((N - i) / N), 4)); hist.push(h);
  hrv.push({ date, lastNightAvg: h, weeklyAvg: r(hist.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, hist.length)), baselineLowUpper: 54, baselineBalancedLow: 57, baselineBalancedUpper: 73, status: "BALANCED" });
  let load = 0; const p = PLAN[w];
  if (p && (i > 0 || w === 1) && (rnd() > 0.1 || i < 10)) {
    const [name, typeKey, sport, km, pace, climb, ld, z] = p;
    const d = km * grow * g(1, 0.05) * 1000, t = (d / 1000) * pace * g(1, 0.02), up = r((d / 1000) * climb); load = r(ld * grow * g(1, 0.08));
    const start = w >= 5 ? 9 * 60 + 5 : 18 * 60 + 10, a = id++;
    acts.push({ id: a, date, startLocal: `${date}T${clock(start)}`, startAt: `${date}T${clock(start - 60)}Z`, name, typeKey, sport, distanceM: r(d), durationS: r(t * 1.03), movingS: r(t), elevationGainM: up, elevationLossM: up, avgHr: r(130 + ld / 6), maxHr: r(150 + ld / 6), avgSpeed: d / t, gapSpeed: (d / t) * (sport === "trail" ? 1.12 : 1.01), trainingLoad: load, aerobicEffect: 3.2, effectLabel: ld > 140 ? "TEMPO" : "AEROBIC_BASE", hrZonesS: JSON.stringify(z.map((x) => r(x * t))), startLat: 44.9, startLon: 6.6 });
    metrics.push({ activityId: a, version: 99, gapSpeed: (d / t) * 1.02, bestEfforts: sport === "road" ? JSON.stringify({ 1000: r(238 + rnd() * 14), 5000: r(1300 + rnd() * 60), ...(d >= 10000 ? { 10000: r(2720 + rnd() * 90) } : {}) }) : "{}", climbVam: sport === "trail" ? r(g(760, 40)) : null, climbS: sport === "trail" ? 1500 : null, z2Speed: 2.95, z2S: 1200, z2Zone: "[124,141]" });
  }
  const st = r(Math.max(17, g(28 + 5 * tired, 4))), hi = r(Math.min(100, 70 + g(18, 6))), lo = r(Math.max(8, g(26 - load / 18, 5)));
  daily.push({ date, steps: r(g(load ? 12800 : 7600, 1500)), stepGoal: 9000, hrMin: 44, hrMax: load ? 178 : 118, hrResting: r(g(47 + 2.5 * tired, 1)), stressAvg: st, stressMax: 88, ...stressMinutes(st), bodyBatteryMin: lo, bodyBatteryMax: hi, respirationAvg: 14 });
  const t0 = Date.parse(`${date}T00:00:00`), H = 3600e3;
  bb.push({ date, samples: JSON.stringify([[t0, r(hi - 40)], [t0 + 7 * H, hi], [t0 + 13 * H, r((hi + lo) / 2) + 6], [t0 + 19 * H, lo + 5], [t0 + 23 * H, lo]]) });
  if (w === 3) vo2.push({ date, sport: "running", value: +(51 + 3 * ((N - i) / N)).toFixed(1) });
  lastLoad = load;
}
await ins(schema.dailySummary, daily); await ins(schema.sleep, sleep); await ins(schema.hrv, hrv); await ins(schema.bodyBattery, bb); await ins(schema.vo2max, vo2);
await ins(schema.activity, acts); await ins(schema.activityMetrics, metrics);
// This week's plan, Monday to Sunday.
const mon = addDays(today, -wk(today));
const P = (n: number, kind: string, sport: string, title: string, km: number | null, min: number | null, target: string | null, description: string | null = null) =>
  ({ date: addDays(mon, n), kind, sport, title, distanceM: km && km * 1000, durationS: min && min * 60, target, description });
await ins(schema.plannedSession, [
  P(-6, "intervals", "road", "6 × 1 km", 10, 55, "4:05 /km, 2 min jog"),
  P(-5, "easy", "road", "Easy run", 8, 45, "zone 2"),
  P(-4, "strength", "other", "Gym: legs and core", null, 45, "3 × 10, moderate"),
  P(-3, "tempo", "road", "Tempo 3 × 10 min", 12, 60, "4:30 /km"),
  P(-1, "long", "trail", "Long trail run", 22, 150, "zone 2"),
  P(0, "rest", "other", "Rest", null, null, null),
  P(1, "intervals", "road", "8 × 400 m", 9, 50, "400 m in 1:25, 1:15 jog", "15 min warm-up, 8 × 400 m, 10 min cool-down"),
  P(2, "easy", "road", "Easy run", 7.5, 45, "zone 2"),
  P(3, "strength", "other", "Gym: legs and core", null, 45, "3 × 10, moderate"),
  P(4, "tempo", "road", "Tempo 2 × 15 min", 11, 55, "4:30 /km"),
  P(5, "recovery", "road", "Shake-out", 5, 30, "very easy"),
  P(6, "long", "trail", "Long trail run", 20, 140, "zone 2, walk the steep parts"),
]);
await ins(schema.goalRace, [
  { name: "City Half Marathon", date: addDays(today, 90), sport: "road", distanceM: 21097, priority: "B" },
  { name: "Mountain Trail 42K", date: addDays(today, 125), sport: "trail", distanceM: 42000, elevationGainM: 2400, priority: "A" },
]);
{ // Heart rate through the last days: worn from waking up, off at lunch, a run in the evening.
  const rows: any[] = [];
  for (let k = 3; k >= 0; k--) {
    const date = addDays(today, -k), t0 = Date.parse(`${date}T00:00:00`), samples: [number, number][] = [];
    for (let m = 7 * 60 + 10; m <= 22 * 60 + 40; m += 2) {
      if (m > 12 * 60 + 30 && m < 13 * 60 + 40) continue;
      const run = m >= 18 * 60 + 10 && m <= 19 * 60;
      samples.push([t0 + m * 60_000, r(g(run ? 150 + 12 * Math.sin(m / 3) : 64 + 7 * Math.sin(m / 50), 2))]);
    }
    const v = samples.map((x) => x[1]);
    rows.push({ date, minHr: Math.min(...v), maxHr: Math.max(...v), samples: JSON.stringify(samples) });
  }
  await ins(schema.heartRateDay, rows);
}
await setSetting(db, "historyStart", daily[0].date); await setSetting(db, "apiKeyExpiresOn", "2027-12-01");
await setSetting(db, "lastSync", { at: new Date().toISOString(), ok: true, message: "Up to date.", requests: 10 });
await setSetting(db, "heartRateProfile", { maxHr: 190, thresholdHr: 172, restingHr: 47, method: null, zoneFloors: [95, 114, 133, 152, 171], fetchedAt: new Date().toISOString() } as any);
{ // A made-up loop in the mountains, for every activity.
  const n = 900, c = (f: (i: number, a: number) => number) => Array.from({ length: n }, (_, i) => f(i, (i / (n - 1)) * 2 * Math.PI));
  const track = { t: c((i) => i * 4), dist: c((i) => i * 11.3), lat: c((_, a) => 44.905 + 0.0125 * Math.sin(a) + 0.0035 * Math.sin(2 * a + 0.6)), lon: c((_, a) => 6.615 + 0.018 * Math.cos(a) + 0.0025 * Math.cos(3 * a)), alt: c((_, a) => 1380 + 130 * (1 - Math.cos(a)) + 25 * Math.sin(4 * a)), hr: c((_, a) => r(140 + 15 * Math.sin(a))), speed: c(() => 2.9), cadence: c(() => 172), power: c(() => null) };
  const packed = packTrack(track);
  await ins(schema.activityTrack, acts.map((a) => ({ activityId: a.id, fit: null, track: packed, laps: "[]", packed: true })));
}
driver.close();
console.log(`Demo data: ${daily.length} days, ${acts.length} activities.`);
