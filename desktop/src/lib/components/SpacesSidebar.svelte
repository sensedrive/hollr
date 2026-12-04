<script lang="ts">
  import { alertAsk } from "$lib/ask.svelte";
  // The spaces in the sidebar (Hollr Next) of the machine picked in the switcher – under „Alle“ every machine's, each
  // under its name (machineScope.svelte.ts): a color bar per space, its name, its branch where that says something
  // (views/spaces/branches.ts), one dot per busy session;
  // repos with their worktrees nested below (foldable), plain workspaces standalone; spaces and worktrees reorder
  // by dragging (kept on the server, so the phone shows the same order). The space you are in lists its sessions
  // below it (agent badge, title, status dot).
  // A click jumps straight into the session that needs you most; ✕ closes the space in herdr (tabs and agents end).
  // „Verstecken“ (− , drag onto „Versteckt“) takes it off the list on every device – the server keeps it; „Versteckt“
  // at the bottom shows them without bringing them back. 〰 shows where a live call runs. A space whose
  // folder is gone (a worktree removed outside herdr) says so and offers closing.
  // Mode „Läufe & Grills“: the runs, grills and leftover Sandcastle sessions of the machines in scope instead
  // (SandcastleList), with the same click and context menu; Spaces mode leaves them out.
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import { statusLabel, t } from "$lib/i18n";
  import Icon from "./git/Icon.svelte";
  import AgentBadge from "./AgentBadge.svelte";
  import { machineLabels, sessionTitle, spaceHue } from "$lib/shellLabels";
  import { allPanes, app, dialogs, findPane, go, lastTabRoute, nav, pollSpaces, refresh, refreshSpaces } from "$lib/store.svelte";
  import ContextMenu from "$lib/views/dashboard/ContextMenu.svelte";
  import type { MenuItem } from "$lib/views/dashboard/util";
  import { ejectSpace, groupSpaces, space, type FullSpace } from "$lib/views/spaces/spaces";
  import { checkoutBranch, sessionBranch, spaceBranch } from "$lib/views/spaces/branches";
  import { pendingSpaces } from "$lib/views/spaces/pending.svelte";
  import type { HollrEntry } from "$lib/views/spaces/hollrGroups";
  import { panesOf, refreshSandcastle, spaceStatus } from "$lib/views/spaces/sandcastle.svelte";
  import { scrollToReveal, spacesOpens } from "$lib/views/spaces/reveal";
  import { reveal, revealKeys, takeReveal } from "$lib/views/spaces/revealState.svelte";
  import SandcastleList from "./SandcastleList.svelte";
  import CloseSpaceDialog from "$lib/views/spaces/CloseSpaceDialog.svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import OpenWorktree from "./OpenWorktree.svelte";
  import LiveMark from "./LiveMark.svelte";
  import { hiddenSpaces, hideable } from "$lib/hiddenSpaces.svelte";
  import { sortable } from "$lib/sortable";
  import { dotStatus, markUnread } from "$lib/inbox.svelte";
  import { currentServer } from "$lib/currentServer.svelte";
  import { shared, showError } from "$lib/shared.svelte";
  import { staleEntries } from "$lib/sharedState";
  import { orderAfterMove, ordered } from "$lib/tabOrder";
  import { serverOrder } from "$lib/tabOrders.svelte";
  import { machineFilter } from "$lib/machineScope.svelte";

  /** the Spaces / Chats / Sandcastle switch, shown in the caption; `mode`: which list this shows */
  let { modeToggle, mode = "spaces" }: { modeToggle?: Snippet; mode?: "spaces" | "sandcastle" } = $props();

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
  // the runs and grills of every machine (the Sandcastle switch's count needs them in every mode): once a server is
  // connected, then every 20 s while the Sandcastle list shows, every minute otherwise
  const reachable = $derived(app.servers.filter((s) => app.loaded[s.id] && !app.errors[s.id]).map((s) => s.id).join());
  $effect(() => {
    void reachable;
    untrack(() => void refreshSandcastle());
  });
  $effect(() => {
    const timer = setInterval(() => void refreshSandcastle(), mode === "sandcastle" ? 20_000 : 60_000);
    return () => clearInterval(timer);
  });

  /** the space's sessions in their tab order (the list below the space you are in) */
  const sessionsOf = (server: string, ws: string) => allPanes(server).filter((r) => r.workspace.id === ws);
  /** one dot per session that is working, waiting for you or has a new result */
  const busyDots = (server: string, ws: string) =>
    sessionsOf(server, ws).map((r) => dotStatus(server, r.pane)).filter((s) => s === "working" || s === "blocked" || s === "done").slice(0, 5);


  // the machines in the switcher's scope (machineScope.svelte.ts): the one picked there, or – under „Alle“ – every
  // machine, each under its own name
  const scoped = $derived(ordered(app.servers, serverOrder.ids, (s) => s.id).filter((s) => !machineFilter() || s.id === machineFilter()));
  const labels = $derived(new Map(machineLabels(app.servers.map((s) => s.label)).map((l, i) => [app.servers[i]!.id, l])));
  const sections = $derived(
    scoped.map((s) => {
      const spaces = (app.spaces[s.id] ?? []) as FullSpace[];
      // hidden ones (also off the dashboard) live in the „Versteckt“ list below until they need you; the ones Hollr
      // opened for a Sandcastle run or a grill are the sidebar's „Läufe & Grills“ mode, the chats workspace its „Chats“ mode
      const visible = spaces.filter((sp) => (!sp.hidden || spaceStatus(s.id, sp) === "blocked") && !sp.origin);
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
        ...(hideable(sp) ? [{ label: t("Space verstecken"), hint: t("läuft weiter, unten unter „Versteckt“"), icon: "◌", action: () => void hideSpace(server, sp.id) }] : []),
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
  async function newMain(server = currentServer()) {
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

  const hiddenList = $derived(scoped.flatMap((s) => hiddenSpaces.list(s.id).map((sp) => ({ server: s.id, sp }))));
  /** a Sandcastle entry's own menu items: its worktree space, its PR when only the worktree knows it */
  function entryMenu(ev: MouseEvent, e: HollrEntry) {
    rowMenu(ev, e.server, e.primary, [
      ...(e.worktree ? [{ label: t("Worktree-Space öffnen"), icon: "⑂", action: () => go({ view: "space", server: e.server, ws: e.worktree!.id }) }] : []),
      ...(e.pr && !e.primary.pr ? [{ label: t("Pull Request #{n} öffnen", { n: e.pr.n }), icon: "pr", action: () => openPr(e.pr!.url) }] : []),
    ]);
  }
  let reloading = $state(false);
  async function reloadSandcastle() {
    reloading = true;
    await refreshSandcastle(true);
    reloading = false;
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

  // a jump to a space or session in Spaces mode (revealState.svelte.ts): open „Versteckt“ or its repo group, scroll to it
  let treeEl = $state<HTMLElement>();
  let footEl = $state<HTMLElement>();
  $effect(() => {
    void reveal.req?.seq;
    if (mode !== "spaces") return;
    untrack(() => {
      const r = takeReveal("spaces");
      const spaces = r ? ((app.spaces[r.server] ?? []) as FullSpace[]) : [];
      const sp = spaces.find((s) => s.id === r?.ws);
      if (!r || !sp) return;
      const shown = (s: FullSpace) => !s.hidden || spaceStatus(r.server, s) === "blocked";
      const o = spacesOpens(sp, spaces.filter((s) => shown(s) && !s.origin), !shown(sp));
      if (o.hidden && !hiddenOpen) toggleHidden();
      if (o.repo) folded = toggle(folded, FOLDED, `${r.server}|${o.repo}`, false);
      void tick().then(() => requestAnimationFrame(() => scrollToReveal([treeEl, footEl], revealKeys(r))));
    });
  });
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
  <span class="cap-l">{mode === "sandcastle" ? t("Läufe & Grills") : t("Spaces")}</span>
  {@render modeToggle?.()}
  {#if mode === "sandcastle"}
    <button class="cap-add" disabled={reloading} title={t("Läufe und Grills neu laden")} aria-label={t("Läufe und Grills neu laden")}
      onclick={() => void reloadSandcastle()}><Icon name={reloading ? "loader" : "reload"} size={13} spin={reloading} /></button>
  {:else}
    {@const on = app.servers.find((s) => s.id === currentServer())?.label ?? ""}
    <button class="cap-add" disabled={!currentServer() || adding} title={t("Neuer Space auf {machine}", { machine: on })} aria-label={t("Neuer Space")}
      onclick={() => void newMain()}><Icon name={adding ? "loader" : "plus"} size={13} spin={adding} /></button>
  {/if}
</div>
{#if addErr && mode === "spaces"}<div class="adderr">{addErr}</div>{/if}

{#if mode === "sandcastle"}
<SandcastleList {currentWs} onOpen={(e) => open(e.server, e.opens)} onMenu={entryMenu} onPr={openPr} />
{:else}

<div class="tree" data-drop="spaces" bind:this={treeEl}>
  {#each sections as sec (sec.server.id)}
    {#if sections.length > 1}
      <!-- under „Alle“: each machine's spaces under its name -->
      <div class="mhead">
        <span class="mdot" class:ok={!app.errors[sec.server.id] && app.loaded[sec.server.id]} class:bad={!!app.errors[sec.server.id]}></span>
        <span class="ellipsis">{sec.server.label}</span><span class="mlabel">{labels.get(sec.server.id)}</span>
        <span class="grow"></span>
        <button class="madd" disabled={adding} title={t("Neuer Space auf {machine}", { machine: sec.server.label })} aria-label={t("Neuer Space auf {machine}", { machine: sec.server.label })}
          onclick={() => void newMain(sec.server.id)}><Icon name="plus" size={12} /></button>
      </div>
    {/if}
    {#if app.errors[sec.server.id]}
      <!-- the machine switcher above shows which one; here only what is wrong with it -->
      <button class="note" title={t("Server-Info")} onclick={() => go({ view: "serverinfo", server: sec.server.id })}>
        <!-- a non-breaking hyphen: „build-01“ wraps as a whole, not as „build-“ / „01“ -->
        <span class="nhead"><Icon name="offline" size={14} />{t("Keine Verbindung zu {server}", { server: sec.server.label.replaceAll("-", "\u2011") })}</span>
        <span class="ntext">{app.errors[sec.server.id]}</span>
      </button>
    {/if}
    {#if !sec.loaded && !app.errors[sec.server.id]}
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
        {@const st = spaceStatus(sec.server.id, sp)}
        {@const nested = i > 0}
        {@const key = `${sec.server.id}|${sp.id}`}
        {@const here = currentWs === key}
        {@const dots = busyDots(sec.server.id, sp.id)}
        {@const branchShown = spaceBranch(sp, nested, here)}
        <div class="srow" class:sel={spacePage === key} class:here class:nested class:pending={!!pendingOf(sec.server.id, sp.id)} data-sort-id={nested ? sp.id : undefined} data-reveal={key}>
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
            {#if branchShown}<span class="br" style:min-width="{Math.min(branchShown.length, 9)}ch">{branchShown}</span>{/if}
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
              {@const all = (app.spaces[sec.server.id] ?? []) as FullSpace[]}
              {@const sb = sessionBranch(all, sp, r.pane.cwd)}
              <button class="sess" class:sel={currentPane === r.pane.pane} title={[name, checkoutBranch(all, r.pane.cwd), statusLabel(ds)].filter(Boolean).join(" · ")}
                data-reveal={`${sec.server.id}|${r.pane.pane}`} onclick={() => go({ view: "agent", server: sec.server.id, pane: r.pane.pane })}>
                <AgentBadge agent={r.pane.agent} size={18} />
                <span class="sname ellipsis" class:tight={!!sb}>{name}</span>
                {#if sb}<span class="br" style:min-width="{Math.min(sb.length, 9)}ch">{sb}</span>{/if}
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

<!-- the hidden spaces below the list; a space dragged onto „Versteckt“ is hidden, one dragged up from it comes back -->
<div class="foot" bind:this={footEl}>
  <div class="hidden-box" data-drop="hidden" class:empty={!hiddenList.length}>
    <button class="cap cap-btn" onclick={toggleHidden} aria-expanded={hiddenOpen}
      title={hiddenOpen ? t("Versteckte Spaces zuklappen – sie bleiben versteckt") : t("Versteckte Spaces zeigen – sie bleiben versteckt")}>
      <span class="cap-l">{t("Versteckt")}</span>
      {#if hiddenList.length}<span class="hcount">{hiddenList.length}</span>{/if}
      <Icon name={hiddenOpen ? "chevronD" : "chevronR"} size={12} />
    </button>
    {#if hiddenOpen}
      {#if hiddenList.length}
        <div class="hidden-list" use:sortable={{ axis: "y", attr: "hidden-id", dropOn: "[data-drop=spaces]", onDropOn: (key) => { const [server, id] = key.split("|"); void unhideSpace(server!, id!); } }}>
          {#each hiddenList as { server, sp } (`${server}|${sp.id}`)}
            {@const st = spaceStatus(server, sp)}
            <div class="srow hrow" class:here={currentWs === `${server}|${sp.id}`} class:pending={!!pendingOf(server, sp.id)} data-hidden-id={`${server}|${sp.id}`} data-reveal={`${server}|${sp.id}`}>
              <button class="item" onclick={() => open(server, sp)} oncontextmenu={(e) => hiddenMenu(e, server, sp)}
                title={[sp.label, sp.git?.branch, statusLabel(st), sections.length > 1 ? app.servers.find((s) => s.id === server)?.label : "", sp.root].filter(Boolean).join(" · ")}>
                {#if pendingOf(server, sp.id)}<span class="spin" title={pendingOf(server, sp.id)}></span>
                {:else}<span class="hue dim" style:background={spaceHue(sp.label)}></span>{/if}
                <span class="name ellipsis">{sp.label}</span>
                {#if sections.length > 1}<span class="mlabel">{labels.get(server)}</span>{/if}
                <span class="dots">{#if st === "working" || st === "blocked" || st === "done"}<span class="dot {st}"></span>{/if}</span>
              </button>
              <button class="hact back" data-sort-ignore title={t("Zurückholen – wieder in der Liste oben")} aria-label={t("Zurückholen")}
                onclick={() => void unhideSpace(server, sp.id)}><Icon name="up" size={12} /></button>
              <button class="hact end" data-sort-ignore title={t("Space beenden – Tabs und Agenten enden")} aria-label={t("Space beenden")}
                onclick={() => void ejectFromList(server, sp)}><Icon name="x" size={12} /></button>
            </div>
          {/each}
        </div>
      {:else}
        <div class="none">{t("Nichts versteckt. Einen Space hierher ziehen versteckt ihn.")}</div>
      {/if}
    {/if}
  </div>
</div>
{/if}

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
  /* under „Alle“: a machine's name above its spaces */
  .mhead { display: flex; align-items: center; gap: 7px; height: 24px; margin-top: 4px; padding: 0 4px 0 10px; font-size: 11.5px; font-weight: 600; color: var(--muted); }
  .mhead .mdot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dim); }
  .mhead .mdot.ok { background: var(--green); }
  .mhead .mdot.bad { background: var(--red, var(--orange)); }
  .mlabel { font: 500 10.5px var(--mono); color: var(--dim); flex: none; }
  .grow { flex: 1; }
  .madd { all: unset; cursor: pointer; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 6px; color: var(--dim); opacity: 0; }
  .mhead:hover .madd, .madd:focus-visible { opacity: 1; }
  .madd:hover { color: var(--fg); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .madd:focus-visible { outline: 2px solid var(--accent); }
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
  /* the branch behind the name (views/spaces/branches.ts), quiet like the counts: it takes only what the name leaves,
   *  down to a stub of up to 9 characters (min-width, set per row) – so it ellipsizes before the name does */
  .br { flex: 1 1 0; font: 10.5px var(--mono); color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* hovered, the row's buttons sit at the right edge: the branch ends before them */
  .srow:is(:hover, :focus-within) > .item:has(.br) { padding-right: 32px; }
  .srow:has(.fold):is(:hover, :focus-within) > .item:has(.br) { padding-right: 56px; }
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
  .sname.tight { flex: 0 1 auto; }

  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* data-drop-over: set by sortable while a space hangs over the other list */
  .tree:global([data-drop-over]) { outline: 2px dashed color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 2px; border-radius: 8px; }
  .foot { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .hidden-box { border-radius: var(--r-md, 10px); }
  .hidden-box:global([data-drop-over]) { background: color-mix(in srgb, var(--accent) 12%, var(--side)); }
  .hidden-box.empty .cap { opacity: .7; }
  /* the hidden list reads quieter than the user's own spaces above */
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
