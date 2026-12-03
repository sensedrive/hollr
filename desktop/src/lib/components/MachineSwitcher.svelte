<script lang="ts">
  // The machine switcher at the top of the sidebar: „Alle“, then one round avatar per paired server – its label unique
  // (initials, „p16“ / „p14“ where they collide), its status in the corner dot – connected green, needs you orange
  // (count in the tooltip), no connection red, still loading grey – and a green glow while a Live call runs there.
  // It is the one machine scope of the lists below (machineScope.svelte.ts): „Alle“ (⌘⌥0) shows every machine's
  // entries, a machine only its own. A machine's click returns to the session last opened on that server (else the one
  // that needs you most, else Server-Info); ⌘⌥1…9 does the same, right-click has Server-Info, Werkzeuge, a new session
  // there and Umbenennen, ＋ pairs another server. Avatars can be dragged into another order (kept per computer; ⌘⌥
  // follows it). Under „Alle“ a quiet ring marks the machine of the open session.
  import { untrack } from "svelte";
  import { t } from "$lib/i18n";
  import { allPanes, app, dialogs, go, nav } from "$lib/store.svelte";
  import { inboxEntries } from "$lib/inbox.svelte";
  import { lastSessionOf, rememberSession, serverTarget } from "$lib/serverTabs";
  import ContextMenu from "$lib/views/dashboard/ContextMenu.svelte";
  import type { MenuItem } from "$lib/views/dashboard/util";
  import RenameServer from "./RenameServer.svelte";
  import type { Server } from "$lib/api";
  import Icon from "./git/Icon.svelte";
  import { currentServer } from "$lib/currentServer.svelte";
  import { sortable } from "$lib/sortable";
  import { moveBefore, ordered } from "$lib/tabOrder";
  import { serverOrder } from "$lib/tabOrders.svelte";
  import { live, liveActive } from "$lib/live.svelte";
  import { voice, voiceActive } from "$lib/voice/voice.svelte";
  import { machineLabels } from "$lib/shellLabels";
  import { machineFilter, setAllMachines } from "$lib/machineScope.svelte";

  const servers = $derived(ordered(app.servers, serverOrder.ids, (s) => s.id));
  const labels = $derived(machineLabels(servers.map((s) => s.label)));
  const all = $derived(machineFilter() === null);
  const moveServer = (id: string, before: string | null) => serverOrder.set(moveBefore(servers.map((s) => s.id), id, before));

  // the session in front of the user is the one to come back to on its server
  $effect(() => {
    const r = nav.route;
    if (r.view === "agent") untrack(() => rememberSession(r.server, r.pane));
  });

  // also on the inbox / settings: the remote whose spaces the sidebar shows
  const active = $derived(currentServer());

  const counts = $derived.by(() => {
    const c: Record<string, number> = {};
    for (const e of inboxEntries()) c[e.ref.server.id] = (c[e.ref.server.id] ?? 0) + 1;
    return c;
  });

  type Tone = "ok" | "waiting" | "danger" | "idle";
  function tone(id: string): Tone {
    if (app.errors[id]) return "danger";
    if (counts[id]) return "waiting";
    return app.loaded[id] ? "ok" : "idle";
  }
  const liveOn = (id: string) => (liveActive() && live.server === id) || (voiceActive() && voice.server === id);

  function open(id: string) {
    setAllMachines(false);
    const panes = allPanes(id).map((r) => ({ pane: r.pane.pane, status: r.pane.status }));
    const pane = serverTarget(lastSessionOf(id), panes, !!app.loaded[id]);
    go(pane ? { view: "agent", server: id, pane } : { view: "serverinfo", server: id });
  }

  function onKey(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey) return;
    if (e.code === "Digit0") {
      e.preventDefault();
      setAllMachines(true);
      return;
    }
    const n = /^Digit([1-9])$/.exec(e.code)?.[1];
    const s = n ? servers[Number(n) - 1] : undefined;
    if (!s) return;
    e.preventDefault();
    open(s.id);
  }

  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  let renaming = $state<{ x: number; y: number; server: Server } | null>(null);
  function tabMenu(e: MouseEvent, s: Server) {
    e.preventDefault();
    const id = s.id;
    menu = {
      x: e.clientX, y: e.clientY,
      items: [
        { label: t("Server-Info"), icon: "ⓘ", action: () => go({ view: "serverinfo", server: id }) },
        { label: t("Werkzeuge"), icon: "⚒", action: () => go({ view: "tools", server: id }) },
        { label: t("Worktrees & Speicher"), icon: "drive", action: () => { setAllMachines(false); go({ view: "worktrees", server: id }); } },
        { label: t("Neue Sitzung hier"), icon: "＋", action: () => (dialogs.newSession = { server: id }) },
        { sep: true, label: t("Umbenennen …"), icon: "✎", action: () => (renaming = { x: e.clientX, y: e.clientY, server: s }) },
      ],
    };
  }

  function title(s: Server, i: number): string {
    const err = app.errors[s.id];
    const n = counts[s.id] ?? 0;
    return [
      s.label,
      err ? `⚠ ${err}` : !app.loaded[s.id] ? t("verbindet …") : "",
      n ? t("{n} brauchen dich", { n }) : "",
      liveOn(s.id) ? t("Live läuft hier") : "",
      i < 9 ? `${mod}${i + 1}` : "",
    ].filter(Boolean).join(" · ");
  }

  const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘⌥" : "Ctrl+Alt+";
