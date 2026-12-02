<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Settings → Über: version, updates, source code, license.
  import { onMount } from "svelte";
  import { getTauriVersion, getVersion } from "@tauri-apps/api/app";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { relaunch } from "@tauri-apps/plugin-process";
  import { t } from "$lib/i18n";
  import { settings } from "$lib/settings.svelte";
  import { checkForUpdate, type DevBuild, findDevBuild, installDevBuild, installUpdate, updatesEnabled, updater } from "$lib/updater.svelte";

  const REPO = "https://github.com/sensedrive/hollr";
  let version = $state("");
  let tauri = $state("");

  onMount(() => {
    getVersion().then((v) => (version = v), () => (version = "?"));
    getTauriVersion().then((v) => (tauri = v), () => {});
  });

  const open = (url: string) => openUrl(url).catch(() => window.open(url, "_blank"));

  const updateStatus = $derived.by(() => {
    switch (updater.phase) {
      case "checking": return t("Sucht nach Updates …");
      case "available": return t("Version {version} ist verfügbar", { version: updater.version });
      case "downloading":
        return updater.progress === 1 ? t("Version {version} wird installiert …", { version: updater.version })
          : t("Version {version} wird geladen … {pct} %", { version: updater.version, pct: Math.round((updater.progress ?? 0) * 100) });
      case "ready": return t("Version {version} ist installiert – nach dem Neustart aktiv", { version: updater.version });
      default:
        return updater.checkedAt
          ? t("Hollr ist aktuell · geprüft {time}", { time: new Date(updater.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
          : t("Noch nicht geprüft");
    }
  });

  // the newest build of main: undefined = not looked yet, null = none newer than this app
  let dev = $state<DevBuild | null | undefined>(undefined);
  let devBusy = $state(false);
  let devError = $state("");
  async function devStep(step: () => Promise<unknown>) {
    devBusy = true;
    devError = "";
    try {
      await step();
    } catch (e) {
      devError = String(e);
    } finally {
      devBusy = false;
    }
  }
  const lookForDev = () => devStep(async () => (dev = await findDevBuild()));
  const installDev = () => devStep(installDevBuild);
</script>

<div class="page">
  <h1>{t("Über")}</h1>
  <div class="card hero">
    <div class="logo">Hollr</div>
    <div class="muted">{t("Deine Agents auf dem Server – per SSH, ohne Zusatzdienst.")}</div>
  </div>

  <div class="section">{t("App")}</div>
  <div class="rows">
    <div class="row">
      <span class="grow">{t("Version")}</span>
      {#if version}<span class="mono muted">{version}</span>{:else}<span class="skeleton" style="width: 60px; height: 14px"></span>{/if}
    </div>
    {#if tauri}
      <div class="row"><span class="grow">Tauri</span><span class="mono muted">{tauri}</span></div>
    {/if}
    <div class="row"><span class="grow">{t("Lizenz")}</span><span class="muted">MIT</span></div>
  </div>

  <div class="section">{t("Updates")}</div>
  {#if updatesEnabled}
    <div class="rows">
      <label class="row">
        <span class="grow">{t("Updates automatisch installieren")}</span>
        <input type="checkbox" class="toggle" bind:checked={settings.autoUpdate} />
      </label>
      <div class="row">
        <span class="grow">{updateStatus}</span>
        {#if updater.phase === "ready"}
          <button class="btn primary" onclick={() => relaunch()}>{t("Neu starten")}</button>
        {:else if updater.phase === "available"}
          <button class="btn primary" onclick={installUpdate}>{t("Installieren")}</button>
        {:else}
          <button class="btn" disabled={updater.phase !== "idle"} onclick={checkForUpdate}>{t("Jetzt suchen")}</button>
        {/if}
      </div>
      {#if updater.error}
        <div class="row small warn">{updater.error}</div>
      {/if}
    </div>
    <p class="foot">{t("Hollr sucht beim Start und jede Stunde nach einer neuen Version. Automatisch: Sie wird im Hintergrund geladen und installiert und gilt ab dem nächsten Start – „Neu starten“ in der Seitenleiste wechselt sofort. Unter Linux (deb, rpm) fragt die Installation nach dem Admin-Passwort und startet deshalb erst auf Klick.")}</p>
    <div class="section">{t("Entwicklerversion")}</div>
    <div class="rows">
      <div class="row">
        <span class="grow">
          {#if dev}
            <span class="mono">{dev.version}</span>{#if dev.notes}<span class="muted">{` · ${dev.notes}`}</span>{/if}
          {:else if dev === null}
            {t("Keine neuere Entwicklerversion")}
          {:else}
            {t("Neuester Stand von main")}
          {/if}
        </span>
        {#if dev && updater.phase !== "ready"}
          <button class="btn primary" disabled={devBusy || updater.phase !== "idle" && updater.phase !== "available"} onclick={installDev}>
            {devBusy ? t("Wird installiert …") : t("Installieren")}
          </button>
        {/if}
        <button class="btn" disabled={devBusy} onclick={lookForDev}>{t("Jetzt suchen")}</button>
      </div>
      {#if devError}
        <div class="row small warn">{devError}</div>
      {/if}
    </div>
    <p class="foot">{t("Jeder Push auf main baut Hollr für Apple Silicon. Installiert wird so ein Stand nur hier auf Klick, nie automatisch. Die nächste reguläre Version ist neuer und kommt dann wieder wie gewohnt.")}</p>
  {:else}
    <p class="foot">{t("Updates gibt es nur in der installierten App, nicht im Entwicklungsmodus.")}</p>
  {/if}

  <div class="section">{t("Quellcode")}</div>
  <div class="rows">
    <button class="row" onclick={() => open(REPO)}>
      <span class="grow">GitHub · sensedrive/hollr</span><span class="muted"><Icon name="↗" size={15} /></span>
    </button>
    <button class="row" onclick={() => open(`${REPO}/issues`)}>
      <span class="grow">{t("Fehler melden oder Wunsch äußern")}</span><span class="muted"><Icon name="↗" size={15} /></span>
    </button>
  </div>
  <p class="foot">{t("Hollr ist Open Source (MIT) – github.com/sensedrive/hollr")}</p>
</div>

<style>
  .hero { display: grid; gap: 4px; padding: 18px; }
  .logo { font-size: 26px; font-weight: 700; letter-spacing: -.01em; }
  .foot { color: var(--dim); font-size: 12px; margin: 6px 4px 0; }
  .warn { color: var(--orange); }
</style>
