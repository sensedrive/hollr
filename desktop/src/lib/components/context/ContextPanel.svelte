<script lang="ts">
  // The „Kontext“ tab of a Sandcastle session's side panel (design: hollr-design pages/next-session-context.html):
  // ticket(s), pull request, test server, Sandcastle run or grill, and quick actions. Loads when shown and every
  // 30 s while it shows (sessionContext.svelte.ts); without the Sandcastle plugin on any machine it says so and
  // keeps what the session itself knows.
  import { onDestroy, untrack } from "svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { t } from "../../i18n";
  import { SessionContext } from "../../sessionContext.svelte";
  import type { SessionFacts } from "./facts";
  import { app, go, serverById } from "../../store.svelte";
  import type { FullSpace } from "../../views/spaces/spaces";
  import Pill from "../../views/inbox/Pill.svelte";
  import Icon from "../git/Icon.svelte";
  import GrillCard from "./GrillCard.svelte";
  import { pullState } from "./labels";
  import { pullNote, type PullNote } from "./pullNote";
  import PullCard from "./PullCard.svelte";
  import RunCard from "./RunCard.svelte";
  import TicketCard from "./TicketCard.svelte";

  let { server, pane, facts, space, onTerminal }: {
    server: string; pane: string; facts: SessionFacts; space?: FullSpace;
    /** „Sitzung im Terminal“: the session's own terminal view */
    onTerminal?: () => void;
  } = $props();

  const REFRESH_MS = 30_000;
  const ctx = untrack(() => new SessionContext(server, pane));
  const data = $derived(ctx.data);
  const machine = $derived(serverById(server)?.label ?? server);
  const project = $derived(space?.run?.project ?? data?.slug?.split("/")[1] ?? space?.repo ?? "");
  let now = $state(Date.now());
  let error = $state("");

  async function reload() {
    error = "";
    try {
      await ctx.load(facts, app.servers.map((s) => s.id), space);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  // loads at once and every 30 s while the panel shows and the window is visible; the facts changing loads again
  const factsKey = $derived(JSON.stringify(facts));
  $effect(() => {
    void factsKey;
    untrack(reload);
  });
  const timer = setInterval(() => {
    now = Date.now();
    if (!document.hidden && now - (data?.at ?? 0) >= REFRESH_MS - 1000) void reload();
  }, 10_000);
  onDestroy(() => clearInterval(timer));

  const open = (url: string) => void openUrl(url).catch((e) => (error = e instanceof Error ? e.message : String(e)));

  /** the board deep link: the grill's ticket and issue, the first ticket, else the run's first child */
  const boardTicket = $derived.by(() => {
    const g = data?.grill ?? facts.grill;
    if (g && (g.key || g.n)) return { open: `${g.key ?? ""}:${g.n ?? ""}` };
    const key = data?.tickets[0]?.key ?? facts.keys[0];
    if (key) return { open: `${key}:` };
    const n = data?.run?.children[0]?.n;
    return n && data?.slug ? { open: `:${n}`, repo: data.slug } : null;
  });
  function showInPlan() {
    if (!data?.board || !boardTicket) return;
    go({ view: "plugin", server: data.board, id: "sandcastle", ...boardTicket, ask: Date.now() });
  }
  function showLogs() {
    if (data?.board) go({ view: "plugin", server: data.board, id: "sandcastle", show: "runs", ask: Date.now() });
  }

  const ticket = $derived(data?.tickets[0]);
  const grillIssue = $derived(data?.grill?.n && data.slug ? `https://github.com/${data.slug}/issues/${data.grill.n}` : null);
  const actions = $derived.by(() => {
    const out: { icon: string; label: string; primary?: boolean; run: () => void }[] = [];
    const pull = data?.pull;
    const runLive = data?.run?.status === "running" || data?.run?.status === "loop-ended";
    if (pull) out.push({ icon: "external", label: t("PR öffnen"), primary: !runLive && pull.state === "open", run: () => open(pull.url) });
    if (data?.board && boardTicket) out.push({ icon: "list", label: t("Im Laufplan zeigen"), run: showInPlan });
    if (ticket?.url) out.push({ icon: "external", label: t("Ticket öffnen"), run: () => open(ticket.url!) });
    if (onTerminal) out.push({ icon: "terminal", label: t("Sitzung im Terminal"), run: onTerminal });
    if (grillIssue && out.length < 4) out.push({ icon: "external", label: t("Grill-Issue"), run: () => open(grillIssue) });
    return out.slice(0, 4);
  });

  const note = $derived(
    data ? pullNote(facts.kind, data.grill?.step ?? null, data.run ? { status: data.run.status, loopOver: data.run.loopOver } : null) : null,
  );
  const NOTES: Record<PullNote, string> = $derived({
    "spec-later": t("Der Spec-PR kommt in Schritt 4."),
    "spec-now": t("Der Spec-PR entsteht gerade (Schritt 4)."),
    "spec-missing": t("Spec-PR nicht gefunden."),
    "after-loop": t("Noch kein PR – kommt nach der Schleife."),
    "pr-missing": t("Kein PR gefunden."),
  });
  /** GitHub's PR search for the grill's ticket (or issue) – the spec PR names one of them */
  const prSearch = $derived.by(() => {
    const g = data?.grill ?? facts.grill;
    const q = g?.key ?? (g?.n ? `#${g.n}` : null);
    return data?.slug && q ? `https://github.com/${data.slug}/pulls?q=${encodeURIComponent(`is:pr ${q}`)}` : null;
  });

  const updated = $derived(data ? Math.max(0, Math.round((now - data.at) / 1000)) : null);
  const headLine = $derived(
    facts.grill?.key ? `Grill ${facts.grill.key}${facts.grill.n ? ` · #${facts.grill.n}` : ""}` : facts.pr ? `PR ${facts.pr}` : (facts.branch ?? facts.keys[0] ?? ""),
  );
</script>

<div class="cpanel">
  <div class="scroll">
    <div class="top">
      <Icon name="castle" size={14} />
      <span class="proj">{project ? `Sandcastle · ${project}` : "Sandcastle"}</span>
      {#if headLine}<span>·</span><span class="line">{headLine}</span>{/if}
      <span class="grow"></span>
      <button class="upd" title={t("Aktualisieren")} disabled={ctx.loading} onclick={reload}>
        <Icon name="reload" size={12} spin={ctx.loading} />{#if updated !== null}{updated < 60 ? t("vor {n} s", { n: updated }) : t("vor {n} Min.", { n: Math.round(updated / 60) })}{/if}
      </button>
    </div>

    {#if !data}
      <div class="sec">
        {#each [96, 160, 120] as h, i (i)}<div class="skeleton sk" style:height="{h}px"></div>{/each}
      </div>
    {:else}
      {#if !data.board}
        <section class="sec">
          <div class="cap">{t("Kontext")}</div>
          <div class="kcard">
            <div class="nl"><Icon name="puzzle" size={15} /><b>{t("Sandcastle-Plugin nicht verknüpft")}</b></div>
            <p>{t("Auf {machine} ist das Plugin nicht eingerichtet – Ticket und PR lassen sich hier nicht laden. Was die Sitzung selbst weiß, steht unten.", { machine })}</p>
            <div><button class="btn small" onclick={() => go({ view: "plugins" })}><Icon name="puzzle" size={13} />{t("Plugins öffnen")}</button></div>
          </div>
        </section>
        <section class="sec">
          <div class="cap">{t("Aus der Sitzung")}</div>
          <div class="kv">
            {#if facts.keys.length}<span>{t("Tickets")}</span><span class="mono">{facts.keys.join(" ")}</span>{/if}
            {#if data.pull}
              {@const ps = pullState(data.pull.state)}
              <span>PR</span><span><span class="mono">#{data.pull.n}</span> <Pill text={ps[0]} color={ps[1]} dot={false} /></span>
            {/if}
            {#if facts.branch}<span>Branch</span><span class="mono ellipsis">{facts.branch}</span>{/if}
            <span>{t("Server")}</span><span>{machine}</span>
          </div>
        </section>
      {:else}
        {#if data.pull && facts.kind !== "grill"}
          <section class="sec"><div class="cap">{t("Pull Request")}</div><PullCard pull={data.pull} onOpen={open} /></section>
        {/if}
        {#if data.tickets.length}
          <section class="sec">
            <div class="cap">{data.tickets.length > 1 ? t("Tickets · {n}", { n: data.tickets.length }) : t("Ticket")}</div>
            <TicketCard ticket={data.tickets[0]!} onOpen={open} />
            {#if data.tickets.length > 1}
              <div class="more">{#each data.tickets.slice(1) as tk (tk.key)}<TicketCard ticket={tk} compact onOpen={open} />{/each}</div>
            {/if}
          </section>
        {:else if facts.keys.length}
          <section class="sec"><div class="cap">{t("Ticket")}</div><div class="note">{t("{keys} ist in JIRA nicht zu finden.", { keys: facts.keys.join(", ") })}</div></section>
        {/if}
      {/if}
      {#if data.testServer}
        <section class="sec">
          <div class="cap">{t("Testserver")}</div>
          <button class="srv" onclick={() => open(data.testServer!)}>
            <i></i><span class="mono ellipsis">{data.testServer.replace(/^https?:\/\//, "")}</span>
            <span class="grow"></span><span class="ext">{t("Öffnen")} <Icon name="external" size={12} /></span>
          </button>
        </section>
      {/if}
      {#if data.grill}
        <section class="sec"><div class="cap">{t("Grill")}</div><GrillCard grill={data.grill} {machine} {now} /></section>
      {/if}
      {#if data.run}
        <section class="sec">
          <div class="cap">{t("Sandcastle-Lauf")}</div>
          <RunCard run={data.run} {machine} {now} onLogs={data.board ? showLogs : undefined} onPlan={data.board && boardTicket ? showInPlan : undefined} />
        </section>
      {/if}
      {#if facts.kind === "grill" && data.pull}
        <section class="sec"><div class="cap">{t("Spec-PR")}</div><PullCard pull={data.pull} onOpen={open} /></section>
      {:else if data.board && !data.pull && note}
        <section class="sec">
          <div class="cap">{facts.kind === "grill" ? t("Spec-PR") : t("Pull Request")}</div>
          <div class="note">
            {NOTES[note]}
            {#if note === "spec-missing" && prSearch}<button class="find" onclick={() => open(prSearch)}>{t("Auf GitHub suchen")} <Icon name="external" size={12} /></button>{/if}
          </div>
        </section>
      {/if}
      {#each [...data.problems, ...(error ? [error] : [])] as p (p)}<div class="warn"><Icon name="alert" size={13} />{p}</div>{/each}
    {/if}
  </div>

  {#if actions.length}
    <div class="actions">
      {#each actions as a (a.label)}
        <button class="btn small" class:primary={a.primary} onclick={a.run}><Icon name={a.icon} size={14} />{a.label}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .cpanel { height: 100%; min-height: 0; display: flex; flex-direction: column; }
  .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 0 0 16px; }
  .top { display: flex; align-items: center; gap: 8px; padding: 14px 20px 2px; font-size: 12px; color: var(--dim); min-width: 0; }
  .proj { color: var(--muted); font-weight: 550; white-space: nowrap; }
  .line { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .grow { flex: 1; }
  .upd { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; color: var(--dim); white-space: nowrap; flex: none; border-radius: var(--r-sm); padding: 2px 4px; }
  .upd:hover { color: var(--fg); background: var(--wash); }
  .sec { padding: 14px 20px 2px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0; }
  .cap { color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; margin: 0 0 10px; }
  .more { padding: 6px 0 0; display: grid; }
  .note { font-size: 13px; color: var(--dim); padding: 2px 2px 6px; }
  .find { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; color: var(--accent); font-weight: 550; }
  .find:hover { text-decoration: underline; }
  .sk { border-radius: var(--r-lg); margin-bottom: 14px; }
  .kcard { display: grid; gap: 10px; padding: 14px; border-radius: var(--r-lg); background: var(--raised); box-shadow: var(--shadow-card); }
  .kcard p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
  .nl { display: flex; align-items: center; gap: 8px; color: var(--muted); }
  .nl b { color: var(--fg); font-weight: 600; }
  .kv { display: grid; grid-template-columns: 74px minmax(0, 1fr); align-items: center; row-gap: 4px; column-gap: 10px; font-size: 13px; }
  .kv > span:nth-child(odd) { color: var(--dim); min-height: 30px; display: flex; align-items: center; }
  .kv > span:nth-child(even) { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kv > span.ellipsis { display: block; }
  .srv { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 0 12px; border-radius: var(--r-row); background: var(--raised);
    box-shadow: var(--shadow-card); text-align: left; font-size: 12px; min-width: 0; }
  .srv:hover { background: var(--elevated); }
  .srv i { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--green); box-shadow: 0 0 0 3px color-mix(in srgb, var(--green) 22%, transparent); }
  .srv .ext { display: inline-flex; align-items: center; gap: 4px; color: var(--accent); font-weight: 550; flex: none; }
  .warn { display: flex; align-items: center; gap: 6px; margin: 10px 20px 0; font-size: 12px; color: var(--orange); }
  .actions { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 12px 20px 16px; box-shadow: 0 -1px 0 var(--border); background: var(--side); }
  .actions .btn { height: 32px; font-size: 13px; border-radius: var(--r-md); justify-content: flex-start; min-width: 0; overflow: hidden; }
</style>
