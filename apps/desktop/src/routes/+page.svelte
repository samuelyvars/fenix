<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import {
    adaptation, addDays, bandOf, isRun, KIND_INFO, listPlanned, loadActivityStats, localToday, matchPlan, nextGoalRace, raceEstimates, STRAIN_MAX, strain, totals,
    vo2maxHistory, weekStart, type Activity, type GoalRace, type PlannedSession, type RaceEstimate, type Totals,
  } from "@fenix/core";
  import { BatteryMedium, CalendarDays, Dumbbell, Footprints, Gauge, Heart, HeartPulse, Moon, Activity as Pulse, Wind } from "@lucide/svelte";
  import ClaudeMark from "$lib/components/ClaudeMark.svelte";
  import LoadCard from "$lib/components/home/LoadCard.svelte";
  import WeekCard from "$lib/components/home/WeekCard.svelte";
  import Card from "$lib/components/Card.svelte";
  import DoneToggle from "$lib/components/DoneToggle.svelte";
  import DayRow from "$lib/components/DayRow.svelte";
  import Glow from "$lib/components/Glow.svelte";
  import MetricRow from "$lib/components/MetricRow.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Ring from "$lib/components/Ring.svelte";
  import Tip from "$lib/components/Tip.svelte";
  import MiniBars from "$lib/charts/MiniBars.svelte";
  import { COLORS } from "$lib/charts/palette";
  import { bandColor, viewedDate, watchDay } from "$lib/day.svelte";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { syncStatus } from "$lib/sync.svelte";
  import { errorMessage, formatClock, formatDuration, formatInt, formatKm, formatShortDay } from "$lib/format";
  import { estimateBasis, estimateLabel } from "$lib/race";

  const native = isTauri();
  const day = watchDay();
  const v = $derived(day.view);

  type Week = {
    totals: Totals;
    plannedKm: number;
    sessions: { done: number; planned: number };
    upcoming: PlannedSession[];
    vo2max: { value: number; change: number | null } | null;
  };
  let race = $state<(GoalRace & { daysLeft: number; estimate: RaceEstimate | undefined }) | null>(null);
  let week = $state<Week | null>(null);
  $effect(() => {
    void syncStatus.version;
    const date = viewedDate();
    if (!native) return;
    getDb()
      .then(async ({ db }) => {
        const today = localToday();
        const [start, end] = [weekStart(date), addDays(weekStart(date), 6)];
        const [r, acts, planned, vo2] = await Promise.all([nextGoalRace(db, date), loadActivityStats(db, start, end), listPlanned(db, start, addDays(date, 7)), vo2maxHistory(db)]);
        const work = matchPlan(planned.filter((p) => p.date <= end), acts, today).results.filter((x) => x.status !== "rest");
        const vo2On = (d: string) => vo2.findLast((x) => x.date <= d)?.value ?? null;
        const [now, before] = [vo2On(date), vo2On(addDays(date, -30))];
        race = r && { ...r, estimate: (await raceEstimates(db, [r], today)).get(r.id) };
        week = {
          totals: totals(acts),
          plannedKm: work.reduce((a, x) => a + (x.session.distanceM ?? 0), 0) / 1000,
          sessions: { done: work.filter((x) => x.status === "done").length, planned: work.length },
          upcoming: planned.filter((p) => p.date > date && KIND_INFO[p.kind].demand !== "rest").slice(0, 3),
          vo2max: now == null ? null : { value: now, change: before == null ? null : now - before },
        };
      })
      .catch((e) => (appState.dbError = errorMessage(e)));
  });

  const HEADLINES = { high: "Well recovered", medium: "Partly recovered", low: "Not recovered yet" } as const;
  const tips = $derived.by(() => {
    if (!v) return [];
    const get = (key: string) => v.advice.find((a) => a.key === key);
    const [training, sleep] = [get("training"), get("sleep")];
    const { today, tonight } = v.messages;
    return [
      today ? { ...today, ai: true } : training && v.recovery.band && { title: HEADLINES[v.recovery.band.key], text: training.text },
      tonight ? { ...tonight, ai: true } : sleep && { title: "Tonight", text: sleep.text },
    ].filter((t) => !!t);
  });

  const n = (x: number | null | undefined) => (x == null ? "–" : String(Math.round(x)));
  const sessionOf = (a: Activity) => v?.plan.find((r) => r.activity?.id === a.id)?.session;
  const open = $derived(v?.plan.filter((r) => !r.activity && r.status !== "rest") ?? []);
  const rest = $derived(v?.plan.find((r) => r.status === "rest"));
  const activityDetail = (a: Activity) =>
    [
      a.distanceM ? `${formatKm(a.distanceM, 1)} km` : formatDuration(a.movingS ?? a.durationS),
      isRun(a) && a.elevationGainM ? `${formatInt(a.elevationGainM)} m up` : null,
      sessionOf(a) ? "as planned" : null,
    ].filter(Boolean).join(" · ");
  const endClock = (a: Activity) => formatClock(new Date(Date.parse(`${a.startLocal.slice(0, 19)}Z`) + (a.durationS ?? 0) * 1000).toISOString());

  const weekday = (date: string) => (date === appState.today ? "Today" : formatShortDay(date).slice(0, 3));
  const bb = $derived(v?.health.daily);
