<script lang="ts">
  // The Inbox's small limits card: per provider its short window and the week as bars, a quiet line when the
  // fullest week resets. A click opens the usage dialog.
  import { t } from "$lib/i18n";
  import { capGroups, limitColor, nextWeekReset, providerName, windowLabel } from "../dashboard/usage.svelte";
  import { countdown } from "../dashboard/util";

  let { onOpen }: { onOpen: () => void } = $props();
  const groups = $derived(capGroups());
  const reset = $derived(nextWeekReset());
</script>

<button class="limits" onclick={onOpen} title={t("Nutzungslimits")}>
  {#each groups as g (g.provider)}
    <span class="prov">
      <span class="name">{providerName(g.provider)}</span>
      {#each g.rows.slice(0, 2) as c (c.window)}
        {@const pct = Math.round(c.used * 100)}
        <span class="one">
          <span class="lbl"><span class="dim">{windowLabel(c.window)}</span><b style:color={limitColor(c.used)}>{pct} %</b></span>
          <span class="bar"><span style:width="{Math.min(100, pct)}%" style:background={limitColor(c.used)}></span></span>
        </span>
      {/each}
    </span>
  {/each}
  {#if reset?.resetsAt}
    <span class="foot">{t("{provider} Woche: zurückgesetzt {when}", { provider: providerName(reset.provider), when: countdown(reset.resetsAt) })}</span>
  {/if}
</button>

<style>
  .limits { all: unset; box-sizing: border-box; cursor: pointer; display: grid; gap: 12px; padding: 14px 16px; width: 100%;
    background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); }
  .limits:hover, .limits:focus-visible { box-shadow: 0 0 0 1px var(--border-strong), var(--shadow-card); }
  .prov { display: flex; align-items: center; gap: 12px; }
  .name { width: 58px; flex: none; font-size: 13px; font-weight: 500; }
  .one { flex: 1; display: grid; gap: 4px; min-width: 0; }
  .lbl { display: flex; justify-content: space-between; font-size: 11px; }
  .lbl b { font-weight: 600; }
  .bar { display: block; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .bar span { display: block; height: 100%; border-radius: 4px; }
  .foot { font-size: 12px; color: var(--dim); }
</style>
