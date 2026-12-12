<!-- Choice between a few views or values, all visible. -->
<script lang="ts" generics="T extends string">
  type Props = { options: readonly { id: T; label: string }[]; value: T; label: string; class?: string };
  let { options, value = $bindable(), label, class: cls = "" }: Props = $props();
</script>

<div class="flex gap-0.5 rounded-[10px] bg-white/[0.06] p-[3px] {cls}" role="radiogroup" aria-label={label}>
  {#each options as o (o.id)}
    <button
      role="radio"
      aria-checked={value === o.id}
      class="rounded-[7px] px-3 py-1 text-xs font-semibold whitespace-nowrap {value === o.id ? 'bg-white/[0.13] text-ink' : 'text-faint hover:text-ink'}"
      onclick={() => (value = o.id)}
    >
      {o.label}
    </button>
  {/each}
</div>
