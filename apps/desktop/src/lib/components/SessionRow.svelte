<script lang="ts">
  // A planned session: what was planned, its status (with a way to mark it done), the activity that matched it, and GPT's advice to adapt it.
  import { KIND_INFO, paceSecPerKm, type AiProvider, type SessionResult } from "@fenix/core";
  import AiMark from "./AiMark.svelte";
  import DoneToggle from "./DoneToggle.svelte";
  import { SPORT_COLORS } from "$lib/charts/palette";
  import { formatDuration, formatInt, formatKm, formatPace } from "$lib/format";

  /** `advice`: GPT's word on adapting the session, if it wrote one. */
  let { result, advice = null, provider, large = false }: { result: SessionResult; advice?: string | null; provider?: AiProvider; large?: boolean } = $props();
  const s = $derived(result.session);
  const a = $derived(result.activity);

  /** Only what the tick does not say; done or planned is the tick itself. */
  const STATUS: Partial<Record<SessionResult["status"], { label: string; cls: string }>> = {
    partial: { label: "Partial", cls: "text-warn" },
    missed: { label: "Missed", cls: "text-bad" },
    today: { label: "Today", cls: "text-ink" },
    rest: { label: "Rest", cls: "text-muted" },
  };
  const st = $derived(STATUS[result.status]);

  const planned = $derived(
    [
      s.distanceM ? `${formatKm(s.distanceM, 1)} km` : null,
      s.durationS ? formatDuration(s.durationS) : null,
      s.elevationGainM ? `+${formatInt(s.elevationGainM)} m` : null,
      s.target,
    ].filter(Boolean).join(", "),
  );
</script>

<div class="flex flex-col gap-1">
  <div class="flex items-center justify-between gap-3">
    <p class="flex min-w-0 items-center gap-2 {large ? 'text-base' : 'text-sm'}">
      {#if s.kind !== "rest"}<span class="size-2 shrink-0 rounded-full" style="background: {SPORT_COLORS[s.sport]}"></span>{/if}
      <span class="truncate font-medium">{s.title}</span>
      <span class="shrink-0 text-xs text-faint">{KIND_INFO[s.kind].label}</span>
    </p>
    <span class="flex shrink-0 items-center gap-2">
      {#if st}
        <span class="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] {st.cls}">
          {st.label}{#if result.completion != null} ({Math.round(result.completion * 100)} %){/if}
        </span>
      {/if}
      <DoneToggle {result} />
    </span>
  </div>
  {#if planned}<p class="text-xs text-muted">{planned}</p>{/if}
  {#if s.description}<p class="text-xs leading-relaxed whitespace-pre-line text-faint {large ? '' : 'line-clamp-2'}">{s.description}</p>{/if}
  {#if advice}
    <p class="mt-1 flex gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs leading-relaxed text-warn">
      <span class="mt-0.5 shrink-0" title="AI-generated from your data"><AiMark size={12} {provider} /></span>{advice}
    </p>
  {/if}
  {#if a}
    <a href="/activities/{a.id}" class="mt-0.5 text-xs text-muted hover:text-accent">
      ↳ {a.name ?? "Activity"}: {formatKm(a.distanceM, 1)} km, {formatDuration(a.movingS ?? a.durationS)}{a.sport !== "other" ? `, ${formatPace(paceSecPerKm(a.avgSpeed))} /km` : ""}
    </a>
  {/if}
</div>
