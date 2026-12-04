<script lang="ts">
  // „Aufräumen“ › Caches › Mole (tw93/Mole, macOS only): what Mole would clear beyond Hollr's own cache list, always
  // its own preview first. Project artifacts (`mo purge --dry-run`: nothing touched in the last 7 days) as a list with
  // kind and size, „Alle mit Mole entfernen …“; caches, logs and the Trash (`mo clean --dry-run`) as groups, „Mit Mole
  // aufräumen …“. Both confirm with exactly the preview and run as a job on the server. Not installed: what it would
  // add and „Mole installieren“ (`brew install mole`) when Homebrew is there.
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { showError } from "$lib/shared.svelte";
  import { elapsed, relTime } from "$lib/views/dashboard/util";
  import { dismissCache, type Job, type MoleJobId, type MoleState, purgeTargets, retryCache, runMole } from "./cleanup";
  import { load } from "./data.svelte";
  import MoleDialog from "./MoleDialog.svelte";
  import Row from "./Row.svelte";

  let { server, mole, scanning }: { server: string; mole: MoleState; scanning: boolean } = $props();

  const FOLD = 8;
  let confirm = $state<MoleJobId | null>(null);
  let open = $state(false);

  const targets = $derived(purgeTargets(mole));
  const purgeSize = $derived(targets.reduce((n, i) => n + (i.size ?? 0), 0));
  const items = $derived(mole.purge?.items ?? []);
  const shown = $derived(open || items.length <= FOLD + 1 ? items : items.slice(0, FOLD));
  const max = $derived(Math.max(1, ...items.map((i) => i.size ?? 0), ...(mole.clean?.preview.sections ?? []).map((s) => s.size)));
  const job = (id: MoleJobId): Job | undefined => mole.jobs?.[id];
  const going = (id: MoleJobId) => !!job(id) && job(id)?.phase !== "failed";

  async function start(id: MoleJobId) {
    confirm = null;
    try {
      await runMole(server, id, id === "mole-purge" ? targets.map((i) => i.path) : undefined);
    } catch (e) {
      showError(e);
    }
    await load(server, "caches");
  }
  async function settle(id: MoleJobId, retry: boolean) {
    try {
      await (retry ? retryCache(server, id) : dismissCache(server, id));
    } catch (e) {
      showError(e);
    }
    await load(server, "caches");
  }
</script>

