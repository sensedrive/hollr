<script lang="ts">
  // „Build-Ordner …“ of a main checkout or worktree: the recreatable folders the scan measured, as the server checks
  // them right now – each with its kind (dependencies: back with the next install, a download; build output: back
  // with the next build), its size and why it may go (git ignores it, its manifest lies beside it). A folder changed in
  // the last 24 h starts unticked; ticking it makes the button „Trotzdem entfernen“ (the second confirmation). A
  // process that may build or install there (node, cargo, vite …) blocks everything until it ends; open shells and
  // agent CLIs are only named („Offen: 2 Shells, omp“). Confirming closes at once (AGENTS.md): the server
  // removes them in the background and the row says so.
  import { onMount } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes, errText } from "$lib/serverapi";
  import { go } from "$lib/store.svelte";
  import { relTime } from "$lib/views/dashboard/util";
  import { type ArtifactsCheck, checkArtifacts, type FolderCheck } from "./worktrees";

  let { server, root, title, onClose, onConfirm }: {
    server: string;
    root: string;
    /** „hollr“ (main checkout) or the worktree's branch */
    title: string;
    onClose: () => void;
    onConfirm: (dirs: string[], force: boolean) => void;
  } = $props();

  let c = $state<ArtifactsCheck | null>(null);
  let error = $state("");
  let picked = $state<Record<string, boolean>>({});

  onMount(() => {
    checkArtifacts(server, root)
      .then((r) => {
        c = r;
        for (const f of r.folders) picked[f.path] = !f.refusal;
      })
      .catch((e) => (error = errText(e)));
  });

  const chosen = $derived((c?.folders ?? []).filter((f) => picked[f.path] && (!f.refusal || f.soft)));
  const force = $derived(chosen.some((f) => f.soft));
  const size = $derived(chosen.reduce((n, f) => n + f.size, 0));
  const deps = $derived(chosen.filter((f) => f.kind === "deps").reduce((n, f) => n + f.size, 0));
  const tilde = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~");
  const kindLabel = (f: FolderCheck) => (f.kind === "deps" ? t("Abhängigkeiten") : t("Build-Ausgabe"));
  const backText = (f: FolderCheck) =>
    f.kind === "deps" ? t("kommt mit {how} wieder – Download", { how: f.back }) : t("kommt mit {how} wieder", { how: f.back });
</script>

