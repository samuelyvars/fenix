// Step 0: calls every Personal API endpoint, saves the real responses
// to exploration/samples/ (ignored by Git: personal data) and probes
// history depth and maximum date ranges.
//
// Run: node scripts/explore.ts

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { get, type ApiResponse } from "./garmin.ts";

const OUT = "exploration/samples";
mkdirSync(OUT, { recursive: true });

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
const D1 = iso(addDays(today, -1)); // yesterday
const D7 = iso(addDays(today, -7));

type Probe = { name: string; path: string; params?: Record<string, string | number | boolean> };
type Result = { name: string; path: string; params?: object; status: number; ms: number; bytes: number; shape: string; note?: string };

const results: Result[] = [];
const interestingHeaders = new Set<string>();

function shapeOf(body: unknown): string {
  if (Buffer.isBuffer(body)) return `binary (${body.length} B)`;
  if (Array.isArray(body)) return `array[${body.length}]`;
  if (body && typeof body === "object") return `object{${Object.keys(body).slice(0, 12).join(",")}${Object.keys(body).length > 12 ? ",…" : ""}}`;
  return body === null ? "empty" : typeof body;
}

function save(name: string, r: ApiResponse, meta: object) {
  for (const h of Object.keys(r.headers)) if (/rate|limit|retry|quota/i.test(h)) interestingHeaders.add(`${h}: ${r.headers[h]}`);
  if (Buffer.isBuffer(r.body)) {
    writeFileSync(join(OUT, `${name}.bin`), r.body);
  } else {
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ meta: { ...meta, status: r.status, ms: r.ms, contentType: r.contentType }, body: r.body }, null, 2));
  }
}

async function probe(p: Probe, note?: string): Promise<ApiResponse> {
  const r = await get(p.path, p.params);
  save(p.name, r, { path: p.path, params: p.params });
  const res: Result = { name: p.name, path: p.path, params: p.params, status: r.status, ms: r.ms, bytes: r.bytes, shape: shapeOf(r.body), note };
  results.push(res);
  console.log(`${String(r.status).padEnd(4)} ${String(r.ms).padStart(5)} ms  ${p.name.padEnd(34)} ${res.shape.slice(0, 90)}`);
  return r;
}

// ---------- A. One call per endpoint ----------
console.log(`\n== A. Endpoints (yesterday = ${D1}, range = ${D7} → ${D1}) ==`);
const endpoints: Probe[] = [
  { name: "profile-settings", path: "/userprofile-service/userprofile/settings" },
  { name: "heart-rate-zones", path: "/biometric-service/heartRateZones/v2" },
  { name: "activity-types", path: "/activity-service/activity/activityTypes/simple" },
  { name: "user-summary-day", path: "/usersummary-service/usersummary/daily", params: { calendarDate: D1 } },
  { name: "daily-summaries-range", path: "/usersummary-service/v2/dailysummaries", params: { startDate: D7, endDate: D1 } },
  { name: "steps-range", path: `/usersummary-service/stats/steps/daily/${D7}/${D1}` },
  { name: "stress-range", path: `/usersummary-service/stats/stress/daily/${D7}/${D1}` },
  { name: "hydration-range", path: `/usersummary-service/stats/hydration/daily/${D7}/${D1}` },
  { name: "sleep-day", path: "/sleep-service/sleep/dailySleep", params: { date: D1 } },
  { name: "sleep-summaries-range", path: "/sleep-service/sleep/dailySleepSummariesByDate", params: { startDate: D7, endDate: D1 } },
  { name: "hrv-day", path: `/hrv-service/hrv/${D1}` },
  { name: "hrv-range", path: `/hrv-service/hrv/daily/${D7}/${D1}` },
  { name: "body-battery-range", path: "/wellness-service/wellness/bodyBattery/reports/daily", params: { startDate: D7, endDate: D1 } },
  { name: "heart-rate-day", path: "/wellness-service/wellness/dailyHeartRate", params: { date: D1 } },
  { name: "spo2-day", path: `/wellness-service/wellness/daily/spo2acclimation/${D1}` },
  { name: "vo2max-range", path: `/metrics-service/metrics/maxmet/daily/${D7}/${D1}` },
  { name: "fitness-age", path: `/fitnessage-service/fitnessage/v2/${D1}` },
  { name: "wellness-activities-range", path: `/wellnessactivity-service/activity/summary/range/${D7}/${D1}` },
  { name: "weight-range", path: `/weight-service/weight/range/${D7}/${D1}`, params: { includeAll: true } },
  { name: "weight-all", path: `/weight-service/weight/all/${D7}/${D1}` },
  { name: "weight-goals", path: `/goal-service/goal/user/effective/weightgoal/${D7}/${D1}` },
  { name: "food-logs-day", path: `/nutrition-service/food/logs/${D1}` },
  { name: "menstrual-summary", path: `/periodichealth-service/menstrualcycle/summary/${D1}` },
  { name: "menstrual-dayview", path: `/periodichealth-service/menstrualcycle/dayview/${D1}`, params: { todayDate: iso(today) } },
];
for (const p of endpoints) await probe(p);

