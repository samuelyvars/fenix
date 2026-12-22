<!--
  Health: the markers of the last 7 days against the runner's normal range, sleep habits, stress, VO2 max,
  and what their own nights say moves their HRV. Claude's review on top.
-->
<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { MIN_LEVER_NIGHTS, loadHealthOverview, messagesOn, type DayMessages, type HealthOverview } from "@fenix/core";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import MarkerCard from "$lib/components/health/MarkerCard.svelte";
  import { count } from "$lib/aggregate";
  import { getDb } from "$lib/db";
  import { errorMessage, formatDuration } from "$lib/format";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";

  const native = isTauri();
  const PERIODS = [
    { id: "30", label: "30 days" },
    { id: "90", label: "90 days" },
    { id: "365", label: "1 year" },
  ] as const;
  let days = $state<(typeof PERIODS)[number]["id"]>("90");

  let o = $state.raw<HealthOverview | null>(null);
  let messages = $state.raw<DayMessages | null>(null);
  $effect(() => {
    const [n, today] = [Number(days), appState.today];
    void syncStatus.version;
    if (!native) return;
    let stale = false;
    getDb()
      .then(({ db }) => Promise.all([loadHealthOverview(db, today, n), messagesOn(db, today)]))
      .then(([overview, m]) => {
        if (!stale) [o, messages] = [overview, m];
      })
      .catch((e) => (appState.dbError = errorMessage(e)));
    return () => (stale = true);
  });

  // Stress levels from calm to high; colours from the recovery bands, always with their names.
  const STRESS = [
    { key: "restMin", label: "Rest", color: "var(--color-good)" },
    { key: "lowMin", label: "Low", color: "var(--color-muted)" },
    { key: "mediumMin", label: "Medium", color: "var(--color-warn)" },
    { key: "highMin", label: "High", color: "var(--color-bad)" },
  ] as const;
  const stressTotal = $derived(o?.stress ? STRESS.reduce((a, s) => a + o!.stress![s.key], 0) : 0);
  const leverMax = $derived(Math.max(10, ...(o?.levers ?? []).map((l) => Math.abs(l.effectPct))));
  const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}`;
</script>

<PageHeader title="Health" subtitle="The last 7 days against your usual">
  <Segmented options={PERIODS} bind:value={days} label="Period of the charts" />
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">Health data is available in the app.</p>
{:else if o}
  <div class="flex flex-col gap-4">
    <Tip items={[messages?.health]} />

    {#if o.nights < o.dates.length / 2}
      <p class="panel px-6 py-4 text-sm text-muted">
        <span class="text-ink">{count(o.nights, "night")} recorded in the last {o.dates.length} days.</span>
        HRV, resting HR, breathing and sleep come from the nights: wear the watch to bed to follow them.
      </p>
    {/if}

    <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {#each o.markers as m (m.id)}
        <MarkerCard marker={m} dates={o.dates}>
          {#if m.id === "stress" && o.stress && stressTotal}
            <div class="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Time at each stress level this week">
              {#each STRESS as s (s.key)}
                <div style:width="{(o.stress[s.key] / stressTotal) * 100}%" style:background={s.color}></div>
              {/each}
            </div>
            <p class="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-faint">
              {#each STRESS as s (s.key)}
                <span class="inline-flex items-center gap-1.5"><span class="size-1.5 rounded-full" style:background={s.color}></span>{s.label} {Math.round((o.stress[s.key] / stressTotal) * 100)} %</span>
              {/each}
            </p>
          {/if}
        </MarkerCard>
      {/each}
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card title="Sleep habits" aside="last 7 nights">
        {@const s = o.sleep}
        <dl class="grid gap-4 text-sm">
          <div class="flex items-baseline justify-between gap-4">
            <dt class="text-muted">Sleep debt</dt>
            <dd class="figures text-[22px]">
              {#if s.debtMin == null}N/A{:else if s.debtMin <= 0}<span class="text-good">none</span>{:else}{formatDuration(s.debtMin * 60)}{/if}
            </dd>
          </div>
          <div class="flex items-baseline justify-between gap-4">
            <dt class="text-muted">Bedtime</dt>
            <dd class="figures text-[22px]">{s.bed ? s.bed.usual : "N/A"}{#if s.bed}<span class="ml-1.5 font-sans text-xs text-faint">± {s.bed.spreadMin} min</span>{/if}</dd>
          </div>
          <div class="flex items-baseline justify-between gap-4">
            <dt class="text-muted">Wake-up</dt>
            <dd class="figures text-[22px]">{s.wake ? s.wake.usual : "N/A"}{#if s.wake}<span class="ml-1.5 font-sans text-xs text-faint">± {s.wake.spreadMin} min</span>{/if}</dd>
          </div>
        </dl>
        <p class="mt-4 text-xs text-faint">
          Debt: your need minus your sleep, over {count(s.nights, "night")} recorded this week. Times: your usual over your last 14 nights, and how far a night strays from it on average.
        </p>
      </Card>

      <Card title="VO2 max" aside="running">
        {#if o.vo2max}
          <p class="figures text-[34px] leading-none">{o.vo2max.value.toFixed(1)}</p>
          {#if o.vo2max.change12w != null}
            <p class="mt-2 text-sm {o.vo2max.change12w > 0 ? 'text-good' : o.vo2max.change12w < 0 ? 'text-warn' : 'text-muted'}">
              {signed(Number(o.vo2max.change12w.toFixed(1)))} in 12 weeks
            </p>
          {/if}
          <p class="mt-4 text-xs text-faint">Garmin's estimate from your runs with heart rate. It moves slowly: a change of 1 is real progress.</p>
        {:else}
          <p class="text-sm text-muted">No estimate yet.</p>
        {/if}
      </Card>
    </div>

    <Card title="What moves your HRV" aside="from your nights of the last year">
      {#if o.levers.length}
        <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_3.5rem] items-center gap-x-5 gap-y-3.5 text-sm">
          {#each o.levers as l (l.label)}
            <span>{l.label}<span class="ml-2 text-xs text-faint">{count(l.nights, "night")}</span></span>
            <div class="relative h-2 rounded-full bg-white/[0.06]">
              <div class="absolute inset-y-0 left-1/2 w-px bg-white/20"></div>
              <div
                class="absolute inset-y-0 {l.effectPct >= 0 ? 'left-1/2 rounded-r-full bg-good' : 'right-1/2 rounded-l-full bg-warn'}"
                style:width="{(Math.abs(l.effectPct) / leverMax) * 50}%"
              ></div>
            </div>
            <span class="text-right tabular-nums {l.effectPct > 0 ? 'text-good' : l.effectPct < 0 ? 'text-warn' : 'text-muted'}">{signed(l.effectPct)} %</span>
          {/each}
        </div>
        <p class="mt-4 text-xs text-faint">
          Your HRV the next morning against your other nights, as a share of your usual HRV. It shows what goes together in your data, not proof of cause.
        </p>
      {:else}
        <p class="text-sm text-muted">
          Each comparison needs {MIN_LEVER_NIGHTS} nights on each side: {count(o.hrvNights, "night")} with HRV this year so far. It fills in as you wear the watch to bed.
        </p>
      {/if}
    </Card>
  </div>
{/if}
