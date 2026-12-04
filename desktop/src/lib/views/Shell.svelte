<script lang="ts">
  import { alertAsk } from "$lib/ask.svelte";
  // Hollr desktop shell (the main window, Hollr Next): the sidebar (machines, navigation, the machine's spaces or
  // all chats, plugins, the Live card, settings) and the current view below the top bar on the right.
  import { onMount, tick, untrack } from "svelte";
  import { t } from "$lib/i18n";
  import { invoke } from "@tauri-apps/api/core";
  import { settings } from "$lib/settings.svelte";
  import {
    allPanes, app, back, dialogs, drafts, findPane, go, listenFeeds, loadServers, mySessions, nav, pluginsRoute, poll, refresh, refreshSpaces,
    serverById, tabName,
  } from "$lib/store.svelte";
  import SpacesSidebar from "$lib/components/SpacesSidebar.svelte";
  import ChatList from "$lib/components/ChatList.svelte";
  import { sandcastleSections, spaceStatus } from "$lib/views/spaces/sandcastle.svelte";
  import { revealMode } from "$lib/views/spaces/reveal";
  import { requestReveal } from "$lib/views/spaces/revealState.svelte";
  import type { FullSpace } from "$lib/views/spaces/spaces";
  import WorkspaceTabs from "$lib/components/WorkspaceTabs.svelte";
  import MachineSwitcher from "$lib/components/MachineSwitcher.svelte";
  import LiveCard from "$lib/components/LiveCard.svelte";
  import TopBar from "$lib/components/TopBar.svelte";
  import AgentView from "$lib/components/AgentView.svelte";
  import PairDialog from "$lib/components/PairDialog.svelte";
  import * as api from "$lib/api";
  import { currentServer } from "$lib/currentServer.svelte";
  import Inbox from "$lib/views/Inbox.svelte";
  import Agents from "$lib/views/Agents.svelte";
  import Spaces from "$lib/views/Spaces.svelte";
  import SpaceDetail from "$lib/views/SpaceDetail.svelte";
  import Settings from "$lib/views/Settings.svelte";
  import ServerInfo from "$lib/views/ServerInfo.svelte";
  import Tools from "$lib/views/Tools.svelte";
  import Worktrees from "$lib/views/Worktrees.svelte";
  import Plugins from "$lib/views/Plugins.svelte";
  import PluginView from "$lib/views/PluginView.svelte";
  import NewSpaceDialog from "$lib/views/NewSpaceDialog.svelte";
  import Notifier from "$lib/views/Notifier.svelte";
  import AppLock from "$lib/components/AppLock.svelte";
  import TipsTour from "$lib/components/TipsTour.svelte";
  import ReadAloud from "$lib/components/ReadAloud.svelte";
  import AskDialog from "$lib/components/AskDialog.svelte";
  import { startDiagnostics } from "$lib/diag";
  startDiagnostics();
  import CommandPalette from "$lib/components/CommandPalette.svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { pendingTips, tour } from "$lib/tips.svelte";
  import { inbox, inboxEntries, markSeen, trackInbox } from "$lib/inbox.svelte";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { needsYou } from "$lib/views/inbox/sections";
  import { startMachines } from "$lib/machines.svelte";
  import { startUpdater } from "$lib/updater.svelte";
  import UpdatePill from "$lib/components/UpdatePill.svelte";

  const zoomBy = (d: number) => (settings.zoom = Math.round(Math.min(1.6, Math.max(0.7, settings.zoom + d)) * 100) / 100);

  // pinned plugins of servers still paired; same name on two servers → the server label tells them apart
  const pinned = $derived(settings.pinnedPlugins.filter((p) => serverById(p.server)));
  const pinnedNames = $derived(pinned.reduce((m, p) => m.set(p.name, (m.get(p.name) ?? 0) + 1), new Map<string, number>()));
  const pinnedActive = $derived(nav.route.view === "plugin" && pinned.some((p) => nav.route.view === "plugin" && p.server === nav.route.server && p.id === nav.route.id));
  const serverLabel = (id: string) => serverById(id)?.label ?? id;

  // A plugin page once opened stays mounted (hidden while another view shows): going to a chat and back finds
  // it exactly as left – filters, open ticket panel, scroll – instead of a freshly loaded board.
  type KeptPlugin = { server: string; id: string; open?: string; repo?: string; ask?: number; show?: "runs" };
  let keptPlugins = $state<KeptPlugin[]>([]);
  $effect(() => {
    const r = nav.route;
    if (r.view !== "plugin") return;
    const next: KeptPlugin = { server: r.server, id: r.id, open: r.open, repo: r.repo, ask: r.ask, show: r.show };
    untrack(() => {
      const i = keptPlugins.findIndex((k) => k.server === next.server && k.id === next.id);
      if (i < 0) keptPlugins.push(next);
      else keptPlugins[i] = next;
    });
  });
  const showsPlugin = (k: KeptPlugin) => nav.route.view === "plugin" && nav.route.server === k.server && nav.route.id === k.id;

  // A ticket opened away from the board (⌘K, a key in the chat, Kontext) peeks: the plugin's kept page – the same
  // frame, loaded with the ticket if it isn't kept yet – becomes a drawer over the view; the view underneath stays.
  $effect(() => {
    const p = nav.peek;
    if (!p) return;
    const next: KeptPlugin = { server: p.server, id: p.id, open: p.open, repo: p.repo, ask: p.ask };
    untrack(() => {
      const i = keptPlugins.findIndex((k) => k.server === next.server && k.id === next.id);
      if (i < 0) keptPlugins.push(next);
      else keptPlugins[i] = next;
    });
  });
  const peeking = (k: KeptPlugin) => nav.peek?.server === k.server && nav.peek.id === k.id;
  /** the drawer header's ticket: `KEY:n` → KEY, `:n` → #n */
  const peekTicket = (open: string) => {
    const [key, n] = open.split(":");
    return key || (n ? `#${n}` : "");
  };
  const closePeek = () => (nav.peek = null);
  // the focus leaves the chat (its Esc, its terminal) for the drawer
  $effect(() => {
    if (nav.peek) tick().then(() => document.querySelector<HTMLElement>(".kept.peek")?.focus());
  });

  function onKey(e: KeyboardEvent) {
    // Esc ends a peek – unless another dialog (opened over it) takes the key
    if (e.key === "Escape" && nav.peek && !palette && !document.querySelector('[role="dialog"]:not(.peek)')) {
      e.preventDefault();
      return closePeek();
    }
    const mod = e.metaKey || e.ctrlKey;
    // ⌘\ – also where „\“ needs ⌥ (German keyboards: ⌥⇧7)
    if (mod && (e.key === "\\" || (e.code === "Backslash" && !e.altKey))) {
      e.preventDefault();
      return toggleSide();
    }
    // ⌘⌥1…9 switch machines (MachineSwitcher)
    if (!mod || e.altKey) return;
    const k = e.key;
    if (k === "=" || k === "+") zoomBy(0.1);
    else if (k === "-") zoomBy(-0.1);
    else if (k === "0") settings.zoom = 1;
    else if (k === "n" && app.servers.length) dialogs.newSession = {};
    else if (k === "k") palette = !palette;
    else if (k === ",") go({ view: "settings" });
    else if (k === "1") go({ view: "inbox" });
    else if (k === "2") go({ view: "spaces" });
    // ⌘[ while typing belongs to the text field (drafts keep the text on the other shortcuts)
    else if (k === "[" && !typing(e.target)) back();
    else return;
    e.preventDefault();
  }

  const typing = (el: EventTarget | null) =>
    el instanceof HTMLElement && (el.matches("input, textarea, select") || el.isContentEditable);

  /** a closed session: forget it, and leave its view if it is still showing */
  function onClosed(id: string) {
    mySessions.remove(id);
    const r = nav.route;
    if (r.view === "agent" && `${r.server}|${r.pane}` === id) back();
    refresh();
  }

  onMount(() => {
    loadServers().then(() => refreshSpaces());
    tour.tips = pendingTips();
    let unlisten = () => {};
    listenFeeds().then((off) => (unlisten = off)).catch(() => {});
    const timer = setInterval(poll, 5000);
    // the same machines and own settings as the user's other devices (a newly paired server's feed coming up
    // syncs too)
    const stopMachines = startMachines();
    const stopUpdater = startUpdater();
    return () => {
      clearInterval(timer);
      unlisten();
      stopMachines();
      stopUpdater();
    };
  });

  // the menu bar item (src-tauri/src/awake.rs) speaks the app's language; re-sent when it changes
  $effect(() => {
    void invoke("awake_texts", {
      texts: {
        toggle: t("Zugeklappt wach bleiben"),
        statusOff: t("Schläft zugeklappt (wie gewohnt)"),
        statusOn: t("Bleibt zugeklappt wach – vom iPhone erreichbar"),
        // {pct} is filled in by the menu itself
        statusLow: t("Akku unter {pct} % – darf jetzt schlafen"),
        statusFailed: t("Ließ sich nicht umstellen"),
        open: t("Hollr öffnen"),
        quit: t("Hollr beenden"),
        prompt: t("Hollr möchte einstellen dürfen, ob der Mac zugeklappt schläft."),
      },
    }).catch(() => {});
  });

  // "Braucht dich": note when agents start waiting (on every tree refresh); the count goes on the Inbox item
  $effect(() => {
    for (const s of app.servers) void app.trees[s.id];
    untrack(() => trackInbox());
  });
  /** the Inbox header's „… brauchen dich“: questions, Freigaben and waiting agents of the machine(s) in view */
  const needsCount = $derived(inboxEntries().filter((e) => needsYou(e.kind) && (!machineFilter() || e.ref.server.id === machineFilter())).length);

  // the session in front of the user: its result counts as seen on every device ("Braucht dich" drops it here and
  // on the phone). Re-run on every tree refresh and inbox tick, so a result that comes in while it's open is seen
  // too. Navigating to a session also uses up its hand-made "unread" mark (not the re-runs while it stays open).
  let lastOpened = "";
  $effect(() => {
    const r = nav.route;
    void inbox.now;
    if (r.view !== "agent" && r.view !== "space") return void (lastOpened = "");
    void app.trees[r.server];
    if (document.visibilityState !== "visible") return;
    untrack(() => {
      const panes = allPanes(r.server)
        .filter((p) => (r.view === "agent" ? p.pane.pane === r.pane : p.workspace.id === r.ws))
        .map((p) => p.pane);
      if (!panes.length) return; // not loaded yet: the next tree refresh comes back here
      const key = r.view === "agent" ? `a|${r.server}|${r.pane}` : `s|${r.server}|${r.ws}`;
      markSeen(r.server, panes, key !== lastOpened);
      lastOpened = key;
    });
  });

  // Inbox (the start tab), Spaces and ⌘K are the navigation: sessions and spaces live in the sidebar below, the
  // "Alle Sitzungen" list stays reachable through the command palette
  let palette = $state(false);

  const current = $derived(nav.route.view === "agent" ? findPane(nav.route.server, nav.route.pane) : undefined);
  // the space was closed or taken off the list: don't keep its terminal on screen
  $effect(() => {
    const r = nav.route;
    if (r.view === "agent") {
      if (!app.loaded[r.server]) return;
      void app.trees[r.server];
      if (!findPane(r.server, r.pane)) untrack(() => go({ view: "inbox" }));
    } else if (r.view === "space") {
      const list = app.spaces[r.server] as { id: string }[] | undefined;
      if (list && !list.some((s) => s.id === r.ws)) untrack(() => go({ view: "inbox" }));
    }
  });
  /** the space view's herdr workspace, for its tab bar (none while the tree loads or nothing runs there) */
  const spaceWs = $derived.by(() => {
    const r = nav.route;
    return r.view === "space" ? app.trees[r.server]?.find((w) => w.id === r.ws) : undefined;
  });
  const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl+";

  // ---- the sidebar below the navigation: the spaces of the machine in scope, its chats, or its Sandcastle runs and
  // grills (remembered)
  type SideMode = "spaces" | "chats" | "sandcastle";
  const SIDE_MODE = "hollr.sidebar.mode";
  const savedMode = localStorage.getItem(SIDE_MODE);
  let sideMode = $state<SideMode>(savedMode === "chats" || savedMode === "sandcastle" ? savedMode : "spaces");
  function setSideMode(m: SideMode) {
    sideMode = m;
    try {
      localStorage.setItem(SIDE_MODE, m);
    } catch {}
  }
  /** the Sandcastle switch's count: what waits for you or runs, on any machine – amber while something waits */
  const sandcastle = $derived(sandcastleSections());
  const sandcastleBusy = $derived(sandcastle.waiting.length + sandcastle.active.length);

  // A jump to another session or space (Inbox, ⌘K, a notification, the Kontext panel, …) shows it in the sidebar: the
  // mode that lists it, its folds opened, scrolled to (reveal.ts; the lists take the request). Only when the target
  // changes – a mode picked by hand afterwards stays – and not for the session the app starts on. The machine scope
  // follows by itself: a picked machine is the current server, which follows the open session (currentServer.svelte.ts).
  const bootRoute = nav.route;
  let revealed = "";
  $effect(() => {
    const r = nav.route;
    if (r.view !== "agent" && r.view !== "space") return;
    const server = r.server;
    const pane = r.view === "agent" ? r.pane : undefined;
    const ws = r.view === "agent" ? findPane(server, r.pane)?.workspace.id : r.ws;
    const spaces = app.spaces[server] as FullSpace[] | undefined;
    if (!ws || !spaces) return; // shown once the machine's sessions and spaces are there
    const key = `${server}|${pane ?? ws}`;
    if (key === revealed) return;
    revealed = key;
    if (r === bootRoute) return;
    untrack(() => {
      const sp = spaces.find((s) => s.id === ws);
      const mode = revealMode(sp, !!sp?.hidden && spaceStatus(server, sp) !== "blocked");
      if (mode !== sideMode) setSideMode(mode);
      requestReveal({ mode, server, ws, ...(pane ? { pane } : {}) });
    });
  });

  // ---- the sidebar shown or hidden (⌘\), remembered per computer
  const SIDE_HIDDEN = "hollr.sidebar.hidden";
  let sideHidden = $state(localStorage.getItem(SIDE_HIDDEN) === "1");
  function toggleSide() {
    sideHidden = !sideHidden;
    try {
      localStorage.setItem(SIDE_HIDDEN, sideHidden ? "1" : "0");
    } catch {}
  }
  /** macOS: the traffic lights sit in the window's top-left corner (overlay title bar, tauri.conf.json) */
  const mac = navigator.platform.toLowerCase().includes("mac");

  // ---- sidebar width: drag its right edge (double-click resets), remembered per computer
  const SW = "hollr.sidebarWidth";
  const SIDE_DEFAULT = 248;
  let sideWidth = $state(Number(localStorage.getItem(SW)) || SIDE_DEFAULT);
  const clampSide = (w: number) => Math.round(Math.min(Math.max(w, 200), Math.min(640, window.innerWidth * 0.5)));
  const saveSide = () => {
    try {
      localStorage.setItem(SW, String(sideWidth));
    } catch {}
  };
  function startSideResize(e: PointerEvent) {
    const startX = e.clientX;
    const start = sideWidth;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => (sideWidth = clampSide(start + ev.clientX - startX));
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      saveSide();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  }

  // „Neue Sitzung“: no dialog – a terminal tab right away, in the current space (else a new one in ~)
  let opening = false;
  $effect(() => {
    const req = dialogs.newSession;
    if (!req) return;
    untrack(() => {
      dialogs.newSession = null;
      if (opening) return;
      const r = nav.route;
      const server = req.server ?? (r.view === "agent" || r.view === "space" ? r.server : currentServer());
      if (!server) return;
      const ws = req.ws ?? (r.view === "space" && r.server === server ? r.ws
        : r.view === "agent" && r.server === server ? findPane(server, r.pane)?.workspace.id : undefined);
      opening = true;
      api.newChat(server, { kind: "shell", label: t("Terminal"), ...(ws ? { workspace: ws } : {}) })
        .then(async (pane) => { await refresh(server); go({ view: "agent", server, pane }); })
        .catch((e) => void alertAsk(t("Fehler"), e instanceof Error ? e.message : String(e)))
        .finally(() => (opening = false));
    });
  });
