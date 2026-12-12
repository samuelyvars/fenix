<!--
  Time in easy / moderate / hard heart rate, as one bar with a 2 px gap between segments,
  each segment named with its share and time (identity never rests on color alone).
-->
<script lang="ts">
  import { INTENSITY } from "$lib/charts/palette";
  import { formatDuration } from "$lib/format";

  let { easy, moderate, hard }: { easy: number; moderate: number; hard: number } = $props();
  const total = $derived(easy + moderate + hard);
  const parts = $derived(INTENSITY.map((z) => ({ ...z, s: { easy, moderate, hard }[z.key] })).filter((p) => p.s > 0));
</script>

{#if total > 0}
  <div class="flex h-2 w-full animate-grow-x gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.s / total) * 100)} %`).join(", ")}>
    {#each parts as p (p.key)}
      <div class="transition-[width] duration-500 ease-soft" style="width: {(p.s / total) * 100}%; background: {p.color}"></div>
    {/each}
  </div>
  <div class="mt-3 grid grid-cols-3 gap-3">
    {#each INTENSITY as z (z.key)}
      {@const s = { easy, moderate, hard }[z.key]}
      <div>
        <p class="flex items-center gap-1.5 text-[11px] text-muted">
          <span class="size-2 rounded-[2px]" style="background: {z.color}"></span>{z.label}
        </p>
        <p class="pl-3.5 text-[10px] text-faint">{z.zones}</p>
        <p class="figures mt-1 text-lg">{Math.round((s / total) * 100)} %<span class="ml-1.5 text-xs font-normal text-faint">{formatDuration(s)}</span></p>
      </div>
    {/each}
  </div>
{:else}
  <p class="text-sm text-muted">No heart rate data.</p>
{/if}
