<script lang="ts">
  import MoreRows from "$lib/components/MoreRows.svelte";
  import { Rows } from "$lib/rows.svelte";
  import { isTauri } from "@tauri-apps/api/core";
  import { bandOf, listBodyBattery, loadReadiness, mean, normalRange, rollingMean, type BodyBatteryDay, type FactorKey, type HealthDay, type Readiness } from "@fenix/core";
  import { Activity, Dumbbell, Gauge, HeartPulse, Moon } from "@lucide/svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import Glow from "$lib/components/Glow.svelte";
  import MetricRow from "$lib/components/MetricRow.svelte";
  import Ring from "$lib/components/Ring.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import TrendKey from "$lib/components/TrendKey.svelte";
  import RangeTabs from "$lib/components/RangeTabs.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import BodyBatteryDayChart from "$lib/charts/BodyBatteryDay.svelte";
  import HeartRateDayChart from "$lib/charts/HeartRateDay.svelte";
  import TimeChart from "$lib/charts/TimeChart.svelte";
  import { COLORS } from "$lib/charts/palette";
  import { bandColor, partialNote, watchDay } from "$lib/day.svelte";
  import { loadRange, period } from "$lib/health.svelte";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { count, per, slots } from "$lib/aggregate";
  import { errorMessage, formatDuration, formatShortDay } from "$lib/format";

  const native = isTauri();

  let data = $state<{ days: HealthDay[]; start: string; end: string } | null>(null);
  let scores = $state<Map<string, Readiness>>(new Map());
  let bodyBattery = $state<BodyBatteryDay[]>([]);
  let loading = $state(false);

  const BB_VIEWS = [{ id: "day", label: "Day" }, { id: "period", label: "Period" }] as const;
  let bbView = $state<(typeof BB_VIEWS)[number]["id"]>("day");

  $effect(() => {
    const range = period.range;
    void syncStatus.version;
    if (!native) return;
    loading = true;
    loadRange(range)
      .then(async (r) => {
        const { db } = await getDb();
        const [{ days }, levels] = await Promise.all([loadReadiness(db, r.start, r.end), listBodyBattery(db, r.start, r.end)]);
        bodyBattery = levels;
        scores = new Map(days.map((d) => [d.date, d]));
        data = r;
      })
      .catch((e) => (appState.dbError = errorMessage(e)))
      .finally(() => (loading = false));
  });

  const days = $derived(data?.days ?? []);
  const s = $derived(data ? slots(data.days, data.start, data.end) : null);
  const b = $derived(s?.buckets ?? []);

  // Recovery per slot, one series per band; paler when no night was recorded (load and stress only).
  const score = $derived(per(b, (d) => scores.get(d.date)?.score));
  const nightsIn = $derived(b.map((x) => x.items.filter((d) => scores.get(d.date)?.night).length));
  const BANDS = [
    { key: "high", label: "67 and above", color: COLORS.high },
    { key: "medium", label: "34 to 66", color: COLORS.medium },
    { key: "low", label: "Under 34", color: COLORS.low },
  ] as const;
  const bandSeries = $derived(
    [true, false].flatMap((night) =>
      BANDS.map((band) => ({
        label: band.label,
        color: band.color,
        opacity: night ? 1 : 0.5,
        values: score.map((v, i) => (v != null && nightsIn[i]! > 0 === night && bandOf(Math.round(v)).key === band.key ? v : null)),
      })),
    ),
  );
  const readyNights = $derived(days.filter((d) => scores.get(d.date)?.night).length);

  const hrvNight = $derived(per(b, (d) => d.hrv?.lastNightAvg));
  const hrvWeek = $derived(per(b, (d) => d.hrv?.weeklyAvg));
  const bandLo = $derived(per(b, (d) => d.hrv?.baselineBalancedLow));
  const bandHi = $derived(per(b, (d) => d.hrv?.baselineBalancedUpper));
  const rhr = $derived(per(b, (d) => d.restingHr));
  const rhrAvg7 = $derived(rollingMean(rhr, s?.unit === "day" ? 7 : 1, s?.unit === "day" ? 3 : 1));
  const rhrRange = $derived(normalRange(rhr, 0.02));
  const bbMin = $derived(per(b, (d) => (d.fullDay ? d.daily?.bodyBatteryMin : null)));
  const bbMax = $derived(per(b, (d) => (d.fullDay ? d.daily?.bodyBatteryMax : null)));
  const stress = $derived(per(b, (d) => (d.fullDay ? d.daily?.stressAvg : null)));

  const worn = $derived(per(b, (d) => (d.wornMin == null ? null : d.wornMin / 60)));
  const wornNight = $derived(worn.map((v, i) => (nightsIn[i] ? v : null)));
  const wornDay = $derived(worn.map((v, i) => (nightsIn[i] ? null : v)));

  const hrvDays = $derived(days.filter((d) => d.hrv?.lastNightAvg != null));
  const fullDays = $derived(days.filter((d) => d.fullDay));
  const leftOutRhr = $derived(days.filter((d) => d.daily?.hrResting != null && d.restingHr == null).length);

  const slotLabel = $derived(s?.unit === "week" ? "weekly avg" : "");
  const r = (v: number | null | undefined) => (v == null ? "N/A" : String(Math.round(v)));

  // ---- the day shown ----
  const day = watchDay();
  const v = $derived(day.view);
  const factor = (key: FactorKey) => v!.recovery.factors.find((f) => f.key === key)!;

  const tableDays = $derived(
    [...days].reverse().filter((d) => d.hrv?.lastNightAvg != null || d.restingHr != null || d.fullDay),
  );
  const dayRows = new Rows(() => tableDays);
