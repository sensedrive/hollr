<script lang="ts">
  // The 52 px bar above every view (Hollr Next): where you are (space › session with its agent) on the left, the
  // ⌘K field in the middle (opens the command palette), the view's actions on the right. The empty parts move the
  // window (overlay title bar); the buttons in it don't. With the sidebar hidden it makes room for the macOS
  // traffic lights and offers the sidebar back.
  import Icon from "./git/Icon.svelte";
  import AgentBadge from "./AgentBadge.svelte";
  import { t } from "$lib/i18n";
  import { app, dialogs, findPane, go, nav, serverById } from "$lib/store.svelte";
  import { settings } from "$lib/settings.svelte";
  import { sessionTitle, spaceHue } from "$lib/shellLabels";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { cleanupTab, TAB_LABEL } from "$lib/views/cleanup/cleanup";

  let { sideHidden, onToggleSide, onSearch }: { sideHidden: boolean; onToggleSide: () => void; onSearch: () => void } = $props();

  const mac = navigator.platform.toLowerCase().includes("mac");
  const mod = mac ? "⌘" : "Ctrl+";

  type Crumb = { label: string; hue?: string; agent?: string; strong?: boolean; go?: () => void };
  const SETTINGS: Record<string, string> = {
    design: "Design", dictation: "Diktat", speech: "Vorlesen", live: "Live", servers: "Server & Geräte",
    integrations: "Zugänge", models: "Modelle", notes: "Neuigkeiten", about: "Über",
  };

  const crumbs = $derived.by((): Crumb[] => {
    const r = nav.route;
    switch (r.view) {
      // carries its big title on the page
      case "inbox":
        return [];
      case "agents":
        return [{ label: t("Inbox"), go: () => go({ view: "inbox" }) }, { label: t("Alle Sitzungen"), strong: true }];
      case "spaces":
        return [{ label: t("Spaces"), strong: true }];
      case "space": {
        const ws = (app.spaces[r.server] as { id: string; label: string }[] | undefined)?.find((s) => s.id === r.ws)?.label
          ?? app.trees[r.server]?.find((w) => w.id === r.ws)?.label ?? r.ws;
        return [{ label: ws, hue: spaceHue(ws), strong: true }];
      }
      case "agent": {
        const ref = findPane(r.server, r.pane);
        if (!ref) return [];
        const ws = ref.workspace;
        return [
          { label: ws.label, hue: spaceHue(ws.label), go: () => go({ view: "space", server: r.server, ws: ws.id }) },
          { label: sessionTitle(ref.tab, ref.pane, t("Terminal")), agent: ref.pane.agent ?? "", strong: true },
        ];
      }
      case "settings":
        return r.page
          ? [{ label: t("Einstellungen"), go: () => go({ view: "settings" }) }, { label: t(SETTINGS[r.page] ?? r.page), strong: true }]
          : [{ label: t("Einstellungen"), strong: true }];
      case "serverinfo":
      case "tools":
        return [
          { label: serverById(r.server)?.label ?? r.server },
          { label: r.view === "tools" ? t("Werkzeuge") : t("Server-Info"), strong: true },
        ];
      case "cleanup":
      case "worktrees": {
        // the machine the page shows (the switcher's scope), then the tab
        const m = machineFilter();
        const tab = cleanupTab(r.view === "cleanup" ? r.tab : "worktrees");
        return [
          { label: m ? (serverById(m)?.label ?? m) : t("Alle Rechner") },
          { label: t("Aufräumen"), go: () => go({ view: "cleanup", tab: "worktrees" }) },
          { label: t(TAB_LABEL[tab]), strong: true },
        ];
      }
      case "plugins":
        return [{ label: t("Plugins"), strong: true }];
      case "plugin": {
        const name = settings.pinnedPlugins.find((p) => p.server === r.server && p.id === r.id)?.name ?? r.id;
        return [{ label: t("Plugins"), go: () => go({ view: "plugins" }) }, { label: name, strong: true }];
      }
    }
  });

</script>