</script>

<svelte:window onkeydown={onKey} />

<div class="machines" role="tablist" aria-label={t("Rechner")}>
  <button class="all" class:on={all} role="tab" aria-selected={all} title="{t('Alle Maschinen')} · {mod}0"
    aria-label={t("Alle Maschinen")} onclick={() => setAllMachines(true)}>{t("Alle")}</button>
  <span class="sep"></span>
  <div class="strip" use:sortable={{ onMove: moveServer }}>
    {#each servers as s, i (s.id)}
      {@const on = !all && s.id === active}
      <button class="av" class:on class:here={all && s.id === active} class:long={labels[i]!.length > 2} class:live={liveOn(s.id)} role="tab"
        aria-selected={on} data-sort-id={s.id} title={title(s, i)} aria-label={title(s, i)} onclick={() => open(s.id)} oncontextmenu={(e) => tabMenu(e, s)}>
        {labels[i]}
        <span class="st {tone(s.id)}"></span>
      </button>
    {/each}
  </div>
  <button class="add" title={t("Server koppeln")} aria-label={t("Server koppeln")} onclick={() => (dialogs.pair = true)}><Icon name="plus" size={14} /></button>
</div>

{#if menu}
  <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => (menu = null)} />
{/if}
{#if renaming}
  <RenameServer server={renaming.server} x={renaming.x} y={renaming.y} onClose={() => (renaming = null)} />
{/if}

<style>
  .machines { display: flex; align-items: center; gap: 9px; padding: 0 4px; min-width: 0; }
  .strip { position: relative; display: flex; flex-wrap: wrap; gap: 9px; min-width: 0; }
  /* „Alle“: a pill before the avatars, selected like them */
  .all { all: unset; cursor: pointer; flex: none; height: 28px; padding: 0 9px; border-radius: 99px; display: grid; place-items: center;
    font-size: 11px; font-weight: 650; color: var(--muted); box-shadow: inset 0 0 0 1px var(--border-strong, var(--border)); transition: box-shadow .15s; }
  .all:hover { color: var(--fg); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .all.on { color: var(--fg); background: var(--raised); box-shadow: 0 0 0 2px var(--side), 0 0 0 4px var(--accent); }
  .all:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .sep { width: 1px; height: 18px; flex: none; background: var(--border-strong, var(--border)); }
  .av { all: unset; cursor: pointer; position: relative; flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
    background: var(--raised); color: var(--fg); font-size: 11px; font-weight: 650; line-height: 1; transition: box-shadow .15s;
    box-shadow: inset 0 0 0 1px var(--border); }
  .av:hover { background: var(--elevated, var(--raised)); }
  .av.on { box-shadow: 0 0 0 2px var(--side), 0 0 0 4px var(--accent); }
  .av.here { box-shadow: 0 0 0 2px var(--side), 0 0 0 3px var(--border-strong, var(--border)); }
  .av.long { font-size: 10px; letter-spacing: -.2px; }
  .av.live:not(.on) { box-shadow: 0 0 0 2px var(--side), 0 0 0 4px color-mix(in srgb, var(--green) 70%, transparent), 0 0 14px color-mix(in srgb, var(--green) 35%, transparent); }
  .av.live.on { box-shadow: 0 0 0 2px var(--side), 0 0 0 4px var(--accent), 0 0 16px color-mix(in srgb, var(--green) 45%, transparent); }
  .av:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .st { position: absolute; right: -1px; bottom: -1px; width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 0 2px var(--side); background: var(--dim); }
  .st.ok { background: var(--green); }
  .st.waiting { background: var(--orange); }
  .st.danger { background: var(--red); }
  .add { all: unset; cursor: pointer; flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; color: var(--dim);
    box-shadow: inset 0 0 0 1px var(--border-strong, var(--border)); }
  .add:hover { color: var(--fg); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .add:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
