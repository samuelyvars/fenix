<!-- Personalized messages and the status of expected advice. -->
<script lang="ts">
  import type { Message } from "@fenix/core";
  import AiMark from "./AiMark.svelte";
  import InsightNotice from "./InsightNotice.svelte";
  import { messageNotice } from "$lib/insights.svelte";
  let { items, expected = true }: { items: (Message | null | undefined)[]; expected?: boolean } = $props();
  const shown = $derived(items.filter((m): m is Message => !!m));
  const missing = $derived(shown.length < items.length);
  const notice = $derived(expected ? messageNotice(missing) : null);
</script>

{#if shown.length || notice}
  <section class="panel px-7 py-6">
    {#if shown.length}
      <div class="grid gap-x-10 gap-y-5 {shown.length > 1 ? 'md:grid-cols-2' : ''}">
        {#each shown as t, i (i)}
          <div>
            <h2 class="flex items-center gap-2 text-[17px] leading-snug font-semibold">
              {t.title}
              <span title="AI-generated from your data" aria-label="AI-generated"><AiMark size={14} provider={t.provider} /></span>
            </h2>
            <p class="mt-1 max-w-[76ch] text-sm text-pretty leading-relaxed text-muted">{t.text}</p>
          </div>
        {/each}
      </div>
    {/if}
    {#if notice}<div class={shown.length ? 'mt-3' : ''}><InsightNotice {missing} /></div>{/if}
  </section>
{/if}
