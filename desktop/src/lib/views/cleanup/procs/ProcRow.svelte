<script lang="ts">
  // One entry of „Prozesse“: its memory with all its processes (bar scaled to the biggest on the page), what it is
  // (agent with its session title, a dev stack with its service, …), leftover marks, the space or project it belongs
  // to (a link that opens the space), its ports, uptime and CPU. Hover (or focus) shows „Beenden“; protected processes
  // show a lock with the reason instead. Ending runs on the server: „wird beendet …“, then „Beendet · … frei“ for a
  // minute; a failure stays here in red with what still runs, „Nochmal“, „Hart beenden …“ and „Ausblenden“.
  import AgentBadge from "$lib/components/AgentBadge.svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { bytes, duration, num } from "$lib/serverapi";
  import { GROUP_COLOR, GROUP_ICON, leftoverLabel, PROTECTION_LABEL } from "./labels";
  import { spaceHue } from "$lib/shellLabels";
  import { portsText, type ProcEntry } from "./procs";

  let { e, max, busy = false, onEnd, onKill, onRetry, onDismiss, onSpace }: {
    e: ProcEntry;
    /** bytes of the biggest entry on the page: the bars' 100 % */
    max: number;
    busy?: boolean;
    onEnd: () => void;
    onKill: () => void;
    onRetry: () => void;
    onDismiss: () => void;
    onSpace: () => void;
  } = $props();

  const job = $derived(e.job);
  const ending = $derived(job?.phase === "ending");
  const done = $derived(job?.phase === "done");
  const failed = $derived(job?.phase === "failed");
  const ports = $derived(portsText(e.ports));
  const home = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~");
  const kids = $derived(e.count - 1);
  const sub = $derived.by(() => {
    if (e.group === "agents") return [`PID ${e.pid}`, e.daemon ? "__omp_worker_daemon" : "", e.cwd ? home(e.cwd) : ""].filter(Boolean).join(" · ");
    if (e.service) return [t("omp-Dienst {name}", { name: e.service }), e.cwd ? home(e.cwd) : ""].filter(Boolean).join(" · ");
    return e.cwd && e.group !== "other" ? home(e.cwd) : home(e.command);
  });
  const where = $derived(e.project ?? e.space?.label ?? "");
  const lock = $derived(e.protected === "zombie" ? t("Ein Zombie – nur sein Elternprozess (PID {pid}) kann ihn abräumen", { pid: e.ppid ?? "?" })
    : e.protected ? t(PROTECTION_LABEL[e.protected]) : "");
</script>

