// Step 0: history coverage, month by month (sleep, HRV, daily summaries).
// Run: node scripts/coverage.ts [start YYYY-MM-DD]

import { writeFileSync, mkdirSync } from "node:fs";
import { get } from "./garmin.ts";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
const start = new Date((process.argv[2] ?? "2024-12-01") + "T00:00:00Z");
const yesterday = addDays(new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z"), -1);

type Month = { sleepNights: number; hrvNights: number; restingHrDays: number; days: number };
const months = new Map<string, Month>();
const m = (date: string) => {
  const k = date.slice(0, 7);
  if (!months.has(k)) months.set(k, { sleepNights: 0, hrvNights: 0, restingHrDays: 0, days: 0 });
  return months.get(k)!;
};

async function chunks(maxDays: number, fn: (a: string, b: string) => Promise<void>) {
  for (let a = start; a <= yesterday; a = addDays(a, maxDays)) {
    const b = addDays(a, maxDays - 1) > yesterday ? yesterday : addDays(a, maxDays - 1);
    await fn(iso(a), iso(b));
  }
}

// Sleep: max 31 days per call.
await chunks(31, async (a, b) => {
  const r = await get("/sleep-service/sleep/dailySleepSummariesByDate", { startDate: a, endDate: b });
  for (const n of Array.isArray(r.body) ? (r.body as any[]) : []) if ((n.sleepTimeSeconds ?? 0) > 0) m(n.calendarDate).sleepNights++;
  process.stdout.write(".");
});
// HRV: 60 days accepted during exploration.
await chunks(60, async (a, b) => {
  const r = await get(`/hrv-service/hrv/daily/${a}/${b}`);
  for (const n of ((r.body as any)?.hrvSummaries ?? []) as any[]) if (n.lastNightAvg) m(n.calendarDate).hrvNights++;
  process.stdout.write(".");
});
// Daily summaries: up to 1 year per call.
await chunks(365, async (a, b) => {
  const r = await get("/usersummary-service/v2/dailysummaries", { startDate: a, endDate: b });
  for (const d of ((r.body as any)?.data ?? []) as any[]) {
    const mm = m(d.calendarDate);
    mm.days++;
    if (d.heartRate?.restingValue) mm.restingHrDays++;
  }
  process.stdout.write(".");
});

console.log("\nMonth     days  resting-HR  sleep  HRV");
const rows = [...months.entries()].sort(([x], [y]) => x.localeCompare(y));
for (const [k, v] of rows) console.log(`${k}   ${String(v.days).padStart(5)}  ${String(v.restingHrDays).padStart(8)}  ${String(v.sleepNights).padStart(7)}  ${String(v.hrvNights).padStart(3)}`);
mkdirSync("exploration/samples", { recursive: true });
writeFileSync("exploration/samples/_coverage.json", JSON.stringify(Object.fromEntries(rows), null, 2));
