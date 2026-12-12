// Chart colors (dark theme only). Validated with the dataviz skill's validator
// against the card surface #111317 on 2026-12-11:
// - sleep stages, in stack order: all checks pass (adjacent CVD ΔE ≥ 15, normal-vision ΔE ≥ 19).
// - single-series charts use the app accent; context series (averages) are gray, with a legend.

export const COLORS = {
  surface: "#111317",
  grid: "#1d2127",
  axis: "#30353d",
  ink: "#e7e9ec",
  muted: "#8a9099",
  faint: "#565c66",
  accent: "#5ccfc4",
  context: "#8a9099",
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
