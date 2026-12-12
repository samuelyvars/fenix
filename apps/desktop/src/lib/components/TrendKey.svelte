<!-- What the arrows of MetricRow mean. `neutral`: more or less, neither being better (training volume). -->
<script lang="ts">
  let { neutral = false }: { neutral?: boolean } = $props();
</script>

<p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-black/50 px-3.5 py-2 text-xs text-muted">
  {#if neutral}
    <span><span class="text-[9px] text-strain">▲▼</span> more or less than your usual training day</span>
  {:else}
    <span><span class="text-[9px] text-accent">▲▼</span> better</span>
    <span><span class="text-[9px] text-[#ff9f2e]">▲▼</span> worse</span>
    <span><span class="text-[9px] text-faint">●</span> usual, over 30 days</span>
  {/if}
</p>
