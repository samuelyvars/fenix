<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import {
    addDays, BEST_EFFORT_DISTANCES, BEST_EFFORT_LABELS, bucketDays, bucketUnit, efficiency, formVerdict, intensity,
    isSteady, loadActivityStats, loadSeries, localToday, maxDate, mean, paceSecPerKm, ratioVerdict, records, totals,
    vo2maxHistory, weeks, STRAIN_MAX, strain, type ActivityStats, type Verdict,
  } from "@fenix/core";
  import { Flame, Footprints, HeartPulse, Mountain, Zap } from "@lucide/svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import Stat from "$lib/components/Stat.svelte";
  import Glow from "$lib/components/Glow.svelte";
  import MetricRow from "$lib/components/MetricRow.svelte";
  import Ring from "$lib/components/Ring.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import TrendKey from "$lib/components/TrendKey.svelte";
  import RangeTabs from "$lib/components/RangeTabs.svelte";
  import IntensityBar from "$lib/components/IntensityBar.svelte";
  import TimeChart from "$lib/charts/TimeChart.svelte";
  import { COLORS, LOAD_COLORS, SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { watchDay } from "$lib/day.svelte";
  import { getDb } from "$lib/db";
  import { RANGES, period } from "$lib/health.svelte";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatDuration, formatHms, formatInt, formatKm, formatPace, formatShortDay } from "$lib/format";

  const native = isTauri();
  let acts = $state<ActivityStats[]>([]);
  let vo2 = $state<{ date: string; value: number }[]>([]);
  let loaded = $state(false);

  $effect(() => {
    void syncStatus.version;
    if (!native) return;
    (async () => {
      const { db } = await getDb();
      [acts, vo2] = await Promise.all([loadActivityStats(db), vo2maxHistory(db)]);
      loaded = true;
    })().catch((e) => (appState.dbError = errorMessage(e)));
  });

  const today = localToday();
  const first = $derived(acts[0]?.date ?? today);
  // Fitness and fatigue are computed from the first activity, whatever the range shown.
  const series = $derived(loadSeries(acts.map((a) => ({ date: a.date, load: a.trainingLoad })), first, today));
  const now = $derived(series.at(-1) ?? null);

  const start = $derived.by(() => {
    const preset = RANGES.find((r) => r.id === period.range)!;
    return preset.days ? maxDate(addDays(today, -(preset.days - 1)), first) : first;
  });
  const unit = $derived(bucketUnit(start, today));
  const shown = $derived(series.filter((d) => d.date >= start));
  const slotsArr = $derived(unit === "day" ? shown.map((d) => ({ start: d.date, items: [d] })) : bucketDays(shown, "week"));
  const dates = $derived(slotsArr.map((b) => b.start));
  /** Value at the end of each slot (fitness is a running state, not something to sum). */
  const endOf = <K extends "fitness" | "fatigue" | "form" | "ratio">(k: K) => slotsArr.map((b) => b.items.at(-1)?.[k] ?? null);
  const fitness = $derived(endOf("fitness"));
  const fatigue = $derived(endOf("fatigue"));
  const form = $derived(endOf("form"));
  const ratio = $derived(endOf("ratio"));
  /** Strain of each day; by week, the average of the training days. */
  const strains = $derived(slotsArr.map((b) => mean(b.items.filter((d) => d.load > 0).map((d) => strain(d.load)))));
  const constant = (v: number) => dates.map(() => v);
  /** Round ticks for the form, 0 always included: steps of 10, 20 or 25 for at most 6 ticks. */
  const formScale = $derived.by(() => {
    const vals = form.filter((v): v is number => v != null);
    const lo = Math.min(-10, ...vals), hi = Math.max(5, ...vals);
    const step = [10, 20, 25, 50].find((s) => (Math.ceil(hi / s) - Math.floor(lo / s)) <= 5) ?? 50;
    const domain: [number, number] = [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
    const ticks: number[] = [];
    for (let v = domain[0]; v <= domain[1]; v += step) ticks.push(v);
    return { domain, ticks };
  });

  const inRange = $derived(acts.filter((a) => a.date >= start));
  const wk = $derived(weeks(inRange, start, today));
  const wkDates = $derived(wk.map((w) => w.start));
  const wkKm = (sport: "road" | "trail" | "other") => wk.map((w) => w.acts.filter((a) => a.sport === sport).reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000 || null);
  const wkTotals = $derived(wk.map((w) => totals(w.acts)));

  /** Mean of per-activity values inside each chart slot. */
  function perSlot(items: { date: string; v: number | null }[]) {
    return slotsArr.map((b) => {
      const end = unit === "day" ? b.start : addDays(b.start, 6);
      return mean(items.filter((x) => x.date >= b.start && x.date <= end).map((x) => x.v));
    });
  }
  const steadyRoad = $derived(inRange.filter((a) => a.sport === "road" && isSteady(a)));
  const eff = $derived(perSlot(steadyRoad.map((a) => ({ date: a.date, v: efficiency(a) }))));
  const vo2Slots = $derived(perSlot(vo2.filter((v) => v.date >= start).map((v) => ({ date: v.date, v: v.value }))));
  const vo2Latest = $derived(vo2.at(-1) ?? null);

  const zones = $derived(intensity(inRange));
  const rec = $derived(records(acts));
  const rangeTotals = $derived(totals(inRange));

  // Period comparisons (fixed, whatever the range).
  const between = (a: string, b: string) => totals(acts.filter((x) => x.date >= a && x.date <= b));
  const monthStart = today.slice(0, 8) + "01";
  const lastYear = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
  const comparisons = $derived([
    { title: "Last 4 weeks", vs: "4 weeks before", a: between(addDays(today, -27), today), b: between(addDays(today, -55), addDays(today, -28)) },
    { title: "This month so far", vs: "Same days last year", a: between(monthStart, today), b: between(lastYear(monthStart), lastYear(today)) },
  ]);
  const compareRows = [
    { label: "Activities", pick: (t: ReturnType<typeof totals>) => t.count, fmt: (v: number) => String(v) },
    { label: "Distance", pick: (t: ReturnType<typeof totals>) => t.distanceM / 1000, fmt: (v: number) => `${formatInt(v)} km` },
    { label: "Elevation gain", pick: (t: ReturnType<typeof totals>) => t.ascentM, fmt: (v: number) => `${formatInt(v)} m` },
    { label: "Moving time", pick: (t: ReturnType<typeof totals>) => t.timeS, fmt: (v: number) => formatDuration(v) },
    { label: "Effort-km", pick: (t: ReturnType<typeof totals>) => t.effortKm, fmt: (v: number) => formatInt(v) },
    { label: "Load", pick: (t: ReturnType<typeof totals>) => t.load, fmt: (v: number) => formatInt(v) },
  ];
  const delta = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : "−"}${Math.round((Math.abs(a - b) / b) * 100)} %` : a > 0 ? "new" : "N/A");

  const fv = $derived(now ? formVerdict(now.form) : null);
  const rv = $derived(now ? ratioVerdict(now.ratio) : null);
  const toneClass = (v: Verdict | null) => (!v ? "text-muted" : v.tone === "good" ? "text-good" : v.tone === "warn" ? "text-warn" : v.tone === "bad" ? "text-bad" : "text-ink");
  const r0 = (v: number | null | undefined) => (v == null ? "N/A" : String(Math.round(v)));
  const signed = (v: number | null | undefined) => (v == null ? "N/A" : `${v > 0.5 ? "+" : ""}${Math.round(v)}`);

  // ---- the day shown ----
  const day = watchDay();
  const v = $derived(day.view);
  const hm = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.round((seconds % 3600) / 60)).padStart(2, "0")}`;
