<script lang="ts">
  import { page } from "$app/state";
  import { isTauri } from "@tauri-apps/api/core";
  import { addDays, DEBRIEF_DAYS, activityMessage, getActivity, getSetting, heatmap, paceSecPerKm, rollingMean, sportKind, usesPace, type HeartRateProfile, type Message } from "@fenix/core";
  import { ArrowLeft } from "@lucide/svelte";
  import ActivityStats from "$lib/components/ActivityStats.svelte";
  import Card from "$lib/components/Card.svelte";
  import RouteMap from "$lib/components/RouteMap.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import TimeBars from "$lib/components/TimeBars.svelte";
  import TraceChart from "$lib/charts/TraceChart.svelte";
  import { COLORS, SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { hrZones, overviewTiles } from "$lib/activity";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatClock, formatHms, formatPace, formatShortDay } from "$lib/format";

  const native = isTauri();
  let data = $state<Awaited<ReturnType<typeof getActivity>>>(null);
  let profile = $state<HeartRateProfile | null>(null);
  /** Claude's debrief, when it wrote one. */
  let debrief = $state<Message | null>(null);
  let loaded = $state(false);
  let hover = $state<number | null>(null);

  $effect(() => {
    const id = Number(page.params.id);
    if (!native || !Number.isFinite(id)) return;
    (async () => {
      const { db } = await getDb();
      [data, profile] = await Promise.all([getActivity(db, id), getSetting(db, "heartRateProfile")]);
      loaded = true;
    })().catch((e) => (appState.dbError = errorMessage(e)));
  });

  // Again after each sync: the debrief comes a little after the activity.
  $effect(() => {
    const id = Number(page.params.id);
    void syncStatus.version;
    if (!native || !Number.isFinite(id)) return;
    getDb()
      .then(({ db }) => activityMessage(db, id))
      .then((m) => (debrief = m))
      .catch((e) => (appState.dbError = errorMessage(e)));
  });

  const a = $derived(data?.activity ?? null);
  const t = $derived(data?.track ?? null);
  const kind = $derived(a ? sportKind(a.typeKey) : "other");
  const km = $derived.by(() => {
    let last = 0;
    return t ? t.dist.map((d) => (last = d ?? last) / 1000) : [];
  });
  // A match is followed in time, the rest along the distance.
  const axis = $derived(kind === "field" && t ? { x: t.t.map((s) => s / 60), xUnit: "min" as const } : { x: km, xUnit: "km" as const });
  const inPace = $derived(a ? usesPace(a.typeKey) : true);
  const coords = $derived(t ? t.lat.map((lat, i) => (lat != null && t.lon[i] != null ? ([t.lon[i]!, lat] as [number, number]) : null)) : []);
  // GPS speed is noisy: pace is smoothed over 30 s, and stops (under 0.3 m/s) are left out.
  const pace = $derived(t ? rollingMean(t.speed, 30, 10).map((v) => { const p = paceSecPerKm(v); return p && p < 1200 ? p : null; }) : []);
  // Speed for the other sports, smoothed over a few seconds only: bursts matter.
  const speed = $derived(t && !inPace ? rollingMean(t.speed, 5).map((v) => (v == null ? null : v * 3.6)) : []);
  // Scale on the 2nd-98th percentiles, so a stop or a steep climb does not flatten the rest; ticks on whole minutes.
  const paceScale = $derived.by(() => {
    const sorted = pace.filter((v): v is number => v != null).sort((p, q) => p - q);
    if (sorted.length < 10) return null;
    const lo = sorted[Math.floor(sorted.length * 0.02)]!, hi = sorted[Math.floor(sorted.length * 0.98)]!;
    const pad = Math.max((hi - lo) * 0.1, 10);
    const domain: [number, number] = [lo - pad, hi + pad];
    // At most 4 ticks: 30 s, 1, 2, 5 or 10 min apart.
    const step = [30, 60, 120, 300, 600].find((st) => (domain[1] - domain[0]) / st <= 4) ?? 600;
    const ticks: number[] = [];
    for (let v = Math.ceil(domain[0] / step) * step; v <= domain[1]; v += step) ticks.push(v);
    return { domain, ticks };
  });
  const hasHr = $derived(!!t?.hr.some((v) => v != null));
  const hasAlt = $derived(!!t?.alt.some((v) => v != null));

  const typeLabel = (k: string) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

  const tiles = $derived(data ? overviewTiles(data) : []);
  const zones = $derived(a ? hrZones(a, profile) : null);
  const heat = $derived(kind === "field" && t ? heatmap(t) : null);

  const TABS = [{ id: "overview", label: "Overview" }, { id: "stats", label: "Stats" }] as const;
  let tab = $state<(typeof TABS)[number]["id"]>("overview");

  const hoverInfo = $derived(
    hover !== null && t
      ? { km: km[hover]!, time: t.t[hover]!, alt: t.alt[hover], hr: t.hr[hover], pace: inPace ? pace[hover] : null, speed: speed[hover] }
      : null,
  );
