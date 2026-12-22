<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import {
    addDays, daysBetween, formVerdict, intensity, listGoalRaces, listPlanned, loadActivityStats, loadDays, localToday, matchPlan, minDate, raceEstimates,
    DONE_RATIO, totals, weekMessages, weekStart,
    type AiProvider, type ActivityStats, type GoalRace, type LoadDay, type Message, type PlannedSession, type RaceEstimate, type Totals,
  } from "@fenix/core";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import IntensityBar from "$lib/components/IntensityBar.svelte";
  import SessionRow from "$lib/components/SessionRow.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import { SPORT_COLORS, SPORT_LABELS } from "$lib/charts/palette";
  import { speedText } from "$lib/activity";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatDuration, formatInt, formatKm, formatShortDay } from "$lib/format";
  import { estimateBasis, estimateLabel } from "$lib/race";

  const native = isTauri();
  const today = localToday();
  const thisWeek = weekStart(today);
  /** Planned weeks can be browsed ahead. */
  const lastWeek = addDays(thisWeek, 7 * 12);
  let week = $state(thisWeek);
  let acts = $state<ActivityStats[]>([]);
  let series = $state<LoadDay[]>([]);
  let planned = $state<PlannedSession[]>([]);
  /** GPT's word on the week, and its advice on sessions to adapt. */
  let notes = $state<{ week: Message | null; sessions: Record<number, string>; sessionProviders?: Record<number, AiProvider> }>({ week: null, sessions: {} });
  let races = $state<GoalRace[]>([]);
  let estimates = $state<Map<number, RaceEstimate>>(new Map());
  const loaded = $state({ races: false, plan: false });

  $effect(() => {
    void syncStatus.version;
    if (!native) return;
    getDb()
      .then(async ({ db }) => {
        const r = await listGoalRaces(db, today);
        return [r, await raceEstimates(db, r, today)] as const;
      })
      .then(([r, e]) => ((races = r), (estimates = e), (loaded.races = true)))
      .catch((e) => (appState.dbError = errorMessage(e)));
  });

  $effect(() => {
    void syncStatus.version;
    const [from, to] = [week, addDays(week, 6)];
    if (!native) return;
    getDb()
      // The week, and the 4 weeks before it to compare with.
      .then(({ db }) => Promise.all([listPlanned(db, from, to), weekMessages(db, from), loadActivityStats(db, addDays(from, -28), to), loadDays(db, from, to)]))
      .then(([p, n, a, l]) => ((planned = p), (notes = n), (acts = a), (series = l), (loaded.plan = true)))
      .catch((e) => (appState.dbError = errorMessage(e)));
  });

  const end = $derived(addDays(week, 6));
  const inWeek = $derived(acts.filter((a) => a.date >= week && a.date <= end));
  const t = $derived(totals(inWeek));
  // Average of the 4 weeks before, to compare with. Mid-week, only their same days count: Wednesday is
  // compared with the Monday-to-Wednesday of those weeks, not with whole weeks.
  const lastDay = $derived(today >= week && today < end ? daysBetween(week, today) : 6);
  const partial = $derived(lastDay < 6);
  const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const before = $derived(totals(acts.filter((a) => a.date >= addDays(week, -28) && a.date < week && daysBetween(weekStart(a.date), a.date) <= lastDay)));
  const avg = (pick: (x: Totals) => number) => pick(before) / 4;
  const plan = $derived(matchPlan(planned, inWeek, today));
  const days = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(week, i);
      return { date, weekday: DAY_NAMES[i], sessions: plan.results.filter((r) => r.session.date === date), acts: plan.unplanned.filter((a) => a.date === date) };
    }),
  );
  // Planned vs done: sessions with a target (rest days aside), and distance.
  const work = $derived(plan.results.filter((r) => r.status !== "rest"));
  /** Sessions up to today, and later ones already ticked (done ahead). */
  const due = $derived(work.filter((r) => r.session.date <= today || r.status === "done"));
  const doneCount = $derived(due.filter((r) => r.status === "done").length);
  const plannedKm = $derived(work.reduce((a, r) => a + (r.session.distanceM ?? 0), 0) / 1000);
  const zones = $derived(intensity(inWeek));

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
  const signed = (v: number | null | undefined) => (v == null ? "N/A" : `${v > 0.5 ? "+" : ""}${Math.round(v)}`);
  const title = $derived(week === thisWeek ? "This week" : week === addDays(thisWeek, -7) ? "Last week" : week === addDays(thisWeek, 7) ? "Next week" : `Week of ${formatShortDay(week)}`);