</script>

<PageHeader title="Recovery" daily />

{#if !native}
  <p class="text-sm text-muted">Health data is available in the app.</p>
{:else if v}
  {@const today = v.recovery.score}
  {@const color = bandColor(v.recovery.band?.tone)}
  <Glow lights={[{ color, x: 24, strength: today == null ? 0 : v.recovery.night ? 1 : 0.6 }]} />
  <section class="mb-4 grid items-center gap-10 lg:grid-cols-[5fr_6fr]">
    <div class="grid justify-items-center py-2">
      <Ring size={280} label="Recovery" fill={today == null ? null : today / 100} {color} value={today == null ? "N/A" : String(today)} unit={today == null ? undefined : "%"}
        partial={!v.recovery.night} ariaLabel={today == null ? "No recovery score" : `Recovery ${today} %, ${v.recovery.band!.label}`} />
      {#if partialNote(v.recovery)}
        <p class="mt-3 max-w-[34ch] text-center text-xs text-faint">Partial score, {partialNote(v.recovery)}: the other measures carry it.</p>
      {/if}
    </div>
    <Card>
      <div class="-mt-3">
        <MetricRow icon={Activity} label="HRV" value={r(v.health.hrv?.lastNightAvg)} unit="ms" detail={factor("hrv").detail} trend={v.trends.hrv} />
        <MetricRow icon={HeartPulse} label="Resting HR" value={r(v.health.restingHr)} unit="bpm" detail={factor("rhr").detail} trend={v.trends.restingHr} />
        <MetricRow icon={Moon} label="Sleep" value={r(v.sleep?.performance)} unit="%" detail={factor("sleep").detail} trend={v.trends.sleepPerformance} />
        <MetricRow icon={Dumbbell} label="Training load" value={v.load?.ratio?.toFixed(2) ?? "N/A"} detail={factor("load").detail} />
        <MetricRow icon={Gauge} label="Stress, day before" value={factor("stress").score == null ? "N/A" : factor("stress").detail.match(/\d+/)![0]} detail={factor("stress").detail} />
      </div>
      <TrendKey />
    </Card>
  </section>
  <Tip items={[v?.messages.recovery]} expected={v?.date === appState.today} />
  {#if v.heartRate}
    {@const hr = v.heartRate}
    <Card title="Heart rate" aside="{hr.minHr ?? 'N/A'} to {hr.maxHr ?? 'N/A'} bpm, watch worn {formatDuration(hr.wornS)}" class="mt-4">
      <HeartRateDayChart day={hr} activities={v.activities} restingHr={v.health.restingHr} />
      <p class="mt-3 text-xs text-faint">Every 2 minutes while the watch was worn, nothing while it was off{v.activities.length ? ". Activities are shaded in blue" : ""}.</p>
    </Card>
  {/if}
{/if}

<!-- After the day, so the page does not jump while it loads. -->
{#if v && data && s}
  <div class="mt-10 mb-4 flex items-center justify-between">
    <h2 class="text-[19px] font-semibold">Trends</h2>
    <RangeTabs bind:value={period.range} />
  </div>
  <div class="flex flex-col gap-4 transition-opacity {loading ? 'opacity-60' : ''}">
    <Card title="Recovery" aside="{count(readyNights, 'day')} of {days.length} with a recorded night, the others are paler">
      <TimeChart
        dates={s.dates}
        unit={s.unit}
        height={200}
        yDomain={[0, 100]}
        yTicks={[0, 34, 67, 100]}
        legend={false}
        ariaLabel="Daily recovery score, with or without a recorded night"
        layers={[{ kind: "stack", series: bandSeries, fade: true }]}
        tooltip={(i) => {
          const value = score[i];
          if (value == null) return [];
          const band = BANDS.find((x) => x.key === bandOf(Math.round(value)).key)!;
          return [
            { label: `${bandOf(Math.round(value)).label.toLowerCase()} ${slotLabel}`.trim(), value: `${Math.round(value)} %`, color: band.color, key: "rect" },
            { label: "nights recorded", value: String(nightsIn[i]) },
          ];
        }}
      />
      <p class="mt-3 text-xs text-faint">
        Each measure against your own normal of the last 90 days: HRV counts for 30, sleep 25, training load 20, resting HR 15, stress 10. A missing one is left out.
      </p>
    </Card>

    <Card title="HRV" aside={hrvDays.length ? `average ${r(mean(hrvDays.map((d) => d.hrv!.lastNightAvg)))} ms over ${count(hrvDays.length, "night")}` : undefined}>
      <TimeChart
        dates={s.dates}
        unit={s.unit}
        height={230}
        yFormat={(v) => `${v}`}
        ariaLabel="Nightly HRV in milliseconds, with Garmin's 7-night average and balanced range"
        layers={[
          { kind: "band", label: "Garmin balanced range", color: COLORS.muted, lo: bandLo, hi: bandHi },
          { kind: "line", label: "7-night average (Garmin)", color: COLORS.vital, values: hrvWeek },
          { kind: "line", label: "Nightly HRV", color: COLORS.vital, values: hrvNight, dots: s.unit === "day" },
        ]}
        tooltip={(i) =>
          [
            hrvNight[i] != null && { label: `nightly ${slotLabel}`.trim(), value: `${r(hrvNight[i])} ms`, color: COLORS.vital },
            hrvWeek[i] != null && { label: "7-night avg", value: `${r(hrvWeek[i])} ms`, color: COLORS.vital },
            bandLo[i] != null && { label: "balanced range", value: `${r(bandLo[i])} to ${r(bandHi[i])}`, color: COLORS.faint, key: "rect" as const },
          ].filter((x) => !!x)}
      />
      <p class="mt-3 text-xs text-faint">Milliseconds, measured during sleep. Garmin sets the balanced range after about 3 weeks of nights.</p>
    </Card>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card title="Resting heart rate">
        <TimeChart
          dates={s.dates}
          unit={s.unit}
          height={200}
          ariaLabel="Resting heart rate on days with a recorded night"
          layers={[
            ...(rhrRange ? [{ kind: "band" as const, label: `Usual ${r(rhrRange.low)} to ${r(rhrRange.high)}`, color: COLORS.muted, lo: rhr.map(() => rhrRange.low), hi: rhr.map(() => rhrRange.high) }] : []),
            ...(s.unit === "day" ? [{ kind: "line" as const, label: "Morning", color: COLORS.vital, values: rhr, dots: true }] : []),
            { kind: "line" as const, label: s.unit === "day" ? "7-day average" : "Weekly average", color: COLORS.vital, values: s.unit === "day" ? rhrAvg7 : rhr, bridge: 3 },
          ]}
          tooltip={(i) =>
            [
              rhr[i] != null && { label: `bpm ${slotLabel}`.trim(), value: r(rhr[i]) },
              s.unit === "day" && rhrAvg7[i] != null && { label: "7-day average", value: r(rhrAvg7[i]) },
            ].filter((x) => !!x)}
        />
        <p class="mt-3 text-xs text-faint">
          Beats per minute, only on days with a recorded night{leftOutRhr ? ` (${count(leftOutRhr, "other day")} left out: without the night, Garmin's value reads too high)` : ""}.
        </p>
      </Card>

      <Card>
        <div class="-mt-1.5 mb-3 flex items-center justify-between">
          <h2 class="eyebrow">Body Battery</h2>
          <Segmented options={BB_VIEWS} bind:value={bbView} label="Body Battery view" />
        </div>
        {#if bbView === "day"}
          <BodyBatteryDayChart days={bodyBattery} />
        {:else}
          <TimeChart
            dates={s.dates}
            unit={s.unit}
            height={200}
            yDomain={[0, 100]}
            yTicks={[0, 25, 50, 75, 100]}
            ariaLabel="Daily Body Battery range, lowest to highest"
            layers={[{ kind: "range", label: "Daily range", color: COLORS.accent, lo: bbMin, hi: bbMax }]}
            tooltip={(i) => (bbMin[i] == null ? [] : [{ label: `lowest → highest ${slotLabel}`.trim(), value: `${r(bbMin[i])} → ${r(bbMax[i])}` }])}
          />
          <p class="mt-3 text-xs text-faint">Lowest to highest level of the day, on days worn 12 h or more.</p>
        {/if}
      </Card>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card title="Stress">
        <TimeChart
          dates={s.dates}
          unit={s.unit}
          height={200}
          yDomain={[0, 100]}
          yTicks={[0, 25, 50, 75, 100]}
          ariaLabel="Average daily stress level"
          layers={[{ kind: "stack", fade: true, series: [{ label: "Average stress", color: COLORS.vital, values: stress }] }]}
          tooltip={(i) => (stress[i] == null ? [] : [{ label: `average stress ${slotLabel}`.trim(), value: r(stress[i]) }])}
        />
        <p class="mt-3 text-xs text-faint">Garmin stress level (0 to 100) averaged over the day, on days worn 12 h or more.</p>
      </Card>

      <Card title="Watch wear">
        <TimeChart
          dates={s.dates}
          unit={s.unit}
          height={200}
          yDomain={[0, 24]}
          yTicks={[0, 6, 12, 18, 24]}
          yFormat={(v) => `${v} h`}
          ariaLabel="Hours the watch was worn per day"
          layers={[{ kind: "stack", series: [
            { label: "Night recorded", color: COLORS.sleep, values: wornNight },
            { label: "Daytime only", color: COLORS.faint, values: wornDay },
          ] }]}
          tooltip={(i) => (worn[i] == null ? [] : [{ label: `worn ${slotLabel}`.trim(), value: formatDuration(worn[i]! * 3600), color: nightsIn[i] ? COLORS.sleep : COLORS.faint, key: "rect" }])}
        />
      </Card>
    </div>

    <Card title="Days" aside="{count(fullDays.length, 'day')} worn 12 h or more, of {days.length}">
      {#if tableDays.length}
        <div>
          <table class="data-table w-full text-sm">
            <thead class="text-left text-[11px] text-muted">
              <tr>
                <th class="py-2 font-medium">Day</th>
                <th class="py-2 text-right font-medium">HRV (ms)</th>
                <th class="py-2 text-right font-medium">7-night avg</th>
                <th class="py-2 text-right font-medium">Resting HR</th>
                <th class="py-2 text-right font-medium">Body Battery</th>
                <th class="py-2 text-right font-medium">Stress</th>
                <th class="py-2 text-right font-medium">Worn</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              {#each dayRows.shown as d (d.date)}
                <tr>
                  <td class="py-1.5 text-muted">{formatShortDay(d.date)}</td>
                  <td class="py-1.5 text-right font-medium">{d.hrv?.lastNightAvg ?? "N/A"}</td>
                  <td class="py-1.5 text-right text-muted">{d.hrv?.weeklyAvg ?? "N/A"}</td>
                  <td class="py-1.5 text-right">{d.restingHr ?? "N/A"}</td>
                  <td class="py-1.5 text-right">{d.fullDay && d.daily?.bodyBatteryMin != null ? `${d.daily.bodyBatteryMin} to ${d.daily.bodyBatteryMax}` : "N/A"}</td>
                  <td class="py-1.5 text-right">{d.fullDay ? (d.daily?.stressAvg ?? "N/A") : "N/A"}</td>
                  <td class="py-1.5 text-right text-muted">{d.wornMin != null ? formatDuration(d.wornMin * 60) : "N/A"}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          <MoreRows rows={dayRows} />
        </div>
      {:else}
        <p class="text-sm text-muted">No reliable reading in this period.</p>
      {/if}
    </Card>
  </div>
{/if}
