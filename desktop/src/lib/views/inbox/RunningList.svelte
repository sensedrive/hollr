<script lang="ts">
  // „Läuft gerade“: agents at work – what they do this moment and how far their TODO list is (else how long the
  // turn runs). A click opens the session, right-click its menu.
  import { isLong, type SessionContext } from "$lib/dashboard";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import { t } from "$lib/i18n";
  import type { PaneRef } from "$lib/store.svelte";
  import { openSession } from "../dashboard/sessionMenu.svelte";
  import { elapsed } from "../dashboard/util";
  import AgentBadge from "$lib/components/AgentBadge.svelte";

  let { rows, now, several = false, onMenu }: {
    rows: { ref: PaneRef; ctx?: SessionContext }[];
    now: number;
    several?: boolean;
    onMenu: (e: MouseEvent, r: PaneRef) => void;
  } = $props();
</script>

<div class="list">
  {#each rows as { ref: r, ctx } (r.id)}
    {@const td = ctx?.todo}
    {@const start = ctx?.turnStartedAt ?? r.pane.since}
    <button class="run" data-nav onclick={() => openSession(r)} oncontextmenu={(e) => { e.preventDefault(); onMenu(e, r); }}
      title="{t('Chat öffnen')}{td?.current ? ` · ${td.current}` : ''}">
      <AgentBadge agent={r.pane.agent} size={22} />
      <span class="mid">
        <span class="top"><b class="ellipsis">{sessionTitle(r.tab, r.pane, t("Terminal"))}</b><i style:background={spaceHue(r.workspace.label)} title={r.workspace.label}></i></span>
        <span class="line ellipsis">{ctx?.step ?? ctx?.last ?? (several ? `${r.server.label} · ${r.workspace.label}` : r.workspace.label)}</span>
      </span>
      <span class="prog">
        {#if td}
          <span class="frac">{td.done}/{td.total}</span>
          <span class="bar"><span style:width="{(td.done / td.total) * 100}%"></span></span>
        {:else if start}
          <span class="frac" class:long={isLong(ctx, now)}>{elapsed(start, now)}</span>
        {/if}
      </span>
    </button>
  {/each}
</div>

<style>
  .list { display: grid; gap: 2px; margin: 0 -10px; }
  .run { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 4px 10px;
    border-radius: var(--r-row, 12px); min-width: 0; }
  .run:hover, .run:focus-visible { background: var(--wash); }
  .mid { flex: 1; min-width: 0; display: grid; }
  .top { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .top b { font-size: 13px; font-weight: 600; }
  .top i { width: 3px; height: 10px; border-radius: 2px; flex: none; }
  .line { font-size: 12px; color: var(--dim); }
  .prog { display: grid; justify-items: end; gap: 4px; min-width: 52px; flex: none; }
  .frac { font: 500 11px/1 var(--mono); color: var(--muted); white-space: nowrap; }
  .frac.long { color: var(--purple); }
  .bar { width: 52px; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; }
  .bar span { display: block; height: 100%; border-radius: 3px; background: var(--purple); }
</style>