{#snippet jobState(id: MoleJobId, running: string)}
  {@const j = job(id)}
  {#if j?.phase === "running"}<span class="jpill run"><Icon name="loader" size={10} spin />{t(running)} <span class="dim">{elapsed(j.startedAt)}</span></span>
  {:else if j?.phase === "queued"}<span class="jpill"><Icon name="clock" size={11} />{t("wartet …")}</span>
  {:else if j?.phase === "failed"}<span class="jpill bad">{t("fehlgeschlagen")}</span>{/if}
{/snippet}

{#snippet failure(id: MoleJobId)}
  {@const j = job(id)}
  {#if j?.phase === "failed"}
    <div class="fail"><Icon name="alert" size={13} /><span class="mono grow">{j.error}</span>
      <button class="btn secondary small" onclick={() => settle(id, true)}><Icon name="reload" size={13} />{t("Erneut versuchen")}</button>
      <button class="btn ghost small" onclick={() => settle(id, false)}>{t("Verwerfen")}</button></div>
  {/if}
{/snippet}

<div class="mhead">
  <span class="logo">🐹</span><span class="title">Mole</span>
  <span class="dim">
    {#if !mole.installed}{t("nicht installiert")}
    {:else}Mole {mole.version ?? ""}{#if mole.purge?.at}{" · "}{t("Vorschau {when}", { when: relTime(mole.purge.at) })}{/if}{/if}
  </span>
  <span class="grow"></span>
  {#if mole.installed}
    <button class="btn ghost small" onclick={() => load(server, "caches", true)} disabled={scanning}><Icon name="reload" size={13} spin={scanning} />{t("Vorschau neu")}</button>
  {/if}
</div>

{#if !mole.installed}
  <div class="card intro">
    <div class="grow">
      <p class="muted">{t("Mole (tw93/Mole, frei, GPL) räumt auf dem Mac auf, was Hollrs eigene Liste nicht abdeckt. Hollr zeigt immer erst Moles Vorschau und lässt es nur nach deiner Bestätigung laufen – nie mit sudo.")}</p>
      <div class="adds">
        <span><Icon name="drive" size={15} /><b>{t("Projekt-Artefakte in allen Projektordnern")}</b><span class="dim">{t("node_modules, target, dist … mit Moles eigener Regel: nichts, was in 7 Tagen angefasst wurde")}</span></span>
        <span><Icon name="folder" size={15} /><b>{t("App-Caches, Logs, Browser-Caches")}</b><span class="dim">{t("was Hollrs Liste oben nicht kennt – in Gruppen, mit Vorschau")}</span></span>
        <span><Icon name="trash" size={15} /><b>{t("Reste deinstallierter Apps und der Papierkorb")}</b><span class="dim">{t("Mole leert ihn mit – die Bestätigung sagt es jedes Mal")}</span></span>
      </div>
      {@render failure("mole-install")}
    </div>
    <div class="install">
      {#if going("mole-install")}{@render jobState("mole-install", "wird installiert …")}
      {:else if mole.brew}
        <button class="btn primary" onclick={() => (confirm = "mole-install")}><Icon name="download" size={15} />{t("Mole installieren")}</button>
        <span class="mono dim">brew install mole</span>
      {:else}
        <span class="dim small">{t("Ohne Homebrew: Mole selbst installieren (github.com/tw93/Mole)")}</span>
      {/if}
    </div>
  </div>
{:else}
  <div class="shead">
    <span class="stitle">{t("Projekt-Artefakte")}</span><span class="dim mono small">mo purge --dry-run</span>
    {@render jobState("mole-purge", "Mole räumt auf …")}
    <span class="grow"></span>
    <span class="smeta">{t("nur was 7 Tage unberührt ist")} · {targets.length} · <b class="mono">{bytes(purgeSize)}</b></span>
    {#if targets.length && !job("mole-purge")}
      <button class="btn secondary small" onclick={() => (confirm = "mole-purge")}><Icon name="trash" size={13} />{t("Alle mit Mole entfernen …")}</button>
    {/if}
  </div>
  {@render failure("mole-purge")}
  {#if mole.purge?.error}<div class="note warn"><Icon name="alert" size={13} /><span class="mono">{mole.purge.error}</span></div>{/if}
  {#if !items.length}
    <div class="empty">{mole.purge ? t("Mole findet nichts, was 7 Tage unberührt ist.") : t("Noch keine Vorschau – „Vorschau neu“.")}</div>
  {:else}
    <div class="group">
      {#each shown as i (i.path)}
        <Row size={i.size ?? undefined} {max} tone="purple" name={i.name} running="Mole räumt auf …">
          {#snippet pills()}
            <span class="pill {i.kind}">{i.kind === "deps" ? t("Abhängigkeiten") : t("Build-Ausgabe")}</span>
            {#if i.cloud}<span class="pill dim">{t("Cloud – Mole lässt es aus")}</span>{/if}
          {/snippet}
          {#snippet meta()}<span class="mono">{i.path.slice(0, -i.name.length - 1)}</span>{/snippet}
        </Row>
      {/each}
      {#if shown.length < items.length}
        <button class="fold" onclick={() => (open = true)}><span class="grow">{t("{n} weitere", { n: items.length - shown.length })}</span><Icon name="chevronD" size={14} /></button>
      {/if}
    </div>
  {/if}

  {@const clean = mole.clean}
  <div class="shead">
    <span class="stitle">{t("Caches, Logs, Papierkorb")}</span><span class="dim mono small">mo clean --dry-run</span>
    {@render jobState("mole-clean", "Mole räumt auf …")}
    <span class="grow"></span>
    {#if clean}<span class="smeta">{#if clean.systemSkipped}{t("ohne Systemteile")}{" · "}{/if}<b class="mono">{bytes(clean.preview.total)}</b></span>{/if}
    {#if clean?.preview.items && !job("mole-clean")}
      <button class="btn secondary small" onclick={() => (confirm = "mole-clean")}><Icon name="trash" size={13} />{t("Mit Mole aufräumen …")}</button>
    {/if}
  </div>
  {@render failure("mole-clean")}
  {#if clean?.error}<div class="note warn"><Icon name="alert" size={13} /><span class="mono">{clean.error}</span></div>{/if}
  {#if !clean?.preview.sections.length}
    <div class="empty">{clean ? t("Mole findet nichts zum Aufräumen.") : t("Noch keine Vorschau – „Vorschau neu“.")}</div>
  {:else}
    <div class="group">
      {#each clean.preview.sections as sec (sec.name)}
        <Row size={sec.size} {max} tone="purple" name={sec.name} mono={false} running="Mole räumt auf …">
          {#snippet meta()}<span>{t("{n} Einträge", { n: sec.items })}{#if sec.unknown}{" · "}{t("{n} ohne Größe", { n: sec.unknown })}{/if}</span>{/snippet}
        </Row>
      {/each}
    </div>
    <div class="notes">
      {#if clean.preview.trash}<span class="orange"><Icon name="trash" size={12} />{t("Der Papierkorb wird geleert ({n} Einträge)", { n: clean.preview.trash.items })}</span>{/if}
      {#if clean.systemSkipped}<span><Icon name="info" size={12} />{t("Systemweite Caches lässt Mole aus – sie bräuchten Administrator-Rechte, Hollr ruft Mole nie mit sudo auf.")}</span>{/if}
    </div>
  {/if}
{/if}

{#if confirm}
  <MoleDialog id={confirm} {mole} onClose={() => (confirm = null)} onConfirm={() => confirm && start(confirm)} />
{/if}

<style>
  .mhead { display: flex; align-items: center; gap: 9px; margin: 26px 2px 8px; }
  .logo { width: 22px; height: 22px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; font-size: 13px;
    background: color-mix(in srgb, var(--purple) 18%, transparent); }
  .title { font-size: 15px; font-weight: 600; }
  .grow { flex: 1; min-width: 0; }
  .dim { color: var(--dim); font-size: 12px; }
  .small { font-size: 11.5px; }
  .orange { color: var(--orange); }
  .intro { display: flex; gap: 16px; align-items: flex-start; padding: 16px 18px; }
  .intro p { margin: 0 0 12px; font-size: 13px; }
  .adds { display: grid; gap: 10px; }
  .adds > span { display: grid; grid-template-columns: 18px 1fr; column-gap: 10px; font-size: 13px; }
  .adds :global(svg) { color: var(--purple); margin-top: 2px; grid-row: span 2; }
  .adds b { font-weight: 550; }
  .install { display: grid; gap: 6px; justify-items: end; flex: none; }
  .shead { display: flex; align-items: center; gap: 9px; margin: 14px 2px 8px; flex-wrap: wrap; }
  .stitle { font-size: 13.5px; font-weight: 600; }
  .smeta { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .smeta b { color: var(--fg); font-weight: 600; }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .fold { all: unset; cursor: pointer; display: flex; align-items: center; gap: 14px; height: 40px; padding: 0 12px 0 108px; font-size: 12.5px; color: var(--muted); }
  .fold:hover { background: var(--raised); color: var(--fg); }
  .pill { display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none; }
  .pill.deps { color: var(--orange); background: color-mix(in srgb, var(--orange) 15%, transparent); }
  .pill.build { color: var(--blue); background: color-mix(in srgb, var(--blue) 15%, transparent); }
  .pill.dim { color: var(--muted); background: color-mix(in srgb, var(--dim) 16%, transparent); }
  .jpill { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 8px 0 6px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap;
    background: color-mix(in srgb, var(--dim) 15%, transparent); color: var(--muted); }
  .jpill.run { background: color-mix(in srgb, var(--purple) 15%, transparent); color: var(--purple); }
  .jpill.bad { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .fail { display: flex; align-items: flex-start; gap: 8px; margin: 0 2px 8px; padding: 8px 10px; border-radius: var(--r-row); font-size: 12px; color: var(--red);
    background: color-mix(in srgb, var(--red) 6%, transparent); }
  .fail .mono { font-size: 11.5px; white-space: pre-wrap; word-break: break-word; }
  .note { display: flex; align-items: flex-start; gap: 6px; margin: 0 2px 8px; font-size: 12px; }
  .note.warn { color: var(--orange); }
  .note .mono { font-size: 11.5px; white-space: pre-wrap; }
  .empty { padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .notes { display: grid; gap: 4px; margin: 8px 2px 0; font-size: 12px; color: var(--muted); }
  .notes span { display: inline-flex; align-items: center; gap: 6px; }
</style>
