<script lang="ts">
  // The machine's volume, shared by every „Aufräumen“ tab: free of total, one bar with what Worktrees, Docker and the
  // caches take (their aufräumbar part striped), the rest of the disk and the free space; the numbers below.
  // Under „Alle“ one compact card per machine (`compact`).
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { relTime } from "$lib/views/dashboard/util";
  import { diskBar, type Disk, type DiskPart } from "./cleanup";

  let { disk, parts, at, label, compact = false, busy = false, error }: {
    disk?: Disk;
    parts: DiskPart[];
    at: number | null;
    /** the machine */
    label: string;
    /** „Alle“: one card per machine, its name in front, no legend */
    compact?: boolean;
    busy?: boolean;
    /** the machine doesn't answer: say so instead of a skeleton that never fills */
    error?: string;
  } = $props();

  const bar = $derived(disk ? diskBar(disk, parts) : null);
  const tidy = $derived(parts.reduce((n, p) => n + p.tidy, 0));
  const pct = (n: number) => (disk?.total ? Math.max(0, (100 * n) / disk.total) : 0);
  const low = $derived(!!disk && disk.free / disk.total < 0.15);
  /** the Mac's data volume carries the name the Finder shows; elsewhere the machine and its mount point */
  const volume = $derived(!disk ? "" : disk.mount === "/System/Volumes/Data" ? "Macintosh HD" : `${label} · ${disk.mount}`);
</script>

<div class="card disk" class:compact>
  <div class="head">
    <span class="title">{compact ? label : volume}</span>
    {#if disk}<span class="vol">{#if compact && volume.startsWith("Macintosh")}{volume}{" · "}{/if}<b class:orange={low}>{t("{size} frei", { size: bytes(disk.free) })}</b> {t("von {size}", { size: bytes(disk.total) })}</span>{/if}
    <span class="grow"></span>
    {#if busy}<span class="scan"><i></i>{t("prüft …")}</span>{:else if at}<span class="at">{t("geprüft {when}", { when: relTime(at) })}</span>{/if}
  </div>
  {#if disk && bar}
    <div class="bar">
      {#each bar.parts as p (p.key)}
        <i class={p.key} style:width="{pct(p.size - p.tidy)}%"></i>
        <i class="{p.key} tidy" style:width="{pct(p.tidy)}%"></i>
      {/each}
      <i class="rest" style:width="{pct(bar.rest)}%"></i>
    </div>
    {#if !compact}
      <div class="legend">
        {#each parts as p (p.key)}<span><i class={p.key}></i>{t(p.label)} <b>{bytes(p.size)}</b></span>{/each}
        {#if tidy}<span><i class="tidy-key"></i>{t("davon aufräumbar")} <b class="green">{bytes(tidy)}</b></span>{/if}
        <span><i class="rest"></i>{t("Rest")} <b>{bytes(bar.rest)}</b></span>
        <span><i class="free"></i>{t("frei")} <b>{bytes(disk.free)}</b></span>
      </div>
    {/if}
  {:else if error}
    <div class="off" title={error}>{t("nicht erreichbar")}</div>
  {:else}
    <div class="skeleton" style="height: 10px; border-radius: 6px"></div>
  {/if}
</div>

<style>
  .disk { padding: 16px 16px 14px; background: var(--card); border: 0; }
  .disk.compact { padding: 12px 14px; }
  .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
  .title { font-size: var(--text-title, 18px); font-weight: 600; letter-spacing: -0.2px; }
  .compact .title { font-size: 14px; }
  .vol { font-size: 13px; color: var(--muted); }
  .vol b { color: var(--fg); font-weight: 600; }
  .vol b.orange { color: var(--orange); }
  .grow { flex: 1; }
  .off { font-size: 12px; color: var(--orange); }
  .at { font-size: 12px; color: var(--dim); }
  .scan { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--purple); }
  .scan > i { width: 6px; height: 6px; border-radius: 50%; background: var(--purple); box-shadow: 0 0 0 3px color-mix(in srgb, var(--purple) 22%, transparent); }
  .bar { display: flex; height: 10px; border-radius: 6px; overflow: hidden; background: var(--wash); }
  .compact .bar { height: 6px; }
  .bar i { display: block; height: 100%; flex: none; }
  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; margin-top: 10px; font-size: 12px; color: var(--muted); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .legend i { width: 9px; height: 9px; border-radius: 3px; flex: none; }
  .legend b { color: var(--fg); font: 600 12px var(--mono); }
  .legend b.green { color: var(--green); }
  .worktrees { background: var(--orange); }
  .docker { background: var(--blue); }
  .caches { background: var(--purple); }
  .worktrees.tidy { background: repeating-linear-gradient(135deg, var(--orange) 0 3px, color-mix(in srgb, var(--orange) 40%, transparent) 3px 6px); }
  .docker.tidy { background: repeating-linear-gradient(135deg, var(--blue) 0 3px, color-mix(in srgb, var(--blue) 40%, transparent) 3px 6px); }
  .caches.tidy { background: repeating-linear-gradient(135deg, var(--purple) 0 3px, color-mix(in srgb, var(--purple) 40%, transparent) 3px 6px); }
  .tidy-key { background: repeating-linear-gradient(135deg, var(--dim) 0 3px, color-mix(in srgb, var(--dim) 40%, transparent) 3px 6px); }
  .rest { background: color-mix(in srgb, var(--dim) 55%, transparent); }
  .free { background: var(--wash); box-shadow: inset 0 0 0 1px var(--border-strong); }
</style>
