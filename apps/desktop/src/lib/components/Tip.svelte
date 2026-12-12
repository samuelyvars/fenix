<!-- What to do with the numbers, in plain words. -->
<script lang="ts">
  let { items }: { items: { title: string; text: string }[] } = $props();
</script>

{#if items.length}
  <section class="panel grid gap-x-7 gap-y-5 px-7 py-6 {items.length > 1 ? 'md:grid-cols-2' : ''}">
    {#each items as t, i (t.title)}
      <div class={i ? "md:border-l md:border-line md:pl-7" : ""}>
        <h2 class="text-[17px] leading-snug font-semibold">{t.title}</h2>
        <p class="mt-1 max-w-[76ch] text-sm text-pretty leading-relaxed text-muted">{t.text}</p>
      </div>
    {/each}
  </section>
{/if}
