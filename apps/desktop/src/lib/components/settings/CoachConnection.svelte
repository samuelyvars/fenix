<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { Link2, RefreshCw } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { coach, type CoachStatus } from "$lib/coach";
  import { errorMessage } from "$lib/format";
  import { DEMO } from "$lib/state.svelte";

  let { onStatus }: { onStatus?: (status: CoachStatus | null) => void } = $props();
  const native = isTauri() && !DEMO;
  let status = $state<CoachStatus | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);

  async function run(action: () => Promise<CoachStatus>) {
    if (!native || busy) return;
    busy = true;
    error = null;
    try {
      status = await action();
      onStatus?.(status);
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
  const refresh = () => run(coach.status);
  onMount(() => {
    void refresh();
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  });

  async function openChatGPT() {
    try { await coach.openChatGPT(); } catch (e) { error = errorMessage(e); }
  }
</script>

<div class="rounded-2xl bg-black/20 px-4 py-4">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex min-w-0 items-center gap-3">
      <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-muted"><Link2 size={18} strokeWidth={1.8} /></span>
      <div class="min-w-0">
        <p class="text-sm font-semibold">ChatGPT coach</p>
        <p class="mt-0.5 flex items-center gap-1.5 text-xs {status?.connected && status.signedIn ? 'text-good' : 'text-muted'}">
          <span class="size-1.5 shrink-0 rounded-full bg-current"></span>
          {#if !native}Available in the app{:else if busy && !status}Checking…{:else if !status}Status unavailable{:else if !status.available}ChatGPT not installed{:else if !status.bundled}MCP server missing{:else if !status.signedIn}Sign in to ChatGPT{:else if status.connected}MCP connected{:else if status.registered}Reconnect to the bundled MCP{:else}Ready to connect{/if}
        </p>
      </div>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      {#if status && !status.available}
        <button class="btn" onclick={() => openUrl("https://chatgpt.com/download/")}>Get ChatGPT</button>
      {:else if status && !status.signedIn}
        <button class="btn" onclick={openChatGPT}>Open ChatGPT</button>
      {:else if status?.connected}
        <button class="btn" disabled={busy} onclick={() => run(coach.disconnect)}>Disconnect</button>
      {:else if status?.available && status.bundled}
        <button class="btn btn-main" disabled={busy} onclick={() => run(coach.connect)}>{busy ? "Connecting…" : status.registered ? "Reconnect" : "Connect"}</button>
      {/if}
      <button class="rounded-full p-2 text-muted hover:bg-white/[0.06] hover:text-ink disabled:opacity-40" aria-label="Refresh coach status" title="Refresh coach status" disabled={!native || busy} onclick={refresh}><RefreshCw size={15} class={busy ? 'animate-spin' : ''} /></button>
    </div>
  </div>
  <p class="mt-3 text-xs leading-relaxed text-faint">
    {#if status?.connected && status.signedIn}
      The local server can read your Garmin data and update your plan. Open a local ChatGPT (Codex) chat and restart MCP servers if needed.
    {:else if status?.available && !status.signedIn}
      Sign in to the desktop app, then return here and refresh the connection.
    {:else}
      Connect the built-in server to let ChatGPT read your training history and plan sessions in Fenix.
    {/if}
  </p>
  {#if error}<p class="mt-2 text-xs leading-relaxed text-bad selectable" role="alert">{error}</p>{/if}
</div>
