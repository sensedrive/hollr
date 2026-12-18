<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // The start tab „Inbox“ (next-start.html), Inbox and Übersicht in one calm list by priority:
  //   Braucht dich    – questions answered right here, Freigaben, agents that wait (the Inbox cards)
  //   Neu fertig      – unread results as prose rows, ✓ marks them seen
  //   Arbeitet gerade – one line per working session
  //   Ruhig           – folded; open, by space, newest first, a day's silence behind „Ältere“
  // Sandcastle runs and grills show in the first three with their mark, never in „Ruhig“ – but for a run's session
  // that outlived its run (`lingering`: herdr says working, it only waits on background jobs). The machine comes from
  // the sidebar's machine switcher („Alle“: machine pills on every row), the space from the header's filter.
  // ↑↓ (j/k) select, ↩ opens, 1–9 answer, ⌘↩ sends / allows, r answers in place, e marks seen, u unread,
  // t terminal, g git, x ends the session, esc closes.
  import { onMount } from "svelte";
  import { projectOf } from "$lib/dashboard";
  import { machineLabels, spaceHue } from "$lib/shellLabels";
  import { lang, t } from "$lib/i18n";
  import { dismiss, fetchInbox, inbox, inboxEntries, markUnread, type InboxEntry } from "$lib/inbox.svelte";
  import { liveRunning, liveTarget, startLiveAnywhere } from "$lib/liveStart.svelte";
  import { isHidden } from "$lib/hiddenSpaces.svelte";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { allPanes, app, dialogs, go, mySessions, refresh, type PaneRef } from "$lib/store.svelte";
  import type { FullSpace } from "./spaces/spaces";
  import { fetchContexts, fetchPorts, sessionCtx } from "./dashboard/context.svelte";
  import ContextMenu from "./dashboard/ContextMenu.svelte";
  import EndSessionDialog from "./dashboard/EndSessionDialog.svelte";
  import LimitsDialog from "./dashboard/LimitsDialog.svelte";
  import { ending, openSession, sessionMenu } from "./dashboard/sessionMenu.svelte";
  import { capGroups, refreshUsage } from "./dashboard/usage.svelte";
  import { refTitle, relTime, type MenuItem } from "./dashboard/util";
  import InboxCard from "./inbox/InboxCard.svelte";
  import Kbd from "./inbox/Kbd.svelte";
  import LimitChip from "./inbox/LimitChip.svelte";
  import QuietSection from "./inbox/QuietSection.svelte";
  import ResultRow from "./inbox/ResultRow.svelte";
  import SpaceFilter from "./inbox/SpaceFilter.svelte";
  import WorkRow from "./inbox/WorkRow.svelte";
  import { permissionOf } from "./inbox/parts";
  import { needsYou, quietGroups, sectionOf } from "./inbox/sections";
  import { inboxUi } from "./inbox/ui.svelte";

  type Entry = InboxEntry & { ref: PaneRef };

  let now = $state(Date.now());
  onMount(() => {
    const slow = setInterval(() => refreshUsage(), 120_000);
    // details of what the list shows (each pane throttled): only while the start tab shows
    const tick = () => {
      now = Date.now();
      fetchInbox();
      fetchContexts([...shown.map((e) => e.ref), ...working, ...(inboxUi.quietOpen ? quietRefs : [])]);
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

  /** a server whose tree came in: until one did (and one still loads), the list shows its loading state */
  const reachable = $derived(app.servers.filter((s) => app.loaded[s.id] && !app.errors[s.id]));
  const pending = $derived(app.servers.filter((s) => !app.loaded[s.id]));
  const loading = $derived(!reachable.length && pending.length > 0);
  /** every paired server failed: no „Alles erledigt“ – nothing is known */
  const offline = $derived(app.servers.length > 0 && !reachable.length && !pending.length);
  const scope = $derived(machineFilter());
  const scopeLabel = $derived(scope ? app.servers.find((s) => s.id === scope)?.label : undefined);
  /** loaded machines in view that don't answer: what waits there is unknown, so the calm banner can't say „Alles erledigt“ */
  const down = $derived(app.servers.filter((s) => (!scope || s.id === scope) && app.loaded[s.id] && !!app.errors[s.id]));
  const upLabels = $derived(reachable.filter((s) => !scope || s.id === scope).map((s) => s.label).join(", "));
  const downLabels = $derived(down.map((s) => s.label).join(", "));
  /** machine pills: several machines and the switcher on „Alle“ */
  const several = $derived(app.servers.length > 1 && !scope);
  const machineOf = (r: PaneRef) => (several ? r.server.label : undefined);
  const isPerm = (e: Entry) => e.kind === "ask" && !!permissionOf(e.options);

  /** "serverId|workspaceId" → a Sandcastle run's or a grill's space */
  const castles = $derived.by(() => {
    const m = new Map<string, "sandcastle" | "grill">();
    for (const s of app.servers)
      for (const sp of (app.spaces[s.id] ?? []) as FullSpace[])
        if (sp.origin === "sandcastle" || sp.origin === "grill") m.set(`${s.id}|${sp.id}`, sp.origin);
    return m;
  });
  const spaceKey = (r: PaneRef) => `${r.server.id}|${r.workspace.id}`;
  const castleOf = (r: PaneRef) => castles.get(spaceKey(r));
  const inScope = (r: PaneRef) => !scope || r.server.id === scope;
  const fits = (r: PaneRef) => inScope(r) && (!inboxUi.spaces.length || inboxUi.spaces.includes(spaceKey(r)));

  // ------------------------------------------------------------ the four sections

  const entries = $derived(inboxEntries().filter((e) => inScope(e.ref)));
  const shown = $derived(entries.filter((e) => fits(e.ref)));
  const needs = $derived(shown.filter((e) => needsYou(e.kind)));
  const fresh = $derived(shown.filter((e) => e.kind === "done" || e.kind === "error"));
  const mine = $derived(new Set(mySessions.ids));
  const entryOf = $derived(new Map(entries.map((e) => [e.id, e.kind])));
  /** every other session of the machine(s) in view, by its section (spaces taken off the list stay out) */
  const rest = $derived(
    allPanes().filter((r) => fits(r) && !isHidden(r)).map((r) => ({
      r,
      section: sectionOf({ status: r.pane.status, agent: r.pane.agent, entry: entryOf.get(r.id), castle: !!castleOf(r), mine: mine.has(r.id), lingering: !!r.pane.lingering }),
    })),
  );
  const working = $derived(rest.filter((x) => x.section === "working").map((x) => x.r).sort((a, b) => (a.pane.since ?? 0) - (b.pane.since ?? 0)));
  const quietRefs = $derived(rest.filter((x) => x.section === "quiet").map((x) => x.r));
  /** last activity: what the log says, else since when the pane is in its status – for a lingering session the
   *  run's end (its log and status keep moving while it waits, that is no work) */
  const atOf = (r: PaneRef) => r.pane.lingering?.runEnded ?? sessionCtx.changed[r.id] ?? r.pane.since ?? 0;
  const quiet = $derived(quietGroups(quietRefs, spaceKey, atOf, now));

  /** what the space filter can pick: every space with a session in view (with how many) */
  const spaceChoices = $derived.by(() => {
    const by = new Map<string, { label: string; count: number }>();
    for (const r of allPanes().filter((r) => inScope(r) && !isHidden(r))) {
      const k = spaceKey(r);
      by.set(k, { label: several ? `${r.workspace.label} · ${r.server.label}` : r.workspace.label, count: (by.get(k)?.count ?? 0) + 1 });
    }
    return [...by].map(([key, c]) => ({ key, ...c, color: spaceHue(c.label.split(" · ")[0]!) })).sort((a, b) => a.label.localeCompare(b.label));
  });

  /** the last answer given from here (this app, a few seconds): for „Zuletzt beantwortet“ */
  const lastAnswered = $derived.by(() => {
    const [key, at] = Object.entries(inbox.answered).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0] ?? [];
    const ref = key ? allPanes().find((r) => key.startsWith(`${r.id}@`)) : undefined;
    return ref && at ? { title: refTitle(ref), at } : undefined;
  });
  const quietCount = $derived(quietRefs.length);
  const list = (items: string[]) => new Intl.ListFormat(lang(), { type: "conjunction" }).format(items);
  const summary = $derived([
    ...(needs.length ? [] : [t("Nichts offen")]),
    ...(fresh.length ? [t(fresh.length === 1 ? "1 neu fertig" : "{n} neu fertig", { n: fresh.length })] : []),
    ...(working.length ? [t(working.length === 1 ? "1 arbeitet" : "{n} arbeiten", { n: working.length })] : []),
    ...(quietCount ? [t("{n} ruhig", { n: quietCount })] : []),
    ...(scopeLabel ? [t("auf {machine}", { machine: scopeLabel })] : []),
  ]);

  // ------------------------------------------------------------ selection, answer panel, menu

  let sel = $state<string | null>(null);
  let expanded = $state<string | null>(null);
  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  let showLimits = $state(false);
  let showKeys = $state(false);
  const cards: Record<string, InboxCard | undefined> = $state({});
  /** the keyboard's order: top to bottom as shown */
  const order = $derived([
    ...needs.map((e) => e.id), ...fresh.map((e) => e.id), ...working.map((r) => r.id),
    ...(inboxUi.quietOpen ? [...quiet.recent, ...(inboxUi.olderOpen ? quiet.older : [])].flatMap((g) => g.items.map((r) => r.id)) : []),
  ]);
  const selEntry = $derived(shown.find((e) => e.id === sel));
  const selRef = $derived(selEntry?.ref ?? (sel ? allPanes().find((r) => r.id === sel) : undefined));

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
  function refMenu(ev: MouseEvent, r: PaneRef) {
    sel = r.id;
    const first: MenuItem[] = r.pane.status === "done" ? [{ label: t("Als ungelesen markieren"), icon: "●", action: () => markUnread(r.server.id, [r.pane.pane]) }] : [];
    menu = { x: ev.clientX, y: ev.clientY, items: sessionMenu(r, first) };
  }

  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || menu || showLimits || ending.ref || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el?.matches?.("input, textarea, select") || el?.isContentEditable || document.querySelector("dialog[open], .modal")) return;
    const k = e.key;
    if (e.metaKey || e.ctrlKey) {
      // ⌘↩: the open answer, else allow the selected (or first) permission prompt
      if (k !== "Enter") return;
      const target = selEntry && (expanded === selEntry.id || isPerm(selEntry)) ? selEntry : needs.find(isPerm);
      if (!target) return;
      e.preventDefault();
      return cards[target.id]?.send();
    }
    if (k === "?") return void ((showKeys = !showKeys), e.preventDefault());
    if (k === "ArrowDown" || k === "ArrowUp" || k === "j" || k === "k") {
      if (!order.length) return;
      e.preventDefault();
      const down = k === "ArrowDown" || k === "j";
      const i = sel ? order.indexOf(sel) : -1;
      const next = i === -1 ? (down ? 0 : order.length - 1) : Math.min(order.length - 1, Math.max(0, i + (down ? 1 : -1)));
      return select(order[next]!);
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
      const target = selEntry?.kind === "ask" ? selEntry : needs.find((x) => x.kind === "ask" && !!x.options?.length);
      if (target && cards[target.id]?.key(n)) e.preventDefault();
      return;
    }
    const r = selRef;
    if (!r) return;
    const s = selEntry;
    // a focused button handles ↩ itself
    if (k === "Enter" && !el?.matches?.("button, a")) return void (e.preventDefault(), openSession(r));
    const actions: Record<string, (() => void) | undefined> = {
      r: s && (s.kind === "ask" || s.kind === "waiting") ? () => (expanded = s.id) : undefined,
      e: s ? () => dismiss(s) : undefined,
      u: (s && (s.kind === "done" || s.kind === "error")) || r.pane.status === "done" ? () => markUnread(r.server.id, [r.pane.pane]) : undefined,
      t: () => openSession(r, "terminal"),
      g: () => openSession(r, "git"),
      x: () => (ending.ref = r),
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
    ["x", "Sitzung beenden"],
    ["esc", "Schließen"],
  ];
</script>

<svelte:window onkeydown={onKey} />

{#snippet cap(label: string, n: number, color: string, gap: boolean)}
  <div class="cap" class:gap><i style:background={color}></i><span class="label">{label}</span><span class="num">{n}</span></div>
{/snippet}

<div class="page start">
  <div class="col">
    <header class="head">
      <div class="titles">
        <h1>{t("Inbox")}</h1>
        <div class="sub">
          {#if loading}
            {t("Lade Sitzungen von {machines} …", { machines: list(app.servers.map((s) => s.label)) })}
          {:else}
            {#if needs.length}<span class="wait">{t(needs.length === 1 ? "1 braucht dich" : "{n} brauchen dich", { n: needs.length })}</span>{/if}
            {summary.map((s, i) => (i || needs.length ? ` · ${s}` : s)).join("")}
          {/if}
        </div>
      </div>
      <div class="tools">
        {#if spaceChoices.length > 1 || inboxUi.spaces.length}<SpaceFilter spaces={spaceChoices} />{/if}
        {#if capGroups().length}<LimitChip onOpen={() => (showLimits = true)} />{/if}
        <button class="btn ghost icon" class:on={showKeys} title="{t('Tastenkürzel')} (?)" aria-label={t("Tastenkürzel")} onclick={() => (showKeys = !showKeys)}>
          <Icon name="help" size={16} /></button>
      </div>
    </header>

    {#if showKeys}
      <div class="keys">{#each KEYS as [key, what]}<span><Kbd k={key} /> {t(what)}</span>{/each}</div>
    {/if}

    {#if loading}
      <div class="connect">
        <div class="ctitle"><span class="spin"></span>{t(app.servers.length === 1 ? "Verbinde mit 1 Maschine …" : "Verbinde mit {n} Maschinen …", { n: app.servers.length })}</div>
        {#each app.servers as s, i (s.id)}
          {@const n = allPanes(s.id).length}
          <div class="mrow"><span class="av">{machineLabels(app.servers.map((x) => x.label))[i]}</span><span class="grow ellipsis">{s.label}</span>
            {#if app.errors[s.id]}<span class="err ellipsis" title={app.errors[s.id]}>{t("nicht erreichbar")}</span>
            {:else if app.loaded[s.id]}<span class="ok">{t(n === 1 ? "verbunden · 1 Sitzung" : "verbunden · {n} Sitzungen", { n })}</span>
            {:else}<span class="dim">{t("verbindet …")}</span>{/if}</div>
        {/each}
      </div>
      {@render cap(t("Braucht dich"), 0, "var(--orange)", true)}
      <div class="group">{#each [0, 1, 2] as i (i)}<div class="skrow"><span class="skeleton" style="width:22px;height:22px;border-radius:7px"></span>
        <span class="grow sk2"><span class="skeleton" style="width:40%;height:12px"></span><span class="skeleton" style="width:75%;height:11px"></span></span></div>{/each}</div>
    {:else if offline && !entries.length}
      <div class="empty">
        <div class="halo"><Icon name="offline" size={30} /></div>
        <h2>{t("Keine Verbindung")}</h2>
        <p>{t(app.servers.length === 1 ? "{machines} ist nicht erreichbar." : "{machines} sind nicht erreichbar.", { machines: list(app.servers.map((s) => s.label)) })}</p>
        <div class="cta"><button class="btn" onclick={() => refresh()}><Icon name="reload" size={15} /> {t("Erneut versuchen")}</button></div>
      </div>
    {:else}
      {#if needs.length}
        <div class="cap gap"><i style:background="var(--orange)"></i><span class="label">{t("Braucht dich")}</span><span class="num">{needs.length}</span>
          <span class="grow"></span>
          {#if needs.some((e) => e.kind === "ask" && !isPerm(e) && !!e.options?.length)}<span class="note"><Kbd k="1" /> <Kbd k="2" /> {t("antworten")}</span>
          {:else if needs.some(isPerm)}<span class="note"><Kbd k="⌘⏎" /> {t("freigeben")}</span>{/if}</div>
        <div class="cards">
          {#each needs as e, i (e.id)}
            <InboxCard bind:this={cards[e.id]} entry={e} ctx={sessionCtx.byId[e.id]} {several} {now} glow={i === 0} castle={castleOf(e.ref)}
              project={projectOf(e.ref.server.id, e.ref.workspace, e.ref.pane.cwd, app.spaces[e.ref.server.id], sessionCtx.byId[e.id])}
              selected={sel === e.id} expanded={expanded === e.id} folded={!!expanded && expanded !== e.id}
              onSelect={() => select(e.id, false)} onExpand={(open) => { sel = e.id; expanded = open ? e.id : null; }}
              onMenu={(ev) => entryMenu(ev, e)} />
          {/each}
        </div>
      {:else if !fresh.length}
        <div class="calm" class:partial={down.length > 0}>
          <span class="ok-halo"><Icon name={down.length ? "offline" : "check"} size={20} /></span>
          <div class="grow">
            {#if down.length}
              <b>{upLabels ? t("Nichts offen auf {machines}", { machines: upLabels }) : t("Keine Verbindung")}</b>
              <div class="muted">{t(down.length === 1 ? "{machines} ist nicht erreichbar." : "{machines} sind nicht erreichbar.", { machines: downLabels })}</div>
            {:else}
              <b>{t("Alles erledigt")}</b>
              <div class="muted">{t("Kein Agent wartet auf dich.")}{#if lastAnswered} {t("Zuletzt beantwortet:")} <b>{lastAnswered.title}</b> {relTime(lastAnswered.at)}.{/if}</div>
            {/if}
          </div>
          {#if !app.servers.length}
            <button class="btn primary" onclick={() => (dialogs.pair = true)}>{t("Server koppeln")}</button>
          {:else}
            <button class="btn" disabled={!liveTarget() || liveRunning()} onclick={() => void startLiveAnywhere()}><Icon name="mic" size={15} /> {t("Live starten")}</button>
            <button class="btn primary" onclick={() => (dialogs.newSession = scope ? { server: scope } : {})}><Icon name="plus" size={15} /> {t("Neue Sitzung")}</button>
          {/if}
        </div>
      {/if}

      {#if fresh.length}
        <div class="cap gap"><i style:background="var(--accent)"></i><span class="label">{t("Neu fertig")}</span><span class="num">{fresh.length}</span>
          <span class="grow"></span>
          <button class="link" title={t("Alle Ergebnisse als gesehen markieren")} onclick={() => fresh.forEach(dismiss)}><Icon name="check" size={13} /> {t("Alle als gesehen")}</button></div>
        <div class="group">
          {#each fresh as e (e.id)}
            <ResultRow entry={e} ctx={sessionCtx.byId[e.id]} machine={machineOf(e.ref)} castle={castleOf(e.ref)} {now}
              selected={sel === e.id} onSelect={() => select(e.id, false)} onMenu={(ev) => entryMenu(ev, e)} />
          {/each}
        </div>
      {/if}

      {#if working.length}
        <div class="cap gap"><i style:background="var(--purple)"></i><span class="label">{t("Arbeitet gerade")}</span><span class="num">{working.length}</span>
          <span class="grow"></span><button class="link" onclick={() => go({ view: "agents" })}>{t("Alle Sitzungen")} →</button></div>
        <div class="group">
          {#each working as r (r.id)}
            <WorkRow ref={r} ctx={sessionCtx.byId[r.id]} machine={machineOf(r)} castle={castleOf(r)} {now}
              selected={sel === r.id} onSelect={() => select(r.id, false)} onMenu={(ev) => refMenu(ev, r)} />
          {/each}
        </div>
      {/if}

      {#if quietCount}
        <QuietSection recent={quiet.recent} older={quiet.older} bind:open={inboxUi.quietOpen} bind:olderOpen={inboxUi.olderOpen} {several} {now}
          ctxOf={(r) => sessionCtx.byId[r.id]} {atOf} {sel} onSelect={(id) => select(id, false)} onMenu={refMenu} />
      {/if}

      {#if inboxUi.spaces.length}
        <div class="hidden">
          <Icon name="filter" size={15} />
          <span class="grow">{t("Gefiltert:")} {spaceChoices.filter((c) => inboxUi.spaces.includes(c.key)).map((c) => c.label).join(", ")}</span>
          <button class="link accent" onclick={() => (inboxUi.spaces = [])}>{t("Alle zeigen")}</button>
        </div>
      {/if}
    {/if}
  </div>
</div>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => (menu = null)} />
{/if}
<EndSessionDialog />
{#if showLimits}
  <LimitsDialog onClose={() => (showLimits = false)} />
{/if}

<style>
  .start { padding: 12px 28px 40px; }
  .col { max-width: 880px; margin: 0 auto; }
  .head { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; }
  .titles { flex: 1 0 auto; min-width: 0; }
  .head h1 { margin: 0; font-size: var(--text-display, 34px); line-height: 1.1; letter-spacing: -0.6px; font-weight: 650; }
  .sub { margin-top: 6px; font-size: 13px; color: var(--muted); white-space: nowrap; }
  .wait { color: var(--orange); font-weight: 500; }
  .tools { display: flex; align-items: center; gap: 8px; }
  .btn.icon { width: 32px; padding: 0; }
  .btn.on { color: var(--accent); }
  .keys { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 12px; color: var(--muted); margin: 14px 0 0; }
  .keys span { display: inline-flex; align-items: center; gap: 6px; }

  .cap { display: flex; align-items: center; gap: 7px; margin: 0 0 10px; color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; }
  .cap.gap { margin-top: 26px; }
  .cap i { width: 6px; height: 6px; border-radius: 50%; flex: none; }
  .cap .label { color: var(--muted); }
  .cap .num { font: 500 11px var(--mono); letter-spacing: 0; }
  .note { display: inline-flex; align-items: center; gap: 4px; text-transform: none; letter-spacing: 0; font-weight: 500; }
  .link { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; text-transform: none; letter-spacing: 0; font-weight: 500; font-size: 11px; color: var(--muted); }
  .link:hover, .link:focus-visible { color: var(--fg); }
  .link.accent { font-size: 13px; color: var(--accent); }
  .cards { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .hidden { display: flex; align-items: center; gap: 10px; margin-top: 26px; padding: 12px 14px; border-radius: var(--r-row, 12px); color: var(--muted); font-size: 13px;
    box-shadow: inset 0 0 0 1px var(--border); }

  /* nothing needs you */
  .calm { display: flex; align-items: center; gap: 14px; margin-top: 24px; padding: 16px 18px; border-radius: var(--r-lg, 16px);
    background: color-mix(in srgb, var(--green) 6%, var(--card)); box-shadow: var(--shadow-card); }
  .calm > .grow > b { font-size: 15px; font-weight: 600; }
  .calm .muted { font-size: 13px; margin-top: 2px; }
  .calm .muted b { color: var(--fg); font-weight: 600; }
  .ok-halo { width: 40px; height: 40px; border-radius: 50%; display: inline-grid; place-items: center; flex: none; color: var(--green);
    background: color-mix(in srgb, var(--green) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--green) 35%, transparent); }
  .partial .ok-halo { color: var(--orange); background: color-mix(in srgb, var(--orange) 14%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orange) 35%, transparent); }

  /* loading */
  .connect { margin-top: 24px; padding: 14px 16px; border-radius: var(--r-lg, 16px); background: var(--card); box-shadow: var(--shadow-card); }
  .ctitle { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--wash); border-top-color: var(--accent); box-sizing: border-box;
    flex: none; animation: spin .9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .mrow { display: flex; align-items: center; gap: 10px; height: 36px; font-size: 13px; font-weight: 500; }
  .av { width: 24px; height: 24px; border-radius: 50%; background: var(--raised); font-size: 10px; font-weight: 650; display: inline-grid; place-items: center; flex: none; }
  .mrow > span:last-child { font-size: 12px; font-weight: 400; white-space: nowrap; }
  .ok { color: var(--green); }
  .err { color: var(--red); max-width: 50%; }
  .skrow { display: flex; gap: 10px; align-items: center; padding: 12px 14px; }
  .skrow .skeleton { display: block; }
  .sk2 { display: grid; gap: 6px; }

  /* offline */
  .empty { text-align: center; padding-top: 48px; }
  .halo { width: 72px; height: 72px; margin: 0 auto; border-radius: 50%; display: grid; place-items: center; color: var(--red);
    background: color-mix(in srgb, var(--red) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--red) 35%, transparent); }
  .empty h2 { margin: 18px 0 6px; font-size: var(--text-heading, 24px); font-weight: 650; letter-spacing: -0.3px; }
  .empty p { margin: 0; font-size: 14px; color: var(--muted); }
  .cta { display: flex; justify-content: center; gap: 8px; margin-top: 20px; }
</style>
