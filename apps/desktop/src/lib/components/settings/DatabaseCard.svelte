<!-- The database file: where it is, its size, its schema version and what each table holds. -->
<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { revealItemInDir } from "@tauri-apps/plugin-opener";
  import { schemaVersion, tableCounts } from "@fenix/core";
  import Card from "../Card.svelte";
  import { getDb } from "$lib/db";
  import { reloadOnSync } from "./reload.svelte";

  let info = $state<{ path: string; bytes: number; version: string | null; tables: { table: string; rows: number }[] } | null>(null);
  reloadOnSync(async () => {
    const { driver, path } = await getDb();
    const [version, tables, [size]] = await Promise.all([
      schemaVersion(driver),
      tableCounts(driver),
      driver.select<{ bytes: number }>("SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()"),
    ]);
    info = { path, bytes: size?.bytes ?? 0, version, tables };
  });
</script>

<Card title="Database">
  {#if info}
    <div class="flex items-start justify-between gap-4">
      <p class="min-w-0 font-mono text-[11px] break-all text-faint selectable">{info.path}</p>
      <button class="shrink-0 text-xs text-muted hover:text-ink" onclick={() => revealItemInDir(info!.path)}>Show</button>
    </div>
    <p class="mt-3 text-sm text-muted">
      {(info.bytes / 1e6).toFixed(1)} MB · schema <span class="font-mono text-ink">{info.version ?? "empty"}</span>
    </p>
    <table class="mt-3 w-full text-sm">
      <tbody>
        {#each info.tables as t (t.table)}
          <tr class="border-t border-line">
            <td class="py-1.5 font-mono text-[12px] text-muted">{t.table}</td>
            <td class="py-1.5 text-right tabular-nums">{t.rows}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="text-sm text-muted">{isTauri() ? "Opening…" : "Available in the app."}</p>
  {/if}
</Card>
