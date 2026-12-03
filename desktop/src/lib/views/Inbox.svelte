<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Inbox (next-inbox.html): what waits for you – questions answered right here, permission prompts, agents that
  // wait – then fresh results and errors; on the right what runs, the limits. ↑↓ (j/k) select, ↩ opens, 1–9 answer,
  // ⌘↩ sends / allows, r answers in place, e marks seen, u unread, esc closes.
  import { onMount } from "svelte";
  import { projectOf } from "$lib/dashboard";
  import { machineInitials, spaceHue } from "$lib/shellLabels";
  import { lang, t } from "$lib/i18n";
  import { dismiss, fetchInbox, inbox, inboxEntries, markUnread, type InboxEntry } from "$lib/inbox.svelte";
  import { liveRunning, liveTarget, startLiveAnywhere } from "$lib/liveStart.svelte";
  import { isHidden } from "$lib/hiddenSpaces.svelte";
  import { allPanes, app, dialogs, go, refresh, type PaneRef } from "$lib/store.svelte";
  import { fetchContexts, fetchPorts, sessionCtx } from "./dashboard/context.svelte";
  import ContextMenu from "./dashboard/ContextMenu.svelte";
  import EndSessionDialog from "./dashboard/EndSessionDialog.svelte";
  import LimitsDialog from "./dashboard/LimitsDialog.svelte";
  import { openSession, sessionMenu } from "./dashboard/sessionMenu.svelte";
  import { capGroups, refreshUsage } from "./dashboard/usage.svelte";
  import { agentName, refTitle, relTime, type MenuItem } from "./dashboard/util";
  import FilterBar from "./inbox/FilterBar.svelte";
  import InboxCard from "./inbox/InboxCard.svelte";
  import Kbd from "./inbox/Kbd.svelte";
  import LimitBars from "./inbox/LimitBars.svelte";
  import RunningList from "./inbox/RunningList.svelte";
  import { permissionOf } from "./inbox/parts";
  import { inboxFiltered, inboxUi, resetInboxFilter, type InboxKindFilter } from "./inbox/ui.svelte";

  type Entry = InboxEntry & { ref: PaneRef };

  let now = $state(Date.now());
  onMount(() => {
    const slow = setInterval(() => refreshUsage(), 120_000);
    // details of the entries and what the running agents do: only while the Inbox shows (each pane throttled)
    const tick = () => {
      now = Date.now();
      fetchInbox();
      fetchContexts([...entries.map((e) => e.ref), ...running.map((w) => w.ref)]);
      fetchPorts(app.servers.map((s) => s.id));
    };
    tick();
    const fast = setInterval(tick, 2500);
    return () => {
      clearInterval(slow);
      clearInterval(fast);
    };
  });
  $effect(() => {
    if (app.servers.length) refreshUsage();
  });

  const entries = $derived(inboxEntries());
  /** a server whose tree came in: until one did (and one still loads), the Inbox shows its loading state */
  const reachable = $derived(app.servers.filter((s) => app.loaded[s.id] && !app.errors[s.id]));
  const pending = $derived(app.servers.filter((s) => !app.loaded[s.id]));
  const loading = $derived(!reachable.length && pending.length > 0);
  /** every paired server failed: no „Alles erledigt“ – nothing is known */
  const offline = $derived(app.servers.length > 0 && !reachable.length && !pending.length);
  const several = $derived(app.servers.length > 1);
  const isPerm = (e: Entry) => e.kind === "ask" && !!permissionOf(e.options);

  // ------------------------------------------------------------ filter

  const KINDS: [InboxKindFilter, string][] = [["all", "Alle"], ["questions", "Fragen"], ["permissions", "Freigaben"], ["results", "Ergebnisse"]];
  const kindFits = (e: Entry) =>
    inboxUi.kind === "all" ? true
    : inboxUi.kind === "results" ? e.kind === "done" || e.kind === "error"
    : inboxUi.kind === "permissions" ? isPerm(e)
    : (e.kind === "ask" || e.kind === "waiting") && !isPerm(e);
  const fits = (e: Entry) =>
    kindFits(e)
    && (!inboxUi.machines.length || inboxUi.machines.includes(e.ref.server.id))
    && (!inboxUi.spaces.length || inboxUi.spaces.includes(`${e.ref.server.id}|${e.ref.workspace.id}`))
    && (!inboxUi.agents.length || inboxUi.agents.includes(e.ref.pane.agent ?? ""));
  const shown = $derived(entries.filter(fits));
  const waiting = $derived(shown.filter((e) => e.kind === "ask" || e.kind === "waiting"));
  const fresh = $derived(shown.filter((e) => e.kind === "done" || e.kind === "error"));
  const order = $derived([...waiting, ...fresh]);

  /** what the filter can pick: every machine, space and agent kind that has an entry (with how many) */
  const choices = $derived.by(() => {
    const tally = <T,>(key: (e: Entry) => string, make: (e: Entry, key: string) => T) => {
      const by = new Map<string, { e: Entry; n: number }>();
      for (const e of entries) {
        const k = key(e);
        by.set(k, { e, n: (by.get(k)?.n ?? 0) + 1 });
      }
      return [...by].map(([k, { e, n }]) => ({ ...make(e, k), key: k, count: n }));
    };
    return {
      machines: app.servers.map((s) => ({ key: s.id, label: s.label, count: entries.filter((e) => e.ref.server.id === s.id).length })),
      spaces: tally((e) => `${e.ref.server.id}|${e.ref.workspace.id}`, (e) => ({
        label: several ? `${e.ref.workspace.label} · ${e.ref.server.label}` : e.ref.workspace.label, color: spaceHue(e.ref.workspace.label),
      })),
      agents: tally((e) => e.ref.pane.agent ?? "", (e) => ({ label: agentName(e.ref.pane) })),
    };
  });

  // ------------------------------------------------------------ running, limits

  const running = $derived(
    allPanes()
      .filter((r) => !isHidden(r) && r.pane.status === "working")
      .sort((a, b) => (a.pane.since ?? 0) - (b.pane.since ?? 0))
      .map((ref) => ({ ref, ctx: sessionCtx.byId[ref.id] })),
  );
  /** the summary line: what waits for you, the new results (unfiltered) */
  const sum = $derived({
    waiting: entries.filter((e) => e.kind === "ask" || e.kind === "waiting").length,
    results: entries.filter((e) => e.kind === "done" || e.kind === "error").length,
  });
  const hasLimits = $derived(capGroups().length > 0);

  /** the last answer given from here (this app, a few seconds): for „Zuletzt beantwortet“ */
  const lastAnswered = $derived.by(() => {
    const [key, at] = Object.entries(inbox.answered).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0] ?? [];
    const ref = key ? allPanes().find((r) => key.startsWith(`${r.id}@`)) : undefined;
    return ref && at ? { title: refTitle(ref), at } : undefined;
  });

  const list = (items: string[]) => new Intl.ListFormat(lang(), { type: "conjunction" }).format(items);

  // ------------------------------------------------------------ selection, answer panel, menu

  let sel = $state<string | null>(null);
  let expanded = $state<string | null>(null);
  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  let showLimits = $state(false);
  let showKeys = $state(false);
  const cards: Record<string, InboxCard | undefined> = $state({});
  const selEntry = $derived(order.find((e) => e.id === sel));

  function select(id: string, scroll = true) {
    sel = id;
    if (expanded && expanded !== id) expanded = null;
    if (scroll) document.querySelector(`[data-fid="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function entryMenu(ev: MouseEvent, e: Entry) {
    const first: MenuItem[] = [{ label: t("Als gesehen markieren"), icon: "✓", action: () => dismiss(e) }];
    if (e.kind === "done" || e.kind === "error")
      first.push({ label: t("Als ungelesen markieren"), icon: "●", action: () => markUnread(e.ref.server.id, [e.ref.pane.pane]) });
    if (e.kind === "ask" || e.kind === "waiting") first.unshift({ label: t("Hier antworten"), icon: "✎", action: () => ((sel = e.id), (expanded = e.id)) });
    menu = { x: ev.clientX, y: ev.clientY, items: sessionMenu(e.ref, first) };
  }
  const runMenu = (ev: MouseEvent, r: PaneRef) => (menu = { x: ev.clientX, y: ev.clientY, items: sessionMenu(r) });

  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || menu || showLimits || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.matches?.("input, textarea, select") || el?.isContentEditable || document.querySelector("dialog[open], .modal")) return;
    const k = e.key;
    if (e.metaKey || e.ctrlKey) {
      // ⌘↩: the open answer, else allow the selected (or first) permission prompt
      if (k !== "Enter") return;
      const target = selEntry && (expanded === selEntry.id || isPerm(selEntry)) ? selEntry : waiting.find(isPerm);
      if (!target) return;
      e.preventDefault();
      return cards[target.id]?.send();
    }
    if (k === "?") return void ((showKeys = !showKeys), e.preventDefault());
    if (k === "ArrowDown" || k === "ArrowUp" || k === "j" || k === "k") {
      if (!order.length) return;
      e.preventDefault();
      const down = k === "ArrowDown" || k === "j";
      const i = sel ? order.findIndex((x) => x.id === sel) : -1;
      const next = i === -1 ? (down ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, i + (down ? 1 : -1)));
      return select(order[next]!.id);
    }
    if (k === "Escape") {
      if (expanded) expanded = null;
      else if (sel) sel = null;
      else return;
      return e.preventDefault();
    }
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && n <= 9) {
      // the selected question, else the first one that takes a number
      const target = selEntry?.kind === "ask" ? selEntry : waiting.find((x) => x.kind === "ask" && !!x.options?.length);
      if (target && cards[target.id]?.key(n)) e.preventDefault();
      return;
    }
    const s = selEntry;
    if (!s) return;
    // a focused button handles ↩ itself
    if (k === "Enter" && !el?.matches?.("button, a")) return void (e.preventDefault(), openSession(s.ref));
    const actions: Record<string, (() => void) | undefined> = {
      r: s.kind === "ask" || s.kind === "waiting" ? () => (expanded = s.id) : undefined,
      e: () => dismiss(s),
      u: s.kind === "done" || s.kind === "error" ? () => markUnread(s.ref.server.id, [s.ref.pane.pane]) : undefined,
      t: () => openSession(s.ref, "terminal"),
      g: () => openSession(s.ref, "git"),
    };
    const action = actions[k];
    if (action) {
      e.preventDefault();
      action();
    }
  }

  const KEYS: [string, string][] = [
    ["↑ ↓", "Nächster / vorheriger Eintrag"],
    ["↩", "Chat öffnen"],
    ["1 – 9", "Option der Frage wählen"],
    ["⌘↩", "Senden / Freigeben"],
    ["r", "Hier antworten"],
    ["e", "Als gesehen markieren"],
    ["u", "Als ungelesen markieren"],
    ["t", "Terminal öffnen"],
    ["g", "Git & Dateien"],
    ["esc", "Schließen"],
  ];
</script>

<svelte:window onkeydown={onKey} />

{#snippet card(e: Entry, glow: boolean)}
  <InboxCard bind:this={cards[e.id]} entry={e} ctx={sessionCtx.byId[e.id]} {several} {now} {glow}
    project={projectOf(e.ref.server.id, e.ref.workspace, e.ref.pane.cwd, app.spaces[e.ref.server.id], sessionCtx.byId[e.id])}
    selected={sel === e.id} expanded={expanded === e.id} folded={!!expanded && expanded !== e.id}
    onSelect={() => select(e.id, false)} onExpand={(open) => { sel = e.id; expanded = open ? e.id : null; }}
    onMenu={(ev) => entryMenu(ev, e)} />
{/snippet}

<div class="page inbox">
  <header class="head">
    <div class="titles">
      <h1>{t("Inbox")}</h1>
      <div class="sub">
        {#if loading}
          {t("Lade Sitzungen von {machines} …", { machines: list(app.servers.map((s) => s.label)) })}
        {:else if inboxFiltered() && entries.length}
          {t("Gefiltert:")} <b>{t("{n} von {total}", { n: shown.length, total: entries.length })}</b>
        {:else if !entries.length}
          {[t("Nichts offen"), ...(offline ? [] : [t(running.length === 1 ? "1 läuft" : "{n} laufen", { n: running.length })])].join(" · ")}
        {:else}
          {#if sum.waiting}<span class="wait">{t(sum.waiting === 1 ? "1 wartet auf dich" : "{n} warten auf dich", { n: sum.waiting })}</span>{/if}
          {[
            ...(sum.results ? [t(sum.results === 1 ? "1 neues Ergebnis" : "{n} neue Ergebnisse", { n: sum.results })] : []),
            ...(running.length ? [t(running.length === 1 ? "1 läuft" : "{n} laufen", { n: running.length })] : []),
          ].map((s, i) => (i || sum.waiting ? ` · ${s}` : s)).join("")}
        {/if}
      </div>
    </div>
    <div class="seg" role="radiogroup" aria-label={t("Filter")}>
      {#each KINDS as [v, label] (v)}
        <button role="radio" aria-checked={inboxUi.kind === v} class:on={inboxUi.kind === v} onclick={() => (inboxUi.kind = v)}>{t(label)}</button>
      {/each}
    </div>
    {#if fresh.length}
      <button class="btn ghost icon" title={t("Alle Ergebnisse als gesehen markieren")} aria-label={t("Alle Ergebnisse als gesehen markieren")}
        onclick={() => fresh.forEach(dismiss)}><Icon name="check" size={16} /></button>
    {/if}
    <button class="btn ghost icon" class:on={showKeys} title="{t('Tastenkürzel')} (?)" aria-label={t("Tastenkürzel")} onclick={() => (showKeys = !showKeys)}>?</button>
  </header>

  {#if inboxUi.filterOpen}
    <FilterBar machines={choices.machines} spaces={choices.spaces} agents={choices.agents} />
  {/if}

  {#if showKeys}
    <div class="keys">{#each KEYS as [key, what]}<span><Kbd k={key} /> {t(what)}</span>{/each}</div>
  {/if}

  {#if loading}
    <div class="cols">
      <div class="main">
        <div class="cap">{t("Wartet auf dich")}</div>
        {#each [true, false] as shine}{@render skelCard(shine)}{/each}
        <div class="cap gap">{t("Neu")}</div>
        {@render skelCard(false)}
      </div>
      <aside class="rail">
        <div class="connect">
          <div class="ctitle"><span class="spin"></span>{t(app.servers.length === 1 ? "Verbinde mit 1 Maschine …" : "Verbinde mit {n} Maschinen …", { n: app.servers.length })}</div>
          {#each app.servers as s (s.id)}
            {@const n = allPanes(s.id).length}
            <div class="mrow"><span class="av">{machineInitials(s.label)}</span><span class="grow ellipsis">{s.label}</span>
              {#if app.errors[s.id]}<span class="err ellipsis" title={app.errors[s.id]}>{t("nicht erreichbar")}</span>
              {:else if app.loaded[s.id]}<span class="ok">{t(n === 1 ? "verbunden · 1 Sitzung" : "verbunden · {n} Sitzungen", { n })}</span>
              {:else}<span class="dim">{t("verbindet …")}</span>{/if}</div>
          {/each}
        </div>
        <div>
          <div class="cap">{t("Läuft gerade")}</div>
          {#each [0, 1, 2] as _}<div class="srow"><span class="skeleton" style="width:22px;height:22px;border-radius:7px"></span>
            <span class="grow sk2"><span class="skeleton" style="width:70%;height:11px"></span><span class="skeleton" style="width:45%;height:10px"></span></span></div>{/each}
        </div>
      </aside>
    </div>
  {:else if offline && !entries.length}
    <div class="empty">
      <div class="halo bad"><span><Icon name="offline" size={36} /></span></div>
      <h2>{t("Keine Verbindung")}</h2>
      <p>{t(app.servers.length === 1 ? "{machines} ist nicht erreichbar." : "{machines} sind nicht erreichbar.", { machines: list(app.servers.map((s) => s.label)) })}</p>
      <div class="cta"><button class="btn" onclick={() => refresh()}><Icon name="reload" size={15} /> {t("Erneut versuchen")}</button></div>
    </div>
  {:else if !entries.length}
    <div class="empty">
      <div class="halo"><span><Icon name="check" size={40} /></span></div>
      <h2>{t("Alles erledigt")}</h2>
      <p>{t("Kein Agent wartet auf dich.")}{#if lastAnswered} {t("Zuletzt beantwortet:")} <b>{lastAnswered.title}</b> {relTime(lastAnswered.at)}.{/if}</p>
      <div class="cta">
        <button class="btn primary" disabled={!app.servers.length} onclick={() => (dialogs.newSession = {})}><Icon name="plus" size={15} /> {t("Neue Sitzung")}</button>
        {#if !app.servers.length}<button class="btn" onclick={() => (dialogs.pair = true)}>{t("Server koppeln")}</button>
        {:else}<button class="btn" disabled={!liveTarget() || liveRunning()} onclick={() => void startLiveAnywhere()}><Icon name="mic" size={15} /> {t("Live starten")}</button>{/if}
      </div>
      {#if running.length}
        <div class="below">
          <div class="cap"><span>{t("Läuft gerade")} · {running.length}</span><span class="note">{t("Ich melde mich, wenn jemand fragt")}</span></div>
          <RunningList rows={running} {now} {several} onMenu={runMenu} />
        </div>
      {/if}
    </div>
  {:else}
    <div class="cols">
      <div class="main">
        {#if waiting.length}
          <div class="cap"><span>{t("Wartet auf dich")} · {waiting.length}</span>
            {#if waiting.some((e) => e.options?.length)}<span class="note"><Kbd k="1" /> <Kbd k="2" /> {t("antworten")}</span>{/if}</div>
          {#each waiting as e, i (e.id)}{@render card(e, i === 0)}{/each}
        {/if}
        {#if fresh.length}
          <div class="cap" class:gap={waiting.length > 0}><span>{t("Neu")} · {fresh.length}</span></div>
          {#each fresh as e (e.id)}{@render card(e, false)}{/each}
        {/if}
        {#if shown.length < entries.length}
          <div class="hidden">
            <Icon name="eye" size={15} />
            <span class="grow">{t(entries.length - shown.length === 1 ? "1 weiterer Eintrag passt nicht zum Filter." : "{n} weitere Einträge passen nicht zum Filter.", { n: entries.length - shown.length })}</span>
            <button class="link" onclick={resetInboxFilter}>{t("Alle zeigen")}</button>
          </div>
        {/if}
      </div>
      <aside class="rail">
        <div>
          <div class="cap"><span>{t("Läuft gerade")} · {running.length}</span>
            <button class="link" onclick={() => go({ view: "agents" })}>{t("Alle Sitzungen")}</button></div>
          {#if running.length}
            <RunningList rows={running} {now} {several} onMenu={runMenu} />
          {:else}
            <div class="quiet">{t("Gerade arbeitet kein Agent.")}</div>
          {/if}
        </div>
        {#if hasLimits}
          <div>
            <div class="cap"><span>{t("Limits")}</span><button class="link" onclick={() => (showLimits = true)}>{t("Nutzung")} →</button></div>
            <LimitBars onOpen={() => (showLimits = true)} />
          </div>
        {/if}
      </aside>
    </div>
  {/if}
</div>

{#snippet skelCard(shine: boolean)}
  <div class="skc" class:shine>
    <div class="skh"><span class="skeleton" style="width:24px;height:24px;border-radius:8px"></span><span class="skeleton" style="width:160px;height:14px"></span>
      <span class="skeleton" style="width:70px;height:12px"></span><span class="grow"></span><span class="skeleton" style="width:54px;height:12px"></span></div>
    <div class="skb"><span class="skeleton" style="width:92%;height:12px"></span><span class="skeleton" style="width:64%;height:12px"></span>
      <span class="skr"><span class="skeleton" style="width:150px;height:32px;border-radius:10px"></span><span class="skeleton" style="width:150px;height:32px;border-radius:10px"></span></span></div>
  </div>
{/snippet}

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => (menu = null)} />
{/if}
<EndSessionDialog />
{#if showLimits}
  <LimitsDialog onClose={() => (showLimits = false)} />
{/if}

<style>
  .inbox { padding: 16px 28px 28px; }
  .head { display: flex; align-items: flex-end; gap: 8px; margin: 0 0 18px; }
  .titles { flex: 1; min-width: 0; }
  .head h1 { margin: 0; font-size: var(--text-display, 34px); line-height: 1.1; letter-spacing: -0.6px; font-weight: 650; }
  .sub { margin-top: 6px; font-size: 13px; color: var(--muted); }
  .sub b { color: var(--fg); font-weight: 600; }
  .wait { color: var(--orange); font-weight: 500; }
  .seg { display: inline-flex; align-items: center; gap: 2px; height: 30px; padding: 0 2px; border-radius: 99px; background: var(--raised); flex: none; }
  .seg button { all: unset; cursor: pointer; display: inline-flex; align-items: center; height: 26px; padding: 0 11px; border-radius: 99px;
    font-size: 12px; font-weight: 500; color: var(--muted); white-space: nowrap; }
  .seg button.on { background: var(--elevated); box-shadow: var(--shadow-card); color: var(--fg); }
  .seg button:focus-visible { outline: 2px solid var(--accent); }
  .btn.icon { width: 32px; padding: 0; }
  .btn.on { color: var(--accent); }
  .keys { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 12px; color: var(--muted); margin: -6px 0 16px; }
  .keys span { display: inline-flex; align-items: center; gap: 6px; }

  .cols { display: flex; gap: 32px; align-items: flex-start; }
  .main { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 12px; }
  .rail { width: clamp(248px, 30%, 312px); flex: none; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 26px; }
  @media (max-width: 980px) { .cols { flex-direction: column; } .rail { width: 100%; } }
  .cap { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 -2px; color: var(--dim); font-size: 11px; font-weight: 600;
    letter-spacing: 0.6px; text-transform: uppercase; }
  .rail .cap { margin-bottom: 10px; }
  .cap.gap { margin-top: 12px; }
  .note { display: inline-flex; align-items: center; gap: 4px; text-transform: none; letter-spacing: 0; font-weight: 500; }
  .link { all: unset; cursor: pointer; text-transform: none; letter-spacing: 0; font-weight: 500; font-size: 11px; color: var(--muted); }
  .link:hover, .link:focus-visible { color: var(--fg); }
  .hidden .link { font-size: 13px; color: var(--accent); }
  .quiet { font-size: 12px; color: var(--dim); }
  .hidden { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: var(--r-row, 12px); color: var(--muted); font-size: 13px;
    box-shadow: inset 0 0 0 1px var(--border); }

  /* loading */
  .skc { padding: 16px 18px; border-radius: var(--r-lg, 16px); background: var(--card); box-shadow: var(--shadow-card); }
  .skc.shine { background: linear-gradient(100deg, var(--card) 30%, color-mix(in srgb, var(--fg) 5%, var(--card)) 50%, var(--card) 70%); }
  .skh { display: flex; gap: 10px; align-items: center; }
  .skb { padding-left: 34px; margin-top: 14px; display: grid; gap: 9px; }
  .skr { display: flex; gap: 8px; margin-top: 6px; }
  .skc .skeleton, .srow .skeleton { display: block; }
  .connect { padding: 14px 16px; border-radius: var(--r-lg, 16px); background: var(--card); box-shadow: var(--shadow-card); }
  .ctitle { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--wash); border-top-color: var(--accent); box-sizing: border-box;
    flex: none; animation: spin .9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .mrow { display: flex; align-items: center; gap: 10px; height: 36px; font-size: 13px; font-weight: 500; }
  .av { width: 24px; height: 24px; border-radius: 50%; background: var(--raised); font-size: 10px; font-weight: 650; display: inline-grid; place-items: center; flex: none; }
  .mrow > span:last-child { font-size: 12px; font-weight: 400; white-space: nowrap; }
  .ok { color: var(--green); }
  .err { color: var(--red); max-width: 50%; }
  .srow { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
  .sk2 { display: grid; gap: 6px; }

  /* empty */
  .empty { text-align: center; padding-top: 40px; }
  .halo { --c: var(--green); position: relative; width: 132px; height: 132px; margin: 0 auto;
    background: radial-gradient(circle, color-mix(in srgb, var(--c) 22%, transparent), transparent 70%); border-radius: 50%; }
  .halo.bad { --c: var(--red); }
  .halo span { position: absolute; inset: 26px; border-radius: 50%; display: grid; place-items: center; color: var(--c);
    background: color-mix(in srgb, var(--c) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 35%, transparent); }
  .empty h2 { margin: 18px 0 6px; font-size: var(--text-heading, 24px); font-weight: 650; letter-spacing: -0.3px; }
  .empty p { margin: 0; font-size: 14px; color: var(--muted); }
  .empty p b { color: var(--fg); font-weight: 600; }
  .cta { display: flex; justify-content: center; gap: 8px; margin-top: 20px; }
  .below { width: min(560px, 100%); margin: 44px auto 0; text-align: left; }
  .below .cap { margin-bottom: 10px; }
</style>
