<script lang="ts">
  // A planned session: what was planned, its status, the activity that matched it, and an adaptation to the day.
  import { KIND_INFO, paceSecPerKm, type SessionResult } from "@fenix/core";
  import { SPORT_COLORS } from "$lib/charts/palette";
  import { formatDuration, formatInt, formatKm, formatPace } from "$lib/format";

  let { result, adaptation = null, large = false }: { result: SessionResult; adaptation?: string | null; large?: boolean } = $props();
  const s = $derived(result.session);
  const a = $derived(result.activity);

  const STATUS = {
    done: { label: "Done", cls: "border-good/40 text-good" },
    partial: { label: "Partial", cls: "border-warn/40 text-warn" },
    missed: { label: "Missed", cls: "border-bad/40 text-bad" },
    today: { label: "Today", cls: "border-accent/40 text-accent" },
    upcoming: { label: "Planned", cls: "border-line text-muted" },
    rest: { label: "Rest", cls: "border-line text-muted" },
  } as const;
  const st = $derived(STATUS[result.status]);

  const planned = $derived(
    [
      s.distanceM ? `${formatKm(s.distanceM, 1)} km` : null,
      s.durationS ? formatDuration(s.durationS) : null,
      s.elevationGainM ? `+${formatInt(s.elevationGainM)} m` : null,
      s.target,
    ].filter(Boolean).join(" · "),
  );
</script>

<div class="flex flex-col gap-1">
  <div class="flex items-baseline justify-between gap-3">
    <p class="flex min-w-0 items-center gap-2 {large ? 'text-base' : 'text-sm'}">
      {#if s.kind !== "rest"}<span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[s.sport]}"></span>{/if}
      <span class="truncate font-medium">{s.title}</span>
      <span class="shrink-0 text-xs text-faint">{KIND_INFO[s.kind].label}</span>
    </p>
    <span class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] {st.cls}">
      {st.label}{#if result.completion != null && result.status !== "done"} · {Math.round(result.completion * 100)} %{/if}
    </span>
  </div>
  {#if planned}<p class="text-xs text-muted">{planned}</p>{/if}
  {#if s.description}<p class="text-xs leading-relaxed whitespace-pre-line text-faint {large ? '' : 'line-clamp-2'}">{s.description}</p>{/if}
  {#if adaptation}<p class="mt-1 rounded-lg bg-warn/10 px-3 py-2 text-xs leading-relaxed text-warn">{adaptation}</p>{/if}
  {#if a}
    <a href="/activities/{a.id}" class="mt-0.5 text-xs text-muted hover:text-accent">
      ↳ {a.name ?? "Activity"}: {formatKm(a.distanceM, 1)} km · {formatDuration(a.movingS ?? a.durationS)}{a.sport !== "other" ? ` · ${formatPace(paceSecPerKm(a.avgSpeed))} /km` : ""}
    </a>
  {/if}
</div>
