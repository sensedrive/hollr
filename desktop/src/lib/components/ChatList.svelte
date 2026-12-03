<script module lang="ts">
  import * as api from "$lib/api";
  import type { ChatEntry } from "$lib/api";

  const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  /** per server: its `chats list`; null = the server has no chats (too old) – kept while the sidebar shows spaces */
  const lists = $state<Record<string, { workspace?: string; chats: ChatEntry[] } | null>>({});
  /** per server: newest list request – an older answer arriving later must not overwrite it */
  const seq: Record<string, number> = {};
  async function load(s: string) {
    const my = (seq[s] = (seq[s] ?? 0) + 1);
    try {
      const r = await api.chats(s);
      if (my === seq[s]) lists[s] = r;
    } catch (e) {
      if (my === seq[s] && msg(e) === "not_allowed") lists[s] = null;
    }
  }
</script>

<script lang="ts">
  // The sidebar in „Chats“ mode: omp chats without a project (`hollr gate chats`) of every server in one list, like
  // ChatGPT's – „Angepinnt“, then by day; open ones are tabs of the server's „Chats“ workspace, a past one is resumed
  // in a new tab. Pins and own titles live in the server's shared doc (chatPins, chatTitles), so the phone shows them
  // too. Servers without the command (not_allowed) just add nothing.
  import { tick, untrack, type Snippet } from "svelte";
  import { lang as uiLang, statusLabel, t } from "$lib/i18n";
  import Icon from "./git/Icon.svelte";
  import LiveMark from "./LiveMark.svelte";
  import ContextMenu from "$lib/views/dashboard/ContextMenu.svelte";
  import { allPanes, app, findPane, go, nav, refresh, refreshSpaces, serverById } from "$lib/store.svelte";
  import { dotStatus } from "$lib/inbox.svelte";
  import { folderOf, relTime, type MenuItem } from "$lib/views/dashboard/util";
  import type { FullSpace } from "$lib/views/spaces/spaces";
  import { currentServer } from "$lib/currentServer.svelte";
  import { shared, type SharedChange, type SharedState } from "$lib/shared.svelte";
  import { ordered } from "$lib/tabOrder";
  import { serverOrder } from "$lib/tabOrders.svelte";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { scrollToReveal } from "$lib/views/spaces/reveal";
  import { reveal, revealKeys, takeReveal } from "$lib/views/spaces/revealState.svelte";
  import { chatItems, groupChats, ownTitle, TITLE_MAX, togglePin, type ChatItem, type GroupKey } from "$lib/chatList";
  import { checkVoice, startVoice, useLocalLive, voiceActive, voiceSession } from "$lib/voice/voice.svelte";

  /** the Spaces / Chats switch, shown in the caption */
  let { modeToggle }: { modeToggle?: Snippet } = $props();

  // the server tabs' order; only the machine picked in the switcher, every one under „Alle“ (machineScope.svelte.ts)
  const servers = $derived(ordered(app.servers, serverOrder.ids, (s) => s.id).map((s) => s.id).filter((s) => !machineFilter() || s === machineFilter()));

  /** the server's Chats workspace: the space it marks as such, else the one its list names */
  const chatWs = (s: string) => ((app.spaces[s] ?? []) as FullSpace[]).find((sp) => sp.origin === "chat")?.id ?? lists[s]?.workspace;
  const openPanes = (s: string) => {
    const ws = chatWs(s);
    return ws ? allPanes(s).filter((r) => r.workspace.id === ws) : [];
  };

  // reloaded per server with its spaces (pushed changes, the safety-net poll, after starting a chat) and when a chat
  // tab opens or closes there
  const seen: Record<string, { spaces: unknown; panes: string }> = {};
  $effect(() => {
    const now = servers.map((s) => ({ s, spaces: app.spaces[s], panes: openPanes(s).map((r) => r.pane.pane).join(" ") }));
    untrack(() => {
      for (const { s, spaces, panes } of now) {
        if (seen[s]?.spaces === spaces && seen[s]?.panes === panes) continue;
        seen[s] = { spaces, panes };
        void load(s);
      }
    });
  });

  /** servers that have chats, in the tabs' order */
  const capable = $derived(servers.filter((s) => lists[s]));
  const pending = $derived(servers.some((s) => lists[s] === undefined));

  const items = $derived(chatItems(capable.map((s) => ({
    server: s,
    chats: lists[s]!.chats,
    // title while omp has none: a fresh omp shows just its folder („chats“)
    open: openPanes(s).map((r) => ({
      pane: r.pane.pane,
      title: r.pane.title && r.pane.title !== folderOf(r.pane.cwd) ? r.pane.title : t("Neuer Chat"),
    })),
    titles: shared.of(s).chatTitles,
  }))));
  let query = $state("");
  const groups = $derived(groupChats(items, Object.fromEntries(capable.map((s) => [s, shared.of(s).chatPins])), servers, query));
  /** the server label only once chats of several servers are listed */
  const manyServers = $derived(new Set(items.map((c) => c.server)).size > 1);
  const GROUP: Record<GroupKey, string> = {
    pinned: "Angepinnt",
    today: "Heute",
    yesterday: "Gestern",
    week: "Letzte 7 Tage",
    older: "Älter",
  };

  const keyOf = (c: ChatItem) => `${c.server}|${c.id ?? `pane:${c.pane}`}`;
  const isPinned = (c: ChatItem) => !!c.id && shared.of(c.server).chatPins.includes(c.id);
  const currentKey = $derived(nav.route.view === "agent" ? `${nav.route.server}|${nav.route.pane}` : "");
  // a jump to a chat (revealState.svelte.ts): scroll it into view – the list has nothing to unfold
  let listEl = $state<HTMLElement>();
  $effect(() => {
    void reveal.req?.seq;
    untrack(() => {
      const r = takeReveal("chats");
      if (r) void tick().then(() => requestAnimationFrame(() => scrollToReveal([listEl], revealKeys(r))));
    });
  });
  const label = (s: string) => serverById(s)?.label ?? s;
  /** in a row the title comes first: the label's first word („MBP-von-Martin.localdomain“ → „MBP“), whole in the tooltip */
  const shortLabel = (s: string) => label(s).split(/[-.\s]/)[0] || label(s);

  // ---- „Neuer Chat“: on the chosen server (remembered), the current one until chosen
  const TARGET = "hollr.chats.server";
  let picked = $state(localStorage.getItem(TARGET) ?? "");
  const target = $derived(capable.includes(picked) ? picked : capable.includes(currentServer()) ? currentServer() : (capable[0] ?? ""));
  function pick(s: string) {
    picked = s;
    try {
      localStorage.setItem(TARGET, s);
    } catch {}
  }
  let adding = $state(false);
  let addErr = $state("");
  /** like „Neue Sitzung“: started, the tree reloaded, then into the session */
  async function newOne() {
    const s = target;
    if (adding || !s) return;
    adding = true;
    addErr = "";
    try {
      const pane = await api.newChatInChats(s);
      // the spaces too: the first chat creates the workspace (and the list reloads with them)
      await Promise.all([refresh(s), refreshSpaces(s)]);
      go({ view: "agent", server: s, pane });
    } catch (e) {
      addErr = msg(e);
    }
    adding = false;
  }

  // ---- „Sprechen“: the local conversation (voice/voice.svelte.ts) with the chat chosen last – the one on screen,
  // else the last one opened here, else the newest open one; a past chat is resumed, without any a new one starts
  const LAST = "hollr.chats.last";
  let lastChat = $state(localStorage.getItem(LAST) ?? "");
  $effect(() => {
    const key = currentKey;
    if (!key || !items.some((c) => c.pane && `${c.server}|${c.pane}` === key)) return;
    untrack(() => {
      lastChat = key;
      try {
        localStorage.setItem(LAST, key);
      } catch {}
    });
  });
  // the model runs on the chat's server: „Sprechen“ shows when one of them has it
  $effect(() => {
    for (const s of servers) void checkVoice(s);
  });
  let talking = $state(false);
  async function talk() {
    if (talking) return;
    talking = true;
    addErr = "";
    try {
      const open = items.filter((c) => c.pane);
      const chosen = open.find((c) => `${c.server}|${c.pane}` === lastChat) ?? open[0] ?? items.find((c) => c.id && !c.pane);
      // the conversation's own way to a chat: an open one as is, a past one resumed, else a new one
      let at;
      if (chosen) at = await voiceSession.open({ server: chosen.server, pane: chosen.pane, chatId: chosen.id, title: chosen.title });
      else if (target) at = await voiceSession.newChat(target, undefined, uiLang() === "en" ? "en" : "de");
      else return;
      go({ view: "agent", server: at.server, pane: at.pane });
      await startVoice(at.server, at.pane, at.title);
    } catch (e) {
      addErr = msg(e);
    } finally {
      talking = false;
    }
  }

  /** the row whose past chat is being resumed, and errors per row (resume, pin, rename) */
  let resuming = $state("");
  let errors = $state<Record<string, string>>({});
  async function openChat(c: ChatItem) {
    if (c.pane) return go({ view: "agent", server: c.server, pane: c.pane });
    const key = keyOf(c);
    if (resuming || !c.id) return;
    resuming = key;
    delete errors[key];
    try {
      const pane = await api.resumeChat(c.server, c.id);
      await refresh(c.server);
      go({ view: "agent", server: c.server, pane });
      void load(c.server);
    } catch (e) {
      errors[key] = msg(e);
    }
    resuming = "";
  }

  /** a shared change from a row: shown right away, taken back with the server's reason under the row */
  function change(c: ChatItem, make: (doc: SharedState) => SharedChange) {
    const key = keyOf(c);
    delete errors[key];
    shared.update(c.server, (doc) => [make(doc)]).catch((e) => (errors[key] = msg(e)));
  }
  const pin = (c: ChatItem) => change(c, (doc) => ({ path: ["chatPins"], value: togglePin(doc.chatPins, c.id!) }));

  let editing = $state("");
  let draft = $state("");
  async function startRename(c: ChatItem) {
    editing = keyOf(c);
    draft = c.title;
    await tick();
    const el = document.querySelector<HTMLInputElement>(".chatlist input.rename");
    el?.focus();
    el?.select();
  }
  function saveRename(c: ChatItem) {
    if (editing !== keyOf(c)) return;
    editing = "";
    const value = ownTitle(draft, c.ompTitle);
    change(c, () => ({ path: ["chatTitles", c.id!], value }));
  }

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  function rowMenu(x: number, y: number, c: ChatItem) {
    menu = {
      x, y,
      items: [
        { label: isPinned(c) ? t("Lösen") : t("Anheften"), icon: "pin", action: () => pin(c) },
        { label: t("Umbenennen …"), icon: "pencil", action: () => void startRename(c) },
      ],
    };
  }
