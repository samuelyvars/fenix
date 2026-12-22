<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { addDays, firstDataDay, listActivities, localToday, type Activity, type Sport } from "@fenix/core";
  import { Search } from "@lucide/svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Stat from "$lib/components/Stat.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import RangeTabs from "$lib/components/RangeTabs.svelte";
  import { SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { speedText } from "$lib/activity";
  import { getDb } from "$lib/db";
  import { RANGES, period } from "$lib/health.svelte";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatDuration, formatInt, formatKm, formatShortDay } from "$lib/format";

  const native = isTauri();
  let sport = $state<Sport | "all">("all");
  let query = $state("");
  /** Rows drawn so far: more come as the list is scrolled. */
  const STEP = 60;
  let limit = $state(STEP);
  let all = $state<Activity[]>([]);
  let loading = $state(false);
  let loaded = $state(false);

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
      loaded = true;
    })()
      .catch((e) => (appState.dbError = errorMessage(e)))
      .finally(() => (loading = false));
  });

  const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
  const shown = $derived(
    all.filter((a) => (sport === "all" || a.sport === sport) && words.every((w) => `${a.name ?? ""} ${a.location ?? ""}`.toLowerCase().includes(w))),
  );
  $effect(() => {
    void shown;
    limit = STEP;
  });
  /** Adds rows when the end of the list comes into view. */
  function more(node: HTMLElement) {
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && (limit += STEP), { rootMargin: "600px" });
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }
  const sum = (pick: (a: Activity) => number | null) => shown.reduce((t, a) => t + (pick(a) ?? 0), 0);
  const months = $derived.by(() => {
    const out: { key: string; label: string; items: Activity[] }[] = [];
    const fmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    for (const a of shown.slice(0, limit)) {
      const key = a.date.slice(0, 7);
      if (out.at(-1)?.key !== key) out.push({ key, label: fmt.format(new Date(`${key}-01T00:00:00Z`)), items: [] });
      out.at(-1)!.items.push(a);
    }
    return out;
  });
  const sports = $derived([
    { id: "all" as const, label: "All", count: all.length },
    ...(["road", "trail", "other"] as const).map((s) => ({ id: s, label: SPORT_LABELS[s], color: SPORT_COLORS[s], count: all.filter((a) => a.sport === s).length })),
  ]);
</script>

<PageHeader title="Activities">
  <RangeTabs bind:value={period.range} />
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">Activities are available in the app.</p>
{:else if loaded}
  <div class="flex flex-col gap-4 transition-opacity {loading ? 'opacity-60' : ''}">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <Segmented options={sports} bind:value={sport} label="Sport" />
      <label class="relative w-72 max-w-full">
        <span class="sr-only">Search activities</span>
        <Search size={15} class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
        <input
          type="search"
          bind:value={query}
          placeholder="Search by name or place"
          spellcheck="false"
          class="field w-full pl-10"
        />
      </label>
    </div>

    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Stat label="Activities" value={String(shown.length)} />
      <Stat label="Distance" value={formatInt(sum((a) => a.distanceM) / 1000)} unit="km" />
      <Stat label="Elevation gain" value={formatInt(sum((a) => a.elevationGainM))} unit="m" />
      <Stat label="Time" value={formatDuration(sum((a) => a.movingS ?? a.durationS))} />
    </div>

    {#if !shown.length}
      <p class="panel p-6 text-sm text-muted">{words.length ? "No activity matches this search." : "No activity in this period."}</p>
    {/if}

    {#each months as m (m.key)}
      <section class="panel">
        <h2 class="eyebrow border-b border-line px-6 py-4">{m.label}</h2>
        <!-- Fixed layout and widths: the columns line up from one month to the next. -->
        <table class="w-full table-fixed text-sm">
          <colgroup>
            <col class="w-32" /><col /><col class="w-24" /><col class="w-24" /><col class="w-28" /><col class="w-24" /><col class="w-20" /><col class="w-24" />
          </colgroup>
          <thead class="text-left text-[11px] text-muted">
            <tr>
              <th class="py-2 pl-6 font-medium">Date</th>
              <th class="py-2 font-medium">Activity</th>
              <th class="py-2 text-right font-medium">Distance</th>
              <th class="py-2 text-right font-medium">Time</th>
              <th class="py-2 text-right font-medium">{sport === "other" ? "Speed" : "Pace"}</th>
              <th class="py-2 text-right font-medium">Elev. gain</th>
              <th class="py-2 text-right font-medium">Avg HR</th>
              <th class="py-2 pr-6 text-right font-medium">Load</th>
            </tr>
          </thead>
          <tbody class="tabular-nums">
            {#each m.items as a (a.id)}
              <!-- Solid line: WebKit paints the borders of positioned rows several times, a translucent one would brighten. -->
              <tr class="group relative cursor-pointer border-t border-surface-2 hover:bg-white/[0.03]">
                <td class="py-2.5 pl-6 text-muted">{formatShortDay(a.date)}</td>
                <td class="py-2.5">
                  <!-- Its ::after covers the row: a click anywhere opens the activity. -->
                  <a href="/activities/{a.id}" class="flex items-center gap-2.5 after:absolute after:inset-0">
                    <span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[a.sport]}" title={SPORT_LABELS[a.sport]}></span>
                    <span class="truncate font-medium transition-colors group-hover:text-accent">{a.name ?? "Activity"}</span>
                  </a>
                </td>
                <td class="py-2.5 text-right">{formatKm(a.distanceM, 1)} <span class="text-faint">km</span></td>
                <td class="py-2.5 text-right">{formatDuration(a.movingS ?? a.durationS)}</td>
                <td class="py-2.5 text-right">{speedText(a.typeKey, a.avgSpeed).value} <span class="text-faint">{speedText(a.typeKey, a.avgSpeed).unit}</span></td>
                <td class="py-2.5 text-right">{formatInt(a.elevationGainM)}{#if a.elevationGainM != null}&nbsp;<span class="text-faint">m</span>{/if}</td>
                <td class="py-2.5 text-right">{a.avgHr ?? "N/A"}</td>
                <td class="py-2.5 pr-6 text-right">{a.trainingLoad != null ? Math.round(a.trainingLoad) : "N/A"}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/each}
    {#if limit < shown.length}<div use:more class="h-px"></div>{/if}
  </div>
{/if}
