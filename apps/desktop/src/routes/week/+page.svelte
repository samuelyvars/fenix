<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import {
    addDays, formVerdict, intensity, loadActivityStats, loadSeries, localToday, minDate, paceSecPerKm, totals, weekStart,
    type ActivityStats, type Totals,
  } from "@fenix/core";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import IntensityBar from "$lib/components/IntensityBar.svelte";
  import { SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatDuration, formatInt, formatKm, formatPace, formatShortDay } from "$lib/format";

  const native = isTauri();
  const today = localToday();
  const thisWeek = weekStart(today);
  let week = $state(thisWeek);
  let acts = $state<ActivityStats[]>([]);

  $effect(() => {
    void syncStatus.version;
    if (!native) return;
    getDb()
      .then(({ db }) => loadActivityStats(db))
      .then((a) => (acts = a))
      .catch((e) => (appState.dbError = errorMessage(e)));
  });

  const end = $derived(addDays(week, 6));
  const inWeek = $derived(acts.filter((a) => a.date >= week && a.date <= end));
  const t = $derived(totals(inWeek));
  // Average of the 4 weeks before, to compare with.
  const before = $derived(totals(acts.filter((a) => a.date >= addDays(week, -28) && a.date < week)));
  const avg = (pick: (x: Totals) => number) => pick(before) / 4;
  const days = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(week, i);
      return { date, acts: inWeek.filter((a) => a.date === date) };
    }),
  );
  const zones = $derived(intensity(inWeek));

  const series = $derived(acts.length ? loadSeries(acts.map((a) => ({ date: a.date, load: a.trainingLoad })), acts[0]!.date, today) : []);
  const at = (date: string) => series.find((d) => d.date === date) ?? null;
  const startForm = $derived(at(week));
  const endForm = $derived(at(minDate(end, today)));

  const tiles = $derived([
    { label: "Distance", value: formatKm(t.distanceM, 1), unit: "km", now: t.distanceM / 1000, avg: avg((x) => x.distanceM) / 1000, fmt: (v: number) => `${v.toFixed(1)} km`, extra: `${formatInt(t.effortKm)} effort-km` },
    { label: "Elevation gain", value: formatInt(t.ascentM), unit: "m", now: t.ascentM, avg: avg((x) => x.ascentM), fmt: (v: number) => `${formatInt(v)} m`, extra: "" },
    { label: "Moving time", value: formatDuration(t.timeS), unit: "", now: t.timeS, avg: avg((x) => x.timeS), fmt: formatDuration, extra: `${t.count} ${t.count === 1 ? "activity" : "activities"}` },
    { label: "Load", value: formatInt(t.load), unit: "", now: t.load, avg: avg((x) => x.load), fmt: (v: number) => formatInt(v), extra: "" },
  ]);
  const change = (now: number, avg: number) => (avg > 0 ? `${now >= avg ? "+" : "−"}${Math.round((Math.abs(now - avg) / avg) * 100)} %` : "");
  const signed = (v: number | null | undefined) => (v == null ? "–" : `${v > 0.5 ? "+" : ""}${Math.round(v)}`);
  const title = $derived(week === thisWeek ? "This week" : week === addDays(thisWeek, -7) ? "Last week" : `Week of ${formatShortDay(week)}`);
</script>

<PageHeader title={title} subtitle="{formatShortDay(week)} – {formatShortDay(end)}">
  <div class="flex items-center gap-1">
    <button class="rounded-lg border border-line bg-surface p-1.5 text-muted hover:text-ink" aria-label="Previous week" onclick={() => (week = addDays(week, -7))}>
      <ChevronLeft size={16} />
    </button>
    <button
      class="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:text-ink disabled:opacity-40"
      disabled={week === thisWeek}
      onclick={() => (week = thisWeek)}>This week</button>
    <button
      class="rounded-lg border border-line bg-surface p-1.5 text-muted hover:text-ink disabled:opacity-40"
      aria-label="Next week"
      disabled={week >= thisWeek}
      onclick={() => (week = addDays(week, 7))}>
      <ChevronRight size={16} />
    </button>
  </div>
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">The week is available in the app.</p>
{:else}
  <div class="flex flex-col gap-4">
    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {#each tiles as s (s.label)}
        <div class="rounded-2xl border border-line bg-surface px-5 py-4">
          <p class="eyebrow">{s.label}</p>
          <p class="figures mt-2 text-[26px] leading-none font-semibold tracking-tight">{s.value}{#if s.unit}<span class="ml-1 text-sm font-normal text-faint">{s.unit}</span>{/if}</p>
          <p class="mt-2 text-xs text-muted">
            {#if s.avg > 0}{change(s.now, s.avg)} vs 4-week average ({s.fmt(s.avg)}){:else}No activity the 4 weeks before{/if}
          </p>
          {#if s.extra}<p class="mt-0.5 text-xs text-faint">{s.extra}</p>{/if}
        </div>
      {/each}
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-[1.6fr_1fr]">
      <Card title="Day by day">
        <div class="flex flex-col">
          {#each days as d (d.date)}
            <div class="grid grid-cols-[110px_1fr] gap-4 border-t border-line py-2.5 first:border-0 {d.date > today ? 'opacity-40' : ''}">
              <p class="text-sm {d.date === today ? 'font-semibold text-accent' : 'text-muted'}">{formatShortDay(d.date)}</p>
              <div class="flex flex-col gap-1.5">
                {#each d.acts as a (a.id)}
                  <a href="/activities/{a.id}" class="group grid grid-cols-[1fr_auto] items-baseline gap-4 text-sm">
                    <span class="flex min-w-0 items-center gap-2">
                      <span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[a.sport]}" title={SPORT_LABELS[a.sport]}></span>
                      <span class="truncate font-medium group-hover:text-accent">{a.name ?? "Activity"}</span>
                    </span>
                    <span class="text-xs whitespace-nowrap text-muted tabular-nums">
                      {formatKm(a.distanceM, 1)} km · {formatDuration(a.movingS ?? a.durationS)} · {formatPace(paceSecPerKm(a.avgSpeed))} /km · +{formatInt(a.elevationGainM)} m · load {Math.round(a.trainingLoad ?? 0)}
                    </span>
                  </a>
                {:else}
                  <p class="text-sm text-faint">{d.date > today ? "" : "Rest"}</p>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      </Card>
      <div class="flex flex-col gap-4">
        <Card title="Intensity">
          <IntensityBar {...zones} />
        </Card>
        <Card title="Form">
          {#if startForm && endForm}
            <div class="grid grid-cols-2 gap-4">
              <div>
                <p class="text-[11px] text-muted">Monday morning</p>
                <p class="figures mt-1 text-2xl font-semibold">{signed(startForm.form)}</p>
                <p class="text-xs text-muted">{formVerdict(startForm.form).label}</p>
              </div>
              <div>
                <p class="text-[11px] text-muted">{end > today ? "This morning" : "Sunday morning"}</p>
                <p class="figures mt-1 text-2xl font-semibold">{signed(endForm.form)}</p>
                <p class="text-xs text-muted">{formVerdict(endForm.form).label}</p>
              </div>
            </div>
            <p class="mt-3 text-xs text-faint">Fitness {Math.round(startForm.fitness)} → {Math.round(endForm.fitness)} · fatigue {Math.round(startForm.fatigue)} → {Math.round(endForm.fatigue)}</p>
          {:else}
            <p class="text-sm text-muted">Before your first activity.</p>
          {/if}
        </Card>
      </div>
    </div>
  </div>
{/if}
