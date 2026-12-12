import { test } from "node:test";
import assert from "node:assert/strict";
import { toHealthDay, type DailySummary, type HealthDay, type Hrv, type Sleep } from "../health/days.ts";
import type { LoadDay } from "../metrics/load.ts";
import { addDays } from "../sync/dates.ts";
import { dailyAdvice } from "./advice.ts";
import { bandOf, readiness } from "./score.ts";

const TODAY = "2026-06-30";

type Night = { hrv?: number; rhr?: number; sleepMin?: number; score?: number; needMin?: number; stress?: number; worn?: number };

/** A synthetic health day: a recorded night when `sleepMin` is given. */
function day(date: string, n: Night): HealthDay {
  const daily = {
    date, hrResting: n.rhr ?? null, stressAvg: n.stress ?? null,
    stressRestMin: n.worn ?? 600, stressLowMin: 0, stressMediumMin: 0, stressHighMin: 0, stressActivityMin: 0,
  } as unknown as DailySummary;
  const night = n.sleepMin != null
    ? ({ date, sleepS: n.sleepMin * 60, score: n.score ?? null, needMin: n.needMin ?? null, endLocal: `${date}T07:30:00` } as unknown as Sleep)
    : null;
  const h = n.hrv != null ? ({ date, lastNightAvg: n.hrv } as unknown as Hrv) : null;
  return toHealthDay(date, daily, night, h);
}

/** 30 usual nights before TODAY (HRV 80 ± 4 ms, RHR 50, stress 30 on full days), then `today`. */
function history(today: Night): HealthDay[] {
  const out: HealthDay[] = [];
  for (let i = 30; i >= 1; i--) out.push(day(addDays(TODAY, -i), { hrv: 80 + (i % 3) * 4 - 4, rhr: 50, sleepMin: 450, score: 80, stress: 30, worn: 800 }));
  out.push(day(TODAY, today));
  return out;
}

const load = (form: number, ratio: number | null = 1): LoadDay => ({ date: TODAY, load: 0, fitness: 40, fatigue: 40 - form, form, ratio });

test("a usual night with balanced load scores in the ready band", () => {
  const r = readiness(TODAY, history({ hrv: 80, rhr: 50, sleepMin: 480, score: 85, needMin: 480 }), load(0));
  assert.equal(r.coverage, 1);
  assert.ok(r.night);
  assert.ok(r.score! >= 67 && r.score! <= 90, String(r.score));
  assert.equal(r.band?.label, "Ready");
});

test("a bad night (low HRV, high resting HR, short sleep) scores low", () => {
  const r = readiness(TODAY, history({ hrv: 45, rhr: 58, sleepMin: 300, score: 45, needMin: 480 }), load(-5));
  assert.ok(r.score! < 34, String(r.score));
  const f = Object.fromEntries(r.factors.map((x) => [x.key, x]));
  assert.equal(f.hrv!.score, 0);
  assert.equal(f.rhr!.score, 6); // 70 − 8 × 8 bpm
  assert.match(f.hrv!.detail, /45 ms, usual 8\d ms \(−4\d %\)/);
  assert.match(f.sleep!.detail, /5 h 00 of 8 h 00 needed · Garmin score 45/);
});

test("without a night the score rests on load and stress, and says so", () => {
  const r = readiness(TODAY, history({ worn: 90 }), load(4, 1.1));
  assert.equal(r.night, false);
  // Yesterday was worn all day with the usual stress: stress counts, the night factors don't.
  assert.equal(r.coverage, 0.3);
  assert.deepEqual(r.factors.filter((f) => f.score != null).map((f) => f.key), ["load", "stress"]);
  assert.equal(r.score, Math.round((86 * 20 + 70 * 10) / 30)); // load 80 + 1.5 × 4, stress at usual 70
});

