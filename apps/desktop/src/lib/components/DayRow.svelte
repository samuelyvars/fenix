<!-- One thing that happened (or is planned) in the day: a coloured figure, a name, the times. -->
<script lang="ts">
  import type { LucideIcon } from "@lucide/svelte";
  type Props = { href: string; icon: LucideIcon; value?: string; color?: string; title: string; detail: string; aside?: string; note?: string | null };
  let { href, icon: RowIcon, value, color, title, detail, aside, note = null }: Props = $props();
</script>

<a {href} class="block rounded-xl p-2 pr-4 hover:bg-white/[0.07] {color ? 'bg-white/[0.04]' : 'shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]'}">
  <div class="flex items-center gap-4">
    <span class="figures flex h-[42px] w-[92px] shrink-0 items-center justify-center gap-2 rounded-lg text-[19px] {color ? '' : 'text-muted'}"
      style={color ? `background: ${color}; box-shadow: 0 0 26px color-mix(in srgb, ${color} 38%, transparent)` : ""}>
      <RowIcon size={17} strokeWidth={2} />{value ?? ""}
    </span>
    <span class="min-w-0 flex-1">
      <span class="eyebrow block truncate">{title}</span>
      <span class="mt-0.5 block truncate text-[12.5px] text-muted">{detail}</span>
    </span>
    {#if aside}<span class="figures shrink-0 text-right text-[13px] leading-snug whitespace-pre-line text-muted">{aside}</span>{/if}
  </div>
  {#if note}<p class="mt-2 ml-1 text-xs leading-relaxed text-warn">{note}</p>{/if}
</a>
