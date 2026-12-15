<script lang="ts">
  import { onMount } from "svelte";
  import { invoke, isTauri } from "@tauri-apps/api/core";
  import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
  import {
    DATASETS,
    checkConnection,
    getSyncStates,
    deleteSetting,
    describeGarminError,
    getSetting,
    maskApiKey,
    schemaVersion,
    setSetting,
    tableCounts,
    type Settings,
    type SyncStateRow,
  } from "@fenix/core";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Card from "$lib/components/Card.svelte";
  import { getDb } from "$lib/db";
  import { apiKey, getGarminClient, resetGarminClient, type ApiKeyStatus } from "$lib/garmin";
  import { appState } from "$lib/state.svelte";
  import { daysUntil, dmyToIso, errorMessage, formatAgo, formatDateTime, formatDay, isoToDmy } from "$lib/format";
  import { syncNow, syncStatus } from "$lib/sync.svelte";
  import { backUp, backups, refreshBackups } from "$lib/backup.svelte";
  import { insightStatus, loadInsightStatus, writeInsights } from "$lib/insights.svelte";

  const KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken";
  const native = isTauri();

  let keyStatus = $state<ApiKeyStatus | null>(null);
  let maskedKey = $state<string | null>(null);
  let lastCheck = $state<Settings["lastConnectionCheck"] | null>(null);
  let checking = $state(false);

  let newKey = $state("");
  let savingKey = $state(false);
  let keyError = $state<string | null>(null);

  let expiresOn = $state(""); // saved YYYY-MM-DD
  let expiresInput = $state(""); // typed DD/MM/YYYY
  let expiryError = $state<string | null>(null);

  let syncStates = $state<SyncStateRow[]>([]);
  let historyStart = $state<string | null>(null);
  let hrProfile = $state<Settings["heartRateProfile"] | null>(null);

  let dbInfo = $state<{ path: string; version: string | null; tables: { table: string; rows: number }[] } | null>(null);

  const expiresIn = $derived(expiresOn ? daysUntil(expiresOn) : null);
  const statusTone = $derived(
    !keyStatus?.exists ? "bad" : lastCheck ? (lastCheck.ok ? "good" : "bad") : "warn",
  );
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  async function refresh() {
    const { db, driver, path } = await getDb();
    keyStatus = await apiKey.status();
    maskedKey = keyStatus.exists ? maskApiKey(await apiKey.read()) : null;
    lastCheck = await getSetting(db, "lastConnectionCheck");
    expiresOn = (await getSetting(db, "apiKeyExpiresOn")) ?? "";
    expiresInput = isoToDmy(expiresOn);
    dbInfo = { path, version: await schemaVersion(driver), tables: await tableCounts(driver) };
    syncStates = await getSyncStates(db);
    historyStart = await getSetting(db, "historyStart");
    hrProfile = await getSetting(db, "heartRateProfile");
    insights = (await getSetting(db, "insights")) ?? insights;
    await loadInsightStatus();
  }

  // Reload after each sync, and after each request while a sync runs (row counts move).
  $effect(() => {
    void syncStatus.progress;
    if (syncStatus.version && native) refresh().catch((e) => (appState.dbError = errorMessage(e)));
  });

  const rowCount = (table: string) => dbInfo?.tables.find((t) => t.table === table)?.rows ?? 0;
  const datasetRows = $derived(
    DATASETS.map((ds) => {
      const st = syncStates.find((s) => s.dataset === ds.id);
      const complete = !!(st?.backfilledFrom && historyStart && st.backfilledFrom <= historyStart);
      return { id: ds.id as string, label: ds.label, state: st, complete, rows: rowCount(ds.id) };
    }).concat(
      (() => {
        // Activities go back to the oldest one on Garmin: complete once a run has ended.
        const st = syncStates.find((s) => s.dataset === "activities");
        return [{ id: "activities", label: "Activities", state: st, complete: false, rows: rowCount("activity") }];
      })(),
    ),
  );

  async function testConnection() {
    checking = true;
    const { db } = await getDb();
    try {
      const r = await checkConnection(await getGarminClient());
      // displayName is an internal Garmin id (UUID): not shown.
      lastCheck = {
        at: new Date().toISOString(),
        ok: true,
        message: `Connected to Garmin. Token valid until ${formatDateTime(r.tokenExpiresAt)}.`,
      };
    } catch (e) {
      lastCheck = { at: new Date().toISOString(), ok: false, message: describeGarminError(e) };
    } finally {
      await setSetting(db, "lastConnectionCheck", lastCheck!);
      checking = false;
      await refresh();
    }
  }

  async function saveKey(event: SubmitEvent) {
    event.preventDefault();
    keyError = null;
    savingKey = true;
    try {
      await apiKey.save(newKey);
      newKey = "";
      const { db } = await getDb();
      await deleteSetting(db, "garminToken"); // the old token belonged to the old key
      await deleteSetting(db, "lastConnectionCheck");
      resetGarminClient();
      await testConnection();
    } catch (e) {
      keyError = errorMessage(e);
    } finally {
      savingKey = false;
    }
  }

  async function saveExpiry() {
    expiryError = null;
    const iso = expiresInput.trim() ? dmyToIso(expiresInput) : "";
    if (iso === null) {
      expiryError = "Expected format: DD/MM/YYYY";
      return;
    }
    expiresOn = iso;
    expiresInput = isoToDmy(iso);
    const { db } = await getDb();
    if (expiresOn) await setSetting(db, "apiKeyExpiresOn", expiresOn);
    else await deleteSetting(db, "apiKeyExpiresOn");
    appState.keyExpiresOn = expiresOn || null;
  }

  let atLogin = $state<boolean | null>(null);
  let loginError = $state<string | null>(null);
  async function toggleLogin() {
    loginError = null;
    try {
      atLogin = await invoke<boolean>("set_launch_at_login", { enabled: !atLogin });
    } catch (e) {
      loginError = errorMessage(e);
    }
  }

  // Messages of the day, by Claude: on unless turned off.
  let insights = $state<Settings["insights"]>({ enabled: true, about: "" });
  async function saveInsights(next: Settings["insights"]) {
    insights = next;
    await setSetting((await getDb()).db, "insights", next);
  }

  const backUpNow = async () => backUp((await getDb()).driver, appState.today).catch(() => {}); // error shown below

  onMount(() => {
    if (native) {
      invoke<boolean>("launch_at_login").then((v) => (atLogin = v), (e) => (loginError = errorMessage(e)));
      void refreshBackups().catch(() => {});
    }
    if (native) refresh().catch((e) => (appState.dbError = errorMessage(e)));
  });

  const toneClass = { good: "bg-good", warn: "bg-warn", bad: "bg-bad" } as const;
