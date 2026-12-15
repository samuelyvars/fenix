<!-- One thing that happened (or is planned) in the day: its icon in colour, a name, the times, a figure, an action. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { LucideIcon } from "@lucide/svelte";
  import ClaudeMark from "./ClaudeMark.svelte";
  type Props = {
    href: string; icon: LucideIcon; value?: string; color?: string; title: string; detail: string; aside?: string;
    /** Advice under the row; `noteByClaude` when Claude wrote it. */
    note?: string | null; noteByClaude?: boolean; action?: Snippet;
  };
  let { href, icon: RowIcon, value, color, title, detail, aside, note = null, noteByClaude = false, action }: Props = $props();
</script>

<div class="border-t border-line py-3.5 first:border-0">
  <div class="flex items-center gap-4">
    <a {href} class="group flex min-w-0 flex-1 items-center gap-4">
      <span class="grid size-10 shrink-0 place-items-center rounded-full {color ? '' : 'bg-white/[0.06] text-muted'}"
        style={color ? `color: ${color}; background: color-mix(in srgb, ${color} 14%, transparent)` : ""}>
        <RowIcon size={17} strokeWidth={1.8} />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[15px] font-semibold transition-colors group-hover:text-accent">{title}</span>
        <span class="mt-0.5 block truncate text-[13px] text-muted">{detail}</span>
      </span>
      {#if aside}<span class="figures shrink-0 text-right text-[13px] leading-snug whitespace-pre-line text-faint">{aside}</span>{/if}
      {#if value}<span class="figures w-14 shrink-0 text-right text-[22px] leading-none">{value}</span>{/if}
    </a>
    {@render action?.()}
  </div>
  {#if note}
    <p class="mt-2.5 ml-14 flex gap-2 text-xs leading-relaxed text-warn">
      {#if noteByClaude}<span class="mt-0.5 shrink-0" title="Written by Claude from your data"><ClaudeMark size={12} /></span>{/if}{note}
    </p>
  {/if}
</div>
