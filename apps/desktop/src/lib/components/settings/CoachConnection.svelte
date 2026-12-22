<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { RefreshCw } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { coach } from "$lib/coach";
  import { errorMessage } from "$lib/format";
  import { DEMO } from "$lib/state.svelte";
  import { insightStatus, refreshConnection } from "$lib/insights.svelte";
  import ClaudeMark from "../ClaudeMark.svelte";

  const native = isTauri() && !DEMO;
  const status = $derived(insightStatus.connection);
  const problem = $derived(insightStatus.connectionError ?? status?.configurationError);
  let busy = $state(false);
  let error = $state<string | null>(null);

  onMount(() => {
    void refreshConnection();
    const focus = () => void refreshConnection();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  });

  async function changeConnection(connect: boolean) {
    if (!native || busy) return;
    busy = true;
    error = null;
    try {
      insightStatus.connection = await (connect ? coach.connect() : coach.disconnect());
    } catch (e) { error = errorMessage(e); }
    finally { busy = false; }
  }
</script>

<div class="flex items-center justify-between gap-3">
  <p class="text-sm font-medium">Fenix MCP</p>
  <button class="rounded-full p-2 text-muted hover:bg-white/[0.06] hover:text-ink disabled:opacity-40" aria-label="Refresh Claude connection" title="Refresh Claude connection" disabled={!native || insightStatus.checking || busy} onclick={refreshConnection}><RefreshCw size={15} class={insightStatus.checking ? 'animate-spin' : ''} /></button>
</div>
<div class="mt-1 rounded-xl bg-black/20 p-3">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex min-w-0 items-center gap-2.5">
      <span class="grid size-8 shrink-0 place-items-center"><ClaudeMark size={20} /></span>
      <div class="min-w-0">
        <p class="text-sm font-semibold">Claude Desktop</p>
        <p class="mt-0.5 text-xs {status?.connected ? 'text-good' : 'text-muted'}">
          {#if !native}Available in the app{:else if insightStatus.checking && !status}Checking…{:else if !status}Status unavailable{:else if status.connected}MCP connected{:else if status.configurationError}MCP configuration error{:else if !status.bundled}MCP server missing{:else if !status.desktopAvailable}Desktop app not installed{:else if status.registered}Reconnect MCP{:else}MCP not connected{/if}
        </p>
      </div>
    </div>
    {#if status?.connected}
      <button class="btn" disabled={busy || insightStatus.checking} onclick={() => changeConnection(false)}>Disconnect</button>
    {:else if status?.desktopAvailable && status.bundled}
      <button class="btn" disabled={busy || insightStatus.checking} onclick={() => changeConnection(true)}>{busy ? 'Connecting…' : status.registered ? 'Reconnect' : 'Connect'}</button>
    {:else if status && !status.desktopAvailable}
      <button class="btn" onclick={() => openUrl('https://claude.com/download')}>Get app</button>
    {/if}
  </div>
  {#if native && status}
    <p class="mt-2 text-xs leading-relaxed text-faint">
      {#if status.signedIn}<span class="text-good">Daily messages ready.</span>
      {:else if !status.available}<a class="underline underline-offset-2 hover:text-ink" href="https://code.claude.com/docs/en/setup" onclick={(e) => { e.preventDefault(); void openUrl('https://code.claude.com/docs/en/setup'); }}>Install Claude Code</a> and sign in with <code>claude auth login</code> for daily messages.
      {:else}Sign in with <code>claude auth login</code> in Terminal for daily messages.{/if}
      {#if status.connected} Reopen Claude Desktop if needed.{/if}
    </p>
  {/if}
  {#if problem}<p class="mt-2 text-xs text-warn" role="alert">{problem}</p>{/if}
</div>
<p class="mt-3 text-xs leading-relaxed text-faint">Connect the built-in server to let Claude read Garmin data and update your plan.</p>
{#if error}<p class="mt-2 text-xs leading-relaxed text-bad selectable" role="alert">{error}</p>{/if}
