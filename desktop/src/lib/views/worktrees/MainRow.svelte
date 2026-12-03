<script lang="ts">
  // The quiet first row of a repo in „Worktrees“: its main checkout – how big it is and which build/dependency
  // folders make it big (`desktop/src-tauri/target 11 GB`), with how each comes back. Only information: Hollr deletes
  // no plain folders (`cargo clean` & Co. are the user's call); „Im Finder zeigen“ on hover.
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import type { HeavyDir } from "./worktrees";

  let { root, size, heavy = [], max, finder, onReveal }: {
    root: string;
    size: number;
    heavy?: HeavyDir[];
    /** bytes of the biggest row on the page: the bar's 100 % */
    max: number;
    finder: boolean;
    onReveal: () => void;
  } = $props();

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

<div class="row">
  <div class="size">
    <span class="num">{bytes(size)}</span>
    <span class="bar">{#if full}<i class="heavy" style:width="{(full * heavySum) / size}%"></i><i class="rest" style:width="{full - (full * heavySum) / size}%"></i>{/if}</span>
  </div>
  <div class="main">
    <div class="line">
      <span class="label">{t("Hauptordner")}</span>
      <span class="path mono" title={root}>{root.replace(/^\/(Users|home)\/[^/]+/, "~")}</span>
    </div>
    {#if top.length}
      <div class="dirs">
        {#each top as h (h.path ?? h.name)}<span class="dir"><i></i><span class="mono">{h.path ?? h.name}</span> <b>{bytes(h.size)}</b></span>{/each}
      </div>
      {#if hints.length}<div class="hint" title={t("Hollr löscht keine Ordner")}>{t("Build-Ordner, kommen wieder: {hints}", { hints: hints.join(" · ") })}</div>{/if}
    {/if}
  </div>
  {#if finder}
    <button class="btn ghost small icon reveal" title={t("Im Finder zeigen")} aria-label={t("Im Finder zeigen")} onclick={onReveal}><Icon name="folder" size={14} /></button>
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
  .reveal { width: 28px; padding: 0; opacity: 0; }
  .row:hover .reveal, .reveal:focus-visible { opacity: 1; }
</style>
