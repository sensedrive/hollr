<script lang="ts">
  // A small status pill with a dot: „fragt“, „Freigabe“, „fertig“, „Fehler“ …
  let { text, color = "var(--muted)", dot = true }: { text: string; color?: string; dot?: boolean } = $props();
</script>

<span class="tag" style:--c={color}>{#if dot}<i></i>{/if}{text}</span>

<style>
  .tag { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 99px; flex: none; white-space: nowrap;
    font-size: 12px; font-weight: 500; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); }
  i { width: 6px; height: 6px; border-radius: 50%; background: var(--c); }
</style>
