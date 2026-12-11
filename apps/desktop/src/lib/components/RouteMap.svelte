<!--
  Activity route on a dark OpenFreeMap basemap (free, no key; © OpenMapTiles, data © OpenStreetMap).
  ⌘ + scroll to zoom, so the page keeps scrolling normally.
-->
<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import * as maplibregl from "maplibre-gl";
  import "maplibre-gl/dist/maplibre-gl.css";
  // MapLibre finds its worker next to itself only on http(s) pages; the app is served from tauri://.
  import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

  maplibregl.setWorkerUrl(workerUrl);
  import { COLORS } from "$lib/charts/palette";

  let { coords, hover = null }: { coords: ([number, number] | null)[]; hover?: number | null } = $props();

  let el = $state<HTMLDivElement>();
  let map: maplibregl.Map | null = null;
  let ready = $state(false);
  let failed = $state<string | null>(null);

  const line = $derived(coords.filter((c): c is [number, number] => !!c));
  const point = (c: [number, number] | null | undefined) => ({
    type: "FeatureCollection" as const,
    features: c ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: c } }] : [],
  });

  onMount(() => {
    if (!line.length) return;
    const bounds = line.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(line[0], line[0]));
    map = new maplibregl.Map({
      container: el!,
      style: "https://tiles.openfreemap.org/styles/dark",
      bounds,
      fitBoundsOptions: { padding: 36 },
      cooperativeGestures: true,
      attributionControl: { compact: true },
    });
    // A missing tile is not worth a message; a style that cannot load is.
    map.on("error", (e) => {
      if (!ready) failed = e.error?.message ?? "unknown error";
      console.error("Map error", e.error);
    });
    map.on("load", () => {
      const m = map!;
      m.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } } });
      m.addLayer({ id: "route-casing", type: "line", source: "route", paint: { "line-color": COLORS.surface, "line-width": 6 }, layout: { "line-join": "round", "line-cap": "round" } });
      m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": COLORS.accent, "line-width": 3 }, layout: { "line-join": "round", "line-cap": "round" } });
      m.addSource("ends", { type: "geojson", data: { type: "FeatureCollection", features: [point(line[0]).features[0]!, point(line.at(-1)).features[0]!] } });
      m.addLayer({ id: "ends", type: "circle", source: "ends", paint: { "circle-radius": 5, "circle-color": COLORS.ink, "circle-stroke-color": COLORS.surface, "circle-stroke-width": 2 } });
      m.addSource("hover", { type: "geojson", data: point(null) });
      m.addLayer({ id: "hover", type: "circle", source: "hover", paint: { "circle-radius": 6, "circle-color": COLORS.accent, "circle-stroke-color": COLORS.surface, "circle-stroke-width": 2 } });
      ready = true;
      failed = null;
    });
  });

  $effect(() => {
    const c = hover !== null ? coords[hover] : null;
    if (ready) (map?.getSource("hover") as maplibregl.GeoJSONSource | undefined)?.setData(point(c));
  });

  onDestroy(() => map?.remove());
</script>

<div class="relative h-full min-h-[320px] w-full overflow-hidden rounded-xl bg-surface-2">
  {#if line.length}
    <!-- Sized with h-full, not inset-0: MapLibre sets position: relative on its container. -->
    <div bind:this={el} class="h-full w-full"></div>
    {#if failed}
      <p class="absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm text-faint">
        Map unavailable (no connection?)<span class="text-xs">{failed}</span>
      </p>
    {/if}
  {:else}
    <p class="absolute inset-0 flex items-center justify-center text-sm text-faint">No GPS track for this activity</p>
  {/if}
</div>
