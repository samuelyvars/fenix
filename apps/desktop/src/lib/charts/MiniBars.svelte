<!-- A few bars with their value on top: one scale, no axis needed. -->
<script lang="ts">
  type Bar = { key: string; label: string; value: number | null; text: string; color: string; dim?: boolean };
  let { bars, max, height = 112, ariaLabel }: { bars: Bar[]; max: number; height?: number; ariaLabel: string } = $props();
</script>

<div class="flex gap-2" role="img" aria-label="{ariaLabel}: {bars.map((b) => `${b.label} ${b.text}`).join(', ')}">
  {#each bars as b, i (b.key)}
    <div class="flex min-w-0 flex-1 flex-col items-center justify-end">
      <p class="figures mb-1.5 text-[13px] leading-none {b.value === null ? 'text-faint' : ''}">{b.text}</p>
      <div class="flex w-full max-w-[14px] items-end" style="height: {height}px">
        <div class="w-full origin-bottom animate-grow-y rounded-full transition-[height] duration-500 ease-soft"
          style="height: {Math.max(4, ((b.value ?? 0) / max) * height)}px; opacity: {b.dim ? 0.55 : 1}; background: {b.value ? b.color : 'rgb(255 255 255 / 0.1)'}"></div>
      </div>
      <p class="mt-2 text-[11px] {i === bars.length - 1 ? 'font-semibold' : 'text-faint'}">{b.label}</p>
    </div>
  {/each}
</div>
