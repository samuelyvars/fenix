<!-- Thin segmented bar (one whole split into parts): 8 px, fully rounded ends, legend below. -->
<script lang="ts">
  let { parts, format }: { parts: { label: string; color: string; value: number }[]; format: (v: number) => string } = $props();
  const total = $derived(parts.reduce((a, p) => a + p.value, 0));
  const visible = $derived(parts.filter((p) => p.value > 0));
</script>

<div class="flex h-2 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(", ")}>
  {#each visible as p (p.label)}
    <div class="h-full first:rounded-l-full last:rounded-r-full" style="width: {(p.value / total) * 100}%; background: {p.color}" title="{p.label}: {format(p.value)}"></div>
  {/each}
</div>
<div class="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
  {#each parts as p (p.label)}
    <span class="flex items-center gap-1.5 text-[11px] text-muted">
      <span class="size-2 rounded-[2px]" style="background: {p.color}"></span>
      {p.label}
      <span class="text-ink">{format(p.value)}</span>
    </span>
  {/each}
</div>