</script>

<a href="/activities" class="mb-4 inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"><ArrowLeft size={14} /> Activities</a>

{#if !native}
  <p class="text-sm text-muted">Activities are available in the app.</p>
{:else if loaded && !a}
  <p class="text-sm text-muted">Activity not found.</p>
{:else if a}
  <header class="mb-6 flex items-end justify-between gap-6">
    <div class="min-w-0">
      <p class="mb-2 text-[13px] text-muted flex items-center gap-2">
        <span class="size-2 rounded-full" style="background: {SPORT_COLORS[a.sport]}"></span>
        {SPORT_LABELS[a.sport]}, {typeLabel(a.typeKey)}
      </p>
      <h1 class="text-[24px] leading-tight font-semibold">{a.name ?? "Activity"}</h1>
      <p class="mt-1 text-sm text-muted">
        {formatShortDay(a.date)} at {formatClock(a.startLocal)}{a.location ? `, ${a.location}` : ""}
      </p>
    </div>
    <Segmented options={TABS} bind:value={tab} label="View" />
  </header>

  {#if debrief || a.date >= addDays(appState.today, -(DEBRIEF_DAYS - 1))}<div class="mb-4"><Tip items={[debrief]} expected={a.date >= addDays(appState.today, -(DEBRIEF_DAYS - 1))} /></div>{/if}

  {#if tab === "stats" && data}
    <ActivityStats {data} {profile} />
  {/if}
  <!-- Hidden rather than removed: the map keeps its tiles and position. -->
  <div class={tab === "overview" ? "" : "hidden"}>
    <div class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      {#each tiles as s (s.label)}
        <div class="panel px-4 py-3.5">
          <p class="text-[13px] text-muted">{s.label}</p>
          <p class="figures mt-1.5 text-[22px] leading-none">{s.value}{#if s.unit}<span class="ml-1 text-xs font-normal text-faint">{s.unit}</span>{/if}</p>
          {#if s.detail}<p class="mt-1.5 text-[11px] text-muted">{s.detail}</p>{/if}
        </div>
      {/each}
    </div>

    <div class="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1.6fr_1fr]">
      <div class="panel p-2">
        <div class="h-full min-h-[380px]"><RouteMap {coords} {hover} {heat} /></div>
      </div>
      <Card title="Time in heart rate zones">
        {#if zones}<TimeBars {zones} />{:else}<p class="text-sm text-muted">No heart rate data.</p>{/if}
      </Card>
    </div>

    {#if t}
      <Card class="mt-4">
        <div class="mb-3 flex h-5 flex-wrap items-baseline gap-x-5 text-xs text-muted tabular-nums">
          {#if hoverInfo}
            <span><span class="text-ink">{hoverInfo.km.toFixed(2)}</span> km</span>
            <span><span class="text-ink">{formatHms(hoverInfo.time)}</span></span>
            {#if hoverInfo.alt != null}<span><span class="text-ink">{Math.round(hoverInfo.alt)}</span> m</span>{/if}
            {#if hoverInfo.hr != null}<span><span class="text-ink">{hoverInfo.hr}</span> bpm</span>{/if}
            {#if hoverInfo.pace != null}<span><span class="text-ink">{formatPace(hoverInfo.pace)}</span> /km</span>{/if}
            {#if hoverInfo.speed != null}<span><span class="text-ink">{hoverInfo.speed.toFixed(1)}</span> km/h</span>{/if}
          {:else}
            <span class="text-faint">Hover the charts to follow the route on the map.</span>
          {/if}
        </div>
        <div class="flex flex-col gap-3">
          {#if hasAlt}
            <TraceChart {...axis} values={t.alt} color={COLORS.context} label="Elevation (m)" format={(v) => `${Math.round(v)}`} area height={130} bind:hover />
          {/if}
          {#if hasHr}
            <TraceChart {...axis} values={t.hr} color={COLORS.strain} label="Heart rate (bpm)" format={(v) => `${Math.round(v)}`} height={120} bind:hover />
          {/if}
          {#if inPace}
            <TraceChart {...axis} values={pace} color={COLORS.strain} label="Pace (/km)" format={formatPace} invert height={120} domain={paceScale?.domain} ticks={paceScale?.ticks} bind:hover />
          {:else}
            <TraceChart {...axis} values={speed} color={COLORS.strain} label="Speed (km/h)" format={(v) => `${Math.round(v)}`} height={120} bind:hover />
          {/if}
        </div>
      </Card>
    {:else if data?.error}
      <p class="mt-4 text-sm text-bad">The FIT file could not be read: {data.error}</p>
    {/if}
  </div>
{/if}