</script>

<!-- files dropped next to the composer must not replace the app with the file (drop target: Composer) -->
<svelte:window onkeydown={onKey} ondragover={(e) => e.dataTransfer?.types.includes("Files") && e.preventDefault()}
  ondrop={(e) => e.dataTransfer?.types.includes("Files") && e.preventDefault()} />

<main class:nosidebar={sideHidden} style:grid-template-columns={sideHidden ? "minmax(0, 1fr)" : `${sideWidth}px minmax(0, 1fr)`}>
  <!-- hidden with ⌘\ but kept mounted: the machine switcher keeps its shortcuts (⌘⌥1…9) and remembers the session
       opened per machine, the spaces list its safety-net poll -->
  <aside aria-hidden={sideHidden}>
    <!-- the traffic lights' row (macOS overlay title bar): moves the window -->
    <div class="lights" class:mac data-tauri-drag-region>
      <button class="icon" title="{t('Seitenleiste ausblenden')} ({mod}\)" aria-label={t("Seitenleiste ausblenden")} onclick={toggleSide}>
        <Icon name="sidebar" size={16} /></button>
    </div>
    <MachineSwitcher />
    <nav>
      <button class="nav" class:active={nav.route.view === "inbox" || nav.route.view === "agents"} title="{t('Inbox')} ({mod}1)" onclick={() => go({ view: "inbox" })}>
        <Icon name="inbox" size={16} /><span class="grow">{t("Inbox")}</span>
        {#if needsCount}<span class="count" title={t("Braucht dich")}>{needsCount}</span>{/if}
      </button>
      <button class="nav" class:active={nav.route.view === "spaces"} title="{t('Spaces')} ({mod}2)" onclick={() => go({ view: "spaces" })}>
        <Icon name="layers" size={16} /><span class="grow">{t("Spaces")}</span>
      </button>
      <button class="nav" class:active={nav.route.view === "worktrees"} title={t("Worktrees & Speicher")} onclick={() => go({ view: "worktrees" })}>
        <Icon name="drive" size={16} /><span class="grow">{t("Worktrees")}</span>
      </button>
      <button class="nav" class:active={palette} onclick={() => (palette = true)}>
        <Icon name="search" size={16} /><span class="grow">{t("Suche")}</span><kbd>{mod}K</kbd>
      </button>
    </nav>

    {#snippet modeToggle()}
      <span class="mode" role="radiogroup" aria-label={t("Seitenleiste: Spaces, Chats oder Läufe & Grills")}>
        {#each [["spaces", t("Spaces"), "layers"], ["chats", t("Chats"), "message"], ["sandcastle", t("Läufe & Grills"), "castle"]] as const as [m, label, icon] (m)}
          {@const n = m === "sandcastle" ? sandcastleBusy : 0}
          <button role="radio" aria-checked={sideMode === m} class:on={sideMode === m} class:wide={n > 0}
            title={n ? t("{label} · {n} laufen oder warten", { label, n }) : label} aria-label={label}
            onclick={() => setSideMode(m)}><Icon name={icon} size={12} />{#if n}<span class="mode-n" class:waits={sandcastle.waiting.length > 0}>{n}</span>{/if}</button>
        {/each}
      </span>
    {/snippet}

    <div class="list">
      <div class="keep" class:off={sideMode === "chats"}>
        <SpacesSidebar {modeToggle} mode={sideMode === "sandcastle" ? "sandcastle" : "spaces"} />
      </div>
      {#if sideMode === "chats"}
        <ChatList {modeToggle} />
      {/if}
      <div class="plugins">
        <div class="cap">{t("Plugins")}</div>
        <button class="nav" class:active={nav.route.view === "plugins" || (nav.route.view === "plugin" && !pinnedActive)} onclick={() => go(pluginsRoute())}>
          <Icon name="puzzle" size={16} /><span class="grow">{t("Plugins")}</span>
        </button>
        {#each pinned as p (`${p.server}|${p.id}`)}
          <button class="nav" class:active={nav.route.view === "plugin" && nav.route.server === p.server && nav.route.id === p.id}
            title={`${p.name} · ${serverLabel(p.server)}`} onclick={() => go({ view: "plugin", server: p.server, id: p.id })}>
            <Icon name={/sandcastle/i.test(p.id + p.name) ? "castle" : "pin"} size={16} /><span class="grow ellipsis">{p.name}</span>
            {#if pinnedNames.get(p.name)! > 1}<span class="pin-srv">{serverLabel(p.server)}</span>
            <!-- the Sandcastle plugin is the board; the sidebar's „Läufe & Grills“ is what runs -->
            {:else if /sandcastle/i.test(p.id + p.name)}<span class="pin-srv">{t("Board")}</span>{/if}
          </button>
        {/each}
      </div>
    </div>

    <div class="bottom">
      <UpdatePill />
      <LiveCard />
      <button class="me" class:active={nav.route.view === "settings"} title="{t('Einstellungen')} ({mod},)" onclick={() => go({ view: "settings" })}>
        <span class="avatar"><Icon name="gear" size={14} /></span>
        <span class="grow">{t("Einstellungen")}</span>
        <kbd>{mod},</kbd>
      </button>
    </div>
    <div class="sidegrip" role="separator" aria-orientation="vertical" aria-label={t("Seitenleiste breiter / schmaler")}
      title={t("Ziehen: Breite ändern · Doppelklick: zurücksetzen")} onpointerdown={startSideResize}
      ondblclick={() => { sideWidth = SIDE_DEFAULT; saveSide(); }}></div>
  </aside>

  <section class="main">
    <TopBar {sideHidden} onToggleSide={toggleSide} onSearch={() => (palette = true)} />
    <div class="view">
      {#if nav.peek}
        <button class="scrim" aria-label={t("Schließen")} onclick={closePeek}></button>
      {/if}
      {#each keptPlugins as k (`${k.server}|${k.id}`)}
        <!-- peeking: the same container as a drawer (classes only – moving the frame would reload it) -->
        <div class="kept" class:off={!showsPlugin(k) && !peeking(k)} class:peek={peeking(k)} aria-hidden={!showsPlugin(k) && !peeking(k)}
          role={peeking(k) ? "dialog" : undefined} aria-label={peeking(k) ? t("Ticket") : undefined} tabindex="-1">
          {#if peeking(k) && nav.peek}
            <header class="peekhead">
              <Icon name="castle" size={15} />
              <b>{t("Ticket")}</b>
              <span class="peeksub ellipsis">{peekTicket(nav.peek.open)} · {serverLabel(k.server)}</span>
              <span class="grow"></span>
              <button class="peekbtn" onclick={() => go({ view: "plugin", server: k.server, id: k.id })}>
                <Icon name="grid" size={14} />{t("Im Board öffnen")}
              </button>
              <kbd>Esc</kbd>
              <button class="icon" title={t("Schließen (Esc)")} aria-label={t("Schließen")} onclick={closePeek}><Icon name="x" size={15} /></button>
            </header>
          {/if}
          <PluginView server={k.server} id={k.id} open={k.open} repo={k.repo} ask={k.ask} show={k.show} peek={peeking(k)} />
        </div>
      {/each}
      {#if nav.route.view === "agent"}
        {#if current}
          <!-- the session renders its space's tab bar itself: its tools (Chat/Terminal, Git, Browser, Info) sit in it -->
          {#key `${nav.route.server}|${nav.route.pane}`}
            <AgentView server={nav.route.server} pane={current.pane} workspace={current.workspace} title={tabName(current.tab.label, current.workspace.label)}
              open={nav.route.open} url={nav.route.url} {onClosed} />
          {/key}
        {:else}
          <div class="empty">{app.loaded[nav.route.server] ? t("Sitzung nicht mehr vorhanden.") : t("Lädt …")}</div>
        {/if}
      {:else if nav.route.view === "inbox"}
        <Inbox />
      {:else if nav.route.view === "agents"}
        <Agents />
      {:else if nav.route.view === "spaces"}
        <Spaces />
      {:else if nav.route.view === "space"}
        <div class="agentwrap">
          <div>{#if spaceWs}<WorkspaceTabs server={nav.route.server} workspace={spaceWs} />{/if}</div>
          <SpaceDetail server={nav.route.server} ws={nav.route.ws} />
        </div>
      {:else if nav.route.view === "settings"}
        <Settings page={nav.route.page} />
      {:else if nav.route.view === "serverinfo"}
        <ServerInfo server={nav.route.server} />
      {:else if nav.route.view === "tools"}
        <Tools server={nav.route.server} />
      {:else if nav.route.view === "worktrees"}
        <Worktrees />
      {:else if nav.route.view === "plugins"}
        <Plugins />
      {:else if nav.route.view === "plugin"}
        <!-- shown by its kept page above -->
      {/if}
    </div>
  </section>
</main>

<Notifier />
<!-- read aloud: the button next to selected chat / terminal text, ⌘⇧S, the stop pill -->
<ReadAloud />
<AskDialog />
{#if dialogs.pair}
  <PairDialog onClose={() => (dialogs.pair = false)} onPaired={() => { dialogs.pair = false; loadServers(); }} />
{/if}
{#if dialogs.newSpace}
  <NewSpaceDialog preset={dialogs.newSpace} onClose={() => (dialogs.newSpace = null)} />
{/if}
{#if palette}
  <CommandPalette onClose={() => (palette = false)} />
{/if}
{#if tour.tips}
  <TipsTour tips={tour.tips} onClose={() => (tour.tips = null)} />
{/if}
<!-- last: covers everything above while locked -->
<AppLock />

<style>
  main { display: grid; height: 100vh; background: var(--bg); }
  aside { position: relative; background: var(--side); display: flex; flex-direction: column; gap: 14px; min-height: 0; min-width: 0;
    padding: 0 10px 12px; box-sizing: border-box; }
  .nosidebar aside { display: none; }
  .sidegrip { position: absolute; top: 0; bottom: 0; right: -3px; width: 6px; cursor: col-resize; z-index: 5; }
  .sidegrip:hover, .sidegrip:active { background: color-mix(in srgb, var(--accent) 60%, transparent); }
  /* 40 px: the macOS traffic lights sit at its left (overlay title bar), the sidebar toggle at its right */
  .lights { display: flex; align-items: center; justify-content: flex-end; height: 40px; padding: 0 4px; flex: none; }
  .icon { all: unset; cursor: pointer; width: 28px; height: 28px; display: grid; place-items: center; border-radius: var(--r-md, 10px); color: var(--muted); }
  .icon:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); color: var(--fg); }
  .icon:focus-visible, .nav:focus-visible, .me:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  nav { display: grid; gap: 2px; flex: none; }
  .nav { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px;
    border-radius: var(--r-md, 10px); color: var(--muted); font-size: 13px; font-weight: 500; min-width: 0; }
  .nav:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); color: var(--fg); }
  .nav.active { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); color: var(--fg); }
  .grow { flex: 1; min-width: 0; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  kbd { font: 11px var(--mono); color: var(--dim); }
  .pin-srv { font-size: 11px; color: var(--dim); white-space: nowrap; }
  /* amber: sessions waiting for you */
  .count { min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; display: inline-flex; align-items: center;
    justify-content: center; font-size: 11px; font-weight: 650; font-variant-numeric: tabular-nums; color: var(--orange);
    background: color-mix(in srgb, var(--orange) 18%, transparent); }
  /* spaces (or chats) and plugins scroll; navigation above and the Live card below stay */
  .list { flex: 1; min-height: 0; overflow-y: auto; margin: 0 -10px; padding: 0 10px 4px; display: flex; flex-direction: column; gap: 14px; }
  .keep { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .keep.off { display: none; }
  .plugins { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .cap { display: flex; align-items: center; height: 26px; padding: 0 10px; color: var(--dim); font-size: 11px; font-weight: 600;
    letter-spacing: .6px; text-transform: uppercase; }
  /* the Spaces / Chats / Sandcastle switch in the caption; Sandcastle's count of what runs or waits beside its icon */
  .mode { display: inline-flex; padding: 2px; gap: 1px; border-radius: 99px; background: var(--raised); text-transform: none; letter-spacing: 0; }
  .mode button { all: unset; cursor: pointer; width: 20px; height: 18px; display: grid; place-items: center; border-radius: 99px; color: var(--dim); }
  .mode button.wide { width: auto; display: inline-flex; gap: 3px; padding: 0 6px 0 5px; }
  .mode button:hover { color: var(--fg); }
  .mode button.on { background: var(--elevated, var(--card)); color: var(--fg); }
  .mode button:focus-visible { outline: 2px solid var(--accent); }
  .mode-n { font: 700 10px var(--mono); color: var(--purple); }
  .mode-n.waits { color: var(--orange); }
  .bottom { display: grid; gap: 10px; flex: none; }
  .me { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 6px;
    border-radius: var(--r-md, 10px); font-size: 13px; color: var(--muted); }
  .me:hover, .me.active { color: var(--fg); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .avatar { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; flex: none; color: #fff;
    background: linear-gradient(135deg, var(--blue), var(--purple)); }
  .main { min-width: 0; min-height: 0; overflow: hidden; display: grid; grid-template-rows: auto minmax(0, 1fr); }
  /* isolated: the peek scrim and drawer stay above whatever the routed view layers inside */
  .view { position: relative; isolation: isolate; min-width: 0; min-height: 0; overflow: hidden; display: grid; grid-template-rows: minmax(0, 1fr); }
  /* kept plugin pages and the routed view share the one cell */
  .view > :global(*) { grid-area: 1 / 1; }
  .kept { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); }
  /* not display:none – the frame keeps its layout, so its scroll positions survive */
  .kept.off { visibility: hidden; pointer-events: none; }
  /* a peeked ticket (design: Hollr Next „Chat · Ticket als Overlay“): the kept page as a right drawer over the view */
  .scrim { all: unset; grid-area: 1 / 1; z-index: 40; background: var(--scrim); animation: fade 0.15s ease-out; }
  .kept.peek { position: relative; z-index: 41; justify-self: end; width: min(760px, 62%); grid-template-rows: auto minmax(0, 1fr);
    background: var(--bg); border-left: 1px solid var(--border); box-shadow: var(--shadow-overlay); outline: none; animation: drawer 0.18s ease-out; }
  .peekhead { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 14px; color: var(--muted); border-bottom: 1px solid var(--border);
    background: var(--side); min-width: 0; }
  .peekhead b { color: var(--fg); font-size: 13px; font-weight: 600; }
  .peeksub { font-size: 12px; color: var(--dim); min-width: 0; }
  .peekbtn { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: var(--r-md, 10px);
    font-size: 12px; font-weight: 500; color: var(--fg); background: var(--raised); box-shadow: inset 0 0 0 1px var(--border); white-space: nowrap; flex: none; }
  .peekbtn:hover { background: var(--wash, color-mix(in srgb, var(--fg) 8%, transparent)); }
  .peekbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes drawer { from { transform: translateX(24px); opacity: 0; } }
  .agentwrap { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; }
  .empty { height: 100%; display: grid; place-items: center; color: var(--muted); }
</style>
