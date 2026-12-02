<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // A newer Hollr (sidebar, above Einstellungen): offered, loading, or installed and waiting for the restart.
  // A click on the text leads to Settings › Über.
  import { relaunch } from "@tauri-apps/plugin-process";
  import { t } from "../i18n";
  import { go } from "../store.svelte";
  import { installUpdate, updater } from "../updater.svelte";

  const shown = $derived(updater.phase === "available" || updater.phase === "downloading" || updater.phase === "ready");
  const detail = $derived(
    updater.phase === "ready" ? t("Neu starten, um sie zu nutzen")
    : updater.phase === "downloading"
      ? updater.progress === 1 ? t("Wird installiert …")
      : updater.progress === null ? t("Wird geladen …")
      : t("Wird geladen … {pct} %", { pct: Math.round(updater.progress * 100) })
    : updater.error ? t("Installieren fehlgeschlagen") : t("Bereit zum Installieren"),
  );
</script>

{#if shown}
  <div class="pill" class:fail={updater.phase === "available" && !!updater.error}>
    <button class="go" title={updater.error || t("Einstellungen › Über")} onclick={() => go({ view: "settings", page: "about" })}>
      <span class="ico"><Icon name={updater.phase === "downloading" ? "loader" : "download"} size={14} /></span>
      <span class="text">
        <b>{updater.phase === "ready" ? t("Hollr {version} ist installiert", { version: updater.version }) : t("Hollr {version}", { version: updater.version })}</b>
        <span class="state">{detail}</span>
      </span>
    </button>
    {#if updater.phase === "ready"}
      <button class="b" title={t("Neu starten")} aria-label={t("Neu starten")} onclick={() => relaunch()}><Icon name="reload" size={14} /></button>
    {:else if updater.phase === "available"}
      <button class="b" title={t("Installieren")} aria-label={t("Installieren")} onclick={installUpdate}><Icon name="download" size={14} /></button>
    {/if}
  </div>
{/if}

<style>
  .pill { --tone: var(--accent); display: flex; align-items: center; gap: 4px; margin-bottom: 6px; padding: 5px 5px 5px 4px; border-radius: 10px;
    background: color-mix(in srgb, var(--tone) 14%, var(--card)); border: 1px solid color-mix(in srgb, var(--tone) 40%, transparent); }
  .pill.fail { --tone: var(--orange); }
  .go { all: unset; cursor: pointer; flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 2px 4px; border-radius: 7px; }
  .go:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); }
  .ico { width: 16px; display: grid; place-items: center; color: var(--tone); flex: none; }
  .text { display: grid; min-width: 0; line-height: 1.3; }
  .text b, .state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .text b { font-size: 12.5px; }
  .state { font-size: 11.5px; color: var(--muted); }
  .b { all: unset; cursor: pointer; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; flex: none;
    background: var(--tone); color: #fff; }
  .b:hover { filter: brightness(1.1); }
</style>
