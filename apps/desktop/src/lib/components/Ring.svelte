<!-- Dial: a ring filled to `fill`, glowing in its colour, with a value in the middle. -->
<script lang="ts">
  import { onMount } from "svelte";

  type Props = {
    /** 0-1, null when nothing was measured (dashed ring). */
    fill: number | null;
    color: string;
    value: string;
    unit?: string;
    /** Name inside the ring (large dials). */
    label?: string;
    size: number;
    /** Dimmed: the score misses part of its measures. */
    partial?: boolean;
    /** Range to reach, 0-1. */
    target?: [low: number, high: number] | null;
    ariaLabel: string;
  };
  let { fill, color, value, unit, label, size, partial = false, target = null, ariaLabel }: Props = $props();

  const W = 7;
  const R = 50 - W / 2;
  const C = 2 * Math.PI * R;
  // Starts empty and fills on arrival, then moves from one day's value to the next.
  let ready = $state(false);
  onMount(() => {
    const id = requestAnimationFrame(() => (ready = true));
    return () => cancelAnimationFrame(id);
  });
  const offset = $derived(C * (1 - (ready ? Math.min(1, fill ?? 0) : 0)));
</script>

<div class="relative shrink-0" style="width: {size}px; height: {size}px" role="img" aria-label={ariaLabel}>
  {#if fill}
    <!-- The light of the ring. A layer of its own: WebKit ignores a blur set inside an SVG. -->
    <svg viewBox="0 0 100 100" class="halo absolute inset-0 size-full overflow-visible" aria-hidden="true" style="opacity: {ready ? (partial ? 0.6 : 0.95) : 0}; filter: blur({size * 0.07}px)">
      <circle cx="50" cy="50" r={R} fill="none" stroke={color} stroke-width={W * 1.5} stroke-dasharray={C} stroke-dashoffset={C * (1 - Math.min(1, fill))} transform="rotate(-90 50 50)" />
    </svg>
  {/if}
  <svg viewBox="0 0 100 100" class="relative block size-full -rotate-90" aria-hidden="true">
    <circle cx="50" cy="50" r={R} fill="none" stroke="#fff" stroke-opacity="0.11" stroke-width={W} stroke-dasharray={fill === null ? "1 3" : undefined} />
    {#if target}
      <circle cx="50" cy="50" r={R} fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width={W}
        stroke-dasharray="{(target[1] - target[0]) * C} {C}" stroke-dashoffset={-target[0] * C} />
    {/if}
    {#if fill}
      <circle class="arc" cx="50" cy="50" r={R} fill="none" stroke={color} stroke-width={W} stroke-dasharray={C} stroke-dashoffset={offset} opacity={partial ? 0.8 : 1} />
    {/if}
  </svg>
  <div class="absolute inset-0 grid place-content-center text-center">
    <p class="figures leading-none {fill === null ? 'text-faint' : ''}" style="font-size: {size * 0.29}px">
      {value}{#if unit}<span style="font-size: 0.5em; margin-left: 0.04em">{unit}</span>{/if}
    </p>
    {#if label}<p class="eyebrow mt-2 !text-[12px]">{label}</p>{/if}
  </div>
</div>

<style>
  .arc {
    transition: stroke-dashoffset 0.9s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  .halo {
    transition: opacity 0.9s ease-out;
  }
  @media (prefers-reduced-motion: reduce) {
    .arc,
    .halo {
      transition: none;
    }
  }
</style>
