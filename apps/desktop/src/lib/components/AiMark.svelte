<!-- OpenAI's official light Blossom asset (openai.com/brand). The file includes clear space. -->
<script lang="ts">
  import type { AiProvider } from "@fenix/core";
  import ClaudeMark from "./ClaudeMark.svelte";
  import blossom from "$lib/assets/openai-blossom.svg";
  let { size = 14, provider = "openai" }: { size?: number; provider?: AiProvider } = $props();
  const dimension = $derived(Math.round(size * 1.5));
</script>

{#if provider === "claude"}<ClaudeMark {size} />{:else}<img src={blossom} width={dimension} height={dimension} alt="" class="block max-w-none shrink-0" aria-hidden="true" />{/if}
