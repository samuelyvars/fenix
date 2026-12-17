<!--
  A value against the runner's normal range: the gray band is where 8 readings out of 10 fall, the dot is
  the value. Green or orange outside the band, for better or worse; white inside it, or when neither way is better.
-->
<script lang="ts">
  type Props = {
    value: number;
    low: number;
    high: number;
    tone: "good" | "bad" | "neutral";
    /** Formats the range in the tooltip. */
    format?: (v: number) => string;
    class?: string;
  };
  let { value, low, high, tone, format = (v) => String(Math.round(v)), class: klass = "" }: Props = $props();

  const inside = $derived(value >= low && value <= high);
  // Room on each side so the band never fills the bar, and a value outside it stays visible.
  const scale = $derived.by(() => {
    const lo = Math.min(low, value);
    const hi = Math.max(high, value);
    const pad = Math.max((hi - lo) * 0.25, (high - low) * 0.5, 1e-9);
    return (v: number) => ((v - lo + pad) / (hi - lo + 2 * pad)) * 100;
  });
  const color = $derived(tone === "good" ? "bg-good" : tone === "bad" ? "bg-warn" : inside ? "bg-ink" : "bg-muted");
  const said = $derived(`${inside ? "In" : value > high ? "Above" : "Below"} your usual range, ${format(low)} to ${format(high)}`);
</script>

<div class="relative h-1.5 rounded-full bg-white/[0.07] {klass}" title={said} role="img" aria-label={said}>
  <div class="absolute inset-y-0 rounded-full bg-white/25" style:left="{scale(low)}%" style:width="{scale(high) - scale(low)}%"></div>
  <div class="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface {color}" style:left="{scale(value)}%"></div>
</div>
