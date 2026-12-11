<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import {
    addDays,
    lastHrvReading,
    lastNight,
    loadHealthDays,
    localToday,
    mean,
    restingHrReadings,
    type HealthDay,
    type Hrv,
    type Sleep,
  } from "@fenix/core";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import SegmentBar from "$lib/charts/SegmentBar.svelte";
  import TimeChart from "$lib/charts/TimeChart.svelte";
  import { COLORS, STAGES } from "$lib/charts/palette";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatClock, formatDuration, formatInt, formatShortDay, formatToday } from "$lib/format";

  const native = isTauri();
  const WEAR_DAYS = 14;

  let today = $state(localToday());
  let days = $state<HealthDay[]>([]);
  let night = $state<Sleep | null>(null);
  let hrvLast = $state<Hrv | null>(null);
  let rhr = $state<{ date: string; value: number }[]>([]);
  let loaded = $state(false);

  async function load() {
    const { db } = await getDb();
    today = localToday();
    [days, night, hrvLast, rhr] = await Promise.all([
      loadHealthDays(db, addDays(today, -(WEAR_DAYS - 1)), today),
      lastNight(db, today),
      lastHrvReading(db, today),
      restingHrReadings(db, today, 11),
    ]);
    loaded = true;
  }

  $effect(() => {
    void syncStatus.version; // reload after each sync
    if (native) load().catch((e) => (appState.dbError = errorMessage(e)));
  });

  const lastNightIsToday = $derived(night?.date === today);
  const hrvIsToday = $derived(hrvLast?.date === today);
  const rhrToday = $derived(rhr[0]?.date === today ? rhr[0] : null);
  const rhrUsual = $derived(mean((rhrToday ? rhr.slice(1) : rhr).slice(0, 10).map((r) => r.value)));
  const yesterday = $derived(days.find((d) => d.date === addDays(today, -1)) ?? null);

  const stageParts = (s: Sleep) => [
    { label: "Deep", color: STAGES[0].color, value: s.deepS ?? 0 },
    { label: "Light", color: STAGES[1].color, value: s.lightS ?? 0 },
    { label: "REM", color: STAGES[2].color, value: s.remS ?? 0 },
    { label: "Awake", color: STAGES[3].color, value: s.awakeS ?? 0 },
  ];
  const qualifier = (q: string | null) => (q ? q.charAt(0) + q.slice(1).toLowerCase() : "");

  /** HRV meter: Garmin's balanced range in the middle, with room on both sides. */
  const meter = $derived.by(() => {
    const h = hrvLast;
    if (!h?.lastNightAvg || h.baselineBalancedLow == null || h.baselineBalancedUpper == null) return null;
    const [lo, hi] = [h.baselineBalancedLow, h.baselineBalancedUpper];
    const pad = (hi - lo) * 0.7;
    const [min, max] = [Math.min(lo - pad, h.lastNightAvg - 5), Math.max(hi + pad, h.lastNightAvg + 5)];
    const pct = (v: number) => ((v - min) / (max - min)) * 100;
    return { left: pct(lo), width: pct(hi) - pct(lo), marker: pct(h.lastNightAvg), lo, hi };
  });

  const hours = (min: number | null) => (min == null ? "–" : formatDuration(min * 60));
  const wear = $derived({
    dates: days.map((d) => d.date),
    night: days.map((d) => (d.sleep && d.wornMin != null ? d.wornMin / 60 : null)),
    dayOnly: days.map((d) => (!d.sleep && d.wornMin != null ? d.wornMin / 60 : null)),
  });
  const nightsRecorded = $derived(days.filter((d) => d.sleep).length);
</script>

