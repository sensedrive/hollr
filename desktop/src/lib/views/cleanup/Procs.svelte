<script lang="ts">
  // „Aufräumen · Prozesse“: what takes the memory of a machine and what of it is likely left over. On top the memory
  // (in use / available / swap, the pressure as colour, the bar split by group), then the processes that matter,
  // grouped: Agenten (with their space), Dev-Server (a whole stack with its ports), Browser für Tests, Container (the
  // Docker tab cleans them up) and Sonstige große. Leftovers (folder deleted, parent gone, no space open …) are marked
  // and filterable („Verwaist“). Follows the machine switcher: one machine shows its list, „Alle“ one section per machine
  // with its groups folded. The list is read every 4 s while the tab is open (Pause stops it).
  // Nothing ends by itself: „Beenden“ confirms first and names exactly what ends; SIGTERM runs on the server in the
  // background, a failure stays on its row and only then offers SIGKILL – after a second confirmation.
  import { onDestroy, untrack } from "svelte";
  import Icon from "$lib/components/git/Icon.svelte";
  import { t } from "$lib/i18n";
  import { machineFilter } from "$lib/machineScope.svelte";
  import { bytes, duration, errText, num } from "$lib/serverapi";
  import { showError } from "$lib/shared.svelte";
  import { machineLabels } from "$lib/shellLabels";
  import { app, go, lastTabRoute } from "$lib/store.svelte";
  import { ordered } from "$lib/tabOrder";
  import { serverOrder } from "$lib/tabOrders.svelte";
  import EndDialog from "./procs/EndDialog.svelte";
  import { GROUP_CHIP, GROUP_COLOR, GROUP_LABEL } from "./procs/labels";
  import MemoryCard from "./procs/MemoryCard.svelte";
  import ProcRow from "./procs/ProcRow.svelte";
  import { dismissProc, endProc, scanProcs } from "./procs/api";
  import {
    filterCounts, GROUPS, groupsOf, leftoverRss, portsText, type ProcEntry, type ProcFilter, type ProcGroup, type ProcJobView,
    type ProcsScan,
  } from "./procs/procs";

  const POLL_MS = 4000;

  const only = $derived(machineFilter());
  const machines = $derived(ordered(app.servers, serverOrder.ids, (s) => s.id));
  const labels = $derived(new Map(machineLabels(machines.map((s) => s.label)).map((l, i) => [machines[i]!.id, l])));
  const shown = $derived(only ? machines.filter((s) => s.id === only) : machines);

  let scans = $state<Record<string, ProcsScan>>({});
  let errors = $state<Record<string, string>>({});
  let filter = $state<ProcFilter>("all");
  let paused = $state(false);
  /** `${server}|${group}` opened under „Alle“ */
  let open = $state<Record<string, boolean>>({});
  /** `${server}|${pid}`: a request on its way */
  let busy = $state<Record<string, boolean>>({});
  /** `${server}|${pid}`: confirmed, until the server lists its job */
  let pending = $state<Record<string, ProcJobView>>({});
  let ending = $state<{ server: string; e: ProcEntry; kill: boolean } | null>(null);

  async function load(server: string) {
    try {
      const s = await scanProcs(server);
      scans[server] = s;
      delete errors[server];
      for (const k of Object.keys(pending)) if (k.startsWith(`${server}|`) && s.jobs.some((j) => `${server}|${j.pid}` === k)) delete pending[k];
    } catch (e) {
      errors[server] = errText(e);
    }
  }
  /** an older Hollr on the server lacks the `procs` command and answers "not_allowed" */
  const errMsg = (code: string) => (code === "not_allowed" ? t("Hollr auf diesem Rechner ist zu alt für die Prozess-Übersicht.") : code);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let gen = 0;
  function schedule() {
    clearTimeout(timer);
    const g = gen;
    timer = setTimeout(async () => {
      if (!untrack(() => paused) && document.visibilityState === "visible") await Promise.all(untrack(() => shown).map((s) => load(s.id)));
      if (g === gen) schedule();
    }, POLL_MS);
  }
  $effect(() => {
    const ids = shown.map((s) => s.id);
    const g = ++gen;
    untrack(() => void Promise.all(ids.map((id) => load(id))).then(() => g === gen && schedule()));
  });
  onDestroy(() => {
    gen++;
    clearTimeout(timer);
  });

  /** the entries with a job confirmed here that the server hasn't listed yet */
  function entriesOf(server: string, s: ProcsScan): ProcEntry[] {
    return s.entries.map((e) => (!e.job && pending[`${server}|${e.pid}`] ? { ...e, job: pending[`${server}|${e.pid}`] } : e));
  }

  const lists = $derived(shown.map((s) => (scans[s.id] ? entriesOf(s.id, scans[s.id]!) : [])));
  const counts = $derived({ ...filterCounts(lists.flat()), containers: shown.reduce((n, s) => n + (scans[s.id]?.containers.length ?? 0), 0) });
  const leftovers = $derived(lists.flat().filter((e) => e.leftover));
  const max = $derived(Math.max(1, ...lists.flat().map((e) => e.rss), ...shown.flatMap((s) => scans[s.id]?.containers.map((c) => c.rss) ?? [])));

  const filters = $derived<[ProcFilter, string, number][]>([
    ["all", t("Alle"), counts.all],
    ["leftover", t("Verwaist"), counts.leftover],
    ...GROUPS.map((g): [ProcFilter, string, number] => [g, t(GROUP_CHIP[g]), counts[g]]),
  ]);

  function openSpace(server: string, e: ProcEntry) {
    if (!e.space) return;
    ending = null;
    if (e.pane) go({ view: "agent", server, pane: e.pane });
    else go(lastTabRoute(server, e.space.id) ?? { view: "space", server, ws: e.space.id });
  }

  async function confirmEnd() {
    if (!ending) return;
    const { server, e, kill } = ending;
    ending = null;
    const k = `${server}|${e.pid}`;
    busy[k] = true;
    try {
      const r = await endProc(server, e, { signal: kill ? "KILL" : "TERM", ...(e.session ? { agent: true } : {}) });
      pending[k] = { phase: r.job.phase, signal: r.job.signal, startedAt: r.job.startedAt, at: r.job.at };
      await load(server);
    } catch (err) {
      showError(err);
    }
    busy[k] = false;
  }

  async function retry(server: string, e: ProcEntry) {
    const k = `${server}|${e.pid}`;
    busy[k] = true;
    try {
      const r = await endProc(server, e, { signal: "TERM", ...(e.session ? { agent: true } : {}) });
      pending[k] = { phase: r.job.phase, signal: r.job.signal, startedAt: r.job.startedAt, at: r.job.at };
      await load(server);
    } catch (err) {
      showError(err);
    }
    busy[k] = false;
  }

  async function dismiss(server: string, e: ProcEntry) {
    const k = `${server}|${e.pid}`;
    busy[k] = true;
    try {
      await dismissProc(server, e.pid);
      delete pending[k];
      await load(server);
    } catch (err) {
      showError(err);
    }
    busy[k] = false;
  }

  const docker = (server: string) => go({ view: "cleanup", server, tab: "docker" });
  const n = (count: number) => (count === 1 ? t("1 Prozess") : t("{n} Prozesse", { n: count }));
