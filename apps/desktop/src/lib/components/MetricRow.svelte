<!-- One measure of the day: icon, name, where it sits in the runner's normal range, and value. -->
<script lang="ts">
  import type { Trend } from "@fenix/core";
  import type { LucideIcon } from "@lucide/svelte";
  import RangeBar from "./RangeBar.svelte";

  type Props = {
    icon: LucideIcon;
    label: string;
    value: string;
    unit?: string;
    detail?: string;
    trend?: Trend | null;
    /** Formats the range in the trend's own unit (seconds, %…). */
    format?: (v: number) => string;
  };
  let { icon: RowIcon, label, value, unit, detail, trend = null, format }: Props = $props();
  const missing = $derived(value === "N/A");
</script>

<div class="flex items-center gap-3.5 border-t border-line py-3.5 first:border-0">
  <RowIcon size={18} strokeWidth={1.7} class="shrink-0 text-faint" />
  <div class="min-w-0 flex-1">
    <p class="text-sm {missing ? 'text-muted' : ''}">{label}</p>
    {#if detail}<p class="mt-0.5 truncate text-xs text-faint" title={detail}>{detail}</p>{/if}
  </div>
  <div class="w-20 shrink-0">
    {#if trend}<RangeBar value={trend.value} low={trend.low} high={trend.high} tone={trend.tone} {format} />{/if}
  </div>
  <p class="figures min-w-[5.5rem] shrink-0 text-right whitespace-nowrap leading-none {missing ? 'text-sm text-faint' : 'text-[21px]'}">{value}{#if unit && !missing}<span class="ml-1 font-sans text-xs font-medium text-faint">{unit}</span>{/if}</p>
</div>
