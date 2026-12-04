<script lang="ts">
  // „Aufräumen“ › Caches: per machine the developer tools' caches that exist there (bun, npm, pnpm, yarn, Homebrew,
  // Xcode, cargo, pip, uv, Go, Playwright), biggest first, each with the command that clears it. „Leeren …“ shows that
  // command before it runs; it then runs as a job on the server and the row says „wird geleert …“. A cache without
  // its own command is only shown, with why (Hollr deletes no folders). On a Mac, Mole's section follows (Mole.svelte).
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { showError } from "$lib/shared.svelte";
  import { go } from "$lib/store.svelte";
  import { type Cache, cachesTidyBytes, cachesTotal, cleanCache, dismissCache, retryCache, runningJobs } from "./cleanup";
  import { cleanup, load, tooOld } from "./data.svelte";
  import Mole from "./Mole.svelte";
  import Row from "./Row.svelte";

  let { machines }: { machines: { id: string; label: string }[] } = $props();

  let filter = $state<"all" | "tidy">("all");
  let confirm = $state<{ server: string; c: Cache } | null>(null);

  const many = $derived(machines.length > 1);
  const scans = $derived(machines.map((m) => cleanup.caches[m.id]).filter((s) => !!s));
  const all = $derived(scans.reduce((n, s) => n + s.caches.length, 0));
  const tidy = $derived(scans.reduce((n, s) => n + s.caches.filter((c) => c.tidy).length, 0));
  const total = $derived(scans.reduce((n, s) => n + cachesTotal(s), 0));
  const tidyBytes = $derived(scans.reduce((n, s) => n + cachesTidyBytes(s), 0));
  const going = $derived(machines.reduce((n, m) => n + runningJobs(cleanup.caches[m.id]), 0));
  const scanning = $derived(machines.some((m) => cleanup.caches[m.id]?.scanning));

  const shown = (list: Cache[]) =>
    list.filter((c) => filter === "all" || c.tidy || c.job).sort((a, b) => (b.size ?? -1) - (a.size ?? -1));

  async function clean(server: string, id: string) {
    confirm = null;
    try {
      await cleanCache(server, id);
    } catch (e) {
      showError(e);
    }
    await load(server, "caches");
  }
  async function retry(server: string, id: string) {
    try {
      await retryCache(server, id);
    } catch (e) {
      showError(e);
    }
    await load(server, "caches");
  }
  async function dismiss(server: string, id: string) {
    await dismissCache(server, id).catch(showError);
    await load(server, "caches");
  }
</script>

