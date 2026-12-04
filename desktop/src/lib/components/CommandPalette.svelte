<script lang="ts">
  // ⌘K: one search over every session (all servers, the ones that need you first), the current server's spaces
  // and the app's commands with their shortcuts – it replaces the long ⋯ menu as the place to find things, and
  // keeps the old "Agents" and "Spaces" lists reachable. Every typed word has to match (palette.ts). From two
  // characters on it also asks the Sandcastle board's ticket search (JIRA tickets, GitHub issues) on the server
  // that has the plugin. ↑↓ / Tab choose, ↩ runs, Esc closes.
  import { tick } from "svelte";
  import { statusLabel, t } from "$lib/i18n";
  import { allPanes, app, dialogs, findPane, go, lastTabRoute, nav, openTicket, tabName } from "$lib/store.svelte";
  import { canFork, startContextChat } from "$lib/contextChat.svelte";
  import { currentServer } from "$lib/currentServer.svelte";
  import { statusRank } from "$lib/views/dashboard/util";
  import { matchItems } from "$lib/palette";
  import { boardServer, searchTickets } from "$lib/plugins";
  import type { FullSpace } from "$lib/views/spaces/spaces";
  import Icon from "./git/Icon.svelte";

  let { onClose }: { onClose: () => void } = $props();

  type Item = { id: string; label: string; sub?: string; icon?: string; status?: string; kbd?: string; run: () => void };
  const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl+";

  const sessions = $derived(
    app.servers.flatMap((s) => allPanes(s.id)).filter((r) => r.pane.agent || r.pane.status !== "unknown")
      .sort((a, b) => statusRank(a) - statusRank(b))
      .map((r): Item => ({
        id: `s:${r.id}`, label: tabName(r.tab.label, r.workspace.label), status: r.pane.status,
        sub: [r.workspace.label, r.server.label, r.pane.agent ? statusLabel(r.pane.status) : t("Terminal")].join(" · "),
        run: () => go({ view: "agent", server: r.server.id, pane: r.pane.pane }),
      })),
  );
  const spaces = $derived(
    ((app.spaces[currentServer()] ?? []) as FullSpace[]).map((sp): Item => ({
      id: `w:${sp.id}`, label: sp.label, icon: "space", sub: [app.servers.find((s) => s.id === currentServer())?.label, sp.git?.branch].filter(Boolean).join(" · "),
      run: () => go(lastTabRoute(currentServer(), sp.id) ?? { view: "space", server: currentServer(), ws: sp.id }),
    })),
  );
  /** the session on screen, when a chat with its context can be started */
  const forkable = $derived.by(() => {
    const r = nav.route;
    const p = r.view === "agent" ? findPane(r.server, r.pane) : undefined;
    return p && canFork(p.pane) ? p : undefined;
  });
  const commands = $derived<Item[]>([
    { id: "c:new", label: t("Neue Sitzung"), icon: "plus", kbd: `${mod}N`, run: () => (dialogs.newSession = {}) },
    ...(forkable
      ? [{ id: "c:fork", label: t("Neuer Chat mit Kontext"), sub: tabName(forkable.tab.label, forkable.workspace.label), icon: "chat-plus", kbd: `${mod}${mod === "⌘" ? "⇧" : "Shift+"}L`,
          run: () => void startContextChat(forkable.server.id, forkable.pane.pane) }]
      : []),
    { id: "c:inbox", label: t("Inbox"), icon: "inbox", kbd: `${mod}1`, run: () => go({ view: "inbox" }) },
    // the server's page; ⌘⌥1…9 switches to the server itself (its last session), so no shortcut here
    ...app.servers.map((s): Item => ({
      id: `c:srv:${s.id}`, label: t("Server-Info: {server}", { server: s.label }), icon: "server",
      run: () => go({ view: "serverinfo", server: s.id }),
    })),
    { id: "c:agents", label: t("Alle Agents"), icon: "list", run: () => go({ view: "agents" }) },
    { id: "c:spaces", label: t("Alle Spaces"), icon: "space", kbd: `${mod}2`, run: () => go({ view: "spaces" }) },
    { id: "c:cleanup", label: t("Aufräumen"), sub: t("Worktrees, Docker, Caches und Prozesse – was Platte und Speicher frisst"), icon: "drive", run: () => go({ view: "cleanup" }) },
    { id: "c:worktrees", label: t("Aufräumen › Worktrees"), sub: t("Alle Worktrees mit Größe, Aufräumbare entfernen"), icon: "drive", run: () => go({ view: "cleanup", tab: "worktrees" }) },
    { id: "c:docker", label: t("Aufräumen › Docker"), sub: t("Images, Container, Volumes, Build-Cache und Testserver-Stacks"), icon: "drive", run: () => go({ view: "cleanup", tab: "docker" }) },
    { id: "c:caches", label: t("Aufräumen › Caches"), sub: t("Caches von bun, npm, Homebrew, Xcode & Co. mit ihrem eigenen Befehl leeren"), icon: "drive", run: () => go({ view: "cleanup", tab: "caches" }) },
    { id: "c:git", label: t("Aufräumen › Git"), sub: t("Remote- und lokale Branches, Stashes, .git und GitHub-Actions-Speicher aufräumen"), icon: "branch", run: () => go({ view: "cleanup", tab: "git" }) },
    { id: "c:newspace", label: t("Neuer Space"), icon: "plus", run: () => (dialogs.newSpace = {}) },
    { id: "c:pair", label: t("Server koppeln"), icon: "plus", run: () => (dialogs.pair = true) },
    { id: "c:settings", label: t("Einstellungen"), icon: "sliders", kbd: `${mod},`, run: () => go({ view: "settings" }) },
  ]);

  // the last search stays: opening the palette again shows it (selected, so typing starts a new one)
  const LAST_QUERY = "hollr.palette.query";
  let query = $state(localStorage.getItem(LAST_QUERY) ?? "");
  let sel = $state(0);
  let input = $state<HTMLInputElement>();
  $effect(() => void tick().then(() => {
    input?.focus();
    input?.select();
  }));
  $effect(() => {
    try {
      localStorage.setItem(LAST_QUERY, query);
    } catch {}
  });
  function clearQuery() {
    query = "";
    input?.focus();
  }

  // ---- tickets: the board server's search, 250 ms after the last keystroke; a newer query drops older answers
  const board = boardServer(currentServer(), app.servers.map((s) => s.id));
  let tickets = $state<Item[]>([]);
  let ticketsLoading = $state(false);
  let ticketSeq = 0;
  $effect(() => {
    const q = query.trim();
    const seq = ++ticketSeq;
    tickets = [];
    ticketsLoading = false;
    if (q.length < 2) return;
    const timer = setTimeout(async () => {
      const server = await board;
      if (!server || seq !== ticketSeq) return;
      ticketsLoading = true;
      const hits = await searchTickets(server, q).catch(() => []);
      if (seq !== ticketSeq) return;
      ticketsLoading = false;
      tickets = hits.slice(0, 8).map((h): Item => ({
        id: h.kind === "jira" ? `t:${h.key}` : `t:${h.slug}#${h.n}`,
        label: `${h.kind === "jira" ? h.key : `#${h.n}`} · ${h.title}`,
        icon: h.kind === "jira" ? "tag" : "circle",
        sub: `${h.project} · ${t(h.status)}`,
        run: () => openTicket(server, { open: h.kind === "jira" ? `${h.key}:` : `:${h.n}`, repo: h.slug }),
      }));
    }, 250);
    return () => clearTimeout(timer);
  });

  // filter chips: one source at a time, "Alles" shows every group
  let only = $state<string | null>(null);
  const SOURCES = ["Sitzungen", "Spaces", "Tickets", "Befehle"];
  const groups = $derived.by(() => {
    const q = query.trim();
    return [
      { title: t("Sitzungen"), items: matchItems(sessions, q).slice(0, q ? 12 : 6) },
      { title: t("Spaces"), items: matchItems(spaces, q).slice(0, q ? 8 : 4) },
      // the server already matched them: every word in key or title
      { title: t("Tickets"), items: tickets, loading: ticketsLoading },
      { title: t("Befehle"), items: matchItems(commands, q) },
    ].filter((g) => (g.items.length || g.loading) && (!only || g.title === t(only)));
  });
  const flat = $derived(groups.flatMap((g) => g.items));
  $effect(() => {
    void query;
    void only;
    sel = 0;
  });
  // the chosen row stays in sight while ↑↓ walk past the list's edge
  let list = $state<HTMLElement>();
  $effect(() => {
    const id = flat[sel]?.id;
    if (id) list?.querySelector(`[id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  });
  // back to where the palette was opened from (the composer, the terminal …)
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  $effect(() => () => {
    void tick().then(() => {
      if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body)) opener.focus({ preventScroll: true });
    });
  });

  /** the label cut into plain and matched parts: every typed word is highlighted */
  function marks(label: string): { s: string; m: boolean }[] {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [{ s: label, m: false }];
    const low = label.toLowerCase();
    const hit = new Array<boolean>(label.length).fill(false);
    for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) hit.fill(true, i, i + w.length);
    const out: { s: string; m: boolean }[] = [];
    for (let i = 0; i < label.length; i++) {
      const last = out[out.length - 1];
      if (last && last.m === hit[i]) last.s += label[i];
      else out.push({ s: label[i], m: hit[i] });
    }
    return out;
  }

  function run(i: Item | undefined) {
    if (!i) return;
    onClose();
    i.run();
  }
  function onKey(e: KeyboardEvent) {
    const down = e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey);
    const up = e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
    // Tab walks the list too – focus stays in the search field, never behind the overlay
    else if (down) { e.preventDefault(); sel = Math.min(flat.length - 1, sel + 1); }
    else if (up) { e.preventDefault(); sel = Math.max(0, sel - 1); }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); run(flat[Math.min(sel, flat.length - 1)]); }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="overlay" onclick={onClose}>
  <div class="box" role="dialog" aria-modal="true" aria-label={t("Befehle")} tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={onKey}>
    <div class="head">
      <Icon name="find" size={17} />
      <input bind:this={input} bind:value={query} placeholder={t("Sitzung, Space oder Befehl …")} aria-label={t("Suchen …")}
        role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={flat[sel]?.id} />
      {#if query}
        <button class="clear" title={t("Suche löschen")} aria-label={t("Suche löschen")} onclick={clearQuery}><Icon name="x" size={14} /></button>
      {/if}
      <kbd>Esc</kbd>
    </div>
    <div class="chips" role="tablist">
      {#each [null, ...SOURCES] as c (c ?? "all")}
        <button class="chip" role="tab" tabindex="-1" aria-selected={only === c} onclick={() => { only = c; input?.focus(); }}>{t(c ?? "Alles")}</button>
      {/each}
    </div>
    <div class="list" id="palette-list" role="listbox" bind:this={list}>
      {#if !flat.length && !ticketsLoading}<div class="empty">{t("Nichts gefunden")}</div>{/if}
      {#each groups as g (g.title)}
        <div class="group">{g.title}</div>
        {#each g.items as i (i.id)}
          {@const n = flat.indexOf(i)}
          <button class="item" id={i.id} role="option" tabindex="-1" aria-selected={n === sel} onmousemove={() => (sel = n)} onclick={() => run(i)}>
            <span class="ico">{#if i.status}<span class="dot {i.status}"></span>{:else if i.icon}<Icon name={i.icon} size={15} />{/if}</span>
            <span class="label">{#each marks(i.label) as part, k (k)}{#if part.m}<mark>{part.s}</mark>{:else}{part.s}{/if}{/each}</span>
            <span class="sub">{i.sub ?? ""}</span>
            {#if i.kbd}<kbd>{i.kbd}</kbd>{/if}
          </button>
        {/each}
        {#if g.loading}<div class="loading">{t("Suche Tickets …")}</div>{/if}
      {/each}
    </div>
    <div class="foot" aria-label={t("↑↓ wählen · ↩ öffnen · Esc schließen")}>
      <span><kbd>↑</kbd><kbd>↓</kbd> {t("wählen")}</span><span><kbd>↩</kbd> {t("öffnen")}</span><span><kbd>Esc</kbd> {t("schließen")}</span>
    </div>
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; z-index: 60; display: flex; justify-content: center; align-items: flex-start; padding-top: 12vh;
    background: var(--scrim); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); }
  .box { width: min(640px, calc(100% - 32px)); max-height: 70vh; display: flex; flex-direction: column; overflow: hidden; outline: none;
    background: var(--elevated); border: 1px solid var(--border-strong); border-radius: var(--r-dialog); box-shadow: var(--shadow-overlay); }
  .head { display: flex; align-items: center; gap: 12px; padding: 16px 18px 12px; color: var(--dim); }
  .head input { all: unset; flex: 1; min-width: 0; font-size: 17px; color: var(--fg); }
  .head input::placeholder { color: var(--dim); }
  .clear { all: unset; cursor: pointer; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 6px; color: var(--muted); flex: none; }
  .clear:hover { background: var(--wash); color: var(--fg); }
  .clear:focus-visible { outline: 2px solid var(--accent); }
  kbd { font: 600 11px var(--mono); padding: 1px 6px; border-radius: 6px; border: 1px solid var(--border-strong); background: var(--wash); color: var(--muted); white-space: nowrap; }
  .chips { display: flex; gap: 6px; padding: 0 18px 12px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .chip { all: unset; cursor: pointer; height: 26px; padding: 0 11px; display: inline-flex; align-items: center; border-radius: 99px;
    font-size: 12px; font-weight: 550; color: var(--muted); background: var(--wash); border: 1px solid var(--border); }
  .chip:hover { color: var(--fg); }
  .chip[aria-selected="true"] { color: var(--accent); background: var(--accent-soft); border-color: transparent; }
  .list { overflow-y: auto; padding: 6px 8px; }
  .group { padding: 10px 10px 4px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.07em; color: var(--dim); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; width: 100%; padding: 0 12px; min-height: 40px;
    border-radius: var(--r-row); font-size: 13.5px; }
  .item[aria-selected="true"] { background: var(--accent-soft); }
  mark { background: none; color: var(--accent); font-weight: 650; }
  .ico { width: 16px; display: grid; place-items: center; color: var(--muted); flex: none; }
  .dot { width: 7px; height: 7px; border-radius: 50%; box-sizing: border-box; border: 1.5px solid var(--dim); }
  .dot.working { background: var(--purple); border-color: var(--purple); }
  .dot.blocked { background: var(--orange); border-color: var(--orange); }
  .dot.done { background: var(--accent); border-color: var(--accent); }
  .dot.unknown { width: 4px; height: 4px; border: none; background: var(--dim); }
  .label { flex: none; max-width: 55%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { flex: 1; min-width: 0; color: var(--dim); font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .empty { padding: 20px; text-align: center; color: var(--dim); font-size: 13px; }
  .foot { display: flex; gap: 16px; padding: 10px 18px; border-top: 1px solid var(--border); font-size: 11.5px; color: var(--dim); }
  .foot span { display: inline-flex; align-items: center; gap: 4px; }
  .loading { padding: 8px 10px 8px 36px; font-size: 12.5px; color: var(--dim); }
</style>
