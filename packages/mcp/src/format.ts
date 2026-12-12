// Small formatters: the MCP answers use plain units (km, min, "5:12 /km") that read well in a conversation.

export const round = (v: number | null | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(digits)));
export const km = (m: number | null | undefined) => round(m == null ? null : m / 1000, 2);
/** m/s → km/h, one decimal. */
export const kmh = (speed: number | null | undefined) => round(speed == null ? null : speed * 3.6, 1);

/** "1:02:13" or "45:10". */
export function hms(s: number | null | undefined): string | null {
  if (s == null || !Number.isFinite(s)) return null;
  const t = Math.round(s);
  const [h, m, sec] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Pace from a speed in m/s: "5:12 /km" (null when not moving). */
export function pace(speed: number | null | undefined): string | null {
  if (!speed || speed <= 0.3) return null;
  return `${hms(1000 / speed)} /km`;
}

/** "3:45:00" or "45:00" → seconds. */
export function parseHms(v: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) throw new Error(`Invalid time "${v}": expected H:MM:SS or MM:SS`);
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Drops null and undefined fields, so answers only carry what was measured. */
export function compact<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as Partial<T>;
}
