// Where the time was spent on a pitch: a grid of the seconds spent around each point.

import type { Track } from "../activities/fit.ts";

export type Heatmap = {
  cols: number;
  rows: number;
  /** Row by row from the north-west corner, 0 (never there) to 1 (most time). */
  values: Float32Array;
  west: number;
  south: number;
  east: number;
  north: number;
};

/** Spread of each second, m: about the accuracy of a wrist GPS. */
const SIGMA_M = 3;
const MARGIN_M = 3 * SIGMA_M;
/** Cells are 1 m wide, wider if the area is large. */
const MAX_CELLS = 400;
/** The watch skips points when little changes: gaps up to this long are filled in. */
const MAX_GAP_S = 30;
const M_PER_DEG = 111_320;

export function heatmap(track: Track): Heatmap | null {
  const pts: { t: number; lat: number; lon: number }[] = [];
  track.t.forEach((t, i) => {
    const lat = track.lat[i], lon = track.lon[i];
    if (lat != null && lon != null) pts.push({ t, lat, lon });
  });
  if (pts.length < 2) return null;

  // Metres from the south-west corner, margin included.
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  for (const p of pts) {
    south = Math.min(south, p.lat); north = Math.max(north, p.lat);
    west = Math.min(west, p.lon); east = Math.max(east, p.lon);
  }
  const mLat = M_PER_DEG, mLon = M_PER_DEG * Math.cos((((south + north) / 2) * Math.PI) / 180);
  south -= MARGIN_M / mLat; north += MARGIN_M / mLat;
  west -= MARGIN_M / mLon; east += MARGIN_M / mLon;
  const width = (east - west) * mLon, height = (north - south) * mLat;
  const cell = Math.max(1, width / MAX_CELLS, height / MAX_CELLS);
  const cols = Math.ceil(width / cell), rows = Math.ceil(height / cell);

  // One count per second, walking in a straight line between two points.
  const grid = new Float32Array(cols * rows);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const gap = b.t - a.t;
    if (gap > MAX_GAP_S) continue;
    for (let s = 0; s < gap; s++) {
      const k = s / gap;
      const x = Math.floor(((a.lon + (b.lon - a.lon) * k - west) * mLon) / cell);
      const y = Math.floor(((north - (a.lat + (b.lat - a.lat) * k)) * mLat) / cell);
      grid[Math.min(y, rows - 1) * cols + Math.min(x, cols - 1)]! += 1;
    }
  }

  const values = blur(grid, cols, rows, SIGMA_M / cell);
  // Full colour from the 99th percentile: one long stop does not wash out the rest.
  const peak = values.filter((v) => v > 0.001).sort();
  const full = peak[Math.floor(peak.length * 0.99)];
  if (!full) return null;
  return { cols, rows, values: values.map((v) => Math.min(1, v / full)), west, south, east, north };
}

/** Gaussian blur, one direction after the other. */
function blur(src: Float32Array, cols: number, rows: number, sigma: number) {
  const r = Math.ceil(3 * sigma);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma ** 2)));
  const total = kernel.reduce((a, b) => a + b, 0);
  const pass = (from: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(from.length);
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          const xx = x + k * dx, yy = y + k * dy;
          if (xx >= 0 && xx < cols && yy >= 0 && yy < rows) s += from[yy * cols + xx]! * kernel[k + r]!;
        }
        out[y * cols + x] = s / total;
      }
    return out;
  };
  return pass(pass(src, 1, 0), 0, 1);
}
