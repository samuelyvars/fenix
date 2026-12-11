// Decodes an activity's FIT file (Garmin's official SDK) into a compact 1 Hz track and laps.

import { Decoder, Stream } from "@garmin/fitsdk";
import { unzipSync } from "fflate";

/** Columnar track: one entry per record (about one per second). Missing values are null. */
export type Track = {
  /** Seconds since the start of the activity (pauses included). */
  t: number[];
  lat: (number | null)[];
  lon: (number | null)[];
  /** Altitude, m (barometric on Garmin watches). */
  alt: (number | null)[];
  hr: (number | null)[];
  /** m/s */
  speed: (number | null)[];
  /** Cumulative distance, m. */
  dist: (number | null)[];
  /** Steps per minute. */
  cadence: (number | null)[];
  power: (number | null)[];
};

export type Lap = {
  index: number;
  /** Seconds since the start of the activity. */
  startS: number;
  timerS: number | null;
  distanceM: number | null;
  avgSpeed: number | null;
  gapSpeed: number | null;
  avgHr: number | null;
  maxHr: number | null;
  ascentM: number | null;
  descentM: number | null;
  avgPower: number | null;
  /** Steps per minute. */
  avgCadence: number | null;
};

const SEMICIRCLE = 180 / 2 ** 31;
const round = (v: unknown, digits: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : null;
const time = (v: unknown) => (v instanceof Date ? v.getTime() : typeof v === "string" ? Date.parse(v) : NaN);

/** The .fit file inside the ZIP Garmin returns (or the bytes themselves if they already are a FIT file). */
export function extractFit(bytes: Uint8Array): Uint8Array {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) return bytes;
  const files = unzipSync(bytes);
  const fit = Object.entries(files).find(([name]) => name.toLowerCase().endsWith(".fit"));
  if (!fit) throw new Error("No .fit file in the archive");
  return fit[1];
}

export function decodeFit(fit: Uint8Array): { track: Track; laps: Lap[] } {
  const decoder = new Decoder(Stream.fromByteArray(fit));
  if (!decoder.isFIT()) throw new Error("Not a FIT file");
  const { messages, errors } = decoder.read();
  if (errors.length && !messages.recordMesgs?.length) throw new Error(`FIT decoding failed: ${String(errors[0])}`);
  const records: any[] = messages.recordMesgs ?? [];
  const start = time(messages.sessionMesgs?.[0]?.startTime ?? records[0]?.timestamp);

  const track: Track = { t: [], lat: [], lon: [], alt: [], hr: [], speed: [], dist: [], cadence: [], power: [] };
  for (const r of records) {
    const ts = time(r.timestamp);
    if (!Number.isFinite(ts)) continue;
    track.t.push(Math.round((ts - start) / 1000));
    track.lat.push(typeof r.positionLat === "number" ? round(r.positionLat * SEMICIRCLE, 6) : null);
    track.lon.push(typeof r.positionLong === "number" ? round(r.positionLong * SEMICIRCLE, 6) : null);
    track.alt.push(round(r.enhancedAltitude ?? r.altitude, 1));
    track.hr.push(round(r.heartRate, 0));
    track.speed.push(round(r.enhancedSpeed ?? r.speed, 3));
    track.dist.push(round(r.distance, 1));
    // Running cadence is recorded per leg (strides per minute): ×2 for steps.
    track.cadence.push(typeof r.cadence === "number" ? round((r.cadence + (r.fractionalCadence ?? 0)) * 2, 0) : null);
    track.power.push(round(r.power, 0));
  }

  const laps: Lap[] = (messages.lapMesgs ?? []).map((l: any, i: number) => ({
    index: i + 1,
    startS: Math.round((time(l.startTime) - start) / 1000),
    timerS: round(l.totalTimerTime, 1),
    distanceM: round(l.totalDistance, 1),
    avgSpeed: round(l.enhancedAvgSpeed ?? l.avgSpeed, 3),
    gapSpeed: round(l.avgGradeAdjustedSpeed, 3),
    avgHr: round(l.avgHeartRate, 0),
    maxHr: round(l.maxHeartRate, 0),
    ascentM: round(l.totalAscent, 0),
    descentM: round(l.totalDescent, 0),
    avgPower: round(l.avgPower, 0),
    avgCadence: typeof l.avgCadence === "number" ? round((l.avgCadence + (l.avgFractionalCadence ?? 0)) * 2, 0) : null,
  }));
  return { track, laps };
}

/** Base64 without Buffer (works in the app's web view and in Node). */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
