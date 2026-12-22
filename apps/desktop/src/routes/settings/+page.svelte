<script lang="ts">
  import { getVersion } from "@tauri-apps/api/app";
  import { isTauri } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
  import { HardDrive, HeartPulse, Plug } from "@lucide/svelte";
  import { appState } from "$lib/state.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import GarminCard from "$lib/components/settings/GarminCard.svelte";
  import HeartRateCard from "$lib/components/settings/HeartRateCard.svelte";
  import MessagesCard from "$lib/components/settings/MessagesCard.svelte";
  import SyncCard from "$lib/components/settings/SyncCard.svelte";
  import BackupsCard from "$lib/components/settings/BackupsCard.svelte";
  import DatabaseCard from "$lib/components/settings/DatabaseCard.svelte";

  let version = $state("");
  onMount(() => {
    if (isTauri()) getVersion().then((v) => (version = v));
  });
</script>

<PageHeader title="Settings" subtitle={version ? `Fenix ${version}` : "Fenix"}>
  {#if isTauri()}<button class="btn" onclick={() => (appState.showOnboarding = true)}>Setup assistant</button>{/if}
</PageHeader>

<div class="flex flex-col gap-8">
  <section aria-labelledby="connections-heading">
    <h2 id="connections-heading" class="mb-3 flex items-center gap-2.5 px-1 text-[15px] font-semibold">
      <Plug size={16} strokeWidth={1.8} class="text-muted" /> Connections
    </h2>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <GarminCard />
      <MessagesCard />
    </div>
  </section>

  <section aria-labelledby="training-heading">
    <h2 id="training-heading" class="mb-3 flex items-center gap-2.5 px-1 text-[15px] font-semibold">
      <HeartPulse size={16} strokeWidth={1.8} class="text-muted" /> Training &amp; sync
    </h2>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <HeartRateCard />
      <SyncCard />
    </div>
  </section>

  <section aria-labelledby="storage-heading">
    <h2 id="storage-heading" class="mb-3 flex items-center gap-2.5 px-1 text-[15px] font-semibold">
      <HardDrive size={16} strokeWidth={1.8} class="text-muted" /> Local data
    </h2>
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <BackupsCard />
      <DatabaseCard />
    </div>
  </section>
</div>
