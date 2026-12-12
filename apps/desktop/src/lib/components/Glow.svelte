<!-- Faint light at the top of a page, in the colours of its data. Plain gradients: no blur filter to repaint. -->
<script lang="ts">
  type Light = { color: string; /** Horizontal centre, % of the page. */ x: number; /** 0-1 */ strength?: number };
  let { lights }: { lights: Light[] } = $props();
  // Share of the page width. The page stops growing in wide windows (max-width in +layout), so its lights do too.
  const across = (percent: number) => `min(${percent}%, ${percent * 12.3}px)`;
  const at = (x: number) => (x < 50 ? `calc(50% - ${across(50 - x)})` : `calc(50% + ${across(x - 50)})`);
  // Several lights stay narrow, so their colours do not mix into gray.
  const shape = $derived(lights.length > 1 ? `${across(17)} 46%` : `${across(34)} 62%`);
  const background = $derived(
    lights
      .map((l) => `radial-gradient(ellipse ${shape} at ${at(l.x)} 40%, color-mix(in srgb, ${l.color} ${Math.round((l.strength ?? 1) * 9)}%, transparent), transparent)`)
      .join(", "),
  );
</script>

<div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px]" style="background: {background}; mask-image: linear-gradient(to right, transparent, #000 12%)"></div>