</script>

{#snippet row(server: string, e: ProcEntry)}
  <ProcRow {e} {max} busy={!!busy[`${server}|${e.pid}`]} onSpace={() => openSpace(server, e)}
    onEnd={() => (ending = { server, e, kill: false })} onKill={() => (ending = { server, e, kill: true })}
    onRetry={() => retry(server, e)} onDismiss={() => dismiss(server, e)} />
{/snippet}

{#snippet stacks(server: string, s: ProcsScan)}
  {#each s.containers as c (c.name)}
    {@const ports = portsText(c.ports)}
    <div class="stack">
      <div class="size"><span class="num">{bytes(c.rss)}</span><span class="bar"><i style:width="{Math.max(3, (100 * c.rss) / max)}%"></i></span></div>
      <span class="badge"><Icon name="server" size={13} /></span>
      <div class="smain">
        <span class="sname">{c.name}</span>
        <span class="smeta mono">{c.compose ? "Compose · " : ""}{t("{n} Container", { n: c.containers })}</span>
      </div>
      <div class="ports">
        {#each ports.shown as p (p)}<span class="port mono">:{p}</span>{/each}
        {#if ports.more}<span class="dim small">+{ports.more}</span>{/if}
        {#if !c.ports.length}<span class="dim">—</span>{/if}
      </div>
      <span class="up">{c.uptime !== undefined ? duration(c.uptime) : ""}</span>
      <span class="cpu mono">{num(c.cpu)} %</span>
      <button class="dock" onclick={() => docker(server)}>Docker <Icon name="chevronR" size={12} /></button>
    </div>
  {:else}
    <div class="none">{t("Keine Container.")}</div>
  {/each}
{/snippet}

{#snippet groupHead(server: string, s: ProcsScan, g: ProcGroup, rss: number, count: number)}
  <div class="ghead">
    <i class="hue" style:background={GROUP_COLOR[g]}></i>
    <span class="gname">{t(GROUP_LABEL[g])}</span>
    <span class="grow"></span>
    <span class="gmeta">
      {#if g === "containers"}
        <button class="dock" onclick={() => docker(server)}>{t("im Docker-Tab aufräumen")} <Icon name="chevronR" size={12} /></button> ·
        {t("{n} Container", { n: s.containers.reduce((m, c) => m + c.containers, 0) })}
      {:else}{n(count)}{/if}
      · <b>{bytes(rss)}</b>
    </span>
  </div>
{/snippet}

{#snippet groups(server: string, s: ProcsScan, entries: ProcEntry[])}
  {@const gs = groupsOf({ entries, groups: s.groups }, filter)}
  {@const any = gs.some((g) => g.rows.length) || ((filter === "all" || filter === "containers") && s.containers.length > 0)}
  {#if !any}
    <div class="empty">{filter === "leftover" ? t("Nichts verwaist – jeder Prozess gehört zu einem offenen Space, einem Terminal oder einer App.") : t("Nichts in dieser Gruppe.")}</div>
  {/if}
  {#each gs as g (g.id)}
    {#if g.id === "containers" ? (filter === "all" || filter === "containers") && (s.containers.length || g.rss > 0) : g.rows.length}
      {@render groupHead(server, s, g.id, g.rss, g.count)}
      <div class="group">
        {#if g.id === "containers"}
          {@render stacks(server, s)}
          {#if s.dockerVm}<div class="note">{t("Docker-VM belegt {size} auf diesem Rechner", { size: bytes(s.dockerVm) })}</div>{/if}
        {:else}
          {#each g.rows as e (e.pid)}{@render row(server, e)}{/each}
        {/if}
      </div>
    {/if}
  {/each}
{/snippet}

<div class="procs">
  <div class="sub">
    <span>{t("Speicher und Prozesse")}</span> ·
    {#if leftovers.length}
      <button class="leftlink" onclick={() => (filter = "leftover")}>{t("{n} verwaist ({size})", { n: leftovers.length, size: bytes(leftoverRss(leftovers)) })}</button>
    {:else}<span>{t("nichts verwaist")}</span>{/if}
    · <span>{t("nichts endet von selbst")}</span>
    <span class="grow"></span>
    <button class="btn ghost small" onclick={() => (paused = !paused)} aria-pressed={paused}>
      <Icon name={paused ? "play" : "pause"} size={14} />{paused ? t("Weiter") : t("Pause")}
    </button>
  </div>

  {#if only}
    {@const one = scans[only]}
    {#if one}
      <MemoryCard memory={one.memory} groups={one.groups} machine={shown[0]?.label ?? one.host} at={one.at} linux={one.platform === "linux"} />
    {:else if errors[only]}
      <div class="card warn"><Icon name="alert" size={15} /><span>{errMsg(errors[only])}</span></div>
    {:else}
      <div class="skeleton" style="height: 104px; border-radius: 16px"></div>
    {/if}
  {/if}

  <div class="chips" role="radiogroup" aria-label={t("Filter")}>
    {#each filters as [f, label, count], i (f)}
      {#if i === 2}<span class="vsep"></span>{/if}
      <button class="chip" class:on={filter === f} role="radio" aria-checked={filter === f} onclick={() => (filter = f)}>
        {#if f === "leftover"}<Icon name="alert" size={12} />{/if}
        {label}<span class="n" class:red={f === "leftover" && count > 0}>{count}</span>
      </button>
    {/each}
    <span class="grow"></span>
    <span class="sort">{t("Nach Speicher")}</span>
  </div>

  {#if only}
    {@const one = scans[only]}
    {#if one}
      {@render groups(only, one, lists[0] ?? [])}
    {:else if !errors[only]}
      <div class="ghead"><div class="skeleton" style="width: 160px; height: 16px"></div></div>
      <div class="group">{#each Array(4) as _, i (i)}<div class="skrow"><div class="skeleton" style="width: 80px; height: 14px"></div><div class="skeleton" style="flex: 1; height: 14px"></div></div>{/each}</div>
    {/if}
  {:else}
    {#each shown as s, si (s.id)}
      {@const sc = scans[s.id]}
      {@const entries = lists[si] ?? []}
      <div class="mhead" class:first={si === 0}>
        <i class="mdot" class:bad={!!errors[s.id] || !!app.errors[s.id]}></i>
        <span class="mname">{s.label}</span><span class="mlabel mono">{labels.get(s.id)}</span>
        <span class="grow"></span>
        {#if sc}
          {@const p = sc.memory.pressure}
          <span class="mmeta">{t("Arbeitsspeicher {size} belegt", { size: bytes(sc.memory.used) })} · <b class:orange={p === "warn"} class:red={p === "critical"}>{t("{size} verfügbar", { size: bytes(sc.memory.available) })}</b></span>
          <span class="mbar">
            {#each GROUPS as g (g)}<i style:width="{(100 * (sc.groups[g]?.rss ?? 0)) / sc.memory.total}%" style:background={GROUP_COLOR[g]}></i>{/each}
          </span>
        {/if}
      </div>
      {#if errors[s.id] && !sc}
        <div class="card warn"><Icon name="alert" size={15} /><span>{errMsg(errors[s.id] ?? "")}</span></div>
      {:else if !sc}
        <div class="group"><div class="skrow"><div class="skeleton" style="flex: 1; height: 14px"></div></div></div>
      {:else}
        {@const gs = groupsOf({ entries, groups: sc.groups }, filter).filter((g) => g.rows.length || (g.id === "containers" && sc.containers.length && (filter === "all" || filter === "containers")))}
        {#if !gs.length}
          <div class="empty small">{filter === "leftover" ? t("Nichts verwaist – jeder Prozess gehört zu einem offenen Space, einem Terminal oder einer App.") : t("Nichts in dieser Gruppe.")}</div>
        {:else}
          <div class="group">
            {#each gs as g (g.id)}
              {@const k = `${s.id}|${g.id}`}
              {@const left = g.rows.filter((e) => e.leftover).length}
              <button class="grp" aria-expanded={!!open[k]} onclick={() => (open[k] = !open[k])}>
                <i class="hue" style:background={GROUP_COLOR[g.id]}></i>
                <span class="gname">{t(GROUP_LABEL[g.id])}</span>
                <span class="gcount">{g.id === "containers" ? t("{n} Container", { n: sc.containers.reduce((m, c) => m + c.containers, 0) }) : n(g.count)}</span>
                <span class="gbar"><i style:width="{Math.max(2, (100 * g.rss) / sc.memory.total)}%" style:background={GROUP_COLOR[g.id]}></i></span>
                <span class="gsize mono">{bytes(g.rss)}</span>
                <span class="gleft">{#if left}<span class="red">{t("{n} verwaist", { n: left })}</span>{/if}</span>
                <Icon name={open[k] ? "chevronD" : "chevronR"} size={14} />
              </button>
              {#if open[k]}
                {#if g.id === "containers"}{@render stacks(s.id, sc)}{:else}{#each g.rows as e (e.pid)}{@render row(s.id, e)}{/each}{/if}
              {/if}
            {/each}
          </div>
        {/if}
      {/if}
    {/each}
  {/if}
</div>

{#if ending}
  {@const d = ending}
  <EndDialog e={d.e} kill={d.kill} onClose={() => (ending = null)} onConfirm={confirmEnd}
    onSpace={d.e.space ? () => openSpace(d.server, d.e) : undefined} />
{/if}

<style>
  .procs { display: grid; grid-template-columns: minmax(0, 1fr); }
  .sub { display: flex; align-items: center; gap: 6px; margin: 0 0 14px; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
  .leftlink { all: unset; cursor: pointer; color: var(--red); font-weight: 500; }
  .leftlink:hover { text-decoration: underline; }
  .leftlink:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
  .grow { flex: 1; }
  .red { color: var(--red) !important; }
  .orange { color: var(--orange) !important; }
  .warn { color: var(--orange); display: flex; gap: 8px; align-items: center; }
  .empty { margin-top: 22px; padding: 14px; border-radius: var(--r-row); color: var(--muted); font-size: 13px; box-shadow: inset 0 0 0 1px var(--border); }
  .empty.small { margin-top: 0; }

  .chips { display: flex; align-items: center; gap: 6px; margin-top: 18px; flex-wrap: wrap; }
  .chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px; border-radius: 99px;
    font-size: 12.5px; font-weight: 500; white-space: nowrap; background: var(--raised); color: var(--muted); box-shadow: inset 0 0 0 1px var(--border); }
  .chip:hover { color: var(--fg); }
  .chip.on { background: var(--accent-soft); color: var(--fg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .chip .n { font: 11px var(--mono); color: var(--dim); }
  .vsep { width: 1px; height: 18px; background: var(--border-strong); margin: 0 2px; }
  .sort { font-size: 12.5px; color: var(--muted); }

  .group { display: grid; grid-template-columns: minmax(0, 1fr); background: var(--card); border-radius: var(--r-lg, 16px); box-shadow: var(--shadow-card); overflow: hidden; }
  .group > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .skrow { display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 14px; }
  .ghead { display: flex; align-items: center; gap: 9px; margin: 22px 2px 8px; min-width: 0; }
  .hue { width: 3px; height: 15px; border-radius: 2px; flex: none; }
  .gname { font-size: 15px; font-weight: 600; white-space: nowrap; }
  .gmeta { font-size: 12px; color: var(--muted); white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
  .gmeta b { color: var(--fg); font-weight: 600; }
  .dock { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 3px; color: var(--accent); font-size: 12px; white-space: nowrap; }
  .dock:hover { text-decoration: underline; }
  .dock:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
  .note { padding: 10px 14px; font-size: 12px; color: var(--dim); }
  .none { padding: 14px; font-size: 13px; color: var(--muted); }

  .stack { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 12px 8px 14px; box-sizing: border-box; }
  .stack:hover { background: var(--raised); }
  .size { width: 80px; flex: none; display: grid; justify-items: end; gap: 4px; }
  .num { font: 600 12.5px var(--mono); white-space: nowrap; }
  .bar { display: flex; width: 72px; height: 4px; border-radius: 4px; background: var(--wash); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--pink); }
  .badge { width: 22px; height: 22px; border-radius: 6px; flex: none; display: inline-flex; align-items: center; justify-content: center;
    color: var(--pink); background: color-mix(in srgb, var(--pink) 16%, transparent); }
  .smain { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .sname { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: text; }
  .smeta { font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ports { width: 150px; flex: none; display: flex; align-items: center; gap: 4px; overflow: hidden; }
  .port { font-size: 11px; padding: 1px 5px; border-radius: 5px; background: var(--wash); color: var(--muted); flex: none; }
  .dim { color: var(--dim); }
  .small { font-size: 11px; }
  .up { width: 66px; text-align: right; font-size: 12px; color: var(--dim); white-space: nowrap; flex: none; }
  .cpu { width: 48px; text-align: right; font-size: 11.5px; color: var(--muted); flex: none; white-space: nowrap; }
  .stack .dock { width: 86px; justify-content: flex-end; flex: none; }

  .mhead { display: flex; align-items: center; gap: 10px; margin: 26px 2px 10px; }
  .mhead.first { margin-top: 22px; }
  .mdot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); flex: none; }
  .mdot.bad { background: var(--red); }
  .mname { font-size: 15px; font-weight: 600; }
  .mlabel { font-size: 11px; color: var(--dim); }
  .mmeta { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .mmeta b { color: var(--fg); font-weight: 600; }
  .mbar { display: flex; width: 180px; height: 6px; border-radius: 4px; overflow: hidden; background: var(--wash); flex: none; }
  .mbar i { display: block; height: 100%; flex: none; }
  .grp { all: unset; cursor: pointer; display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 14px; color: var(--dim); }
  .grp:hover { background: var(--raised); }
  .grp:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .grp .gname { width: 190px; flex: none; font-size: 13.5px; font-weight: 550; color: var(--fg); }
  .gcount { width: 110px; flex: none; font-size: 12px; color: var(--muted); }
  .gbar { display: block; width: 240px; height: 5px; border-radius: 4px; background: var(--wash); overflow: hidden; flex: none; }
  .gbar i { display: block; height: 100%; }
  .gsize { width: 70px; flex: none; text-align: right; font-size: 12.5px; font-weight: 600; color: var(--fg); }
  .gleft { flex: 1; text-align: right; font-size: 12px; }
</style>
