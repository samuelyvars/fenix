<!-- Light at the top of a page, in the colours of its data. Plain gradients: no blur filter to repaint. -->
<script lang="ts">
  type Light = { color: string; /** Horizontal centre, %. */ x: number; /** 0-1 */ strength?: number };
  let { lights }: { lights: Light[] } = $props();
  // Several lights stay narrow, so their colours do not mix into gray.
  const shape = $derived(lights.length > 1 ? "17% 46%" : "34% 62%");
  const background = $derived(
    lights
      .map((l) => `radial-gradient(ellipse ${shape} at ${l.x}% 40%, color-mix(in srgb, ${l.color} ${Math.round((l.strength ?? 1) * 30)}%, transparent), transparent)`)
      .join(", "),
  );
</script>

<div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px]" style="background: {background}; mask-image: linear-gradient(to right, transparent, #000 12%)"></div>