<header class:inset={sideHidden && mac} data-tauri-drag-region>
  <div class="left" data-tauri-drag-region>
    {#if sideHidden}
      <button class="ib" title="{t('Seitenleiste zeigen')} ({mod}\)" aria-label={t("Seitenleiste zeigen")} onclick={onToggleSide}><Icon name="sidebar" size={16} /></button>
    {/if}
    {#each crumbs as c, i (i)}
      {#if i}<span class="sep"><Icon name="chevronR" size={13} /></span>{/if}
      {#if c.hue}<span class="hue" style:background={c.hue}></span>{/if}
      {#if c.agent !== undefined}<AgentBadge agent={c.agent || undefined} size={20} />{/if}
      {#if c.go}
        <button class="crumb" class:strong={c.strong} onclick={c.go}>{c.label}</button>
      {:else}
        <span class="crumb" class:strong={c.strong} title={c.label}>{c.label}</span>
      {/if}
    {/each}
  </div>

  <button class="search" onclick={onSearch} title="{t('Suchen oder Befehl …')} ({mod}K)">
    <Icon name="search" size={14} /><span class="ph">{t("Suchen oder Befehl …")}</span><kbd>{mod}K</kbd>
  </button>

  <div class="right" data-tauri-drag-region>
    {#if nav.route.view === "inbox"}
      <button class="ib" title={t("Mitteilungen einstellen")} aria-label={t("Mitteilungen einstellen")} onclick={() => go({ view: "settings" })}>
        <Icon name="bell" size={16} /></button>
      <button class="primary" disabled={!app.servers.length} title="{t('Neue Sitzung')} ({mod}N)" onclick={() => (dialogs.newSession = {})}>
        <Icon name="plus" size={15} />{t("Neue Sitzung")}</button>
    {:else}
      <button class="ib" disabled={!app.servers.length} title="{t('Neue Sitzung')} ({mod}N)" aria-label={t("Neue Sitzung")}
        onclick={() => (dialogs.newSession = {})}><Icon name="plus" size={16} /></button>
    {/if}
  </div>
</header>

<style>
  header { display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 16px 0 24px; flex: none; min-width: 0; box-sizing: border-box; }
  /* the traffic lights sit here while the sidebar is hidden */
  header.inset { padding-left: 84px; }
  .left, .right { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 100%; }
  .left { font-size: 13px; color: var(--muted); white-space: nowrap; overflow: hidden; }
  .right { justify-content: flex-end; gap: 6px; }
  .sep { color: var(--dim); display: inline-flex; flex: none; }
  .hue { width: 3px; height: 14px; border-radius: 2px; flex: none; }
  .crumb { all: unset; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); flex: 0 1 auto; }
  button.crumb { cursor: pointer; border-radius: 6px; flex: none; }
  button.crumb:hover { color: var(--fg); }
  button.crumb:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .crumb.strong { color: var(--fg); font-weight: 600; }
  .search { all: unset; cursor: pointer; box-sizing: border-box; flex: 0 1 320px; min-width: 160px; display: flex; align-items: center; gap: 8px;
    height: 32px; padding: 0 10px; border-radius: var(--r-md, 10px); background: var(--raised); color: var(--dim); font-size: 13px; }
  .search:hover { color: var(--muted); background: color-mix(in srgb, var(--fg) 4%, var(--raised)); }
  .search:focus-visible { outline: 2px solid var(--accent); }
  .ph { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  kbd { font: 11px var(--mono); padding: 1px 6px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--border-strong, var(--border)); }
  .ib { all: unset; cursor: pointer; width: 32px; height: 32px; flex: none; display: grid; place-items: center; border-radius: var(--r-md, 10px); color: var(--muted); }
  .ib:hover:not(:disabled) { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); color: var(--fg); }
  .ib:disabled, .primary:disabled { opacity: .5; cursor: default; }
  .ib:focus-visible, .primary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .primary { all: unset; cursor: pointer; flex: none; display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px;
    border-radius: var(--r-md, 10px); background: var(--accent); color: var(--on-accent, var(--bg)); font-size: 13px; font-weight: 600; white-space: nowrap; }
  .primary:hover:not(:disabled) { filter: brightness(1.08); }
</style>
