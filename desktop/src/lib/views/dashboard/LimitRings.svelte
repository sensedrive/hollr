<script lang="ts">
  // „Nutzungslimits“ on the Übersicht: per provider two rings (outside the week, inside the short window) with the
  // week in the middle. „Verlauf →“ opens the usage history, a click on a provider the limits per account.
  import { windowHours } from "$lib/dashboard";
  import { t } from "$lib/i18n";
  import { capGroups, limitColor, planOf, providerName, windowLabel } from "./usage.svelte";

  let { onOpen, onHistory }: { onOpen: () => void; onHistory: () => void } = $props();

  const groups = $derived(
    capGroups().map((g) => {
      const week = g.rows.find((c) => windowHours(c.window) >= 168) ?? g.rows.at(-1)!;
      const short = g.rows.find((c) => c !== week && windowHours(c.window) < 24);
      const accounts = Math.max(...g.rows.map((c) => c.accounts));
      const sub = [planOf(g.provider), accounts > 1 ? t("{n} Konten", { n: accounts }) : undefined].filter(Boolean).join(" · ");
      return { provider: g.provider, week, short, sub };
    }),
  );
</script>

{#snippet ring(r: number, used: number)}
  <circle cx="44" cy="44" {r} fill="none" stroke="var(--wash)" stroke-width="7" />
  <circle cx="44" cy="44" {r} fill="none" stroke={limitColor(used)} stroke-width="7" stroke-linecap="round"
    stroke-dasharray="{(2 * Math.PI * r * Math.min(1, used)).toFixed(1)} {(2 * Math.PI * r).toFixed(1)}" transform="rotate(-90 44 44)" />
{/snippet}

<div class="usage">
  <div class="uhead"><b>{t("Nutzungslimits")}</b><button class="link" onclick={onHistory}>{t("Verlauf")} →</button></div>
  <div class="provs">
  {#each groups as g (g.provider)}
    <button class="prov" onclick={onOpen}>
      <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
        {@render ring(38, g.week.used)}
        {#if g.short}{@render ring(27, g.short.used)}{/if}
        <text x="44" y="49" text-anchor="middle">{Math.round(g.week.used * 100)}%</text>
      </svg>
      <span class="legend">
        <b>{providerName(g.provider)}</b>
        {#if g.sub}<span class="sub">{g.sub}</span>{/if}
        {#each [g.week, g.short] as c}
          {#if c}<span class="lrow"><i style:background={limitColor(c.used)}></i><span class="dim">{windowLabel(c.window)}</span>
            <b class="pct">{Math.round(c.used * 100)} %</b></span>{/if}
        {/each}
      </span>
    </button>
  {/each}
  </div>
</div>

<style>
  .usage { width: var(--usage-w, 270px); flex: none; box-sizing: border-box; padding: 14px 16px; display: grid; align-content: start; gap: 4px;
    background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); }
  .uhead { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; font-size: 13px; }
  .uhead b { font-weight: 600; }
  .link { all: unset; cursor: pointer; font-size: 12px; font-weight: 500; color: var(--accent); }
  .provs { display: flex; flex-wrap: wrap; gap: 4px 16px; }
  .prov { all: unset; cursor: pointer; display: flex; flex: 1 1 220px; align-items: center; gap: 12px; border-radius: var(--r-row, 12px); padding: 2px; }
  .prov:hover, .prov:focus-visible { background: var(--wash); }
  svg { flex: none; }
  text { fill: var(--fg); font: 650 15px system-ui, -apple-system, sans-serif; }
  .legend { flex: 1; min-width: 0; display: grid; gap: 5px; }
  .legend > b { font-size: 13px; font-weight: 600; }
  .sub { font-size: 11px; color: var(--dim); margin-top: -4px; }
  .lrow { display: flex; align-items: center; gap: 6px; font-size: 12px; }
  .lrow i { width: 6px; height: 6px; border-radius: 50%; flex: none; }
  .pct { margin-left: auto; font-weight: 600; }
</style>
