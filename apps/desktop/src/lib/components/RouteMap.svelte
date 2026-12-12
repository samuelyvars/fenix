<!--
  Activity route, or heatmap of the time spent (team sports), on a dark OpenFreeMap basemap (free, no key; © OpenMapTiles, data © OpenStreetMap).
  Satellite view from IGN's aerial photos (open data, no key), in metropolitan France only.
  ⌘ + scroll to zoom, so the page keeps scrolling normally.
-->
<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import * as maplibregl from "maplibre-gl";
  import "maplibre-gl/dist/maplibre-gl.css";
  // MapLibre finds its worker next to itself only on http(s) pages; the app is served from tauri://.
  import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

  import type { Heatmap } from "@fenix/core";
  import { COLORS, HEAT_GRADIENT, heatColor } from "$lib/charts/palette";
  import { appState } from "$lib/state.svelte";
  import Segmented from "./Segmented.svelte";

  maplibregl.setWorkerUrl(workerUrl);
  // IGN leaves a few requests in a hundred hanging, which would leave holes in the picture: give up after 2.5 s and ask again.
  // A plain timer: with AbortSignal.any() and AbortSignal.timeout(), no retry was seen in WebKit.
  maplibregl.addProtocol("ign", async ({ url }, { signal }) => {
    for (let attempt = 1; ; attempt++) {
      const request = new AbortController();
      const stop = () => request.abort();
      const timer = setTimeout(stop, 2500);
      signal.addEventListener("abort", stop);
      try {
        const res = await fetch(url.replace("ign://", "https://"), { signal: request.signal });
        if (!res.ok) throw new Error(`IGN answered ${res.status}`);
        return { data: await res.arrayBuffer() };
      } catch (e) {
        if (signal.aborted || attempt === 6) throw e;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
      }
    }
  });

  type Props = { coords: ([number, number] | null)[]; hover?: number | null; heat?: Heatmap | null };
  let { coords, hover = null, heat = null }: Props = $props();
  const VIEWS = [{ id: "heat", label: "Heatmap" }, { id: "route", label: "Route" }] as const;
  let view = $state<"heat" | "route">("heat");
  const BASES = [{ id: "map", label: "Map" }, { id: "satellite", label: "Satellite" }] as const;
  const IGN_PHOTOS =
    "ign://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal" +
    "&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
  const FRANCE = new maplibregl.LngLatBounds([-5.2, 41.3], [9.6, 51.1]);

  let el = $state<HTMLDivElement>();
  let map: maplibregl.Map | null = null;
  let ready = $state(false);
  let failed = $state<string | null>(null);

  const line = $derived(coords.filter((c): c is [number, number] => !!c));
  const hasSatellite = $derived(!!line[0] && FRANCE.contains(line[0]));
  const point = (c: [number, number] | null | undefined) => ({
    type: "FeatureCollection" as const,
    features: c ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: c } }] : [],
  });

  /** The heatmap as a picture, one pixel per cell; the map smooths it. */
  function draw(h: Heatmap) {
    const canvas = document.createElement("canvas");
    canvas.width = h.cols;
    canvas.height = h.rows;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(h.cols, h.rows);
    h.values.forEach((v, i) => image.data.set(heatColor(v), i * 4));
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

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
      if (hasSatellite) {
        m.addSource("satellite", { type: "raster", tiles: [IGN_PHOTOS], tileSize: 256, maxzoom: 19, attribution: "© IGN" });
        m.addLayer({ id: "satellite", type: "raster", source: "satellite", layout: { visibility: "none" } });
      }
      if (heat) {
        const { west, south, east, north } = heat;
        m.addSource("heat", { type: "canvas", canvas: draw(heat), animate: false, coordinates: [[west, north], [east, north], [east, south], [west, south]] });
        m.addLayer({ id: "heat", type: "raster", source: "heat", paint: { "raster-fade-duration": 0 } });
      }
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

  $effect(() => {
    const route = !heat || view === "route", satellite = appState.mapBase === "satellite";
    if (!ready || !map) return;
    for (const id of ["route-casing", "route", "ends"]) map.setLayoutProperty(id, "visibility", route ? "visible" : "none");
    if (hasSatellite) map.setLayoutProperty("satellite", "visibility", satellite ? "visible" : "none");
    if (heat) map.setLayoutProperty("heat", "visibility", route ? "none" : "visible");
  });

  onDestroy(() => map?.remove());
</script>

<div class="relative h-full min-h-[320px] w-full overflow-hidden rounded-xl bg-surface-2">
  {#if line.length}
    <!-- Sized with h-full, not inset-0: MapLibre sets position: relative on its container. -->
    <div bind:this={el} class="h-full w-full"></div>
    {#if hasSatellite && ready}
      <Segmented options={BASES} bind:value={appState.mapBase} label="Background" class="absolute top-3 right-3" />
    {/if}
    {#if heat && ready}
      <Segmented options={VIEWS} bind:value={view} label="Map view" class="absolute top-3 left-3" />
      {#if view === "heat"}
        <div class="absolute top-14 left-3 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] text-muted">
          Less time
          <span class="h-2 w-20 rounded-full" style="background: {HEAT_GRADIENT}"></span>
          More
        </div>
      {/if}
    {/if}
    {#if failed}
      <p class="absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm text-faint">
        Map unavailable (no connection?)<span class="text-xs">{failed}</span>
      </p>
    {/if}
  {:else}
    <p class="absolute inset-0 flex items-center justify-center text-sm text-faint">No GPS track for this activity</p>
  {/if}
</div>