</script>

<div class="cap"><span class="cap-l">{t("Chats")}</span>{@render modeToggle?.()}</div>
<div class="chatlist" bind:this={listEl}>
  <div class="new">
    <button class="add" disabled={!target || adding} onclick={() => void newOne()}>
      <Icon name={adding ? "loader" : "chat-plus"} size={15} spin={adding} /><span>{t("Neuer Chat")}</span>
    </button>
    {#if servers.some(useLocalLive)}
      <button class="add talk" disabled={talking || voiceActive()} title={t("Mit dem zuletzt gewählten Chat sprechen – Live lokal")} onclick={() => void talk()}>
        <Icon name={talking ? "loader" : "mic"} size={15} spin={talking} /><span>{t("Sprechen")}</span>
      </button>
    {/if}
    {#if capable.length > 1}
      <select class="srv" value={target} title={t("Server für den neuen Chat")} aria-label={t("Server für den neuen Chat")}
        onchange={(e) => pick(e.currentTarget.value)}>
        {#each capable as s (s)}<option value={s}>{label(s)}</option>{/each}
      </select>
    {/if}
  </div>
  {#if addErr}<div class="err">{addErr}</div>{/if}
  <label class="search">
    <Icon name="find" size={13} />
    <input type="search" bind:value={query} placeholder={t("Chats durchsuchen")} aria-label={t("Chats durchsuchen")}
      onkeydown={(e) => { if (e.key === "Escape" && query) { e.preventDefault(); query = ""; } }} />
  </label>

  {#each groups as g (g.key)}
    <div class="group">
      <div class="ghead">{t(GROUP[g.key])}</div>
      {#each g.items as c (keyOf(c))}
        {@const key = keyOf(c)}
        {@const ref = c.pane ? findPane(c.server, c.pane) : undefined}
        {@const st = ref ? dotStatus(c.server, ref.pane) : ""}
        {@const busy = resuming === key}
        <div class="srow" class:sel={!!c.pane && currentKey === `${c.server}|${c.pane}`} class:past={!c.pane} data-reveal={c.pane ? `${c.server}|${c.pane}` : undefined}>
          {#if editing === key}
            <input class="rename" bind:value={draft} maxlength={TITLE_MAX} aria-label={t("Umbenennen …")}
              placeholder={c.ompTitle} onblur={() => saveRename(c)}
              onkeydown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); saveRename(c); }
                else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); editing = ""; }
              }} />
          {:else}
            <button class="item" disabled={!c.pane && !!resuming} aria-busy={busy} onclick={() => void openChat(c)}
              oncontextmenu={(e) => { if (!c.id) return; e.preventDefault(); rowMenu(e.clientX, e.clientY, c); }}
              title={c.pane
                ? [c.title, statusLabel(st), manyServers ? label(c.server) : ""].filter(Boolean).join(" · ")
                : [t("„{title}“ fortsetzen", { title: c.title }), relTime(c.at), manyServers ? label(c.server) : ""].filter(Boolean).join(" · ")}>
              <span class="dotbox">{#if busy}<Icon name="loader" size={11} spin />{:else if st === "working" || st === "blocked" || st === "done"}<span class="dot {st}"></span>{/if}</span>
              <span class="name ellipsis">{c.title}</span>
              {#if busy}<span class="tag">{t("öffnet …")}</span>{:else if manyServers}<span class="tag ellipsis">{shortLabel(c.server)}</span>{/if}
              {#if c.pane}<LiveMark server={c.server} pane={c.pane} />{/if}
            </button>
            {#if c.id}
              <button class="more" title={t("Mehr")} aria-label={t("Mehr")}
                onclick={(e) => { const r = e.currentTarget.getBoundingClientRect(); rowMenu(r.left, r.bottom + 4, c); }}>
                <Icon name="more" size={14} /></button>
            {/if}
          {/if}
          {#if errors[key]}<div class="err">{errors[key]}</div>{/if}
        </div>
      {/each}
    </div>
  {/each}

  {#if !groups.length}
    {#if pending && !items.length}
      {#each [110, 80, 130] as w}<div class="skeleton" style="height:12px; width:{w}px; margin:10px 0 10px 29px"></div>{/each}
    {:else if query.trim() && items.length}
      <div class="none">{t("Keine Treffer")}</div>
    {:else if !capable.length}
      <div class="none">{t("Kein Server kann Chats – Hollr auf dem Server aktualisieren.")}</div>
    {:else}
      <div class="none">{t("Noch keine Chats.")}</div>
    {/if}
  {/if}
</div>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => (menu = null)} />
{/if}

<style>
  .cap { display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 10px; margin-top: 2px;
    color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; }
  .cap-l { flex: 1; min-width: 0; }
  .chatlist { font-size: 13px; padding: 0 0 8px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .new { display: flex; gap: 6px; align-items: center; }
  .add { all: unset; cursor: pointer; flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px;
    border-radius: var(--r-md, 10px); background: var(--raised); box-shadow: inset 0 0 0 1px var(--border); color: var(--fg); font-size: 13px; font-weight: 600; }
  .add:hover { background: color-mix(in srgb, var(--fg) 6%, var(--card)); }
  .add:focus-visible { outline: 2px solid var(--accent); }
  .add:disabled { opacity: .5; cursor: default; }
  .add.talk { flex: none; color: var(--green); }
  .srv { max-width: 45%; font-size: 12px; height: 32px; padding: 0 4px; border-radius: var(--r-md, 10px); border: 1px solid var(--border); background: var(--raised); color: var(--muted); }
  .search { display: flex; align-items: center; gap: 7px; height: 32px; box-sizing: border-box; padding: 0 10px; border-radius: var(--r-md, 10px);
    background: var(--raised); color: var(--dim); }
  .search:focus-within { outline: 2px solid var(--accent); outline-offset: -1px; }
  .search input { all: unset; flex: 1; min-width: 0; font-size: 13px; color: var(--fg); }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .ghead { padding: 8px 10px 3px; font-size: 11px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; color: var(--dim); }
  .srow { position: relative; border-radius: var(--r-md, 10px); }
  .srow:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .srow.sel { background: var(--accent-soft, color-mix(in srgb, var(--accent) 15%, transparent)); }
  .srow.sel .name { font-weight: 600; color: var(--fg); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 9px; width: 100%; min-height: 30px;
    padding: 4px 30px 4px 10px; min-width: 0; }
  .item:disabled { cursor: default; }
  .item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r-md, 10px); }
  .dotbox { width: 9px; display: grid; place-items: center; flex: none; color: var(--dim); }
  .dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
  .dot.working { background: var(--purple); animation: pulse 1.6s ease-in-out infinite; }
  .dot.blocked { background: var(--orange); }
  .dot.done { background: var(--accent); }
  @keyframes pulse { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .dot.working { animation: none; } }
  .name { color: var(--fg); min-width: 0; flex: 1 1 auto; }
  .past .name { color: var(--muted); }
  .tag { margin-left: auto; flex: none; max-width: 30%; font-size: 11px; color: var(--dim); }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .more { all: unset; cursor: pointer; position: absolute; right: 4px; top: 4px; width: 22px; height: 22px; display: grid;
    place-items: center; border-radius: 5px; color: var(--dim); opacity: 0; }
  .srow:hover .more, .srow:focus-within .more { opacity: 1; }
  .more:hover { background: var(--border); color: var(--fg); }
  .more:focus-visible { outline: 2px solid var(--accent); opacity: 1; }
  .rename { box-sizing: border-box; width: 100%; font: inherit; padding: 5px 9px; border-radius: var(--r-md, 10px); border: 1px solid var(--border);
    background: var(--bg); color: var(--fg); }
  .rename:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
  .none { padding: 4px 10px 6px; font-size: 12px; color: var(--dim); }
  .err { margin: 2px 10px 4px 29px; font-size: 12px; color: var(--orange); }
</style>
