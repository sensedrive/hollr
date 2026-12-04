<script lang="ts">
  // One entry of the Git tab – a branch, a stash, a PR: a small icon, its name and pills, a line about it, its age and
  // actions (shown on hover). While its job runs it says so („wird gelöscht …“) with a moving bar and no actions; a
  // failed job stays on it in red with the command's output, „Erneut versuchen“ and „Verwerfen“ (AGENTS.md).
  import type { Snippet } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { elapsed } from "$lib/views/dashboard/util";
  import type { Job } from "../cleanup";

  let { icon = "branch", tone = "green", name, mono = true, pills, meta, right, actions, job, running = "wird gelöscht …", onRetry, onDismiss }: {
    icon?: string;
    tone?: "green" | "dim" | "orange" | "blue" | "purple";
    name: string;
    mono?: boolean;
    pills?: Snippet;
    meta?: Snippet;
    right?: string;
    /** shown on hover (and keyboard focus) */
    actions?: Snippet;
    job?: Job;
    running?: string;
    onRetry?: () => void;
    onDismiss?: () => void;
  } = $props();

  const failed = $derived(job?.phase === "failed");
  const going = $derived(!!job && !failed);
</script>

<div class="row" class:failed class:going>
  <span class="lead {tone}"><Icon name={icon} size={14} /></span>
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
  {#if failed}
    <div class="acts">
      {#if onRetry}<button class="btn secondary small" onclick={onRetry}><Icon name="reload" size={13} />{t("Erneut versuchen")}</button>{/if}
      {#if onDismiss}<button class="btn ghost small" onclick={onDismiss}>{t("Verwerfen")}</button>{/if}
    </div>
  {:else if !going && actions}
    <!-- over the age on hover/focus, so the ages stay in one column -->
    <div class="hover">{@render actions()}</div>
  {/if}
</div>

<style>
  .row { position: relative; display: flex; align-items: center; gap: 12px; min-height: 50px; padding: 8px 12px 8px 14px; box-sizing: border-box; }
  .row:hover { background: var(--raised); }
  .row.failed { align-items: flex-start; background: color-mix(in srgb, var(--red) 6%, transparent); }
  .row.failed::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--red); }
  .lead { width: 26px; height: 26px; border-radius: 7px; flex: none; display: inline-flex; align-items: center; justify-content: center; }
  .lead.green { color: var(--green); background: color-mix(in srgb, var(--green) 15%, transparent); }
  .lead.dim { color: var(--dim); background: color-mix(in srgb, var(--dim) 15%, transparent); }
  .lead.orange { color: var(--orange); background: color-mix(in srgb, var(--orange) 15%, transparent); }
  .lead.blue { color: var(--blue); background: color-mix(in srgb, var(--blue) 15%, transparent); }
  .lead.purple { color: var(--purple); background: color-mix(in srgb, var(--purple) 15%, transparent); }
  .going .lead, .going .name { opacity: 0.55; }
  .main { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .top { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .name { font-size: 13px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }
  .name.mono { font-size: 12.5px; }
  .meta { display: flex; align-items: center; gap: 10px; font-size: 11.5px; color: var(--dim); min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta :global(.mono) { font-size: 11.5px; }
  .meta :global(.subject) { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .err { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--red); min-width: 0; }
  .err .mono { font-size: 11.5px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
  .right { font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .acts { display: flex; align-items: center; gap: 4px; flex: none; }
  .hover { position: absolute; right: 12px; top: 50%; translate: 0 -50%; display: flex; align-items: center; gap: 4px; padding-left: 16px;
    background: linear-gradient(to right, transparent, var(--raised) 16px); opacity: 0; pointer-events: none; }
  .hover:empty { display: none; }
  .row:hover .hover, .row:focus-within .hover { opacity: 1; pointer-events: auto; }
  .jpill { display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 8px 0 6px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none;
    background: color-mix(in srgb, var(--dim) 15%, transparent); color: var(--muted); }
  .jpill.run { background: color-mix(in srgb, var(--purple) 15%, transparent); color: var(--purple); }
  .jpill.bad { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .track { position: relative; display: block; width: 160px; height: 3px; border-radius: 3px; background: var(--wash); overflow: hidden; flex: none; }
  .track i { position: absolute; left: 0; width: 28%; height: 100%; border-radius: 3px; background: var(--purple); animation: slide 1.4s ease-in-out infinite; }
  @keyframes slide { from { left: -28%; } to { left: 100%; } }
  @media (prefers-reduced-motion: reduce) { .track i { animation: none; left: 36%; } }
</style>
