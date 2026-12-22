<script lang="ts">
  import { ArrowLeft, ArrowRight, Check, ChevronRight, HeartPulse, LockKeyhole, Moon, Watch, Zap } from "@lucide/svelte";
  import { getSetting, setSetting, selectProvider, type AiPreference } from "@fenix/core";
  import { onMount } from "svelte";
  import Card from "./Card.svelte";
  import Switch from "./Switch.svelte";
  import GarminCard from "./settings/GarminCard.svelte";
  import CoachConnection from "./settings/CoachConnection.svelte";
  import { insightStatus } from "$lib/insights.svelte";
  import { getDb } from "$lib/db";
  import { errorMessage } from "$lib/format";

  let { onFinish }: { onFinish: () => Promise<void> } = $props();
  const steps = [
    { title: "Garmin", detail: "Connect your watch data" },
    { title: "AI coach", detail: "Set up your AI coach" },
    { title: "Ready", detail: "Start your dashboard" },
  ];
  let step = $state(0);
  let garminConnected = $state(false);
  let preference = $state<AiPreference>("auto");
  const selected = $derived(selectProvider(preference, insightStatus.connections));
  const coachConnected = $derived(!!insightStatus.connections.openai?.connected || !!insightStatus.connections.claude?.connected);
  let messagesEnabled = $state(false);
  let loaded = $state(false);
  let finishing = $state(false);
  let error = $state<string | null>(null);

  onMount(async () => {
    try {
      const { db } = await getDb();
      const [insights, previousSync] = await Promise.all([getSetting(db, "insights"), getSetting(db, "lastSync")]);
      preference = insights?.provider ?? "auto";
      messagesEnabled = insights?.enabled ?? (previousSync !== null);
      loaded = true;
    } catch (e) { error = errorMessage(e); }
  });

  async function finish() {
    if (!loaded || finishing) return;
    finishing = true;
    error = null;
    try {
      const { db } = await getDb();
      const existing = await getSetting(db, "insights");
      await setSetting(db, "insights", { enabled: messagesEnabled, about: existing?.about ?? "", provider: preference });
      await onFinish();
    } catch (e) {
      error = errorMessage(e);
      finishing = false;
    }
  }
</script>

