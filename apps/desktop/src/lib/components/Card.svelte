<script lang="ts">
  import type { Snippet } from "svelte";
  type Props = { title?: string; /** Short text on the right of the title. */ aside?: string; class?: string; children: Snippet };
  let { title, aside, class: klass = "", children }: Props = $props();
</script>

<section class="panel p-7 {klass}">
  {#if title}
    <div class="mb-5 flex items-baseline justify-between gap-4">
      <h2 class="eyebrow">{title}</h2>
      {#if aside}<p class="truncate text-xs text-faint">{aside}</p>{/if}
    </div>
  {/if}
  {@render children()}
</section>
