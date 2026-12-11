<script lang="ts">
  import type { Snippet } from "svelte";
  let { title, subtitle, children }: { title: string; subtitle?: string; children?: Snippet } = $props();
</script>

<header class="mb-8 flex items-end justify-between gap-6">
  <div>
    {#if subtitle}<p class="eyebrow mb-2">{subtitle}</p>{/if}
    <h1 class="text-[28px] leading-none font-semibold tracking-tight">{title}</h1>
  </div>
  {@render children?.()}
</header>
