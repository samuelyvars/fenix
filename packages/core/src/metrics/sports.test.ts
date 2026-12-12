import { test } from "node:test";
import assert from "node:assert/strict";
import type { Track } from "../activities/fit.ts";
import { sportKind, usesPace } from "../activities/sports.ts";
import { heatmap } from "./heatmap.ts";
import { fieldStats, skiRuns, skiTotals } from "./sports.ts";

/** Track of one point per second from speed (km/h), altitude and position (metres east and north). */
function makeTrack(points: { kmh: number; alt?: number; x?: number; y?: number }[]): Track {
  let d = 0;
  const n = points.length;
  return {
    t: points.map((_, i) => i),
    lat: points.map((p) => 45 + (p.y ?? 0) / 111_320),
    lon: points.map((p) => 5 + (p.x ?? 0) / (111_320 * Math.cos(Math.PI / 4))),
    alt: points.map((p) => p.alt ?? null),
    hr: Array(n).fill(null),
    speed: points.map((p) => p.kmh / 3.6),
    dist: points.map((p) => (d += p.kmh / 3.6)),
    cadence: Array(n).fill(null),
    power: Array(n).fill(null),
  };
}
const repeat = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

test("activity types: runs and walks in pace, the rest in speed", () => {
  for (const k of ["running", "trail_running", "track_running", "treadmill_running", "ultra_run"]) assert.equal(sportKind(k), "run", k);
  for (const k of ["soccer", "american_football", "rugby"]) assert.equal(sportKind(k), "field", k);
  for (const k of ["resort_skiing", "resort_snowboarding", "resort_skiing_snowboarding_ws", "backcountry_skiing"]) assert.equal(sportKind(k), "downhill", k);
  for (const k of ["cross_country_skiing_ws", "skate_skiing_ws", "cycling", "hiking", "lap_swimming"]) assert.equal(sportKind(k), "other", k);
  assert.ok(usesPace("hiking") && usesPace("running"));
  assert.ok(!usesPace("cycling") && !usesPace("soccer"));
});

test("team sports: top speed, sprints and fast running", () => {
  const s = fieldStats(makeTrack([
    ...repeat(60, () => ({ kmh: 6 })),
    ...repeat(3, () => ({ kmh: 22 })), { kmh: 18 }, ...repeat(2, () => ({ kmh: 25.2 })), // a 1 s dip: one sprint
    ...repeat(60, () => ({ kmh: 6 })),
    ...repeat(4, () => ({ kmh: 21 })),
    ...repeat(60, () => ({ kmh: 16 })), // fast, not a sprint
  ]));
  assert.equal(s.sprints, 2);
  assert.ok(Math.abs(s.topSpeed! * 3.6 - 25.2) < 0.01);
  const expected = (3 * 22 + 18 + 2 * 25.2 + 4 * 21 + 60 * 16) / 3.6;
  assert.ok(Math.abs(s.fastM - expected) < 1, `${s.fastM} vs ${expected}`);
  assert.deepEqual(s.bandsS, [120, 0, 61, 9]);
  assert.ok(s.metresPerMin! > 150 && s.metresPerMin! < 200);
});

test("ski: runs are separated by lifts, waiting is left out", () => {
  const lift = (from: number, to: number) => repeat(300, (i) => ({ kmh: 15, alt: from + ((to - from) * (i + 1)) / 300 }));
  const wait = (alt: number) => repeat(120, () => ({ kmh: 0, alt }));
  const run = (from: number, to: number, kmh: number) => repeat(100, (i) => ({ kmh, alt: from - ((from - to) * (i + 1)) / 100 }));
  const runs = skiRuns(makeTrack([
    ...wait(1500), ...lift(1500, 2000), ...wait(2000), ...run(2000, 1500, 50),
    ...wait(1500), ...lift(1500, 1800),
    ...run(1800, 1650, 40), ...repeat(20, (i) => ({ kmh: 20, alt: 1650 + i })), ...run(1669, 1500, 72), // a 19 m rise mid-run
    ...wait(1500),
  ]));
  assert.equal(runs.length, 2);
  assert.deepEqual(runs.map((r) => Math.round(r.dropM)), [500, 300]);
  assert.ok(Math.abs(runs[0]!.movingS - 100) <= 1);
  assert.ok(Math.abs(runs[0]!.avgSpeed! * 3.6 - 50) < 0.5);
  assert.ok(Math.abs(runs[1]!.topSpeed! * 3.6 - 72) < 0.01);
  const t = skiTotals(runs);
  assert.equal(Math.round(t.dropM), 800);
  assert.ok(Math.abs(t.topSpeed! * 3.6 - 72) < 0.01);
  assert.deepEqual(skiRuns(makeTrack(repeat(60, () => ({ kmh: 5 })))), []); // no altitude
});

test("heatmap: most time where the player stayed, north at the top", () => {
  const h = heatmap(makeTrack([
    ...repeat(300, () => ({ kmh: 0, x: 10, y: 40 })),
    ...repeat(60, (i) => ({ kmh: 5, x: 10 + i, y: 40 - i * 0.5 })),
  ]))!;
  const at = (x: number, y: number) => {
    const col = Math.round(((5 + x / (111_320 * Math.cos(Math.PI / 4)) - h.west) / (h.east - h.west)) * h.cols - 0.5);
    const row = Math.round(((h.north - (45 + y / 111_320)) / (h.north - h.south)) * h.rows - 0.5);
    return h.values[row * h.cols + col]!;
  };
  assert.equal(h.values.length, h.cols * h.rows);
  assert.ok(at(10, 40) > 0.95);
  assert.ok(at(40, 25) > 0 && at(40, 25) < 0.5);
  assert.ok(at(60, 40) < 0.01);
  assert.ok(Math.max(...h.values) === 1);
  assert.equal(heatmap({ ...makeTrack([{ kmh: 0 }, { kmh: 0 }]), lat: [null, null] }), null);
});

test("heatmap: gaps in the recording count as time spent there", () => {
  const still = makeTrack([{ kmh: 0, x: 0, y: 0 }, { kmh: 0, x: 0, y: 0 }, { kmh: 0, x: 60, y: 0 }, { kmh: 0, x: 60, y: 0 }]);
  const h = heatmap({ ...still, t: [0, 20, 100, 105] })!; // 20 s at the first place, 5 s at the second, 80 s unknown
  const row = Math.floor(h.rows / 2);
  const line = [...h.values.slice(row * h.cols, (row + 1) * h.cols)];
  const left = Math.max(...line.slice(0, h.cols / 2)), right = Math.max(...line.slice(h.cols / 2));
  assert.ok(left > 3 * right && right > 0);
  assert.equal(line[Math.floor(h.cols / 2)]! < 0.01, true);
});
