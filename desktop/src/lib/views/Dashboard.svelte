<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Übersicht (next-inbox-2.html): the machines (online, CPU / RAM / disk, who works or waits), the spaces with
  // their sessions' live dots, the usage limits as rings, then every running session as a live terminal thumbnail
  // (Raster) or by project (Liste: Zuletzt / Arbeitet / Neu). What waits for you lives in the Inbox.
  // j/k or arrows + ↩ and single keys (t g b r x ?) switch fast.
  import { onMount } from "svelte";
  import type { Server, Workspace } from "$lib/api";
  import { projectOf, portsIn } from "$lib/dashboard";
  import { t } from "$lib/i18n";
  import { isHidden, hiddenSpaces } from "$lib/hiddenSpaces.svelte";
  import { fetchInbox } from "$lib/inbox.svelte";
  import { spaceHue } from "$lib/shellLabels";
  import { allPanes, app, dialogs, go, mySessions, refresh, type PaneRef } from "$lib/store.svelte";
  import BrowserDialog from "./dashboard/BrowserDialog.svelte";
  import ContextMenu from "./dashboard/ContextMenu.svelte";
  import EndSessionDialog from "./dashboard/EndSessionDialog.svelte";
  import LimitRings from "./dashboard/LimitRings.svelte";
  import LimitsDialog from "./dashboard/LimitsDialog.svelte";
  import MachineCard from "./dashboard/MachineCard.svelte";
  import ProjectCard from "./dashboard/ProjectCard.svelte";
  import SessionCard from "./dashboard/SessionCard.svelte";
  import { fetchContexts, fetchPorts, sessionCtx, type WorkRow } from "./dashboard/context.svelte";
  import { refreshMachines } from "./dashboard/machines.svelte";
  import { ending, openSession, portsOf, sessionMenu } from "./dashboard/sessionMenu.svelte";
  import { capGroups, refreshUsage } from "./dashboard/usage.svelte";
  import { arrowNav, statusColor, statusRank, type MenuItem } from "./dashboard/util";
  import Kbd from "./inbox/Kbd.svelte";

  let now = $state(Date.now());

  onMount(() => {
    const slow = setInterval(() => refreshUsage(), 120_000);
    // what each session does, web ports and machine numbers: only while the Übersicht shows (each throttled)
    const tick = () => {
      now = Date.now();
      fetchContexts(listMode && filter === "recent" ? recentRows.map((w) => w.ref) : workRefs);
      fetchInbox();
      fetchPorts(app.servers.map((s) => s.id));
      refreshMachines(app.servers.map((s) => s.id));
    };
    tick();
    const fast = setInterval(tick, 2500);
    return () => {
      clearInterval(slow);
      clearInterval(fast);
    };
  });
  // load as soon as the paired servers are known (on app start they come in after mount)
  $effect(() => {
    if (app.servers.length) refreshUsage();
  });

  /** a server's tree came in (an unreachable one counts as loaded too, but shows nothing) */
  const anyLoaded = $derived(app.servers.some((s) => app.loaded[s.id] && !app.errors[s.id]) || app.servers.every((s) => app.loaded[s.id]));
  const several = $derived(app.servers.length > 1);

  // ------------------------------------------------------------ machine filter (Alle / workr / …)

  let machine = $state<string | null>(null);
  $effect(() => {
    if (machine && !app.servers.some((s) => s.id === machine)) machine = null;
  });
  const onMachine = (r: PaneRef) => !machine || r.server.id === machine;

  // ------------------------------------------------------------ sessions

  const mineSet = $derived(new Set(mySessions.ids));
  /** what's going on: sessions you opened here plus every agent that works, waits or just finished – not from
   *  spaces taken off the list (unless the agent waits for you) */
  const workRefs = $derived(
    allPanes()
      .filter((r) => onMachine(r) && !isHidden(r) && (mineSet.has(r.id) || (!!r.pane.agent && ["working", "blocked", "done"].includes(r.pane.status))))
      .sort((a, b) => statusRank(a) - statusRank(b) || (b.pane.since ?? 0) - (a.pane.since ?? 0)),
  );
  const rowOf = (r: PaneRef): WorkRow => {
    const ctx = sessionCtx.byId[r.id];
    const project = projectOf(r.server.id, r.workspace, r.pane.cwd, app.spaces[r.server.id], ctx);
    return { ref: r, project, ctx, changed: sessionCtx.changed[r.id], ports: portsIn(project.root, sessionCtx.ports[r.server.id]) };
  };

  // Liste: by project, filtered (Zuletzt = every agent, newest report first / Arbeitet / Neu)
  let listMode = $state(false);
  let filter = $state<"recent" | "busy" | "new">("busy");
  const FILTERS: [typeof filter, string][] = [["recent", "Zuletzt"], ["busy", "Arbeitet"], ["new", "Neu"]];
  const projects = $derived.by(() => {
    const byKey = new Map<string, WorkRow[]>();
    for (const r of workRefs) {
      const row = rowOf(r);
      byKey.set(row.project.key, [...(byKey.get(row.project.key) ?? []), row]);
    }
    const order = (w: WorkRow) => statusRank(w.ref);
    return [...byKey.values()]
      .map((rows) => rows.sort((a, b) => order(a) - order(b) || (b.changed ?? 0) - (a.changed ?? 0)))
      .sort((a, b) => order(a[0]!) - order(b[0]!) || (b[0]!.changed ?? 0) - (a[0]!.changed ?? 0));
  });
  const recentRows = $derived(
    allPanes()
      .filter((r) => onMachine(r) && !isHidden(r) && (!!r.pane.agent || mineSet.has(r.id)))
      .map(rowOf)
      .sort((a, b) => (b.ref.pane.since ?? 0) - (a.ref.pane.since ?? 0)),
  );
  const shownProjects = $derived(
    filter === "recent"
      ? []
      : projects.map((rows) => rows.filter((w) => (filter === "new" ? w.ref.pane.status === "done"
        : w.ref.pane.status === "working" || w.ref.pane.status === "blocked"))).filter((rows) => rows.length > 0),
  );

  // ------------------------------------------------------------ spaces strip

  /** the spaces strip: one chip per space name – the same repo on two machines is one chip (with both counted) */
  const spaces = $derived.by(() => {
    const byLabel = new Map<string, { label: string; at: { server: Server; ws: Workspace }[]; panes: number; dots: string[] }>();
    for (const server of app.servers.filter((s) => !machine || s.id === machine))
      for (const ws of app.trees[server.id] ?? []) {
        if (hiddenSpaces.has(server.id, ws.id)) continue;
        const panes = ws.tabs.flatMap((tab) => tab.panes);
        const g = byLabel.get(ws.label) ?? { label: ws.label, at: [], panes: 0, dots: [] };
        g.at.push({ server, ws });
        g.panes += panes.length;
        g.dots.push(...panes.filter((p) => p.agent).map((p) => p.status));
        byLabel.set(ws.label, g);
      }
    return [...byLabel.values()];
  });
  const spaceCount = $derived(spaces.reduce((n, s) => n + s.at.length, 0));
  const sessionCount = $derived(spaces.reduce((n, s) => n + s.panes, 0));
  const machineCount = $derived(machine ? 1 : app.servers.length);

  // ------------------------------------------------------------ actions

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  let limits = $state<"limits" | "history" | null>(null);
  let showBrowser = $state(false);
  let showKeys = $state(false);
  let reloading = $state(false);

  const cardMenu = (e: MouseEvent, r: PaneRef) => (menu = { x: e.clientX, y: e.clientY, items: sessionMenu(r) });

  async function reload() {
    reloading = true;
    await Promise.all([refresh(), refreshUsage(true)]);
    reloading = false;
  }

  // ------------------------------------------------------------ keyboard: j/k ↩ t g b r x ?

  /** the selected session ("serverId|pane") */
  let sel = $state<string | null>(null);
  const navIds = $derived(listMode ? (filter === "recent" ? recentRows : shownProjects.flat()).map((w) => w.ref.id) : workRefs.map((r) => r.id));
  const selRef = $derived(sel ? allPanes().find((r) => r.id === sel) : undefined);

  function select(id: string) {
    sel = id;
    const el = document.querySelector<HTMLElement>(`[data-fid="${CSS.escape(`s:${id}`)}"], [data-fid="${CSS.escape(`w:${id}`)}"]`);
    el?.scrollIntoView({ block: "nearest" });
    (el?.matches("button") ? el : el?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
  }

  function onKey(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || menu || ending.ref || limits || showBrowser) return;
    const el = e.target as HTMLElement | null;
    if (el?.matches?.("input, textarea, select") || el?.isContentEditable || document.querySelector("dialog[open], .modal")) return;
    const k = e.key;
    if (k === "?") return void ((showKeys = !showKeys), e.preventDefault());
    if (k === "j" || k === "k") {
      if (!navIds.length) return;
      e.preventDefault();
      const i = sel ? navIds.indexOf(sel) : -1;
      const next = i === -1 ? (k === "j" ? 0 : navIds.length - 1) : Math.min(navIds.length - 1, Math.max(0, i + (k === "j" ? 1 : -1)));
      return select(navIds[next]!);
    }
    if (k === "Escape" && sel) return void ((sel = null), (document.activeElement as HTMLElement | null)?.blur());
    const r = selRef;
    if (!r) return;
    // a focused button handles ↩ itself
    if (k === "Enter" && !el?.matches?.("button, a")) return void (e.preventDefault(), openSession(r));
    const actions: Record<string, () => void> = {
      t: () => openSession(r, "terminal"),
      g: () => openSession(r, "git"),
      b: () => {
        const port = portsOf(r)[0];
        openSession(r, "browser", port ? `http://localhost:${port.port}` : undefined);
      },
      r: () => openSession(r),
      x: () => (ending.ref = r),
    };
    const action = actions[k];
    if (action) {
      e.preventDefault();
      action();
    }
  }

  const KEYS: [string, string][] = [
    ["j / k", "Nächster / vorheriger Eintrag"],
    ["↩", "Chat öffnen"],
    ["t", "Terminal öffnen"],
    ["g", "Git & Dateien"],
    ["b", "Browser (Port des Projekts)"],
    ["x", "Sitzung beenden"],
    ["esc", "Auswahl aufheben"],
  ];
