<!-- GPT messages: on or off, what the runner tells GPT about themself, and the last run. -->
<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { getSetting, setSetting, type Settings } from "@fenix/core";
  import Card from "../Card.svelte";
  import AiMark from "../AiMark.svelte";
  import CoachConnection from "./CoachConnection.svelte";
  import Switch from "../Switch.svelte";
  import { getDb } from "$lib/db";
  import { formatDateTime } from "$lib/format";
  import { insightStatus, loadInsightStatus, writeInsights } from "$lib/insights.svelte";
  import { reloadOnSync } from "./reload.svelte";

  const native = isTauri();
  // On unless turned off.
  let insights = $state<Settings["insights"]>({ enabled: true, about: "" });
  reloadOnSync(async () => {
    insights = (await getSetting((await getDb()).db, "insights")) ?? insights;
    await loadInsightStatus();
  });

  async function save(next: Settings["insights"]) {
    insights = next;
    await setSetting((await getDb()).db, "insights", next);
  }
</script>

<Card title="OpenAI & coach" class="flex min-w-0 flex-col">
  <CoachConnection />
  <div class="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-black/20 px-3 py-3">
    <div class="flex min-w-0 items-center gap-1.5">
      <span class="grid size-10 shrink-0 place-items-center rounded-full bg-white/[0.06]"><AiMark size={24} /></span>
      <div class="min-w-0">
        <p class="text-sm font-semibold" id="insights-on">GPT-6.1 Terra</p>
        <p class="mt-0.5 text-xs text-muted">High reasoning (Codex)</p>
      </div>
    </div>
    <Switch on={insights.enabled} labelledby="insights-on" disabled={!native} onclick={() => save({ ...insights, enabled: !insights.enabled })} />
  </div>
  <p class="mt-3 text-xs leading-relaxed text-faint">
    Daily coaching, recovery advice, training adaptations and activity debriefs are generated after new Garmin data arrives.
    Uses your signed-in Codex account to send the day's facts to OpenAI.
  </p>
  <label for="about" class="mt-5 block text-[13px] text-muted">About you</label>
  <textarea
    id="about"
    rows="3"
    maxlength="600"
    placeholder="What GPT should know: when you usually run, your goals, or an old injury…"
    value={insights.about}
    onchange={(e) => save({ ...insights, about: e.currentTarget.value })}
    class="field mt-2 w-full resize-none rounded-2xl py-3 leading-relaxed"
  ></textarea>
  <div class="mt-auto pt-5">
    <div class="flex items-center justify-between gap-3 pt-2">
      <div class="min-w-0">
        <p class="text-sm font-medium {insightStatus.last && !insightStatus.last.ok && insights.enabled && !insightStatus.writing ? 'text-bad' : ''}">
          {#if insightStatus.writing}Writing messages…{:else if !insights.enabled}Automatic messages off{:else if insightStatus.last?.ok}Messages up to date{:else if insightStatus.last}Could not write messages{:else}Ready to generate{/if}
        </p>
        <p class="mt-0.5 text-xs leading-relaxed text-faint selectable">
          {#if insightStatus.writing}GPT is working…{:else if insightStatus.last}{insightStatus.last.message} <span class="text-faint">{formatDateTime(insightStatus.last.at)}</span>{:else}Write your first daily messages.{/if}
        </p>
      </div>
      <button class="btn" onclick={() => writeInsights(true)} disabled={!native || insightStatus.writing || !insights.enabled}>
        {insightStatus.writing ? "Writing…" : "Write now"}
      </button>
    </div>
  </div>
</Card>
