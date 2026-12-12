// Chart colors (dark theme only), the same as app.css. Validated with the dataviz skill's validator
// against the card surface on 2026-12-12:
// - sleep stages, in stack order: all checks pass (adjacent CVD ΔE ≥ 15, normal-vision ΔE ≥ 19).
// - single-series charts use the colour of what they measure (sleep, vital, strain), the app accent otherwise;
//   context series (averages) are gray, with a legend.
// - recovery bands are statuses: always shown with their value.

export const COLORS = {
  surface: "#0c0e10",
  grid: "#1b1e21",
  axis: "#33393d",
  ink: "#f6f8f9",
  muted: "#a3adb3",
  faint: "#737d84",
  accent: "#00f19f",
  context: "#8a9399",
  sleep: "#a97bff",
  vital: "#67aee6",
  strain: "#0093e7",
  high: "#16ec06",
  medium: "#ffde00",
  low: "#ff2d4a",
  deep: "#338ced",
  light: "#00a888",
  rem: "#9887ef",
  awake: "#e76624",
} as const;

/** Sport colors (road, trail, other): validated all-pairs on the card surface, 2026-12-11. */
export const SPORT_COLORS = { road: "#338ced", trail: "#e76624", other: "#00a888" } as const;
export const SPORT_LABELS = { road: "Road", trail: "Trail", other: "Other" } as const;

/** Fitness / fatigue lines: validated pair, 2026-12-12. */
export const LOAD_COLORS = { fitness: "#00a888", fatigue: "#9887ef" } as const;

/** Heart rate intensity (zones 1-2 / 3 / 4-5): validated all-pairs, 2026-12-12. Always labelled with text. */
export const INTENSITY = [
  { key: "easy", label: "Easy", zones: "zones 1-2", color: "#00a888" },
  { key: "moderate", label: "Moderate", zones: "zone 3", color: "#9887ef" },
  { key: "hard", label: "Hard", zones: "zones 4-5", color: "#e76624" },
] as const;

export const STAGES = [
  { key: "deep", label: "Deep", color: COLORS.deep },
  { key: "light", label: "Light", color: COLORS.light },
  { key: "rem", label: "REM", color: COLORS.rem },
  { key: "awake", label: "Awake", color: COLORS.awake },
] as const;

/** Heatmap, the usual sports colours: transparent, blue, green, yellow, red. Always shown with its legend. */
const HEAT_STOPS: [at: number, rgba: [number, number, number, number]][] = [
  [0, [30, 60, 220, 0]],
  [0.12, [30, 90, 240, 130]],
  [0.3, [0, 190, 220, 175]],
  [0.5, [40, 205, 80, 195]],
  [0.7, [250, 225, 40, 215]],
  [0.85, [250, 135, 25, 225]],
  [1, [225, 25, 25, 235]],
];
export function heatColor(v: number): [number, number, number, number] {
  const i = Math.max(1, HEAT_STOPS.findIndex(([at]) => at >= v));
  const [a, from] = HEAT_STOPS[i - 1]!, [b, to] = HEAT_STOPS[i]!;
  const k = (v - a) / (b - a);
  return from.map((c, j) => Math.round(c + (to[j]! - c) * k)) as [number, number, number, number];
}
export const HEAT_GRADIENT = `linear-gradient(to right, ${HEAT_STOPS.map(([at, [r, g, b, a]]) => `rgb(${r} ${g} ${b} / ${a / 255}) ${at * 100}%`).join(", ")})`;