<Modal icon="drive" place="center" width={640} title={t("Build-Ordner von {name} entfernen?", { name: title })} {onClose}>
  <div class="sub mono">{tilde(root)}{c ? ` · ${c.kind === "main" ? t("Hauptordner") : t("Worktree")}` : ""}</div>
  {#if error}
    <div class="box red"><Icon name="alert" size={14} /><span>{error}</span></div>
  {:else if !c}
    <div class="list">{#each [0, 1, 2] as i (i)}<div class="skrow"><div class="skeleton" style="height: 14px; width: {50 + i * 12}%"></div></div>{/each}</div>
  {:else}
    {#if c.blocked}
      <div class="box red">
        <Icon name="alert" size={14} />
        <span class="grow"><b>{c.blocked}</b>
          <span class="procs">{c.procs.map((p) => (p.count > 1 ? `${p.name} ×${p.count}` : p.name)).join(" · ")}</span>
          <span class="muted">{t("Hollr löscht nichts, worin gerade gebaut oder installiert werden könnte. Beenden geht unter „Prozesse“.")}</span></span>
      </div>
    {:else}
      <p class="muted">{t("Nur Ordner, die git ignoriert und die ihr Projekt neu erzeugt. Abhängigkeiten kommen mit dem nächsten Install wieder (Download), Build-Ausgabe mit dem nächsten Build.")}</p>
    {/if}
    {#if c.open}
      <div class="openinfo"><Icon name="info" size={13} /><span>{t("Offen: {what} – stört nicht, sie bauen nichts in diesen Ordnern.", { what: c.open })}</span></div>
    {/if}
    {#if !c.folders.length}
      <div class="empty">{t("Keine Build-Ordner gemessen – neu prüfen.")}</div>
    {:else}
      <div class="list" class:dim={!!c.blocked}>
        {#each c.folders as f (f.path)}
          {@const hard = !!f.refusal && !f.soft}
          <label class="folder" class:off={hard}>
            <input type="checkbox" bind:checked={picked[f.path]} disabled={hard || !!c.blocked} />
            <span class="grow">
              <span class="line"><span class="mono name">{f.path}</span><span class="kind {f.kind}">{kindLabel(f)}</span></span>
              <span class="meta">
                <span>{backText(f)}</span>
                {#if f.ignored}<span class="ok"><Icon name="check" size={11} />{t("git-ignoriert")}</span>{/if}
                {#if f.manifest}<span class="ok"><Icon name="check" size={11} />{t("{file} daneben", { file: f.manifest })}</span>{/if}
                {#if f.soft}<span class="orange"><Icon name="clock" size={11} />{t("geändert {when} – läuft gerade ein Install oder Build?", { when: relTime(f.changedAt) })}</span>
                {:else if f.refusal}<span class="red">{f.refusal}</span>{/if}
              </span>
            </span>
            <span class="size mono">{bytes(f.size)}</span>
          </label>
        {/each}
      </div>
    {/if}
    {#if force}
      <div class="box orange"><Icon name="alert" size={14} /><span>{t("Darunter sind Ordner, die sich in den letzten 24 Stunden geändert haben. Läuft gerade ein Install oder Build, bricht er ab.")}</span></div>
    {/if}
    <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(size)}</b>
      {#if chosen.length}<span class="dim">{[t("{n} Ordner", { n: chosen.length }), deps ? t("davon Abhängigkeiten {size} (Download)", { size: bytes(deps) }) : "", t("danach misst Hollr neu")].filter(Boolean).join(" · ")}</span>{/if}</div>
  {/if}
  <div class="buttons">
    <span class="cmd">{t("endgültig gelöscht, nicht im Papierkorb")}</span>
    {#if c?.blocked}<button class="btn ghost" onclick={() => { onClose(); go({ view: "cleanup", tab: "procs" }); }}>{t("Zu Prozesse")}</button>{/if}
    <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
    <button class="btn primary" class:danger-fill={force} disabled={!c || !!c.blocked || !chosen.length}
      onclick={() => onConfirm(chosen.map((f) => f.path), force)}><Icon name="trash" size={14} />
      {force ? t("Trotzdem entfernen") : chosen.length === 1 ? t("1 Ordner entfernen") : t("{n} Ordner entfernen", { n: chosen.length })}</button>
  </div>
</Modal>

<style>
  .sub { margin: -6px 0 12px; font-size: 12px; color: var(--muted); }
  p { margin: 0 0 12px; font-size: 13px; }
  .grow { flex: 1; min-width: 0; }
  .list { display: grid; padding: 0 12px; border-radius: var(--r-row); background: var(--raised); max-height: 320px; overflow-y: auto; }
  .list.dim { opacity: 0.6; }
  .skrow { padding: 12px 0; }
  .folder { display: flex; align-items: flex-start; gap: 10px; padding: 9px 2px; cursor: pointer; }
  .folder + .folder { box-shadow: inset 0 1px 0 var(--border); }
  .folder.off { cursor: default; }
  .folder input { margin-top: 2px; accent-color: var(--accent); }
  .folder .grow { display: grid; gap: 3px; }
  .line { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .name { font-size: 12.5px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .off .name { color: var(--dim); }
  .kind { height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; display: inline-flex; align-items: center; flex: none; }
  .kind.deps { color: var(--orange); background: color-mix(in srgb, var(--orange) 15%, transparent); }
  .kind.build { color: var(--blue); background: color-mix(in srgb, var(--blue) 15%, transparent); }
  .meta { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 11.5px; color: var(--dim); }
  .meta span { display: inline-flex; align-items: center; gap: 4px; }
  .ok :global(svg) { color: var(--green); }
  .orange { color: var(--orange); }
  .red { color: var(--red); }
  .dim { color: var(--dim); }
  .size { width: 72px; text-align: right; font-size: 12.5px; font-weight: 600; flex: none; }
  .box { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; padding: 10px 12px; border-radius: var(--r-row); font-size: 13px; }
  .box :global(svg) { flex: none; margin-top: 2px; }
  .box.red { color: var(--red); background: color-mix(in srgb, var(--red) 8%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--red) 30%, transparent); }
  .box.orange { margin: 12px 0 0; color: var(--orange); background: color-mix(in srgb, var(--orange) 9%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orange) 30%, transparent); }
  .box .grow { display: grid; gap: 4px; }
  .procs { font: 12px var(--mono); color: var(--fg); }
  .box .muted { font-size: 12px; }
  .openinfo { display: flex; align-items: center; gap: 6px; margin: 0 0 10px; font-size: 12px; color: var(--muted); }
  .empty { padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
  .free b { color: var(--fg); font-size: 12.5px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
  .danger-fill { background: var(--red); border-color: var(--red); color: white; }
</style>