<div class="h-screen overflow-y-auto">
  <div class="h-9" data-tauri-drag-region></div>
  <div class="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[1080px] items-center px-8 py-8">
    <div class="grid w-full grid-cols-[0.85fr_1.15fr] gap-8 xl:gap-16">
      <aside class="relative flex min-h-[565px] flex-col overflow-hidden rounded-[26px] border border-line bg-surface px-8 py-9">
        <div class="pointer-events-none absolute -top-20 -right-20 size-72 rounded-full bg-accent/10 blur-[80px]"></div>
        <div class="relative flex items-center gap-3">
          <img src="/favicon.png" alt="" class="size-12 rounded-2xl" />
          <div>
            <p class="text-xl font-semibold">Fenix</p>
            <p class="text-xs text-muted">Your training dashboard</p>
          </div>
        </div>
        <div class="relative mt-11">
          <h1 class="text-balance text-[32px] leading-[1.13] font-semibold tracking-tight">Your training starts here.</h1>
          <p class="mt-3 max-w-[35ch] text-sm leading-relaxed text-muted">Bring your watch, recovery data and training plan together on your Mac.</p>
        </div>
        <div class="relative mt-8 flex items-center gap-3">
          {#each [{ icon: Moon, color: 'text-sleep', bg: 'bg-sleep/10' }, { icon: HeartPulse, color: 'text-good', bg: 'bg-good/10' }, { icon: Zap, color: 'text-strain', bg: 'bg-strain/10' }] as item (item.color)}
            <div class="grid size-14 place-items-center rounded-full border border-white/8 {item.bg} {item.color}"><item.icon size={22} strokeWidth={1.7} /></div>
          {/each}
        </div>
        <ol class="relative mt-10 flex flex-col gap-5">
          {#each steps as item, i (item.title)}
            <li class="flex items-center gap-3" aria-current={step === i ? 'step' : undefined}>
              <span class="grid size-9 shrink-0 place-items-center rounded-full border text-xs font-semibold {i < step ? 'border-accent/30 bg-accent/12 text-accent' : i === step ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line bg-black/20 text-faint'}">
                {#if i < step}<Check size={16} strokeWidth={2} />{:else}{i + 1}{/if}
              </span>
              <div class="min-w-0">
                <p class="text-sm font-semibold {i === step || i < step ? 'text-ink' : 'text-muted'}">{item.title}</p>
                <p class="text-xs text-faint">{item.detail}</p>
              </div>
              {#if step === i}<ChevronRight size={16} class="ml-auto text-accent" />{/if}
            </li>
          {/each}
        </ol>
        <p class="relative mt-auto flex items-center gap-2 pt-8 text-xs text-faint"><LockKeyhole size={13} /> Garmin data is stored on this Mac.</p>
      </aside>

      <section class="flex min-w-0 flex-col justify-center py-4" aria-label="Setup step {step + 1} of {steps.length}">
        <div class="mb-6 flex items-center justify-between gap-3">
          <div class="flex gap-1.5" aria-label="Step {step + 1} of {steps.length}">
            {#each steps as item, i (item.title)}<span class="h-1 w-9 rounded-full {i <= step ? 'bg-accent' : 'bg-white/10'}"></span>{/each}
          </div>
          <button class="text-xs font-medium text-muted hover:text-ink disabled:opacity-40" disabled={finishing || !loaded} onclick={finish}>Exit setup</button>
        </div>
        {#key step}
          <div class="animate-rise">
            {#if step === 0}
              <div class="mb-5 flex items-center gap-3">
                <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent"><Watch size={22} strokeWidth={1.8} /></span>
                <div><h2 class="text-2xl leading-tight font-semibold">Connect Garmin</h2><p class="mt-1 text-sm text-muted">Use your personal Garmin Connect API key.</p></div>
              </div>
              <GarminCard onConnection={(connected) => (garminConnected = connected)} />
            {:else if step === 1}
              <h2 class="text-2xl font-semibold">Meet your AI coach</h2>
              <p class="mt-2 mb-5 text-sm leading-relaxed text-muted">ChatGPT or Claude can understand your recovery, plan workouts and write them directly into Fenix using the built-in MCP server.</p>
              <Card>
                <CoachConnection {preference} onPreference={(value) => (preference = value)} />
                <div class="mt-5 flex items-center justify-between gap-4 pt-1">
                  <div>
                    <p class="text-sm font-medium" id="onboarding-messages">Daily AI messages</p>
                    <p class="mt-1 text-xs leading-relaxed text-faint">Generate personalized coaching advice from new Garmin data. Relevant facts are sent to your selected provider.</p>
                  </div>
                  <Switch on={messagesEnabled} labelledby="onboarding-messages" disabled={!loaded || (!messagesEnabled && !selected)} onclick={() => (messagesEnabled = !messagesEnabled)} />
                </div>
              </Card>
              <p class="mt-3 text-xs leading-relaxed text-faint">This step is optional. You can connect the coach or enable daily messages later in Settings.</p>
            {:else}
              <span class="mb-4 grid size-14 place-items-center rounded-full bg-accent/12 text-accent"><Check size={28} strokeWidth={1.8} /></span>
              <h2 class="text-2xl font-semibold">Make Fenix yours.</h2>
              <p class="mt-2 mb-5 text-sm leading-relaxed text-muted">{garminConnected ? 'Your Garmin history will begin importing when you open the dashboard.' : 'You can start exploring Fenix and connect Garmin later in Settings.'}</p>
              <Card>
                {#each [{ label: 'Garmin', active: garminConnected, inactive: 'Set up later' }, { label: 'Fenix MCP', active: coachConnected, inactive: 'Set up later' }, { label: 'Daily AI messages', active: messagesEnabled, inactive: 'Off' }] as item (item.label)}
                  <div class="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                    <p class="text-sm font-medium">{item.label}</p>
                    <p class="flex items-center gap-1.5 text-xs {item.active ? 'text-good' : 'text-faint'}">{#if item.active}<Check size={14} /> Ready{:else}{item.inactive}{/if}</p>
                  </div>
                {/each}
              </Card>
            {/if}
          </div>
        {/key}
        {#if error}<p class="mt-3 text-xs text-bad selectable" role="alert">{error}</p>{/if}
        <div class="mt-7 flex items-center justify-between gap-3 pt-1">
          {#if step > 0}
            <button class="btn flex items-center gap-2" disabled={finishing} onclick={() => step--}><ArrowLeft size={15} /> Back</button>
          {:else}
            <button class="text-xs font-medium text-muted hover:text-ink" onclick={() => step++}>Connect Garmin later</button>
          {/if}
          {#if step < 2}
            <button class="btn btn-main flex items-center gap-2" disabled={step === 0 && !garminConnected} onclick={() => step++}>Continue <ArrowRight size={15} /></button>
          {:else}
            <button class="btn btn-main flex items-center gap-2" disabled={finishing || !loaded} onclick={finish}>{finishing ? 'Opening…' : 'Open Fenix'} <ArrowRight size={15} /></button>
          {/if}
        </div>
      </section>
    </div>
  </div>
</div>
