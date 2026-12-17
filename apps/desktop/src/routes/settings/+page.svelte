<script lang="ts">
  import { getVersion } from "@tauri-apps/api/app";
  import { isTauri } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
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

<PageHeader title="Settings" subtitle="Fenix" />

<div class="grid grid-cols-1 gap-4 xl:grid-cols-[1.4fr_1fr]">
  <GarminCard />
  <div class="flex flex-col gap-4">
    <HeartRateCard />
    <MessagesCard />
    <SyncCard />
    <BackupsCard />
    <DatabaseCard />
    {#if version}<p class="px-1 text-xs text-faint">Fenix {version}</p>{/if}
  </div>
</div>
