<!-- Time spent in each zone (heart rate, power, speed): one bar per zone, the highest zone first. -->
<script lang="ts">
  import { COLORS } from "$lib/charts/palette";
  import { formatHms } from "$lib/format";

  let { zones }: { zones: { label: string; range?: string; secs: number }[] } = $props();
  const total = $derived(zones.reduce((s, z) => s + z.secs, 0) || 1);
  const max = $derived(Math.max(...zones.map((z) => z.secs)) || 1);
</script>

<div class="flex flex-col gap-2.5">
  {#each zones.toReversed() as z (z.label)}
    <div class="grid grid-cols-[96px_1fr_92px] items-center gap-3 text-xs">
      <span class="text-muted">{z.label}{#if z.range}<span class="block text-[10.5px] text-faint tabular-nums">{z.range}</span>{/if}</span>
      <div class="h-1.5 animate-grow-x rounded-full" style="width: {Math.max((z.secs / max) * 100, 0.5)}%; background: {COLORS.strain}; opacity: {z.secs ? 1 : 0.25}"></div>
      <span class="text-right tabular-nums"><span class="text-ink">{formatHms(z.secs)}</span> <span class="text-faint">{Math.round((z.secs / total) * 100)}%</span></span>
    </div>
  {/each}
</div>
