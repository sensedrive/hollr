<script lang="ts">
  // The agent of a session as a small tinted tile (Hollr Next): omp orange, Claude pink, Codex blue, a terminal grey.
  let { agent, size = 18 }: { agent?: string; size?: number } = $props();
  const KINDS: Record<string, [string, string]> = {
    omp: ["omp", "var(--orange)"],
    claude: ["CC", "var(--pink)"],
    codex: ["cx", "var(--blue)"],
  };
  const kind = $derived(KINDS[agent ?? ""] ?? [">_", "var(--muted)"]);
</script>

<span class="badge" style:--c={kind[1]} style:width="{size}px" style:height="{size}px" style:font-size="{size <= 20 ? (size < 20 ? 8.5 : 9.5) : 11}px"
  title={agent ?? "Terminal"}>{kind[0]}</span>

<style>
  .badge { display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 6px; font-family: var(--mono);
    font-weight: 700; line-height: 1; letter-spacing: -0.02em; color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); }
</style>
