<!-- Marks a planned session done by hand, for what the watch does not record (gym…). Nothing to mark: nothing shown. -->
<script lang="ts">
  import { markSession, type SessionResult } from "@fenix/core";
  import { Check } from "@lucide/svelte";
  import { getDb } from "$lib/db";
  import { errorMessage } from "$lib/format";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";

  let { result }: { result: SessionResult } = $props();
  const marked = $derived(result.session.doneAt !== null);
  const label = $derived(marked ? "Marked as done. Click to undo" : "Mark as done");

  async function toggle() {
    try {
      await markSession((await getDb()).db, result.session.id, !marked);
      syncStatus.version++;
    } catch (e) {
      appState.dbError = errorMessage(e);
    }
  }
</script>

{#if marked || ["today", "missed", "partial"].includes(result.status)}
  <button
    class="grid size-6 shrink-0 place-items-center rounded-full {marked ? 'bg-good text-bg' : 'text-transparent ring-[1.5px] ring-white/20 ring-inset hover:text-good hover:ring-good'}"
    aria-pressed={marked}
    aria-label="{label}: {result.session.title}"
    title={label}
    onclick={toggle}
  >
    <Check size={14} strokeWidth={3} />
  </button>
{/if}
