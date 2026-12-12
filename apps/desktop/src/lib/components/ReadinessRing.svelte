<script lang="ts">
  // Readiness gauge: a ring filled to the score, in the color of its band (always shown with the band label).
  let { score, tone, size = 148 }: { score: number | null; tone: "good" | "warn" | "bad" | null; size?: number } = $props();
  const stroke = 10;
  const r = $derived((size - stroke) / 2);
  const c = $derived(2 * Math.PI * r);
  const color = $derived(tone ? `var(--color-${tone})` : "var(--color-faint)");
</script>

<svg width={size} height={size} viewBox="0 0 {size} {size}" role="img" aria-label={score == null ? "No readiness score" : `Readiness ${score} out of 100`}>
  <circle cx={size / 2} cy={size / 2} {r} fill="none" stroke="var(--color-surface-2)" stroke-width={stroke} />
  {#if score != null && score > 0}
    <circle
      cx={size / 2}
      cy={size / 2}
      {r}
      fill="none"
      stroke={color}
      stroke-width={stroke}
      stroke-linecap="round"
      stroke-dasharray="{(c * score) / 100} {c}"
      transform="rotate(-90 {size / 2} {size / 2})"
    />
  {/if}
  <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" class="figures" fill="var(--color-ink)" font-size={size * 0.3} font-weight="600">
    {score ?? "–"}
  </text>
</svg>
