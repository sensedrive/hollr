<script lang="ts">
  // Plugins of every server (iOS PluginsView, `plugins` gate); a click opens the plugin's web UI (PluginView).
  // Updates (git fast-forward on the server) are asked for after the list, so the list never waits for git.
  import { t } from "$lib/i18n";
  import { app, go } from "$lib/store.svelte";
  import { errText } from "$lib/serverapi";
  import {
    isPinned, listPlugins, OLD_SERVER, pluginUpdates, togglePin, updateLabel, updatePlugin, type PluginInfo, type PluginUpdate,
  } from "$lib/plugins";
  import Icon from "$lib/components/git/Icon.svelte";

  type Load = { plugins: PluginInfo[] } | { error: string };
  let loads = $state<Record<string, Load>>({});
  /** per server: plugin id → update state; null = the server's hollr can't update plugins yet */
  let updates = $state<Record<string, Record<string, PluginUpdate> | null>>({});
  /** `server|id` of updates running, finished („Aktualisiert auf …“ for a few seconds) and failed */
  let running = $state<Record<string, boolean>>({});
  let done = $state<Record<string, string>>({});
  let failed = $state<Record<string, string>>({});

  async function load(server: string) {
    try {
      loads[server] = { plugins: await listPlugins(server) };
    } catch (e) {
      const text = errText(e);
      loads[server] = {
        error: text === "not_allowed" ? t("Hollr auf diesem Server ist zu alt für Plugins – in Werkzeuge aktualisieren.") : text,
      };
      return;
    }
    try {
      updates[server] = await pluginUpdates(server);
    } catch {
      delete updates[server]; // offline meanwhile: no update UI
    }
  }

  async function update(server: string, id: string) {
    const key = `${server}|${id}`;
    running[key] = true;
    delete failed[key];
    try {
      const u = await updatePlugin(server, id);
      done[key] = u.version;
      setTimeout(() => delete done[key], 4000);
      load(server);
    } catch (e) {
      failed[key] = errText(e);
    }
    delete running[key];
  }

  $effect(() => {
    for (const s of app.servers) load(s.id);
  });
</script>

<div class="page">
  <div class="page-head">
    <h1>{t("Plugins")}</h1>
    <button class="btn" onclick={() => app.servers.forEach((s) => load(s.id))}>{t("Neu laden")}</button>
  </div>

  {#each app.servers as server (server.id)}
    {@const l = loads[server.id]}
    <h2 class="section">{server.label}</h2>
    {#if !l}
      <div class="rows"><div class="row"><div class="skeleton" style="height: 14px; width: 40%"></div></div></div>
    {:else if "error" in l}
      <p class="foot warn">{l.error}</p>
    {:else if !l.plugins.length}
      <p class="foot">{t("Keine Plugins. Auf dem Server: hollr plugin link <ordner>")}</p>
    {:else}
      {@const ups = updates[server.id]}
      <div class="rows">
        {#each l.plugins as p (p.id)}
          {@const on = isPinned(server.id, p.id)}
          {@const key = `${server.id}|${p.id}`}
          {@const u = ups?.[p.id]}
          <div>
            <div class="line">
              <button class="row" disabled={!!p.error} onclick={() => go({ view: "plugin", server: server.id, id: p.id })}>
                <span class="name">{p.name}</span>
                {#if done[key]}<span class="small good">{t("Aktualisiert auf v{v}", { v: done[key] })}</span>
                {:else if p.version}<span class="small dim">v{p.version}</span>{/if}
                {#if p.error}<span class="small bad">{p.error}</span>
                {:else if p.description}<span class="small muted">{p.description}</span>{/if}
                {#if u && !u.available && u.behind > 0 && u.blocked}
                  <span class="small blocked">{t("{label} nicht möglich: {reason}", { label: updateLabel(u), reason: u.blocked })}</span>
                {/if}
              </button>
              {#if u?.available && !done[key]}
                <span class="tag">{updateLabel(u)}</span>
                <button class="btn primary upd" disabled={running[key]} onclick={() => update(server.id, p.id)}>
                  {#if running[key]}<span class="spin"></span>{t("Aktualisiert …")}{:else}{t("Aktualisieren")}{/if}
                </button>
              {/if}
              {#if !p.error}
                <button class="pin" class:on title={on ? t("Aus der Navigation lösen") : t("In der Navigation anpinnen")}
                  aria-pressed={on} onclick={() => togglePin(server.id, p.id, p.name)}><Icon name="pin" size={15} /></button>
              {/if}
            </div>
            {#if failed[key]}<p class="fail">{failed[key]}</p>{/if}
          </div>
        {/each}
      </div>
      {#if ups === null}<p class="foot">{t(OLD_SERVER)}</p>{/if}
    {/if}
  {/each}
</div>

<style>
  .section { margin: 18px 2px 6px; color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
  .line { display: flex; align-items: center; }
  .row { all: unset; box-sizing: border-box; flex: 1; min-width: 0; cursor: pointer; display: grid; gap: 2px; padding: 10px 14px; }
  .pin { all: unset; cursor: pointer; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; color: var(--dim); margin-right: 8px; }
  .pin:hover { background: var(--card); color: var(--fg); }
  .pin.on { color: var(--accent); }
  .row:hover:not(:disabled) { background: color-mix(in srgb, var(--fg) 5%, transparent); }
  .row:disabled { cursor: default; }
  .row:disabled .name { color: var(--dim); }
  .name { font-weight: 550; }
  .dim { color: var(--dim); }
  .good { color: var(--green); }
  .blocked { color: color-mix(in srgb, var(--orange) 75%, var(--dim)); }
  .tag { flex: none; font-size: 11px; font-weight: 600; color: var(--accent); padding: 2px 8px; border-radius: 99px; margin-right: 8px;
    background: color-mix(in srgb, var(--accent) 15%, transparent); white-space: nowrap; }
  .upd { flex: none; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; padding: 3px 10px; margin-right: 4px; white-space: nowrap; }
  .spin { width: 10px; height: 10px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.35); border-top-color: #fff;
    animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .fail { margin: -4px 14px 10px; font-size: 12px; color: var(--red); white-space: pre-wrap; }
  .foot { font-size: 12px; color: var(--dim); margin: 4px 2px 0; }
  .warn { color: var(--orange); }
  .bad { color: var(--red); }
  .muted { color: var(--muted); }
</style>
