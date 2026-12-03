<script lang="ts">
  // The volume of a machine and what worktrees take of it: one bar – worktrees (their aufräumbar part striped), the
  // repos' main checkouts, the rest of the disk, free – with the numbers below; while a scan runs, its progress.
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { relTime } from "$lib/views/dashboard/util";
  import type { ScanProgress, WorktreeScan } from "./worktrees";

  let { disk, worktrees, tidy, main, build = 0, progress, at }: {
    disk?: WorktreeScan["disk"];
    /** bytes of all measured worktrees */
    worktrees: number;
    tidy: number;
    main: number;
    /** of `main`: the main checkouts' build/dependency folders (target, node_modules, …) */
    build?: number;
    progress: ScanProgress | null;
    at: number | null;
  } = $props();

  const pct = (n: number) => (disk?.total ? Math.max(0, (100 * n) / disk.total) : 0);
  const rest = $derived(disk ? Math.max(0, disk.total - disk.free - worktrees - main) : 0);
  const sizing = $derived(progress?.phase === "sizes");
  /** the Mac's data volume carries the name the Finder shows */
  const volume = $derived(!disk ? "" : disk.mount === "/System/Volumes/Data" || disk.mount === "/" ? "Macintosh HD" : disk.mount);
</script>

<div class="card disk">
  <div class="head">
    <span class="title">{progress ? t("Worktrees belegen bisher {size}", { size: bytes(worktrees) }) : t("Worktrees belegen {size}", { size: bytes(worktrees) })}</span>
    {#if disk}<span class="vol">{volume} · <b>{t("{size} frei", { size: bytes(disk.free) })}</b> {t("von {size}", { size: bytes(disk.total) })}</span>{/if}
    <span class="grow"></span>
    {#if progress}
      <span class="scan"><i></i>
        {#if sizing}{t("Größen werden berechnet … {done} von {total}", { done: progress.done, total: progress.total })}
        {:else if progress.phase === "git"}{t("Worktrees werden geprüft … {done} von {total}", { done: progress.done, total: progress.total })}
        {:else}{t("Suche Worktrees …")}{/if}
        {#if progress.total}<span class="track"><span style:width="{(100 * progress.done) / progress.total}%"></span></span>{/if}
      </span>
    {:else if at}
      <span class="at">{t("geprüft {when}", { when: relTime(at) })}</span>
    {/if}
  </div>
  {#if disk}
    <div class="bar">
      <i class="wt" style:width="{pct(worktrees - tidy)}%"></i>
      <i class="wt tidy" style:width="{pct(tidy)}%"></i>
      <i class="main build" style:width="{pct(build)}%"></i>
      <i class="main" style:width="{pct(main - build)}%"></i>
      <i class="rest" style:width="{pct(rest)}%"></i>
    </div>
    <div class="legend">
      <span><i class="wt"></i>{t("Worktrees")} <b>{bytes(worktrees)}</b></span>
      {#if tidy}<span><i class="wt tidy"></i>{t("davon aufräumbar")} <b>{bytes(tidy)}</b></span>{/if}
      {#if main}<span><i class="main"></i>{t("Hauptordner der Repos")} <b>{bytes(main)}</b></span>{/if}
      {#if build}<span><i class="main build"></i>{t("davon Build-Ordner")} <b>{bytes(build)}</b></span>{/if}
      <span><i class="rest"></i>{t("Rest der Platte")} <b>{bytes(rest)}</b></span>
      <span><i class="free"></i>{t("frei")} <b>{bytes(disk.free)}</b></span>
    </div>
  {/if}
</div>

<style>
  .disk { padding: 16px 16px 14px; background: var(--card); border: 0; }
  .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
  .title { font-size: var(--text-title, 18px); font-weight: 600; letter-spacing: -0.2px; }
  .vol { font-size: 13px; color: var(--muted); }
  .vol b { color: var(--fg); font-weight: 600; }
  .grow { flex: 1; }
  .at { font-size: 12px; color: var(--dim); }
  .scan { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--purple); }
  .scan > i { width: 6px; height: 6px; border-radius: 50%; background: var(--purple); box-shadow: 0 0 0 3px color-mix(in srgb, var(--purple) 22%, transparent); }
  .track { display: block; width: 80px; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; }
  .track span { display: block; height: 100%; background: var(--purple); transition: width .3s; }
  .bar { display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--wash); }
  .bar i { display: block; height: 100%; flex: none; }
  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; margin-top: 10px; font-size: 12px; color: var(--muted); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .legend i { width: 9px; height: 9px; border-radius: 3px; flex: none; }
  .legend b { color: var(--fg); font: 600 12px var(--mono); }
  .wt { background: var(--orange); }
  .wt.tidy { background: repeating-linear-gradient(135deg, var(--orange) 0 3px, color-mix(in srgb, var(--orange) 40%, transparent) 3px 6px); }
  .main { background: var(--blue); }
  .main.build { background: repeating-linear-gradient(135deg, var(--blue) 0 3px, color-mix(in srgb, var(--blue) 40%, transparent) 3px 6px); }
  .rest { background: color-mix(in srgb, var(--dim) 55%, transparent); }
  .free { background: var(--wash); box-shadow: inset 0 0 0 1px var(--border-strong); }
</style>
