import { test } from "node:test";
import assert from "node:assert/strict";
import type { ActivityStats } from "../metrics/summary.ts";
import { DEFAULT_TRAIL_FACTOR, estimateRace, RIEGEL, trailFactor } from "./estimate.ts";

let nextId = 1;
/** A run with only what estimates read. */
function run(date: string, sport: "road" | "trail", o: { km: number; up?: number; s: number; efforts?: Record<string, number> }): ActivityStats {
  return {
    id: nextId++, date, sport, distanceM: o.km * 1000, elevationGainM: o.up ?? 0, durationS: o.s,
    metrics: o.efforts ? { bestEfforts: JSON.stringify(o.efforts) } : null,
  } as unknown as ActivityStats;
}
const riegel = (s: number, fromKm: number, toKm: number) => s * (toKm / fromKm) ** RIEGEL;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1, `${a} ≠ ${b}`);

test("road: fastest recent best effort, carried with Riegel", () => {
  const acts = [
    run("2026-01-10", "road", { km: 10, s: 2400, efforts: { "10000": 2400 } }), // older than 6 months
    run("2026-10-01", "road", { km: 12, s: 3300, efforts: { "1000": 200, "5000": 1400, "10000": 2950 } }),
    run("2026-11-20", "road", { km: 10, s: 3000, efforts: { "5000": 1450, "10000": 3000 } }),
  ];
  const e = estimateRace({ sport: "road", distanceM: 21097.5, elevationGainM: null }, acts, [], "2026-12-14")!;
  // 5 km in 1400 s carries to a faster half than 10 km in 2950 s; the 1 km is left out.
  near(e.timeS, riegel(1400, 5, 21.0975));
  assert.deepEqual(e.from, { activityId: acts[1]!.id, date: "2026-10-01", distanceM: 5000, timeS: 1400 });
  assert.equal(e.vo2max, null);
  assert.equal(e.trailFactor, null);
});

test("road: adjusted by how VO2 max moved since the effort", () => {
  const acts = [run("2026-10-01", "road", { km: 10, s: 3000, efforts: { "10000": 3000 } })];
  const vo2 = [{ date: "2026-09-30", value: 50 }, { date: "2026-12-01", value: 55 }];
  const e = estimateRace({ sport: "road", distanceM: 10000, elevationGainM: null }, acts, vo2, "2026-12-14")!;
  near(e.timeS, (3000 * 50) / 55);
  assert.deepEqual(e.vo2max, { then: 50, now: 55 });
});

test("trail: effort-km and the runner's own trail factor", () => {
  const road = run("2026-09-01", "road", { km: 10, s: 3000, efforts: { "10000": 3000 } });
  // 30 km + 1000 m = 40 effort-km, run 20 % slower than road form.
  const long = run("2026-10-01", "trail", { km: 30, up: 1000, s: 1.2 * riegel(3000, 10, 40) });
  const short = run("2026-11-01", "trail", { km: 10, up: 300, s: 5000 }); // under 2 h: left out
  const acts = [road, long, short];
  assert.deepEqual(trailFactor(acts, [], "2026-12-14"), { factor: 1.2, runs: 1 });
  const e = estimateRace({ sport: "trail", distanceM: 35000, elevationGainM: 1300 }, acts, [], "2026-12-14")!;
  near(e.timeS, 1.2 * riegel(3000, 10, 48));
  assert.equal(e.trailRuns, 1);

  // Without a long trail run: the default factor.
  const d = estimateRace({ sport: "trail", distanceM: 35000, elevationGainM: 1300 }, [road], [], "2026-12-14")!;
  near(d.timeS, DEFAULT_TRAIL_FACTOR * riegel(3000, 10, 48));
  assert.equal(d.trailRuns, 0);
});

test("no estimate without a distance or a recent road effort", () => {
  const acts = [run("2026-10-01", "trail", { km: 20, up: 800, s: 9000 })];
  assert.equal(estimateRace({ sport: "trail", distanceM: 35000, elevationGainM: 1300 }, acts, [], "2026-12-14"), null);
  assert.equal(estimateRace({ sport: "road", distanceM: null, elevationGainM: null }, acts, [], "2026-12-14"), null);
});