// Activities: the 20 most recent, then detail / workout / file of the most recent run.
const list = await probe({ name: "activities-recent", path: "/activitylist-service/activities/search/activities", params: { start: 0, limit: 20 } });
const acts = Array.isArray(list.body) ? (list.body as any[]) : [];
const run = acts.find((a) => /run/i.test(a?.activityType?.typeKey ?? a?.activityTypeDTO?.typeKey ?? "")) ?? acts[0];
if (run?.activityId) {
  const id = run.activityId;
  await probe({ name: "activity-detail", path: `/activity-service/activity/${id}` });
  await probe({ name: "activity-workouts", path: `/activity-service/activity/${id}/workouts` });
  await probe({ name: "activity-download", path: `/download-service/files/activity/${id}` });
} else {
  console.log("  (no activity found to test detail / workout / download)");
}
await probe({ name: "activities-trail", path: "/activitylist-service/activities/search/activities", params: { start: 0, limit: 5, activityType: "running", activitySubType: "trail_running" } });

// ---------- B. History depth ----------
console.log("\n== B. History depth ==");
const oldest = await probe({ name: "activities-oldest", path: "/activitylist-service/activities/search/activities", params: { start: 0, limit: 1, sortOrder: "asc" } });
const oldestAct = Array.isArray(oldest.body) ? (oldest.body as any[])[0] : undefined;
const oldestDate: string | undefined = oldestAct?.startTimeLocal?.slice(0, 10);
console.log(`  Oldest activity: ${oldestDate ?? "unknown"}`);

// Daily summaries: step back one year at a time until nothing comes back.
const countItems = (b: any): number => (Array.isArray(b) ? b.length : Array.isArray(b?.data) ? b.data.length : Array.isArray(b?.dailySummaries) ? b.dailySummaries.length : b ? 1 : 0);
let firstYearWithData: string | undefined;
for (let y = 0; y < 20; y++) {
  const end = addDays(today, -1 - 365 * y);
  const start = addDays(end, -364);
  const r = await probe({ name: `history-dailysummaries-y${y}`, path: "/usersummary-service/v2/dailysummaries", params: { startDate: iso(start), endDate: iso(end) } });
  const n = countItems(r.body);
  if (r.status !== 200 || n === 0) { console.log(`  No daily summaries before ${iso(end)}`); break; }
  firstYearWithData = iso(start);
}

// Sleep and HRV around the oldest activity (if known), to see whether they go back that far.
if (oldestDate) {
  const o = new Date(oldestDate + "T00:00:00Z");
  await probe({ name: "history-sleep-at-oldest", path: "/sleep-service/sleep/dailySleepSummariesByDate", params: { startDate: iso(o), endDate: iso(addDays(o, 30)) } });
  await probe({ name: "history-hrv-at-oldest", path: `/hrv-service/hrv/daily/${iso(o)}/${iso(addDays(o, 30))}` });
}

// ---------- C. Maximum date ranges (beyond the documented limit) ----------
console.log("\n== C. Date range limits ==");
const over = (days: number) => [iso(addDays(today, -days)), D1] as const;
const [s29] = over(29), [s32] = over(32), [s60] = over(60);
await probe({ name: "limit-steps-29d", path: `/usersummary-service/stats/steps/daily/${s29}/${D1}` }, "doc: max 28 d");
await probe({ name: "limit-sleep-32d", path: "/sleep-service/sleep/dailySleepSummariesByDate", params: { startDate: s32, endDate: D1 } }, "doc: max 31 d");
await probe({ name: "limit-bodybattery-32d", path: "/wellness-service/wellness/bodyBattery/reports/daily", params: { startDate: s32, endDate: D1 } }, "doc: max 31 d");
await probe({ name: "limit-hrv-60d", path: `/hrv-service/hrv/daily/${s60}/${D1}` }, "doc: no limit stated");
await probe({ name: "limit-vo2max-60d", path: `/metrics-service/metrics/maxmet/daily/${s60}/${D1}` }, "doc: no limit stated");
await probe({ name: "limit-activities-200", path: "/activitylist-service/activities/search/activities", params: { start: 0, limit: 200 } }, "doc: 99 by default");

// ---------- Report ----------
const report = {
  date: new Date().toISOString(),
  oldestActivityDate: oldestDate,
  dailySummariesBackTo: firstYearWithData,
  rateLimitHeaders: [...interestingHeaders],
  results,
};
writeFileSync(join(OUT, "_report.json"), JSON.stringify(report, null, 2));
console.log(`\nRate-limit headers: ${report.rateLimitHeaders.length ? report.rateLimitHeaders.join(" | ") : "none"}`);
console.log(`Report: ${join(OUT, "_report.json")} (${results.length} calls)`);
