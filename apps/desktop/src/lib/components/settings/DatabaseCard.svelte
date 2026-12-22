<!-- The database file: where it is, its size, its schema version and what each table holds. -->
<script lang="ts">
  import { ChevronDown } from "@lucide/svelte";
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

<Card title="Database" class="min-w-0">
  {#if info}
    <div class="flex items-center justify-between gap-4">
      <div>
        <p class="figures text-2xl">{(info.bytes / 1e6).toFixed(1)} <span class="text-sm font-normal text-muted">MB</span></p>
        <p class="mt-0.5 text-xs text-faint">SQLite · schema {info.version ?? "empty"}</p>
      </div>
      <button class="btn" onclick={() => revealItemInDir(info!.path)}>Show file</button>
    </div>
    <p class="mt-3 font-mono text-[11px] break-all text-faint selectable">{info.path}</p>
    <details class="group mt-4 border-t border-line pt-4">
      <summary class="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        <span>Database tables</span>
        <ChevronDown size={15} class="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <table class="mt-2 w-full text-sm">
        <tbody>
          {#each info.tables as t (t.table)}
            <tr class="border-t border-line">
              <td class="py-1.5 font-mono text-[12px] text-muted">{t.table}</td>
              <td class="py-1.5 text-right tabular-nums">{t.rows}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </details>
  {:else}
    <p class="text-sm text-muted">{isTauri() ? "Opening…" : "Available in the app."}</p>
  {/if}
</Card>
