<!-- GPT messages: on or off, what the runner tells GPT about themself, and the last run. -->
<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { getSetting, setSetting, type Settings } from "@fenix/core";
  import Card from "../Card.svelte";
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

<Card title="Messages of the day">
  <div class="flex items-start justify-between gap-4">
    <div>
      <p class="text-sm" id="insights-on">GPT-6.1 Terra · High reasoning</p>
      <p class="mt-0.5 max-w-[60ch] text-xs leading-relaxed text-faint">
        After a sync that brings something new (a night, an activity), GPT reads your figures through Codex and writes the advice
        across the app: your day, your week and sessions on Plan, a debrief of each activity, and an alert when something needs attention.
        Requires a recent Codex CLI signed in to ChatGPT. The day’s facts are sent to OpenAI through your account. Turn this off to stop generating messages.
      </p>
    </div>
    <Switch on={insights.enabled} labelledby="insights-on" disabled={!native} onclick={() => save({ ...insights, enabled: !insights.enabled })} />
  </div>
  <label for="about" class="mt-5 block text-[13px] text-muted">About you</label>
  <textarea
    id="about"
    rows="3"
    maxlength="600"
    placeholder="What GPT should know: when you usually run, how you sleep before races, an old injury…"
    value={insights.about}
    onchange={(e) => save({ ...insights, about: e.currentTarget.value })}
    class="field mt-2 w-full resize-none rounded-2xl py-3 leading-relaxed"
  ></textarea>
  <div class="mt-3 flex items-center justify-between gap-4">
    <p class="text-xs {insightStatus.last && !insightStatus.last.ok ? 'text-bad' : 'text-faint'} selectable">
      {#if insightStatus.writing}
        GPT is writing…
      {:else if insightStatus.last}
        {insightStatus.last.message} · {formatDateTime(insightStatus.last.at)}
      {:else}
        Nothing written yet.
      {/if}
    </p>
    <button class="btn" onclick={() => writeInsights(true)} disabled={!native || insightStatus.writing || !insights.enabled}>
      {insightStatus.writing ? "Writing…" : "Write now"}
    </button>
  </div>
</Card>
