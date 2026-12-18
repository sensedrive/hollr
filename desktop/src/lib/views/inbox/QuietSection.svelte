<script lang="ts">
  // „Ruhig“ (next-start.html): every other session, folded into one line („34 weitere Sitzungen in 19 Spaces“);
  // open, a dense list by space, newest activity first – what is still for more than a day behind „Ältere“.
  // Sandcastle sessions never show here (the sidebar's Sandcastle mode has them) – but for a run's session that
  // outlived its run: herdr says working, it only waits on background jobs (`lingering`).
  import Icon from "$lib/components/git/Icon.svelte";
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import type { SessionContext } from "$lib/dashboard";
  import { t } from "$lib/i18n";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import type { PaneRef } from "$lib/store.svelte";
  import { openSession } from "../dashboard/sessionMenu.svelte";
  import { relTime } from "../dashboard/util";
  import MachinePill from "./MachinePill.svelte";
  import type { QuietGroup } from "./sections";

  let { recent, older, open = $bindable(), olderOpen = $bindable(), several, now, ctxOf, atOf, sel, onSelect, onMenu }: {
    recent: QuietGroup<PaneRef>[];
    older: QuietGroup<PaneRef>[];
    open: boolean;
    olderOpen: boolean;
    /** name the machine (the switcher shows „Alle“) */
    several: boolean;
    now: number;
    ctxOf: (r: PaneRef) => SessionContext | undefined;
    atOf: (r: PaneRef) => number;
    sel: string | null;
    onSelect: (id: string) => void;
    onMenu: (e: MouseEvent, r: PaneRef) => void;
  } = $props();

  const count = (groups: QuietGroup<PaneRef>[]) => groups.reduce((n, g) => n + g.items.length, 0);
  const total = $derived(count(recent) + count(older));
  const spaces = $derived(new Set([...recent, ...older].map((g) => g.key)).size);
  const last = $derived(recent[0]?.at ?? older[0]?.at);
  /** a run's session that outlived its run is here: only running Sandcastle sessions stay out */
  const lingering = $derived([...recent, ...older].some((g) => g.items.some((r) => !!r.pane.lingering)));
</script>

{#snippet list(groups: QuietGroup<PaneRef>[])}
  <div class="group">
    {#each groups as g (g.key)}
      {@const ws = g.items[0]!.workspace}
      <div class="ghead"><i style:background={spaceHue(ws.label)}></i><b class="ellipsis">{ws.label}</b>
        {#if several}<MachinePill label={g.items[0]!.server.label} />{/if}<span class="n">{g.items.length}</span></div>
      {#each g.items as r (r.id)}
        {@const ctx = ctxOf(r)}
        <button class="qrow" class:sel={sel === r.id} data-fid={r.id} onclick={() => openSession(r)} onfocus={() => onSelect(r.id)}
          oncontextmenu={(e) => { e.preventDefault(); onMenu(e, r); }} title={t("Chat öffnen")}>
          <AgentBadge agent={r.pane.agent} size={18} />
          <span class="title ellipsis">{sessionTitle(r.tab, r.pane, t("Terminal"))}</span>
          <span class="line ellipsis">{r.pane.lingering ? t("Lauf fertig · wartet auf Hintergrund-Job") : (ctx?.last ?? (r.pane.agent ? "" : r.pane.cwd))}</span>
          <span class="when">{(void now, relTime(atOf(r)))}</span>
        </button>
      {/each}
      <div class="gap"></div>
    {/each}
  </div>
{/snippet}

<div class="cap">
  <button class="fold-cap" aria-expanded={open} onclick={() => (open = !open)}>
    <i class="dot"></i><span class="label">{t("Ruhig")}</span><span class="num">{total}</span>
    <Icon name={open ? "chevronD" : "chevronR"} size={12} />
  </button>
  <span class="grow"></span>
  {#if open}<button class="link" onclick={() => (open = false)}>{t("Zuklappen")}</button>{/if}
</div>
{#if !open}
  <button class="fold" onclick={() => (open = true)}>
    <Icon name="chevronR" size={14} />
    <b>{t(total === 1 ? "1 weitere Sitzung" : "{n} weitere Sitzungen", { n: total })}</b>
    <span class="dim ellipsis">{t(spaces === 1 ? "in 1 Space" : "in {n} Spaces", { n: spaces })}{#if last}{` · ${t("zuletzt {when}", { when: relTime(last) })}`}{/if}</span>
    <span class="grow"></span>
    <span class="dim small">{t(lingering ? "ohne laufende Sandcastle-Läufe" : "ohne Sandcastle")}</span>
  </button>
{:else}
  {#if recent.length}{@render list(recent)}{/if}
  {#if older.length}
    <button class="fold older" aria-expanded={olderOpen} onclick={() => (olderOpen = !olderOpen)}>
      <Icon name={olderOpen ? "chevronD" : "chevronR"} size={14} />
      <b>{t("Ältere")}</b><span class="num">{count(older)}</span><span class="dim">{t("länger als 24 Std. still")}</span>
    </button>
    {#if olderOpen}{@render list(older)}{/if}
  {/if}
{/if}

<style>
  .cap { display: flex; align-items: center; gap: 8px; margin: 26px 0 10px; }
  .fold-cap { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; color: var(--dim); font-size: 11px; font-weight: 600;
    letter-spacing: 0.6px; text-transform: uppercase; }
  .fold-cap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
  .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dim); }
  .label { color: var(--muted); }
  .num { font: 500 11px var(--mono); color: var(--dim); letter-spacing: 0; }
  .link { all: unset; cursor: pointer; font-size: 11px; font-weight: 500; color: var(--muted); }
  .link:hover, .link:focus-visible { color: var(--fg); }
  .fold { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; width: 100%; height: 44px; padding: 0 14px; min-width: 0;
    border-radius: var(--r-lg, 16px); box-shadow: inset 0 0 0 1px var(--border); font-size: 13px; color: var(--dim); }
  .fold b { font-weight: 500; color: var(--fg); white-space: nowrap; }
  .fold:hover, .fold:focus-visible { background: var(--wash); }
  .fold.older { height: 40px; margin-top: 10px; }
  .small { font-size: 12px; white-space: nowrap; }
  .group { display: grid; background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .older + .group { margin-top: 10px; }
  .ghead { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; min-width: 0; }
  .ghead:not(:first-child) { box-shadow: inset 0 1px 0 var(--border); }
  .ghead i { width: 3px; height: 13px; border-radius: 2px; flex: none; }
  .ghead b { font-size: 13px; font-weight: 600; }
  .ghead .n { font: 11px var(--mono); color: var(--dim); }
  .qrow { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 14px 0 24px; min-width: 0; }
  .qrow:hover, .qrow:focus-visible { background: var(--wash); }
  .qrow.sel { background: var(--accent-soft); }
  .title { font-size: 13px; font-weight: 500; flex: none; max-width: 36%; }
  .line { flex: 1; min-width: 0; font-size: 13px; color: var(--dim); }
  .when { font-size: 12px; color: var(--dim); flex: none; white-space: nowrap; }
  .gap { height: 4px; }
</style>
