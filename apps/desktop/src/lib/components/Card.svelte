<script lang="ts">
  import type { Snippet } from "svelte";
  let { title, class: klass = "", children }: { title?: string; class?: string; children: Snippet } = $props();
</script>

<section class="rounded-2xl border border-line bg-surface p-6 {klass}">
  {#if title}<h2 class="eyebrow mb-4">{title}</h2>{/if}
  {@render children()}
</section>
