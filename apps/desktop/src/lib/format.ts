const DAY = 86_400_000;

/** Number of days between today and a YYYY-MM-DD date (negative if in the past). */
export function daysUntil(isoDate: string, now = new Date()): number {
  const target = new Date(`${isoDate}T00:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / DAY);
}

// English, day-first dates (en-GB): "11 Dec 2026, 16:03".
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** YYYY-MM-DD → "Mar 2025" */
export const formatMonth = (isoDate: string) => monthYear.format(new Date(`${isoDate}T00:00:00Z`));
/** YYYY-MM-DD → "5 Dec 2024" */
export const formatDay = (isoDate: string) => dayMonthYear.format(new Date(`${isoDate}T00:00:00Z`));

/** "just now", "5 min ago", "3 h ago", then the date. */
export function formatAgo(iso: string, now = Date.now()): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return formatDateTime(iso);
}

/** Seconds → "7 h 12", or "48 min" under an hour. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "N/A";
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** YYYY-MM-DD → "Sat 7 Nov", or "Tue 23 Dec 2025" outside the current year. */
export function formatShortDay(isoDate: string, now = new Date(), withWeekday = true): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const year = d.getUTCFullYear() === now.getFullYear() ? "" : ` ${d.getUTCFullYear()}`;
  return `${withWeekday ? `${WEEKDAYS[d.getUTCDay()]} ` : ""}${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year}`;
}

/** Seconds → "7:32" (hours and minutes). */
export function formatHoursMinutes(seconds: number): string {
  const min = Math.round(seconds / 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

/** Instant (epoch ms) → "23:40", in local time. */
export const formatTime = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Local time "YYYY-MM-DDTHH:MM:SS" → "23:40". */
export const formatClock = (local: string | null | undefined) => (local ? local.slice(11, 16) : "N/A");

/** Integer with thousands separator: 12,840. */
export const formatInt = (v: number | null | undefined) => (v == null ? "N/A" : Math.round(v).toLocaleString("en-GB"));

/** "+12", "−3" or "0". */
export function formatSigned(v: number | null | undefined, digits = 0): string {
  if (v == null) return "N/A";
  const n = Number(v.toFixed(digits));
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
}

/** Seconds → "1:02:15", or "48:10" under an hour. */
export function formatHms(seconds: number | null | undefined): string {
  if (seconds == null) return "N/A";
  const s = Math.round(seconds);
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Seconds per km → "5:12" */
export function formatPace(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !Number.isFinite(secPerKm)) return "N/A";
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** m/s → "26.8" (km/h). */
export const formatSpeed = (mps: number | null | undefined) => (mps == null ? "N/A" : (mps * 3.6).toFixed(1));

/** Metres → "10.24" (km, 2 decimals under 100 km). */
export const formatKm = (m: number | null | undefined, digits = 2) => (m == null ? "N/A" : (m / 1000).toFixed(digits));

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : JSON.stringify(e);
}

/** YYYY-MM-DD → DD/MM/YYYY */
export function isoToDmy(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** DD/MM/YYYY (or D/M/YYYY) → YYYY-MM-DD, null if the date is invalid. */
export function dmyToIso(dmy: string): string | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*$/.exec(dmy);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}
