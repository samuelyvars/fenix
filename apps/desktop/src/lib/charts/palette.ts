// Chart colors (dark theme only), the same as app.css. Few and soft: a screen wears the colour of its score, the rest is
// white and gray. Checked with the dataviz skill's validator against the card surface on 2026-12-12:
// - parts of a whole that have an order (sleep stages, intensity) are steps of one hue: ordinal checks pass.
// - recovery bands are statuses, close for some colour-blind readers: always shown with their value.

export const COLORS = {
  surface: "#0d0f10",
  grid: "#171b1e",
  axis: "#2b3135",
  ink: "#f4f6f7",
  muted: "#a1aab0",
  faint: "#727b82",
  accent: "#17d39a",
  context: "#7d878e",
  sleep: "#a594f5",
  vital: "#d3dbe0",
  strain: "#4a9df0",
  high: "#17d39a",
  medium: "#efbe55",
  low: "#e4546a",
} as const;

/** Sport colors (road, trail, other): told apart in every pair, also by colour-blind readers. */
export const SPORT_COLORS = { road: "#4a9df0", trail: "#dd7d45", other: "#b4bdc2" } as const;
export const SPORT_LABELS = { road: "Road", trail: "Trail", other: "Other" } as const;

export const LOAD_COLORS = { fitness: COLORS.strain, fatigue: COLORS.vital } as const;

/** Heart rate intensity (zones 1-2 / 3 / 4-5), from deep to light blue. Always labelled with text. */
export const INTENSITY = [
  { key: "easy", label: "Easy", zones: "zones 1-2", color: "#2a5f96" },
  { key: "moderate", label: "Moderate", zones: "zone 3", color: "#4a9df0" },
  { key: "hard", label: "Hard", zones: "zones 4-5", color: "#b9dbff" },
] as const;

/** Sleep stages, from deep to light violet; awake is not sleep, so it is gray. */
export const STAGES = [
  { key: "deep", label: "Deep", color: "#5a48c4" },
  { key: "light", label: "Light", color: "#8c7aee" },
  { key: "rem", label: "REM", color: "#c8beff" },
  { key: "awake", label: "Awake", color: "#566067" },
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
