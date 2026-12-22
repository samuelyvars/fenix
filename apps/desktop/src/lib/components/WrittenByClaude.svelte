<!-- Marks a text Claude wrote. As tall as one line of the text around it, so that the mark is centred on the first line. -->
<script lang="ts">
  import ClaudeMark from "./ClaudeMark.svelte";
  let { size = 14, class: cls = "" }: { size?: number; class?: string } = $props();
</script>

<span class="flex h-[1lh] shrink-0 items-center {cls}" role="img" title="Written by Claude from your data" aria-label="Written by Claude"><ClaudeMark {size} motion="idle" /></span>