</script>

<PageHeader title="Settings" subtitle="Fenix" />

<div class="grid grid-cols-1 gap-4 xl:grid-cols-[1.4fr_1fr]">
  <!-- Garmin connection -->
  <Card title="Garmin connection">
    <div class="flex items-start justify-between gap-6">
      <div class="min-w-0">
        <div class="flex items-center gap-2.5">
          <span class="size-2 rounded-full {toneClass[statusTone]}"></span>
          <p class="text-[15px] font-medium">
            {#if !native}
              Available in the app
            {:else if !keyStatus}
              …
            {:else if keyStatus.exists}
              Key saved <span class="ml-1 font-mono text-[13px] text-muted">{maskedKey}</span>
            {:else}
              No key saved
            {/if}
          </p>
        </div>
        {#if keyStatus}
          <p class="mt-1.5 font-mono text-[11px] text-faint selectable">{keyStatus.path}</p>
        {/if}
        {#if lastCheck}
          <p class="mt-3 text-sm selectable {lastCheck.ok ? 'text-muted' : 'text-bad'}">
            {lastCheck.message}
            <span class="text-faint">· checked {formatDateTime(lastCheck.at)}</span>
          </p>
        {/if}
      </div>
      <button
        class="btn"
        onclick={testConnection}
        disabled={!native || !keyStatus?.exists || checking}
      >
        {checking ? "Checking…" : "Test connection"}
      </button>
    </div>

    <form class="mt-6 border-t border-line pt-5" onsubmit={saveKey}>
      <label for="api-key" class="text-[13px] text-muted">{keyStatus?.exists ? "Replace key" : "Add key"}</label>
      <div class="mt-2 flex gap-2">
        <input
          id="api-key"
          type="password"
          autocomplete="off"
          spellcheck="false"
          placeholder="GCDC_…"
          bind:value={newKey}
          class="min-w-0 flex-1 rounded-full border border-line bg-black/30 px-4 py-2 font-mono text-sm placeholder:text-faint focus:border-white/30 focus:outline-none"
        />
        <button
          type="submit"
          class="btn btn-main"
          disabled={!native || !newKey.trim() || savingKey}
        >
          {savingKey ? "Saving…" : "Save"}
        </button>
      </div>
      {#if keyError}<p class="mt-2 text-sm text-bad selectable">{keyError}</p>{/if}
      <p class="mt-2 text-xs text-faint">
        Create the key on
        <button type="button" class="text-muted underline decoration-faint underline-offset-2 hover:text-ink" onclick={() => openUrl(KEY_PAGE)}>
          Garmin Connect → Personal API
        </button>. It is stored on this Mac only, readable by you alone.
      </p>
    </form>

    <div class="mt-6 flex items-end justify-between gap-6 border-t border-line pt-5">
      <div>
        <label for="key-expiry" class="text-[13px] text-muted">Key expiry</label>
        <input
          id="key-expiry"
          type="text"
          inputmode="numeric"
          placeholder="DD/MM/YYYY"
          bind:value={expiresInput}
          onchange={saveExpiry}
          disabled={!native}
          class="mt-2 block w-36 rounded-full border border-line bg-black/30 px-4 py-2 font-mono text-sm placeholder:text-faint focus:border-white/30 focus:outline-none"
        />
        {#if expiryError}<p class="mt-1.5 text-xs text-bad">{expiryError}</p>{/if}
      </div>
      <p class="pb-2 text-sm {expiresIn !== null && expiresIn <= 10 ? 'text-warn' : 'text-muted'}">
        {#if expiresIn === null}
          Enter it to get a reminder 10 days before.
        {:else if expiresIn < 0}
          Expired {plural(-expiresIn, "day")} ago.
        {:else}
          Expires in {plural(expiresIn, "day")}.
        {/if}
      </p>
    </div>
  </Card>

  <div class="flex flex-col gap-4">
    <!-- Heart rate profile -->
    <Card title="Heart rate profile">
      {#if hrProfile}
        <div class="grid grid-cols-3 gap-4">
          {#each [["Max HR", hrProfile.maxHr], ["Threshold HR", hrProfile.thresholdHr], ["Resting HR", hrProfile.restingHr]] as [label, value] (label)}
            <div>
              <p class="text-[13px] text-muted">{label}</p>
              <p class="mt-1 text-xl font-semibold tabular-nums">{value ?? "–"}<span class="ml-1 text-xs font-normal text-faint">bpm</span></p>
            </div>
          {/each}
        </div>
        <p class="mt-4 text-xs text-faint">
          Zones from {hrProfile.zoneFloors.join(" · ")} bpm. From Garmin ({hrProfile.method === "HR_MAX" ? "% of max HR" : hrProfile.method}),
          updated {formatAgo(hrProfile.fetchedAt)}. Used for the pace in zone 2.
        </p>
      {:else}
        <p class="text-sm text-muted">Taken from your Garmin heart rate zones on the first sync.</p>
      {/if}
    </Card>

    <!-- Sync -->
    <Card title="Messages of the day">
      <div class="flex items-start justify-between gap-4">
        <div>
          <p class="text-sm" id="insights-on">Written by Claude</p>
          <p class="mt-0.5 max-w-[60ch] text-xs leading-relaxed text-faint">
            After a sync that brings something new (a night, an activity), Claude Code reads your figures and writes the advice
            across the app: your day, your week and sessions on Plan, a debrief of each activity, and an alert when something needs attention.
            They go to Claude through your account. Off, or until Claude has written, the app's own rules give the advice.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={insights.enabled}
          aria-labelledby="insights-on"
          class="relative h-6 w-10 shrink-0 rounded-full disabled:opacity-40 {insights.enabled ? 'bg-accent' : 'bg-white/15'}"
          onclick={() => saveInsights({ ...insights, enabled: !insights.enabled })}
          disabled={!native}
        >
          <span class="absolute top-1 left-1 size-4 rounded-full bg-ink {insights.enabled ? 'translate-x-4' : ''}"></span>
        </button>
      </div>
      <label for="about" class="mt-5 block text-[13px] text-muted">About you</label>
      <textarea
        id="about"
        rows="3"
        maxlength="600"
        placeholder="What Claude should know: when you usually run, how you sleep before races, an old injury…"
        value={insights.about}
        onchange={(e) => saveInsights({ ...insights, about: e.currentTarget.value })}
        class="mt-2 w-full resize-none rounded-2xl border border-line bg-black/30 px-4 py-3 text-sm leading-relaxed placeholder:text-faint focus:border-white/30 focus:outline-none"
      ></textarea>
      <div class="mt-3 flex items-center justify-between gap-4">
        <p class="text-xs {insightStatus.last && !insightStatus.last.ok ? 'text-bad' : 'text-faint'} selectable">
          {#if insightStatus.writing}
            Claude is writing…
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

    <Card title="Sync">
      <div class="flex items-start justify-between gap-4">
        <p class="text-sm {syncStatus.last && !syncStatus.last.ok ? 'text-bad' : 'text-muted'} selectable">
          {#if syncStatus.running}
            {syncStatus.progress
              ? `${syncStatus.progress.label}: ${formatDay(syncStatus.progress.start)} → ${formatDay(syncStatus.progress.end)}`
              : "Starting…"}
          {:else if syncStatus.last}
            {syncStatus.last.message}
            <span class="text-faint">· {formatDateTime(syncStatus.last.at)}</span>
          {:else}
            Not synced yet.
          {/if}
        </p>
        <button
          class="btn"
          onclick={() => syncNow()}
          disabled={!native || syncStatus.running}
        >
          {syncStatus.running ? "Syncing…" : "Sync now"}
        </button>
      </div>
      <table class="mt-4 w-full text-sm">
        <tbody>
          {#each datasetRows as d (d.id)}
            <tr class="border-t border-line">
              <td class="py-1.5 text-muted">{d.label}</td>
              <td class="py-1.5 text-right text-xs text-faint">
                {#if d.state?.status === "error"}
                  <span class="text-bad" title={d.state.error ?? ""}>error</span>
                {:else if d.id === "activities" && d.state?.syncedThrough && d.state.backfilledFrom}
                  since {formatDay(d.state.backfilledFrom)}
                {:else if d.complete}
                  since {formatDay(historyStart!)}
                {:else if d.state?.backfilledFrom}
                  back to {formatDay(d.state.backfilledFrom)}…
                {:else}
                  –
                {/if}
              </td>
              <td class="w-16 py-1.5 text-right tabular-nums">{d.rows}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="mt-3 text-xs text-faint">
        On launch, then every 30 minutes, even with the window closed: Fenix stays in the menu bar until you quit it.
        The last 3 days are always fetched again: Garmin finalises sleep and HRV after you wake up.
      </p>
      <div class="mt-4 flex items-center justify-between gap-4 border-t border-line pt-4">
        <div>
          <p class="text-sm" id="at-login">Open at login</p>
          <p class="mt-0.5 text-xs text-faint">Starts in the menu bar, without opening the window.</p>
        </div>
        <button
          role="switch"
          aria-checked={atLogin === true}
          aria-labelledby="at-login"
          class="relative h-6 w-10 shrink-0 rounded-full disabled:opacity-40 {atLogin ? 'bg-accent' : 'bg-white/15'}"
          onclick={toggleLogin}
          disabled={atLogin === null}
        >
          <span class="absolute top-1 left-1 size-4 rounded-full bg-ink {atLogin ? 'translate-x-4' : ''}"></span>
        </button>
      </div>
      {#if loginError}<p class="mt-2 text-xs text-bad selectable">{loginError}</p>{/if}
    </Card>

    <!-- Backups -->
    <Card title="Backups">
      <div class="flex items-start justify-between gap-4">
        <p class="text-sm text-muted">
          {#if backups.list[0]}
            Last one {formatAgo(new Date(backups.list[0].at).toISOString())}
            <span class="text-faint">· {backups.list.length} kept, {Math.round(backups.list.reduce((a, b) => a + b.bytes, 0) / 1e6)} MB</span>
          {:else}
            No backup yet.
          {/if}
        </p>
        <div class="flex shrink-0 items-center gap-3">
          {#if backups.list[0]}
            <button class="text-xs text-muted hover:text-ink" onclick={() => revealItemInDir(backups.list[0]!.path)}>Show</button>
          {/if}
          <button
            class="btn"
            onclick={backUpNow}
            disabled={!native || backups.running}
          >
            {backups.running ? "Backing up…" : "Back up now"}
          </button>
        </div>
      </div>
      {#if backups.error}<p class="mt-2 text-xs text-bad selectable">{backups.error}</p>{/if}
      <p class="mt-3 text-xs text-faint">One a day (the last 7 are kept), and one before each change of the database structure.</p>
    </Card>

    <!-- Database -->
    <Card title="Database">
      {#if dbInfo}
        <div class="flex items-start justify-between gap-4">
          <p class="min-w-0 font-mono text-[11px] break-all text-faint selectable">{dbInfo.path}</p>
          <button class="shrink-0 text-xs text-muted hover:text-ink" onclick={() => revealItemInDir(dbInfo!.path)}>
            Show
          </button>
        </div>
        <p class="mt-3 text-sm text-muted">Schema: <span class="font-mono text-ink">{dbInfo.version ?? "empty"}</span></p>
        <table class="mt-3 w-full text-sm">
          <tbody>
            {#each dbInfo.tables as t (t.table)}
              <tr class="border-t border-line">
                <td class="py-1.5 font-mono text-[12px] text-muted">{t.table}</td>
                <td class="py-1.5 text-right tabular-nums">{t.rows}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="text-sm text-muted">{native ? "Opening…" : "Available in the app."}</p>
      {/if}
    </Card>

    <p class="px-1 text-xs text-faint">Fenix 0.9.0</p>
  </div>
</div>
