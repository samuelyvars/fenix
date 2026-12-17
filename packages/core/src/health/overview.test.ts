import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../sync/dates.ts";
import { toHealthDay, type DailySummary, type Hrv, type Sleep } from "./days.ts";
import { overviewOf } from "./overview.ts";

const TODAY = "2026-12-17";

/** Synthetic days: a night every day, early to bed every other night (HRV 66) or late (HRV 58); the last week lower. */
function days(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(TODAY, -(n - 1 - i));
    const recent = i >= n - 7;
    const early = i % 2 === 0;
    const night = {
      date, sleepS: (recent ? 7 : 8) * 3600, needMin: 480, respirationAvg: 13,
      startLocal: `${addDays(date, -1)}T${early ? "22:30" : "23:30"}:00`, endLocal: `${date}T07:00:00`,
    } as Sleep;
    const daily = { date, hrResting: 48, stressAvg: 25, steps: 8000, stressRestMin: 400, stressLowMin: 300, stressMediumMin: 60, stressHighMin: 20, stressActivityMin: 0 } as DailySummary;
    const hrv = { date, lastNightAvg: recent ? 50 : early ? 66 : 58 } as Hrv;
    return toHealthDay(date, daily, night, hrv);
  });
}

test("health overview: markers against their range, sleep debt and regularity, stress, levers", () => {
  const o = overviewOf(days(200), [], [{ date: "2026-08-01", value: 52 }, { date: "2026-12-01", value: 54 }], addDays(TODAY, -89), TODAY);
  assert.equal(o.dates.length, 90);
  assert.equal(o.nights, 90);

  const hrv = o.markers.find((m) => m.id === "hrv")!;
  assert.equal(hrv.recent, 50);
  assert.equal(hrv.recentCount, 7);
  assert.equal(hrv.status, "low");
  assert.equal(hrv.tone, "bad");
  assert.equal(o.markers.find((m) => m.id === "restingHr")!.status, "usual");

  // Seven nights an hour short of the need.
  assert.equal(o.sleep.debtMin, 420);
  assert.equal(o.sleep.nights, 7);
  assert.equal(o.sleep.wake!.usual, "07:00");
  assert.equal(o.sleep.wake!.spreadMin, 0);
  assert.equal(o.sleep.bed!.spreadMin, 30);

  assert.deepEqual(o.stress, { restMin: 2800, lowMin: 2100, mediumMin: 420, highMin: 140, days: 7 });
  assert.deepEqual(o.vo2max, { value: 54, date: "2026-12-01", change12w: 2 });

  // Early nights come with a higher HRV.
  const bed = o.levers.find((l) => l.label === "In bed before 23:00")!;
  assert.ok(bed.effectPct >= 10, `${bed.effectPct}`);
});

test("health overview: too few readings give no range and no levers", () => {
  const o = overviewOf(days(9), [], [], addDays(TODAY, -29), TODAY);
  assert.equal(o.markers.find((m) => m.id === "hrv")!.range, null);
  assert.equal(o.markers.find((m) => m.id === "hrv")!.status, null);
  assert.equal(o.vo2max, null);
  assert.deepEqual(o.levers, []);
});
