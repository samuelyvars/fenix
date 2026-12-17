<!--
  Time in easy / moderate / hard heart rate: one row per intensity, like the sleep stages,
  each bar the share of the total. A tick on the easy row marks the usual 80 % of endurance plans.
-->
<script lang="ts">
  import { COLORS, INTENSITY } from "$lib/charts/palette";
  import { formatDuration } from "$lib/format";

  const EASY_TARGET = 80;

  let { easy, moderate, hard }: { easy: number; moderate: number; hard: number } = $props();
  const total = $derived(easy + moderate + hard);
  const rows = $derived(INTENSITY.map((z) => ({ ...z, s: { easy, moderate, hard }[z.key] })));
</script>

{#if total > 0}
  <div class="flex flex-col gap-3">
    {#each rows as r (r.key)}
      {@const pct = Math.round((r.s / total) * 100)}
      <div class="grid grid-cols-[100px_1fr_42px] items-center gap-4">
        <div class="leading-tight">
          <p class="text-sm font-semibold">{r.label}</p>
          <p class="text-[11px] whitespace-nowrap text-faint">{formatDuration(r.s)} · {r.zones}</p>
        </div>
        <div class="relative h-2 rounded-full bg-white/10" role="img" aria-label="{r.label}: {pct} %, {formatDuration(r.s)}">
          <span class="block h-full animate-grow-x rounded-full transition-[width] duration-500 ease-soft" style:width="{pct}%" style:background={COLORS.strain}></span>
          {#if r.key === "easy"}
            <span class="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-white/50" style:left="{EASY_TARGET}%" title="{EASY_TARGET} %: the usual share of easy time"></span>
          {/if}
        </div>
        <p class="figures text-right text-[17px]">{pct}<span class="ml-0.5 text-xs text-faint">%</span></p>
      </div>
    {/each}
  </div>
  <p class="mt-4 flex items-center gap-2 text-xs text-faint">
    <span class="h-3 w-0.5 rounded-full bg-white/50"></span>{EASY_TARGET} % easy: what endurance plans usually aim for
  </p>
{:else}
  <p class="text-sm text-muted">No heart rate data.</p>
{/if}
