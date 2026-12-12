<!-- What the arrows of MetricRow mean. `neutral`: more or less, neither being better (training volume). -->
<script lang="ts">
  let { neutral = false }: { neutral?: boolean } = $props();
</script>

<p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
  {#if neutral}
    <span><span class="text-[8px] text-muted">▲▼</span> more or less than your usual training day</span>
  {:else}
    <span><span class="text-[8px] text-good">▲▼</span> better</span>
    <span><span class="text-[8px] text-warn">▲▼</span> worse</span>
    <span><span class="text-[8px] text-faint">●</span> usual, over 30 days</span>
  {/if}
</p>
