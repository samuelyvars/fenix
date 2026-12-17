// Settings cards load their own data, again after each sync and while one runs (row counts move).

import { isTauri } from "@tauri-apps/api/core";
import { errorMessage } from "$lib/format";
import { appState } from "$lib/state.svelte";
import { syncStatus } from "$lib/sync.svelte";

export function reloadOnSync(load: () => Promise<void>) {
  $effect(() => {
    void syncStatus.version;
    void syncStatus.progress;
    if (isTauri()) load().catch((e) => (appState.dbError = errorMessage(e)));
  });
}
