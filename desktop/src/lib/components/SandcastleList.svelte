<script lang="ts">
  // The sidebar's „Sandcastle“ mode (Hollr Next): the runs, grills and leftover Sandcastle sessions of every machine
  // in one list, grouped by where they stand – Wartet auf dich, Läuft, PR offen, Erledigt, Ältere (folded). An entry:
  // what it is about and its status pill, then its PR / ticket chips and the machine it runs on; what runs shows its
  // grill step or run progress (the server's `sandcastle` gate). Click and right-click work like the Spaces list.
  import { onMount } from "svelte";
  import { t } from "$lib/i18n";
  import Icon from "./git/Icon.svelte";
  import LiveMark from "./LiveMark.svelte";
  import { app } from "$lib/store.svelte";
  import { pendingSpaces } from "$lib/views/spaces/pending.svelte";
  import { entryTitle, HOLLR_SECTIONS, showsProject, type HollrEntry, type HollrSection } from "$lib/views/spaces/hollrGroups";
  import { issueTitle, refreshSandcastle, sandcastleSections, spaceStatus } from "$lib/views/spaces/sandcastle.svelte";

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
  const withProject = $derived(showsProject(by));
  const empty = $derived(HOLLR_SECTIONS.every((s) => !by[s].length));

  const LABEL: Record<HollrSection, string> = { waiting: "Wartet auf dich", active: "Läuft", review: "PR offen", done: "Erledigt", older: "Ältere" };
  /** sections the user folded or opened (this device); „Ältere“ starts folded */
  const FOLD = "hollr.sidebar.sandcastleFold";
  let toggled = $state(new Set<string>(JSON.parse(localStorage.getItem(FOLD) ?? "[]") as string[]));
  const open = (s: HollrSection) => toggled.has(s) !== (s !== "older");
  function toggle(s: HollrSection) {
    const next = new Set(toggled);
    if (!next.delete(s)) next.add(s);
    toggled = next;
    try {
      localStorage.setItem(FOLD, JSON.stringify([...next]));
    } catch {}
  }

  /** the machine pill's dot: unreachable red, connected green, not loaded yet grey */
  const machineTone = (id: string) => (app.errors[id] ? "danger" : app.loaded[id] ? "ok" : "idle");
  const machineLabel = (id: string) => app.servers.find((s) => s.id === id)?.label ?? id;

  function title(e: HollrEntry) {
    const g = e.grill;
    return entryTitle(e, g?.slug && g.n !== null && !e.pr ? issueTitle(g.slug, g.n) : undefined);
  }
  /** the right-hand pill: waits, step / progress, PR state */
  function pill(e: HollrEntry): { text: string; tone: string } | null {
    if (e.section === "waiting") return { text: t("wartet"), tone: "waiting" };
    if (e.section === "active") {
      const step = e.grill?.step;
      if (step && step <= 7) return { text: `${step}/7`, tone: "working" };
      const p = e.run?.progress;
      if (p?.total) return { text: `${p.merged}/${p.total}`, tone: "working" };
      return { text: t("läuft"), tone: "working" };
    }
    if (e.section === "review") return { text: t("offen"), tone: "result" };
    if (e.section === "done")
      return e.pr?.state === "closed" ? { text: t("geschlossen"), tone: "dim" } : e.pr ? { text: t("gemergt"), tone: "success" } : { text: t("fertig"), tone: "success" };
    return null;
  }
  /** the progress line of what runs: the grill's step, the run's merged children */
  function progress(e: HollrEntry): { pct: number; text: string } | null {
    if (e.section !== "active") return null;
    const g = e.grill;
    if (g?.step && g.step <= 7) {
      const label = g.steps?.[g.step - 1]?.label;
      return { pct: (g.step - 1) / 7, text: label ? t("Schritt {n} · {label}", { n: g.step, label }) : t("Schritt {n} von 7", { n: g.step }) };
    }
    const p = e.run?.progress;
    if (!p?.total) return null;
    const round = e.run?.flow?.pass?.n;
    const done = t("{m} von {n} gemergt", { m: p.merged, n: p.total });
    return { pct: p.merged / p.total, text: round ? t("Runde {r} · {done}", { r: round, done }) : done };
  }
  const tip = (e: HollrEntry, summary: string) =>
    [e.name, summary, e.pr ? `PR #${e.pr.n}${e.pr.title ? ` – ${e.pr.title}` : ""}` : "", machineLabel(e.server), e.primary.root].filter(Boolean).join(" · ");
</script>

