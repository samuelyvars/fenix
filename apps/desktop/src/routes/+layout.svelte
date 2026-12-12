<script lang="ts">
  import "../app.css";
  import { onMount, type Snippet } from "svelte";
  import { page } from "$app/state";
  import { isTauri } from "@tauri-apps/api/core";
  import { getSetting } from "@fenix/core";
  import { NAV, SETTINGS_NAV } from "$lib/nav";
  import { getDb } from "$lib/db";
  import { appState } from "$lib/state.svelte";
  import { daysUntil, errorMessage, formatAgo, formatMonth } from "$lib/format";
  import { startBackground } from "$lib/background.svelte";
  import { syncNow, syncStatus } from "$lib/sync.svelte";
  import { RefreshCw } from "@lucide/svelte";

  let { children }: { children: Snippet } = $props();
  const native = isTauri();

  onMount(async () => {
    if (!native) return;
    try {
      const { db } = await getDb();
      appState.keyExpiresOn = await getSetting(db, "apiKeyExpiresOn");
      await startBackground();
    } catch (e) {
      appState.dbError = errorMessage(e);
    }
  });

  // Coming back to the app reloads the screens: the Coach may have planned sessions from Claude Desktop meanwhile.
  onMount(() => {
    if (!native) return;
    let last = Date.now();
    const onFocus = () => {
      if (Date.now() - last < 5_000 || syncStatus.running) return;
      last = Date.now();
      syncStatus.version++;
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  });

  const keyDaysLeft = $derived(appState.keyExpiresOn ? daysUntil(appState.keyExpiresOn) : null);
  const isActive = (href: string) => (href === "/" ? page.url.pathname === "/" : page.url.pathname.startsWith(href));

  // Refreshes "5 min ago" every minute.
  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(t);
  });

  const syncLine = $derived.by(() => {
    const p = syncStatus.progress;
    if (syncStatus.running) return p?.phase === "history" ? "Importing…" : "Syncing…";
    const last = syncStatus.last;
    if (!last) return "Not synced";
    return last.ok ? formatAgo(last.at, now) : "Sync failed";
  });
  const syncFailed = $derived(!!syncStatus.last && !syncStatus.last.ok && !syncStatus.running);
</script>

{#snippet link(item: (typeof NAV)[number])}
  {@const active = isActive(item.href)}
  <a
    href={item.href}
    aria-current={active ? "page" : undefined}
    class="grid w-[76px] justify-items-center gap-1.5 rounded-xl py-2.5 text-[11px] font-semibold {active ? 'text-ink' : 'text-faint hover:text-muted'}"
  >
    <item.icon size={21} strokeWidth={1.8} />
    {item.label}
  </a>
{/snippet}

<div class="flex h-screen">
  <!-- Rail -->
  <nav class="flex w-[92px] shrink-0 flex-col items-center gap-0.5 pb-3" data-tauri-drag-region>
    <div class="h-12 w-full shrink-0" data-tauri-drag-region></div>
    {#each NAV as item (item.href)}{@render link(item)}{/each}
    <div class="flex-1" data-tauri-drag-region></div>
    <button
      class="grid w-[76px] justify-items-center gap-1.5 rounded-xl py-2.5 text-center text-[11px] leading-tight font-medium {syncFailed ? 'text-bad' : 'text-faint hover:text-muted'}"
      onclick={() => syncNow()}
      disabled={!native || syncStatus.running}
      title={syncFailed ? syncStatus.last?.message : "Sync now"}
    >
      <RefreshCw size={17} class={syncStatus.running ? "animate-spin text-accent" : ""} />
      {native ? syncLine : "In the app"}
    </button>
    {@render link(SETTINGS_NAV)}
  </nav>

  <!-- Content -->
  <main class="relative isolate flex-1 overflow-y-auto [scrollbar-gutter:stable]">
    <div class="sticky top-0 z-10 h-5" data-tauri-drag-region></div>
    <div class="mx-auto max-w-[1120px] pr-8 pb-14 pl-3">
      {#if !native}
        <div class="mb-6 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          Browser preview: the database and the Garmin connection only work in the app.
        </div>
      {/if}
      {#if appState.dbError}
        <div class="mb-6 rounded-xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad selectable">
          Database unavailable: {appState.dbError}
        </div>
      {/if}
      {#if syncStatus.noKey && !isActive(SETTINGS_NAV.href)}
        <a href="/settings" class="mb-6 block rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">No Garmin key: add one in Settings to sync.</a>
      {/if}
      {#if syncStatus.running && syncStatus.progress?.phase === "history"}
        <p class="panel mb-6 px-4 py-3 text-sm text-muted">Importing your history: {syncStatus.progress.label}, {formatMonth(syncStatus.progress.start)}</p>
      {/if}
      {#if keyDaysLeft !== null && keyDaysLeft <= 10}
        <a href="/settings" class="mb-6 block rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          {keyDaysLeft < 0
            ? "Your Garmin key has expired. Create a new one and save it in Settings."
            : `Your Garmin key expires in ${keyDaysLeft} day${keyDaysLeft === 1 ? "" : "s"}. Remember to renew it.`}
        </a>
      {/if}
      <!-- A new day opens the screens again: they read the date when they start. -->
      {#key appState.today}
        {@render children()}
      {/key}
    </div>
  </main>
</div>
