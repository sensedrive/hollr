<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Settings → Server & Geräte (iOS ServersView + the per-server links of SettingsView). Lists the user's machines
  // this app isn't paired with yet too (greyed, machines.svelte.ts pairs them by itself); renaming or removing one
  // does so on all of the user's devices.
  import * as api from "$lib/api";
  import type { Server } from "$lib/api";
  import { t } from "$lib/i18n";
  import { machines, syncMachines } from "$lib/machines.svelte";
  import { allPanes, app, dialogs, go, loadServers } from "$lib/store.svelte";
  import { errText } from "$lib/serverapi";
  import SetupCommands from "./SetupCommands.svelte";
  import RenameServer from "$lib/components/RenameServer.svelte";

  let confirm = $state<Server | null>(null);
  let renaming = $state<{ x: number; y: number; server: Server } | null>(null);
  let error = $state("");
  let busy = $state(false);

  const agents = (id: string) => allPanes(id).filter((r) => r.pane.agent).length;
  const address = (s: Pick<Server, "user" | "addresses" | "port">) => `${s.user}@${s.addresses[0] ?? "?"}${s.port !== 22 ? `:${s.port}` : ""}`;

  async function remove(s: Server) {
    busy = true;
    try {
      await api.removeServer(s.id);
      confirm = null;
      error = "";
      await loadServers();
      // the removal goes to the other devices right away
      void syncMachines();
    } catch (e) {
      error = errText(e);
    }
    busy = false;
  }
</script>

<div class="page">
  <div class="page-head">
    <h1>{t("Server & Geräte")}</h1>
    <button class="btn primary" onclick={() => (dialogs.pair = true)}><Icon name="＋" size={15} /> {t("Server koppeln")}</button>
  </div>

  {#if error}<div class="card err">{error}</div>{/if}

  {#if app.servers.length}
    <div class="rows">
      {#each app.servers as s (s.id)}
        <div class="srv" role="group" aria-label={s.label}
          oncontextmenu={(e) => { e.preventDefault(); renaming = { x: e.clientX, y: e.clientY, server: s }; }}>
          <div class="icon"><Icon name="▤" size={15} /></div>
          <div class="grow">
            <div class="name">{s.label}</div>
            <div class="small muted mono ellipsis" title={s.addresses.join(", ")}>{address(s)}</div>
            {#if s.network === "lan" || s.network === "tailscale"}
              <div class="small dim">{s.network === "tailscale" ? t("Tailscale / Fernzugriff") : t("Lokales Netzwerk")}</div>
            {/if}
            {#if app.errors[s.id]}
              <div class="small warn">{app.errors[s.id]}</div>
            {:else if app.loaded[s.id]}
              <div class="small dim">{t("{n} Agents · Gerät {device}", { n: agents(s.id), device: s.deviceId })}</div>
            {:else}
              <div class="skeleton" style="height: 12px; width: 140px; margin-top: 3px"></div>
            {/if}
          </div>
          <div class="actions">
            <button class="btn" onclick={(e) => (renaming = { x: e.clientX, y: e.clientY, server: s })}>{t("Umbenennen …")}</button>
            <button class="btn" onclick={() => go({ view: "serverinfo", server: s.id })}>{t("Server-Info")}</button>
            <button class="btn" onclick={() => go({ view: "tools", server: s.id })}>{t("Werkzeuge")}</button>
            <button class="btn danger" onclick={() => (confirm = s)}>{t("Entfernen")}</button>
          </div>
          {#if confirm?.id === s.id}
            <div class="confirm">
              <div class="grow">
                <b>{t("Server aus Hollr entfernen?")}</b>
                <div class="small muted">{t("Er wird auch auf deinen anderen Geräten entfernt.")}</div>
                <div class="small muted">{t("Auf dem Server bleibt der Schlüssel bis `hollr revoke {device}`.", { device: s.deviceId })}</div>
              </div>
              <button class="btn" onclick={() => (confirm = null)}>{t("Abbrechen")}</button>
              <button class="btn danger" disabled={busy} onclick={() => remove(s)}>{t("Auf allen Geräten entfernen")}</button>
            </div>
          {/if}
        </div>
      {/each}
      {#each machines.missing as m (m.fp)}
        <!-- one of the user's machines, paired on another device: this app pairs it by itself -->
        <div class="srv missing">
          <div class="icon"><Icon name="▤" size={15} /></div>
          <div class="grow">
            <div class="name">{m.label}</div>
            <div class="small muted mono ellipsis" title={m.addresses.join(", ")}>{address(m)}</div>
            <div class="small dim">
              {machines.pending[m.fp] ? t("Wird gekoppelt …") : t("Nicht erreichbar – wird gekoppelt, sobald einer deiner Rechner ihn erreicht")}
            </div>
            {#if machines.errors[m.fp]}<div class="small warn">{machines.errors[m.fp]}</div>{/if}
          </div>
        </div>
      {/each}
    </div>
  {:else}
    <div class="card muted">{t("Kein Server gekoppelt")}</div>
  {/if}
  <p class="foot">{t("Team: Jede Person koppelt ihr eigenes Gerät mit `hollr pair`. Entfernen auf dem Server mit `hollr revoke <name>`.")}</p>

  <div class="section">{t("Server einrichten")}</div>
  <div class="card"><SetupCommands /></div>
</div>

{#if renaming}
  <RenameServer server={renaming.server} x={renaming.x} y={renaming.y} onClose={() => (renaming = null)} />
{/if}

<style>
  .srv { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 14px; }
  .srv.missing { opacity: 0.55; }
  .icon { width: 36px; height: 36px; border-radius: 9px; display: grid; place-items: center; color: var(--accent);
    background: color-mix(in srgb, var(--accent) 15%, transparent); flex: none; }
  .name { font-weight: 600; }
  .warn { color: var(--orange); }
  .actions { display: flex; gap: 6px; }
  .confirm { flex-basis: 100%; display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: var(--r-md);
    background: color-mix(in srgb, var(--red) 10%, transparent); }
  .foot { color: var(--dim); font-size: 12px; margin: 6px 4px 0; }
</style>
