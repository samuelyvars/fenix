<script lang="ts">
  import { NAV } from "$lib/nav";
  import PageHeader from "./PageHeader.svelte";
  import Card from "./Card.svelte";

  let { href, subtitle }: { href: string; subtitle?: string } = $props();
  const item = $derived(NAV.find((n) => n.href === href)!);
</script>

<PageHeader title={item.label} {subtitle}>
  <span class="rounded-full border border-line px-3 py-1 text-xs text-muted">Coming in step {item.step}</span>
</PageHeader>

<div class="grid grid-cols-3 gap-4">
  {#each [0, 1, 2] as i (i)}
    <div class="flex aspect-[4/3] items-center justify-center rounded-2xl border border-dashed border-line">
      <div class="size-24 rounded-full border-[6px] border-surface-2"></div>
    </div>
  {/each}
</div>

<Card title="What will be here" class="mt-4">
  <ul class="space-y-2 text-[15px] text-muted">
    {#each item.upcoming as line (line)}
      <li class="flex gap-3"><span class="mt-2 size-1.5 shrink-0 rounded-full bg-faint"></span>{line}</li>
    {/each}
  </ul>
</Card>
