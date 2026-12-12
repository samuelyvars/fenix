<!-- Marks a planned session done by hand, for what the watch does not record (gym…). Nothing to mark: nothing shown. -->
<script lang="ts">
  import { markSession, type SessionResult } from "@fenix/core";
  import { getDb } from "$lib/db";
  import { errorMessage } from "$lib/format";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";

  let { result }: { result: SessionResult } = $props();
  const marked = $derived(result.session.doneAt !== null);
  const label = $derived(marked ? "Marked as done. Click to undo" : "Mark as done");

  /** Only a click pops, not a mark that was already there. */
  let clicked = $state(false);

  async function toggle() {
    clicked = true;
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
    role="checkbox"
    class="group shrink-0 rounded-full transition-none {marked && clicked ? 'animate-pop' : ''}"
    aria-checked={marked}
    aria-label="Done: {result.session.title}"
    title={label}
    onclick={toggle}
  >
    <!-- Circle and check in one drawing, on the same centre. -->
    <svg viewBox="0 0 24 24" class="block size-6" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="11" stroke-width="2" class={marked ? "fill-good stroke-good" : "stroke-white/20 group-hover:stroke-good"} />
      <path d="M7.5 12.25 10.5 15.25 16.5 9.25" stroke-width="2" class={marked ? "stroke-bg" : "stroke-transparent group-hover:stroke-good"} />
    </svg>
  </button>
{/if}
