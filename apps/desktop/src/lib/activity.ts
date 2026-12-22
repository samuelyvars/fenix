// Content of the activity page, depending on the sport: the tiles of the Overview tab and the groups of the Stats tab.

import {
  FAST_KMH, SPEED_BANDS, SPRINT_KMH, efficiency, fieldStats, isSteady, paceSecPerKm, skiRuns, skiTotals, sportKind, topSpeed, usesPace,
  type Activity, type ActivityDetails, type ActivityMetrics, type HeartRateProfile, type Track,
} from "@fenix/core";
import { formatDuration, formatHms, formatInt, formatKm, formatPace, formatSpeed } from "./format";

export type ActivityData = { activity: Activity; details: ActivityDetails; metrics: ActivityMetrics | null; track: Track | null };
export type Tile = { label: string; value: string; unit?: string; detail?: string | null };
/** A line of the Stats tab; `note` explains a figure that does not speak for itself. */
export type StatRow = { label: string; value: string; unit?: string; note?: string };
export type Zone = { label: string; range?: string; secs: number };
export type StatGroup = { title: string; rows: StatRow[]; zones?: Zone[] };

const pace = (speed: number | null | undefined) => formatPace(paceSecPerKm(speed));

/** Pace on foot, km/h otherwise. */
export const speedText = (typeKey: string, speed: number | null) =>
  usesPace(typeKey) ? { value: pace(speed), unit: "/km" } : { value: formatSpeed(speed), unit: "km/h" };

const skiOf = ({ activity: a, track }: ActivityData) => {
  const runs = sportKind(a.typeKey) === "downhill" && track ? skiRuns(track) : [];
  return runs.length ? { runs, ...skiTotals(runs) } : null;
};
const fieldOf = ({ activity: a, track }: ActivityData) => (sportKind(a.typeKey) === "field" && track ? fieldStats(track) : null);
const topSpeedOf = (d: ActivityData) => skiOf(d)?.topSpeed ?? d.details.maxSpeed ?? (d.track ? topSpeed(d.track) : null);

// ---------- Overview ----------

export function overviewTiles(d: ActivityData): Tile[] {
  const a = d.activity;
  const ski = skiOf(d), field = fieldOf(d);
  const elapsed = d.details.elapsedS ?? a.durationS;

  const tiles: Tile[] = ski
    ? [
        { label: "Distance skied", value: formatKm(ski.distanceM), unit: "km", detail: `${ski.runs.length} ${ski.runs.length === 1 ? "run" : "runs"}, lifts left out` },
        { label: "Time skiing", value: formatHms(ski.movingS), detail: elapsed ? `${formatHms(elapsed)} in all` : null },
      ]
    : [
        { label: "Distance", value: formatKm(a.distanceM), unit: "km" },
        { label: "Moving time", value: formatHms(a.movingS ?? a.durationS), detail: elapsed && a.movingS && elapsed - a.movingS > 30 ? `${formatHms(elapsed)} elapsed` : null },
      ];
  if (usesPace(a.typeKey)) tiles.push({ label: "Pace", value: pace(a.avgSpeed), unit: "/km", detail: a.gapSpeed ? `${pace(a.gapSpeed)} /km on flat ground (GAP)` : null });
  else {
    const avg = ski?.avgSpeed ?? a.avgSpeed;
    tiles.push({ label: "Top speed", value: formatSpeed(topSpeedOf(d)), unit: "km/h", detail: avg ? `average ${formatSpeed(avg)} km/h` : null });
  }
  if (ski) tiles.push({ label: "Vertical drop", value: formatInt(ski.dropM), unit: "m", detail: a.maxElevationM != null ? `from ${formatInt(a.maxElevationM)} m at the highest` : null });
  else if (field) tiles.push({ label: "Sprints", value: String(field.sprints), detail: `above ${SPRINT_KMH} km/h` });
  else if (a.elevationGainM != null) tiles.push({ label: "Elevation", value: `+${formatInt(a.elevationGainM)}`, unit: "m", detail: a.elevationLossM != null ? `−${formatInt(a.elevationLossM)} m` : null });
  tiles.push({ label: "Heart rate", value: a.avgHr != null ? String(a.avgHr) : "N/A", unit: "bpm", detail: a.maxHr ? `max ${a.maxHr}` : null });
  tiles.push({ label: "Load", value: a.trainingLoad != null ? String(Math.round(a.trainingLoad)) : "N/A", detail: a.aerobicEffect != null ? `Aerobic effect ${a.aerobicEffect.toFixed(1)}` : null });
  return tiles;
}

