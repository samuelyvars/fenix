<!-- "Show all" under a long table. -->
<script lang="ts">
  import type { Rows } from "$lib/rows.svelte";
  let { rows }: { rows: Rows<unknown> } = $props();
</script>

{#if rows.total > rows.limit}
  <button class="btn mt-4" onclick={() => (rows.all = !rows.all)}>{rows.all ? "Show fewer" : `Show all ${rows.total}`}</button>
{/if}
