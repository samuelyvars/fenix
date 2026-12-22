import { test } from "node:test";
import assert from "node:assert/strict";
import type { Track } from "../activities/fit.ts";
import { addDays, weekStart } from "../sync/dates.ts";
import { analyseTrack, bestEffort, gradeFactor, grades } from "./track.ts";
import { formVerdict, loadSeries, ratioVerdict } from "./load.ts";
import { intensity, records, totals, weeks, type ActivityStats } from "./summary.ts";

/** Synthetic track: `seconds` points at `speed` m/s, climbing `grade`, HR from `hr(t)`. */
function track(seconds: number, speed: (t: number) => number, grade = 0, hr: (t: number) => number = () => 130): Track {
  const tr: Track = { t: [], lat: [], lon: [], alt: [], hr: [], speed: [], dist: [], cadence: [], power: [] };
  let d = 0;
  for (let s = 0; s < seconds; s++) {
    tr.t.push(s);
    tr.lat.push(null);
    tr.lon.push(null);
    tr.dist.push(d);
    tr.alt.push(100 + d * grade);
    tr.speed.push(speed(s));
    tr.hr.push(hr(s));
    tr.cadence.push(170);
    tr.power.push(null);
    d += speed(s);
  }
  return tr;
}

test("grade factor: 1 on the flat, about ×1.5 at +10 %, easier on a gentle downhill", () => {
  assert.equal(gradeFactor(0), 1);
  assert.ok(gradeFactor(0.1) > 1.4 && gradeFactor(0.1) < 1.6, String(gradeFactor(0.1)));
  assert.ok(gradeFactor(-0.05) < 1);
  assert.equal(gradeFactor(0.6), gradeFactor(0.35)); // clamped
});

test("grades are read from altitude over distance", () => {
  const g = grades(track(200, () => 3, 0.1));
  assert.ok(Math.abs(g[100]! - 0.1) < 1e-9);
});

test("best effort: fastest window over the distance", () => {
  // 5 min at 3 m/s, then 5 min at 5 m/s: the best km is in the fast part (200 s).
  const tr = track(600, (t) => (t < 300 ? 3 : 5));
  assert.equal(bestEffort(tr, 1000), 200);
  assert.equal(bestEffort(tr, 10_000), null);
});

test("grade-adjusted speed is faster than the real speed uphill", () => {
  const flat = analyseTrack(track(1200, () => 3), { running: true });
  const up = analyseTrack(track(1200, () => 3, 0.1), { running: true });
  assert.ok(Math.abs(flat.gapSpeed! - 3) < 1e-9);
  assert.ok(up.gapSpeed! > 4.2 && up.gapSpeed! < 4.8, String(up.gapSpeed));
  // 10 % at 3 m/s = 0.3 m/s up = 1080 m/h.
  assert.ok(Math.abs(up.climbVam! - 1080) < 5, String(up.climbVam));
  assert.ok(up.climbS > 1100);
});

test("cardiac drift: same pace, heart rate rising in the 2nd half", () => {
  const steady = analyseTrack(track(4000, () => 3), { running: true });
  assert.ok(Math.abs(steady.decouplingPct!) < 1e-9);
  const drift = analyseTrack(track(4000, () => 3, 0, (t) => (t < 2300 ? 140 : 154)), { running: true });
  assert.ok(drift.decouplingPct! > 5 && drift.decouplingPct! < 15, String(drift.decouplingPct));
  // Under an hour: no drift computed.
  assert.equal(analyseTrack(track(3000, () => 3), { running: true }).decouplingPct, null);
});

test("pace in zone 2 needs 10 minutes there, after the first 5", () => {
  const tr = track(1500, () => 3.2, 0, (t) => (t < 1000 ? 130 : 160));
  const m = analyseTrack(tr, { running: true, zone2: [124, 142] });
  assert.ok(Math.abs(m.z2Speed! - 3.2) < 1e-9);
  assert.equal(m.z2S, 700);
  assert.equal(analyseTrack(tr, { running: true, zone2: [150, 165] }).z2Speed, null);
});

test("fitness, fatigue, form and load ratio", () => {
  const days = loadSeries([{ date: "2026-01-01", load: 100 }], "2026-01-01", "2026-03-01");
  const d0 = days[0]!;
  assert.equal(d0.form, 0); // form is this morning's, before the session
  assert.ok(Math.abs(d0.fitness - 100 * (1 - Math.exp(-1 / 42))) < 1e-9);
  assert.ok(d0.fatigue > d0.fitness);
  assert.ok(days[1]!.form < 0);
  assert.equal(days[26]!.ratio, null); // fewer than 28 days
  // Same load every day: ratio 1 once 28 days are known, form converges to 0.
  const flat = loadSeries(Array.from({ length: 200 }, (_, i) => ({ date: addDays("2026-01-01", i), load: 50 })), "2026-01-01", "2026-07-19");
  assert.ok(flat.slice(30).every((d) => d.ratio !== null && Math.abs(d.ratio - 1) < 1e-9));
  assert.ok(Math.abs(flat.at(-1)!.form) < 1);
  // A single run in 4 weeks gives no ratio (it would read 4).
  assert.equal(days[40]!.ratio, null);
  assert.equal(formVerdict(0).label, "Neutral");
  assert.equal(formVerdict(-40).label, "Overreaching");
  assert.equal(ratioVerdict(1.6)!.label, "Spike");
  assert.equal(ratioVerdict(null), null);
});

const act = (id: number, date: string, o: Partial<ActivityStats> = {}): ActivityStats =>
  ({
    id, date, sport: "road", distanceM: 10_000, elevationGainM: 100, movingS: 3000, durationS: 3100, trainingLoad: 80,
    hrZonesS: JSON.stringify([60, 1200, 900, 600, 100]), name: `Run ${id}`, metrics: null, ...o,
  }) as ActivityStats;

test("totals, weeks, intensity and records", () => {
  const acts = [
    act(1, "2026-03-02", { metrics: { bestEfforts: JSON.stringify({ 1000: 240, 5000: 1300 }), climbVam: 900, climbS: 700, gapSpeed: 3.5 } as never }),
    act(2, "2026-03-04", { sport: "trail", elevationGainM: 600, metrics: { bestEfforts: JSON.stringify({ 1000: 230 }), climbVam: 1100, climbS: 400, gapSpeed: 3.6 } as never }),
    act(3, "2026-03-10", { sport: "other", distanceM: 4000, trainingLoad: 50, hrZonesS: null }),
  ];
  const t = totals(acts);
  assert.equal(t.count, 3);
  assert.equal(t.runs, 2);
  assert.equal(t.distanceM, 24_000);
  assert.equal(t.effortKm, 10 + 1 + 10 + 6);
  assert.equal(weekStart("2026-03-08"), "2026-03-02"); // Sunday → Monday
  const w = weeks(acts, "2026-03-01", "2026-03-15");
  assert.deepEqual(w.map((x) => [x.start, x.acts.length]), [["2026-02-23", 0], ["2026-03-02", 2], ["2026-03-09", 1]]);
  assert.deepEqual(intensity(acts), { easy: 2520, moderate: 1800, hard: 1400 });
  const r = records(acts);
  assert.equal(r.efforts.get(1000)!.activity.id, 1); // road only: the trail's 230 s does not count
  assert.equal(r.efforts.get(5000)!.value, 1300);
  assert.equal(r.mostAscent!.activity.id, 2);
  assert.equal(r.bestClimb, null); // the trail climbed only 400 s
});
