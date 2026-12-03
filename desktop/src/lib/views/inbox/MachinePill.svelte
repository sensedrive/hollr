<script lang="ts">
  // The machine a session runs on (next-start.html): only while the machine switcher shows „Alle“.
  let { label }: { label: string } = $props();
</script>

<span class="mp" title={label}><i></i>{label}</span>

<style>
  .mp { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px 0 6px; border-radius: 99px; flex: none; white-space: nowrap;
    background: var(--wash); color: var(--muted); font-size: 11px; font-weight: 500; }
  i { width: 5px; height: 5px; border-radius: 50%; background: var(--green); flex: none; }
</style>
