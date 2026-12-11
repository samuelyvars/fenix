<!-- Period presets, in one row above the charts they scope. -->
<script lang="ts">
  import { RANGES, type RangeId } from "$lib/health.svelte";
  let { value = $bindable() }: { value: RangeId } = $props();
</script>

<div class="flex gap-1 rounded-lg border border-line bg-surface p-1" role="radiogroup" aria-label="Period">
  {#each RANGES as r (r.id)}
    <button
      role="radio"
      aria-checked={value === r.id}
      class="rounded-md px-3 py-1 text-xs font-medium {value === r.id ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink'}"
      onclick={() => (value = r.id)}
    >
      {r.label}
    </button>
  {/each}
</div>