<div class="bar">
  <div class="sub">
    {#if scans.length}
      {t("{n} Caches", { n: all })} · <b>{bytes(total)}</b>
      {#if tidyBytes}{" · "}<span class="green">{t("{size} leerbar", { size: bytes(tidyBytes) })}</span>{/if}
      · {t("geleert nur mit dem eigenen Befehl des Werkzeugs")}
    {:else}&nbsp;{/if}
  </div>
  <button class="btn ghost" onclick={() => Promise.all(machines.map((m) => load(m.id, "caches", true)))} disabled={!!scanning}>
    <Icon name="reload" size={15} spin={!!scanning} />{t("Neu prüfen")}</button>
  {#if going}<span class="running"><Icon name="loader" size={13} spin />{t("{n} laufen …", { n: going })}</span>{/if}
</div>

{#if all}
  <div class="chips" role="radiogroup" aria-label={t("Filter")}>
    <button class="chip" class:on={filter === "all"} role="radio" aria-checked={filter === "all"} onclick={() => (filter = "all")}>{t("Alle")}<span class="n">{all}</span></button>
    <button class="chip" class:on={filter === "tidy"} role="radio" aria-checked={filter === "tidy"} onclick={() => (filter = "tidy")}>
      <Icon name="check" size={12} />{t("Leerbar")}<span class="n" class:green={tidy > 0}>{tidy}</span></button>
  </div>
{/if}

{#each machines as m, mi (m.id)}
  {@const scan = cleanup.caches[m.id]}
  {@const err = cleanup.errors[`caches|${m.id}`]}
  {@const list = scan ? shown(scan.caches) : []}
  {@const max = Math.max(1, ...(scan?.caches ?? []).map((c) => c.size ?? 0))}
  <div class="shead" class:first={mi === 0}>
    <span class="stitle">{many ? m.label : t("Caches")}</span><span class="grow"></span>
    {#if scan?.scanning}<span class="scan">{scan.scanning.total ? t("Größen werden berechnet … {done} von {total}", { done: scan.scanning.done, total: scan.scanning.total }) : t("prüft …")}</span>
    {:else if scan && cachesTidyBytes(scan)}<span class="smeta green">{t("{size} leerbar", { size: bytes(cachesTidyBytes(scan)) })}</span>{/if}
  </div>
  {#if err && !scan}
    <div class="card note warn"><Icon name="alert" size={15} /><span class="grow">{tooOld(m.id, "caches") ? t("Hollr auf diesem Rechner ist zu alt für „Aufräumen“.") : err}</span>
      {#if tooOld(m.id, "caches")}<button class="btn secondary" onclick={() => go({ view: "tools", server: m.id })}>{t("Hollr aktualisieren …")}</button>{/if}</div>
  {:else if !scan || (scan.at === null && scan.scanning)}
    <div class="group">{#each [0, 1, 2, 3] as i (i)}<div class="skrow"><div class="skeleton" style="width: 80px; height: 14px"></div><div class="skeleton" style="flex: 1; height: 14px; max-width: {35 + i * 12}%"></div></div>{/each}</div>
  {:else if !list.length}
    <div class="empty">{filter === "tidy" ? t("Nichts zu leeren.") : t("Keine bekannten Caches auf diesem Rechner.")}</div>
  {:else}
    <div class="group">
      {#each list as c (c.id)}
        <Row size={c.size} {max} tone="purple" name={c.label} mono={false} job={c.job} running="wird geleert …"
          onRetry={() => retry(m.id, c.id)} onDismiss={() => dismiss(m.id, c.id)}>
          {#snippet pills()}{#if !c.command}<span class="pill">{t("nur anzeigen")}</span>{/if}{/snippet}
          {#snippet meta()}
            <span class="mono">{c.path.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>
            <span>{c.showOnly ? t(c.showOnly) : t(c.note)}</span>
            {#if c.old?.length}<span>{t("alt: {names}", { names: c.old.join(", ") })}{#if c.oldSize} ({bytes(c.oldSize)}){/if}</span>{/if}
            {#if c.command}<span class="mono cmd">{c.command}</span>{/if}
          {/snippet}
          {#snippet actions()}
            {#if c.command && (c.size ?? 0) > 0}<button class="btn small secondary" onclick={() => (confirm = { server: m.id, c })}><Icon name="trash" size={13} />{t("Leeren …")}</button>{/if}
          {/snippet}
        </Row>
      {/each}
    </div>
  {/if}
  {#if scan?.mole && filter === "all"}
    <!-- macOS: Mole, what it would clear beyond this list (Mole.svelte) -->
    <Mole server={m.id} mole={scan.mole} scanning={!!scan.scanning} />
  {/if}
{/each}

{#if confirm}
  {@const { server, c } = confirm}
  <Modal icon="folder" place="center" width={540} title={t("{name}-Cache leeren?", { name: c.label })} onClose={() => (confirm = null)}>
    <div class="dsub mono">{c.path.replace(/^\/(Users|home)\/[^/]+/, "~")}{#if c.size !== undefined}{" · "}{bytes(c.size)}{/if}{#if many}{" · "}{machines.find((x) => x.id === server)?.label}{/if}</div>
    <p class="muted">{t("Hollr ruft den eigenen Befehl des Werkzeugs auf, nichts sonst wird gelöscht – {note}.", { note: t(c.note) })}</p>
    <div class="cmdbox mono">$ {c.command}</div>
    <div class="free"><Icon name="drive" size={15} />{t("Wird frei: bis")} <b class="mono">{bytes(c.size ?? 0)}</b><span class="dim">· {t("läuft im Hintergrund, die Zeile zeigt den Stand")}</span></div>
    <div class="buttons">
      <button class="btn" onclick={() => (confirm = null)}>{t("Abbrechen")}</button>
      <button class="btn primary" onclick={() => clean(server, c.id)}><Icon name="trash" size={14} />{t("Leeren")}</button>
    </div>
  </Modal>
{/if}

<style>
  .bar { display: flex; align-items: center; gap: 8px; }
  .sub { flex: 1; min-width: 0; font-size: 13px; color: var(--muted); }
  .sub b { color: var(--fg); font-weight: 600; }
  .green { color: var(--green); }
  .dim { color: var(--dim); }
  .grow { flex: 1; }
  .running { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border-radius: var(--r-md, 8px); font-size: 13px; font-weight: 550; white-space: nowrap;
    color: var(--purple); background: color-mix(in srgb, var(--purple) 12%, transparent); }
  .chips { display: flex; align-items: center; gap: 6px; margin-top: 14px; }
  .chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: 99px;
    font-size: 12.5px; font-weight: 500; white-space: nowrap; background: var(--raised); color: var(--muted); box-shadow: inset 0 0 0 1px var(--border); }
  .chip:hover { color: var(--fg); }
  .chip.on { background: var(--accent-soft); color: var(--fg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .chip .n { font: 11px var(--mono); color: var(--dim); }
  .chip .n.green { color: var(--green); }
  .shead { display: flex; align-items: baseline; gap: 9px; margin: 22px 2px 8px; }
  .stitle { font-size: 15px; font-weight: 600; }
  .smeta { font-size: 12px; white-space: nowrap; }
  .scan { font-size: 12px; color: var(--purple); }
  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .skrow { display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 14px; }
  .pill { display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none;
    color: var(--muted); background: color-mix(in srgb, var(--dim) 16%, transparent); }
  .cmd { color: var(--muted); }
  .empty { padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .note.warn { display: flex; align-items: center; gap: 8px; color: var(--orange); }
  .dsub { margin: -6px 0 12px; font-size: 12px; color: var(--muted); }
  p { margin: 0 0 12px; font-size: 13px; }
  .cmdbox { padding: 10px 12px; border-radius: var(--r-row); background: var(--raised); font-size: 12.5px; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
</style>
