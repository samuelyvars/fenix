<!-- Backups: the last one, how many are kept, and one on demand. -->
<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { onMount } from "svelte";
  import Card from "../Card.svelte";
  import { backUp, backups, refreshBackups } from "$lib/backup.svelte";
  import { getDb } from "$lib/db";
  import { formatAgo } from "$lib/format";
  import { appState } from "$lib/state.svelte";

  const native = isTauri();
  onMount(() => {
    if (native) void refreshBackups().catch(() => {});
  });
  const backUpNow = async () => backUp((await getDb()).driver, appState.today).catch(() => {}); // the error shows below
</script>

<Card title="Backups" class="min-w-0">
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div>
      {#if backups.list[0]}
        <p class="figures text-2xl">{backups.list.length}<span class="ml-1 text-sm font-normal text-muted"> kept</span></p>
        <p class="mt-0.5 text-xs text-faint">Last backup {formatAgo(new Date(backups.list[0].at).toISOString())} · {Math.round(backups.list.reduce((a, b) => a + b.bytes, 0) / 1e6)} MB</p>
      {:else}
        <p class="text-sm text-muted">No backup yet.</p>
      {/if}
    </div>
    <div class="flex shrink-0 items-center gap-3">
      {#if backups.list[0]}
        <button class="text-xs text-muted hover:text-ink" onclick={() => revealItemInDir(backups.list[0]!.path)}>Show</button>
      {/if}
      <button class="btn" onclick={backUpNow} disabled={!native || backups.running}>
        {backups.running ? "Backing up…" : "Back up now"}
      </button>
    </div>
  </div>
  {#if backups.error}<p class="mt-2 text-xs text-bad selectable">{backups.error}</p>{/if}
  <p class="mt-4 border-t border-line pt-4 text-xs leading-relaxed text-faint">One per day (the last 3 are kept), and one before each change of the database structure.</p>
</Card>
