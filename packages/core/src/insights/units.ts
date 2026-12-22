// Units of the facts sent to Claude: rounded, so that they stay short and easy to quote.

export const round = (v: number | null | undefined, digits = 0) => (v == null ? null : Number(v.toFixed(digits)));
export const minutes = (s: number | null | undefined) => (s == null ? null : Math.round(s / 60));
export const km = (m: number | null | undefined) => round(m == null ? null : m / 1000, 1);

/** "2 h 05" */
export function hoursMinutes(s: number): string {
  const min = Math.round(s / 60);
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Minutes in heart rate zones 1 to 5, from the seconds stored with the activity. */
export const zonesMin = (json: string | null) => (json ? (JSON.parse(json) as number[]).map((s) => Math.round(s / 60)) : null);
