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
  const settingsActive = $derived(isActive(SETTINGS_NAV.href));

  // Refreshes "5 min ago" every minute.
  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(t);
  });

  const syncLine = $derived.by(() => {
    const p = syncStatus.progress;
    if (syncStatus.running) return p?.phase === "history" ? "Importing history…" : "Syncing…";
    if (syncStatus.noKey) return "No Garmin key: add one in Settings";
    const last = syncStatus.last;
    if (!last) return "Not synced yet";
    return last.ok ? `Synced ${formatAgo(last.at, now)}` : "Last sync failed";
  });
</script>

<div class="flex h-screen">
  <!-- Sidebar -->
  <aside class="flex w-56 shrink-0 flex-col border-r border-line bg-surface/60">
    <div class="h-12 shrink-0" data-tauri-drag-region></div>
    <div class="px-5 pb-6" data-tauri-drag-region>
      <p class="text-[15px] font-semibold tracking-tight" data-tauri-drag-region>
        Garmin <span class="text-accent">+</span>
      </p>
    </div>

    <nav class="flex flex-1 flex-col gap-0.5 px-3">
      {#each NAV as item (item.href)}
        {@const active = isActive(item.href)}
        <a
          href={item.href}
          class="flex items-center gap-3 rounded-lg px-3 py-2 text-[14px]
            {active ? 'bg-surface-2 text-ink' : 'text-muted hover:bg-surface-2/60 hover:text-ink'}"
        >
          <item.icon size={17} strokeWidth={active ? 2.2 : 1.8} class={active ? "text-accent" : ""} />
          {item.label}
        </a>
      {/each}
    </nav>

    <div class="border-t border-line px-3 py-3">
      <a
        href={SETTINGS_NAV.href}
        class="flex items-center gap-3 rounded-lg px-3 py-2 text-[14px]
          {settingsActive ? 'bg-surface-2 text-ink' : 'text-muted hover:bg-surface-2/60 hover:text-ink'}"
      >
        <SETTINGS_NAV.icon size={17} strokeWidth={settingsActive ? 2.2 : 1.8} class={settingsActive ? "text-accent" : ""} />
        {SETTINGS_NAV.label}
      </a>
      <div class="flex items-center justify-between gap-2 pt-2 pr-1 pl-3">
        <p
          class="min-w-0 truncate text-[11px] {syncStatus.last && !syncStatus.last.ok && !syncStatus.running ? 'text-bad' : 'text-faint'}"
          title={syncStatus.last && !syncStatus.last.ok ? syncStatus.last.message : undefined}
        >
          {native ? syncLine : "Sync: in the app"}
          {#if syncStatus.running && syncStatus.progress?.phase === "history"}
            <span class="block truncate text-muted">
              {syncStatus.progress.label} · {formatMonth(syncStatus.progress.start)}
            </span>
          {/if}
        </p>
        <button
          class="shrink-0 rounded-md p-1.5 text-faint hover:bg-surface-2 hover:text-ink disabled:hover:bg-transparent"
          onclick={() => syncNow()}
          disabled={!native || syncStatus.running}
          title="Sync now"
          aria-label="Sync now"
        >
          <RefreshCw size={13} class={syncStatus.running ? "animate-spin text-accent" : ""} />
        </button>
      </div>
    </div>
  </aside>

  <!-- Content -->
  <main class="relative flex-1 overflow-y-auto [scrollbar-gutter:stable]">
    <div class="sticky top-0 z-10 h-12 bg-bg/80 backdrop-blur" data-tauri-drag-region></div>
    <div class="mx-auto max-w-6xl px-10 pb-16">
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