<div class="row" class:busy class:failed class:done>
  <div class="size">
    <span class="num">{bytes(e.rss)}</span>
    <span class="bar"><i style:width="{max ? Math.max(3, (100 * e.rss) / max) : 0}%" style:background={GROUP_COLOR[e.group]}></i></span>
    {#if kids > 0}<span class="kids">{t("+{n} Unterproz.", { n: kids })}</span>{/if}
  </div>
  {#if e.group === "agents"}
    <AgentBadge agent={e.name} size={22} />
  {:else}
    <span class="badge" style:--c={GROUP_COLOR[e.group]}><Icon name={GROUP_ICON[e.group]} size={13} /></span>
  {/if}
  <div class="main">
    <div class="line">
      <span class="name" title={e.command}>{e.name}</span>
      {#if e.group === "agents"}<span class="title">{e.daemon ? t("Hintergrunddienste") : e.title ? `„${e.title}“` : ""}</span>{/if}
      {#if e.leftover}<span class="pill red"><i></i>{t("verwaist")}</span>{/if}
      {#if e.session}<span class="pill live"><i></i>{t("offene Sitzung")}</span>{/if}
      {#if e.detached && !e.leftover}<span class="pill quiet">{t("ohne Terminal")}</span>{/if}
    </div>
    {#if failed}
      <div class="error mono"><Icon name="alert" size={13} /><span>{job?.error ?? t("Beenden fehlgeschlagen")}</span></div>
    {:else}
      <div class="meta mono" title={e.command}>{#if e.leftover}<span class="why">{t(leftoverLabel(e.leftover, e))}</span> · {/if}{sub}</div>
    {/if}
  </div>
  <div class="where">
    {#if e.space}
      <button class="link" onclick={onSpace} title={t("Space öffnen")}><i style:background={spaceHue(e.space.label)}></i><span>{where}</span></button>
    {:else if where}<span class="plain">{where}</span>
    {:else}<span class="dim">—</span>{/if}
  </div>
  <div class="ports">
    {#each ports.shown as p (p)}<span class="port mono">:{p}</span>{/each}
    {#if ports.more}<span class="dim small">+{ports.more}</span>{/if}
    {#if !e.ports.length}<span class="dim">—</span>{/if}
  </div>
  {#if ending && job}
    <span class="state working"><i class="spin"></i>{t("wird beendet … {s}", { s: `${Math.max(0, Math.round((Date.now() - job.startedAt) / 1000))} s` })}</span>
  {:else if done}
    <span class="state green"><Icon name="check" size={13} />{t("Beendet · {size} frei", { size: bytes(e.rss) })}</span>
  {:else if failed}
    <span class="acts open">
      <button class="btn ghost small" disabled={busy} onclick={onDismiss}>{t("Ausblenden")}</button>
      <button class="btn secondary small" disabled={busy} onclick={onRetry}><Icon name="reload" size={14} />{t("Nochmal")}</button>
      <button class="btn small rm" disabled={busy} onclick={onKill}>{t("Hart beenden …")}</button>
    </span>
  {:else}
    <span class="up">{duration(e.uptime)}</span>
    <span class="cpu mono">{num(e.cpu)} %</span>
    <span class="acts">
      {#if lock}
        <span class="lock" title={lock} aria-label={lock}><Icon name="key" size={13} /></span>
      {:else}
        <span class="more" aria-hidden="true"><Icon name="more" size={15} /></span>
        <button class="btn small rm hover" disabled={busy} onclick={onEnd}><Icon name="stop" size={13} />{t("Beenden")}</button>
      {/if}
    </span>
  {/if}
</div>

<style>
  .row { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 12px 8px 14px; box-sizing: border-box; }
  .row:hover, .row:focus-within { background: var(--raised); }
  .row.busy, .row.done { opacity: 0.6; }
  .row.failed { position: relative; background: color-mix(in srgb, var(--red) 6%, transparent); }
  .row.failed::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--red); }
  .size { width: 80px; flex: none; display: grid; justify-items: end; gap: 4px; }
  .num { font: 600 12.5px var(--mono); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .bar { display: flex; width: 72px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .bar i { display: block; height: 100%; }
  .kids { font-size: 10.5px; color: var(--dim); white-space: nowrap; }
  .badge { width: 22px; height: 22px; border-radius: 6px; flex: none; display: inline-flex; align-items: center; justify-content: center;
    color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); }
  .main { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .line { display: flex; align-items: center; gap: 7px; min-width: 0; overflow: hidden; }
  .name { font-size: 13px; font-weight: 600; white-space: nowrap; flex: none; user-select: text; }
  .title { font-size: 12.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }
  .meta { font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; user-select: text; }
  .why { color: var(--red); }
  .error { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; line-height: 1.45; color: var(--red); user-select: text; }
  .error :global(svg) { flex: none; margin-top: 2px; }
  .pill { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; flex: none; white-space: nowrap; }
  .pill i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
  .pill.red { background: color-mix(in srgb, var(--red) 15%, transparent); color: var(--red); }
  .pill.live { background: color-mix(in srgb, var(--green) 15%, transparent); color: var(--green); }
  .pill.quiet { background: var(--wash); color: var(--muted); }
  .where { width: 132px; flex: none; display: flex; min-width: 0; font-size: 12px; }
  .link { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: var(--muted); }
  .link i { width: 3px; height: 11px; border-radius: 2px; flex: none; }
  .link span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-decoration: underline; text-decoration-color: var(--border-strong); text-underline-offset: 3px; }
  .link:hover { color: var(--fg); }
  .link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
  .plain { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ports { width: 150px; flex: none; display: flex; align-items: center; gap: 4px; overflow: hidden; }
  .port { font-size: 11px; padding: 1px 5px; border-radius: 5px; background: var(--wash); color: var(--muted); flex: none; }
  .dim { color: var(--dim); }
  .small { font-size: 11px; }
  .up { width: 66px; text-align: right; font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .cpu { width: 48px; text-align: right; font-size: 11.5px; color: var(--muted); flex: none; white-space: nowrap; }
  .acts { width: 86px; display: inline-flex; justify-content: flex-end; align-items: center; gap: 4px; flex: none; }
  .acts.open { width: auto; }
  .more, .lock { width: 28px; display: inline-flex; justify-content: center; color: var(--dim); }
  .hover { display: none; }
  .row:hover .hover, .row:focus-within .hover { display: inline-flex; }
  .row:hover .more, .row:focus-within .more { display: none; }
  .rm { color: var(--red); background: color-mix(in srgb, var(--red) 12%, transparent); border-color: transparent; }
  .rm:hover { background: color-mix(in srgb, var(--red) 20%, transparent); border-color: transparent; }
  .state { width: 222px; flex: none; display: inline-flex; justify-content: flex-end; align-items: center; gap: 6px; font-size: 12px; white-space: nowrap; }
  .state.working { color: var(--purple); }
  .state.green { color: var(--green); }
  .spin { width: 9px; height: 9px; border-radius: 50%; box-sizing: border-box; border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
    border-top-color: currentColor; animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
