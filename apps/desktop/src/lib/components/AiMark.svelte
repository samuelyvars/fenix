<!-- A common mark for AI-generated messages, including previously saved advice. -->
<script lang="ts">
  import { Sparkles } from "@lucide/svelte";
  let { size = 14 }: { size?: number } = $props();
</script>

<Sparkles {size} strokeWidth={1.8} class="text-accent" aria-hidden="true" />
