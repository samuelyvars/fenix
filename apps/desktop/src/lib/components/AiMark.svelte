<!-- OpenAI's official light Blossom asset (openai.com/brand). The file includes clear space. -->
<script lang="ts">
  import blossom from "$lib/assets/openai-blossom.svg";
  let { size = 14 }: { size?: number } = $props();
  const dimension = $derived(Math.round(size * 1.5));
</script>

<img src={blossom} width={dimension} height={dimension} alt="" class="block max-w-none shrink-0" aria-hidden="true" />
