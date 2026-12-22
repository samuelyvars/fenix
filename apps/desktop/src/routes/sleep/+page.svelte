<script lang="ts">
  import MoreRows from "$lib/components/MoreRows.svelte";
  import { Rows } from "$lib/rows.svelte";
  import { isTauri } from "@tauri-apps/api/core";
  import { addDays, clockLabel, clockMinutes, loadHealthDays, mean, rollingMean, sleepHabits, type HealthDay, type SleepHabits } from "@fenix/core";
  import { AlarmClock, Clock, Hourglass, Moon, Percent, Star, Wind } from "@lucide/svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import Glow from "$lib/components/Glow.svelte";
  import MetricRow from "$lib/components/MetricRow.svelte";
  import Ring from "$lib/components/Ring.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import TrendKey from "$lib/components/TrendKey.svelte";
  import RangeTabs from "$lib/components/RangeTabs.svelte";
  import TimeChart from "$lib/charts/TimeChart.svelte";
  import { COLORS, STAGES } from "$lib/charts/palette";
  import { showDay, viewedDate, watchDay } from "$lib/day.svelte";
  import { getDb } from "$lib/db";
  import { loadRange, period } from "$lib/health.svelte";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { count, per, slots } from "$lib/aggregate";
  import { errorMessage, formatClock, formatDuration, formatShortDay } from "$lib/format";

  const native = isTauri();
  // Bedtimes and wake-ups are measured from 18:00 so that times around midnight stay in order.
  const PIVOT = 18;

  let data = $state<{ days: HealthDay[]; start: string; end: string } | null>(null);
  let loading = $state(false);

  $effect(() => {
    const range = period.range;
    void syncStatus.version;
    if (!native) return;
    loading = true;
    loadRange(range)
      .then((r) => (data = r))
      .catch((e) => (appState.dbError = errorMessage(e)))
      .finally(() => (loading = false));
  });

  const nights = $derived(data ? data.days.filter((d) => d.sleep).map((d) => d.sleep!) : []);
  const s = $derived(data ? slots(data.days, data.start, data.end) : null);
  const H = (sec: number | null | undefined) => (sec == null ? null : sec / 3600);

  const stack = $derived(
    s
      ? [
          { ...STAGES[0], values: per(s.buckets, (d) => H(d.sleep?.deepS)) },
          { ...STAGES[1], values: per(s.buckets, (d) => H(d.sleep?.lightS)) },
          { ...STAGES[2], values: per(s.buckets, (d) => H(d.sleep?.remS)) },
          { ...STAGES[3], values: per(s.buckets, (d) => H(d.sleep?.awakeS)) },
        ]
      : [],
  );
  const needMin = $derived(mean(nights.map((n) => n.needMin)) ?? null);
  const bed = $derived(s ? per(s.buckets, (d) => clockMinutes(d.sleep?.startLocal, PIVOT)) : []);
  const wake = $derived(s ? per(s.buckets, (d) => clockMinutes(d.sleep?.endLocal, PIVOT)) : []);
  const score = $derived(s ? per(s.buckets, (d) => d.sleep?.score) : []);
  const scoreAvg = $derived(rollingMean(score, 7, 3));
  const nightsIn = (i: number) => s!.buckets[i]!.items.filter((d) => d.sleep).length;

  const clockDomain = $derived.by((): [number, number] => {
    const v = [...bed, ...wake].filter((x): x is number => x !== null);
    if (!v.length) return [240, 840];
    return [Math.floor((Math.min(...v) - 30) / 120) * 120, Math.ceil((Math.max(...v) + 30) / 120) * 120];
  });
  const clockTicks = $derived.by(() => {
    const out: number[] = [];
    for (let t = clockDomain[0]; t <= clockDomain[1]; t += 120) out.push(t);
    return out;
  });

  const avgBed = $derived(mean(nights.map((n) => clockMinutes(n.startLocal, PIVOT))));
  const avgWake = $derived(mean(nights.map((n) => clockMinutes(n.endLocal, PIVOT))));
  const hoursFmt = (v: number) => `${v} h`;
  const avgScore = $derived(mean(nights.map((n) => n.score)));

  // ---- the day shown ----
  let habits = $state.raw<SleepHabits | null>(null);
  $effect(() => {
    const date = viewedDate();
    void syncStatus.version;
    if (!native) return;
    getDb()
      .then(({ db }) => loadHealthDays(db, addDays(date, -60), date))
      .then((days) => (habits = sleepHabits(days, date)))
      .catch((e) => (appState.dbError = errorMessage(e)));
  });
  const day = watchDay();
  const v = $derived(day.view);
  const night = $derived(v?.health.sleep ?? null);
  const hm = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}`;
  const stages = $derived(
    night
      ? [
          { label: "Deep", s: night.deepS },
          { label: "REM", s: night.remS },
          { label: "Light", s: night.lightS },
          { label: "Awake", s: night.awakeS, awake: true },
        ]
      : [],
  );
  const longest = $derived(Math.max(1, ...stages.map((x) => x.s ?? 0)));

  const slotWord = $derived(s?.unit === "week" ? "Weekly average" : "Night");
  const nightRows = new Rows(() => [...nights].reverse());
</script>

<PageHeader title="Sleep" daily />

{#if !native}
  <p class="text-sm text-muted">Health data is available in the app.</p>
{:else if v}
  <Glow lights={[{ color: COLORS.sleep, x: 24, strength: v.sleep ? 1 : 0.35 }]} />
  <section class="mb-4 grid items-center gap-10 lg:grid-cols-[5fr_6fr]">
    <div class="grid justify-items-center py-2">
      <Ring size={280} label={v.sleep ? "Of your need" : "No night"} fill={v.sleep ? v.sleep.performance / 100 : null} color={COLORS.sleep}
        value={v.sleep ? String(v.sleep.performance) : "N/A"} unit={v.sleep ? "%" : undefined}
        ariaLabel={v.sleep ? `Slept ${v.sleep.performance} % of the need` : "No night recorded"} />
    </div>
    {#if night && v.sleep}
      <Card>
        <div class="-mt-3">
          <MetricRow icon={Moon} label="Asleep" value={hm(night.sleepS)} detail="{formatClock(night.startLocal)} to {formatClock(night.endLocal)}" trend={v.trends.asleep} format={hm} />
          <MetricRow icon={AlarmClock} label="Needed" value={hm(v.sleep.needMin * 60)} detail={night.needMin ? "Garmin's estimate for that night" : "8 h by default"} />
          <MetricRow icon={Star} label="Garmin score" value={night.score == null ? "N/A" : String(night.score)} trend={v.trends.sleepScore} />
          <MetricRow icon={Percent} label="Efficiency" value={v.sleep.efficiency == null ? "N/A" : String(v.sleep.efficiency)} unit="%" detail="Time asleep out of time in bed" trend={v.trends.efficiency} />
          <MetricRow icon={Wind} label="Breathing" value={night.respirationAvg?.toFixed(1) ?? "N/A"} unit="/min" trend={v.trends.respiration} format={(x) => x.toFixed(1)} />
          {#if habits}
            <MetricRow icon={Hourglass} label="Sleep debt" detail="Your need minus your sleep, {habits.nights === 7 ? 'over the last 7 nights' : `${count(habits.nights, 'night')} recorded in the last 7`}"
              value={habits.debtMin == null ? "N/A" : habits.debtMin <= 0 ? "none" : hm(habits.debtMin * 60)} />
            <MetricRow icon={Clock} label="Bedtime" value={habits.bed?.usual ?? "N/A"}
              detail={habits.bed ? `± ${habits.bed.spreadMin} min over your last nights${habits.wake ? `, up at ${habits.wake.usual} ± ${habits.wake.spreadMin}` : ""}` : "Needs 4 nights in the last 60 days"} />
          {/if}
        </div>
        <TrendKey />
      </Card>
    {:else}
      <div>
        <h2 class="text-2xl leading-tight font-semibold">No night recorded</h2>
        <p class="mt-2 max-w-[46ch] text-sm leading-relaxed text-muted">
          Keep the watch on to bed: by morning this screen shows how long you slept, the stages and your breathing, and Recovery is complete.
        </p>
        {#if v.lastNight}
          {@const last = v.lastNight}
          <button class="mt-5 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/15" onclick={() => showDay(last.date)}>
            Last night recorded: {formatShortDay(last.date)}, {formatDuration(last.sleepS)}
          </button>
        {/if}
      </div>
    {/if}
  </section>
  {#if night}
    <Card title="Stages" class="mb-4">
      <div class="grid gap-x-10 gap-y-1 md:grid-cols-2">
        {#each stages as x (x.label)}
          <div class="grid grid-cols-[54px_1fr_46px_38px] items-center gap-4 py-1.5 text-sm">
            <span class="font-semibold">{x.label}</span>
            <span class="h-2 overflow-hidden rounded-full bg-white/10">
              <span class="block h-full animate-grow-x rounded-full transition-[width] duration-500 ease-soft" style="width: {((x.s ?? 0) / longest) * 100}%; background: {x.awake ? COLORS.faint : COLORS.sleep}"></span>
            </span>
            <span class="figures text-right text-[17px]">{x.s == null ? "N/A" : hm(x.s)}</span>
            <span class="text-right text-xs text-faint">{x.awake || x.s == null ? "" : `${Math.round((x.s / night.sleepS) * 100)} %`}</span>
          </div>
        {/each}
      </div>
    </Card>
  {/if}
  <Tip items={[v?.messages.sleep, v?.messages.tonight]} expected={v?.date === appState.today} />
{/if}

<!-- After the day, so the page does not jump while it loads. -->
{#if v && data && s}
  <div class="mt-10 mb-4 flex items-center justify-between">
    <h2 class="text-[19px] font-semibold">Trends</h2>
    <RangeTabs bind:value={period.range} />
  </div>
  <div class="flex flex-col gap-4 transition-opacity {loading ? 'opacity-60' : ''}">
    {#if nights.length < 3}
      <div class="flex items-center justify-between gap-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
        <span>
          {nights.length === 0 ? "No night recorded" : `Only ${count(nights.length, "night")} recorded`} in this period: the watch was not worn at night.
        </span>
        {#if period.range !== "all"}
          <button class="shrink-0 rounded-md border border-warn/40 px-3 py-1 text-xs font-medium hover:bg-warn/10" onclick={() => (period.range = "all")}>
            Show all
          </button>
        {/if}
      </div>
    {/if}

    <Card title={s.unit === "week" ? "Sleep per night (weekly average)" : "Sleep per night"} aside="{count(nights.length, 'night')} out of {data.days.length}{nights.length ? `, average ${formatDuration(mean(nights.map((n) => n.sleepS)))}` : ''}">
      <TimeChart
        dates={s.dates}
        unit={s.unit}
        height={240}
        yFormat={hoursFmt}
        ariaLabel="Time in each sleep stage per night"
        layers={[{ kind: "stack", series: stack }]}
        reference={needMin ? { value: needMin / 60, label: `Need ${formatDuration(needMin * 60)}` } : undefined}
        tooltip={(i) => {
          if (!nightsIn(i)) return [];
          const total = stack.reduce((a, st) => a + (st.values[i] ?? 0), 0) - (stack[3].values[i] ?? 0);
          return [
            { label: s.unit === "week" ? `asleep, ${count(nightsIn(i), "night")}` : "asleep", value: formatDuration(total * 3600) },
            ...stack.map((st) => ({ label: st.label, value: formatDuration((st.values[i] ?? 0) * 3600), color: st.color, key: "rect" as const })),
          ];
        }}
      />
    </Card>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card title="Bedtime and wake-up" aside={avgBed !== null && avgWake !== null ? `usually ${clockLabel(avgBed, PIVOT)} to ${clockLabel(avgWake, PIVOT)}` : undefined}>
        <TimeChart
          dates={s.dates}
          unit={s.unit}
          height={220}
          yDomain={clockDomain}
          yTicks={clockTicks}
          yInvert
          yFormat={(v) => clockLabel(v, PIVOT)}
          ariaLabel="Bedtime and wake-up time per night"
          layers={[{ kind: "range", label: "In bed", color: COLORS.sleep, lo: bed, hi: wake }]}
          tooltip={(i) =>
            bed[i] == null || wake[i] == null
              ? []
              : [
                  { label: "bedtime", value: clockLabel(bed[i]!, PIVOT) },
                  { label: "wake-up", value: clockLabel(wake[i]!, PIVOT) },
                ]}
        />
      </Card>
      <Card title="Sleep score" aside={avgScore !== null ? `average ${Math.round(avgScore)}` : undefined}>
        <TimeChart
          dates={s.dates}
          unit={s.unit}
          height={220}
          yDomain={[0, 100]}
          yTicks={[0, 25, 50, 75, 100]}
          ariaLabel="Garmin sleep score per night"
          layers={s.unit === "day"
            ? [{ kind: "line", label: "Night", color: COLORS.vital, values: score, dots: true }, { kind: "line", label: "7-night average", color: COLORS.sleep, values: scoreAvg, bridge: 3 }]
            : [{ kind: "line", label: "Weekly average", color: COLORS.sleep, values: score }]}
          tooltip={(i) =>
            [
              score[i] != null && { label: slotWord === "Night" ? "score" : "average score", value: String(Math.round(score[i]!)) },
              s.unit === "day" && scoreAvg[i] != null && { label: "7-night average", value: String(Math.round(scoreAvg[i]!)), color: COLORS.sleep },
            ].filter((x) => !!x)}
        />
      </Card>
    </div>

    <Card title="Nights">
      {#if nights.length}
        <div>
          <table class="data-table w-full text-sm">
            <thead class="text-left text-[11px] text-muted">
              <tr>
                <th class="py-2 font-medium">Night ending</th>
                <th class="py-2 font-medium">Bedtime</th>
                <th class="py-2 font-medium">Wake-up</th>
                <th class="py-2 text-right font-medium">Asleep</th>
                {#each STAGES as st (st.key)}
                  <th class="py-2 text-right font-medium">
                    <span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-[2px]" style="background: {st.color}"></span>{st.label}</span>
                  </th>
                {/each}
                <th class="py-2 text-right font-medium">Score</th>
                <th class="py-2 text-right font-medium">Breaths/min</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              {#each nightRows.shown as n (n.date)}
                <tr>
                  <td class="py-1.5 text-muted">{formatShortDay(n.date)}</td>
                  <td class="py-1.5">{formatClock(n.startLocal)}</td>
                  <td class="py-1.5">{formatClock(n.endLocal)}</td>
                  <td class="py-1.5 text-right font-medium">{formatDuration(n.sleepS)}</td>
                  <td class="py-1.5 text-right text-muted">{formatDuration(n.deepS)}</td>
                  <td class="py-1.5 text-right text-muted">{formatDuration(n.lightS)}</td>
                  <td class="py-1.5 text-right text-muted">{formatDuration(n.remS)}</td>
                  <td class="py-1.5 text-right text-muted">{formatDuration(n.awakeS)}</td>
                  <td class="py-1.5 text-right">{n.score ?? "N/A"}</td>
                  <td class="py-1.5 text-right text-muted">{n.respirationAvg ?? "N/A"}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          <MoreRows rows={nightRows} />
        </div>
      {:else}
        <p class="text-sm text-muted">No night in this period.</p>
      {/if}
    </Card>
  </div>
{/if}
