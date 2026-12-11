<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { addDays, firstDataDay, listActivities, localToday, paceSecPerKm, type Activity, type Sport } from "@fenix/core";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Stat from "$lib/components/Stat.svelte";
  import RangeTabs from "$lib/components/RangeTabs.svelte";
  import { SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { getDb } from "$lib/db";
  import { RANGES, period } from "$lib/health.svelte";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatDuration, formatInt, formatKm, formatPace, formatShortDay } from "$lib/format";

  const native = isTauri();
  let sport = $state<Sport | "all">("all");
  let all = $state<Activity[]>([]);
  let loading = $state(false);

  $effect(() => {
    const range = period.range;
    void syncStatus.version;
    if (!native) return;
    loading = true;
    (async () => {
      const { db } = await getDb();
      const end = localToday();
      const preset = RANGES.find((r) => r.id === range)!;
      const start = preset.days ? addDays(end, -(preset.days - 1)) : ((await firstDataDay(db)) ?? "2000-01-01");
      all = await listActivities(db, start, end);
    })()
      .catch((e) => (appState.dbError = errorMessage(e)))
      .finally(() => (loading = false));
  });

  const shown = $derived(sport === "all" ? all : all.filter((a) => a.sport === sport));
  const sum = (pick: (a: Activity) => number | null) => shown.reduce((t, a) => t + (pick(a) ?? 0), 0);
  const months = $derived.by(() => {
    const out: { key: string; label: string; items: Activity[] }[] = [];
    const fmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    for (const a of shown) {
      const key = a.date.slice(0, 7);
      if (out.at(-1)?.key !== key) out.push({ key, label: fmt.format(new Date(`${key}-01T00:00:00Z`)), items: [] });
      out.at(-1)!.items.push(a);
    }
    return out;
  });
  const counts = $derived({
    all: all.length,
    road: all.filter((a) => a.sport === "road").length,
    trail: all.filter((a) => a.sport === "trail").length,
    other: all.filter((a) => a.sport === "other").length,
  });
  const tabs = ["all", "road", "trail", "other"] as const;
</script>

<PageHeader title="Activities">
  <RangeTabs bind:value={period.range} />
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">Activities are available in the app.</p>
{:else}
  <div class="flex flex-col gap-4 transition-opacity {loading ? 'opacity-60' : ''}">
    <div class="flex gap-1 self-start rounded-lg border border-line bg-surface p-1" role="radiogroup" aria-label="Sport">
      {#each tabs as t (t)}
        <button
          role="radio"
          aria-checked={sport === t}
          class="flex items-center gap-2 rounded-md px-3 py-1 text-xs font-medium {sport === t ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink'}"
          onclick={() => (sport = t)}
        >
          {#if t !== "all"}<span class="size-2 rounded-full" style="background: {SPORT_COLORS[t]}"></span>{/if}
          {t === "all" ? "All" : SPORT_LABELS[t]}
          <span class="text-faint">{counts[t]}</span>
        </button>
      {/each}
    </div>

    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Stat label="Activities" value={String(shown.length)} />
      <Stat label="Distance" value={formatInt(sum((a) => a.distanceM) / 1000)} unit="km" />
      <Stat label="Elevation gain" value={formatInt(sum((a) => a.elevationGainM))} unit="m" />
      <Stat label="Time" value={formatDuration(sum((a) => a.movingS ?? a.durationS))} />
    </div>

    {#if !shown.length}
      <p class="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">No activity in this period.</p>
    {/if}

    {#each months as m (m.key)}
      <section class="rounded-2xl border border-line bg-surface">
        <h2 class="eyebrow border-b border-line px-5 py-3">{m.label}</h2>
        <table class="w-full text-sm">
          <thead class="text-left text-[11px] text-muted">
            <tr>
              <th class="w-28 py-2 pl-5 font-medium">Date</th>
              <th class="py-2 font-medium">Activity</th>
              <th class="py-2 text-right font-medium">Distance</th>
              <th class="py-2 text-right font-medium">Time</th>
              <th class="py-2 text-right font-medium">Pace</th>
              <th class="py-2 text-right font-medium">Elev. gain</th>
              <th class="py-2 text-right font-medium">Avg HR</th>
              <th class="py-2 text-right font-medium">Load</th>
              <th class="py-2 pr-5 text-right font-medium">Effort</th>
            </tr>
          </thead>
          <tbody class="tabular-nums">
            {#each m.items as a (a.id)}
              <tr class="group cursor-pointer border-t border-line hover:bg-surface-2/60">
                <td class="py-2.5 pl-5 text-muted">
                  <a href="/activities/{a.id}" class="block">{formatShortDay(a.date)}</a>
                </td>
                <td class="py-2.5">
                  <a href="/activities/{a.id}" class="flex items-center gap-2.5">
                    <span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[a.sport]}" title={SPORT_LABELS[a.sport]}></span>
                    <span class="truncate font-medium group-hover:text-accent">{a.name ?? "Activity"}</span>
                  </a>
                </td>
                <td class="py-2.5 text-right">{formatKm(a.distanceM, 1)} <span class="text-faint">km</span></td>
                <td class="py-2.5 text-right">{formatDuration(a.movingS ?? a.durationS)}</td>
                <td class="py-2.5 text-right">{formatPace(paceSecPerKm(a.avgSpeed))} <span class="text-faint">/km</span></td>
                <td class="py-2.5 text-right">{formatInt(a.elevationGainM)} <span class="text-faint">m</span></td>
                <td class="py-2.5 text-right">{a.avgHr ?? "–"}</td>
                <td class="py-2.5 text-right">{a.trainingLoad != null ? Math.round(a.trainingLoad) : "–"}</td>
                <td class="py-2.5 pr-5 text-right">{a.rpe != null ? `${a.rpe}/10` : "–"}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/each}
  </div>
{/if}
