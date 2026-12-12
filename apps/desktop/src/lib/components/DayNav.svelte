<!-- Day shown by the screen, with arrows to move. -->
<script lang="ts">
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { moveDay, showDay, viewedDate } from "$lib/day.svelte";
  import { formatShortDay } from "$lib/format";
  import { appState } from "$lib/state.svelte";
  const isToday = $derived(viewedDate() === appState.today);
</script>

<div class="flex items-center rounded-full bg-white/[0.06] p-[3px]">
  <button class="px-2.5 py-1.5 text-muted hover:text-ink" aria-label="Previous day" onclick={() => moveDay(-1)}><ChevronLeft size={15} /></button>
  <button class="eyebrow min-w-[112px] rounded-full bg-white/[0.09] px-4 py-1.5" title={isToday ? undefined : "Back to today"} onclick={() => showDay(appState.today)}>
    {isToday ? "Today" : formatShortDay(viewedDate())}
  </button>
  <button class="px-2.5 py-1.5 text-muted hover:text-ink disabled:opacity-30" aria-label="Next day" disabled={isToday} onclick={() => moveDay(1)}><ChevronRight size={15} /></button>
</div>
