<script lang="ts">
  // One entry of the Docker and Caches tabs: its size with a bar, its name and pills, a line about it, its age and
  // actions. While its job runs it says so (`running`: „wird entfernt …“) with a moving bar and no actions; a failed
  // job stays on it in red with the command's output, „Erneut versuchen“ and „Verwerfen“ (AGENTS.md).
  import type { Snippet } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { elapsed } from "$lib/views/dashboard/util";
  import type { Job } from "./cleanup";

  let { size, max, tone = "blue", name, mono = true, pills, meta, right, actions, job, running, onRetry, onDismiss }: {
    /** bytes; undefined while unmeasured */
    size?: number;
    max: number;
    tone?: "blue" | "purple" | "orange";
    name: string;
    mono?: boolean;
    pills?: Snippet;
    meta?: Snippet;
    right?: string;
    actions?: Snippet;
    job?: Job;
    /** what a running job does („wird entfernt …“) */
    running: string;
    onRetry?: () => void;
    onDismiss?: () => void;
  } = $props();

  const failed = $derived(job?.phase === "failed");
  const going = $derived(!!job && !failed);
  const w = $derived(size === undefined ? 0 : Math.min(72, Math.max(3, Math.round((72 * size) / Math.max(1, max)))));
</script>

<div class="row" class:failed class:going>
  <div class="size">
    <span class="mono">{size === undefined ? "…" : bytes(size)}</span>
    <span class="sbar"><i class={tone} style:width="{w}px"></i></span>
  </div>
  <div class="main">
    <div class="top">
      <span class="name" class:mono>{name}</span>
      {@render pills?.()}
      {#if job?.phase === "running"}
        <span class="jpill run"><Icon name="loader" size={10} spin />{t(running)}</span>
      {:else if job?.phase === "queued"}
        <span class="jpill"><Icon name="clock" size={11} />{t("wartet …")}</span>
      {:else if failed}
        <span class="jpill bad">{t("fehlgeschlagen")}</span>
      {/if}
    </div>
    {#if failed}
      <div class="err"><Icon name="alert" size={13} /><span class="mono">{job?.error}</span></div>
    {:else}
      <div class="meta">{@render meta?.()}{#if job?.phase === "running"}<span class="track"><i></i></span>{/if}</div>
    {/if}
  </div>
  {#if going && job}
    <span class="right">{elapsed(job.startedAt)}</span>
  {:else if right && !failed}
    <span class="right">{right}</span>
  {/if}
  <div class="acts">
    {#if failed}
      {#if onRetry}<button class="btn secondary small" onclick={onRetry}><Icon name="reload" size={13} />{t("Erneut versuchen")}</button>{/if}
      {#if onDismiss}<button class="btn ghost small" onclick={onDismiss}>{t("Verwerfen")}</button>{/if}
    {:else if !going}
      {@render actions?.()}
    {/if}
  </div>
</div>

<style>
  .row { position: relative; display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 8px 12px 8px 14px; box-sizing: border-box; }
  .row:hover { background: var(--raised); }
  .row.failed { align-items: flex-start; background: color-mix(in srgb, var(--red) 6%, transparent); }
  .row.failed::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--red); }
  .size { width: 80px; flex: none; display: grid; justify-items: end; gap: 5px; }
  .going .size, .going .top { opacity: 0.6; }
  .size .mono { font-size: 12.5px; font-weight: 600; }
  .sbar { display: flex; justify-content: flex-end; width: 72px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .sbar i { display: block; height: 100%; }
  .sbar .blue { background: var(--blue); }
  .sbar .purple { background: var(--purple); }
  .sbar .orange { background: var(--orange); }
  .main { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .top { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .name { font-size: 13px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }
  .meta { display: flex; align-items: center; gap: 10px; font-size: 11.5px; color: var(--dim); min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* a flex row doesn't ellipsize itself: its parts do, so a long path or note ends in „…“ instead of a hard cut */
  .meta > :global(*) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .meta :global(.mono) { font-size: 11.5px; }
  .meta :global(b) { color: var(--muted); font-weight: 600; }
  .err { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--red); min-width: 0; }
  .err .mono { font-size: 11.5px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
  .right { font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .acts { display: flex; align-items: center; gap: 4px; flex: none; }
  .jpill { display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 8px 0 6px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none;
    background: color-mix(in srgb, var(--dim) 15%, transparent); color: var(--muted); }
  .jpill.run { background: color-mix(in srgb, var(--purple) 15%, transparent); color: var(--purple); }
  .jpill.bad { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .track { position: relative; display: block; width: 200px; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; flex: none; }
  .track i { position: absolute; left: 0; width: 28%; height: 100%; border-radius: 3px; background: var(--purple); animation: slide 1.4s ease-in-out infinite; }
  @keyframes slide { from { left: -28%; } to { left: 100%; } }
  @media (prefers-reduced-motion: reduce) { .track i { animation: none; left: 36%; } }
</style>