</script>

<PageHeader title="Strain" daily />

{#if !native}
  <p class="text-sm text-muted">Strain is available in the app.</p>
{:else if v}
  {@const e = v.effort}
  {@const d = v.health.daily}
  <Glow lights={[{ color: COLORS.strain, x: 24, strength: 0.35 + 0.65 * Math.min(1, e.strain / 12) }]} />
  <section class="mb-4 grid items-center gap-10 lg:grid-cols-[5fr_6fr]">
    <div class="grid justify-items-center py-2">
      <Ring size={280} label="Day strain" fill={e.strain / STRAIN_MAX} color={COLORS.strain} value={e.strain.toFixed(1)}
        target={v.strainTarget && [v.strainTarget[0] / STRAIN_MAX, v.strainTarget[1] / STRAIN_MAX]} ariaLabel="Strain {e.strain} out of {STRAIN_MAX}" />
    </div>
    {#if !v.activities.length}
      {@const planned = v.plan.find((r) => r.status === "today")}
      <Card>
        <p class="text-[22px] leading-tight font-semibold">{planned ? "No training yet" : v.plan.some((r) => r.status === "rest") ? "Rest day" : "No training"}</p>
        <p class="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-muted">
          {#if planned}Planned: {planned.session.title}. Strain counts your activities: it rises once the watch has recorded one.
          {:else}Nothing recorded {v.date === appState.today ? "so far today" : "that day"}. Days off are when the training sinks in.{/if}
        </p>
        <div class="mt-3 -mb-3">
          <MetricRow icon={Footprints} label="Steps" value={formatInt(d?.steps)}
            detail={d?.intensityModerateMin != null || d?.intensityVigorousMin != null ? `${(d.intensityModerateMin ?? 0) + (d.intensityVigorousMin ?? 0)} intensity minutes, ${d.intensityVigorousMin ?? 0} vigorous` : undefined} trend={v.trends.steps} />
        </div>
      </Card>
    {:else}
    <Card>
      <div class="-mt-3">
        <MetricRow icon={HeartPulse} label="Zones 1 to 3" value={e.lowZonesS ? hm(e.lowZonesS) : "N/A"} trend={v.trends.lowZones} format={hm} />
        <MetricRow icon={Zap} label="Zones 4 and 5" value={e.highZonesS ? hm(e.highZonesS) : "N/A"} trend={v.trends.highZones} format={hm} />
        <MetricRow icon={Flame} label="Training load" value={e.load ? String(Math.round(e.load)) : "N/A"} trend={v.trends.load} />
        <MetricRow icon={Mountain} label="Elevation gain" value={e.ascentM ? formatInt(e.ascentM) : "N/A"} unit="m" trend={v.trends.ascent} />
        <MetricRow icon={Footprints} label="Steps" value={formatInt(d?.steps)}
          detail={d?.intensityModerateMin != null || d?.intensityVigorousMin != null ? `${(d.intensityModerateMin ?? 0) + (d.intensityVigorousMin ?? 0)} intensity minutes, ${d.intensityVigorousMin ?? 0} vigorous` : undefined} trend={v.trends.steps} />
      </div>
      <TrendKey neutral />
    </Card>
    {/if}
  </section>
  <Tip items={[v?.messages.strain]} />
{/if}

<!-- After the day, so the page does not jump while it loads. -->
{#if v && loaded && !acts.length}
  <p class="mt-8 text-sm text-muted">No activity yet: strain and fitness are computed from your activities.</p>
{:else if v && loaded && now}
  <div class="mt-10 mb-4 flex items-center justify-between">
    <h2 class="text-[19px] font-semibold">Trends</h2>
    <RangeTabs bind:value={period.range} />
  </div>
  <div class="flex flex-col gap-4">
    <Card title={unit === "week" ? "Strain · weekly average of training days" : "Daily strain"} aside="from your activities, 0 to {STRAIN_MAX}">
      <TimeChart
        {dates}
        {unit}
        height={200}
        yDomain={[0, STRAIN_MAX]}
        yTicks={[0, 7, 14, 21]}
        ariaLabel="Strain per day"
        layers={[{ kind: "stack", fade: true, series: [{ label: "Strain", color: COLORS.strain, values: strains }] }]}
        tooltip={(i) => [{ label: "strain", value: strains[i] != null ? strains[i]!.toFixed(1) : "Rest", color: COLORS.strain, key: "rect" }]}
      />
    </Card>
    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Stat label="Fitness" value={r0(now.fitness)} detail="Load over 6 weeks (CTL)" />
      <Stat label="Fatigue" value={r0(now.fatigue)} detail="Load over 7 days (ATL)" />
      <div class="panel px-6 py-5">
        <p class="text-[13px] text-muted">Form this morning</p>
        <p class="figures mt-2 text-[28px] leading-none">{signed(now.form)}<span class="ml-2 text-sm font-medium {toneClass(fv)}">{fv?.label}</span></p>
        <p class="mt-2 text-xs text-muted">{fv?.text}</p>
      </div>
      <div class="panel px-6 py-5">
        <p class="text-[13px] text-muted">Load ratio</p>
        <p class="figures mt-2 text-[28px] leading-none">{now.ratio != null ? now.ratio.toFixed(2) : "N/A"}<span class="ml-2 text-sm font-medium {toneClass(rv)}">{rv?.label ?? ""}</span></p>
        <p class="mt-2 text-xs text-muted">{rv?.text ?? "Needs at least 4 sessions in the last 4 weeks."}</p>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card title="Fitness and fatigue">
        <TimeChart
          {dates}
          {unit}
          ariaLabel="Fitness and fatigue"
          layers={[
            { kind: "line", label: "Fitness (6 weeks)", color: LOAD_COLORS.fitness, values: fitness },
            { kind: "line", label: "Fatigue (7 days)", color: LOAD_COLORS.fatigue, values: fatigue },
          ]}
          tooltip={(i) => [
            { label: "Fitness", value: r0(fitness[i]), color: LOAD_COLORS.fitness },
            { label: "Fatigue", value: r0(fatigue[i]), color: LOAD_COLORS.fatigue },
          ]}
        />
        <p class="mt-3 text-xs text-faint">From Garmin's training load of each activity, since your first one on {formatShortDay(first)}.</p>
      </Card>
      <Card title="Form">
        <TimeChart
          {dates}
          {unit}
          ariaLabel="Form"
          yDomain={formScale.domain}
          yTicks={formScale.ticks}
          layers={[
            { kind: "band", label: "Neutral (−10 to +5)", color: COLORS.context, lo: constant(-10), hi: constant(5) },
            { kind: "line", label: "Form", color: COLORS.strain, values: form },
          ]}
          tooltip={(i) => [{ label: form[i] != null ? formVerdict(form[i]!).label : "", value: signed(form[i]), color: COLORS.strain }]}
        />
        <p class="mt-3 text-xs text-faint">Fitness − fatigue. Below −30 for long: plan easy days. Above +5: fresh, good before a race.</p>
      </Card>

      <Card title="Load ratio">
        <TimeChart
          {dates}
          {unit}
          ariaLabel="Load ratio"
          yFormat={(v) => v.toFixed(1)}
          layers={[
            { kind: "band", label: "Steady (0.8 to 1.3)", color: COLORS.context, lo: constant(0.8), hi: constant(1.3) },
            { kind: "line", label: "Load ratio", color: COLORS.strain, values: ratio },
          ]}
          tooltip={(i) => [{ label: ratio[i] != null ? ratioVerdict(ratio[i])!.label : "", value: ratio[i] != null ? ratio[i]!.toFixed(2) : "N/A", color: COLORS.strain }]}
        />
        <p class="mt-3 text-xs text-faint">Last 7 days ÷ weekly average of the last 4 weeks, shown from 4 sessions in those weeks. Above 1.5: injury risk rises.</p>
      </Card>
      <Card title="Time in heart rate zones">
        <IntensityBar {...zones} />
        <p class="mt-4 text-xs text-faint">
          {formatDuration(zones.easy + zones.moderate + zones.hard)} with heart rate in this period. Endurance plans usually keep about 80 % easy.
        </p>
      </Card>

      <Card title="Weekly distance">
        <TimeChart
          dates={wkDates}
          unit="week"
          ariaLabel="Weekly distance by sport"
          layers={[{ kind: "stack", series: (["road", "trail", "other"] as const).map((s) => ({ label: SPORT_LABELS[s], color: SPORT_COLORS[s], values: wkKm(s) })) }]}
          tooltip={(i) => [
            ...(["road", "trail", "other"] as const)
              .map((s) => ({ s, km: wk[i]!.acts.filter((a) => a.sport === s).reduce((t, a) => t + (a.distanceM ?? 0), 0) }))
              .filter((x) => x.km > 0)
              .map((x) => ({ label: SPORT_LABELS[x.s], value: `${formatKm(x.km, 1)} km`, color: SPORT_COLORS[x.s], key: "rect" as const })),
            { label: "elevation gain", value: `${formatInt(wkTotals[i]!.ascentM)} m` },
            { label: "effort-km", value: formatInt(wkTotals[i]!.effortKm) },
          ]}
        />
      </Card>
      <Card title="Weekly elevation gain">
        <TimeChart
          dates={wkDates}
          unit="week"
          ariaLabel="Weekly elevation gain"
          layers={[{ kind: "stack", fade: true, series: [{ label: "Elevation gain", color: COLORS.strain, values: wkTotals.map((t) => t.ascentM || null) }] }]}
          tooltip={(i) => [
            { label: "elevation gain", value: `${formatInt(wkTotals[i]!.ascentM)} m`, color: COLORS.strain, key: "rect" },
            { label: "effort-km", value: formatInt(wkTotals[i]!.effortKm) },
          ]}
        />
        <p class="mt-3 text-xs text-faint">
          {formatInt(rangeTotals.ascentM)} m in this period · {formatInt(rangeTotals.effortKm)} effort-km (km + elevation gain ÷ 100).
        </p>
      </Card>

      <Card title="Speed per heartbeat">
        <TimeChart
          {dates}
          {unit}
          ariaLabel="Speed per heartbeat on steady road runs"
          yFormat={(v) => v.toFixed(2)}
          layers={[{ kind: "line", label: "Metres per heartbeat", color: COLORS.strain, values: eff, bridge: dates.length }]}
          tooltip={(i) => [{ label: "m per heartbeat", value: eff[i] != null ? eff[i]!.toFixed(2) : "N/A", color: COLORS.strain }]}
        />
        <p class="mt-3 text-xs text-faint">
          Steady road runs: grade-adjusted pace ÷ heart rate ({steadyRoad.length} runs). Going up means the same heart rate carries you further: aerobic fitness improves.
        </p>
      </Card>
      <Card title="VO2 max">
        <TimeChart
          {dates}
          {unit}
          ariaLabel="VO2 max"
          yFormat={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
          layers={[{ kind: "line", label: "VO2 max", color: COLORS.strain, values: vo2Slots, bridge: dates.length }]}
          tooltip={(i) => [{ label: "VO2 max", value: vo2Slots[i] != null ? vo2Slots[i]!.toFixed(1) : "N/A", color: COLORS.strain }]}
        />
        <p class="mt-3 text-xs text-faint">Garmin's running estimate{vo2Latest ? `: ${vo2Latest.value.toFixed(1)} on ${formatShortDay(vo2Latest.date)}` : ""}.</p>
      </Card>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card title="Road records">
        {#if rec.efforts.size}
          <table class="w-full text-sm">
            <tbody class="tabular-nums">
              {#each BEST_EFFORT_DISTANCES.filter((m) => rec.efforts.has(m)) as m (m)}
                {@const r = rec.efforts.get(m)!}
                <tr class="border-t border-line first:border-0">
                  <td class="py-2 text-muted">{BEST_EFFORT_LABELS[m]}</td>
                  <td class="py-2 text-right font-semibold">{formatHms(r.value)}</td>
                  <td class="py-2 text-right text-muted">{formatPace(r.value / (m / 1000))} <span class="text-faint">/km</span></td>
                  <td class="py-2 pl-4 text-right"><a href="/activities/{r.activity.id}" class="text-muted hover:text-accent">{formatShortDay(r.activity.date)}</a></td>
                </tr>
              {/each}
            </tbody>
          </table>
          <p class="mt-3 text-xs text-faint">Fastest stretch of each distance inside any road run.</p>
        {:else}
          <p class="text-sm text-muted">No road run yet.</p>
        {/if}
      </Card>
      <Card title="Trail records">
        <table class="w-full text-sm">
          <tbody class="tabular-nums">
            {#each [
              { label: "Longest", r: rec.longest, v: (x: number) => `${formatKm(x, 1)} km` },
              { label: "Most climbing", r: rec.mostAscent, v: (x: number) => `${formatInt(x)} m` },
              { label: "Fastest climbing", r: rec.bestClimb, v: (x: number) => `${formatInt(x)} m/h` },
              { label: "Fastest descending", r: rec.bestDescent, v: (x: number) => `${formatPace(paceSecPerKm(x))} /km` },
            ] as row (row.label)}
              <tr class="border-t border-line first:border-0">
                <td class="py-2 text-muted">{row.label}</td>
                <td class="py-2 text-right font-semibold">{row.r ? row.v(row.r.value) : "N/A"}</td>
                <td class="py-2 pl-4 text-right">
                  {#if row.r}<a href="/activities/{row.r.activity.id}" class="text-muted hover:text-accent">{formatShortDay(row.r.activity.date)}</a>{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        <p class="mt-3 text-xs text-faint">Climbing and descending: on slopes steeper than 8 %, at least 10 and 5 minutes.</p>
      </Card>
    </div>

    <Card title="Compared with before">
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {#each comparisons as c, i (c.title)}
          <div class={i > 0 ? "border-t border-white/12 pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6" : "min-w-0"}>
          <table class="w-full text-sm">
            <thead class="text-left text-[11px] text-muted">
              <tr>
                <th class="pb-2 font-medium"></th>
                <th class="pb-2 text-right font-medium text-ink">{c.title}</th>
                <th class="pb-2 text-right font-medium">{c.vs}</th>
                <th class="w-16 pb-2 text-right font-medium">Change</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              {#each compareRows as row (row.label)}
                <tr class="border-t border-line">
                  <td class="py-1.5 text-muted">{row.label}</td>
                  <td class="py-1.5 text-right font-medium">{row.fmt(row.pick(c.a))}</td>
                  <td class="py-1.5 text-right text-muted">{row.fmt(row.pick(c.b))}</td>
                  <td class="py-1.5 text-right text-muted">{delta(row.pick(c.a), row.pick(c.b))}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          </div>
        {/each}
      </div>
    </Card>
  </div>
{/if}
