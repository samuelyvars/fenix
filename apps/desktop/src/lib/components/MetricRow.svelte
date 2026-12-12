<!-- One measure of the day: icon, name, value, and an arrow against the last 30 days. -->
<script lang="ts">
  import type { Trend } from "@fenix/core";
  import type { LucideIcon } from "@lucide/svelte";

  type Props = { icon: LucideIcon; label: string; value: string; unit?: string; detail?: string; trend?: Trend | null };
  let { icon: RowIcon, label, value, unit, detail, trend = null }: Props = $props();
  const missing = $derived(value === "–");
  const tone = $derived(!trend || trend.direction === "same" ? "text-faint" : { good: "text-accent", bad: "text-[#ff9f2e]", neutral: "text-strain" }[trend.tone]);
  const mark = $derived(trend ? { up: "▲", down: "▼", same: "●" }[trend.direction] : "");
  const said = $derived(trend ? { up: "above", down: "below", same: "at" }[trend.direction] + " your usual" : undefined);
</script>

<div class="flex items-center gap-3.5 border-t border-white/[0.07] py-3 first:border-0">
  <RowIcon size={18} strokeWidth={1.7} class="shrink-0 {missing ? 'text-faint' : 'text-muted'}" />
  <div class="min-w-0 flex-1">
    <p class="eyebrow {missing ? 'text-muted' : ''}">{label}</p>
    {#if detail}<p class="mt-0.5 truncate text-xs text-faint" title={detail}>{detail}</p>{/if}
  </div>
  <p class="figures text-[21px] leading-none {missing ? 'text-faint' : ''}">{value}{#if unit && !missing}<span class="ml-1 font-sans text-xs font-medium text-faint">{unit}</span>{/if}</p>
  <span class="w-3 text-center text-[9px] leading-none {tone}" title={said} aria-label={said}>{mark}</span>
</div>
