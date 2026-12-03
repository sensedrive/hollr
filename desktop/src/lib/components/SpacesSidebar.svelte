<script lang="ts">
  import { alertAsk } from "$lib/ask.svelte";
  // The machine's spaces in the sidebar (Hollr Next): a color bar per space, its name, one dot per busy session;
  // repos with their worktrees nested below (foldable), plain workspaces standalone; spaces and worktrees reorder
  // by dragging (kept on the server, so the phone shows the same order). The space you are in lists its sessions
  // below it (agent badge, title, status dot).
  // A click jumps straight into the session that needs you most; ✕ closes the space in herdr (tabs and agents end).
  // „Verstecken“ (− , drag onto „Versteckt“) takes it off the list on every device – the server keeps it; „Versteckt“
  // at the bottom shows them without bringing them back. 〰 shows where a live call runs. A space whose
  // folder is gone (a worktree removed outside herdr) says so and offers closing.
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import { statusLabel, t } from "$lib/i18n";
  import Icon from "./git/Icon.svelte";
  import AgentBadge from "./AgentBadge.svelte";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import { allPanes, app, dialogs, findPane, go, lastTabRoute, nav, pollSpaces, refresh, refreshSpaces } from "$lib/store.svelte";
  import ContextMenu from "$lib/views/dashboard/ContextMenu.svelte";
  import { statusRank, type MenuItem } from "$lib/views/dashboard/util";
  import { ejectSpace, groupSpaces, space, type FullSpace } from "$lib/views/spaces/spaces";
  import { pendingSpaces } from "$lib/views/spaces/pending.svelte";
  import { HOLLR_SECTIONS, hollrEntries, type HollrEntry, type HollrSection } from "$lib/views/spaces/hollrGroups";
  import CloseSpaceDialog from "$lib/views/spaces/CloseSpaceDialog.svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import OpenWorktree from "./OpenWorktree.svelte";
  import LiveMark from "./LiveMark.svelte";
  import { hiddenSpaces } from "$lib/hiddenSpaces.svelte";
  import { sortable } from "$lib/sortable";
  import { dotStatus, markUnread, resultSeen } from "$lib/inbox.svelte";
  import { currentServer } from "$lib/currentServer.svelte";
  import { shared, showError } from "$lib/shared.svelte";
  import { staleEntries } from "$lib/sharedState";
  import { orderAfterMove } from "$lib/tabOrder";

  /** the Spaces / Chats switch, shown in the caption */
  let { modeToggle }: { modeToggle?: Snippet } = $props();

  const FOLDED = "hollr.sidebar.folded";
  const loadSet = (key: string) => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      return new Set<string>();
    }
  };
  let folded = $state(loadSet(FOLDED));
  /** dragged order within one repo group (server's shared doc); unknown ids stay at the end, then by label */
  function sortTrees(server: string, repo: string, trees: FullSpace[]) {
    const rank = new Map((shared.of(server).worktreeOrder[repo] ?? []).map((id, i) => [id, i]));
    return [...trees].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999) || a.label.localeCompare(b.label));
  }
  /** every space group the server lists – hidden spaces too: what is saved after a drag starts from these, so a
   *  space taken off the list (or not shown for any other reason) keeps its place in the order */
  const allGroups = (server: string) => groupSpaces((app.spaces[server] ?? []) as FullSpace[]);
  /** saves a repo group's order after a drag – and drops the orders of repos that are gone */
  function moveTree(server: string, id: string, before: string | null) {
    const group = allGroups(server).find((g) => g.spaces.slice(1).some((s) => s.id === id));
    if (!group) return;
    const repo = group.spaces[0]!.id;
    const trees = group.spaces.slice(1).sort((a, b) => a.label.localeCompare(b.label)).map((s) => s.id);
    const alive = new Set((app.spaces[server] ?? []).map((s) => s.id));
    shared
      .update(server, (doc) => [
        { path: ["worktreeOrder", repo], value: orderAfterMove(trees, doc.worktreeOrder[repo], id, before) },
        ...staleEntries("worktreeOrder", doc.worktreeOrder, alive),
      ])
      .catch(showError);
  }
  /** groups in the dragged order (server's shared doc); ones never dragged keep the server's order behind them */
  function sortGroups<G extends { spaces: FullSpace[] }>(server: string, groups: G[]): G[] {
    const rank = new Map(shared.of(server).spaceOrder.map((id, i) => [id, i]));
    return groups
      .map((g, i) => ({ g, i }))
      .sort((a, b) => (rank.get(a.g.spaces[0]!.id) ?? 1e6 + a.i) - (rank.get(b.g.spaces[0]!.id) ?? 1e6 + b.i))
      .map(({ g }) => g);
  }
  function reorderGroups(server: string, id: string, before: string | null) {
    // a worktree whose repo space is hidden heads its own group in the list, but among all spaces it sits in the
    // repo's group – it is still a group to place
    const shown = sections.find((s) => s.server.id === server)?.groups.map((g) => g.spaces[0]!.id) ?? [];
    const all = [...new Set([...allGroups(server).map((g) => g.spaces[0]!.id), ...shown])];
    if (!all.includes(id)) return;
    shared.update(server, (doc) => [{ path: ["spaceOrder"], value: orderAfterMove(all, doc.spaceOrder, id, before) }]).catch(showError);
  }

  const persist = (key: string, set: Set<string>) => {
    try {
      localStorage.setItem(key, JSON.stringify([...set]));
    } catch {}
  };
  function toggle(set: Set<string>, key: string, id: string, on: boolean) {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    persist(key, next);
    return next;
  }

  onMount(() => {
    // pushed changes refresh spaces right away (listenFeeds, incl. the server's git watch); this is the safety
    // net (a server without a live feed, a change the watch missed)
    const timer = setInterval(pollSpaces, 10_000);
    return () => clearInterval(timer);
  });

  /** the space's sessions, the one that needs you first */
  const panesOf = (server: string, ws: string) =>
    allPanes(server).filter((r) => r.workspace.id === ws).sort((a, b) => statusRank(a) - statusRank(b));
  /** the space's sessions in their tab order (the list below the space you are in) */
  const sessionsOf = (server: string, ws: string) => allPanes(server).filter((r) => r.workspace.id === ws);
  /** one dot per session that is working, waiting for you or has a new result */
  const busyDots = (server: string, ws: string) =>
    sessionsOf(server, ws).map((r) => dotStatus(server, r.pane)).filter((s) => s === "working" || s === "blocked" || s === "done").slice(0, 5);

  /** live status from the sessions (fresher than the space list), else what the server reported */
  function statusOf(server: string, sp: FullSpace): string {
    const panes = panesOf(server, sp.id);
    for (const s of ["blocked", "working", "done", "idle"])
      if (panes.some((r) => dotStatus(server, r.pane) === s)) return s;
    const reported = sp.status ?? "unknown";
    if (reported === "done" && panes.length && panes.every((r) => r.pane.status !== "done" || resultSeen(server, r.pane))) return "idle";
    return reported;
  }

  // only the current remote (the server tabs above switch it)
  const sections = $derived(
    app.servers.filter((s) => s.id === currentServer()).map((s) => {
      const spaces = (app.spaces[s.id] ?? []) as FullSpace[];
      // hidden ones (also off the dashboard) live in the „Versteckt“ list below until they need you; the ones Hollr
      // opened for a Sandcastle run or a grill get their own list („Sandcastle & Grills“), the chats workspace is the
      // sidebar's „Chats“ mode (ChatList)
      const visible = spaces.filter((sp) => (!sp.hidden || statusOf(s.id, sp) === "blocked") && !sp.origin);
      return { server: s, loaded: app.spaces[s.id] !== undefined, groups: sortGroups(s.id, groupSpaces(visible)) };
    }),
  );

  /** drop a worktree in front of `before` (null: end of its own repo group) */
  function reorder(id: string, before: string | null) {
    for (const sec of sections) moveTree(sec.server.id, id, before);
  }

  const currentWs = $derived.by(() => {
    const r = nav.route;
    if (r.view === "space") return `${r.server}|${r.ws}`;
    if (r.view === "agent") {
      const ref = allPanes(r.server).find((p) => p.pane.pane === r.pane);
      return ref ? `${r.server}|${ref.workspace.id}` : "";
    }
    return "";
  });
  /** the space's own page is open (its row is selected, not one of its sessions) */
  const spacePage = $derived(nav.route.view === "space" ? `${nav.route.server}|${nav.route.ws}` : "");
  const currentPane = $derived(nav.route.view === "agent" ? nav.route.pane : "");

  // one click waits a moment, so a double click can open the space itself instead
  let clickTimer: ReturnType<typeof setTimeout> | undefined;
  function onRowClick(server: string, sp: FullSpace) {
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => open(server, sp), 220);
  }
  function onRowDblClick(server: string, sp: FullSpace) {
    clearTimeout(clickTimer);
    go({ view: "space", server, ws: sp.id });
  }

  /** back to the tab selected there last; a space never visited opens the session that needs you first */
  function open(server: string, sp: FullSpace) {
    if (sp.missing) return go({ view: "space", server, ws: sp.id });
    const last = lastTabRoute(server, sp.id);
    if (last) return go(last);
    const first = panesOf(server, sp.id)[0];
    if (first) go({ view: "agent", server, pane: first.pane.pane });
    else go({ view: "space", server, ws: sp.id });
  }

  // ---- a space whose folder is gone: closed from here (the dialog lists what goes with it)
  let closing = $state<{ server: string; space: FullSpace } | null>(null);

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  /** `extra`: items of the entry the space stands for (a run's worktree, the run's PR) */
  function rowMenu(e: MouseEvent, server: string, sp: FullSpace, extra: MenuItem[] = []) {
    e.preventDefault();
    const spaces = (app.spaces[server] ?? []) as FullSpace[];
    const main = sp.isWorktree ? spaces.find((s) => !s.isWorktree && !!s.repo && s.repo === sp.repo) : sp;
    const trees = main ? spaces.filter((s) => s.isWorktree && !!s.repo && s.repo === main.repo) : [];
    const fkey = main ? `${server}|${main.id}` : "";
    menu = {
      x: e.clientX, y: e.clientY,
      items: [
        ...(sp.missing ? [{ label: t("Ordner fehlt – schließen …"), icon: "✕", danger: true, action: () => (closing = { server, space: sp }) }] : []),
        // open and work
        ...(sp.missing ? [] : [{ label: t("Neues Terminal hier"), icon: "＋", action: () => (dialogs.newSession = { server, ws: sp.id }) }]),
        { label: t("Space öffnen"), icon: "❒", action: () => go({ view: "space", server, ws: sp.id }) },
        ...(sp.pr ? [{ label: t("Pull Request #{n} öffnen", { n: sp.pr.n }), icon: "pr", action: () => openPr(sp.pr!.url) }] : []),
        ...extra,
        ...(repoOf(server, sp) ? [{ label: t("Neuer Worktree …"), icon: "⑂", action: () => { const hit = repoOf(server, sp)!; wt = { x: e.clientX, y: e.clientY, server, ws: hit.ws, base: hit.base, label: sp.label }; branch = ""; wtErr = ""; } }] : []),
        ...(sp.git && !sp.missing && main ? [{ label: t("Worktree öffnen …"), icon: "❒", action: () => (picker = { server, ws: main.id }) }] : []),
        // view
        { sep: true, label: t("Umbenennen …"), icon: "✎", action: () => { ren = { x: e.clientX, y: e.clientY, server, ws: sp.id }; name = sp.label; renErr = ""; } },
        ...(trees.length && !sp.isWorktree ? [{ label: folded.has(fkey) ? t("Worktrees zeigen") : t("Worktrees einklappen"), icon: folded.has(fkey) ? "▸" : "▾", action: () => (folded = toggle(folded, FOLDED, fkey, !folded.has(fkey))) }] : []),
        ...(panesOf(server, sp.id).length ? [{ label: t("Als ungelesen markieren"), icon: "●", action: () => markUnread(server, panesOf(server, sp.id).map((r) => r.pane.pane)) }] : []),
        { label: t("Space verstecken"), hint: t("läuft weiter, unten unter „Versteckt“"), icon: "◌", action: () => void hideSpace(server, sp.id) },
        // end (red)
        ...(sp.missing ? [] : [{
          sep: true, danger: true, icon: "⏹",
          label: !sp.isWorktree && groupOf(server, sp).length ? t("Space und Worktrees beenden ({n})", { n: groupOf(server, sp).length }) : t("Space beenden"),
          hint: t("Tabs und Agenten enden, Dateien und Branch bleiben"),
          action: () => void ejectFromList(server, sp),
        }]),
        ...(sp.isWorktree && !sp.missing ? [{ label: t("Worktree löschen …"), icon: "trash", danger: true, action: () => (closing = { server, space: sp }) }] : []),
      ],
    };
  }
  /** worktree spaces that end together with a repo's main space (herdr's group) */
  function groupOf(server: string, sp: FullSpace): FullSpace[] {
    if (sp.isWorktree || !sp.repo) return [];
    return ((app.spaces[server] ?? []) as FullSpace[]).filter((s) => s.isWorktree && s.repo === sp.repo);
  }
  /** herdr's one step: branch name, Enter. A worktree branches off its own branch, from the repo's main space. */
  function repoOf(server: string, sp: FullSpace): { ws: string; base?: string } | undefined {
    if (!sp.git || sp.missing) return undefined;
    if (!sp.isWorktree) return { ws: sp.id };
    const main = ((app.spaces[server] ?? []) as FullSpace[]).find((s) => !s.isWorktree && !!s.repo && s.repo === sp.repo);
    return main ? { ws: main.id, base: sp.git?.branch } : undefined;
  }
  let picker = $state<{ server: string; ws: string } | null>(null);
  let ren = $state<{ x: number; y: number; server: string; ws: string } | null>(null);
  let name = $state("");
  let renErr = $state("");
  let renBusy = $state(false);
  async function renameSpace() {
    if (!ren || renBusy) return;
    const label = name.trim();
    if (!label) { renErr = t("Name fehlt"); return; }
    renBusy = true; renErr = "";
    const { server, ws } = ren;
    try {
      await space(server, { op: "rename", ws, label });
      await refreshSpaces(server);
      ren = null;
    } catch (e) {
      renErr = e instanceof Error ? e.message : String(e);
    }
    renBusy = false;
  }
  let wt = $state<{ x: number; y: number; server: string; ws: string; base?: string; label: string } | null>(null);
  let branch = $state("");
  let wtBusy = $state(false);
  let wtErr = $state("");
  const BRANCH_RE = /^[\w][\w./-]{0,120}$/;
  async function createWt() {
    if (!wt || wtBusy) return;
    const name = branch.trim();
    if (!BRANCH_RE.test(name)) { wtErr = t("Ungültiger Branch-Name"); return; }
    wtBusy = true; wtErr = "";
    const { server, ws, base } = wt;
    try {
      const r = await space(server, { op: "worktree", ws, branch: name, ...(base ? { base } : {}), agent: "omp" });
      await Promise.all([refreshSpaces(server), refresh(server)]);
      wt = null; branch = "";
      if (r.pane) go({ view: "agent", server, pane: r.pane });
      else if (r.ws) go({ view: "space", server, ws: r.ws });
    } catch (e) {
      wtErr = e instanceof Error ? e.message : String(e);
    }
    wtBusy = false;
  }

  const focus = (node: HTMLInputElement) => { void tick().then(() => node.focus()); };
  let adding = $state(false);
  let addErr = $state("");
  /** herdr's new main space: a terminal in ~, no agent. herdr renames it to the folder as soon as you cd. */
  async function newMain() {
    const server = currentServer();
    if (!server || adding) return;
    adding = true;
    addErr = "";
    try {
      const r = await space(server, { op: "create", cwd: "~" });
      await Promise.all([refreshSpaces(server), refresh(server)]);
      if (r.pane) go({ view: "agent", server, pane: r.pane });
    } catch (e) {
      addErr = e instanceof Error ? e.message : String(e);
    }
    adding = false;
  }

  /** off the main list (on every device: kept on the server) – herdr keeps running; back from „Versteckt“ */
  async function hideSpace(server: string, id: string) {
    leaveIfShowing(server, id);
    try {
      await hiddenSpaces.hide(server, id);
    } catch (e) {
      void alertAsk(t("Fehler"), e instanceof Error ? e.message : String(e));
    }
  }
  async function unhideSpace(server: string, id: string) {
    try {
      await hiddenSpaces.unhide(server, id);
    } catch (e) {
      void alertAsk(t("Fehler"), e instanceof Error ? e.message : String(e));
    }
  }

  function leaveIfShowing(server: string, id: string) {
    const r = nav.route;
    const showing = (r.view === "space" && r.server === server && r.ws === id)
      || (r.view === "agent" && r.server === server && findPane(server, r.pane)?.workspace.id === id);
    if (showing) go({ view: "inbox" });
  }

  async function ejectFromList(server: string, sp: FullSpace) {
    try {
      // the close runs in the background: the row spins until the space is gone
      if (await ejectSpace(server, sp.id, sp.label)) leaveIfShowing(server, sp.id);
    } catch (e) {
      void alertAsk(t("Fehler"), e instanceof Error ? e.message : String(e));
    }
  }
  /** a Sandcastle space's pull request on GitHub (in the browser) */
  const openPr = (url: string) => void openUrl(url).catch(() => window.open(url, "_blank"));
  /** what runs on the space in the background (pending.svelte.ts), shown as a spinner */
  const pendingOf = (server: string, id: string) => pendingSpaces.get(`${server}|${id}`);

  const hiddenList = $derived(hiddenSpaces.list(currentServer()));
  /** spaces Hollr opened for runs and grills (server's `origin`): their own fold-out list – hidden ones only while
   *  they wait for you, like the main list. The chats workspace is the sidebar's „Chats“ mode (ChatList). */
  const hollrList = $derived(((app.spaces[currentServer()] ?? []) as FullSpace[])
    .filter((sp) => sp.origin && sp.origin !== "chat" && (!sp.hidden || statusOf(currentServer(), sp) === "blocked")));
  /** one entry per run (session + worktree), grill or leftover session, by where it stands (hollrGroups.ts) */
  const hollrBy = $derived(hollrEntries(hollrList, (sp) => statusOf(currentServer(), sp)));
  const hollrCount = $derived(HOLLR_SECTIONS.reduce((n, s) => n + hollrBy[s].length, 0));
  const SECTION_LABEL: Record<HollrSection, string> = { active: "Läuft", review: "PR offen", done: "Erledigt", older: "Ältere Sitzungen" };
  const HOLLR_OPEN = "hollr.sidebar.hollrOpen";
  let hollrOpen = $state(localStorage.getItem(HOLLR_OPEN) !== "0");
  function toggleHollr() {
    hollrOpen = !hollrOpen;
    try {
      localStorage.setItem(HOLLR_OPEN, hollrOpen ? "1" : "0");
    } catch {}
  }
  /** „Erledigt“ and „Ältere Sitzungen“ start folded; what the user opened stays open (this device) */
  const SECTIONS_OPEN = "hollr.sidebar.hollrSections";
  let sectionsOpen = $state(loadSet(SECTIONS_OPEN));
  const sectionOpen = (s: HollrSection) => (s === "active" || s === "review" ? !sectionsOpen.has(`-${s}`) : sectionsOpen.has(s));
  function toggleSection(s: HollrSection) {
    const key = s === "active" || s === "review" ? `-${s}` : s;
    sectionsOpen = toggle(sectionsOpen, SECTIONS_OPEN, key, !sectionsOpen.has(key));
  }
  /** the entry's own menu items: its worktree space, its PR when only the worktree knows it */
  const entryMenu = (server: string, e: HollrEntry): MenuItem[] => [
    ...(e.worktree ? [{ label: t("Worktree-Space öffnen"), icon: "⑂", action: () => go({ view: "space", server, ws: e.worktree!.id }) }] : []),
    ...(e.pr && !e.primary.pr ? [{ label: t("Pull Request #{n} öffnen", { n: e.pr.n }), icon: "pr", action: () => openPr(e.pr!.url) }] : []),
  ];
  /** the entry's dot: the most urgent of its spaces */
  function entryStatus(server: string, e: HollrEntry): string {
    const all = e.spaces.map((s) => statusOf(server, s));
    return ["blocked", "working", "done"].find((s) => all.includes(s)) ?? "idle";
  }
  /** what *4 ↑1 ↓29 next to a space means */
  const statsTitle = (g: { dirty: number; ahead: number; behind: number }) =>
    [
      g.dirty > 0 ? t("*{n}: {n} geänderte Dateien, nicht committet", { n: g.dirty }) : "",
      g.ahead > 0 ? t("↑{n}: {n} Commits noch nicht gepusht", { n: g.ahead }) : "",
      g.behind > 0 ? t("↓{n}: {n} Commits hinter dem Server – git pull holt sie", { n: g.behind }) : "",
    ].filter(Boolean).join("\n");
  /** „Versteckt“ open shows the hidden spaces – they stay hidden (this device only, like folding) */
  const HIDDEN_OPEN = "hollr.sidebar.hiddenOpen";
  let hiddenOpen = $state(localStorage.getItem(HIDDEN_OPEN) === "1");
  function toggleHidden() {
    hiddenOpen = !hiddenOpen;
    try {
      localStorage.setItem(HIDDEN_OPEN, hiddenOpen ? "1" : "0");
    } catch {}
  }
  function hiddenMenu(e: MouseEvent, server: string, sp: FullSpace) {
    e.preventDefault();
    menu = {
      x: e.clientX, y: e.clientY,
      items: [
        { label: t("Space öffnen"), icon: "❒", action: () => open(server, sp) },
        { label: t("Zurückholen"), hint: t("wieder in der Liste oben"), icon: "↩", action: () => void unhideSpace(server, sp.id) },
        { sep: true, danger: true, icon: "⏹", label: t("Space beenden"), hint: t("Tabs und Agenten enden, Dateien und Branch bleiben"), action: () => void ejectFromList(server, sp) },
      ],
    };
  }

  // what this app hid on its own before hiding moved to the server: handed over once per server
  $effect(() => {
    const loaded = app.servers.filter((s) => app.spaces[s.id] !== undefined).map((s) => s.id);
    untrack(() => loaded.forEach((id) => void hiddenSpaces.migrate(id)));
  });
