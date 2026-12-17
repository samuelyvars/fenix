export type Values = (number | null)[];

export type ChartLayer =
  /** Columns from the baseline; several series stack in order. */
  | { kind: "stack"; series: { label: string; color: string; values: Values; opacity?: number }[]; /** Fade towards the axis (one series per slot). */ fade?: boolean }
  /** Floating bars from lo to hi (bedtime → wake-up, min → max). */
  | { kind: "range"; label: string; color: string; lo: Values; hi: Values }
  /** Line through consecutive values; isolated points become dots. `dots`: every value a small dot, no line (daily readings under their average). */
  | { kind: "line"; label: string; color: string; values: Values; bridge?: number; dots?: boolean }
  /** Shaded area between lo and hi (a normal range). */
  | { kind: "band"; label: string; color: string; lo: Values; hi: Values };

export type TooltipRow = { label: string; value: string; color?: string; key?: "line" | "rect" };
