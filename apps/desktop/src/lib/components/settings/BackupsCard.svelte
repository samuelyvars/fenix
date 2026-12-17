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
      <button class="btn" onclick={backUpNow} disabled={!native || backups.running}>
        {backups.running ? "Backing up…" : "Back up now"}
      </button>
    </div>
  </div>
  {#if backups.error}<p class="mt-2 text-xs text-bad selectable">{backups.error}</p>{/if}
  <p class="mt-3 text-xs text-faint">One a day (the last 3 are kept), and one before each change of the database structure.</p>
</Card>