</script>

<div class="cap">
  <span class="cap-l">{t("Spaces")}</span>
  {@render modeToggle?.()}
  <button class="cap-add" disabled={!currentServer() || adding} title={t("Neuer Space")} aria-label={t("Neuer Space")} onclick={() => void newMain()}>
    <Icon name={adding ? "loader" : "plus"} size={13} spin={adding} /></button>
</div>
{#if addErr}<div class="adderr">{addErr}</div>{/if}

<div class="tree" data-drop="spaces">
  {#each sections as sec (sec.server.id)}
    {#if app.errors[sec.server.id]}
      <!-- the machine switcher above shows which one; here only what is wrong with it -->
      <button class="note" title={t("Server-Info")} onclick={() => go({ view: "serverinfo", server: sec.server.id })}>
        <span class="nhead"><Icon name="offline" size={14} />{t("Keine Verbindung zu {server}", { server: sec.server.label })}</span>
        <span class="ntext">{app.errors[sec.server.id]}</span>
      </button>
    {/if}
    {#if !sec.loaded}
      {#each [110, 80, 130] as w}<div class="skeleton" style="height:12px; width:{w}px; margin:9px 0 9px 22px"></div>{/each}
    {:else if !sec.groups.length && !app.errors[sec.server.id]}
      <div class="none">{t("Noch keine Spaces.")}</div>
    {/if}
    <div class="spaces" class:stale={!!app.errors[sec.server.id]} use:sortable={{ axis: "y", attr: "sort-group", onMove: (id, before) => reorderGroups(sec.server.id, id, before), dropOn: "[data-drop=hidden]", onDropOn: (id) => void hideSpace(sec.server.id, id) }}>
    {#each sec.groups as g (g.key)}
      {@const repo = g.spaces[0]!}
      {@const fkey = `${sec.server.id}|${repo.id}`}
      {@const trees = sortTrees(sec.server.id, repo.id, g.spaces.slice(1))}
      {@const open_ = !folded.has(fkey)}
      {@const hue = spaceHue(repo.label)}
      <div class="grp" data-sort-group={repo.id} use:sortable={{ axis: "y", onMove: reorder, dropOn: "[data-drop=hidden]", onDropOn: (id) => void hideSpace(sec.server.id, id) }}>
      {#each open_ ? [repo, ...trees] : [repo] as sp, i (sp.id)}
        {@const st = statusOf(sec.server.id, sp)}
        {@const nested = i > 0}
        {@const key = `${sec.server.id}|${sp.id}`}
        {@const here = currentWs === key}
        {@const dots = busyDots(sec.server.id, sp.id)}
        <div class="srow" class:sel={spacePage === key} class:here class:nested class:pending={!!pendingOf(sec.server.id, sp.id)} data-sort-id={nested ? sp.id : undefined}>
          <button class="item" onclick={() => onRowClick(sec.server.id, sp)} ondblclick={() => onRowDblClick(sec.server.id, sp)}
            oncontextmenu={(e) => rowMenu(e, sec.server.id, sp)}
            title={[sp.label, sp.git?.branch, statusLabel(st), sp.root].filter(Boolean).join(" · ")}>
            {#if pendingOf(sec.server.id, sp.id)}<span class="spin" title={pendingOf(sec.server.id, sp.id)}></span>
            {:else}<span class="hue" style:background={hue}></span>{/if}
            <span class="name ellipsis" class:gone={sp.missing}>{sp.label}</span>
            {#if sp.missing}<span class="lost" title={t("Der Ordner dieses Spaces fehlt.")}>{t("Ordner fehlt")}</span>{/if}
            {#if !nested && sp.git}
              <span class="stats" title={statsTitle(sp.git)}>{#if sp.git.dirty > 0}<span>*{sp.git.dirty}</span>{/if}{#if sp.git.ahead > 0}<span>↑{sp.git.ahead}</span>{/if}{#if sp.git.behind > 0}<span>↓{sp.git.behind}</span>{/if}</span>
            {/if}
            <LiveMark server={sec.server.id} ws={sp.id} />
            <span class="dots">
              {#each dots as d, j (j)}<span class="dot {d}"></span>{/each}
              {#if !dots.length && (st === "working" || st === "blocked" || st === "done")}<span class="dot {st}"></span>{/if}
            </span>
          </button>
          {#if !nested && trees.length}
            <button class="fold" class:shut={!open_} data-sort-ignore title={open_ ? t("Worktrees einklappen") : t("Worktrees zeigen")} aria-label={open_ ? t("Worktrees einklappen") : t("Worktrees zeigen")}
              aria-expanded={open_} onclick={() => (folded = toggle(folded, FOLDED, fkey, open_))}>
              <Icon name={open_ ? "chevronD" : "chevronR"} size={12} />{#if !open_}<span>{trees.length}</span>{/if}</button>
          {/if}
          <button class="hide" data-sort-ignore title={t("Verstecken – läuft weiter")} aria-label={t("Verstecken")}
            onclick={() => void hideSpace(sec.server.id, sp.id)}><Icon name="minus" size={12} /></button>
        </div>
        {#if here}
          <div class="sessions" class:nested data-sort-ignore>
            {#each sessionsOf(sec.server.id, sp.id) as r (r.pane.pane)}
              {@const ds = dotStatus(sec.server.id, r.pane)}
              {@const name = sessionTitle(r.tab, r.pane, t("Terminal"))}
              <button class="sess" class:sel={currentPane === r.pane.pane} title={[name, statusLabel(ds)].join(" · ")}
                onclick={() => go({ view: "agent", server: sec.server.id, pane: r.pane.pane })}>
                <AgentBadge agent={r.pane.agent} size={18} />
                <span class="sname ellipsis">{name}</span>
                <LiveMark server={sec.server.id} pane={r.pane.pane} />
                {#if ds === "working" || ds === "blocked" || ds === "done"}<span class="dot {ds}"></span>{/if}
              </button>
            {/each}
          </div>
        {/if}
      {/each}
      </div>
    {/each}
    </div>
  {/each}
</div>

<!-- Hollr's own spaces and the hidden ones below the list; a space dragged onto „Versteckt“ is hidden, one dragged up
     from it comes back -->
<div class="foot">
  {#if hollrCount}
    {@const server = currentServer()}
    <div class="hollr-box">
      <button class="cap cap-btn" onclick={toggleHollr} aria-expanded={hollrOpen}
        title={t("Spaces, die Hollr für Sandcastle-Läufe und Grills geöffnet hat")}>
        <span class="cap-l">{t("Sandcastle & Grills")}</span>
        <span class="hcount">{hollrCount}</span>
        <Icon name={hollrOpen ? "chevronD" : "chevronR"} size={12} />
      </button>
      {#if hollrOpen}
        {#each HOLLR_SECTIONS.filter((s) => hollrBy[s].length) as section (section)}
          <button class="sec-head" onclick={() => toggleSection(section)} aria-expanded={sectionOpen(section)}>
            <Icon name={sectionOpen(section) ? "chevronD" : "chevronR"} size={10} />
            <span>{t(SECTION_LABEL[section])}</span>
            <span class="sec-count">{hollrBy[section].length}</span>
          </button>
          {#if sectionOpen(section)}
            {#each hollrBy[section] as e (e.key)}
              {@const st = entryStatus(server, e)}
              {@const pending = e.spaces.map((s) => pendingOf(server, s.id)).find(Boolean)}
              <div class="srow" class:here={e.spaces.some((s) => currentWs === `${server}|${s.id}`)} class:pending={!!pending}>
                <button class="item" onclick={() => open(server, e.primary)} oncontextmenu={(ev) => rowMenu(ev, server, e.primary, entryMenu(server, e))}
                  title={[e.name, e.pr ? `PR #${e.pr.n}${e.pr.title ? ` – ${e.pr.title}` : ""}` : "", statusLabel(st), e.primary.root].filter(Boolean).join(" · ")}>
                  {#if pending}<span class="spin" title={pending}></span>
                  {:else if e.kind === "grill"}<span class="kind" title={t("Grill")}>🔥</span>
                  {:else}<span class="kind"><Icon name="castle" size={13} /></span>{/if}
                  <span class="name ellipsis">{e.name}</span>
                  {#each e.spaces as s (s.id)}<LiveMark server={server} ws={s.id} />{/each}
                  <span class="dots">{#if st === "working" || st === "blocked" || st === "done"}<span class="dot {st}"></span>{/if}</span>
                </button>
                {#if e.pr}
                  {@const pr = e.pr}
                  <button class="prlink" title={t("Pull Request #{n} auf GitHub öffnen", { n: pr.n })} aria-label={t("Pull Request #{n} öffnen", { n: pr.n })}
                    onclick={() => openPr(pr.url)}><Icon name="pr" size={12} /></button>
                {/if}
                <button class="hide" title={t("Verstecken – läuft weiter")} aria-label={t("Verstecken")}
                  onclick={() => { for (const s of e.spaces) void hideSpace(server, s.id); }}><Icon name="minus" size={12} /></button>
              </div>
            {/each}
          {/if}
        {/each}
      {/if}
    </div>
  {/if}
  <div class="hidden-box" data-drop="hidden" class:empty={!hiddenList.length}>
    <button class="cap cap-btn" onclick={toggleHidden} aria-expanded={hiddenOpen}
      title={hiddenOpen ? t("Versteckte Spaces zuklappen – sie bleiben versteckt") : t("Versteckte Spaces zeigen – sie bleiben versteckt")}>
      <span class="cap-l">{t("Versteckt")}</span>
      {#if hiddenList.length}<span class="hcount">{hiddenList.length}</span>{/if}
      <Icon name={hiddenOpen ? "chevronD" : "chevronR"} size={12} />
    </button>
    {#if hiddenOpen}
      {#if hiddenList.length}
        <div class="hidden-list" use:sortable={{ axis: "y", attr: "hidden-id", dropOn: "[data-drop=spaces]", onDropOn: (id) => void unhideSpace(currentServer(), id) }}>
          {#each hiddenList as sp (sp.id)}
            {@const st = statusOf(currentServer(), sp)}
            <div class="srow hrow" class:here={currentWs === `${currentServer()}|${sp.id}`} class:pending={!!pendingOf(currentServer(), sp.id)} data-hidden-id={sp.id}>
              <button class="item" onclick={() => open(currentServer(), sp)} oncontextmenu={(e) => hiddenMenu(e, currentServer(), sp)}
                title={[sp.label, sp.git?.branch, statusLabel(st), sp.root].filter(Boolean).join(" · ")}>
                {#if pendingOf(currentServer(), sp.id)}<span class="spin" title={pendingOf(currentServer(), sp.id)}></span>
                {:else}<span class="hue dim" style:background={spaceHue(sp.label)}></span>{/if}
                <span class="name ellipsis">{sp.label}</span>
                <span class="dots">{#if st === "working" || st === "blocked" || st === "done"}<span class="dot {st}"></span>{/if}</span>
              </button>
              <button class="hact back" data-sort-ignore title={t("Zurückholen – wieder in der Liste oben")} aria-label={t("Zurückholen")}
                onclick={() => void unhideSpace(currentServer(), sp.id)}><Icon name="up" size={12} /></button>
              <button class="hact end" data-sort-ignore title={t("Space beenden – Tabs und Agenten enden")} aria-label={t("Space beenden")}
                onclick={() => void ejectFromList(currentServer(), sp)}><Icon name="x" size={12} /></button>
            </div>
          {/each}
        </div>
      {:else}
        <div class="none">{t("Nichts versteckt. Einen Space hierher ziehen versteckt ihn.")}</div>
      {/if}
    {/if}
  </div>
</div>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => (menu = null)} />
{/if}
{#if ren}
  <button class="wt-back" aria-label={t("Schließen")} onclick={() => (ren = null)}></button>
  <form class="wt" style="left:{Math.min(ren.x, innerWidth - 300)}px; top:{Math.min(ren.y, innerHeight - 92)}px"
    onsubmit={(e) => { e.preventDefault(); void renameSpace(); }}>
    <div class="wt-h">{t("Umbenennen …")}</div>
    <input bind:value={name} disabled={renBusy} use:focus
      onkeydown={(e) => { if (e.key === "Escape") { e.preventDefault(); ren = null; } }} />
    {#if renErr}<div class="wt-err">{renErr}</div>{/if}
  </form>
{/if}
{#if picker}
  <OpenWorktree server={picker.server} ws={picker.ws} onClose={() => (picker = null)} />
{/if}
{#if wt}
  <button class="wt-back" aria-label={t("Schließen")} onclick={() => { if (!wtBusy) wt = null; }}></button>
  <form class="wt" style="left:{Math.min(wt.x, innerWidth - 300)}px; top:{Math.min(wt.y, innerHeight - 92)}px"
    onsubmit={(e) => { e.preventDefault(); void createWt(); }}>
    <div class="wt-h">{t("Neuer Worktree")}<span>{wt.label}</span></div>
    <input bind:value={branch} placeholder={t("Neuer Branch, z. B. feature/PROJ-123-login")} disabled={wtBusy}
      use:focus
      onpaste={(e) => {
        const text = e.clipboardData?.getData("text") ?? "";
        if (!/\s/.test(text)) return;
        e.preventDefault();
        const clean = text.replace(/\s+/g, "");
        const el = e.currentTarget as HTMLInputElement;
        const a = el.selectionStart ?? branch.length;
        const b = el.selectionEnd ?? a;
        branch = branch.slice(0, a) + clean + branch.slice(b);
      }}
      onkeydown={(e) => { if (e.key === "Escape" && !wtBusy) { e.preventDefault(); wt = null; } }} />
    {#if wtBusy}<div class="wt-wait">{t("Worktree wird angelegt …")}</div>{/if}
    {#if wtErr}<div class="wt-err">{wtErr}</div>{/if}
  </form>
{/if}
{#if closing}
  {@const c = closing}
  <CloseSpaceDialog server={c.server} space={c.space} onClose={() => (closing = null)}
    onClosed={() => { if (currentWs === `${c.server}|${c.space.id}`) go({ view: "spaces" }); }} />
{/if}

<style>
  /* section caption (Hollr Next): SPACES · the Spaces/Chats switch · ＋ */
  .cap { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 10px; margin-top: 2px;
    color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; }
  .cap-l { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cap-btn { cursor: pointer; width: 100%; }
  .cap-btn:hover, .cap-btn:focus-visible { color: var(--muted); }
  .cap-btn:focus-visible { outline: 2px solid var(--accent); border-radius: 6px; }
  .cap-add { all: unset; cursor: pointer; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 6px; color: var(--dim); }
  .cap-add:hover:not(:disabled) { color: var(--fg); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .cap-add:disabled { opacity: .5; cursor: default; }
  .cap-add:focus-visible { outline: 2px solid var(--accent); }
  .hcount { font: 500 11px var(--mono); letter-spacing: 0; text-transform: none; color: var(--muted); }
  .adderr { margin: 0 10px 4px; font-size: 12px; color: var(--orange); }
  .none { padding: 4px 10px 6px; font-size: 12px; color: var(--dim); }

  /* minmax(0, 1fr): a long space name ellipsizes instead of widening the column past the sidebar */
  .tree { padding: 0 0 6px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .spaces { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .spaces.stale { opacity: .55; }
  .note { all: unset; cursor: pointer; box-sizing: border-box; display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--r-row, 12px);
    background: var(--card); box-shadow: 0 0 0 1px color-mix(in srgb, var(--orange) 30%, transparent); }
  .note:focus-visible { outline: 2px solid var(--accent); }
  .nhead { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--orange); }
  .ntext { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .grp { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .srow { position: relative; border-radius: var(--r-md, 10px); }
  .srow[data-sort-id], .grp > .srow:first-child { cursor: grab; }
  .srow:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .srow.sel { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 9px; width: 100%; height: 30px;
    padding: 0 10px; min-width: 0; font-size: 13px; }
  .item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r-md, 10px); }
  .nested .item { height: 28px; padding-left: 22px; font-size: 12.5px; }
  .hue { width: 3px; height: 14px; border-radius: 2px; flex: none; }
  .nested .hue, .hue.dim { opacity: .5; height: 12px; }
  .name { color: var(--fg); min-width: 0; flex: 0 1 auto; font-weight: 550; }
  .nested .name { color: var(--muted); font-weight: 500; }
  .srow.here > .item .name, .srow.sel > .item .name { color: var(--fg); }
  .name.gone { color: var(--dim); text-decoration: line-through; }
  .lost { flex: none; font-size: 11px; color: var(--orange); }
  /* git counts: there while you hover or are in the space (all three in the tooltip) */
  .stats { display: none; gap: 5px; flex: none; font: 10.5px var(--mono); color: var(--dim); }
  .srow:hover .stats, .srow.here .stats, .srow.sel .stats { display: flex; }
  .dots { margin-left: auto; display: inline-flex; gap: 4px; flex: none; }
  .dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
  .dot.working { background: var(--purple); animation: pulse 1.6s ease-in-out infinite; }
  .dot.blocked { background: var(--orange); }
  .dot.done { background: var(--accent); }
  @keyframes pulse { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .dot.working { animation: none; } }
  /* the buttons at the right edge cover the dots while the row is hovered */
  .srow:hover .dots, .srow:focus-within .dots { visibility: hidden; }
  .srow:has(.fold.shut) .dots { margin-right: 30px; }
  /* a close or worktree removal running in the background (pending.svelte.ts) */
  .srow.pending .name { opacity: .55; }
  .spin { width: 9px; height: 9px; box-sizing: border-box; border-radius: 50%; flex: none; margin: 0 -3px;
    border: 1.5px solid color-mix(in srgb, var(--fg) 22%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .fold, .hide { all: unset; cursor: pointer; position: absolute; top: 50%; translate: 0 -50%; height: 22px; display: flex; align-items: center; gap: 2px;
    justify-content: center; border-radius: 6px; color: var(--dim); font-size: 11px; }
  .fold { right: 28px; padding: 0 4px; opacity: 0; }
  .fold.shut { opacity: 1; right: 6px; }
  .srow:hover .fold, .srow:focus-within .fold { opacity: 1; }
  .srow:hover .fold.shut, .srow:focus-within .fold.shut { right: 28px; }
  .hide { right: 4px; width: 22px; opacity: 0; }
  .srow:hover .hide, .srow:focus-within .hide { opacity: 1; }
  .hide:hover, .fold:hover { background: var(--border); color: var(--fg); }
  .hide:focus-visible, .fold:focus-visible { outline: 2px solid var(--accent); opacity: 1; }

  /* the sessions of the space you are in */
  .sessions { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; cursor: default; }
  .sess { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 10px 0 22px;
    border-radius: var(--r-md, 10px); font-size: 12px; color: var(--muted); min-width: 0; }
  .sessions.nested .sess { padding-left: 34px; }
  .sess:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); color: var(--fg); }
  .sess.sel { background: var(--accent-soft, color-mix(in srgb, var(--accent) 15%, transparent)); color: var(--fg); }
  .sess:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .sname { flex: 1; min-width: 0; }

  .prlink { all: unset; cursor: pointer; position: absolute; top: 50%; right: 28px; translate: 0 -50%; width: 22px; height: 22px;
    display: grid; place-items: center; border-radius: 6px; color: var(--dim); opacity: 0; }
  .srow:hover .prlink, .prlink:focus-visible { opacity: 1; }
  .prlink:hover { background: var(--border); color: var(--fg); }
  .prlink:focus-visible { outline: 2px solid var(--accent); }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* data-drop-over: set by sortable while a space hangs over the other list */
  .tree:global([data-drop-over]) { outline: 2px dashed color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 2px; border-radius: 8px; }
  .foot { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .hidden-box { border-radius: var(--r-md, 10px); }
  .hidden-box:global([data-drop-over]) { background: color-mix(in srgb, var(--accent) 12%, var(--side)); }
  .hidden-box.empty .cap { opacity: .7; }
  /* spaces Hollr opened for runs and grills */
  .hollr-box { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  /* Läuft / PR offen / Erledigt / Ältere Sitzungen inside „Sandcastle & Grills“ */
  .sec-head { all: unset; cursor: pointer; display: flex; align-items: center; gap: 5px; padding: 4px 10px 1px 12px;
    font-size: 11px; font-weight: 500; color: var(--dim); }
  .sec-head:hover, .sec-head:focus-visible { color: var(--fg); }
  .sec-head:focus-visible { outline: 2px solid var(--accent); border-radius: 4px; }
  .sec-count { font: 10.5px var(--mono); }
  .kind { font-size: 11px; flex: none; width: 13px; display: grid; place-items: center; color: var(--dim); margin-left: -3px; }
  /* the lists below read quieter than the user's own spaces above */
  .foot .name { color: var(--muted); font-weight: 500; }
  .foot .here .name { color: var(--fg); }
  .hidden-list { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .hrow { cursor: grab; }
  .hact { all: unset; cursor: pointer; position: absolute; top: 50%; translate: 0 -50%; width: 22px; height: 22px; display: grid;
    place-items: center; border-radius: 6px; color: var(--dim); opacity: 0; }
  .hact.back { right: 28px; }
  .hact.end { right: 4px; }
  .hrow:hover .hact, .hrow:focus-within .hact { opacity: 1; }
  .hact:hover { background: var(--border); color: var(--fg); }
  .hact.end:hover { color: var(--red, var(--orange)); }
  .hact:focus-visible { outline: 2px solid var(--accent); opacity: 1; }
  .wt-back { all: unset; position: fixed; inset: 0; z-index: 40; }
  .wt { position: fixed; z-index: 41; width: 280px; display: grid; gap: 6px; padding: 10px; border-radius: var(--r-row, 12px);
    background: var(--elevated, var(--card)); border: 1px solid var(--border); box-shadow: var(--shadow-menu, 0 12px 40px color-mix(in srgb, #000 35%, transparent)); }
  .wt-h { display: flex; gap: 8px; align-items: baseline; font-size: 12px; font-weight: 600; }
  .wt-h span { font-weight: 400; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wt input { width: 100%; box-sizing: border-box; font: 13px var(--mono); padding: 6px 8px; border-radius: var(--r-sm, 8px);
    border: 1px solid var(--border); background: var(--bg); color: var(--fg); }
  .wt input:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
  .wt-err { font-size: 12px; color: var(--orange); }
  .wt-wait { font-size: 12px; color: var(--muted); }
</style>
