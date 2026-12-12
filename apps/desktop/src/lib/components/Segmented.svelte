<!-- Choice between a few views or values, all visible. -->
<script lang="ts" generics="T extends string">
  import Pill from "./Pill.svelte";

  type Props = {
    options: readonly { id: T; label: string; /** Dot before the label. */ color?: string; /** Small figure after it. */ count?: number }[];
    value: T;
    label: string;
    /** Over a map: dark glass and white text, to stay readable on a bright photo. */
    floating?: boolean;
    class?: string;
  };
  let { options, value = $bindable(), label, floating = false, class: cls = "" }: Props = $props();
  const buttons = $state<Partial<Record<T, HTMLElement>>>({});
</script>

<!-- `absolute` (over a map) holds the pill as well as `relative` does. -->
<div class="flex gap-0.5 rounded-full p-[3px] {floating ? 'glass absolute' : 'relative bg-white/[0.06]'} {cls}" role="radiogroup" aria-label={label}>
  <Pill target={buttons[value]} class="bg-ink" />
  {#each options as o (o.id)}
    <button
      bind:this={buttons[o.id]}
      role="radio"
      aria-checked={value === o.id}
      class="relative flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold whitespace-nowrap {value === o.id ? 'text-bg' : floating ? 'text-ink' : 'text-muted hover:text-ink'}"
      onclick={() => (value = o.id)}
    >
      {#if o.color}<span class="size-2 rounded-full" style="background: {o.color}"></span>{/if}
      {o.label}
      {#if o.count !== undefined}<span class="opacity-55">{o.count}</span>{/if}
    </button>
  {/each}
</div>
