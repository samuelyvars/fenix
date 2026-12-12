<!-- Choice between a few views or values, all visible. -->
<script lang="ts" generics="T extends string">
  type Props = { options: readonly { id: T; label: string }[]; value: T; label: string; /** Over a map: dark glass and white text, to stay readable on a bright photo. */ floating?: boolean; class?: string };
  let { options, value = $bindable(), label, floating = false, class: cls = "" }: Props = $props();
</script>

<div class="flex gap-0.5 rounded-full p-[3px] {floating ? 'glass' : 'bg-white/[0.06]'} {cls}" role="radiogroup" aria-label={label}>
  {#each options as o (o.id)}
    <button
      role="radio"
      aria-checked={value === o.id}
      class="rounded-full px-3.5 py-1 text-xs font-semibold whitespace-nowrap {value === o.id ? 'bg-ink text-bg' : floating ? 'text-ink' : 'text-muted hover:text-ink'}"
      onclick={() => (value = o.id)}
    >
      {o.label}
    </button>
  {/each}
</div>
