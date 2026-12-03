<script lang="ts">
  // The start tab's limits (next-start.html): per provider its short window and the week as two thin bars and the
  // fuller one in per cent – a small element in the header; a click opens the usage dialog.
  import { t } from "$lib/i18n";
  import { capGroups, limitColor, nextWeekReset, providerName, windowLabel } from "../dashboard/usage.svelte";
  import { countdown } from "../dashboard/util";

  let { onOpen }: { onOpen: () => void } = $props();
  const groups = $derived(capGroups());
  const reset = $derived(nextWeekReset());
  const title = $derived([
    t("Nutzungslimits"),
    ...groups.flatMap((g) => g.rows.slice(0, 2).map((c) => `${providerName(g.provider)} ${windowLabel(c.window)}: ${Math.round(c.used * 100)} %`)),
    ...(reset?.resetsAt ? [t("{provider} Woche: zurückgesetzt {when}", { provider: providerName(reset.provider), when: countdown(reset.resetsAt) })] : []),
  ].join("\n"));
</script>

<button class="limits" onclick={onOpen} {title} aria-label={t("Nutzungslimits")}>
  {#each groups as g (g.provider)}
    {@const top = Math.max(...g.rows.slice(0, 2).map((c) => c.used))}
    <span class="prov">
      <span class="name">{providerName(g.provider)}</span>
      <span class="bars">
        {#each g.rows.slice(0, 2) as c (c.window)}
          <span class="bar"><span style:width="{Math.min(100, Math.round(c.used * 100))}%" style:background={limitColor(c.used)}></span></span>
        {/each}
      </span>
      <b style:color={top >= 0.8 ? limitColor(top) : "var(--muted)"}>{Math.round(top * 100)} %</b>
    </span>
  {/each}
</button>

<style>
  .limits { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 14px; height: 30px; padding: 0 12px; flex: none;
    border-radius: 99px; background: var(--raised); }
  .limits:hover, .limits:focus-visible { box-shadow: inset 0 0 0 1px var(--border-strong); }
  .prov { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
  .name { font-size: 12px; color: var(--muted); }
  .bars { display: grid; gap: 2px; }
  .bar { display: block; width: 30px; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; }
  .bar span { display: block; height: 100%; border-radius: 3px; }
  b { font: 600 11px/1 var(--mono); }
</style>
