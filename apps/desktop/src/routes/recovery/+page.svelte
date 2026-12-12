<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { bandOf, loadReadiness, mean, type HealthDay, type Readiness } from "@fenix/core";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import Stat from "$lib/components/Stat.svelte";
  import RangeTabs from "$lib/components/RangeTabs.svelte";
  import TimeChart from "$lib/charts/TimeChart.svelte";
  import { COLORS } from "$lib/charts/palette";
  import { loadRange, period } from "$lib/health.svelte";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { count, per, slots } from "$lib/aggregate";
  import { errorMessage, formatDuration, formatShortDay } from "$lib/format";

  const native = isTauri();

  let data = $state<{ days: HealthDay[]; start: string; end: string } | null>(null);
  let scores = $state<Map<string, Readiness>>(new Map());
  let loading = $state(false);

  $effect(() => {
    const range = period.range;
    void syncStatus.version;
    if (!native) return;
    loading = true;
    loadRange(range)
      .then(async (r) => {
        const { db } = await getDb();
        const { days } = await loadReadiness(db, r.start, r.end);
        scores = new Map(days.map((d) => [d.date, d]));
        data = r;
      })
      .catch((e) => (appState.dbError = errorMessage(e)))
      .finally(() => (loading = false));
  });

  const days = $derived(data?.days ?? []);
  const s = $derived(data ? slots(data.days, data.start, data.end) : null);
  const b = $derived(s?.buckets ?? []);

  // Readiness per slot, split by whether a night was recorded (full score) or not (load and stress only).
  const readyAll = $derived(per(b, (d) => scores.get(d.date)?.score));
  const nightsIn = $derived(b.map((x) => x.items.filter((d) => scores.get(d.date)?.night).length));
  const readyNight = $derived(readyAll.map((v, i) => (nightsIn[i]! > 0 ? v : null)));
  const readyLoad = $derived(readyAll.map((v, i) => (nightsIn[i] === 0 ? v : null)));
  const readyNights = $derived(days.filter((d) => scores.get(d.date)?.night).length);

  const hrvNight = $derived(per(b, (d) => d.hrv?.lastNightAvg));
  const hrvWeek = $derived(per(b, (d) => d.hrv?.weeklyAvg));
  const bandLo = $derived(per(b, (d) => d.hrv?.baselineBalancedLow));
  const bandHi = $derived(per(b, (d) => d.hrv?.baselineBalancedUpper));
  const rhr = $derived(per(b, (d) => d.restingHr));
  const bbMin = $derived(per(b, (d) => (d.fullDay ? d.daily?.bodyBatteryMin : null)));
  const bbMax = $derived(per(b, (d) => (d.fullDay ? d.daily?.bodyBatteryMax : null)));
  const stress = $derived(per(b, (d) => (d.fullDay ? d.daily?.stressAvg : null)));

  const hrvDays = $derived(days.filter((d) => d.hrv?.lastNightAvg != null));
  const rhrDays = $derived(days.filter((d) => d.restingHr != null));
  const fullDays = $derived(days.filter((d) => d.fullDay));
  const leftOutRhr = $derived(days.filter((d) => d.daily?.hrResting != null && d.restingHr == null).length);
  const rhrAvg = $derived(mean(rhrDays.map((d) => d.restingHr)));
  const latestHrv = $derived(hrvDays.at(-1) ?? null);

  const slotLabel = $derived(s?.unit === "week" ? "weekly avg" : "");
  const r = (v: number | null | undefined) => (v == null ? "–" : String(Math.round(v)));
  const tableDays = $derived(
    [...days].reverse().filter((d) => d.hrv?.lastNightAvg != null || d.restingHr != null || d.fullDay),
  );
</script>

