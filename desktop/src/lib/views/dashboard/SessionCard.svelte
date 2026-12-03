<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // A session on the Übersicht (next-inbox-2.html „Live“): badge, name, its status dot, a live view of the last
  // lines of its terminal, machine · space and since when. Waiting ones glow. Take off / end on hover.
  import * as api from "$lib/api";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import { t } from "$lib/i18n";
  import { inbox } from "$lib/inbox.svelte";
  import type { PaneRef } from "$lib/store.svelte";
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import { cleanScreen, elapsed, statusColor } from "./util";

  let { ref, several = false, now = Date.now(), selected = false, onOpen, onMenu, onHide, onEnd, onSelect }: {
    ref: PaneRef;
    several?: boolean;
    now?: number;
    selected?: boolean;
    onOpen: () => void;
    onMenu: (e: MouseEvent) => void;
    /** take it off the Übersicht (only sessions opened here) */
    onHide?: () => void;
    onEnd: () => void;
    onSelect?: () => void;
  } = $props();

  let lines = $state<string[] | null>(null);
  const status = $derived(ref.pane.status);
  const working = $derived(status === "working");

  // poll the screen: every 4 s while working, otherwise every 15 s
  $effect(() => {
    const server = ref.server.id;
    const pane = ref.pane.pane;
    const every = working ? 4000 : 15000;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const text = await api.screen(server, pane, 30);
        if (!stop) lines = cleanScreen(text).split("\n").slice(-5);
      } catch {}
      if (!stop) timer = setTimeout(tick, every);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  });

  /** the colour a line gets from how it starts (omp/Claude's tool dots, diff lines, a question, a prompt) */
  const tone = (l: string) => {
    const c = l.trimStart()[0];
    return c === "+" ? "var(--green)" : c === "?" ? "var(--orange)" : c === "●" || c === "⏺" ? "var(--purple)"
      : c === "$" || c === "❯" ? "var(--fg)" : c === "✕" || c === "✗" ? "var(--red)" : "var(--muted)";
  };
  /** a turn that ended in an error (the inbox knows from the log) */
  const failed = $derived(status === "done" && inbox.details[ref.id]?.kind === "error");
  const label = $derived(
    !ref.pane.agent ? t("Terminal")
    : status === "working" ? t("arbeitet")
    : status === "blocked" ? t("wartet")
    : failed ? t("Fehler")
    : status === "done" ? t("fertig")
    : t("ruhig"),
  );
  const since = $derived(ref.pane.since ? elapsed(ref.pane.since, now).replace(/^(seit|for) /, "") : "");
  const color = $derived(failed ? "var(--red)" : status === "idle" || !ref.pane.agent ? "var(--dim)" : statusColor(status));
</script>

<div class="wrap" class:sel={selected}>
  <button class="thumb" class:waiting={status === "blocked"} data-nav data-fid="s:{ref.id}" onclick={onOpen} onfocus={onSelect}
    oncontextmenu={(e) => { e.preventDefault(); onMenu(e); }} title="{t('Chat öffnen')} (↩)">
    <span class="top">
      <AgentBadge agent={ref.pane.agent} size={20} />
      <b class="ellipsis">{sessionTitle(ref.tab, ref.pane, t("Terminal"))}</b>
      {#if ref.pane.live}<span class="wave" title={t("Live-Sprachmodus")}><Icon name="〰" size={14} /></span>{/if}
      <span class="grow"></span>
      <i class="dot" class:glow={working || status === "blocked"} style:--c={color}></i>
    </span>
    <span class="term mono">
      {#if lines === null}
        {#each [90, 70, 110, 60] as w}<span class="skeleton" style="width:{w}px; height:6px; margin: 4px 0"></span>{/each}
      {:else}
        {#each lines as l, i (i)}<span class="tl" style:color={tone(l)}>{l || " "}</span>{/each}
      {/if}
    </span>
    <span class="foot">
      <span class="space">{#if several}<span class="dim">{ref.server.label} ·</span>{/if}<i style:background={spaceHue(ref.workspace.label)}></i>{ref.workspace.label}</span>
      <span class="grow"></span>
      <span class="state" style:color>{label}{since ? ` · ${since}` : ""}</span>
    </span>
  </button>
  <div class="actions">
    {#if onHide}<button title={t("Aus der Übersicht nehmen")} aria-label={t("Aus der Übersicht nehmen")} onclick={onHide}><Icon name="◌" size={14} /></button>{/if}
    <button class="end" title={t("Sitzung beenden")} aria-label={t("Sitzung beenden")} onclick={onEnd}><Icon name="✕" size={14} /></button>
  </div>
</div>

<style>
  .wrap { position: relative; min-width: 0; }
  .thumb { all: unset; box-sizing: border-box; cursor: pointer; display: grid; gap: 10px; width: 100%; padding: 12px;
    background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); transition: box-shadow .12s; }
  .thumb.waiting { box-shadow: var(--glow-waiting), var(--shadow-card); }
  .thumb:hover, .thumb:focus-visible, .sel .thumb { box-shadow: 0 0 0 1px var(--border-strong), var(--shadow-card); }
  .thumb.waiting:hover, .sel .thumb.waiting { box-shadow: var(--glow-waiting), 0 0 0 1px color-mix(in srgb, var(--orange) 60%, transparent), var(--shadow-card); }
  .top { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .top b { font-size: 13px; font-weight: 600; }
  .wave { color: var(--green); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--c); flex: none; }
  .dot.glow { box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 22%, transparent); }
  .term { height: 84px; padding: 7px 12px; box-sizing: border-box; border-radius: 10px; overflow: hidden; display: flex; flex-direction: column;
    justify-content: flex-end; background: var(--term-bg, var(--bg)); box-shadow: inset 0 0 0 1px var(--border); font-size: 11px; line-height: 14px; }
  .tl { display: block; white-space: pre; overflow: hidden; text-overflow: ellipsis; flex: none; }
  .term .skeleton { display: block; }
  .foot { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .space { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); white-space: nowrap; min-width: 0; overflow: hidden; }
  .space i { width: 3px; height: 11px; border-radius: 2px; flex: none; }
  .state { font-size: 12px; white-space: nowrap; flex: none; }
  .actions { position: absolute; top: 10px; right: 26px; display: flex; gap: 4px; opacity: 0; transition: opacity .12s; }
  .wrap:hover .actions, .actions:focus-within { opacity: 1; }
  .actions button { all: unset; cursor: pointer; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px;
    background: var(--elevated); box-shadow: inset 0 0 0 1px var(--border); color: var(--muted); }
  .actions button:hover { color: var(--fg); }
  .actions .end:hover { color: var(--red); }
</style>
