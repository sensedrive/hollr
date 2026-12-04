<script lang="ts">
  // The quiet first row of a repo in „Worktrees“: its main checkout – how big it is and which build/dependency
  // folders make it big (`desktop/src-tauri/target 11 GB`), with how each comes back. Hover: „Im Finder zeigen“ and
  // „Build-Ordner …“ (ArtifactsDialog: only recreatable, git-ignored folders, checked by the server). Their removal
  // runs as a job on this row: „Build-Ordner werden entfernt …“, a failure in red with retry/discard.
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { elapsed } from "$lib/views/dashboard/util";
  import type { ArtifactsJob, HeavyDir } from "./worktrees";

  let { root, size, heavy = [], max, finder, onReveal, job, onArtifacts, onRetry, onDismiss }: {
    root: string;
    size: number;
    heavy?: HeavyDir[];
    /** bytes of the biggest row on the page: the bar's 100 % */
    max: number;
    finder: boolean;
    onReveal: () => void;
    /** its build folders' removal */
    job?: ArtifactsJob;
    onArtifacts: () => void;
    onRetry: () => void;
    onDismiss: () => void;
  } = $props();

  const going = $derived(job?.phase === "queued" || job?.phase === "running");

  /** how a kind of folder comes back once deleted */
  const BACK: Record<string, string> = {
    target: "cargo clean / neu bauen",
    node_modules: "bun install / npm install",
    DerivedData: "Xcode baut neu",
    ".next": "neu bauen",
    dist: "neu bauen",
    build: "neu bauen",
    ".venv": "uv sync / pip install",
    vendor: "composer install",
  };

  const top = $derived(heavy.slice(0, 3));
  const heavySum = $derived(heavy.reduce((n, h) => n + h.size, 0));
  const full = $derived(size && max ? Math.min(100, Math.max(4, (100 * size) / max)) : 0);
  const hints = $derived([...new Set(top.map((h) => h.name))].filter((n) => BACK[n]).map((n) => `${n} – ${t(BACK[n]!)}`));
</script>

<div class="row" class:failed={job?.phase === "failed"}>
  <div class="size">
    <span class="num">{bytes(size)}</span>
    <span class="bar">{#if full}<i class="heavy" style:width="{(full * heavySum) / size}%"></i><i class="rest" style:width="{full - (full * heavySum) / size}%"></i>{/if}</span>
  </div>
  <div class="main">
    <div class="line">
      <span class="label">{t("Hauptordner")}</span>
      {#if job?.phase === "running"}<span class="pill working"><i class="spin"></i>{t("Build-Ordner werden entfernt …")}</span>
      {:else if job?.phase === "queued"}<span class="pill quiet"><Icon name="clock" size={11} />{t("Build-Ordner warten …")}</span>
      {:else if job?.phase === "failed"}<span class="pill red">{t("Build-Ordner: fehlgeschlagen")}</span>{/if}
      <span class="path mono" title={root}>{root.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>
    </div>
    {#if job?.phase === "failed"}
      <div class="error mono"><Icon name="alert" size={13} /><span>{job.error}</span></div>
    {/if}
    {#if top.length}
      <div class="dirs">
        {#each top as h (h.path ?? h.name)}<span class="dir"><i></i><span class="mono">{h.path ?? h.name}</span> <b>{bytes(h.size)}</b></span>{/each}
      </div>
      {#if hints.length}<div class="hint" title={t("Hollr löscht keine Ordner")}>{t("Build-Ordner, kommen wieder: {hints}", { hints: hints.join(" · ") })}</div>{/if}
    {/if}
  </div>
  {#if going && job}
    <span class="age">{elapsed(job.startedAt)}</span>
  {:else if job?.phase === "failed"}
    <button class="btn secondary small" onclick={onRetry}><Icon name="reload" size={14} />{t("Erneut versuchen")}</button>
    <button class="btn ghost small" onclick={onDismiss}>{t("Verwerfen")}</button>
  {:else}
    <span class="hover">
      {#if finder}<button class="btn ghost small icon" title={t("Im Finder zeigen")} aria-label={t("Im Finder zeigen")} onclick={onReveal}><Icon name="folder" size={14} /></button>{/if}
      {#if heavySum > 0}<button class="btn secondary small" title={t("node_modules & Co. entfernen – der Hauptordner bleibt")} onclick={onArtifacts}><Icon name="drive" size={14} />{t("Build-Ordner …")}</button>{/if}
    </span>
  {/if}
</div>

<style>
  .row { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 9px 12px 9px 14px; box-sizing: border-box;
    background: color-mix(in srgb, var(--blue) 5%, transparent); }
  .size { width: 80px; flex: none; display: grid; justify-items: end; gap: 5px; align-self: flex-start; padding-top: 2px; }
  .num { font: 600 12.5px var(--mono); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .bar { display: flex; width: 72px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .bar i { display: block; height: 100%; }
  .bar .heavy { background: var(--orange); }
  .bar .rest { background: var(--blue); }
  .main { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .line { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .label { font-size: 13px; font-weight: 600; flex: none; }
  .path { font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; user-select: text; }
  .dirs { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--muted); }
  .dir { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
  .dir i { width: 6px; height: 6px; border-radius: 50%; background: var(--orange); }
  .dir .mono { font-size: 11.5px; user-select: text; }
  .dir b { color: var(--fg); font: 600 12px var(--mono); }
  .hint { font-size: 11.5px; color: var(--dim); }
  .hover { display: inline-flex; align-items: center; gap: 4px; flex: none; opacity: 0; }
  .row:hover .hover, .hover:focus-within { opacity: 1; }
  .btn.icon { width: 28px; padding: 0; }
  .age { font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .row.failed { position: relative; background: color-mix(in srgb, var(--red) 6%, transparent); }
  .row.failed::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--red); }
  .error { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; line-height: 1.45; color: var(--red); white-space: pre-wrap; user-select: text; }
  .error :global(svg) { flex: none; margin-top: 2px; }
  .pill { height: 18px; padding: 0 7px; border: 0; font-size: 11px; flex: none; display: inline-flex; align-items: center; gap: 5px; border-radius: 99px; }
  .pill.working { background: color-mix(in srgb, var(--purple) 15%, transparent); color: var(--purple); }
  .pill.quiet { background: var(--wash); color: var(--muted); }
  .pill.red { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .spin { width: 9px; height: 9px; border-radius: 50%; box-sizing: border-box; border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
    border-top-color: currentColor; animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
