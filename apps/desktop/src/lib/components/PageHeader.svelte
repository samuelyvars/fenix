<!-- Top line of a screen: its name, the day shown (on daily screens), its own controls. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import DayNav from "./DayNav.svelte";
  let { title = "", subtitle, daily = false, children }: { title?: string; subtitle?: string; daily?: boolean; children?: Snippet } = $props();
</script>

<header class="mb-7 grid min-h-9 grid-cols-[1fr_auto_1fr] items-center gap-6">
  <h1 class="eyebrow flex items-baseline gap-3 !text-[13px] whitespace-nowrap">
    {title}{#if subtitle}<span class="text-faint">{subtitle}</span>{/if}
  </h1>
  <div>{#if daily}<DayNav />{/if}</div>
  <div class="justify-self-end">{@render children?.()}</div>
</header>
