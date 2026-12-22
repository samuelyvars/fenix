<!-- Garmin connection: the Personal API key, a connection test, and the key's expiry date. -->
<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { checkConnection, deleteSetting, describeGarminError, getSetting, maskApiKey, setSetting, type Settings } from "@fenix/core";
  import Card from "../Card.svelte";
  import { getDb } from "$lib/db";
  import { apiKey, getGarminClient, resetGarminClient, type ApiKeyStatus } from "$lib/garmin";
  import { appState } from "$lib/state.svelte";
  import { daysUntil, dmyToIso, errorMessage, formatDateTime, isoToDmy } from "$lib/format";
  import { reloadOnSync } from "./reload.svelte";

  let { onConnection }: { onConnection?: (connected: boolean) => void } = $props();

  const KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken";
  const native = isTauri();
  const TONES = { good: "bg-good", warn: "bg-warn", bad: "bg-bad" } as const;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  let keyStatus = $state<ApiKeyStatus | null>(null);
  let maskedKey = $state<string | null>(null);
  let lastCheck = $state<Settings["lastConnectionCheck"] | null>(null);
  let checking = $state(false);
  let newKey = $state("");
  let savingKey = $state(false);
  let keyError = $state<string | null>(null);
  let expiresOn = $state(""); // saved, YYYY-MM-DD
  let expiresInput = $state(""); // typed, DD/MM/YYYY
  let expiryError = $state<string | null>(null);

  const expiresIn = $derived(expiresOn ? daysUntil(expiresOn) : null);
  const tone = $derived(!keyStatus?.exists ? "bad" : lastCheck ? (lastCheck.ok ? "good" : "bad") : "warn");

  async function load() {
    const { db } = await getDb();
    keyStatus = await apiKey.status();
    maskedKey = keyStatus.exists ? maskApiKey(await apiKey.read()) : null;
    lastCheck = await getSetting(db, "lastConnectionCheck");
    expiresOn = (await getSetting(db, "apiKeyExpiresOn")) ?? "";
    expiresInput = isoToDmy(expiresOn);
    onConnection?.(keyStatus.exists && !!lastCheck?.ok);
  }
  reloadOnSync(load);

  async function testConnection() {
    checking = true;
    const { db } = await getDb();
    try {
      const r = await checkConnection(await getGarminClient());
      // displayName is an internal Garmin id (UUID): not shown.
      lastCheck = { at: new Date().toISOString(), ok: true, message: `Connected to Garmin. Token valid until ${formatDateTime(r.tokenExpiresAt)}.` };
    } catch (e) {
      lastCheck = { at: new Date().toISOString(), ok: false, message: describeGarminError(e) };
    } finally {
      await setSetting(db, "lastConnectionCheck", lastCheck!);
      checking = false;
      await load();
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
</script>

<Card title="Garmin Connect" class="flex min-w-0 flex-col">
  <div class="rounded-2xl bg-black/20 px-4 py-3.5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="flex items-center gap-2 text-sm font-medium">
          <span class="size-2 shrink-0 rounded-full {TONES[tone]}"></span>
          {#if !native}Available in the app{:else if !keyStatus}Checking…{:else if keyStatus.exists}Key saved{:else}No key saved{/if}
        </p>
        {#if maskedKey}<p class="mt-1 pl-4 font-mono text-xs break-all text-muted">{maskedKey}</p>{/if}
      </div>
      <button class="btn" onclick={testConnection} disabled={!native || !keyStatus?.exists || checking}>
        {checking ? "Checking…" : "Test connection"}
      </button>
    </div>
    {#if lastCheck}
      <p class="mt-3 text-xs leading-relaxed selectable {lastCheck.ok ? 'text-muted' : 'text-bad'}">{lastCheck.message}</p>
      <p class="mt-1 text-[11px] text-faint">Checked {formatDateTime(lastCheck.at)}</p>
    {/if}
  </div>

  <form class="mt-5" onsubmit={saveKey}>
    <label for="api-key" class="text-[13px] text-muted">{keyStatus?.exists ? "Replace API key" : "Personal API key"}</label>
    <div class="mt-2 flex gap-2">
      <input
        id="api-key"
        type="password"
        autocomplete="off"
        spellcheck="false"
        placeholder="GCDC_…"
        bind:value={newKey}
        class="field min-w-0 flex-1 font-mono"
      />
      <button type="submit" class="btn btn-main" disabled={!native || !newKey.trim() || savingKey}>
        {savingKey ? "Saving…" : "Save"}
      </button>
    </div>
    {#if keyError}<p class="mt-2 text-sm text-bad selectable">{keyError}</p>{/if}
    <p class="mt-2 text-xs leading-relaxed text-faint">
      Create your personal key in
      <button type="button" class="text-muted underline decoration-faint underline-offset-2 hover:text-ink" onclick={() => openUrl(KEY_PAGE)}>
        Garmin Connect → Personal API
      </button>. It is stored locally on this Mac.
    </p>
  </form>

  <div class="mt-auto pt-5">
    <div class="flex flex-wrap items-end gap-x-4 gap-y-2 border-t border-line pt-4">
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
          class="field mt-2 block w-36 font-mono"
        />
        {#if expiryError}<p class="mt-1.5 text-xs text-bad">{expiryError}</p>{/if}
      </div>
      <p class="max-w-[22ch] pb-2 text-xs leading-relaxed {expiresIn !== null && expiresIn <= 10 ? 'text-warn' : 'text-muted'}">
        {#if expiresIn === null}
          Get a reminder 10 days before expiry.
        {:else if expiresIn < 0}
          Expired {plural(-expiresIn, "day")} ago.
        {:else}
          Expires in {plural(expiresIn, "day")}.
        {/if}
      </p>
    </div>
    {#if keyStatus}<p class="mt-3 font-mono text-[10px] break-all text-faint selectable">{keyStatus.path}</p>{/if}
  </div>
</Card>
