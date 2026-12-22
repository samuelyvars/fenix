<!-- One health marker: the last 7 days against the runner's normal range, and its course over the period. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { MARKERS, type HealthMarker } from "@fenix/core";
  import TimeChart from "$lib/charts/TimeChart.svelte";
  import { COLORS } from "$lib/charts/palette";
  import { formatShortDay } from "$lib/format";
  import RangeBar from "../RangeBar.svelte";
  import { MARKER_FORMAT, STATUS_WORD, toneClass } from "./markers";

  /** `children`: more about the marker, under its chart (the stress levels), so the charts of a row line up. */
  let { marker: m, dates, children }: { marker: HealthMarker; dates: string[]; children?: Snippet } = $props();
  const info = $derived(MARKERS[m.id]);
  const fmt = $derived(MARKER_FORMAT[m.id]);
  const color = $derived(m.tone === "good" ? COLORS.high : m.tone === "bad" ? COLORS.medium : COLORS.vital);
  const lo = $derived(dates.map(() => m.range?.low ?? null));
  const hi = $derived(dates.map(() => m.range?.high ?? null));
  const readings = $derived(m.daily.filter((v) => v != null).length);
</script>

<section class="panel flex flex-col p-6">
  <div class="flex items-center justify-between gap-3">
    <h2 class="eyebrow">{info.label}</h2>
    {#if m.status}
      <span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold {toneClass(m)}">{STATUS_WORD[m.status]}</span>
    {/if}
  </div>
  <p class="figures mt-3 text-[30px] leading-none {m.recent == null ? 'text-faint' : ''}">
    {m.recent == null ? "N/A" : fmt(m.recent)}{#if info.unit && m.recent != null && m.id !== "asleep"}<span class="ml-1 font-sans text-xs font-medium text-faint">{info.unit}</span>{/if}
  </p>
  <p class="mt-1 text-xs text-faint">
    {m.recent == null ? "No reading in the last 7 days" : m.recentCount === 7 ? "7-day average" : `Average of ${m.recentCount} reading${m.recentCount > 1 ? "s" : ""} this week`}
  </p>
  {#if m.range && m.recent != null}
    <RangeBar class="mt-4" value={m.recent} low={m.range.low} high={m.range.high} tone={m.tone} format={fmt} />
  {/if}
  <p class="mt-2 text-xs text-faint">
    {#if m.range}Usual {fmt(m.range.low)} to {fmt(m.range.high)}, from your last {m.range.count} readings{:else}Not enough readings yet for a usual range{/if}
  </p>
  <div class="pt-4">
    {#if readings}
      <TimeChart
        {dates}
        unit="day"
        height={120}
        legend={false}
        yFormat={fmt}
        ariaLabel="{info.label}: daily readings and their 7-day average, over the usual range"
        layers={[
          ...(m.range ? [{ kind: "band" as const, label: "Usual range", color: COLORS.muted, lo, hi }] : []),
          { kind: "line" as const, label: "Daily", color: COLORS.vital, values: m.daily, dots: true },
          { kind: "line" as const, label: "7-day average", color, values: m.smooth, bridge: 3 },
        ]}
        tooltip={(i) =>
          [
            m.daily[i] != null && { label: formatShortDay(dates[i]!), value: fmt(m.daily[i]!), color: COLORS.vital },
            m.smooth[i] != null && { label: "7-day average", value: fmt(m.smooth[i]!), color },
          ].filter((x) => !!x)}
      />
    {:else}
      <p class="py-8 text-center text-xs text-faint">No reading in this period.</p>
    {/if}
  </div>
  {@render children?.()}
</section>
