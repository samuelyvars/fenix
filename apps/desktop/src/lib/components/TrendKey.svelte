<!-- What the range bars of MetricRow mean. `neutral`: training volume, where neither way is better. -->
<script lang="ts">
  let { neutral = false }: { neutral?: boolean } = $props();
</script>

<p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
  <span class="inline-flex items-center gap-1.5" title="Where 8 readings out of 10 fall"><span class="inline-block h-1.5 w-5 rounded-full bg-white/25"></span>{neutral ? "your usual training day" : "your usual"}</span>
  {#if !neutral}
    <span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-full bg-good"></span>better</span>
    <span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-full bg-warn"></span>worse</span>
  {/if}
</p>
