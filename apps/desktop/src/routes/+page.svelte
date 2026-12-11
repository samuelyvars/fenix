<script lang="ts">
  import Placeholder from "$lib/components/Placeholder.svelte";
  import { formatToday } from "$lib/format";
</script>

<Placeholder href="/" subtitle={formatToday()} />
