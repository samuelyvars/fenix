<!-- Body Battery through one day: Garmin's turning points, joined by straight lines, with arrows to change day. -->
<script lang="ts">
  import type { BodyBatteryDay } from "@fenix/core";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { formatShortDay } from "$lib/format";
  import { COLORS } from "./palette";

  /** Days with at least one level, oldest first. */
  let { days, height = 176 }: { days: BodyBatteryDay[]; height?: number } = $props();

  /** How many days back from the latest; goes back to 0 when the period changes. */
  let back = $state(0);
  $effect(() => {
    void days;
    back = 0;
  });
  const day = $derived(days.at(-1 - back));

  const M = { top: 12, right: 18, bottom: 24, left: 44 };
  const HOURS = [0, 6, 12, 18, 24];
  let width = $state(0);
  let hover = $state<number | null>(null);
  const plotW = $derived(Math.max(0, width - M.left - M.right));
  const sx = (hour: number) => M.left + (hour / 24) * plotW;
  const sy = (level: number) => M.top + (1 - level / 100) * (height - M.top - M.bottom);

  const points = $derived.by(() => {
    if (!day) return [];
    const midnight = new Date(`${day.date}T00:00:00`).getTime();
    return day.samples.map(([at, level]) => ({
      level,
      hour: Math.min(24, Math.max(0, (at - midnight) / 3_600_000)),
      clock: new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    }));
  });
  const line = $derived(points.map((p, i) => `${i ? "L" : "M"}${sx(p.hour).toFixed(1)},${sy(p.level).toFixed(1)}`).join(""));
  const shown = $derived(hover === null ? undefined : points[hover]);
  const summary = $derived(points.length ? `${points[0]!.level} at ${points[0]!.clock} → ${points.at(-1)!.level} at ${points.at(-1)!.clock}` : "");

  function onMove(e: PointerEvent) {
    const x = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left;
    hover = points.reduce((best, p, i) => (Math.abs(sx(p.hour) - x) < Math.abs(sx(points[best]!.hour) - x) ? i : best), 0);
  }
</script>

{#if day}
  <div class="mb-1 flex items-center gap-1 text-xs">
    <button class="rounded-md p-1 text-muted hover:text-ink disabled:opacity-30" aria-label="Previous day" disabled={back >= days.length - 1} onclick={() => ((back += 1), (hover = null))}>
      <ChevronLeft size={14} />
    </button>
    <span class="min-w-[84px] text-center font-medium">{formatShortDay(day.date)}</span>
    <button class="rounded-md p-1 text-muted hover:text-ink disabled:opacity-30" aria-label="Next day" disabled={back === 0} onclick={() => ((back -= 1), (hover = null))}>
      <ChevronRight size={14} />
    </button>
    <span class="ml-auto text-muted tabular-nums">{shown ? `${shown.level} at ${shown.clock}` : summary}</span>
  </div>
  <div class="w-full" bind:clientWidth={width}>
    {#if width > 0}
      <svg {width} {height} role="img" aria-label="Body Battery on {formatShortDay(day.date)}: {summary}" class="block" onpointermove={onMove} onpointerleave={() => (hover = null)}>
        {#each [0, 25, 50, 75, 100] as t (t)}
          <line x1={M.left} x2={width - M.right} y1={sy(t)} y2={sy(t)} stroke={COLORS.grid} shape-rendering="crispEdges" />
          <text x={M.left - 8} y={sy(t)} dy="0.32em" text-anchor="end" font-size="10.5" fill={COLORS.faint} style="font-variant-numeric: tabular-nums">{t}</text>
        {/each}
        {#each HOURS as h (h)}
          <text x={sx(h)} y={height - 7} text-anchor="middle" font-size="10.5" fill={COLORS.faint}>{String(h).padStart(2, "0")}:00</text>
        {/each}
        {#if points.length > 1}
          <path d="{line}L{sx(points.at(-1)!.hour)},{sy(0)}L{sx(points[0]!.hour)},{sy(0)}Z" fill={COLORS.accent} opacity="0.1" />
          <path d={line} fill="none" stroke={COLORS.accent} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        {/if}
        {#if shown}<line x1={sx(shown.hour)} x2={sx(shown.hour)} y1={M.top} y2={sy(0)} stroke={COLORS.muted} opacity="0.5" />{/if}
        {#each points as p, i (i)}
          <circle cx={sx(p.hour)} cy={sy(p.level)} r={hover === i ? 5 : 4} fill={COLORS.accent} stroke={COLORS.surface} stroke-width="2" />
        {/each}
      </svg>
    {/if}
  </div>
  <p class="mt-3 text-xs text-faint">Garmin only gives the points where the trend changes; straight lines join them. Nothing is drawn while the watch was off.</p>
{:else}
  <p class="text-sm text-muted">No level through the day in this period. Garmin gives them since August 2026, for days the watch was worn.</p>
{/if}
