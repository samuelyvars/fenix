<!-- Heart rate through one day, every 2 minutes while the watch was worn; activities shaded behind. -->
<script lang="ts">
  import { HR_GAP_MS, type Activity, type HeartRateDay } from "@fenix/core";
  import { COLORS } from "./palette";

  let { day, activities = [], restingHr = null, height = 200 }: { day: HeartRateDay; activities?: Activity[]; restingHr?: number | null; height?: number } = $props();

  const M = { top: 12, right: 18, bottom: 24, left: 44 };
  const HOURS = [0, 6, 12, 18, 24];
  let width = $state(0);
  let hover = $state<number | null>(null);

  const midnight = $derived(new Date(`${day.date}T00:00:00`).getTime());
  const hourOf = (at: number) => Math.min(24, Math.max(0, (at - midnight) / 3_600_000));
  const values = $derived(day.samples.map((s) => s[1]));
  const lo = $derived(Math.floor((Math.min(...values, restingHr ?? Infinity) - 10) / 20) * 20);
  const hi = $derived(Math.ceil((Math.max(...values) + 10) / 20) * 20);
  const ticks = $derived.by(() => {
    const step = hi - lo > 100 ? 40 : 20;
    const out: number[] = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t);
    return out;
  });

  const plotW = $derived(Math.max(0, width - M.left - M.right));
  const sx = (hour: number) => M.left + (hour / 24) * plotW;
  const sy = (bpm: number) => M.top + (1 - (bpm - lo) / (hi - lo)) * (height - M.top - M.bottom);

  const line = $derived(
    day.samples
      .map(([at, bpm], i) => `${i && at - day.samples[i - 1]![0] <= HR_GAP_MS ? "L" : "M"}${sx(hourOf(at)).toFixed(1)},${sy(bpm).toFixed(1)}`)
      .join(""),
  );
  const bands = $derived(
    activities.map((a) => {
      const start = Date.parse(a.startAt);
      return { x: sx(hourOf(start)), w: Math.max(2, sx(hourOf(start + (a.durationS ?? 0) * 1000)) - sx(hourOf(start))), name: a.name };
    }),
  );

  const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const shown = $derived(hover === null ? undefined : day.samples[hover]);

  function onMove(e: PointerEvent) {
    const x = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < day.samples.length; i++) if (Math.abs(sx(hourOf(day.samples[i]![0])) - x) < Math.abs(sx(hourOf(day.samples[best]![0])) - x)) best = i;
    hover = best;
  }
</script>

<!-- The reading under the pointer; the line keeps its height so the chart does not move. -->
<p class="mb-1 h-4 text-right text-xs text-muted tabular-nums">{shown ? `${shown[1]} bpm at ${clock(shown[0])}` : ""}</p>
<div class="w-full" bind:clientWidth={width}>
  {#if width > 0}
    <svg {width} {height} role="img" aria-label="Heart rate on {day.date}, from {day.minHr ?? lo} to {day.maxHr ?? hi} bpm" class="block" onpointermove={onMove} onpointerleave={() => (hover = null)}>
      {#each bands as b, i (i)}
        <rect x={b.x} y={M.top} width={b.w} height={height - M.top - M.bottom} fill={COLORS.strain} opacity="0.1" rx="2"><title>{b.name}</title></rect>
      {/each}
      {#each ticks as t (t)}
        <line x1={M.left} x2={width - M.right} y1={sy(t)} y2={sy(t)} stroke={COLORS.grid} shape-rendering="crispEdges" />
        <text x={M.left - 8} y={sy(t)} dy="0.32em" text-anchor="end" font-size="10.5" fill={COLORS.faint} style="font-variant-numeric: tabular-nums">{t}</text>
      {/each}
      {#each HOURS as h (h)}
        <text x={sx(h)} y={height - 7} text-anchor="middle" font-size="10.5" fill={COLORS.faint}>{String(h).padStart(2, "0")}:00</text>
      {/each}
      {#if restingHr != null}
        <line x1={M.left} x2={width - M.right} y1={sy(restingHr)} y2={sy(restingHr)} stroke={COLORS.muted} stroke-dasharray="3 4" opacity="0.7" />
        <text x={width - M.right} y={sy(restingHr) - 5} text-anchor="end" font-size="10.5" fill={COLORS.muted}>Resting {Math.round(restingHr)}</text>
      {/if}
      {#key day.date}
        <g class="animate-reveal">
          <path d={line} fill="none" stroke={COLORS.vital} stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" />
        </g>
      {/key}
      {#if shown}
        <line x1={sx(hourOf(shown[0]))} x2={sx(hourOf(shown[0]))} y1={M.top} y2={height - M.bottom} stroke={COLORS.muted} opacity="0.5" />
        <circle cx={sx(hourOf(shown[0]))} cy={sy(shown[1])} r="4" fill={COLORS.vital} stroke={COLORS.surface} stroke-width="2" />
      {/if}
    </svg>
  {/if}
</div>