<PageHeader title="Recovery">
  <RangeTabs bind:value={period.range} />
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">Health data is available in the app.</p>
{:else if data && s}
  <div class="flex flex-col gap-4 transition-opacity {loading ? 'opacity-60' : ''}">
    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Stat
        label="Latest HRV"
        value={latestHrv ? String(latestHrv.hrv!.lastNightAvg) : "–"}
        unit={latestHrv ? "ms" : undefined}
        detail={latestHrv ? formatShortDay(latestHrv.date) : "No reading in this period"}
      />
      <Stat label="Average HRV" value={r(mean(hrvDays.map((d) => d.hrv!.lastNightAvg)))} unit="ms" detail="over {count(hrvDays.length, 'night')}" />
      <Stat label="Resting HR" value={r(rhrAvg)} unit="bpm" detail="average over {count(rhrDays.length, 'recorded night')}" />
      <Stat label="Full days worn" value={String(fullDays.length)} detail="12 h or more, out of {days.length} days" />
    </div>

    <Card title="Readiness">
      <TimeChart
        dates={s.dates}
        unit={s.unit}
        height={200}
        yDomain={[0, 100]}
        yTicks={[0, 34, 67, 100]}
        ariaLabel="Daily readiness score, with or without a recorded night"
        layers={[
          {
            kind: "stack",
            series: [
              { label: "With a recorded night", color: COLORS.accent, values: readyNight },
              { label: "Training load only", color: COLORS.faint, values: readyLoad },
            ],
          },
        ]}
        tooltip={(i) => {
          const v = readyAll[i];
          if (v == null) return [];
          return [
            { label: `score ${slotLabel}`.trim(), value: `${Math.round(v)} · ${bandOf(v).label}`, color: nightsIn[i] ? COLORS.accent : COLORS.faint, key: "rect" },
            { label: "nights recorded", value: String(nightsIn[i]) },
          ];
        }}
      />
      <p class="mt-3 text-xs text-faint">
        Ready from 67, moderate from 34. {count(readyNights, "day")} of {days.length} with a recorded night: the others rest on training load (and stress when worn all day).
      </p>
    </Card>

    <Card title="HRV">
      <TimeChart
        dates={s.dates}
        unit={s.unit}
        height={230}
        yFormat={(v) => `${v}`}
        ariaLabel="Nightly HRV in milliseconds, with Garmin's 7-night average and balanced range"
        layers={[
          { kind: "band", label: "Garmin balanced range", color: COLORS.muted, lo: bandLo, hi: bandHi },
          { kind: "line", label: "7-night average (Garmin)", color: COLORS.context, values: hrvWeek },
          { kind: "line", label: "Nightly HRV", color: COLORS.accent, values: hrvNight },
        ]}
        tooltip={(i) =>
          [
            hrvNight[i] != null && { label: `nightly ${slotLabel}`.trim(), value: `${r(hrvNight[i])} ms`, color: COLORS.accent },
            hrvWeek[i] != null && { label: "7-night avg", value: `${r(hrvWeek[i])} ms`, color: COLORS.context },
            bandLo[i] != null && { label: "balanced range", value: `${r(bandLo[i])}–${r(bandHi[i])}`, color: COLORS.faint, key: "rect" as const },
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
          layers={[{ kind: "line", label: "Resting HR", color: COLORS.accent, values: rhr }]}
          reference={rhrAvg !== null ? { value: rhrAvg, label: `Average ${Math.round(rhrAvg)}` } : undefined}
          tooltip={(i) => (rhr[i] == null ? [] : [{ label: `bpm ${slotLabel}`.trim(), value: r(rhr[i]) }])}
        />
        <p class="mt-3 text-xs text-faint">
          Beats per minute, only on days with a recorded night{leftOutRhr ? ` (${count(leftOutRhr, "other day")} left out: without the night, Garmin's value reads too high)` : ""}.
        </p>
      </Card>

      <Card title="Body Battery">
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
      </Card>
    </div>

    <Card title="Stress">
      <TimeChart
        dates={s.dates}
        unit={s.unit}
        height={180}
        yDomain={[0, 100]}
        yTicks={[0, 25, 50, 75, 100]}
        ariaLabel="Average daily stress level"
        layers={[{ kind: "stack", series: [{ label: "Average stress", color: COLORS.accent, values: stress }] }]}
        tooltip={(i) => (stress[i] == null ? [] : [{ label: `average stress ${slotLabel}`.trim(), value: r(stress[i]) }])}
      />
      <p class="mt-3 text-xs text-faint">Garmin stress level (0–100) averaged over the day, on days worn 12 h or more.</p>
    </Card>

    <Card title="Days">
      {#if tableDays.length}
        <div class="max-h-[420px] overflow-y-auto">
          <table class="w-full text-sm">
            <thead class="sticky top-0 bg-surface text-left text-[11px] text-muted">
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
              {#each tableDays as d (d.date)}
                <tr class="border-t border-line">
                  <td class="py-1.5 text-muted">{formatShortDay(d.date)}</td>
                  <td class="py-1.5 text-right font-medium">{d.hrv?.lastNightAvg ?? "–"}</td>
                  <td class="py-1.5 text-right text-muted">{d.hrv?.weeklyAvg ?? "–"}</td>
                  <td class="py-1.5 text-right">{d.restingHr ?? "–"}</td>
                  <td class="py-1.5 text-right">{d.fullDay && d.daily?.bodyBatteryMin != null ? `${d.daily.bodyBatteryMin}–${d.daily.bodyBatteryMax}` : "–"}</td>
                  <td class="py-1.5 text-right">{d.fullDay ? (d.daily?.stressAvg ?? "–") : "–"}</td>
                  <td class="py-1.5 text-right text-muted">{d.wornMin != null ? formatDuration(d.wornMin * 60) : "–"}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="text-sm text-muted">No reliable reading in this period.</p>
      {/if}
    </Card>
  </div>
{/if}
