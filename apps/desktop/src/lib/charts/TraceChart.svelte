<!--
  Line along the distance (or time) of an activity (elevation, heart rate, pace…).
  Several TraceCharts share `hover` (an index into the track) so their crosshairs and the map move together.
-->
<script lang="ts">
  import { COLORS } from "./palette";

  type Props = {
    /** Position of each point (ascending), in `xUnit`. */
    x: number[];
    xUnit?: "km" | "min";
    values: (number | null)[];
    color: string;
    label: string;
    format: (v: number) => string;
    area?: boolean;
    /** Smaller values drawn higher (pace: faster is up). */
    invert?: boolean;
    height?: number;
    /** Fixed y range; values outside are drawn at the edge. Default: data range + 10 %. */
    domain?: [number, number];
    /** Fixed y ticks. Default: about 3 round values. */
    ticks?: number[];
    hover?: number | null;
  };
  let {
    x, xUnit = "km", values, color, label, format, area = false, invert = false, height = 120,
    domain: fixedDomain, ticks: fixedTicks, hover = $bindable(null),
  }: Props = $props();

  const M = { top: 8, right: 12, bottom: 20, left: 44 };
  let width = $state(0);
  const plotW = $derived(Math.max(0, width - M.left - M.right));
  const plotH = $derived(height - M.top - M.bottom);

  const xMax = $derived(x.at(-1) ?? 1);
  const present = $derived(values.filter((v): v is number => v != null));
  const domain = $derived.by((): [number, number] => {
    if (fixedDomain) return fixedDomain;
    if (!present.length) return [0, 1];
    let lo = Math.min(...present), hi = Math.max(...present);
    const pad = Math.max((hi - lo) * 0.1, 1);
    return [lo - pad, hi + pad];
  });
  const sx = (v: number) => M.left + (v / (xMax || 1)) * plotW;
  const sy = (v: number) => {
    const t = Math.min(1, Math.max(0, (v - domain[0]) / (domain[1] - domain[0] || 1)));
    return M.top + (invert ? t : 1 - t) * plotH;
  };

  /** One point per pixel column at most: mean of the values falling in it. */
  const points = $derived.by(() => {
    const cols = Math.max(1, Math.floor(plotW));
    const sum = new Float64Array(cols), cnt = new Uint32Array(cols), xs = new Float64Array(cols), missing = new Uint8Array(cols);
    for (let i = 0; i < x.length; i++) {
      const v = values[i];
      const c = Math.min(cols - 1, Math.floor((x[i]! / (xMax || 1)) * cols));
      if (v == null) { missing[c] = 1; continue; }
      sum[c] += v; cnt[c]++; xs[c] += x[i]!;
    }
    const out: ({ x: number; y: number } | null)[] = [];
    // A column without any point (the watch skips some) is bridged; one with a missing value breaks the line.
    for (let c = 0; c < cols; c++)
      if (cnt[c]) out.push({ x: xs[c]! / cnt[c]!, y: sum[c]! / cnt[c]! });
      else if (missing[c]) out.push(null);
    return out;
  });
  const path = $derived.by(() => {
    let d = "", open = false;
    for (const p of points) {
      if (!p) { open = false; continue; }
      d += `${open ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`;
      open = true;
    }
    return d;
  });
  const areaPath = $derived.by(() => {
    const pts = points.filter((p): p is { x: number; y: number } => !!p);
    if (!area || pts.length < 2) return "";
    const base = M.top + plotH;
    return `M${sx(pts[0]!.x)},${base}` + pts.map((p) => `L${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("") + `L${sx(pts.at(-1)!.x)},${base}Z`;
  });

  function niceTicks(lo: number, hi: number, target: number) {
    const raw = (hi - lo) / target;
    const pow = 10 ** Math.floor(Math.log10(raw || 1));
    const f = raw / pow;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Number(v.toFixed(6)));
    return out;
  }
  const yTicks = $derived(fixedTicks ?? niceTicks(domain[0], domain[1], 3));
  const xTicks = $derived(niceTicks(0, xMax, Math.max(2, Math.floor(plotW / 90))));

  /** Index of the track point closest to a position (x is ascending). */
  function nearest(at: number) {
    let lo = 0, hi = x.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (x[mid]! < at) lo = mid + 1; else hi = mid;
    }
    return lo > 0 && Math.abs(x[lo - 1]! - at) < Math.abs(x[lo]! - at) ? lo - 1 : lo;
  }
  function onMove(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    hover = px < M.left || px > width - M.right ? null : nearest(((px - M.left) / plotW) * xMax);
  }
  const hv = $derived(hover !== null && hover < x.length ? values[hover] : null);
</script>

<div class="w-full" bind:clientWidth={width}>
  <div class="mb-1 flex items-baseline justify-between pl-11">
    <span class="text-[11px] font-medium text-muted">{label}</span>
    <span class="text-xs font-semibold text-ink tabular-nums">{hv != null ? format(hv) : ""}</span>
  </div>
  {#if width > 0}
    <svg {width} {height} role="img" aria-label={label} class="block" onpointermove={onMove} onpointerleave={() => (hover = null)}>
      {#each yTicks as t (t)}
        <line x1={M.left} x2={width - M.right} y1={sy(t)} y2={sy(t)} stroke={COLORS.grid} shape-rendering="crispEdges" />
        <text x={M.left - 8} y={sy(t)} dy="0.32em" text-anchor="end" font-size="10.5" fill={COLORS.faint} style="font-variant-numeric: tabular-nums">{format(t)}</text>
      {/each}
      {#each xTicks as t (t)}
        <text x={sx(t)} y={height - 5} text-anchor="middle" font-size="10.5" fill={COLORS.faint}>{t} {xUnit}</text>
      {/each}
      {#if areaPath}<path d={areaPath} fill={color} opacity="0.1" />{/if}
      <path d={path} fill="none" stroke={color} stroke-width="8" stroke-linejoin="round" stroke-linecap="round" opacity="0.14" />
      <path d={path} fill="none" stroke={color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      {#if hover !== null && hover < x.length}
        <line x1={sx(x[hover]!)} x2={sx(x[hover]!)} y1={M.top} y2={M.top + plotH} stroke={COLORS.muted} opacity="0.5" />
        {#if hv != null}<circle cx={sx(x[hover]!)} cy={sy(hv)} r="4" fill={color} stroke={COLORS.surface} stroke-width="2" />{/if}
      {/if}
    </svg>
  {/if}
</div>
