<!-- On / off switch, labelled by an element of the page (`labelledby`). -->
<script lang="ts">
  type Props = { on: boolean; labelledby: string; disabled?: boolean; onclick: () => void };
  let { on, labelledby, disabled = false, onclick }: Props = $props();
</script>

<button
  role="switch"
  aria-checked={on}
  aria-labelledby={labelledby}
  class="relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-40 {on ? 'bg-accent' : 'bg-white/15'}"
  {onclick}
  {disabled}
>
  <span class="absolute top-1 left-1 size-4 rounded-full bg-ink transition-transform {on ? 'translate-x-4' : ''}"></span>
</button>
