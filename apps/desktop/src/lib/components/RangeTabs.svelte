<!-- Period presets, in one row above the charts they scope. -->
<script lang="ts">
  import { RANGES, type RangeId } from "$lib/health.svelte";
  import Segmented from "./Segmented.svelte";
  let { value = $bindable() }: { value: RangeId } = $props();
</script>

<Segmented options={RANGES} bind:value label="Period" />