/** Heart rate zones 1 to 5 with Garmin's limits. */
export function hrZones(a: Activity, profile: HeartRateProfile | null): Zone[] | null {
  if (!a.hrZonesS) return null;
  const floors = profile?.zoneFloors ?? [];
  return (JSON.parse(a.hrZonesS) as number[]).map((secs, i) => {
    const from = floors[i], next = floors[i + 1];
    return { label: `Zone ${i + 1}`, secs, range: from == null ? undefined : i < 4 && next != null ? `${from} to ${next - 1} bpm` : `${from}+ bpm` };
  });
}

// ---------- Stats ----------

/** Every figure known for the activity, by theme. What was not measured is left out, and so are empty groups. */
export function statGroups(d: ActivityData, profile: HeartRateProfile | null): StatGroup[] {
  const { activity: a, details: x } = d;
  const onFoot = usesPace(a.typeKey);
  const groups: StatGroup[] = [
    speedGroup(d),
    { title: "Distance and time", rows: timeRows(d) },
    {
      title: "Heart rate",
      rows: rows(
        ["Average", a.avgHr, String, "bpm"],
        ["Maximum", a.maxHr, String, "bpm"],
        ["Average, share of your max", a.avgHr && profile?.maxHr ? (a.avgHr / profile.maxHr) * 100 : null, (v) => String(Math.round(v)), "%"],
      ),
    },
    { title: "Elevation", rows: elevationRows(d) },
    {
      title: "Training effect",
      rows: rows(
        ["Load", a.trainingLoad, formatInt, a.effectLabel ? `· ${benefit(a.effectLabel)}` : undefined],
        ["Aerobic effect", a.aerobicEffect, (v) => v.toFixed(1), "/ 5"],
        ["Anaerobic effect", a.anaerobicEffect, (v) => v.toFixed(1), "/ 5"],
        ["VO2 max", a.vo2max, formatInt],
        ["Vigorous minutes", x.vigorousMin, formatInt, "min"],
        ["Moderate minutes", x.moderateMin, formatInt, "min"],
        ["Body Battery", a.bodyBatteryDelta, (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}`],
      ),
    },
  ];
  if (onFoot) {
    groups.push({
      title: "Running form",
      rows: rows(
        ["Cadence", a.avgCadence, formatInt, "steps/min"],
        ["Highest cadence", x.maxCadence, formatInt, "steps/min"],
        ["Stride length", x.strideCm, (v) => (v / 100).toFixed(2), "m"],
        ["Ground contact", x.groundContactMs, formatInt, "ms"],
        ["Vertical oscillation", x.verticalOscillationCm, (v) => v.toFixed(1), "cm"],
        ["Vertical ratio", x.verticalRatioPct, (v) => v.toFixed(1), "%", "Bounce ÷ stride length: lower is more economical."],
        ["Steps", x.steps, formatInt],
      ),
    });
    groups.push({ title: "Analysis", rows: analysisRows(a, d.metrics) });
  }
  groups.push({
    title: "Power",
    rows: rows(
      ["Average", a.avgPower, formatInt, "W"],
      ["Normalised", x.normPower, formatInt, "W", "Weights the hard parts more: the effort a steady run would have cost."],
      ["Maximum", x.maxPower, formatInt, "W"],
    ),
    zones: x.powerZonesS?.map((secs, i) => ({ label: `Zone ${i + 1}`, secs })),
  });
  groups.push({
    title: "Energy",
    rows: rows(
      ["Calories", a.calories, formatInt, "kcal"],
      ["Active", a.calories != null && x.restingCalories != null ? a.calories - x.restingCalories : null, formatInt, "kcal"],
      ["Estimated sweat loss", x.sweatMl, formatInt, "ml"],
    ),
  });
  return groups.filter((g) => g.rows.length);
}

type RowSpec = [label: string, value: number | null | undefined, format: (v: number) => string, unit?: string, note?: string];
/** Rows of the values that were measured. */
function rows(...specs: RowSpec[]): StatRow[] {
  return specs.flatMap(([label, value, format, unit, note]) => (value == null ? [] : [{ label, value: format(value), unit, note }]));
}

/** "AEROBIC_BASE" → "Aerobic base" */
const benefit = (label: string) => (label === "VO2MAX" ? "VO2 max" : label.charAt(0) + label.slice(1).toLowerCase().replace(/_/g, " "));

function speedGroup(d: ActivityData): StatGroup {
  const { activity: a } = d;
  const top = topSpeedOf(d);
  const moving = a.distanceM && a.movingS ? a.distanceM / a.movingS : null;
  if (usesPace(a.typeKey))
    return {
      title: "Pace and speed",
      rows: rows(
        ["Average pace", a.avgSpeed, pace, "/km"],
        ["Average moving pace", moving, pace, "/km"],
        ["Grade-adjusted pace", a.gapSpeed, pace, "/km", "What the same effort would give on flat ground."],
        ["Best pace", top, pace, "/km"],
        ["Average speed", a.avgSpeed, formatSpeed, "km/h"],
        ["Top speed", top, formatSpeed, "km/h"],
      ),
    };
  const ski = skiOf(d), field = fieldOf(d);
  if (ski) return { title: "Speed", rows: rows(["Top speed", top, formatSpeed, "km/h"], ["Average skiing", ski.avgSpeed, formatSpeed, "km/h"]) };
  const base = rows(["Top speed", top, formatSpeed, "km/h"], ["Average", a.avgSpeed, formatSpeed, "km/h"], ["Average moving", moving, formatSpeed, "km/h"]);
  if (!field) return { title: "Speed", rows: base };
  const names = ["Walking", "Jogging", "Fast running", "Sprinting"];
  return {
    title: "Speed",
    rows: [
      ...base,
      ...rows(
        ["Sprints", field.sprints, String, undefined, `Times above ${SPRINT_KMH} km/h.`],
        ["Fast running", field.fastM, formatInt, "m", `Distance covered above ${FAST_KMH} km/h.`],
        ["Distance per minute", field.metresPerMin, formatInt, "m", "Breaks included. Compare it between matches."],
      ),
    ],
    zones: field.bandsS.map((secs, i) => ({ label: names[i]!, secs, range: SPEED_BANDS[i + 1] ? `${SPEED_BANDS[i]} to ${SPEED_BANDS[i + 1]} km/h` : `${SPEED_BANDS[i]}+ km/h` })),
  };
}

function timeRows(d: ActivityData): StatRow[] {
  const { activity: a, details: x } = d;
  const ski = skiOf(d);
  return rows(
    ["Distance", a.distanceM, (v) => formatKm(v), "km"],
    ["Distance skied", ski?.distanceM, (v) => formatKm(v), "km"],
    ["Time skiing", ski?.movingS, formatHms],
    ["Moving time", a.movingS, formatHms],
    ["Timer", a.durationS !== x.elapsedS ? a.durationS : null, formatHms, undefined, "Pauses you made on the watch left out."],
    ["Elapsed", x.elapsedS, formatHms],
  );
}

function elevationRows(d: ActivityData): StatRow[] {
  const { activity: a, details: x, metrics: m } = d;
  const ski = skiOf(d);
  const slopes: RowSpec[] = [
    ["Climbing", m?.climbVam, formatInt, "m/h", `Vertical speed on slopes over 8 %, during ${formatDuration(m?.climbS)}.`],
    ["Descending", m?.descentSpeed, pace, "/km", `Pace on slopes under −8 %, during ${formatDuration(m?.descentS)}.`],
  ];
  return rows(
    ["Vertical drop on runs", ski?.dropM, formatInt, "m"],
    ["Gain", a.elevationGainM, formatInt, "m"],
    ["Loss", a.elevationLossM, formatInt, "m"],
    ["Lowest", a.minElevationM, formatInt, "m"],
    ["Average", x.avgElevationM, formatInt, "m"],
    ["Highest", a.maxElevationM, formatInt, "m"],
    ...(usesPace(a.typeKey) ? slopes : []),
  );
}

function analysisRows(a: Activity, m: ActivityMetrics | null): StatRow[] {
  const stats = { ...a, metrics: m };
  // On trail, hiking and descents change the effort: drift is only shown on road runs.
  const drift = a.sport === "road" ? m?.decouplingPct : null;
  const driftNote = !isSteady(stats)
    ? "Pace per heartbeat, 2nd half vs 1st. On intervals it mostly reflects the session's structure: read with care."
    : (drift ?? 0) < 5
      ? "Under 5 %: heart rate held steady for the pace, the aerobic base carried the run."
      : "Over 5 %: heart rate crept up for the same pace (heat, fatigue, or a run beyond your current endurance).";
  const zone2 = m?.z2Zone ? (JSON.parse(m.z2Zone) as number[]).join(" to ") : "";
  return rows(
    ["Speed per heartbeat", a.sport === "other" ? null : efficiency(stats), (v) => v.toFixed(2), "m", "Grade-adjusted pace ÷ average heart rate. Compare it between similar runs: higher is fitter."],
    ["Cardiac drift", drift, (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`, "%", driftNote],
    ["Pace in zone 2", zone2 ? m?.z2Speed : null, pace, "/km", `Grade-adjusted pace while heart rate was ${zone2} bpm, for ${formatDuration(m?.z2S)}.`],
  );
}
