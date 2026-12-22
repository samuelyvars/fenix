// Small statistics that ignore missing days: a day without a reading is never a zero.

export type Maybe = number | null | undefined;

const present = (values: Maybe[]) => values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));

/** Mean of the values present, null if there are none. */
export function mean(values: Maybe[]): number | null {
  const v = present(values);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Median, null without values. */
export function median(values: number[]): number | null {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  if (!s.length) return null;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Trailing mean over `window` positions (the current one included),
 * null when fewer than `minCount` values are present in the window.
 */
export function rollingMean(values: Maybe[], window: number, minCount = 1): (number | null)[] {
  return values.map((_, i) => {
    const slice = present(values.slice(Math.max(0, i - window + 1), i + 1));
    return slice.length >= minCount ? slice.reduce((a, b) => a + b, 0) / slice.length : null;
  });
}

/**
 * Minutes elapsed since `pivotHour` on the clock, for a local time "YYYY-MM-DDTHH:MM[:SS]".
 * With pivotHour = 18, 23:30 → 330 and 00:30 → 390: bedtimes on either side of midnight
 * stay comparable and can be averaged.
 */
export function clockMinutes(local: string | null | undefined, pivotHour: number): number | null {
  const m = local ? /T(\d{2}):(\d{2})/.exec(local) : null;
  if (!m) return null;
  return (Number(m[1]) * 60 + Number(m[2]) - pivotHour * 60 + 1440) % 1440;
}

/** Inverse of clockMinutes: "HH:MM". */
export function clockLabel(minutes: number, pivotHour: number): string {
  const t = Math.round(minutes + pivotHour * 60) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