</script>

<svelte:window onkeydown={onKey} />

<div class="page dash">
  <header class="head">
    <div class="titles">
      <h1>{t("Übersicht")}</h1>
      <div class="sub">
        {t(machineCount === 1 ? "1 Maschine" : "{n} Maschinen", { n: machineCount })} ·
        {t(spaceCount === 1 ? "1 Space" : "{n} Spaces", { n: spaceCount })} ·
        {t(sessionCount === 1 ? "1 Sitzung" : "{n} Sitzungen", { n: sessionCount })}
      </div>
    </div>
    <button class="btn ghost icon" disabled={reloading} onclick={reload} title={t("Aktualisieren")} aria-label={t("Aktualisieren")}>
      <Icon name="reload" size={16} spin={reloading} /></button>
    <button class="btn ghost icon" disabled={!app.servers.length} onclick={() => (showBrowser = true)} title={t("Browser")} aria-label={t("Browser")}>
      <Icon name="globe" size={16} /></button>
    <button class="btn ghost icon" class:on={showKeys} onclick={() => (showKeys = !showKeys)} title="{t('Tastenkürzel')} (?)" aria-label={t("Tastenkürzel")}>
      <Icon name="help" size={16} /></button>
    {#if several}
      <div class="seg" role="radiogroup" aria-label={t("Maschine")}>
        <button role="radio" aria-checked={!machine} class:on={!machine} onclick={() => (machine = null)}>{t("Alle")}</button>
        {#each app.servers as s (s.id)}
          <button role="radio" aria-checked={machine === s.id} class:on={machine === s.id} onclick={() => (machine = s.id)}>{s.label}</button>
        {/each}
      </div>
    {/if}
    <button class="btn primary" disabled={!app.servers.length} onclick={() => (dialogs.newSession = machine ? { server: machine } : {})}>
      <Icon name="plus" size={15} /> {t("Neue Sitzung")}</button>
  </header>

  {#if showKeys}
    <div class="keys">{#each KEYS as [key, what]}<span><Kbd k={key} /> {t(what)}</span>{/each}</div>
  {/if}

  <div class="top">
    <div class="left">
      <div class="machines">
        {#each app.servers.filter((s) => !machine || s.id === machine) as s (s.id)}
          <MachineCard server={s} selected={machine === s.id} />
        {:else}
          <div class="mempty">
            <span class="muted">{t("Kein Server gekoppelt")}</span>
            <button class="btn primary small" onclick={() => (dialogs.pair = true)}>{t("Server koppeln")}</button>
          </div>
        {/each}
      </div>
      <div class="spaces">
        <span class="dim"><Icon name="layers" size={16} /></span>
        <button class="slabel" onclick={() => go({ view: "spaces" })}>{t("Spaces")}</button>
        <span class="chips">
          {#each spaces as s (s.label)}
            <button class="chip" title={s.at.map((a) => (several ? `${a.ws.label} · ${a.server.label}` : a.ws.label)).join("\n")}
              onclick={() => (s.at.length === 1 ? go({ view: "space", server: s.at[0]!.server.id, ws: s.at[0]!.ws.id }) : go({ view: "spaces" }))}>
              <i class="hue" style:background={spaceHue(s.label)}></i>{s.label}
              {#if s.at.length > 1}<span class="n">×{s.at.length}</span>{/if}
              {#if s.dots.length}<span class="dots">{#each s.dots.slice(0, 5) as st, i (i)}<i style:background={statusColor(st)} class:live={st === "working" || st === "blocked"}></i>{/each}</span>{/if}
              <span class="n">{s.panes}</span>
            </button>
          {:else}
            <span class="dim small">{anyLoaded ? t("Noch kein Space") : t("Lädt …")}</span>
          {/each}
        </span>
        <button class="btn ghost small" disabled={!app.servers.length} onclick={() => (dialogs.newSpace = machine ? { server: machine } : {})}>
          <Icon name="plus" size={14} /> {t("Neuer Space")}</button>
      </div>
    </div>
    {#if capGroups().length}
      <LimitRings onOpen={() => (limits = "limits")} onHistory={() => (limits = "history")} />
    {/if}
  </div>

  <div class="cap">
    <span>{t("Live")} · {t(workRefs.length === 1 ? "1 Sitzung" : "{n} Sitzungen", { n: workRefs.length })}</span>
    <span class="views">
      {#if listMode}
        {#each FILTERS as [v, label] (v)}<button class:on={filter === v} onclick={() => (filter = v)}>{t(label)}</button>{/each}
        <span class="sep"></span>
      {/if}
      <button class:on={!listMode} onclick={() => (listMode = false)}>{t("Raster")}</button> ·
      <button class:on={listMode} onclick={() => (listMode = true)}>{t("Liste")}</button>
    </span>
  </div>

  {#if !anyLoaded && app.servers.length}
    <div class="grid">
      {#each [0, 1, 2] as _}<div class="skeleton" style="height:160px; border-radius:16px"></div>{/each}
    </div>
  {:else if listMode}
    <div class="list" use:arrowNav>
      {#if filter === "recent"}
        {#if recentRows.length}
          <ProjectCard flat rows={recentRows} {several} {now} selectedId={sel ?? undefined}
            onOpen={openSession} onSelect={(r) => (sel = r.id)} onMenu={cardMenu} />
        {:else}<div class="quiet">{t("Nichts mit diesem Filter.")}</div>{/if}
      {:else}
        {#each shownProjects as rows (rows[0]!.project.key)}
          <ProjectCard name={rows[0]!.project.name} server={several ? rows[0]!.ref.server.label : undefined} {rows} {now}
            selectedId={sel ?? undefined} onOpen={openSession} onSelect={(r) => (sel = r.id)} onMenu={cardMenu} />
        {:else}
          <div class="quiet">{t("Nichts mit diesem Filter.")}</div>
        {/each}
      {/if}
    </div>
  {:else if workRefs.length}
    <div class="grid" use:arrowNav>
      {#each workRefs as r (r.id)}
        <SessionCard ref={r} {several} {now} selected={sel === r.id} onOpen={() => openSession(r)} onSelect={() => (sel = r.id)}
          onMenu={(e) => cardMenu(e, r)} onHide={mineSet.has(r.id) ? () => mySessions.remove(r.id) : undefined} onEnd={() => (ending.ref = r)} />
      {/each}
    </div>
  {:else}
    <div class="empty">
      <div class="muted">{t("Gerade läuft nichts. Starte eine Sitzung oder öffne eine aus „Alle Agents“ – Sitzungen, die du in Hollr öffnest, erscheinen hier mit ihrem Terminal.")}</div>
      <div class="row-buttons">
        <button class="btn primary" disabled={!app.servers.length} onclick={() => (dialogs.newSession = {})}><Icon name="plus" size={15} /> {t("Neue Sitzung")}</button>
        <button class="btn" onclick={() => go({ view: "agents" })}>{t("Alle Agents")}</button>
      </div>
    </div>
  {/if}
</div>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => (menu = null)} />
{/if}
<EndSessionDialog />
{#if limits}
  <LimitsDialog history={limits === "history"} onClose={() => (limits = null)} />
{/if}
{#if showBrowser}
  <BrowserDialog onClose={() => (showBrowser = false)} />
{/if}

<style>
  .dash { padding: 16px 28px 28px; }
  .head { display: flex; align-items: flex-end; gap: 8px; margin: 0 0 18px; flex-wrap: wrap; }
  .titles { flex: 1; min-width: 220px; }
  .head h1 { margin: 0; font-size: var(--text-display, 34px); line-height: 1.1; letter-spacing: -0.6px; font-weight: 650; }
  .sub { margin-top: 6px; font-size: 13px; color: var(--muted); white-space: nowrap; }
  .btn.icon { width: 32px; padding: 0; }
  .btn.on { color: var(--accent); }
  .seg { display: inline-flex; align-items: center; gap: 2px; height: 30px; padding: 0 2px; border-radius: 99px; background: var(--raised); flex: none; margin-left: 4px; }
  .seg button { all: unset; cursor: pointer; display: inline-flex; align-items: center; height: 26px; padding: 0 11px; border-radius: 99px;
    font-size: 12px; font-weight: 500; color: var(--muted); white-space: nowrap; }
  .seg button.on { background: var(--elevated); box-shadow: var(--shadow-card); color: var(--fg); }
  .seg button:focus-visible { outline: 2px solid var(--accent); }
  .keys { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 12px; color: var(--muted); margin: -6px 0 16px; }
  .keys span { display: inline-flex; align-items: center; gap: 6px; }

  .top { display: flex; gap: 14px; align-items: stretch; }
  .left { flex: 1; min-width: 0; display: grid; gap: 14px; align-content: start; }
  .machines { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; min-width: 0; }
  /* narrow: limits under the machines (side by side), the machine switch on its own row under the title */
  @media (max-width: 1200px) {
    .top { flex-direction: column; }
    .top { --usage-w: 100%; }
    .seg { order: 10; margin-left: 0; }
  }
  .mempty { flex: 1; display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: var(--r-lg, 16px); background: var(--card); box-shadow: var(--shadow-card); }
  .spaces { display: flex; gap: 10px; align-items: center; padding: 12px 16px; border-radius: var(--r-lg, 16px); background: var(--card); box-shadow: var(--shadow-card); min-width: 0; }
  .slabel { all: unset; cursor: pointer; font-size: 13px; font-weight: 600; }
  .slabel:hover { color: var(--accent); }
  .chips { flex: 1; min-width: 0; display: flex; gap: 8px; flex-wrap: wrap; }
  .chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px; border-radius: 99px;
    background: var(--raised); font-size: 13px; white-space: nowrap; }
  .chip:hover, .chip:focus-visible { box-shadow: inset 0 0 0 1px var(--border-strong); }
  .hue { width: 3px; height: 12px; border-radius: 2px; }
  .dots { display: inline-flex; gap: 3px; }
  .dots i { width: 6px; height: 6px; border-radius: 50%; }
  .dots i.live { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .45; } }
  .n { color: var(--dim); font-size: 11px; }

  .cap { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 18px 0 10px; color: var(--dim); font-size: 11px;
    font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase; }
  .views { display: inline-flex; align-items: center; gap: 4px; text-transform: none; letter-spacing: 0; font-weight: 500; }
  .views button { all: unset; cursor: pointer; color: var(--dim); }
  .views button.on, .views button:hover { color: var(--fg); }
  .views .sep { width: 1px; height: 12px; background: var(--border); margin: 0 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
  .list { display: grid; gap: 12px; }
  .quiet { font-size: 13px; color: var(--dim); padding: 8px 2px; }
  .empty { display: grid; gap: 12px; padding: 18px; max-width: 640px; border-radius: var(--r-lg, 16px); background: var(--card); box-shadow: var(--shadow-card); }
  .row-buttons { display: flex; gap: 8px; }
</style>