test("stress yesterday counts only after a full day worn", () => {
  const days = history({ worn: 90 });
  days[days.length - 2] = day(addDays(TODAY, -1), { stress: 50, worn: 800 });
  const r = readiness(TODAY, days, load(0));
  const s = r.factors.find((f) => f.key === "stress")!;
  assert.equal(s.score, 30); // 70 − 2 × (50 − 30)
  assert.equal(r.score, Math.round((80 * 20 + 30 * 10) / 30));
});

test("a baseline needs enough nights", () => {
  const days = [day(addDays(TODAY, -2), { hrv: 80, rhr: 50, sleepMin: 450 }), day(TODAY, { hrv: 70, rhr: 52, sleepMin: 450 })];
  const r = readiness(TODAY, days, undefined);
  const f = Object.fromEntries(r.factors.map((x) => [x.key, x]));
  assert.equal(f.hrv!.score, null);
  assert.match(f.hrv!.detail, /needs 7 nights in 90 days \(1 so far\)/);
  assert.equal(f.rhr!.score, null);
  assert.equal(f.load!.score, null);
  assert.deepEqual(r.factors.filter((x) => x.score != null).map((x) => x.key), ["sleep"]);
});

test("load: freshness is capped, a load spike lowers the score", () => {
  const days = history({});
  const fresh = readiness(TODAY, days, load(25)).factors.find((f) => f.key === "load")!;
  assert.equal(fresh.score, 95);
  const spike = readiness(TODAY, days, load(-10, 1.6)).factors.find((f) => f.key === "load")!;
  assert.equal(spike.score, 80 - 15 - 10);
  const deep = (form: number, ratio: number | null) => readiness(TODAY, days, load(form, ratio)).factors.find((f) => f.key === "load")!.score;
  assert.equal(deep(-30, null), 40); // slope halves below −20
  assert.equal(deep(-68, 2.3), 10); // never below the floor
  assert.equal(readiness(TODAY, [], undefined).score, null);
});

test("bands", () => {
  assert.equal(bandOf(67).key, "high");
  assert.equal(bandOf(66).key, "medium");
  assert.equal(bandOf(34).key, "medium");
  assert.equal(bandOf(33).key, "low");
});

test("advice: training by band, bedtime from the usual wake-up, watch reminder without a night", () => {
  const noNight = readiness(TODAY, history({}), load(4, 1.6));
  const a = dailyAdvice({ readiness: noNight, load: load(4, 1.6), daysSinceTraining: 1, usualWake: 13 * 60 + 30, needMin: 480 });
  assert.deepEqual(a.map((x) => x.key), ["training", "sleep", "watch"]);
  assert.match(a[0]!.text, /^A good day for a hard session/);
  assert.match(a[0]!.text, /Load ratio 1\.60: keep this week's volume/);
  // Wake-up 07:30 (13 h 30 after 18:00), 8 h + 15 min to fall asleep → 23:15.
  assert.equal(a[1]!.text, "Aim for 8 h of sleep tonight: in bed by 23:15 for your usual 07:30 wake-up.");
  assert.match(a[2]!.text, /70 % of the score/);

  const bad = readiness(TODAY, history({ hrv: 45, rhr: 58, sleepMin: 300, score: 45 }), load(-25));
  const b = dailyAdvice({ readiness: bad, load: load(-25), daysSinceTraining: 0, usualWake: null, needMin: 480 });
  assert.deepEqual(b.map((x) => x.key), ["training", "sleep"]);
  assert.match(b[0]!.text, /^Rest, or 30 min very easy/);
  assert.equal(b[1]!.text, "Aim for 8 h 30 of sleep tonight (30 min more than usual to absorb the load).");

  const rested = readiness(TODAY, history({ hrv: 82, rhr: 49, sleepMin: 480, score: 88 }), load(12, null));
  assert.match(dailyAdvice({ readiness: rested, load: load(12, null), daysSinceTraining: 5, usualWake: null, needMin: 480 })[0]!.text, /after 5 days off/);
});
