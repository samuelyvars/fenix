<script lang="ts">
  import "../app.css";
  import { onMount, type Snippet } from "svelte";
  import { page } from "$app/state";
  import { isTauri } from "@tauri-apps/api/core";
  import { getSetting, setSetting } from "@fenix/core";
  import { NAV, SETTINGS_NAV } from "$lib/nav";
  import { getDb } from "$lib/db";
  import { apiKey } from "$lib/garmin";
  import { appState, DEMO } from "$lib/state.svelte";
  import { daysUntil, errorMessage, formatAgo, formatMonth } from "$lib/format";
  import { loadInsightStatus, refreshProviders } from "$lib/insights.svelte";
  import { startBackground } from "$lib/background.svelte";
  import { log, logUncaught } from "$lib/log";
  import { syncNow, syncStatus } from "$lib/sync.svelte";
  import Onboarding from "$lib/components/Onboarding.svelte";
  import Pill from "$lib/components/Pill.svelte";
  import { RefreshCw } from "@lucide/svelte";

  let { children }: { children: Snippet } = $props();
  const native = isTauri();
  let startupReady = $state(!native);

  async function finishSetup() {
    const { db } = await getDb();
    await setSetting(db, "onboardingComplete", true);
    appState.showOnboarding = false;
    await loadInsightStatus();
    void refreshProviders();
    void (async () => {
      await startBackground();
      // Reopening setup after an earlier skip can add the first key while the background jobs are already running.
      if (!DEMO && syncStatus.noKey && (await apiKey.status()).exists) await syncNow();
    })().catch((e) => (appState.dbError = errorMessage(e)));
  }

  // Any database error a screen shows goes in the log as well.
  $effect(() => {
    if (appState.dbError) log.error(`Database: ${appState.dbError}`);
  });

  onMount(async () => {
    if (!native) return;
    logUncaught();
    try {
      const { db } = await getDb();
      await loadInsightStatus();
      void refreshProviders();
      appState.keyExpiresOn = await getSetting(db, "apiKeyExpiresOn");
      const complete = await getSetting(db, "onboardingComplete");
      const previousSync = await getSetting(db, "lastSync");
      if (!DEMO && complete !== true && previousSync === null) {
        appState.showOnboarding = true;
      } else {
        if (!DEMO && complete !== true) await setSetting(db, "onboardingComplete", true);
        void startBackground().catch((e) => (appState.dbError = errorMessage(e)));
      }
    } catch (e) {
      appState.dbError = errorMessage(e);
    } finally {
      startupReady = true;
    }
  });

  // Coming back to the app reloads the screens: the Coach may have planned sessions from ChatGPT (Codex) meanwhile.
  onMount(() => {
    if (!native) return;
    let last = Date.now();
    const onFocus = () => {
      if (Date.now() - last < 5_000 || syncStatus.running) return;
      last = Date.now();
      syncStatus.version++;
      void refreshProviders();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  });

  const keyDaysLeft = $derived(appState.keyExpiresOn ? daysUntil(appState.keyExpiresOn) : null);
  const icons = $state<Record<string, HTMLElement>>({});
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
    class="grid justify-items-center gap-1 py-1.5 text-[11px] font-medium {active ? 'text-ink' : 'text-faint hover:text-muted'}"
  >
    <span bind:this={icons[item.href]} class="grid h-8 w-12 place-items-center"><item.icon size={19} strokeWidth={1.7} /></span>
    {item.label}
  </a>
{/snippet}

{#if !startupReady}
  <div class="grid h-screen place-items-center text-sm text-muted">Opening Fenix…</div>
{:else if appState.showOnboarding}
  <Onboarding onFinish={finishSetup} />
{:else}
<div class="flex h-screen">
  <!-- Rail -->
  <nav class="panel relative mt-11 mb-3 ml-3 flex w-[80px] shrink-0 flex-col gap-1 py-3" data-tauri-drag-region>
    <Pill target={icons[[...NAV, SETTINGS_NAV].find((item) => isActive(item.href))?.href ?? ""]} class="bg-white/10" />
    {#each NAV as item (item.href)}{@render link(item)}{/each}
    <div class="flex-1" data-tauri-drag-region></div>
    <button
      class="grid justify-items-center gap-1.5 py-2 text-center text-[11px] leading-tight font-medium {syncFailed ? 'text-bad' : 'text-faint hover:text-muted'}"
      onclick={() => syncNow()}
      disabled={!native || syncStatus.running}
      title={syncFailed ? syncStatus.last?.message : "Sync now"}
    >
      <!-- Spun as an even-sized box, so that it turns on its exact centre. -->
      <span class="grid size-[18px] origin-center place-items-center {syncStatus.running ? 'animate-spin text-accent will-change-transform' : ''}">
        <RefreshCw size={18} strokeWidth={1.7} class="block" />
      </span>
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

{/if}