{#if empty}
  <div class="none">{t("Keine Sandcastle-Läufe oder Grills auf deinen Maschinen.")}</div>
{/if}
<div class="list">
  {#each HOLLR_SECTIONS.filter((s) => by[s].length) as s (s)}
    <button class="head" onclick={() => toggle(s)} aria-expanded={open(s)}>
      <span class="sdot {s}"></span>
      <span class="hl">{t(LABEL[s])}</span>
      <span class="hn">{by[s].length}</span>
      <span class="grow"></span>
      <Icon name={open(s) ? "chevronD" : "chevronR"} size={11} />
    </button>
    {#if open(s)}
      {#each by[s] as e (e.key)}
        {@const ti = title(e)}
        {@const p = pill(e)}
        {@const prog = progress(e)}
        {@const pending = e.spaces.map((x) => pendingSpaces.get(`${e.server}|${x.id}`)).find(Boolean)}
        {@const here = e.spaces.some((x) => currentWs === `${e.server}|${x.id}`)}
        {@const st = e.spaces.map((x) => spaceStatus(e.server, x))}
        <div class="ent" class:here class:pending={!!pending}>
          <button class="item" onclick={() => onOpen(e)} oncontextmenu={(ev) => onMenu(ev, e)} title={tip(e, ti.summary)}>
            <span class="l1">
              {#if pending}<span class="spin" title={pending}></span>
              {:else if e.kind === "grill"}<span class="kind" title={t("Grill")}>🔥</span>
              {:else}<span class="kind" class:dim={e.kind === "session"}><Icon name="castle" size={13} /></span>{/if}
              <span class="sum ellipsis" class:quiet={s !== "waiting" && s !== "active" && !here}>
                {#if withProject && e.project && s !== "older"}<span class="proj">{e.project} ·</span>{/if}
                {ti.summary || (e.kind === "grill" ? t("Grill") : e.name)}</span>
              {#each e.spaces as x (x.id)}<LiveMark server={e.server} ws={x.id} />{/each}
              {#if st.includes("done") && s !== "waiting"}<span class="new" title={t("Neues Ergebnis")}></span>{/if}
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
              <span class="machine" title={machineLabel(e.server)}><span class="mdot {machineTone(e.server)}"></span>{machineLabel(e.server)}</span>
            </span>
            {#if prog}
              <span class="l3">
                <span class="bar"><span style:width="{Math.max(4, Math.round(prog.pct * 100))}%"></span></span>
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
      {/each}
    {/if}
  {/each}
</div>

<style>
  .none { padding: 4px 10px 6px; font-size: 12px; color: var(--dim); }
  .list { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 1px; padding-bottom: 6px; }
  .grow { flex: 1; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* WARTET AUF DICH 1 – a coloured dot per state */
  .head { all: unset; cursor: pointer; display: flex; align-items: center; gap: 6px; height: 24px; margin-top: 6px; padding: 0 8px 0 10px;
    color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .5px; text-transform: uppercase; }
  .head:first-child { margin-top: 0; }
  .head:hover, .head:focus-visible { color: var(--fg); }
  .head:focus-visible { outline: 2px solid var(--accent); border-radius: 6px; }
  .hl { color: var(--muted); }
  .hn { font: 500 11px var(--mono); letter-spacing: 0; }
  .sdot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
  .sdot.waiting { background: var(--orange); }
  .sdot.active { background: var(--purple); }
  .sdot.review { background: var(--accent); }
  .sdot.done { background: var(--green); }
  .sdot.older { background: var(--dim); }

  .ent { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); border-radius: var(--r-md, 10px); }
  .ent:hover { background: var(--wash, color-mix(in srgb, var(--fg) 5%, transparent)); }
  .ent.here { background: var(--accent-soft, color-mix(in srgb, var(--accent) 15%, transparent)); }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: grid; gap: 4px; width: 100%; padding: 7px 8px 8px; min-width: 0; }
  .item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r-md, 10px); }
  .l1, .l2, .l3 { display: flex; align-items: center; min-width: 0; }
  .l1 { gap: 5px; }
  .l2, .l3 { gap: 4px; }
  .kind { width: 14px; flex: none; display: grid; place-items: center; font-size: 11px; line-height: 1; color: var(--dim); }
  .kind.dim { opacity: .6; }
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

  .l3 { gap: 8px; }
  .bar { flex: 1; min-width: 24px; height: 4px; border-radius: 2px; background: var(--wash, color-mix(in srgb, var(--fg) 8%, transparent)); overflow: hidden; }
  .bar > span { display: block; height: 100%; border-radius: 2px; background: var(--purple); }
  .pt { font-size: 10.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }

  /* PR and hide while hovered, over the status pill */
  .acts { position: absolute; top: 5px; right: 6px; display: flex; gap: 2px; opacity: 0; pointer-events: none; }
  .ent:hover .acts, .ent:focus-within .acts { opacity: 1; pointer-events: auto; }
  .ent:hover .st, .ent:focus-within .st { visibility: hidden; }
  .acts button { all: unset; cursor: pointer; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 6px; color: var(--dim); }
  .acts button:hover { background: var(--border); color: var(--fg); }
  .acts button:focus-visible { outline: 2px solid var(--accent); }
  .spin { width: 9px; height: 9px; box-sizing: border-box; border-radius: 50%; flex: none; margin: 0 2px;
    border: 1.5px solid color-mix(in srgb, var(--fg) 22%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
