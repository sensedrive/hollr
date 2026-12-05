<script lang="ts">
  // The sidebar's „Läufe & Grills“ mode (Hollr Next): the Sandcastle runs, grills and leftover Sandcastle sessions of
  // the machines in the switcher's scope (machineScope.svelte.ts) in one calm list, by kind – what waits for you (either
  // kind, with its kind mark) on top, then „Läufe“, then „Grills“, each going first and its finished ones folded into
  // „Erledigt“, then the leftover sessions, folded, one dim line each. An entry is one line – what it is about, its state
  // as quiet text (colour only where it needs you: amber waits, violet runs) – and a second line only when it says
  // something: progress (the run's children or stage as a bar, the grill's seven steps as ticks; the server's
  // `sandcastle` gate), PR, ticket and – under „Alle“ – the machine as dim text. Sandcastle spaces can't be hidden
  // (hiddenSpaces.svelte.ts). Click and right-click work like the Spaces list.
  import { onMount, tick, untrack } from "svelte";
  import { t } from "$lib/i18n";
  import Icon from "./git/Icon.svelte";
  import LiveMark from "./LiveMark.svelte";
  import { app } from "$lib/store.svelte";
  import { machineFilter, setAllMachines } from "$lib/machineScope.svelte";
  import { machineLabels } from "$lib/shellLabels";
  import { pendingSpaces } from "$lib/views/spaces/pending.svelte";
  import { byKind, showsProject, type HollrEntry } from "$lib/views/spaces/hollrGroups";
  import { refreshSandcastle, sandcastleSections, sandcastleTitle, spaceStatus } from "$lib/views/spaces/sandcastle.svelte";
  import { sandcastleOpens, scrollToReveal } from "$lib/views/spaces/reveal";
  import { reveal, revealKeys, takeReveal } from "$lib/views/spaces/revealState.svelte";

  let { currentWs, onOpen, onMenu, onPr }: {
    /** `server|ws` of the space shown now */
    currentWs: string;
    onOpen: (e: HollrEntry) => void;
    onMenu: (ev: MouseEvent, e: HollrEntry) => void;
    onPr: (url: string) => void;
  } = $props();

  // fresh runs and grills when the list opens (SpacesSidebar keeps them current)
  onMount(() => void refreshSandcastle());

  const by = $derived(sandcastleSections());
  const k = $derived(byKind(by));
  const withProject = $derived(showsProject(by));
  const only = $derived(machineFilter());
  const empty = $derived(Object.values(k).every((l) => !l.length));

  /** groups the user folded or opened (this device); „Erledigt“ and „Ältere Sitzungen“ start folded */
  const FOLD = "hollr.sidebar.sandcastleFold2";
  const SHUT = new Set(["runsDone", "grillsDone", "older"]);
  let toggled = $state(new Set<string>(JSON.parse(localStorage.getItem(FOLD) ?? "[]") as string[]));
  const open = (g: string) => toggled.has(g) !== !SHUT.has(g);
  function toggle(g: string) {
    const next = new Set(toggled);
    if (!next.delete(g)) next.add(g);
    toggled = next;
    try {
      localStorage.setItem(FOLD, JSON.stringify([...next]));
    } catch {}
  }

  // a jump to one of these (revealState.svelte.ts): open the groups that hold it, scroll to it
  let listEl = $state<HTMLElement>();
  $effect(() => {
    void reveal.req?.seq;
    untrack(() => {
      const r = takeReveal("sandcastle");
      const e = r && Object.values(by).flat().find((x) => x.server === r.server && x.spaces.some((s) => s.id === r.ws));
      if (!r || !e) return;
      for (const g of sandcastleOpens(e)) if (!open(g)) toggle(g);
      void tick().then(() => requestAnimationFrame(() => scrollToReveal([listEl], revealKeys(r))));
    });
  });

  /** the machine as dim text: its name, or – when long – its label in the switcher (p16); red when unreachable */
  const labels = $derived(new Map(machineLabels(app.servers.map((s) => s.label)).map((l, i) => [app.servers[i]!.id, l])));
  const machineName = (id: string) => app.servers.find((s) => s.id === id)?.label ?? id;
  const machineShort = (id: string) => (machineName(id).length <= 9 ? machineName(id) : (labels.get(id) ?? machineName(id)));

  /** the run's stages (its batch flow), as the list names them */
  const STAGE: Record<string, string> = { worktree: "Worktree", sandcastle: "Bauen", checks: "Prüfungen", pr: "PR", deploy: "Testserver", testplan: "Testplan" };
  const going = (e: HollrEntry) => e.section === "active" || e.section === "waiting";

  /** the state at the right: waits, step / children / stage, PR state – colour only for waiting and running */
  function status(e: HollrEntry): { text: string; tone: "waiting" | "working" | "quiet" | "dim" } | null {
    if (e.section === "waiting") return { text: t("wartet"), tone: "waiting" };
    if (e.section === "active") {
      const step = e.grill?.step;
      if (step && step <= 7) return { text: `${step}/7`, tone: "working" };
      const stage = e.run?.flow?.current;
      if (stage && stage !== "sandcastle" && STAGE[stage]) return { text: t(STAGE[stage]!), tone: "working" };
      const p = e.run?.progress;
      if (p?.total) return { text: `${p.merged}/${p.total}`, tone: "working" };
      return { text: t("läuft"), tone: "working" };
    }
    if (e.section === "review") return { text: t("PR offen"), tone: "quiet" };
    if (e.section === "done") {
      if (e.pr?.state === "closed") return { text: t("geschlossen"), tone: "dim" };
      if (e.pr) return { text: t("gemergt"), tone: "dim" };
      return { text: e.outcome === "aborted" || e.outcome === "failed" ? t("abgebrochen") : t("fertig"), tone: "dim" };
    }
    return null;
  }
  /** what goes on, for the meta line: a grill's seven steps (`ticks`) and step, a run's bar (`pct`) and round / stage */
  function progress(e: HollrEntry): { ticks?: number; pct?: number; text: string } | null {
    if (!going(e)) return null;
    const g = e.grill;
    if (g?.step && g.step <= 7) return { ticks: g.step, text: g.steps?.[g.step - 1]?.label ?? t("Schritt {n} von 7", { n: g.step }) };
    const r = e.run;
    if (!r) return null;
    const p = r.progress;
    const stage = r.flow?.current ?? null;
    const stages = r.flow?.stages ?? [];
    if (stage && stage !== "sandcastle" && STAGE[stage]) {
      const at = stages.findIndex((s) => s.stage === stage);
      return { pct: at >= 0 && stages.length ? at / stages.length : undefined, text: p.total ? t("{m} von {n} gemergt", { m: p.merged, n: p.total }) : "" };
    }
    if (p.total) {
      // the loop's round, as the board and the run panel count it (a pass is one start of the loop process)
      const round = r.flow?.iteration?.n;
      return { pct: p.merged / p.total, text: round ? t("Runde {r}", { r: round }) : t("Bauen") };
    }
    return null;
  }
  /** the line's title: what it is about – never a bare „+2“ – else its PR, its ticket, „Grill“, its name */
  function titleOf(e: HollrEntry, ti: ReturnType<typeof sandcastleTitle>) {
    if (ti.summary) return ti.summary;
    if (ti.pr) return t("PR {n}", { n: ti.pr });
    if (ti.keys[0]) return ti.keys[0];
    return e.kind === "grill" ? t("Grill") : e.name;
  }
  /** the meta line's words: PR, ticket(s), GitHub issue – the title's own words are not repeated */
  function metaOf(ti: ReturnType<typeof sandcastleTitle>, title: string): string[] {
    const more = ti.keys.length - 1 + (ti.more ?? 0);
    return [
      ti.pr && title !== t("PR {n}", { n: ti.pr }) ? `#${ti.pr}` : "",
      ti.keys[0] && title !== ti.keys[0] ? `${ti.keys[0]}${more > 0 ? ` +${more}` : ""}` : "",
      ti.issues[0] ? `#${ti.issues[0]}${ti.issues.length > 1 ? ` +${ti.issues.length - 1}` : ""}` : "",
    ].filter(Boolean);
  }
  /** kind, what it is about, its PR, machine and the folder a click opens (a finished run: its worktree) */
  const tip = (e: HollrEntry, summary: string) =>
    [e.kind === "grill" ? t("Grill") : t("Sandcastle-Lauf"), summary || e.name, e.pr ? `PR #${e.pr.n}${e.pr.title ? ` – ${e.pr.title}` : ""}` : "",
      machineName(e.server), e.opens.root].filter(Boolean).join(" · ");
