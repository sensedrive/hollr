<script lang="ts">
  // „Arbeitet gerade“ (next-start.html): one line per working session – name, what it does this moment in words,
  // space, machine, then its TODO progress or how long the turn runs. A click opens the chat, right-click its menu.
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import { isLong, type SessionContext } from "$lib/dashboard";
  import { t } from "$lib/i18n";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import type { PaneRef } from "$lib/store.svelte";
  import { openSession } from "../dashboard/sessionMenu.svelte";
  import { elapsed } from "../dashboard/util";
  import CastleMark from "./CastleMark.svelte";
  import MachinePill from "./MachinePill.svelte";

  let { ref: r, ctx, machine, castle, now, selected = false, onSelect, onMenu }: {
    ref: PaneRef;
    ctx?: SessionContext;
    machine?: string;
    castle?: "sandcastle" | "grill";
    now: number;
    selected?: boolean;
    onSelect: () => void;
    onMenu: (e: MouseEvent) => void;
  } = $props();

  const td = $derived(ctx?.todo);
  const start = $derived(ctx?.turnStartedAt ?? r.pane.since);
</script>

<button class="work" class:sel={selected} data-fid={r.id} onclick={() => openSession(r)} onfocus={onSelect}
  oncontextmenu={(e) => { e.preventDefault(); onMenu(e); }} title="{t('Chat öffnen')}{td?.current ? ` · ${td.current}` : ''}">
  <AgentBadge agent={r.pane.agent} size={20} />
  <b class="ellipsis">{sessionTitle(r.tab, r.pane, t("Terminal"))}</b>
  {#if castle}<CastleMark kind={castle} />{/if}
  <span class="step ellipsis">{ctx?.step ?? td?.current ?? ctx?.last ?? ""}</span>
  <span class="space"><i style:background={spaceHue(r.workspace.label)}></i><span class="ellipsis">{r.workspace.label}</span></span>
  {#if machine}<MachinePill label={machine} />{/if}
  <span class="prog">
    {#if td}
      <span class="frac">{td.done}/{td.total}</span>
      <span class="bar"><span style:width="{(td.done / td.total) * 100}%"></span></span>
    {:else if start}
      <span class="frac" class:long={isLong(ctx, now)}>{elapsed(start, now).replace(/^(seit|for) /, "")}</span>
    {/if}
  </span>
</button>

<style>
  .work { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 14px; min-width: 0; width: 100%; }
  .work:hover, .work:focus-visible, .work.sel { background: var(--wash); }
  .work.sel { background: var(--accent-soft); }
  b { font-size: 13px; font-weight: 600; flex: 0 1 auto; min-width: 0; max-width: 42%; }
  .step { flex: 1 1 0; min-width: 0; font-size: 13px; color: var(--dim); }
  .space { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 190px; flex: 0 1 auto; font-size: 12px; color: var(--muted); overflow: hidden; white-space: nowrap; }
  .space i { width: 3px; height: 11px; border-radius: 2px; flex: none; }
  .prog { display: inline-flex; align-items: center; justify-content: flex-end; gap: 8px; width: 104px; flex: none; }
  .frac { font: 500 11px/1 var(--mono); color: var(--muted); white-space: nowrap; }
  .frac.long { color: var(--purple); }
  .bar { width: 44px; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; flex: none; }
  .bar span { display: block; height: 100%; border-radius: 3px; background: var(--purple); }
</style>
