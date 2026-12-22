<script lang="ts">
  import { AlertTriangle, Info } from "@lucide/svelte";
  import { messageNotice } from "$lib/insights.svelte";
  let { missing = true, compact = false }: { missing?: boolean; compact?: boolean } = $props();
  const notice = $derived(messageNotice(missing));
</script>

{#if notice}
  <div class="flex items-start gap-2 {compact ? 'mt-2 text-xs' : 'text-sm'} {notice.warning ? 'text-warn' : 'text-muted'}" role="status">
    {#if notice.warning}<AlertTriangle size={compact ? 13 : 16} class="mt-0.5 shrink-0" />{:else}<Info size={compact ? 13 : 16} class="mt-0.5 shrink-0" />{/if}
    <p class="leading-relaxed">{notice.text} <a href="/settings" class="font-medium underline underline-offset-2 hover:text-ink">AI settings</a></p>
  </div>
{/if}
