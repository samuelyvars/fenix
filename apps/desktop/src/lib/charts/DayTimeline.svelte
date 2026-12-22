<!--
  The day at a glance, midnight to midnight: the night (from the evening before), activities, Body Battery
  through the day, and now. One axis: Body Battery 0-100; the rest are bands on a lane under it.
-->
<script lang="ts">
  import type { Activity, Sleep } from "@fenix/core";
  import { SPORT_COLORS, COLORS } from "./palette";

  type Props = {
    date: string;
    sleep: Sleep | null;
    activities: Activity[];
    /** Body Battery [epoch ms, level], oldest first. */
    battery: [number, number][];
    /** Shown with a line when the day is today. */
    now: Date | null;
  };
  let { date, sleep, activities, battery, now }: Props = $props();

  const H = 168;
  const LANE = { top: 132, h: 16 };
  const M = { left: 8, right: 8 };
  let width = $state(0);
  const plotW = $derived(Math.max(0, width - M.left - M.right));
  const midnight = $derived(new Date(`${date}T00:00:00`).getTime());
  /** Hours since midnight, clamped to the day. */
  const hourOf = (ms: number) => Math.min(24, Math.max(0, (ms - midnight) / 3_600_000));
  const localMs = (local: string) => new Date(local.slice(0, 19)).getTime();
  const x = (hour: number) => M.left + (hour / 24) * plotW;
  const y = (level: number) => 8 + (1 - level / 100) * (LANE.top - 18);

  const night = $derived(sleep?.startLocal && sleep.endLocal ? { from: hourOf(localMs(sleep.startLocal)), to: hourOf(localMs(sleep.endLocal)), label: `${sleep.startLocal.slice(11, 16)} to ${sleep.endLocal.slice(11, 16)}` } : null);
  const blocks = $derived(
    activities.map((a) => {
      const start = localMs(a.startLocal);
      return { id: a.id, from: hourOf(start), to: hourOf(start + (a.durationS ?? 0) * 1000), color: SPORT_COLORS[a.sport], name: a.name ?? "Activity", clock: a.startLocal.slice(11, 16) };
    }),
  );
  const line = $derived(battery.map(([at, level], i) => `${i ? "L" : "M"}${x(hourOf(at)).toFixed(1)},${y(level).toFixed(1)}`).join(""));
  const nowHour = $derived(now ? hourOf(now.getTime()) : null);
  const summary = $derived(
    [night && `slept ${night.label}`, ...blocks.map((b) => `${b.name} at ${b.clock}`), battery.length && `Body Battery ${battery[0]![1]} to ${battery.at(-1)![1]}`].filter(Boolean).join(", "),
  );
</script>

<div class="w-full" bind:clientWidth={width}>
  {#if width > 0}
    <svg {width} height={H} role="img" aria-label="Your day: {summary || 'nothing recorded'}" class="block overflow-visible">
      {#each [6, 12, 18] as h (h)}
        <line x1={x(h)} x2={x(h)} y1="4" y2={LANE.top + LANE.h} stroke={COLORS.grid} />
      {/each}
      {#if night}
        <a href="/sleep" aria-label="Sleep {night.label}">
          <rect x={x(night.from)} y={LANE.top} width={Math.max(4, x(night.to) - x(night.from))} height={LANE.h} rx="4" fill={COLORS.sleep} opacity="0.55" />
          {#if x(night.to) - x(night.from) > 90}
            <text x={x(night.from) + 8} y={LANE.top + 12} font-size="11" fill={COLORS.ink}>Sleep {night.label}</text>
          {/if}
        </a>
      {/if}
      {#each blocks as b (b.id)}
        <a href="/activities/{b.id}" aria-label="{b.name} at {b.clock}">
          <rect x={x(b.from)} y={LANE.top} width={Math.max(6, x(b.to) - x(b.from))} height={LANE.h} rx="4" fill={b.color} />
          <title>{b.name}, {b.clock}</title>
        </a>
      {/each}
      {#if line}
        <path d={line} fill="none" stroke={COLORS.accent} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      {/if}
      {#if nowHour != null}
        <line x1={x(nowHour)} x2={x(nowHour)} y1="2" y2={LANE.top + LANE.h + 2} stroke={COLORS.ink} stroke-opacity="0.5" stroke-dasharray="2 3" />
      {/if}
      {#each [0, 6, 12, 18, 24] as h (h)}
        <text x={x(h)} y={H - 2} font-size="10" fill={COLORS.faint} text-anchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}>{String(h % 24).padStart(2, "0")}:00</text>
      {/each}
    </svg>
  {/if}
</div>
