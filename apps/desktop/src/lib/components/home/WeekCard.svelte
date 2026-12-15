<!-- The week so far: distance against the plan, sessions done, and the next planned sessions. -->
<script lang="ts">
  import type { PlannedSession, Totals } from "@fenix/core";
  import Card from "../Card.svelte";
  import { SPORT_COLORS } from "$lib/charts/palette";
  import { formatDuration, formatInt, formatKm, formatShortDay } from "$lib/format";

  type Props = {
    totals: Totals;
    plannedKm: number;
    /** Sessions done and planned in the whole week, rest days aside. */
    sessions: { done: number; planned: number };
    upcoming: PlannedSession[];
  };
  let { totals, plannedKm, sessions, upcoming }: Props = $props();
  const km = $derived(totals.distanceM / 1000);
  const share = $derived(plannedKm > 0 ? Math.min(1, km / plannedKm) : null);
  const facts = $derived(
    [sessions.planned ? `${sessions.done} of ${sessions.planned} ${sessions.planned === 1 ? "session" : "sessions"} done` : null, totals.ascentM ? `+${formatInt(totals.ascentM)} m` : null, totals.timeS ? formatDuration(totals.timeS) : null]
      .filter(Boolean)
      .join(" · "),
  );
</script>

<Card title="This week" class="flex flex-col">
  <p class="figures text-[34px] leading-none">{km.toFixed(1)}<span class="ml-1.5 font-sans text-sm text-faint">{share != null ? `of ${Math.round(plannedKm)} km planned` : "km"}</span></p>
  {#if share != null}
    <div class="mt-3.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" role="img" aria-label="{Math.round(share * 100)} % of the planned distance">
      <div class="h-full origin-left animate-grow-x rounded-full bg-strain" style="width: {share * 100}%"></div>
    </div>
  {/if}
  <p class="mt-3 text-xs text-muted">{facts || "No activity yet this week."}</p>

  {#if upcoming.length}
    <p class="mt-6 mb-1 text-[11px] text-faint">Coming up</p>
    <ul class="flex flex-col">
      {#each upcoming as s (s.id)}
        <li>
          <a href="/plan" class="group flex items-center gap-2.5 border-t border-line py-2 text-sm first:border-0">
            <span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[s.sport]}"></span>
            <span class="w-[78px] shrink-0 text-xs text-muted">{formatShortDay(s.date)}</span>
            <span class="min-w-0 flex-1 truncate transition-colors group-hover:text-accent">{s.title}</span>
            <span class="figures shrink-0 text-xs text-faint">{s.distanceM ? `${formatKm(s.distanceM, 1)} km` : s.durationS ? formatDuration(s.durationS) : ""}</span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</Card>
