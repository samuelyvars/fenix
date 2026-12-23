<!-- Sync: last run, how far back each dataset goes, and opening at login. -->
<script lang="ts">
  import { invoke, isTauri } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
  import { ChevronDown } from "@lucide/svelte";
  import { DATASETS, getSetting, getSyncStates, tableCounts, type SyncStateRow } from "@fenix/core";
  import Card from "../Card.svelte";
  import Switch from "../Switch.svelte";
  import { getDb } from "$lib/db";
  import { errorMessage, formatDateTime, formatDay } from "$lib/format";
  import { syncNow, syncStatus } from "$lib/sync.svelte";
  import { reloadOnSync } from "./reload.svelte";

  const native = isTauri();
  const menuBar = navigator.userAgent.includes("Windows") ? "system tray" : "menu bar";
  let states = $state<SyncStateRow[]>([]);
  let historyStart = $state<string | null>(null);
  let counts = $state<Map<string, number>>(new Map());

  reloadOnSync(async () => {
    const { db, driver } = await getDb();
    [states, historyStart] = await Promise.all([getSyncStates(db), getSetting(db, "historyStart")]);
    counts = new Map((await tableCounts(driver)).map((t) => [t.table, t.rows]));
  });

  const rows = $derived([
    ...DATASETS.map((ds) => {
      const state = states.find((s) => s.dataset === ds.id);
      const complete = !!(state?.backfilledFrom && historyStart && state.backfilledFrom <= historyStart);
      return { id: ds.id as string, label: ds.label, state, complete, rows: counts.get(ds.id) ?? 0 };
    }),
    // Activities go back to the oldest one on Garmin.
    { id: "activities", label: "Activities", state: states.find((s) => s.dataset === "activities"), complete: false, rows: counts.get("activity") ?? 0 },
  ]);

  const datasetErrors = $derived(rows.filter((d) => d.state?.status === "error").length);

  let atLogin = $state<boolean | null>(null);
  let loginError = $state<string | null>(null);
  onMount(() => {
    if (native) invoke<boolean>("launch_at_login").then((v) => (atLogin = v), (e) => (loginError = errorMessage(e)));
  });
  async function toggleLogin() {
    loginError = null;
    try {
      atLogin = await invoke<boolean>("set_launch_at_login", { enabled: !atLogin });
    } catch (e) {
      loginError = errorMessage(e);
    }
  }
</script>

<Card title="Synchronization" class="min-w-0">
  <div class="flex items-center justify-between gap-3 rounded-2xl bg-black/20 px-4 py-3.5">
    <p class="min-w-0 text-sm {syncStatus.last && !syncStatus.last.ok ? 'text-bad' : 'text-muted'} selectable">
      {#if syncStatus.running}
        {syncStatus.progress ? `${syncStatus.progress.label}: ${formatDay(syncStatus.progress.start)} → ${formatDay(syncStatus.progress.end)}` : "Starting…"}
      {:else if syncStatus.last}
        {syncStatus.last.message}
        <span class="ml-1 text-faint">{formatDateTime(syncStatus.last.at)}</span>
      {:else}
        Not synced yet.
      {/if}
    </p>
    <button class="btn" onclick={() => syncNow()} disabled={!native || syncStatus.running}>
      {syncStatus.running ? "Syncing…" : "Sync now"}
    </button>
  </div>
  <p class="mt-3 text-xs text-faint">
    On launch, then every 30 minutes, even with the window closed: Fenix stays in the {menuBar} until you quit it.
    The last 3 days are always fetched again: Garmin finalises sleep and HRV after you wake up.
  </p>
  <div class="mt-4 flex items-center justify-between gap-4 pt-2">
    <div>
      <p class="text-sm" id="at-login">Open at login</p>
      <p class="mt-0.5 text-xs text-faint">Starts in the {menuBar}, without opening the window.</p>
    </div>
    <Switch on={atLogin === true} labelledby="at-login" disabled={atLogin === null} onclick={toggleLogin} />
  </div>
  {#if loginError}<p class="mt-2 text-xs text-bad selectable">{loginError}</p>{/if}
  <details class="group mt-5">
    <summary class="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
      <span>Import details {#if datasetErrors}<span class="ml-1 text-xs text-bad">({datasetErrors} {datasetErrors === 1 ? "error" : "errors"})</span>{/if}</span>
      <ChevronDown size={15} class="shrink-0 transition-transform group-open:rotate-180" />
    </summary>
    <table class="data-table mt-2 w-full text-sm">
      <tbody>
        {#each rows as d (d.id)}
          <tr>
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
                N/A
              {/if}
            </td>
            <td class="w-16 py-1.5 text-right tabular-nums">{d.rows}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>
</Card>
