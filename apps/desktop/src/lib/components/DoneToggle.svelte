<!-- Every planned session's tick: checked by the watch when an activity matched it, else by hand (gym, a run not recorded, a session moved to another day). -->
<script lang="ts">
  import { markSession, type SessionResult } from "@fenix/core";
  import { getDb } from "$lib/db";
  import { errorMessage, formatKm } from "$lib/format";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";

  let { result }: { result: SessionResult } = $props();
  const marked = $derived(result.session.doneAt !== null);
  /** Done because an activity matched it: the watch's word, not undone here. */
  const byWatch = $derived(!marked && result.status === "done" && result.activity !== null);
  const checked = $derived(marked || byWatch);
  const a = $derived(result.activity);
  const label = $derived(
    byWatch && a ? `Done with your watch: ${a.name ?? "activity"}, ${formatKm(a.distanceM, 1)} km` : marked ? "Marked as done. Click to undo" : "Mark as done",
  );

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

{#if result.status !== "rest"}
  <button
    role="checkbox"
    class="group shrink-0 rounded-full transition-none disabled:cursor-default {marked && clicked ? 'animate-pop' : ''}"
    aria-checked={checked}
    disabled={byWatch}
    aria-label="Done: {result.session.title}"
    title={label}
    onclick={toggle}
  >
    <!-- Circle and check in one drawing, on the same centre. -->
    <svg viewBox="0 0 24 24" class="block size-6" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="11" stroke-width="2" class={checked ? "fill-good stroke-good" : "stroke-white/20 group-hover:stroke-good"} />
      <path d="M7.5 12.25 10.5 15.25 16.5 9.25" stroke-width="2" class={checked ? "stroke-bg" : "stroke-transparent group-hover:stroke-good"} />
    </svg>
  </button>
{/if}
