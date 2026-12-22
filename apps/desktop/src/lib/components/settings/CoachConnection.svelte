<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { RefreshCw } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { AI_PROVIDERS, selectProvider, type AiProvider, type AiPreference } from "@fenix/core";
  import { coach } from "$lib/coach";
  import { errorMessage } from "$lib/format";
  import { DEMO } from "$lib/state.svelte";
  import { insightStatus, refreshProviders } from "$lib/insights.svelte";
  import AiMark from "../AiMark.svelte";

  let { preference = "auto", onPreference }: { preference?: AiPreference; onPreference: (value: AiPreference) => void } = $props();
  const native = isTauri() && !DEMO;
  const providers = ["openai", "claude"] as const;
  const choices = [{ id: "auto", label: "Auto" }, { id: "openai", label: "GPT" }, { id: "claude", label: "Claude" }] as const;
  const active = $derived(selectProvider(preference, insightStatus.connections));
  let busy = $state<AiProvider | null>(null);
  let error = $state<string | null>(null);

  onMount(() => {
    void refreshProviders();
    const focus = () => void refreshProviders();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  });

  async function changeConnection(provider: AiProvider, connected: boolean) {
    if (!native || busy) return;
    busy = provider;
    error = null;
    try {
      insightStatus.connections[provider] = await (connected ? coach.disconnect(provider) : coach.connect(provider));
    } catch (e) { error = errorMessage(e); }
    finally { busy = null; }
  }
  async function openClient() {
    try { await coach.openChatGPT(); } catch (e) { error = errorMessage(e); }
  }
</script>

<div class="flex items-center justify-between gap-3">
  <p class="text-sm font-medium">Message provider</p>
  <div class="flex rounded-xl bg-black/25 p-1" role="group" aria-label="Message provider">
    {#each choices as choice (choice.id)}
      <button class="rounded-lg px-3 py-1.5 text-xs font-medium {choice.id === preference ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink'}" aria-pressed={choice.id === preference} onclick={() => onPreference(choice.id)}>{choice.label}</button>
    {/each}
  </div>
</div>
<p class="mt-2 text-xs leading-relaxed text-faint">
  {#if active}Using {AI_PROVIDERS[active].label}{preference === 'auto' ? ' (detected automatically)' : ''}.
  {:else if insightStatus.checking}Checking AI accounts…
  {:else}Check your {preference === 'auto' ? 'AI account' : AI_PROVIDERS[preference].client} connection to write messages.{/if}
  {#if preference === 'auto'} Auto follows your connected coach, with GPT first if both are ready.{/if}
</p>
<div class="mt-4 flex items-center justify-between gap-3">
  <p class="text-sm font-medium">Fenix MCP</p>
  <button class="rounded-full p-2 text-muted hover:bg-white/[0.06] hover:text-ink disabled:opacity-40" aria-label="Refresh AI connections" title="Refresh AI connections" disabled={!native || insightStatus.checking || !!busy} onclick={refreshProviders}><RefreshCw size={15} class={insightStatus.checking ? 'animate-spin' : ''} /></button>
</div>
<div class="mt-1 flex flex-col gap-2">
  {#each providers as provider (provider)}
    {@const status = insightStatus.connections[provider]}
    {@const canConnect = provider === 'claude' ? status?.desktopAvailable : status?.available && status.signedIn}
    <div class="rounded-xl bg-black/20 p-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2.5">
          <span class="grid size-8 shrink-0 place-items-center"><AiMark size={20} {provider} /></span>
          <div class="min-w-0">
            <p class="text-sm font-semibold">{provider === 'openai' ? 'ChatGPT / Codex' : 'Claude Desktop'}</p>
            <p class="mt-0.5 text-xs {status?.connected ? 'text-good' : 'text-muted'}">
              {#if !native}Available in the app{:else if insightStatus.checking && !status}Checking…{:else if !status}Status unavailable{:else if status.connected}MCP connected{:else if status.configurationError}MCP configuration error{:else if !status.bundled}MCP server missing{:else if !status.desktopAvailable}Desktop app not installed{:else if status.registered}Reconnect MCP{:else}MCP not connected{/if}
            </p>
          </div>
        </div>
        {#if status?.connected}
          <button class="btn" disabled={!!busy || insightStatus.checking} onclick={() => changeConnection(provider, true)}>Disconnect</button>
        {:else if canConnect && status?.bundled}
          <button class="btn" disabled={!!busy || insightStatus.checking} onclick={() => changeConnection(provider, false)}>{busy === provider ? 'Connecting…' : status?.registered ? 'Reconnect' : 'Connect'}</button>
        {:else if status && !status.desktopAvailable}
          <button class="btn" onclick={() => openUrl(provider === 'openai' ? 'https://chatgpt.com/download/' : 'https://claude.com/download')}>Get app</button>
        {:else if provider === 'openai' && status && !status.signedIn}
          <button class="btn" onclick={openClient}>Sign in</button>
        {/if}
      </div>
      {#if native && status}
        <p class="mt-2 text-xs leading-relaxed text-faint">
          {#if status.signedIn}<span class="text-good">Daily messages ready.</span>
          {:else if provider === 'claude'}{#if !status.available}<a class="underline underline-offset-2 hover:text-ink" href="https://code.claude.com/docs/en/setup" onclick={(e) => { e.preventDefault(); void openUrl('https://code.claude.com/docs/en/setup'); }}>Install Claude Code</a> and sign in with <code>claude auth login</code> for daily messages.{:else}Sign in with <code>claude auth login</code> in Terminal for daily messages.{/if}
          {:else}Sign in to ChatGPT / Codex for daily messages.{/if}
          {#if status.connected} Restart MCP servers {provider === 'claude' ? 'or reopen Claude Desktop' : 'in ChatGPT'} if needed.{/if}
        </p>
      {/if}
      {#if insightStatus.errors[provider] || status?.configurationError}<p class="mt-2 text-xs text-warn" role="alert">{insightStatus.errors[provider] ?? status?.configurationError}</p>{/if}
    </div>
  {/each}
</div>
<p class="mt-3 text-xs leading-relaxed text-faint">Connect the built-in server to let your coach read Garmin data and update your plan.</p>
{#if error}<p class="mt-2 text-xs leading-relaxed text-bad selectable" role="alert">{error}</p>{/if}