</script>

<PageHeader title={title} subtitle="{formatShortDay(week)} to {formatShortDay(end)}">
  <div class="flex items-center gap-1">
    <button class="rounded-full bg-white/[0.06] p-2 text-muted hover:text-ink" aria-label="Previous week" onclick={() => (week = addDays(week, -7))}>
      <ChevronLeft size={16} />
    </button>
    <button
      class="rounded-full bg-white/[0.06] px-4 py-2 text-xs font-medium text-muted hover:text-ink disabled:opacity-40"
      disabled={week === thisWeek}
      onclick={() => (week = thisWeek)}>This week</button>
    <button
      class="rounded-full bg-white/[0.06] p-2 text-muted hover:text-ink disabled:opacity-40"
      aria-label="Next week"
      disabled={week >= lastWeek}
      onclick={() => (week = addDays(week, 7))}>
      <ChevronRight size={16} />
    </button>
  </div>
</PageHeader>

{#if !native}
  <p class="text-sm text-muted">The week is available in the app.</p>
{:else if loaded.races && loaded.plan}
  <div class="flex flex-col gap-4">
    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {#each tiles as s (s.label)}
        <div class="panel px-6 py-5">
          <p class="text-[13px] text-muted">{s.label}</p>
          <p class="figures mt-2 text-[28px] leading-none">{s.value}{#if s.unit}<span class="ml-1 text-sm font-normal text-faint">{s.unit}</span>{/if}</p>
          <p class="mt-2 text-xs text-muted">
            {#if s.avg > 0}<span class="text-ink">{change(s.now, s.avg)}</span> vs {s.fmt(s.avg)}, {partial ? `your usual by ${DAY_NAMES[lastDay]}` : "your 4-week average"}{:else}No activity the 4 weeks before{/if}
          </p>
          {#if s.extra}<p class="mt-0.5 text-xs text-faint">{s.extra}</p>{/if}
        </div>
      {/each}
    </div>

    <Tip items={[notes.week]} expected={week === thisWeek} />

    <Card title="Day by day">
      <div class="flex flex-col gap-1">
        {#each days as d (d.date)}
          <div class="grid min-h-[72px] grid-cols-[116px_minmax(0,1fr)] items-stretch gap-4 rounded-xl px-4 py-3.5 {d.date === today ? 'bg-accent/[0.065] ring-1 ring-inset ring-accent/20' : 'bg-white/[0.025]'}">
            <div class="flex flex-col justify-center pr-3">
              <p class="text-sm font-semibold {d.date === today ? 'text-accent' : 'text-ink'}">{d.weekday}</p>
              <p class="mt-0.5 text-xs {d.date === today ? 'text-accent/80' : 'text-faint'}">
                {formatShortDay(d.date, undefined, false)}{#if d.date === today}<span class="ml-1.5">Today</span>{/if}
              </p>
            </div>
            <div class="flex min-w-0 flex-col justify-center gap-3">
              {#each d.sessions as r (r.session.id)}
                {@const advice = r.status !== "done" && r.session.date >= today ? notes.sessions[r.session.id] : undefined}
                <SessionRow result={r} {advice} provider={notes.sessionProviders?.[r.session.id]} />
              {/each}
              {#each d.acts as a (a.id)}
                <a href="/activities/{a.id}" class="group flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 text-sm">
                  <span class="flex min-w-0 items-center gap-2">
                    <span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[a.sport]}" title={SPORT_LABELS[a.sport]}></span>
                    <span class="font-medium transition-colors group-hover:text-accent">{a.name ?? "Activity"}</span>
                  </span>
                  <span class="text-xs text-muted tabular-nums">
                    {formatKm(a.distanceM, 1)} km, {formatDuration(a.movingS ?? a.durationS)}, {Object.values(speedText(a.typeKey, a.avgSpeed)).join(" ")}{a.elevationGainM != null ? `, +${formatInt(a.elevationGainM)} m` : ""}, load {Math.round(a.trainingLoad ?? 0)}
                  </span>
                </a>
              {/each}
              {#if !d.sessions.length && !d.acts.length}
                <div class="flex items-center gap-2 text-sm text-faint">
                  {d.date < today ? "No activity recorded" : "No session planned"}
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </Card>

    <div class="grid grid-cols-1 gap-4 md:grid-cols-2 {races.length ? '' : 'xl:grid-cols-3'}">
      <Card title="Plan">
        {#if work.length}
          <div class="grid grid-cols-2 gap-4">
            <div>
              <p class="text-[11px] text-muted">Sessions done</p>
              <p class="figures mt-1 text-2xl">{doneCount}<span class="ml-1 text-sm font-normal text-faint">/ {due.length} due</span></p>
              <p class="text-xs text-muted">{work.length} planned this week</p>
            </div>
            <div>
              <p class="text-[11px] text-muted">Distance</p>
              <p class="figures mt-1 text-2xl">{formatKm(t.distanceM, 0)}<span class="ml-1 text-sm font-normal text-faint">/ {Math.round(plannedKm)} km</span></p>
              <p class="text-xs text-muted">done / planned</p>
            </div>
          </div>
          <p class="mt-3 text-xs text-faint">A session counts as done from {Math.round(DONE_RATIO * 100)} % of its planned distance (or time), or once you tick it: the gym, a run the watch did not record, a session done another day.</p>
        {:else}
          <p class="text-sm text-muted">Nothing planned this week.</p>
          <p class="mt-2 text-xs text-faint">Ask the Coach in ChatGPT (Codex) to plan it: sessions show here, next to what you did.</p>
        {/if}
      </Card>
      <Card title="Intensity">
        <IntensityBar {...zones} />
      </Card>
      <Card title="Form">
        {#if startForm && endForm}
          <div class="grid grid-cols-2 gap-4">
            <div>
              <p class="text-[11px] text-muted">Monday morning</p>
              <p class="figures mt-1 text-2xl">{signed(startForm.form)}</p>
              <p class="text-xs text-muted">{formVerdict(startForm.form).label}</p>
            </div>
            <div>
              <p class="text-[11px] text-muted">{end > today ? "This morning" : "Sunday morning"}</p>
              <p class="figures mt-1 text-2xl">{signed(endForm.form)}</p>
              <p class="text-xs text-muted">{formVerdict(endForm.form).label}</p>
            </div>
          </div>
          <p class="mt-3 text-xs text-faint">Fitness {Math.round(startForm.fitness)} → {Math.round(endForm.fitness)}, fatigue {Math.round(startForm.fatigue)} → {Math.round(endForm.fatigue)}</p>
        {:else}
          <p class="text-sm text-muted">Before your first activity.</p>
        {/if}
      </Card>
      {#if races.length}
        <Card title="Goal races">
          <ul class="flex flex-col gap-3">
            {#each races as r (r.id)}
              {@const e = estimates.get(r.id)}
              <li class="flex justify-between gap-3">
                <span class="min-w-0">
                  <span class="block text-sm font-medium">{r.name}</span>
                  <span class="block text-xs text-faint">{formatShortDay(r.date)}{r.distanceM ? `, ${formatKm(r.distanceM, 0)} km` : ""}{r.elevationGainM ? `, +${formatInt(r.elevationGainM)} m` : ""}</span>
                </span>
                <span class="shrink-0 text-right">
                  {#if e}<span class="figures block text-sm" title={estimateBasis(e)}>≈ {estimateLabel(e)}</span>{/if}
                  <span class="figures block text-xs text-muted">{daysBetween(today, r.date)} d</span>
                </span>
              </li>
            {/each}
          </ul>
        </Card>
      {/if}
    </div>
  </div>
{/if}
