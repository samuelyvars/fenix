<!--
  Time chart: one slot per day or per week, one y axis.
  Mark specs from the dataviz skill: bars ≤ 24 px with 4 px rounded data ends and a 2 px surface gap,
  2 px lines, ≥ 8 px dots with a 2 px surface ring, 10 % area washes, hairline solid grid,
  dashed reference line with its name and value. Hover / arrow keys: one tooltip listing every series.
-->
<script lang="ts">
  import { formatShortDay } from "$lib/format";
  import { COLORS } from "./palette";
  import type { ChartLayer, TooltipRow } from "./types";

  type Props = {
    /** Start date (YYYY-MM-DD) of each slot. */
    dates: string[];
    unit: "day" | "week";
    layers: ChartLayer[];
    height?: number;
    /** Fixed y domain; otherwise from the data (0 included for columns). */
    yDomain?: [number, number];
    yTicks?: number[];
    yFormat?: (v: number) => string;
    /** Larger values drawn lower (clock times). */
    yInvert?: boolean;
    reference?: { value: number; label: string };
    tooltip: (index: number) => TooltipRow[];
    legend?: boolean;
    ariaLabel: string;
  };

  let {
    dates,
    unit,
    layers,
    height = 200,
    yDomain,
    yTicks,
    yFormat = (v: number) => String(Math.round(v)),
    yInvert = false,
    reference,
    tooltip,
    legend = true,
    ariaLabel,
  }: Props = $props();

  const M = { top: 12, right: 12, bottom: 24, left: 44 };
  let width = $state(0);
  let hover = $state<number | null>(null);
  let pointerX = $state(0);

  const n = $derived(dates.length);
  const plotW = $derived(Math.max(0, width - M.left - M.right));
  const plotH = $derived(height - M.top - M.bottom);
  const slot = $derived(n ? plotW / n : 0);
  const cx = (i: number) => M.left + slot * (i + 0.5);
  const barW = $derived(slot >= 4 ? Math.min(16, slot - 2) : Math.max(1, slot * 0.6));
  const radius = $derived(Math.min(4, barW / 2));

  // ---- y scale ----
  const allValues = $derived.by(() => {
    const out: number[] = [];
    const push = (v: number | null) => v !== null && Number.isFinite(v) && out.push(v);
    for (const l of layers) {
      if (l.kind === "stack")
        for (let i = 0; i < n; i++) push(l.series.reduce((a, s) => a + (s.values[i] ?? 0), 0) || null);
      else if (l.kind === "line") l.values.forEach(push);
      else (l.lo.forEach(push), l.hi.forEach(push));
    }
    if (reference) out.push(reference.value);
    return out;
  });
  const hasData = $derived(allValues.length > (reference ? 1 : 0));

  function niceStep(span: number, target = 4) {
    const raw = span / target;
    const pow = 10 ** Math.floor(Math.log10(raw || 1));
    const f = raw / pow;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
  }
  const domain = $derived.by((): [number, number] => {
    if (yDomain) return yDomain;
    const hasColumns = layers.some((l) => l.kind === "stack");
    let lo = Math.min(...allValues, hasColumns ? 0 : Infinity);
    let hi = Math.max(...allValues);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
    if (lo === hi) (lo -= 2, hi += 2); // whole steps around a single value
    const step = niceStep(hi - lo);
    return [hasColumns ? 0 : Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
  });
  const ticks = $derived.by(() => {
    if (yTicks) return yTicks;
    const [lo, hi] = domain;
    const step = niceStep(hi - lo);
    const out: number[] = [];
    for (let v = lo; v <= hi + step / 1e6; v += step) out.push(Number(v.toFixed(6)));
    return out;
  });
  const y = (v: number) => {
    const [lo, hi] = domain;
    const t = (v - lo) / (hi - lo || 1);
    return M.top + (yInvert ? t : 1 - t) * plotH;
  };
  const baseline = $derived(y(Math.max(domain[0], Math.min(0, domain[1]))));

  // ---- x ticks: month starts, or Mondays on short ranges ----
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const xTicks = $derived.by(() => {
    const out: { i: number; label: string }[] = [];
    if (unit === "day" && n <= 45) {
      dates.forEach((d, i) => {
        if (new Date(`${d}T00:00:00Z`).getUTCDay() === 1) out.push({ i, label: `${Number(d.slice(8))} ${months[Number(d.slice(5, 7)) - 1]}` });
      });
      return spaced(out);
    }
    const multiYear = dates.length > 0 && dates[0]!.slice(0, 4) !== dates.at(-1)!.slice(0, 4);
    let prev = "";
    dates.forEach((d, i) => {
      const m = d.slice(0, 7);
      if (m !== prev && i > 0) {
        const label = months[Number(d.slice(5, 7)) - 1]! + (multiYear && d.slice(5, 7) === "01" ? ` ${d.slice(0, 4)}` : "");
        out.push({ i, label });
      }
      prev = m;
    });
    return spaced(out);
  });

  /**
   * Drops labels that would touch another one or overflow the edges (about 6 px per character).
   * Labels carrying a year are placed first, so the year context survives on narrow charts.
   */
  function spaced(ticks: { i: number; label: string }[]) {
    const extent = (t: { i: number; label: string }) => {
      const half = (t.label.length * 6 + 4) / 2;
      return [cx(t.i) - half - 5, cx(t.i) + half + 5] as const;
    };
    const kept: { i: number; label: string }[] = [];
    const ordered = [...ticks.filter((t) => /\d{4}/.test(t.label)), ...ticks.filter((t) => !/\d{4}/.test(t.label))];
    for (const t of ordered) {
      const [l, r] = extent(t);
      if (l + 5 < M.left - 20 || r - 5 > width) continue;
      if (kept.some((k) => { const [kl, kr] = extent(k); return l < kr && r > kl; })) continue;
      kept.push(t);
    }
    return kept.sort((a, b) => a.i - b.i);
  }

  // ---- marks ----
  /** Rectangle path with rounded top (or all) corners. */
  function barPath(x: number, top: number, bottom: number, w: number, r: number, allCorners = false) {
    const h = bottom - top;
    if (h <= 0) return "";
    const rr = Math.min(r, h / (allCorners ? 2 : 1), w / 2);
    const br = allCorners ? rr : 0;
    return `M${x},${bottom - br}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + w - rr}Q${x + w},${top} ${x + w},${top + rr}V${bottom - br}${
      br ? `Q${x + w},${bottom} ${x + w - br},${bottom}H${x + br}Q${x},${bottom} ${x},${bottom - br}` : `H${x}`
    }Z`;
  }

  const GAP = 2;
  const stackMarks = $derived.by(() => {
    const out: { d: string; color: string; fade: boolean; opacity: number }[] = [];
    for (const l of layers) {
      if (l.kind !== "stack") continue;
      for (let i = 0; i < n; i++) {
        let cum = 0;
        const parts = l.series.map((s) => ({ v: s.values[i] ?? 0, color: s.color, opacity: s.opacity ?? 1 })).filter((p) => p.v > 0);
        parts.forEach((p, k) => {
          const bottom = y(cum) - (k > 0 ? GAP : 0);
          cum += p.v;
          const top = y(cum);
          const d = barPath(cx(i) - barW / 2, Math.min(top, bottom), Math.max(top, bottom), barW, k === parts.length - 1 ? radius : 0);
          if (d) out.push({ d, color: p.color, opacity: p.opacity, fade: l.fade ?? false });
        });
      }
    }
    return out;
  });

  const uid = $props.id();
  const fades = $derived([...new Set(stackMarks.filter((m) => m.fade).map((m) => m.color))]);

  const rangeMarks = $derived.by(() => {
    const out: { d: string; color: string }[] = [];
    for (const l of layers) {
      if (l.kind !== "range") continue;
      for (let i = 0; i < n; i++) {
        const [lo, hi] = [l.lo[i], l.hi[i]];
        if (lo == null || hi == null) continue;
        const [a, b] = [y(lo), y(hi)];
        const top = Math.min(a, b), bottom = Math.max(a, b, top + 2);
        out.push({ d: barPath(cx(i) - barW / 2, top, bottom, barW, radius, true), color: l.color });
      }
    }
    return out;
  });

  /** Runs of consecutive present values (gaps up to `bridge` slots are joined). */
  function runs(values: (number | null)[], bridge: number) {
    const out: number[][] = [];
    let cur: number[] = [];
    values.forEach((v, i) => {
      if (v == null) return;
      if (cur.length && i - cur.at(-1)! > bridge) (out.push(cur), (cur = []));
      cur.push(i);
    });
    if (cur.length) out.push(cur);
    return out;
  }

  const lineMarks = $derived.by(() => {
    const paths: { d: string; color: string }[] = [];
    const dots: { x: number; y: number; color: string; small: boolean }[] = [];
    for (const l of layers) {
      if (l.kind !== "line") continue;
      if (l.dots) {
        l.values.forEach((v, i) => v != null && dots.push({ x: cx(i), y: y(v), color: l.color, small: true }));
        continue;
      }
      for (const run of runs(l.values, l.bridge ?? 1)) {
        if (run.length === 1) dots.push({ x: cx(run[0]!), y: y(l.values[run[0]!]!), color: l.color, small: false });
        else paths.push({ d: run.map((i, k) => `${k ? "L" : "M"}${cx(i)},${y(l.values[i]!)}`).join(""), color: l.color });
      }
    }
    return { paths, dots };
  });

  const bandMarks = $derived.by(() => {
    const out: { d: string; color: string }[] = [];
    for (const l of layers) {
      if (l.kind !== "band") continue;
      const both = l.lo.map((v, i) => (v != null && l.hi[i] != null ? v : null));
      // Garmin's range changes slowly: short gaps (up to 3 slots) are bridged; a lone point is a thin mark.
      for (const run of runs(both, 3)) {
        const half = Math.max(barW / 4, 2);
        const xs = run.length === 1 ? [cx(run[0]!) - half, cx(run[0]!) + half] : null;
        const top = xs
          ? `M${xs[0]},${y(l.hi[run[0]!]!)}L${xs[1]},${y(l.hi[run[0]!]!)}`
          : run.map((i, k) => `${k ? "L" : "M"}${cx(i)},${y(l.hi[i]!)}`).join("");
        const bottom = xs
          ? `L${xs[1]},${y(l.lo[run[0]!]!)}L${xs[0]},${y(l.lo[run[0]!]!)}`
          : [...run].reverse().map((i) => `L${cx(i)},${y(l.lo[i]!)}`).join("");
        out.push({ d: `${top}${bottom}Z`, color: l.color });
      }
    }
    return out;
  });

  const hasLines = $derived(layers.some((l) => l.kind === "line" || l.kind === "band"));

  // ---- legend ----
  type LegendItem = { label: string; color: string; key: "line" | "rect"; wash: boolean };
  const legendItems = $derived(
    layers.flatMap((l): LegendItem[] =>
      l.kind === "stack"
        ? l.series.map((s) => ({ label: s.label, color: s.color, key: "rect", wash: false }))
        : [{ label: l.label, color: l.color, key: l.kind === "line" ? "line" : "rect", wash: l.kind === "band" }],
    ),
  );

  // ---- hover ----
  const title = (i: number) =>
    unit === "week" ? `Week of ${formatShortDay(dates[i]!, new Date(), false)}` : formatShortDay(dates[i]!);

  function onMove(e: PointerEvent) {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
    pointerX = e.clientX - rect.left;
    const i = Math.floor((pointerX - M.left) / slot);
    hover = i >= 0 && i < n ? i : null;
  }
  function onKey(e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    hover = Math.min(n - 1, Math.max(0, (hover ?? n - 1) + (e.key === "ArrowRight" ? 1 : -1)));
    pointerX = cx(hover);
  }
  const rows = $derived(hover === null ? [] : tooltip(hover));
  const tipLeft = $derived(pointerX > width - 200 ? pointerX - 188 : pointerX + 14);
</script>

<div class="relative w-full" bind:clientWidth={width}>
  {#if width > 0}
    <!-- Focusable so the arrow keys can read each value, like hover does. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <svg
      {width}
      {height}
      role="application"
      aria-roledescription="chart"
      aria-label="{ariaLabel}. Use the left and right arrow keys to read each value."
      tabindex="0"
      class="block outline-none"
      onpointermove={onMove}
      onpointerleave={() => (hover = null)}
      onkeydown={onKey}
      onfocus={() => (hover ??= n - 1)}
      onblur={() => (hover = null)}
    >
      <!-- grid + y labels -->
      {#each ticks as t (t)}
        <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={COLORS.grid} stroke-width="1" shape-rendering="crispEdges" />
        <text x={M.left - 8} y={y(t)} dy="0.32em" text-anchor="end" font-size="10.5" fill={COLORS.faint} style="font-variant-numeric: tabular-nums">
          {yFormat(t)}
        </text>
      {/each}
      {#if layers.some((l) => l.kind === "stack")}
        <line x1={M.left} x2={width - M.right} y1={baseline} y2={baseline} stroke={COLORS.axis} stroke-width="1" shape-rendering="crispEdges" />
      {/if}
      <!-- x labels -->
      {#each xTicks as t (t.i)}
        <text x={cx(t.i)} y={height - 6} text-anchor="middle" font-size="10.5" fill={COLORS.faint}>{t.label}</text>
      {/each}

      <!-- hovered slot -->
      {#if hover !== null && !hasLines}
        <rect x={M.left + slot * hover} y={M.top} width={slot} height={plotH} fill="#ffffff" opacity="0.04" />
      {/if}

      {#each fades as color (color)}
        <linearGradient id="{uid}-{color.slice(1)}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={M.top} y2={baseline}>
          <stop offset="0" stop-color={color} /><stop offset="1" stop-color={color} stop-opacity="0.3" />
        </linearGradient>
      {/each}
      <!-- A new period draws its marks again: columns grow from the baseline, the rest unrolls with time. -->
      {#key `${dates[0]} ${n}`}
        <g class="animate-reveal">
          {#each bandMarks as m, k (k)}<path d={m.d} fill={m.color} opacity="0.12" />{/each}
        </g>
        <g class="animate-grow-y" style="transform-origin: 0 {baseline}px">
          {#each stackMarks as m, k (k)}<path d={m.d} fill={m.fade ? `url(#${uid}-${m.color.slice(1)})` : m.color} opacity={m.opacity} />{/each}
        </g>
        <g class="animate-reveal">
          {#each rangeMarks as m, k (k)}<path d={m.d} fill={m.color} />{/each}
          {#each lineMarks.paths as m, k (k)}
            <path d={m.d} fill="none" stroke={m.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          {/each}
          {#each lineMarks.dots as d, k (k)}
            <circle cx={d.x} cy={d.y} r={d.small ? 2.5 : 4} fill={d.color} stroke={d.small ? "none" : COLORS.surface} stroke-width="2" opacity={d.small ? 0.55 : 1} />
          {/each}
        </g>
      {/key}
      {#if reference}
        <line x1={M.left} x2={width - M.right} y1={y(reference.value)} y2={y(reference.value)} stroke={COLORS.muted} stroke-width="1.5" stroke-dasharray="6 4" />
        <text x={width - M.right} y={y(reference.value) - 6} text-anchor="end" font-size="10.5" fill={COLORS.muted}>{reference.label}</text>
      {/if}

      {#if hover !== null && hasLines}
        <line x1={cx(hover)} x2={cx(hover)} y1={M.top} y2={M.top + plotH} stroke={COLORS.muted} stroke-width="1" opacity="0.5" />
        {#each layers as l, k (k)}
          {#if l.kind === "line" && l.values[hover] != null}
            <circle cx={cx(hover)} cy={y(l.values[hover]!)} r="4" fill={l.color} stroke={COLORS.surface} stroke-width="2" />
          {/if}
        {/each}
      {/if}
    </svg>

    {#if !hasData}
      <p class="pointer-events-none absolute inset-0 flex items-center justify-center pb-6 text-sm text-faint">No data in this range</p>
    {/if}

    {#if hover !== null}
      <div
        class="pointer-events-none absolute top-2 z-10 w-[176px] animate-fade glass rounded-xl px-3.5 py-2.5"
        style="left: {tipLeft}px"
      >
        <p class="mb-1.5 text-[11px] text-muted">{title(hover)}</p>
        {#if rows.length}
          {#each rows as r (r.label)}
            <div class="flex items-center gap-2 py-0.5">
              {#if r.color}
                {#if r.key === "rect"}
                  <span class="size-2 shrink-0 rounded-[2px]" style="background: {r.color}"></span>
                {:else}
                  <span class="h-0.5 w-2.5 shrink-0 rounded-full" style="background: {r.color}"></span>
                {/if}
              {/if}
              <span class="text-[13px] font-semibold text-ink">{r.value}</span>
              <span class="truncate text-[11px] text-muted">{r.label}</span>
            </div>
          {/each}
        {:else}
          <p class="text-[12px] text-faint">No data</p>
        {/if}
      </div>
    {/if}
  {/if}

  {#if legend && legendItems.length > 1}
    <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-11">
      {#each legendItems as item (item.label)}
        <span class="flex items-center gap-1.5 text-[11px] text-muted">
          {#if item.key === "line"}
            <span class="h-0.5 w-3 rounded-full" style="background: {item.color}"></span>
          {:else}
            <span class="size-2.5 rounded-[3px]" style="background: {item.color}; opacity: {item.wash ? 0.35 : 1}"></span>
          {/if}
          {item.label}
        </span>
      {/each}
    </div>
  {/if}
</div>
