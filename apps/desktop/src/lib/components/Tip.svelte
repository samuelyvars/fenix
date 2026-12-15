<!-- What to do with the numbers, in plain words: written by Claude when it has, by the app's rules otherwise. -->
<script lang="ts">
  import ClaudeMark from "./ClaudeMark.svelte";
  let { items }: { items: { title: string; text: string; ai?: boolean }[] } = $props();
</script>

{#if items.length}
  <section class="panel grid gap-x-7 gap-y-5 px-7 py-6 {items.length > 1 ? 'md:grid-cols-2' : ''}">
    {#each items as t, i (t.title)}
      <div class={i ? "md:border-l md:border-line md:pl-7" : ""}>
        <h2 class="flex items-center gap-2 text-[17px] leading-snug font-semibold">
          {t.title}
          {#if t.ai}<span title="Written by Claude from your data" aria-label="Written by Claude"><ClaudeMark size={14} /></span>{/if}
        </h2>
        <p class="mt-1 max-w-[76ch] text-sm text-pretty leading-relaxed text-muted">{t.text}</p>
      </div>
    {/each}
  </section>
{/if}
