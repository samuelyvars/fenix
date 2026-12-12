<!-- Stat tile: label, value (proportional figures), optional unit and detail line. -->
<script lang="ts">
  let { label, value, unit, detail }: { label: string; value: string; unit?: string; detail?: string } = $props();
</script>

<div class="panel px-6 py-5">
  <p class="text-[13px] text-muted">{label}</p>
  <p class="figures mt-2 text-[28px] leading-none">
    {value}{#if unit}<span class="ml-1 text-sm font-normal text-faint">{unit}</span>{/if}
  </p>
  {#if detail}<p class="mt-2 text-xs text-faint">{detail}</p>{/if}
</div>
