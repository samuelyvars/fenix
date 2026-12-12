<!-- Choice between a few views or values, all visible. -->
<script lang="ts" generics="T extends string">
  type Props = { options: readonly { id: T; label: string }[]; value: T; label: string; class?: string };
  let { options, value = $bindable(), label, class: cls = "" }: Props = $props();
</script>

<div class="flex gap-1 rounded-lg border border-line bg-surface p-1 {cls}" role="radiogroup" aria-label={label}>
  {#each options as o (o.id)}
    <button
      role="radio"
      aria-checked={value === o.id}
      class="rounded-md px-3 py-1 text-xs font-medium {value === o.id ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink'}"
      onclick={() => (value = o.id)}
    >
      {o.label}
    </button>
  {/each}
</div>
