<!-- Background of the selected item in a group. Glides to the next one instead of jumping. The group must be `relative`, its items too. -->
<script lang="ts">
  let { target, class: cls }: { /** The selected item. */ target: HTMLElement | undefined; class: string } = $props();
  let box = $state<{ x: number; y: number; w: number; h: number } | null>(null);

  $effect(() => {
    const el = target;
    if (!el?.parentElement) return;
    const measure = () => (box = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    sizes.observe(el.parentElement);
    return () => sizes.disconnect();
  });
</script>

{#if box}
  <span
    aria-hidden="true"
    class="pointer-events-none absolute top-0 left-0 rounded-full transition-[translate,width] duration-300 ease-soft {cls}"
    style="translate: {box.x}px {box.y}px; width: {box.w}px; height: {box.h}px"
  ></span>
{/if}
