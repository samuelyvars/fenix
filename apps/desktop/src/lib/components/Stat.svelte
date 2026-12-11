<!-- Stat tile: label, value (proportional figures), optional unit and detail line. -->
<script lang="ts">
  let { label, value, unit, detail }: { label: string; value: string; unit?: string; detail?: string } = $props();
</script>

<div class="rounded-2xl border border-line bg-surface px-5 py-4">
  <p class="eyebrow">{label}</p>
  <p class="figures mt-2 text-[26px] leading-none font-semibold tracking-tight">
    {value}{#if unit}<span class="ml-1 text-sm font-normal text-faint">{unit}</span>{/if}
  </p>
  {#if detail}<p class="mt-2 text-xs text-muted">{detail}</p>{/if}
</div>
