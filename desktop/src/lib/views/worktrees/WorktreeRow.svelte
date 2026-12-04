<script lang="ts">
  // One worktree in the „Worktrees“ list: its size with a bar (node_modules & Co. in orange, scaled to the biggest of
  // the page), the branch, the tool that made it, status pills, the folder and its age. Hover (or focus) shows the
  // actions: Space öffnen, im Finder zeigen, Entfernen. A worktree whose folder is gone offers „Aufräumen“ (git forgets
  // it); a folder git forgot only Space öffnen / Finder – Hollr deletes no folders. Its removal runs on the server in
  // the background: „wartet …“ / „wird entfernt …“ (no actions meanwhile), a failure stays here in red with git's
  // message, „Erneut versuchen“ and „Verwerfen“. „Build-Ordner …“ (node_modules & Co.) opens ArtifactsDialog; their
  // removal is a job on this row too („Build-Ordner werden entfernt …“, a failure in red with retry/discard).
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { elapsed, relTime } from "$lib/views/dashboard/util";
  import { heavySize, TOOL_LABEL, type Worktree } from "./worktrees";

  let { w, max, finder, busy = false, job, onOpen, onReveal, onRemove, onPrune, onRetry, onDismiss, onArtifacts, onArtifactsRetry, onArtifactsDismiss }: {
    w: Worktree;
    /** bytes of the biggest worktree on the page: the bars' 100 % */
    max: number;
    finder: boolean;
    busy?: boolean;
    /** its removal: the server's, or one just confirmed that the server hasn't listed yet */
    job?: Worktree["job"];
    onOpen: () => void;
    onReveal: () => void;
    onRemove: () => void;
    onPrune: () => void;
    onRetry: () => void;
    onDismiss: () => void;
    onArtifacts: () => void;
    onArtifactsRetry: () => void;
    onArtifactsDismiss: () => void;
  } = $props();

  /** its build folders' removal – a removal of the whole worktree comes first */
  const aj = $derived(job ? undefined : w.artifacts);
  const ajGoing = $derived(aj?.phase === "queued" || aj?.phase === "running");

  const running = $derived(job?.phase === "queued" || job?.phase === "removing");

  const heavy = $derived(heavySize(w));
  const full = $derived(w.size && max ? Math.max(4, (100 * w.size) / max) : 0);
  const top = $derived(w.heavy?.[0]);
  const path = $derived(w.path.replace(/^\/(Users|home)\/[^/]+/, "~"));
  const name = $derived(w.branch ?? (w.orphan ? (w.path.split("/").pop() ?? w.path) : `${t("losgelöst")} ${w.head.slice(0, 7)}`));
</script>