<PageHeader title="Today" subtitle={formatToday()}>
  <span class="rounded-full border border-line px-3 py-1 text-xs text-muted">Readiness score in step 6</span>
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">Health data is available in the app.</p>
{:else if loaded}
  <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
    <!-- Last night -->
    <Card title="Last night">
      {#if night && lastNightIsToday}
        <p class="figures text-5xl leading-none font-semibold tracking-tight">{formatDuration(night.sleepS)}</p>
        <p class="mt-2 text-sm text-muted">
          {formatClock(night.startLocal)} → {formatClock(night.endLocal)}
          {#if night.score !== null}· score <span class="text-ink">{night.score}</span> {qualifier(night.scoreQualifier)}{/if}
        </p>
        <div class="mt-5"><SegmentBar parts={stageParts(night)} format={formatDuration} /></div>
        {#if night.needMin}
          <p class="mt-4 text-xs text-faint">Garmin's estimated need for that night: {formatDuration(night.needMin * 60)}</p>
        {/if}
      {:else}
        <p class="text-xl font-medium text-muted">No night recorded</p>
        <p class="mt-2 text-sm text-faint">Wear the watch at night to track sleep, HRV and resting HR.</p>
        {#if night}
          <p class="mt-5 text-xs text-muted">
            Last recorded: <a href="/sleep" class="text-ink hover:text-accent">{formatShortDay(night.date)}</a>,
            {formatDuration(night.sleepS)}{night.score !== null ? `, score ${night.score}` : ""}
          </p>
        {/if}
      {/if}
    </Card>

    <!-- HRV -->
    <Card title="HRV last night">
      {#if hrvLast && hrvIsToday}
        <p class="figures text-5xl leading-none font-semibold tracking-tight">
          {hrvLast.lastNightAvg}<span class="ml-1.5 text-base font-normal text-faint">ms</span>
        </p>
        {#if meter}
          <div class="relative mt-6 h-2 rounded-full bg-surface-2" role="img" aria-label="HRV {hrvLast.lastNightAvg} ms, balanced range {meter.lo} to {meter.hi} ms">
            <div class="absolute inset-y-0 rounded-full bg-accent/25" style="left: {meter.left}%; width: {meter.width}%"></div>
            <div class="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent" style="left: {meter.marker}%"></div>
          </div>
          <p class="mt-3 text-xs text-muted">Garmin's balanced range: {meter.lo}–{meter.hi} ms · 7-night average {hrvLast.weeklyAvg ?? "–"} ms</p>
        {:else}
          <p class="mt-3 text-xs text-muted">No balanced range yet: Garmin needs about 3 weeks of nights to set one.</p>
        {/if}
      {:else}
        <p class="text-xl font-medium text-muted">No reading</p>
        <p class="mt-2 text-sm text-faint">HRV is measured during sleep.</p>
        {#if hrvLast}
          <p class="mt-5 text-xs text-muted">
            Last reading: <a href="/recovery" class="text-ink hover:text-accent">{formatShortDay(hrvLast.date)}</a>, {hrvLast.lastNightAvg} ms
          </p>
        {/if}
      {/if}
    </Card>

    <!-- Resting HR -->
    <Card title="Resting heart rate">
      {#if rhrToday}
        <p class="figures text-5xl leading-none font-semibold tracking-tight">
          {rhrToday.value}<span class="ml-1.5 text-base font-normal text-faint">bpm</span>
        </p>
        {#if rhrUsual !== null}
          {@const delta = Math.round(rhrToday.value - rhrUsual)}
          <p class="mt-3 text-sm text-muted">
            {delta === 0 ? "Same as" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} bpm vs`} your usual {Math.round(rhrUsual)} bpm
          </p>
          <p class="mt-1 text-xs text-faint">Usual: average of your last 10 recorded nights.</p>
        {/if}
      {:else}
        <p class="text-xl font-medium text-muted">Not measured</p>
        <p class="mt-2 text-sm text-faint">Without a recorded night, Garmin's resting HR reads too high, so it is left out.</p>
        {#if rhr[0]}
          <p class="mt-5 text-xs text-muted">
            Last reliable: <a href="/recovery" class="text-ink hover:text-accent">{formatShortDay(rhr[0].date)}</a>, {rhr[0].value} bpm
          </p>
        {/if}
      {/if}
    </Card>

    <!-- Yesterday -->
    <Card title="Yesterday">
      {#if yesterday?.daily}
        {@const d = yesterday.daily}
        <dl class="grid grid-cols-2 gap-x-4 gap-y-4">
          <div>
            <dt class="text-xs text-muted">Steps</dt>
            <dd class="figures mt-1 text-xl font-semibold">{formatInt(d.steps)}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted">Intensity minutes</dt>
            <dd class="figures mt-1 text-xl font-semibold">
              {(d.intensityModerateMin ?? 0) + (d.intensityVigorousMin ?? 0)}
              <span class="text-xs font-normal text-faint">{d.intensityVigorousMin ?? 0} vigorous</span>
            </dd>
          </div>
          {#if yesterday.fullDay}
            <div>
              <dt class="text-xs text-muted">Average stress</dt>
              <dd class="figures mt-1 text-xl font-semibold">{d.stressAvg ?? "–"}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted">Body Battery</dt>
              <dd class="figures mt-1 text-xl font-semibold">{d.bodyBatteryMin ?? "–"}–{d.bodyBatteryMax ?? "–"}</dd>
            </div>
          {/if}
        </dl>
        <p class="mt-4 text-xs text-faint">
          Watch worn {hours(yesterday.wornMin)}.
          {#if !yesterday.fullDay}Stress and Body Battery need the watch worn at least 12 h to describe the day.{/if}
        </p>
      {:else}
        <p class="text-sm text-muted">No data for yesterday.</p>
      {/if}
    </Card>

    <!-- Watch wear -->
    <Card title="Watch wear · last {WEAR_DAYS} days" class="lg:col-span-2">
      <TimeChart
        dates={wear.dates}
        unit="day"
        height={170}
        yFormat={(v) => `${v} h`}
        ariaLabel="Hours the watch was worn each day over the last {WEAR_DAYS} days"
        layers={[
          {
            kind: "stack",
            series: [
              { label: "Night recorded", color: COLORS.accent, values: wear.night },
              { label: "Daytime only", color: COLORS.faint, values: wear.dayOnly },
            ],
          },
        ]}
        tooltip={(i) => {
          const d = days[i]!;
          if (d.wornMin == null) return [];
          return [
            { label: "worn", value: hours(d.wornMin), color: d.sleep ? COLORS.accent : COLORS.faint, key: "rect" },
            { label: d.sleep ? "night recorded" : "no night", value: d.sleep ? formatDuration(d.sleep.sleepS) : "–" },
          ];
        }}
      />
      <p class="mt-3 text-xs text-faint">
        {nightsRecorded} night{nightsRecorded === 1 ? "" : "s"} recorded in {WEAR_DAYS} days. Sleep, HRV and resting HR need the watch at night.
      </p>
    </Card>
  </div>
{/if}
