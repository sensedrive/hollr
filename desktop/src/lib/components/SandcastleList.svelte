<script lang="ts">
  // The sidebar's „Läufe & Grills“ mode (Hollr Next): the Sandcastle runs, grills and leftover Sandcastle sessions of
  // the machines in the switcher's scope (machineScope.svelte.ts) in one list, by kind – what waits for you (either
  // kind) on top, then „Läufe“, then „Grills“, each going first and its finished ones folded into „Erledigt“, then the
  // leftover sessions. Every row carries its kind badge (castle blue / flame orange): what it is about and its status
  // pill, then its PR / ticket chips and – under „Alle“ – the machine; what goes on shows the run's progress (children
  // merged or the stage) as a bar, the grill's seven steps as ticks (the server's `sandcastle` gate). Click and
  // right-click work like the Spaces list.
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

  let { currentWs, onOpen, onMenu, onHide, onPr }: {
    /** `server|ws` of the space shown now */
    currentWs: string;
    onOpen: (e: HollrEntry) => void;
    onMenu: (ev: MouseEvent, e: HollrEntry) => void;
    onHide: (e: HollrEntry) => void;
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

  /** the machine pill: its name, or – when long – its avatar label in the switcher (p16); dot red when unreachable */
  const machineTone = (id: string) => (app.errors[id] ? "danger" : app.loaded[id] ? "ok" : "idle");
  const labels = $derived(new Map(machineLabels(app.servers.map((s) => s.label)).map((l, i) => [app.servers[i]!.id, l])));
  const machineName = (id: string) => app.servers.find((s) => s.id === id)?.label ?? id;
  const machineShort = (id: string) => (machineName(id).length <= 9 ? machineName(id) : (labels.get(id) ?? machineName(id)));

  /** the run's stages (its batch flow), as the list names them */
  const STAGE: Record<string, string> = { worktree: "Worktree", sandcastle: "Bauen", checks: "Prüfungen", pr: "PR", deploy: "Testserver", testplan: "Testplan" };
  const going = (e: HollrEntry) => e.section === "active" || e.section === "waiting";

  /** the right-hand pill: waits, step / children / stage, PR state */
  function pill(e: HollrEntry): { text: string; tone: string } | null {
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
    if (e.section === "review") return { text: t("offen"), tone: "result" };
    if (e.section === "done") {
      if (e.pr?.state === "closed") return { text: t("geschlossen"), tone: "dim" };
      if (e.pr) return { text: t("gemergt"), tone: "success" };
      return e.outcome === "aborted" || e.outcome === "failed" ? { text: t("abgebrochen"), tone: "dim" } : { text: t("fertig"), tone: "success" };
    }
    return null;
  }
  /** a grill's seven steps (`ticks`: the step it is at), a run's bar (`pct`: children merged, else its stage) */
  function progress(e: HollrEntry): { ticks?: number; pct?: number; text: string } | null {
    if (!going(e)) return null;
    const g = e.grill;
    if (g?.step && g.step <= 7) {
      const label = g.steps?.[g.step - 1]?.label;
      return { ticks: g.step, text: label ? t("Schritt {n} · {label}", { n: g.step, label }) : t("Schritt {n} von 7", { n: g.step }) };
    }
    const r = e.run;
    if (!r) return null;
    const p = r.progress;
    const stage = r.flow?.current ?? null;
    const children = p.total ? t("{m} von {n} gemergt", { m: p.merged, n: p.total }) : "";
    const stages = r.flow?.stages ?? [];
    if (stage && stage !== "sandcastle" && STAGE[stage]) {
      const at = stages.findIndex((s) => s.stage === stage);
      return { pct: at >= 0 && stages.length ? at / stages.length : undefined, text: [t(STAGE[stage]!), children].filter(Boolean).join(" · ") };
    }
    if (p.total) {
      const round = r.flow?.pass?.n;
      return { pct: p.merged / p.total, text: [round ? t("Runde {r}", { r: round }) : t("Bauen"), children].join(" · ") };
    }
    return stage ? { text: t(STAGE[stage] ?? stage) } : null;
  }
  /** kind, what it is about, its PR, machine and the folder a click opens (a finished run: its worktree) */
  const tip = (e: HollrEntry, summary: string) =>
    [e.kind === "grill" ? t("Grill") : t("Sandcastle-Lauf"), summary || e.name, e.pr ? `PR #${e.pr.n}${e.pr.title ? ` – ${e.pr.title}` : ""}` : "",
      machineName(e.server), e.opens.root].filter(Boolean).join(" · ");
</script>

{#snippet head(key: string, label: string, n: number, lead: "waiting" | "run" | "grill" | "older", right = "")}
  <button class="head" onclick={() => toggle(key)} aria-expanded={open(key)}>
    {#if lead === "run"}<span class="hicon run"><Icon name="castle" size={12} /></span>
    {:else if lead === "grill"}<span class="hicon">🔥</span>
    {:else}<span class="sdot {lead}"></span>{/if}
    <span class="hl">{label}</span>
    <span class="hn">{n}</span>
    <span class="grow"></span>
    {#if right}<span class="hr">{right}</span>{/if}
    <Icon name={open(key) ? "chevronD" : "chevronR"} size={11} />
  </button>
{/snippet}

{#snippet done(key: string, n: number)}
  <button class="fold" onclick={() => toggle(key)} aria-expanded={open(key)}>
    <span class="ok"><Icon name="check" size={12} /></span><span>{t("Erledigt")}</span><span class="hn">{n}</span>
    <span class="grow"></span><Icon name={open(key) ? "chevronD" : "chevronR"} size={11} />
  </button>
{/snippet}

{#snippet entry(e: HollrEntry)}
  {@const ti = sandcastleTitle(e)}
  {@const p = pill(e)}
  {@const prog = progress(e)}
  {@const pending = e.spaces.map((x) => pendingSpaces.get(`${e.server}|${x.id}`)).find(Boolean)}
  {@const here = e.spaces.some((x) => currentWs === `${e.server}|${x.id}`)}
  {@const st = e.spaces.map((x) => spaceStatus(e.server, x))}
  <div class="ent" class:here class:pending={!!pending} data-reveal={e.spaces.map((x) => `${e.server}|${x.id}`).join(" ")}>
    <button class="item" onclick={() => onOpen(e)} oncontextmenu={(ev) => onMenu(ev, e)} title={tip(e, ti.summary)}>
      <span class="l1">
        {#if pending}<span class="badge"><span class="spin" title={pending}></span></span>
        {:else if e.kind === "grill"}<span class="badge grill" title={t("Grill")}>🔥</span>
        {:else}<span class="badge run" class:dim={e.kind === "session"} title={t("Sandcastle-Lauf")}><Icon name="castle" size={12} /></span>{/if}
        <span class="sum ellipsis" class:quiet={!going(e) && !here}>
          {#if withProject && e.project && e.section !== "older"}<span class="proj">{e.project} ·</span>{/if}
          {ti.summary || (e.kind === "grill" ? t("Grill") : e.name)}</span>
        {#each e.spaces as x (x.id)}<LiveMark server={e.server} ws={x.id} />{/each}
        {#if st.includes("done") && e.section !== "waiting"}<span class="new" title={t("Neues Ergebnis")}></span>{/if}
        {#if p}<span class="st {p.tone}">{#if p.tone === "waiting" || p.tone === "working"}<span class="pd"></span>{/if}{p.text}</span>{/if}
      </span>
      <span class="l2">
        <span class="chips">
          {#if ti.pr}<span class="chip pr"><Icon name="pr" size={10} />{ti.pr}</span>{/if}
          {#if ti.keys[0]}<span class="chip">{ti.keys[0]}</span>{/if}
          {#if ti.keys.length > 1}<span class="more" title={ti.keys.slice(1).join(" ")}>+{ti.keys.length - 1}</span>{/if}
          {#if ti.issues[0]}<span class="more" title={ti.issues.map((n) => `#${n}`).join(" ")}>#{ti.issues[0]}{ti.issues.length > 1 ? ` +${ti.issues.length - 1}` : ""}</span>{/if}
        </span>
        <span class="grow"></span>
        {#if !only}<span class="machine" title={machineName(e.server)}><span class="mdot {machineTone(e.server)}"></span>{machineShort(e.server)}</span>{/if}
      </span>
      {#if prog}
        <span class="l3">
          {#if prog.ticks}
            <span class="ticks">{#each Array(7) as _, i (i)}<span class:on={i < prog.ticks - 1} class:now={i === prog.ticks - 1}></span>{/each}</span>
          {:else if prog.pct !== undefined}
            <span class="bar"><span style:width="{Math.max(4, Math.round(prog.pct * 100))}%"></span></span>
          {/if}
          <span class="pt">{prog.text}</span>
        </span>
      {/if}
    </button>
    <span class="acts">
      {#if e.pr}
        {@const pr = e.pr}
        <button title={t("Pull Request #{n} auf GitHub öffnen", { n: pr.n })} aria-label={t("Pull Request #{n} öffnen", { n: pr.n })}
          onclick={() => onPr(pr.url)}><Icon name="pr" size={12} /></button>
      {/if}
      <button title={t("Verstecken – läuft weiter")} aria-label={t("Verstecken")} onclick={() => onHide(e)}><Icon name="minus" size={12} /></button>
    </span>
  </div>
{/snippet}

{#if only}
  <div class="scope">
    <span class="mdot {machineTone(only)}"></span>
    <span class="grow ellipsis">{t("Nur")} <b>{machineName(only)}</b></span>
    <button onclick={() => setAllMachines(true)}>{t("Alle zeigen")}</button>
  </div>
{/if}
{#if empty}
  <div class="none">{only ? t("Auf {machine} gibt es keine Sandcastle-Läufe oder Grills.", { machine: machineName(only) }) : t("Keine Sandcastle-Läufe oder Grills auf deinen Maschinen.")}</div>
{/if}
<div class="list" bind:this={listEl}>
  {#if k.waiting.length}
    {@render head("waiting", t("Wartet auf dich"), k.waiting.length, "waiting")}
    {#if open("waiting")}{#each k.waiting as e (e.key)}{@render entry(e)}{/each}{/if}
  {/if}
  {#if k.runs.length || k.runsDone.length}
    {@render head("runs", t("Läufe"), k.runs.length, "run", k.runs.some((e) => e.section === "active") ? t("{n} bauen", { n: k.runs.filter((e) => e.section === "active").length }) : "")}
    {#if open("runs")}
      {#each k.runs as e (e.key)}{@render entry(e)}{/each}
      {#if k.runsDone.length}
        {@render done("runsDone", k.runsDone.length)}
        {#if open("runsDone")}{#each k.runsDone as e (e.key)}{@render entry(e)}{/each}{/if}
      {/if}
    {/if}
  {/if}
  {#if k.grills.length || k.grillsDone.length}
    {@render head("grills", t("Grills"), k.grills.length, "grill", k.grills.length === 1 ? t("1 läuft") : k.grills.length ? t("{n} laufen", { n: k.grills.length }) : "")}
    {#if open("grills")}
      {#each k.grills as e (e.key)}{@render entry(e)}{/each}
      {#if k.grillsDone.length}
        {@render done("grillsDone", k.grillsDone.length)}
        {#if open("grillsDone")}{#each k.grillsDone as e (e.key)}{@render entry(e)}{/each}{/if}
      {/if}
    {/if}
  {/if}
  {#if k.older.length}
    {@render head("older", t("Ältere Sitzungen"), k.older.length, "older")}
    {#if open("older")}{#each k.older as e (e.key)}{@render entry(e)}{/each}{/if}
  {/if}
</div>

<style>
  .none { padding: 4px 10px 6px; font-size: 12px; color: var(--dim); }
  .list { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 1px; padding-bottom: 6px; }
  .grow { flex: 1; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* „Nur MacBook-Pro14 · Alle zeigen“ while the switcher has one machine */
  .scope { display: flex; align-items: center; gap: 6px; margin: 2px 4px 4px; padding: 5px 8px; border-radius: var(--r-md, 10px);
    background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); font-size: 11.5px; color: var(--muted); }
  .scope b { font-weight: 600; color: var(--fg); }
  .scope button { all: unset; cursor: pointer; color: var(--accent); font-weight: 550; flex: none; }
  .scope button:hover { text-decoration: underline; }
  .scope button:focus-visible { outline: 2px solid var(--accent); border-radius: 4px; }

  /* WARTET AUF DICH 1 · LÄUFE 3 · GRILLS 1 */
  .head { all: unset; cursor: pointer; display: flex; align-items: center; gap: 6px; height: 24px; margin-top: 8px; padding: 0 8px 0 10px;
    color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .5px; text-transform: uppercase; }
  .head:first-child { margin-top: 0; }
  .head:hover, .head:focus-visible { color: var(--fg); }
  .head:focus-visible { outline: 2px solid var(--accent); border-radius: 6px; }
  .hl { color: var(--muted); }
  .hn { font: 500 11px var(--mono); letter-spacing: 0; }
  .hr { text-transform: none; letter-spacing: 0; font-weight: 500; }
  .hicon { width: 12px; flex: none; display: grid; place-items: center; font-size: 10px; line-height: 1; }
  .hicon.run { color: var(--blue); }
  .sdot { width: 6px; height: 6px; border-radius: 50%; flex: none; margin: 0 3px; }
  .sdot.waiting { background: var(--orange); }
  .sdot.older { background: var(--dim); }
  /* „✓ Erledigt 6“ inside a kind */
  .fold { all: unset; cursor: pointer; display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px 0 32px; font-size: 12px; color: var(--dim); }
  .fold:hover, .fold:focus-visible { color: var(--fg); }
  .fold:focus-visible { outline: 2px solid var(--accent); border-radius: 6px; }
  .ok { color: var(--green); display: grid; }

  .ent { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); border-radius: var(--r-md, 10px); }
  .ent:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .ent.here { background: var(--accent-soft, color-mix(in srgb, var(--accent) 15%, transparent)); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; width: 100%; padding: 7px 8px 8px; min-width: 0; }
  .item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r-md, 10px); }
  .l1, .l2, .l3 { display: flex; align-items: center; min-width: 0; }
  .l1 { gap: 6px; }
  .l2, .l3 { gap: 4px; padding-left: 24px; }
  .l3 { gap: 8px; }
  /* the kind at a glance: a run's castle on blue, a grill's flame on orange */
  .badge { width: 18px; height: 18px; border-radius: 6px; flex: none; display: grid; place-items: center; font-size: 11px; line-height: 1; }
  .badge.run { color: var(--blue); background: color-mix(in srgb, var(--blue) 18%, transparent); }
  .badge.run.dim { color: var(--dim); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .badge.grill { background: color-mix(in srgb, var(--orange) 18%, transparent); }
  .sum { flex: 1; min-width: 0; font-size: 13px; font-weight: 550; color: var(--fg); }
  .sum.quiet { color: var(--muted); }
  .proj { color: var(--dim); font-weight: 500; margin-right: 3px; }
  .ent.pending .sum { opacity: .55; }
  .new { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); flex: none; }

  .st { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 99px; flex: none; white-space: nowrap;
    font-size: 11px; font-weight: 600; --c: var(--dim); color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); }
  .st.waiting { --c: var(--orange); }
  .st.working { --c: var(--purple); }
  .st.result { --c: var(--accent); }
  .st.success { --c: var(--green); }
  .pd { width: 5px; height: 5px; border-radius: 50%; background: var(--c); flex: none; }
  .st.working .pd { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .st.working .pd { animation: none; } }

  /* chips that don't fit wrap onto a hidden second line instead of being cut in half */
  .chips { display: flex; flex-wrap: wrap; align-items: center; column-gap: 4px; row-gap: 8px; height: 18px; min-width: 0; overflow: hidden; }
  .chip { display: inline-flex; align-items: center; gap: 3px; height: 18px; padding: 0 4px; border-radius: 6px; flex: none; white-space: nowrap;
    font: 500 10px var(--mono); color: var(--muted); box-shadow: inset 0 0 0 1px var(--border-strong, var(--border)); }
  .chip.pr { padding: 0 5px 0 4px; font-weight: 600; color: var(--fg); box-shadow: none; background: var(--raised); }
  .more { font: 10.5px var(--mono); color: var(--dim); flex: none; }
  .machine { display: inline-flex; align-items: center; gap: 4px; height: 16px; padding: 0 6px 0 5px; border-radius: 99px; flex: none; white-space: nowrap;
    font-size: 10.5px; font-weight: 500; color: var(--muted); background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .mdot { width: 5px; height: 5px; border-radius: 50%; flex: none; background: var(--dim); }
  .mdot.ok { background: var(--green); }
  .mdot.danger { background: var(--red, var(--orange)); }

  .bar { flex: none; width: 70px; height: 4px; border-radius: 2px; background: var(--wash, color-mix(in srgb, var(--fg) 8%, transparent)); overflow: hidden; }
  .bar > span { display: block; height: 100%; border-radius: 2px; background: var(--purple); }
  .ticks { flex: none; width: 70px; display: flex; gap: 2px; }
  .ticks > span { flex: 1; height: 4px; border-radius: 2px; background: var(--wash, color-mix(in srgb, var(--fg) 8%, transparent)); }
  .ticks > span.on { background: var(--purple); }
  .ticks > span.now { background: color-mix(in srgb, var(--purple) 45%, transparent); }
  .pt { font-size: 10.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }

  /* PR and hide while hovered, over the status pill */
  .acts { position: absolute; top: 5px; right: 6px; display: flex; gap: 2px; opacity: 0; pointer-events: none; }
  .ent:hover .acts, .ent:focus-within .acts { opacity: 1; pointer-events: auto; }
  .ent:hover .st, .ent:focus-within .st { visibility: hidden; }
  .acts button { all: unset; cursor: pointer; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 6px; color: var(--dim); }
  .acts button:hover { background: var(--border); color: var(--fg); }
  .acts button:focus-visible { outline: 2px solid var(--accent); }
  .spin { width: 9px; height: 9px; box-sizing: border-box; border-radius: 50%; flex: none;
    border: 1.5px solid color-mix(in srgb, var(--fg) 22%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
