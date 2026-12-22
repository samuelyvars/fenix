<!-- Training load this morning: form and what it means (by GPT, when it wrote about it), fitness, fatigue, load ratio, and VO2 max. -->
<script lang="ts">
  import { formVerdict, ratioVerdict, type LoadDay, type Message } from "@fenix/core";
  import Card from "../Card.svelte";
  import InsightNotice from "../InsightNotice.svelte";
  import AiMark from "../AiMark.svelte";

  type Props = { load: LoadDay | undefined; vo2max: { value: number; change: number | null } | null; message?: Message | null; expected?: boolean };
  let { load, vo2max, message = null, expected = true }: Props = $props();
  const verdict = $derived(load ? formVerdict(load.form) : null);
  const ratio = $derived(load ? ratioVerdict(load.ratio) : null);
  const TONES = { good: "text-good", neutral: "text-muted", warn: "text-warn", bad: "text-bad" } as const;
  const signed = (v: number) => `${v > 0.5 ? "+" : v < -0.5 ? "−" : ""}${Math.abs(Math.round(v))}`;
</script>

<Card title="Training load" class="flex flex-col">
  {#if load && verdict}
    <div class="flex items-baseline gap-2.5">
      <p class="figures text-[34px] leading-none">{signed(load.form)}</p>
      <p class="text-sm font-medium {TONES[verdict.tone]}">{verdict.label}</p>
    </div>
    {#if message}
      <p class="mt-2 text-xs leading-relaxed text-muted">
        <span class="mr-1 inline-flex items-center align-middle" title="AI-generated from your data"><AiMark size={11} provider={message.provider} /></span>{message.text}
      </p>
    {/if}
    {#if expected}<InsightNotice compact missing={!message} />{/if}
    <dl class="mt-auto grid grid-cols-2 gap-x-4 gap-y-3 pt-5 text-sm">
      <div><dt class="text-[11px] text-faint">Fitness</dt><dd class="figures text-lg">{Math.round(load.fitness)}</dd></div>
      <div><dt class="text-[11px] text-faint">Fatigue</dt><dd class="figures text-lg">{Math.round(load.fatigue)}</dd></div>
      <div title={ratio?.text}>
        <dt class="text-[11px] text-faint">Load ratio</dt>
        <dd class="figures text-lg">{load.ratio?.toFixed(2) ?? "N/A"}{#if ratio}<span class="ml-1.5 font-sans text-xs {TONES[ratio.tone]}">{ratio.label}</span>{/if}</dd>
      </div>
      <div title="Garmin's running estimate{vo2max?.change != null ? ', against 30 days ago' : ''}">
        <dt class="text-[11px] text-faint">VO2 max</dt>
        <dd class="figures text-lg">{vo2max ? vo2max.value.toFixed(1) : "N/A"}{#if vo2max?.change != null && Math.abs(vo2max.change) >= 0.1}<span class="ml-1.5 font-sans text-xs text-muted">{vo2max.change > 0 ? "+" : "−"}{Math.abs(vo2max.change).toFixed(1)}</span>{/if}</dd>
      </div>
    </dl>
  {:else}
    <p class="text-sm text-muted">Needs a few weeks of activities.</p>
  {/if}
</Card>
