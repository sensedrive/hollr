<script lang="ts">
  // „Chats“ in the sidebar: omp chats without a project (`hollr gate chats`) – all in ~/chats on the server, each
  // open one a tab of the one „Chats“ workspace. Open chats (that workspace's panes from the tree) first, then the
  // past ones from omp's session files (the newest few, „Alle anzeigen“ for the rest) – a click resumes one in a
  // new tab. Servers without the command (not_allowed) show no section at all.
  import { untrack } from "svelte";
  import * as api from "$lib/api";
  import type { ChatEntry } from "$lib/api";
  import { statusLabel, t } from "$lib/i18n";
  import Icon from "./git/Icon.svelte";
  import LiveMark from "./LiveMark.svelte";
  import { allPanes, app, go, nav, refresh, refreshSpaces } from "$lib/store.svelte";
  import { dotStatus } from "$lib/inbox.svelte";
  import { folderOf, relTime } from "$lib/views/dashboard/util";
  import type { FullSpace } from "$lib/views/spaces/spaces";

  let { server }: { server: string } = $props();

  const PAST_SHOWN = 5;
  const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  /** per server: the server's list; null = the server has no chats (too old) */
  let lists = $state<Record<string, { workspace?: string; chats: ChatEntry[] } | null>>({});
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
  // reloaded with the spaces (pushed changes, the sidebar's safety-net poll, after starting a chat)
  $effect(() => {
    const s = server;
    void app.spaces[s];
    untrack(() => void load(s));
  });

  const list = $derived(lists[server]);
  /** the Chats workspace: from the list, else the space the server marks as such */
  const wsId = $derived(list?.workspace ?? ((app.spaces[server] ?? []) as FullSpace[]).find((sp) => sp.origin === "chat")?.id);
  // a brand-new chat isn't in the list before its first message – the tree has its pane already
  const open = $derived(wsId ? allPanes(server).filter((r) => r.workspace.id === wsId) : []);
  const titles = $derived(new Map((list?.chats ?? []).filter((c) => c.pane).map((c) => [c.pane!, c.title])));
  const past = $derived((list?.chats ?? []).filter((c) => !c.pane));
  let showAll = $state(false);
  const shownPast = $derived(showAll ? past : past.slice(0, PAST_SHOWN));

  const currentPane = $derived(nav.route.view === "agent" && nav.route.server === server ? nav.route.pane : "");

  let adding = $state(false);
  let addErr = $state("");
  /** like „Neue Sitzung“: started, the tree reloaded, then into the session */
  async function newOne() {
    if (adding) return;
    const s = server;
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

  /** "server|chat id" of the past chat being resumed, and errors per chat */
  let resuming = $state("");
  let errors = $state<Record<string, string>>({});
  async function resume(c: ChatEntry) {
    const s = server;
    const key = `${s}|${c.id}`;
    if (resuming) return;
    resuming = key;
    delete errors[key];
    try {
      const pane = await api.resumeChat(s, c.id);
      await refresh(s);
      go({ view: "agent", server: s, pane });
      void load(s);
    } catch (e) {
      errors[key] = msg(e);
    }
    resuming = "";
  }
</script>

{#if list}
  <div class="chats">
    <div class="head">
      <span class="label">{t("Chats")}</span>
      <button class="add" disabled={adding} title={t("Neuer Chat")} aria-label={t("Neuer Chat")} onclick={() => void newOne()}>
        <Icon name={adding ? "loader" : "plus"} size={13} spin={adding} /></button>
    </div>
    {#if addErr}<div class="err">{addErr}</div>{/if}
    <!-- title: the list's, else omp's once it has one – a fresh omp shows just its folder („chats“) -->
    {#each open as r (r.id)}
      {@const st = dotStatus(server, r.pane)}
      {@const title = titles.get(r.pane.pane) ?? (r.pane.title && r.pane.title !== folderOf(r.pane.cwd) ? r.pane.title : t("Neuer Chat"))}
      <div class="srow" class:sel={currentPane === r.pane.pane}>
        <button class="item" onclick={() => go({ view: "agent", server, pane: r.pane.pane })}
          title={[title, statusLabel(st)].filter(Boolean).join(" · ")}>
          <span class="dotbox">{#if st === "working" || st === "blocked" || st === "done"}<span class="dot {st}"></span>{/if}</span>
          <span class="name ellipsis">{title}</span>
          <LiveMark server={server} pane={r.pane.pane} />
        </button>
      </div>
    {/each}
    {#each shownPast as c (c.id)}
      {@const key = `${server}|${c.id}`}
      <div class="srow past">
        <button class="item" disabled={!!resuming} aria-busy={resuming === key} onclick={() => void resume(c)}
          title={t("„{title}“ fortsetzen", { title: c.title })}>
          <span class="dotbox">{#if resuming === key}<Icon name="loader" size={11} spin />{/if}</span>
          <span class="name ellipsis">{c.title}</span>
          <span class="when">{resuming === key ? t("öffnet …") : relTime(c.at)}</span>
        </button>
        {#if errors[key]}<div class="err">{errors[key]}</div>{/if}
      </div>
    {/each}
    {#if past.length > PAST_SHOWN}
      <button class="more" onclick={() => (showAll = !showAll)}>
        {showAll ? t("Weniger") : t("Alle anzeigen ({n})", { n: past.length })}</button>
    {/if}
    {#if !open.length && !past.length}<div class="none">{t("Noch keine Chats.")}</div>{/if}
  </div>
{/if}

<style>
  .chats { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; margin-top: 8px; }
  .head { display: flex; align-items: center; gap: 6px; padding: 4px 4px 4px 10px; font-size: 12px; color: var(--dim); }
  .label { flex: 1; }
  .add { all: unset; cursor: pointer; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 5px; color: var(--dim); }
  .add:hover, .add:focus-visible { background: var(--border); color: var(--fg); }
  .add:focus-visible { outline: 2px solid var(--accent); }
  .add:disabled { cursor: default; }
  .srow { position: relative; border-radius: 8px; }
  .srow:hover { background: color-mix(in srgb, var(--fg) 5%, transparent); }
  .srow.sel { background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .srow.sel .name { font-weight: 600; color: var(--fg); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; width: 100%;
    padding: 6px 10px; min-width: 0; }
  .item:disabled { cursor: default; }
  .item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 8px; }
  .dotbox { width: 9px; display: grid; place-items: center; flex: none; color: var(--dim); }
  .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  .dot.working { background: var(--purple); animation: pulse 1.6s ease-in-out infinite; }
  .dot.blocked { background: var(--orange); }
  .dot.done { background: var(--accent); }
  @keyframes pulse { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .dot.working { animation: none; } }
  .name { color: var(--fg); min-width: 0; }
  .past .name { color: var(--muted); }
  .when { margin-left: auto; flex: none; font-size: 11.5px; color: var(--dim); }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .more { all: unset; cursor: pointer; padding: 4px 10px 4px 29px; font-size: 12px; color: var(--dim); border-radius: 6px; }
  .more:hover, .more:focus-visible { color: var(--fg); }
  .more:focus-visible { outline: 2px solid var(--accent); }
  .none { padding: 4px 10px 6px 29px; font-size: 12px; color: var(--dim); }
  .err { margin: 2px 10px 4px 29px; font-size: 12px; color: var(--orange); }
</style>
