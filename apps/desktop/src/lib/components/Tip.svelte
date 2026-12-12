<!-- What to do with the numbers: the only outlined card, one per screen. -->
<script lang="ts">
  let { items }: { items: { title: string; text: string }[] } = $props();
</script>

{#if items.length}
  <section class="tip relative grid gap-x-10 gap-y-4 rounded-2xl bg-black/60 px-6 py-5 {items.length > 1 ? 'md:grid-cols-2' : ''}">
    {#each items as t (t.title)}
      <div>
        <h2 class="text-[16px] leading-snug font-semibold">{t.title}</h2>
        <p class="mt-1 max-w-[76ch] text-sm leading-relaxed text-muted">{t.text}</p>
      </div>
    {/each}
  </section>
{/if}

<style>
  .tip::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    padding: 1.5px;
    background: linear-gradient(90deg, var(--color-sleep), var(--color-strain) 55%, var(--color-accent));
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    pointer-events: none;
  }
</style>