</script>

{#snippet head(key: string, label: string, n: number, waiting = false, right = "")}
  <button class="head" onclick={() => toggle(key)} aria-expanded={open(key)}>
    {#if waiting}<span class="wdot"></span>{/if}
    <span class="hl">{label}</span>
    <span class="hn">{n}</span>
    <span class="grow"></span>
    {#if right}<span class="hr">{right}</span>{/if}
    <span class="chev"><Icon name={open(key) ? "chevronD" : "chevronR"} size={11} /></span>
  </button>
{/snippet}

{#snippet done(key: string, n: number)}
  <button class="fold" onclick={() => toggle(key)} aria-expanded={open(key)}>
    <span>{t("Erledigt")}</span><span class="hn">{n}</span>
    <span class="grow"></span><span class="chev"><Icon name={open(key) ? "chevronD" : "chevronR"} size={11} /></span>
  </button>
{/snippet}

<!-- `mark`: the kind at a glance, only in the mixed „Wartet auf dich“ -->
{#snippet entry(e: HollrEntry, mark = false)}
  {@const ti = sandcastleTitle(e)}
  {@const title = titleOf(e, ti)}
  {@const meta = metaOf(ti, title)}
  {@const s = status(e)}
  {@const prog = progress(e)}
  {@const pending = e.spaces.map((x) => pendingSpaces.get(`${e.server}|${x.id}`)).find(Boolean)}
  {@const here = e.spaces.some((x) => currentWs === `${e.server}|${x.id}`)}
  {@const st = e.spaces.map((x) => spaceStatus(e.server, x))}
  {@const line2 = !!prog || meta.length > 0}
  <div class="ent" class:here class:haspr={!!e.pr} class:pending={!!pending} data-reveal={e.spaces.map((x) => `${e.server}|${x.id}`).join(" ")}>
    <button class="item" onclick={() => onOpen(e)} oncontextmenu={(ev) => onMenu(ev, e)} title={tip(e, ti.summary)}>
      <span class="l1">
        {#if pending}<span class="spin" title={pending}></span>
        {:else if mark}
          {#if e.kind === "grill"}<span class="mark grill" title={t("Grill")}>🔥</span>
          {:else}<span class="mark run" title={t("Sandcastle-Lauf")}><Icon name="castle" size={11} /></span>{/if}
        {/if}
        <span class="sum ellipsis" class:quiet={!going(e) && !here}>
          {#if withProject && e.project && e.section !== "older"}<span class="proj">{e.project} ·</span>{/if}{title}</span>
        {#each e.spaces as x (x.id)}<LiveMark server={e.server} ws={x.id} />{/each}
        {#if st.includes("done") && e.section !== "waiting"}<span class="new" title={t("Neues Ergebnis")}></span>{/if}
        {#if !line2 && !only}<span class="mach" class:off={!!app.errors[e.server]} title={machineName(e.server)}>{machineShort(e.server)}</span>{/if}
        {#if s}<span class="st {s.tone}">{#if s.tone === "waiting" || s.tone === "working"}<span class="sdot"></span>{/if}{s.text}</span>{/if}
      </span>
      {#if line2}
        <span class="l2" class:marked={mark}>
          {#if prog?.ticks}
            <span class="ticks">{#each Array(7) as _, i (i)}<span class:on={i < prog.ticks - 1} class:now={i === prog.ticks - 1}></span>{/each}</span>
          {:else if prog?.pct !== undefined}
            <span class="bar"><span style:width="{Math.max(4, Math.round(prog.pct * 100))}%"></span></span>
          {/if}
          <span class="meta ellipsis">
            {#each [prog?.text ?? "", ...meta].filter(Boolean) as part, i (i)}{#if i}<span class="sep">·</span>{/if}<span class:mono={part.startsWith("#") || /^[A-Z][A-Z0-9]+-\d/.test(part)}>{part}</span>{/each}
          </span>
          <span class="grow"></span>
          {#if !only}<span class="mach" class:off={!!app.errors[e.server]} title={machineName(e.server)}>{machineShort(e.server)}</span>{/if}
        </span>
      {/if}
    </button>
    {#if e.pr}
      {@const pr = e.pr}
      <button class="prlink" title={t("Pull Request #{n} auf GitHub öffnen", { n: pr.n })} aria-label={t("Pull Request #{n} öffnen", { n: pr.n })}
        onclick={() => onPr(pr.url)}><Icon name="pr" size={12} /></button>
    {/if}
  </div>
{/snippet}

<!-- a leftover Sandcastle session: one dim line, the machine beside it -->
{#snippet older(e: HollrEntry)}
  {@const here = e.spaces.some((x) => currentWs === `${e.server}|${x.id}`)}
  <div class="ent old" class:here data-reveal={e.spaces.map((x) => `${e.server}|${x.id}`).join(" ")}>
    <button class="item" onclick={() => onOpen(e)} oncontextmenu={(ev) => onMenu(ev, e)} title={tip(e, "")}>
      <span class="l1">
        <span class="sum ellipsis quiet">{e.name}</span>
        {#each e.spaces as x (x.id)}<LiveMark server={e.server} ws={x.id} />{/each}
        {#if !only}<span class="mach" class:off={!!app.errors[e.server]}>{machineShort(e.server)}</span>{/if}
      </span>
    </button>
  </div>
{/snippet}

{#if only}
  <div class="scope">
    <span class="grow ellipsis">{t("Nur")} <b>{machineName(only)}</b></span>
    <button onclick={() => setAllMachines(true)}>{t("Alle zeigen")}</button>
  </div>
{/if}
{#if empty}
  <div class="none">{only ? t("Auf {machine} gibt es keine Sandcastle-Läufe oder Grills.", { machine: machineName(only) }) : t("Keine Sandcastle-Läufe oder Grills auf deinen Maschinen.")}</div>
{/if}
<div class="list" bind:this={listEl}>
  {#if k.waiting.length}
    {@render head("waiting", t("Wartet auf dich"), k.waiting.length, true)}
    {#if open("waiting")}{#each k.waiting as e (e.key)}{@render entry(e, true)}{/each}{/if}
  {/if}
  {#if k.runs.length || k.runsDone.length}
    {@const n = k.runs.filter((e) => e.section === "active").length}
    {@render head("runs", t("Läufe"), k.runs.length, false, n === 1 ? t("1 läuft") : n ? t("{n} laufen", { n }) : "")}
    {#if open("runs")}
      {#each k.runs as e (e.key)}{@render entry(e)}{/each}
      {#if k.runsDone.length}
        {@render done("runsDone", k.runsDone.length)}
        {#if open("runsDone")}{#each k.runsDone as e (e.key)}{@render entry(e)}{/each}{/if}
      {/if}
    {/if}
  {/if}
  {#if k.grills.length || k.grillsDone.length}
    {@render head("grills", t("Grills"), k.grills.length, false, k.grills.length === 1 ? t("1 läuft") : k.grills.length ? t("{n} laufen", { n: k.grills.length }) : "")}
    {#if open("grills")}
      {#each k.grills as e (e.key)}{@render entry(e)}{/each}
      {#if k.grillsDone.length}
        {@render done("grillsDone", k.grillsDone.length)}
        {#if open("grillsDone")}{#each k.grillsDone as e (e.key)}{@render entry(e)}{/each}{/if}
      {/if}
    {/if}
  {/if}
  {#if k.older.length}
    {@render head("older", t("Ältere Sitzungen"), k.older.length)}
    {#if open("older")}{#each k.older as e (e.key)}{@render older(e)}{/each}{/if}
  {/if}
</div>

<style>
  .none { padding: 4px 10px 6px; font-size: 12px; color: var(--dim); }
  .list { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; padding-bottom: 6px; }
  .grow { flex: 1; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* „Nur MacBook-Pro14 · Alle zeigen“ while the switcher has one machine */
  .scope { display: flex; align-items: center; gap: 6px; margin: 2px 4px 4px; padding: 5px 8px; border-radius: var(--r-md, 10px);
    background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); font-size: 11.5px; color: var(--muted); }
  .scope b { font-weight: 600; color: var(--fg); }
  .scope button { all: unset; cursor: pointer; color: var(--accent); font-weight: 550; flex: none; }
  .scope button:hover { text-decoration: underline; }
  .scope button:focus-visible { outline: 2px solid var(--accent); border-radius: 4px; }

  /* WARTET AUF DICH 1 · LÄUFE 2 · GRILLS 1 · ÄLTERE SITZUNGEN 6 */
  .head { all: unset; cursor: pointer; display: flex; align-items: center; gap: 6px; height: 24px; margin-top: 10px; padding: 0 8px 0 10px;
    color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .5px; text-transform: uppercase; }
  .head:first-child { margin-top: 0; }
  .head:hover, .head:focus-visible { color: var(--fg); }
  .head:focus-visible { outline: 2px solid var(--accent); border-radius: 6px; }
  .hl { color: var(--muted); }
  .hn { font: 500 11px var(--mono); letter-spacing: 0; }
  .hr { text-transform: none; letter-spacing: 0; font-weight: 500; }
  .chev { display: grid; opacity: .6; }
  .wdot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--orange); }
  /* „Erledigt 3“ inside a kind */
  .fold { all: unset; cursor: pointer; display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px 0 10px; font-size: 12px; color: var(--dim); }
  .fold:hover, .fold:focus-visible { color: var(--fg); }
  .fold:focus-visible { outline: 2px solid var(--accent); border-radius: 6px; }

  .ent { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); border-radius: var(--r-md, 10px); }
  .ent:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .ent.here { background: var(--accent-soft, color-mix(in srgb, var(--accent) 15%, transparent)); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; width: 100%;
    padding: 6px 8px 6px 10px; min-width: 0; }
  .item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r-md, 10px); }
  .l1, .l2 { display: flex; align-items: center; min-width: 0; }
  .l1 { gap: 6px; min-height: 18px; }
  .l2 { gap: 7px; font-size: 11px; color: var(--dim); padding-bottom: 1px; }
  .l2.marked { padding-left: 22px; }
  .old .item { padding-top: 4px; padding-bottom: 4px; }
  .old .sum { font-size: 12.5px; font-weight: 500; }
  /* the kind in „Wartet auf dich“: a run's castle on blue, a grill's flame on orange */
  .mark { width: 16px; height: 16px; border-radius: 5px; flex: none; display: grid; place-items: center; font-size: 10px; line-height: 1; }
  .mark.run { color: var(--blue); background: color-mix(in srgb, var(--blue) 18%, transparent); }
  .mark.grill { background: color-mix(in srgb, var(--orange) 18%, transparent); }
  .sum { flex: 1; min-width: 0; font-size: 13px; font-weight: 550; color: var(--fg); }
  .sum.quiet { color: var(--muted); font-weight: 500; }
  .proj { color: var(--dim); font-weight: 500; margin-right: 3px; }
  .ent.pending .sum { opacity: .55; }
  .new { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); flex: none; }

  /* the state as quiet text; a dot and colour only for what waits (amber) or runs (violet) */
  .st { display: inline-flex; align-items: center; gap: 5px; flex: none; white-space: nowrap; font-size: 11.5px; font-weight: 500; color: var(--dim); }
  .st.waiting { color: var(--orange); font-weight: 600; }
  .st.working { color: var(--purple); font-weight: 600; }
  .st.quiet { color: var(--muted); }
  .sdot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
  .st.working .sdot { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .st.working .sdot { animation: none; } }

  .meta { display: block; flex: 0 1 auto; min-width: 0; }
  .meta .sep { margin: 0 5px; opacity: .6; }
  .mono { font: 10.5px var(--mono); }
  .mach { flex: none; font-size: 11px; color: var(--dim); white-space: nowrap; }
  .mach.off { color: var(--red, var(--orange)); }
  .bar { flex: none; width: 42px; height: 3px; border-radius: 2px; background: var(--wash, color-mix(in srgb, var(--fg) 8%, transparent)); overflow: hidden; }
  .bar > span { display: block; height: 100%; border-radius: 2px; background: var(--purple); }
  .ticks { flex: none; width: 42px; display: flex; gap: 2px; }
  .ticks > span { flex: 1; height: 3px; border-radius: 2px; background: var(--wash, color-mix(in srgb, var(--fg) 8%, transparent)); }
  .ticks > span.on { background: var(--purple); }
  .ticks > span.now { background: color-mix(in srgb, var(--purple) 45%, transparent); }

  /* the PR on GitHub while hovered, over the state */
  .prlink { all: unset; cursor: pointer; position: absolute; top: 4px; right: 6px; width: 22px; height: 22px; display: grid; place-items: center;
    border-radius: 6px; color: var(--dim); background: var(--side); opacity: 0; pointer-events: none; }
  .ent:hover .prlink, .ent:focus-within .prlink { opacity: 1; pointer-events: auto; }
  .ent.haspr:hover .st, .ent.haspr:focus-within .st { visibility: hidden; }
  .prlink:hover { color: var(--fg); background: var(--border); }
  .prlink:focus-visible { outline: 2px solid var(--accent); }
  .spin { width: 9px; height: 9px; box-sizing: border-box; border-radius: 50%; flex: none;
    border: 1.5px solid color-mix(in srgb, var(--fg) 22%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
