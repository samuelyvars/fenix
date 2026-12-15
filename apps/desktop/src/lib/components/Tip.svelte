<!-- Messages Claude wrote from the runner's data (packages/core/src/insights); nothing shows where it has not. -->
<script lang="ts">
  import type { Message } from "@fenix/core";
  import ClaudeMark from "./ClaudeMark.svelte";
  let { items }: { items: (Message | null | undefined)[] } = $props();
  const shown = $derived(items.filter((m): m is Message => !!m));
</script>

{#if shown.length}
  <section class="panel grid gap-x-7 gap-y-5 px-7 py-6 {shown.length > 1 ? 'md:grid-cols-2' : ''}">
    {#each shown as t, i (t.title)}
      <div class={i ? "md:border-l md:border-line md:pl-7" : ""}>
        <h2 class="flex items-center gap-2 text-[17px] leading-snug font-semibold">
          {t.title}
          <span title="Written by Claude from your data" aria-label="Written by Claude"><ClaudeMark size={14} /></span>
        </h2>
        <p class="mt-1 max-w-[76ch] text-sm text-pretty leading-relaxed text-muted">{t.text}</p>
      </div>
    {/each}
  </section>
{/if}