<div class="row" class:busy class:running={running || ajGoing} class:failed={job?.phase === "failed" || aj?.phase === "failed"}>
  <div class="size">
    {#if w.missing}<span class="num dim">—</span>
    {:else if w.size !== undefined}<span class="num">{bytes(w.size)}</span>
    {:else}<span class="num"><span class="skeleton ph"></span></span>{/if}
    <span class="bar" title={w.heavy?.map((h) => `${h.name} ${bytes(h.size)}`).join(" · ")}>
      {#if full}<i class="heavy" style:width="{(full * heavy) / (w.size || 1)}%"></i><i class="rest" style:width="{full - (full * heavy) / (w.size || 1)}%"></i>{/if}
    </span>
  </div>
  <div class="main">
    <div class="line">
      <span class="branch" title={w.branch ?? w.path}>{name}</span>
      <span class="tool">{#if w.tool === "sandcastle"}<Icon name="castle" size={11} />{/if}{t(TOOL_LABEL[w.tool])}</span>
      {#if job?.phase === "removing"}<span class="pill working"><i class="spin"></i>{t("wird entfernt …")}</span>
      {:else if job?.phase === "queued"}<span class="pill quiet"><Icon name="clock" size={11} />{t("wartet …")}</span>
      {:else if job?.phase === "failed"}<span class="pill red">{t("fehlgeschlagen")}</span>{/if}
      {#if aj?.phase === "running"}<span class="pill working"><i class="spin"></i>{t("Build-Ordner werden entfernt …")}</span>
      {:else if aj?.phase === "queued"}<span class="pill quiet"><Icon name="clock" size={11} />{t("Build-Ordner warten …")}</span>
      {:else if aj?.phase === "failed"}<span class="pill red">{t("Build-Ordner: fehlgeschlagen")}</span>{/if}
      {#if !job}
      {#if w.pr?.state === "open"}<span class="pill accent">{t("PR #{n} offen", { n: w.pr.n })}</span>
      {:else if w.pr?.state === "closed"}<span class="pill quiet">{t("PR #{n} geschlossen", { n: w.pr.n })}</span>
      {:else if w.pr?.state === "merged" || w.merged}<span class="pill green">{t("gemergt")}</span>{/if}
      {#if w.dirty}<span class="pill orange">{t("{n} ungespeichert", { n: w.dirty })}</span>{/if}
      {#if w.unpushed}<span class="pill orange">{t("{n} nicht gepusht", { n: w.unpushed })}</span>{/if}
      {#if w.missing}<span class="pill red">{t("verwaist")}</span>{/if}
      {#if w.orphan}<span class="pill red">{t("von git vergessen")}</span>{/if}
      {#if w.space}<span class="pill live"><i></i>{t("in Benutzung")}</span>{/if}
      {#if w.locked !== undefined}<span class="pill quiet" title={w.locked}>{t("gesperrt")}</span>{/if}
      {/if}
    </div>
    {#if job?.phase === "failed"}
      <div class="error mono"><Icon name="alert" size={13} /><span>{job.error ?? t("Entfernen fehlgeschlagen")}</span></div>
    {:else if aj?.phase === "failed"}
      <div class="error mono"><Icon name="alert" size={13} /><span>{aj.error ?? t("Entfernen fehlgeschlagen")}</span></div>
    {:else}
    <div class="meta">
      <span class="path" title={w.path}>{path}</span>
      {#if running || ajGoing}
        {#if job?.phase === "removing" || aj?.phase === "running"}<span class="progress" role="progressbar" aria-label={t("wird entfernt …")}><i></i></span>{/if}
      {:else}
      {#if top && !w.missing}<span class="sep">·</span><span class="keep"><i class="dot"></i>{top.name} {bytes(top.size)}</span>{/if}
      {#if w.missing}<span class="sep">·</span><span class="keep red">{t("Ordner fehlt")}</span>{/if}
      {#if w.orphan}<span class="sep">·</span><span class="keep">{t("Hollr löscht keine Ordner")}</span>{/if}
      {#if w.space}<span class="sep">·</span><span class="keep">{t("Space „{label}“", { label: w.space.label })}</span>{/if}
      {/if}
    </div>
    {/if}
  </div>
  {#if running && job}
    <span class="age">{elapsed(job.startedAt)}</span>
  {:else if ajGoing && aj}
    <span class="age">{elapsed(aj.startedAt)}</span>
  {:else if !job && w.lastChange}<span class="age" title={new Date(w.lastChange).toLocaleString()}>{relTime(w.lastChange)}</span>{/if}
  <div class="acts">
    {#if running || ajGoing}
      <!-- nothing to do while the server removes it -->
    {:else if aj?.phase === "failed"}
      <button class="btn secondary small" disabled={busy} onclick={onArtifactsRetry}><Icon name="reload" size={14} />{t("Erneut versuchen")}</button>
      <button class="btn ghost small" disabled={busy} onclick={onArtifactsDismiss}>{t("Verwerfen")}</button>
    {:else if job?.phase === "failed"}
      <button class="btn secondary small" disabled={busy} onclick={onRetry}><Icon name="reload" size={14} />{t("Erneut versuchen")}</button>
      <button class="btn ghost small" disabled={busy} onclick={onDismiss}>{t("Verwerfen")}</button>
    {:else if w.missing}
      <button class="btn ghost small" disabled={busy} title={t("git vergisst den Worktree – der Ordner ist schon weg")} onclick={onPrune}>{t("Aufräumen")}</button>
    {:else}
      <span class="more" aria-hidden="true"><Icon name="more" size={15} /></span>
      <span class="hover">
        <button class="btn ghost small" disabled={busy} onclick={onOpen}><Icon name="layers" size={14} />{t("Space öffnen")}</button>
        {#if finder}<button class="btn ghost small icon" title={t("Im Finder zeigen")} aria-label={t("Im Finder zeigen")} onclick={onReveal}><Icon name="folder" size={14} /></button>{/if}
        {#if !w.orphan && heavy > 0}<button class="btn secondary small" disabled={busy} title={t("node_modules & Co. entfernen – der Worktree bleibt")} onclick={onArtifacts}><Icon name="drive" size={14} />{t("Build-Ordner …")}</button>{/if}
        {#if !w.orphan}<button class="btn small rm" disabled={busy} onclick={onRemove}><Icon name="trash" size={14} />{t("Entfernen")}</button>{/if}
      </span>
    {/if}
  </div>
</div>

<style>
  .row { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 8px 12px 8px 14px; box-sizing: border-box; }
  .row:hover, .row:focus-within { background: var(--raised); }
  .row.busy { opacity: 0.55; }
  .row.running .size, .row.running .line { opacity: 0.6; }
  .row.failed { position: relative; align-items: flex-start; background: color-mix(in srgb, var(--red) 6%, transparent); }
  .row.failed::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--red); }
  .error { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; line-height: 1.45; color: var(--red); user-select: text; }
  .error :global(svg) { flex: none; margin-top: 2px; }
  .pill.working { background: color-mix(in srgb, var(--purple) 15%, transparent); color: var(--purple); }
  .spin { width: 9px; height: 9px; border-radius: 50%; box-sizing: border-box; border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
    border-top-color: currentColor; animation: spin 0.8s linear infinite; }
  .progress { position: relative; display: block; width: 260px; height: 3px; margin-left: 10px; border-radius: 3px; background: var(--wash); overflow: hidden; flex: none; }
  .progress i { position: absolute; top: 0; bottom: 0; width: 28%; border-radius: 3px; background: var(--purple); animation: slide 1.4s ease-in-out infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes slide { from { left: -28%; } to { left: 100%; } }
  .size { width: 80px; flex: none; display: grid; justify-items: end; gap: 5px; }
  .num { font: 600 12.5px var(--mono); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ph { display: inline-block; width: 46px; height: 11px; border-radius: 4px; vertical-align: middle; }
  .bar { display: flex; width: 72px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .bar i { display: block; height: 100%; }
  .bar .heavy { background: var(--orange); }
  .bar .rest { background: color-mix(in srgb, var(--dim) 70%, transparent); }
  .main { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .line { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .branch { font: 550 13px var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; user-select: text; }
  .tool { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 99px; box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--muted); font-size: 11px; font-weight: 500; flex: none; white-space: nowrap; }
  .pill { height: 18px; padding: 0 7px; border: 0; font-size: 11px; flex: none; }
  .pill.accent { background: var(--accent-soft); color: var(--accent); }
  .pill.green { background: color-mix(in srgb, var(--green) 15%, transparent); color: var(--green); }
  .pill.orange { background: color-mix(in srgb, var(--orange) 15%, transparent); color: var(--orange); }
  .pill.red { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .pill.quiet { background: var(--wash); color: var(--muted); }
  .pill.live { background: color-mix(in srgb, var(--green) 15%, transparent); color: var(--green); }
  .pill.live i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
  .meta { display: flex; align-items: center; font-size: 11.5px; color: var(--dim); min-width: 0; }
  .path { font-family: var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; user-select: text; }
  .sep { padding: 0 6px; flex: none; }
  .keep { flex: none; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
  .keep.red { color: var(--red); }
  .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--orange); }
  .age { font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .acts { display: flex; align-items: center; gap: 4px; flex: none; }
  .more { width: 28px; display: inline-flex; justify-content: center; color: var(--dim); }
  .hover { display: none; align-items: center; gap: 4px; }
  .row:hover .hover, .row:focus-within .hover { display: inline-flex; }
  .row:hover .more, .row:focus-within .more { display: none; }
  .btn.icon { width: 28px; padding: 0; }
  .rm { color: var(--red); background: color-mix(in srgb, var(--red) 12%, transparent); border-color: transparent; }
  .rm:hover { background: color-mix(in srgb, var(--red) 20%, transparent); border-color: transparent; }
</style>
