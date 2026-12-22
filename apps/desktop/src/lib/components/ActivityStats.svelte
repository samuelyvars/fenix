<!-- Stats tab of an activity: every figure by theme, then best efforts and laps (or ski runs). -->
<script lang="ts">
  import { BEST_EFFORT_DISTANCES, BEST_EFFORT_LABELS, paceSecPerKm, skiRuns, sportKind, usesPace, type HeartRateProfile, type Lap } from "@fenix/core";
  import Card from "./Card.svelte";
  import TimeBars from "./TimeBars.svelte";
  import { speedText, statGroups, type ActivityData } from "$lib/activity";
  import { formatHms, formatInt, formatKm, formatPace, formatSpeed } from "$lib/format";

  let { data, profile }: { data: ActivityData & { laps: Lap[] }; profile: HeartRateProfile | null } = $props();

  const a = $derived(data.activity);
  const inPace = $derived(usesPace(a.typeKey));
  const groups = $derived(statGroups(data, profile));
  const runs = $derived(sportKind(a.typeKey) === "downhill" && data.track ? skiRuns(data.track) : []);
  const efforts = $derived.by(() => {
    const best = data.metrics?.bestEfforts ? (JSON.parse(data.metrics.bestEfforts) as Record<string, number>) : {};
    return BEST_EFFORT_DISTANCES.flatMap((m) => (best[m] == null ? [] : [{ m, s: best[m] }]));
  });
</script>

<div class="flex flex-col gap-4">
  <!-- Columns, not a grid: the cards have very different heights. Spaced by padding, as a margin would shift the next column. -->
  <div class="-mb-4 columns-1 gap-4 md:columns-2 xl:columns-3">
    {#each groups as g (g.title)}
      <div class="break-inside-avoid pb-4">
        <Card title={g.title}>
          <dl class="text-sm">
            {#each g.rows as r (r.label)}
              <div class="border-t border-line py-2 first:border-0 first:pt-0 last:pb-0">
                <div class="flex items-baseline justify-between gap-4">
                  <dt class="text-muted">{r.label}</dt>
                  <dd class="font-semibold whitespace-nowrap tabular-nums">{r.value}{#if r.unit}<span class="ml-1 text-xs font-normal text-faint">{r.unit}</span>{/if}</dd>
                </div>
                {#if r.note}<p class="mt-0.5 text-[11px] leading-snug text-faint">{r.note}</p>{/if}
              </div>
            {/each}
          </dl>
          {#if g.zones}<div class="mt-4 border-t border-line pt-4"><TimeBars zones={g.zones} /></div>{/if}
        </Card>
      </div>
    {/each}
    {#if efforts.length}
      <div class="break-inside-avoid pb-4">
        <Card title="Best efforts">
          <table class="w-full text-sm">
            <tbody class="tabular-nums">
              {#each efforts as e (e.m)}
                <tr class="border-t border-line first:border-0">
                  <td class="py-1.5 text-muted">{BEST_EFFORT_LABELS[e.m]}</td>
                  <td class="py-1.5 text-right font-semibold">{formatHms(e.s)}</td>
                  <td class="py-1.5 text-right text-muted">{formatPace(e.s / (e.m / 1000))} <span class="text-faint">/km</span></td>
                </tr>
              {/each}
            </tbody>
          </table>
          <p class="mt-3 text-xs text-faint">Fastest stretch of each distance in this activity.</p>
        </Card>
      </div>
    {/if}
  </div>

  {#if runs.length}
    <Card title="Runs">
      <table class="w-full text-sm">
        <thead class="text-left text-[11px] text-muted">
          <tr>
            <th class="py-2 font-medium">Run</th>
            <th class="py-2 text-right font-medium">Drop</th>
            <th class="py-2 text-right font-medium">Distance</th>
            <th class="py-2 text-right font-medium">Time</th>
            <th class="py-2 text-right font-medium">Avg speed</th>
            <th class="py-2 text-right font-medium">Top speed</th>
          </tr>
        </thead>
        <tbody class="tabular-nums">
          {#each runs as r, i (r.startS)}
            <tr class="border-t border-line">
              <td class="py-1.5 text-muted">{i + 1}</td>
              <td class="py-1.5 text-right">{formatInt(r.dropM)} <span class="text-faint">m</span></td>
              <td class="py-1.5 text-right">{formatKm(r.distanceM)} <span class="text-faint">km</span></td>
              <td class="py-1.5 text-right">{formatHms(r.movingS)}</td>
              <td class="py-1.5 text-right">{formatSpeed(r.avgSpeed)} <span class="text-faint">km/h</span></td>
              <td class="py-1.5 text-right font-medium">{formatSpeed(r.topSpeed)} <span class="text-faint">km/h</span></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </Card>
  {:else if data.laps.length > 1}
    <Card title="Laps">
      <table class="w-full text-sm">
        <thead class="text-left text-[11px] text-muted">
          <tr>
            <th class="py-2 font-medium">Lap</th>
            <th class="py-2 text-right font-medium">Distance</th>
            <th class="py-2 text-right font-medium">Time</th>
            <th class="py-2 text-right font-medium">{inPace ? "Pace" : "Speed"}</th>
            {#if inPace}<th class="py-2 text-right font-medium">GAP</th>{/if}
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
              <td class="py-1.5 text-right font-medium">{speedText(a.typeKey, l.avgSpeed).value}</td>
              {#if inPace}<td class="py-1.5 text-right text-muted">{formatPace(paceSecPerKm(l.gapSpeed))}</td>{/if}
              <td class="py-1.5 text-right">{l.avgHr ?? "N/A"}</td>
              <td class="py-1.5 text-right text-muted">{l.maxHr ?? "N/A"}</td>
              <td class="py-1.5 text-right text-muted">+{l.ascentM ?? 0} / −{l.descentM ?? 0}</td>
              <td class="py-1.5 text-right text-muted">{l.avgCadence ?? "N/A"}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </Card>
  {/if}
</div>
