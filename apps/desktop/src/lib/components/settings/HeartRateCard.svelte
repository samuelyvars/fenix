<!-- Heart rate profile, from Garmin's zones. -->
<script lang="ts">
  import { getSetting, type Settings } from "@fenix/core";
  import Card from "../Card.svelte";
  import { getDb } from "$lib/db";
  import { formatAgo } from "$lib/format";
  import { reloadOnSync } from "./reload.svelte";

  let profile = $state<Settings["heartRateProfile"] | null>(null);
  reloadOnSync(async () => {
    profile = await getSetting((await getDb()).db, "heartRateProfile");
  });
</script>

<Card title="Heart rate profile">
  {#if profile}
    <div class="grid grid-cols-3 gap-4">
      {#each [["Max HR", profile.maxHr], ["Threshold HR", profile.thresholdHr], ["Resting HR", profile.restingHr]] as [label, value] (label)}
        <div>
          <p class="text-[13px] text-muted">{label}</p>
          <p class="mt-1 text-xl font-semibold tabular-nums">{value ?? "–"}<span class="ml-1 text-xs font-normal text-faint">bpm</span></p>
        </div>
      {/each}
    </div>
    <p class="mt-4 text-xs text-faint">
      Zones from {profile.zoneFloors.join(" · ")} bpm. From Garmin{profile.method ? ` (${profile.method === "HR_MAX" ? "% of max HR" : profile.method})` : ""},
      updated {formatAgo(profile.fetchedAt)}. Used for the pace in zone 2.
    </p>
  {:else}
    <p class="text-sm text-muted">Taken from your Garmin heart rate zones on the first sync.</p>
  {/if}
</Card>
