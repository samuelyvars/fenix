<script lang="ts">
  import { page } from "$app/state";
  import { isTauri } from "@tauri-apps/api/core";
  import { BEST_EFFORT_DISTANCES, BEST_EFFORT_LABELS, efficiency, getActivity, getSetting, isSteady, paceSecPerKm, rollingMean, type Settings } from "@fenix/core";
  import { ArrowLeft } from "@lucide/svelte";
  import Card from "$lib/components/Card.svelte";
  import RouteMap from "$lib/components/RouteMap.svelte";
  import TraceChart from "$lib/charts/TraceChart.svelte";
  import { COLORS, SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { errorMessage, formatClock, formatDuration, formatHms, formatInt, formatKm, formatPace, formatShortDay } from "$lib/format";

  const native = isTauri();
  let data = $state<Awaited<ReturnType<typeof getActivity>>>(null);
  let profile = $state<Settings["heartRateProfile"] | null>(null);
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

  const a = $derived(data?.activity ?? null);
  const t = $derived(data?.track ?? null);
  const km = $derived(t ? t.dist.map((d, i) => (d ?? (i ? 0 : 0)) / 1000) : []);
  const coords = $derived(t ? t.lat.map((lat, i) => (lat != null && t.lon[i] != null ? ([t.lon[i]!, lat] as [number, number]) : null)) : []);
  // GPS speed is noisy: pace is smoothed over 30 s, and stops (under 0.3 m/s) are left out.
  const pace = $derived(t ? rollingMean(t.speed, 30, 10).map((v) => { const p = paceSecPerKm(v); return p && p < 1200 ? p : null; }) : []);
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

  const zones = $derived.by(() => {
    const secs = a?.hrZonesS ? (JSON.parse(a.hrZonesS) as number[]) : null;
    if (!secs) return null;
    const total = secs.reduce((s, v) => s + v, 0) || 1;
    const max = Math.max(...secs) || 1;
    const floors = profile?.zoneFloors ?? [];
    return secs.map((s, i) => ({
      zone: i + 1,
      secs: s,
      share: s / total,
      width: s / max,
      range: floors[i] != null ? (i < 4 && floors[i + 1] != null ? `${floors[i]}–${floors[i + 1]! - 1}` : `${floors[i]}+`) : "",
    }));
  });

  const m = $derived(data?.metrics ?? null);
  const stats = $derived(a ? { ...a, metrics: m } : null);
  const efforts = $derived(
    m?.bestEfforts ? BEST_EFFORT_DISTANCES.map((d) => ({ d, s: (JSON.parse(m.bestEfforts!) as Record<string, number>)[String(d)] })).filter((x) => x.s != null) : [],
  );
  const pct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} %`;
  const analysis = $derived.by(() => {
    if (!a || !stats) return [];
    const out: { label: string; value: string; note: string }[] = [];
    const eff = efficiency(stats);
    if (eff != null && a.sport !== "other")
      out.push({ label: "Speed per heartbeat", value: `${eff.toFixed(2)} m`, note: "Grade-adjusted pace ÷ average heart rate. Compare it between similar runs: higher is fitter." });
    // On trail, hiking and descents change the effort: drift is only shown on road runs.
    if (m?.decouplingPct != null && a.sport === "road") {
      const steady = a.sport === "road" && isSteady(stats);
      out.push({
        label: "Cardiac drift",
        value: pct(m.decouplingPct),
        note: steady
          ? m.decouplingPct < 5 ? "Under 5 %: heart rate held steady for the pace, the aerobic base carried the run." : "Over 5 %: heart rate crept up for the same pace (heat, fatigue, or a run beyond your current endurance)."
          : "Pace per heartbeat, 2nd half vs 1st. On intervals it mostly reflects the session's structure: read with care.",
      });
    }
    if (m?.climbVam != null)
      out.push({ label: "Climbing", value: `${Math.round(m.climbVam)} m/h`, note: `Vertical speed on slopes over 8 %, during ${formatDuration(m.climbS ?? 0)}.` });
    if (m?.descentSpeed != null)
      out.push({ label: "Descending", value: `${formatPace(paceSecPerKm(m.descentSpeed))} /km`, note: `Pace on slopes under −8 %, during ${formatDuration(m.descentS ?? 0)}.` });
    if (m?.z2Speed != null && m.z2Zone)
      out.push({ label: "Pace in zone 2", value: `${formatPace(paceSecPerKm(m.z2Speed))} /km`, note: `Grade-adjusted pace while heart rate was ${(JSON.parse(m.z2Zone) as number[]).join("–")} bpm, for ${formatDuration(m.z2S ?? 0)}.` });
    return out;
  });

  const hoverInfo = $derived(
    hover !== null && t
      ? { km: km[hover]!, time: t.t[hover]!, alt: t.alt[hover], hr: t.hr[hover], pace: pace[hover] }
      : null,
  );
</script>

<a href="/activities" class="mb-4 inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"><ArrowLeft size={14} /> Activities</a>

{#if !native}
  <p class="text-sm text-muted">Activities are available in the app.</p>
{:else if loaded && !a}
  <p class="text-sm text-muted">Activity not found.</p>
{:else if a}
  <header class="mb-6">
    <p class="eyebrow mb-2 flex items-center gap-2">
      <span class="size-2 rounded-full" style="background: {SPORT_COLORS[a.sport]}"></span>
      {SPORT_LABELS[a.sport]} · {typeLabel(a.typeKey)}
    </p>
    <h1 class="text-[28px] leading-tight font-semibold tracking-tight">{a.name ?? "Activity"}</h1>
    <p class="mt-1 text-sm text-muted">
      {formatShortDay(a.date)} at {formatClock(a.startLocal)}{a.location ? ` · ${a.location}` : ""}
    </p>
  </header>

  <div class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
    {#each [
      { label: "Distance", value: formatKm(a.distanceM), unit: "km", detail: null },
      { label: "Moving time", value: formatHms(a.movingS ?? a.durationS), unit: "", detail: a.durationS && a.movingS && a.durationS - a.movingS > 30 ? `${formatHms(a.durationS)} elapsed` : null },
      { label: "Pace", value: formatPace(paceSecPerKm(a.avgSpeed)), unit: "/km", detail: a.gapSpeed ? `${formatPace(paceSecPerKm(a.gapSpeed))} /km on flat ground (GAP)` : null },
      { label: "Elevation", value: `+${formatInt(a.elevationGainM)}`, unit: "m", detail: a.elevationLossM != null ? `−${formatInt(a.elevationLossM)} m` : null },
      { label: "Heart rate", value: a.avgHr != null ? String(a.avgHr) : "–", unit: "bpm", detail: a.maxHr ? `max ${a.maxHr}` : null },
      { label: "Load", value: a.trainingLoad != null ? String(Math.round(a.trainingLoad)) : "–", unit: "", detail: [a.aerobicEffect != null ? `Aerobic effect ${a.aerobicEffect.toFixed(1)}${a.anaerobicEffect ? ` · anaerobic ${a.anaerobicEffect.toFixed(1)}` : ""}` : null, a.bodyBatteryDelta != null ? `Body Battery ${a.bodyBatteryDelta > 0 ? "+" : ""}${a.bodyBatteryDelta}` : null].filter(Boolean).join(" · ") || null },
    ] as s (s.label)}
      <div class="rounded-2xl border border-line bg-surface px-4 py-3.5">
        <p class="eyebrow">{s.label}</p>
        <p class="figures mt-1.5 text-[22px] leading-none font-semibold tracking-tight">{s.value}{#if s.unit}<span class="ml-1 text-xs font-normal text-faint">{s.unit}</span>{/if}</p>
        {#if s.detail}<p class="mt-1.5 text-[11px] text-muted">{s.detail}</p>{/if}
      </div>
    {/each}
  </div>

  <div class="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1.6fr_1fr]">
    <div class="rounded-2xl border border-line bg-surface p-2">
      <div class="h-full min-h-[380px]"><RouteMap {coords} {hover} /></div>
    </div>
    <div class="flex flex-col gap-4">
      <Card title="Time in heart rate zones">
        {#if zones}
          <div class="flex flex-col gap-2.5">
            {#each [...zones].reverse() as z (z.zone)}
              <div class="grid grid-cols-[52px_1fr_92px] items-center gap-3 text-xs">
                <span class="text-muted">Zone {z.zone}</span>
                <div class="h-2.5 rounded-r-[4px]" style="width: {Math.max(z.width * 100, 0.5)}%; background: {COLORS.accent}; opacity: {z.secs ? 1 : 0.25}"></div>
                <span class="text-right tabular-nums"><span class="text-ink">{formatHms(z.secs)}</span> <span class="text-faint">{Math.round(z.share * 100)}%</span></span>
              </div>
            {/each}
          </div>
          {#if zones[0]?.range}
            <p class="mt-4 text-[11px] text-faint">Zones: {zones.map((z) => `${z.zone}: ${z.range}`).join(" · ")} bpm (Garmin)</p>
          {/if}
        {:else}
          <p class="text-sm text-muted">No heart rate data.</p>
        {/if}
      </Card>
    </div>
  </div>

  {#if analysis.length || efforts.length}
    <div class="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1.6fr_1fr]">
      <Card title="Analysis">
        <div class="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
          {#each analysis as x (x.label)}
            <div>
              <p class="text-[11px] text-muted">{x.label}</p>
              <p class="figures mt-0.5 text-xl font-semibold">{x.value}</p>
              <p class="mt-1 text-xs text-faint">{x.note}</p>
            </div>
          {/each}
        </div>
      </Card>
      {#if efforts.length}
        <Card title="Best efforts in this run">
          <table class="w-full text-sm">
            <tbody class="tabular-nums">
              {#each efforts as e (e.d)}
                <tr class="border-t border-line first:border-0">
                  <td class="py-1.5 text-muted">{BEST_EFFORT_LABELS[e.d]}</td>
                  <td class="py-1.5 text-right font-semibold">{formatHms(e.s)}</td>
                  <td class="py-1.5 text-right text-muted">{formatPace(e.s / (e.d / 1000))} <span class="text-faint">/km</span></td>
                </tr>
              {/each}
            </tbody>
          </table>
          <p class="mt-3 text-xs text-faint">Fastest stretch of each distance in this run.</p>
        </Card>
      {/if}
    </div>
  {/if}

  {#if t}
    <Card class="mt-4">
      <div class="mb-3 flex h-5 flex-wrap items-baseline gap-x-5 text-xs text-muted tabular-nums">
        {#if hoverInfo}
          <span><span class="text-ink">{hoverInfo.km.toFixed(2)}</span> km</span>
          <span><span class="text-ink">{formatHms(hoverInfo.time)}</span></span>
          {#if hoverInfo.alt != null}<span><span class="text-ink">{Math.round(hoverInfo.alt)}</span> m</span>{/if}
          {#if hoverInfo.hr != null}<span><span class="text-ink">{hoverInfo.hr}</span> bpm</span>{/if}
          {#if hoverInfo.pace != null}<span><span class="text-ink">{formatPace(hoverInfo.pace)}</span> /km</span>{/if}
        {:else}
          <span class="text-faint">Hover the charts to follow the route on the map.</span>
        {/if}
      </div>
      <div class="flex flex-col gap-3">
        {#if hasAlt}
          <TraceChart x={km} values={t.alt} color={COLORS.context} label="Elevation (m)" format={(v) => `${Math.round(v)}`} area height={130} bind:hover />
        {/if}
        {#if hasHr}
          <TraceChart x={km} values={t.hr} color={COLORS.accent} label="Heart rate (bpm)" format={(v) => `${Math.round(v)}`} height={120} bind:hover />
        {/if}
        <TraceChart x={km} values={pace} color={COLORS.accent} label="Pace (/km)" format={formatPace} invert height={120} domain={paceScale?.domain} ticks={paceScale?.ticks} bind:hover />
      </div>
    </Card>
  {:else if data?.error}
    <p class="mt-4 text-sm text-bad">The FIT file could not be read: {data.error}</p>
  {/if}

  {#if data && data.laps.length > 1}
    <Card title="Laps" class="mt-4">
      <table class="w-full text-sm">
        <thead class="text-left text-[11px] text-muted">
          <tr>
            <th class="py-2 font-medium">Lap</th>
            <th class="py-2 text-right font-medium">Distance</th>
            <th class="py-2 text-right font-medium">Time</th>
            <th class="py-2 text-right font-medium">Pace</th>
            <th class="py-2 text-right font-medium">GAP</th>
            <th class="py-2 text-right font-medium">Avg HR</th>
            <th class="py-2 text-right font-medium">Max HR</th>
            <th class="py-2 text-right font-medium">Elev.</th>
            <th class="py-2 text-right font-medium">Cadence</th>
          </tr>
        </thead>
        <tbody class="tabular-nums">
          {#each data.laps as l (l.index)}
            <tr class="border-t border-line">
              <td class="py-1.5 text-muted">{l.index}</td>
              <td class="py-1.5 text-right">{formatKm(l.distanceM)} <span class="text-faint">km</span></td>
              <td class="py-1.5 text-right">{formatHms(l.timerS)}</td>
              <td class="py-1.5 text-right font-medium">{formatPace(paceSecPerKm(l.avgSpeed))}</td>
              <td class="py-1.5 text-right text-muted">{formatPace(paceSecPerKm(l.gapSpeed))}</td>
              <td class="py-1.5 text-right">{l.avgHr ?? "–"}</td>
              <td class="py-1.5 text-right text-muted">{l.maxHr ?? "–"}</td>
              <td class="py-1.5 text-right text-muted">+{l.ascentM ?? 0} / −{l.descentM ?? 0}</td>
              <td class="py-1.5 text-right text-muted">{l.avgCadence ?? "–"}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </Card>
  {/if}
{/if}