</script>

<PageHeader daily />

{#if !native}
  <p class="text-sm text-muted">Health data is available in the app.</p>
{:else if v}
  {@const score = v.recovery.score}
  {@const color = bandColor(v.recovery.band?.tone)}
  <Glow lights={[
    { color: COLORS.sleep, x: 29, strength: v.sleep ? 1 : 0 },
    { color, x: 50, strength: score == null ? 0 : v.recovery.night ? 0.8 : 0.5 },
    { color: COLORS.strain, x: 71, strength: Math.min(1, v.effort.strain / 12) },
  ]} />

  <section class="mb-9 flex justify-center gap-[clamp(28px,6vw,80px)]">
    {#snippet dial(href: string, name: string, note: string, props: Omit<import("svelte").ComponentProps<typeof Ring>, "size">)}
      <a {href} class="group grid justify-items-center gap-4 rounded-2xl">
        <Ring {...props} size={176} />
        <p class="eyebrow transition-colors group-hover:text-accent">{name}{#if note}<span class="ml-1.5 text-faint">· {note}</span>{/if}</p>
      </a>
    {/snippet}
    {@render dial("/sleep", "Sleep", "", {
      fill: v.sleep ? v.sleep.performance / 100 : null, color: COLORS.sleep, value: n(v.sleep?.performance), unit: v.sleep ? "%" : undefined,
      ariaLabel: v.sleep ? `Sleep ${v.sleep.performance} % of the need` : "No night recorded",
    })}
    {@render dial("/recovery", "Recovery", score != null && v.recovery.coverage < 1 ? "partial" : "", {
      fill: score == null ? null : score / 100, color, value: n(score), unit: score == null ? undefined : "%", partial: !v.recovery.night,
      ariaLabel: score == null ? "No recovery score" : `Recovery ${score} %`,
    })}
    {@render dial("/strain", "Strain", "", {
      fill: v.effort.strain / STRAIN_MAX, color: COLORS.strain, value: v.effort.strain.toFixed(1),
      target: v.strainTarget && [v.strainTarget[0] / STRAIN_MAX, v.strainTarget[1] / STRAIN_MAX],
      ariaLabel: `Strain ${v.effort.strain} out of ${STRAIN_MAX}`,
    })}
  </section>

  <div class="flex flex-col gap-4">
    {#if v.messages.alert}
      <section class="panel flex gap-3.5 px-7 py-5 ring-1 ring-warn/30" role="alert">
        <span class="mt-1 shrink-0" title="Written by Claude from your data"><ClaudeMark size={15} /></span>
        <div>
          <h2 class="text-[15px] font-semibold text-warn">{v.messages.alert.title}</h2>
          <p class="mt-1 max-w-[90ch] text-sm leading-relaxed text-muted">{v.messages.alert.text}</p>
        </div>
      </section>
    {/if}
    <Tip items={tips} />

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-[7fr_5fr]">
      <Card title="My day">
        <div class="flex flex-col gap-2">
          {#if v.health.sleep}
            {@const s = v.health.sleep}
            <DayRow href="/sleep" icon={Moon} color={COLORS.sleep} value="{Math.floor(s.sleepS / 3600)}:{String(Math.floor((s.sleepS % 3600) / 60)).padStart(2, '0')}"
              title="Sleep" detail="{v.sleep!.performance} % of your need" aside="{formatClock(s.startLocal)}&#10;{formatClock(s.endLocal)}" />
          {/if}
          {#each v.activities as a (a.id)}
            <DayRow href="/activities/{a.id}" icon={isRun(a) ? Footprints : Dumbbell} color={COLORS.strain} value={strain(a.trainingLoad ?? 0).toFixed(1)}
              title={a.name ?? "Activity"} detail={activityDetail(a)} aside="{formatClock(a.startLocal)}&#10;{endClock(a)}" />
          {/each}
          {#each open as r (r.session.id)}
            {@const done = r.status === "done"}
            <DayRow href="/plan" icon={!done ? CalendarDays : r.session.sport === "other" ? Dumbbell : Footprints} color={done ? COLORS.strain : undefined} title={r.session.title}
              detail={[r.session.distanceM ? `${formatKm(r.session.distanceM, 1)} km` : null, r.session.durationS ? formatDuration(r.session.durationS) : null, r.session.target].filter(Boolean).join(" · ") || "Planned"}
              aside={done ? "Done" : r.status === "missed" ? "Missed" : "To do"}
              note={r.status !== "today" ? null : (v.messages.sessions[r.session.id] ?? adaptation(r.session.kind, v.recovery))} noteByClaude={!!v.messages.sessions[r.session.id]}>
              {#snippet action()}<DoneToggle result={r} />{/snippet}
            </DayRow>
          {/each}
          {#if !v.health.sleep && !v.activities.length && !open.length}
            <p class="py-6 text-center text-sm text-muted">{rest ? `Rest day: ${rest.session.title}` : "Nothing recorded or planned."}</p>
          {/if}
        </div>
      </Card>

      <Card title="Health monitor" aside={v.recovery.night ? undefined : "No night recorded"}>
        <div class="-mt-2 -mb-3">
          <MetricRow icon={Pulse} label="HRV" value={n(v.health.hrv?.lastNightAvg)} unit="ms" trend={v.trends.hrv} />
          <MetricRow icon={HeartPulse} label="Resting HR" value={n(v.health.restingHr)} unit="bpm" trend={v.trends.restingHr} />
          <MetricRow icon={Wind} label="Breathing" value={v.health.sleep?.respirationAvg?.toFixed(1) ?? "–"} unit="/min" trend={v.trends.respiration} />
          <MetricRow icon={Gauge} label="Stress" value={v.health.fullDay ? n(bb?.stressAvg) : "–"} trend={v.trends.stress} />
          <MetricRow icon={BatteryMedium} label="Body Battery" value={bb?.bodyBatteryMin == null ? "–" : `${bb.bodyBatteryMin}–${bb.bodyBatteryMax}`} />
          <MetricRow icon={Heart} label="Heart rate" value={v.heartRate?.minHr == null ? "–" : `${v.heartRate.minHr}–${v.heartRate.maxHr}`} unit="bpm" />
          <MetricRow icon={Footprints} label="Steps" value={bb?.steps == null ? "–" : formatInt(bb.steps)} trend={v.trends.steps} />
        </div>
      </Card>
    </div>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {#if week}
        <WeekCard totals={week.totals} plannedKm={week.plannedKm} sessions={week.sessions} upcoming={week.upcoming} />
        <LoadCard load={v.load} vo2max={week.vo2max} message={v.messages.load} />
      {/if}
      <Card title="Next race" class="flex flex-col">
        {#if race}
          <p class="text-[17px] font-semibold">{race.name}</p>
          <p class="mt-0.5 text-sm text-muted">
            {[race.distanceM && `${formatKm(race.distanceM, race.distanceM % 1000 ? 1 : 0)} km`, race.elevationGainM && `${formatInt(race.elevationGainM)} m up`, formatShortDay(race.date)].filter(Boolean).join(" · ")}
          </p>
          <p class="mt-auto pt-6"><span class="figures text-[54px] leading-none">{race.daysLeft}</span> <span class="text-sm text-muted">{race.daysLeft === 1 ? "day" : "days"} left</span></p>
          {#if race.estimate}
            <p class="mt-3 border-t border-line pt-3 text-sm text-muted" title={estimateBasis(race.estimate)}>Estimated finish <span class="figures ml-1 text-lg text-ink">{estimateLabel(race.estimate)}</span></p>
          {/if}
        {:else}
          <p class="text-sm text-muted">No goal race yet. Ask the Coach in Claude Desktop to add one.</p>
        {/if}
      </Card>
    </div>

    <Card title="Last 7 days">
      <div class="grid grid-cols-1 gap-10 md:grid-cols-3">
        <div>
          <p class="mb-3 text-xs text-faint">Sleep, % of your need</p>
          <MiniBars max={100} ariaLabel="Sleep over 7 days" bars={v.week.map((d) => ({
            key: d.date, label: weekday(d.date), value: d.sleep, text: n(d.sleep), color: COLORS.sleep,
          }))} />
        </div>
        <div>
          <p class="mb-3 text-xs text-faint">Recovery, %</p>
          <MiniBars max={100} ariaLabel="Recovery over 7 days" bars={v.week.map((d) => ({
            key: d.date, label: weekday(d.date), value: d.recovery, text: n(d.recovery), dim: d.partial,
            color: d.recovery == null ? COLORS.faint : { high: COLORS.high, medium: COLORS.medium, low: COLORS.low }[bandOf(d.recovery).key],
          }))} />
        </div>
        <div>
          <p class="mb-3 text-xs text-faint">Strain, 0 to {STRAIN_MAX}</p>
          <MiniBars max={STRAIN_MAX} ariaLabel="Strain over 7 days" bars={v.week.map((d) => ({
            key: d.date, label: weekday(d.date), value: d.strain || null, text: d.strain ? d.strain.toFixed(1) : "–", color: COLORS.strain,
          }))} />
        </div>
      </div>
    </Card>
  </div>
{/if}
