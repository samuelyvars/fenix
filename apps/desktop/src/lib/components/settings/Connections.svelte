<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { getSetting, INSIGHT_EFFORT, INSIGHT_MODEL_LABEL, setSetting, type Settings } from "@fenix/core";
  import Card from "../Card.svelte";
  import ClaudeMark from "../ClaudeMark.svelte";
  import CoachConnection from "./CoachConnection.svelte";
  import GarminCard from "./GarminCard.svelte";
  import Switch from "../Switch.svelte";
  import { getDb } from "$lib/db";
  import { formatDateTime } from "$lib/format";
  import { claudeReady, insightStatus, loadInsightStatus, writeInsights } from "$lib/insights.svelte";
  import { reloadOnSync } from "./reload.svelte";

  const native = isTauri();
  let insights = $state<Settings["insights"]>({ enabled: true, about: "" });
  const ready = $derived(claudeReady());
  reloadOnSync(async () => {
    insights = (await getSetting((await getDb()).db, "insights")) ?? insights;
    await loadInsightStatus();
  });

  async function save(next: Settings["insights"]) {
    insights = next;
    await setSetting((await getDb()).db, "insights", next);
    insightStatus.settings = next;
  }
</script>

<div class="flex flex-col gap-4">
  <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <GarminCard />
    <Card title="Claude" class="flex min-w-0 flex-col">
      <CoachConnection />
    </Card>
  </div>
  <Card title="Daily messages">
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div class="flex min-w-0 flex-col">
        <div class="flex items-center justify-between gap-3 rounded-xl bg-black/20 px-3 py-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="grid size-9 shrink-0 place-items-center"><ClaudeMark size={22} motion={insightStatus.writing ? "busy" : "still"} /></span>
            <div class="min-w-0">
              <p class="text-sm font-semibold" id="insights-on">Automatic generation</p>
              <p class="mt-0.5 text-xs text-muted">{INSIGHT_MODEL_LABEL}, {INSIGHT_EFFORT} effort</p>
            </div>
          </div>
          <Switch on={insights.enabled} labelledby="insights-on" disabled={!native} onclick={() => save({ ...insights, enabled: !insights.enabled })} />
        </div>
        <p class="mt-3 text-xs leading-relaxed text-faint">Coaching advice and activity debriefs are generated after Garmin sync. Relevant facts are sent to Claude.</p>
        <div class="mt-2">
          <div class="flex items-center justify-between gap-3 pt-2">
            <div class="min-w-0">
              <p class="text-sm font-medium {insights.enabled && !insightStatus.writing && (!ready || insightStatus.last?.ok === false || insightStatus.failure) ? 'text-warn' : ''}">
                {#if insightStatus.writing}Writing messages…{:else if !insights.enabled}Automatic messages off{:else if insightStatus.checking}Checking Claude…{:else if !ready}Claude Code not connected{:else if insightStatus.failure || insightStatus.last?.ok === false}Could not write messages{:else if insightStatus.last?.ok}Last messages written{:else}Ready to generate{/if}
              </p>
              <p class="mt-0.5 text-xs leading-relaxed text-faint selectable">
                {#if insightStatus.writing}Claude is working…{:else if !ready && insights.enabled}Install Claude Code, sign in, then refresh.{:else if insightStatus.failure}{insightStatus.failure}{:else if insightStatus.last}{insightStatus.last.message} <span class="text-faint">{formatDateTime(insightStatus.last.at)}</span>{:else}Write your first daily messages.{/if}
              </p>
            </div>
            <button class="btn" onclick={() => writeInsights(true)} disabled={!native || insightStatus.writing || insightStatus.checking || !insights.enabled || !ready}>{insightStatus.writing ? 'Writing…' : 'Write now'}</button>
          </div>
        </div>
      </div>
      <div class="flex min-w-0 flex-col">
        <label for="about" class="block text-[13px] text-muted">About you</label>
        <textarea id="about" rows="3" maxlength="600" placeholder="What your coach should know: your schedule, goals or an old injury…" value={insights.about} onchange={(e) => save({ ...insights, about: e.currentTarget.value })} class="field mt-2 w-full grow resize-none rounded-2xl py-3 leading-relaxed"></textarea>
      </div>
    </div>
  </Card>
</div>
