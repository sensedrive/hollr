<script lang="ts">
  // A key cap: 1, 2, ⌘⏎, esc.
  let { k }: { k: string } = $props();
</script>

<span class="kbd">{k}</span>

<style>
  .kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box;
    border-radius: 5px; box-shadow: inset 0 0 0 1px var(--border-strong, var(--border)); font: 600 11px/1 var(--mono); color: var(--dim); flex: none; }
</style>
