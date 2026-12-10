/**
 * „Läufe und Logs“ (Recto `sandcastle-laeufe`, `sandcastle-laeufe-iphone`, `sandcastle-alle-tickets` „Alle Projekte ·
 * Läufe“), reached from the Laufplan's Story-Details „Logs“ with „‹ Laufplan“ back. Only the projects the chips show.
 * Left one box per machine: a track the machine cut off („Unterbrochen“, what it left open, „▷ Fortsetzen“), its live
 * runs as cards in the Laufplan's look (running / waiting with „Antworten“, „Übersicht“ opens the run's
 * Lauf-Übersicht), each with its project tag, „frei“ with „Einplanen“, a lock without a run with „Lauf freigeben“,
 * and „Frühere Läufe“ folded; the grills of all machines in
 * their own folded box. Right the selected run: head (key, project tag, state,
 * title, meta, „Sitzung öffnen“), the waiting banner, and two tabs – „Ablauf“ („Was passiert gerade“, the 7 steps
 * with the loop's progress, the tickets) and „Log“ (a terminal pane over every log file of the run, following the
 * tail live until you scroll up). A selected grill shows its 7 steps the same way. Narrow: the list alone; tapping
 * opens the detail full screen. Machines, head, Ablauf and log are cached and rebuilt only when what they show
 * changed, so the polls never reset an open fold or a scrolled log.
 */
import { resume } from "../actions";
import { hasHost, openExternal, openSession, sc } from "../api";
import { projectView } from "../derive";
import { type ChildInfo, type ChildStatus, childLabel, childSegment, childStatus, isWorking, ROLE_LABEL, rolesText, withoutKey, workGroups } from "../dock";
import { copyText, fill, fmtDate, h, icon, reconcile } from "../dom";
import { grillFamilies, grillView, isLiveGrill, modeText } from "../grill";
import { ICON } from "../icons";
import { ERROR_LINE, isErrorLine, OK_MARK } from "../logtail";
import { since } from "../model";
import { cleanupNote, interruptedOpen, offersCleanup, storyKeyOf } from "../plan";
import { errorText, hooks, projectOn, projects, queueOf, serverLabel, state, toast, visibleProjects } from "../state";
import { blindRun, clearText, currentStation, finishedCount, loopPosition, type Station, tally, timeline } from "../timeline";
import type { Family, Grill, LogFile, Run, Server } from "../types";
import { cleanupConfirm } from "./cleanup";
import { familyOf, grillBar, grillLog, grillPill, grillReason } from "./grilling";
import { openOverview } from "./overview";
import { type StepRow, stepList, waitBanner } from "./runparts";
import { projectTag } from "./sidebar";

const CMD_LINE = /^\s*(?:\$|❯)\s/;
const OK_LINE = /\b(?:PASS|passed|bestanden)\b/;
const HEAD_LINE = /^\s*(?:▶|==>)/;
const MAX_TEXT = 2_000_000;

type Tab = "ablauf" | "log";

let root: HTMLElement | null = null;
let machinesEl: HTMLElement;
let grillsEl: HTMLElement;
let grillsSig = "";
let grillPane: HTMLElement;
let grillPaneSig = "";
let runPane: HTMLElement;
let mobileBar: HTMLElement;
let backBtn: HTMLElement;
let headEl: HTMLElement;
let headSig = "";
let tabsEl: HTMLElement;
let tabsSig = "";
let ablaufEl: HTMLElement;
let ablaufSig = "";
let footEl: HTMLElement;
let emptyPane: HTMLElement;
let emptySig = "";
let termEl: HTMLElement;
let filesEl: HTMLElement;
let pre: HTMLElement;
let jumpBtn: HTMLButtonElement;
let followEl: HTMLElement;
let info: HTMLElement;
let errorsOnly = false;
let onlyErrorsBtn: HTMLElement | null = null;
let search = "";
let tab: Tab = "ablauf";
/** the log follows its tail until the user scrolls up; `unseen` lines came in since */
let following = true;
let unseen = 0;
let grillsOpen = false;
const machineEls = new Map<string, { el: HTMLElement; sig: string }>();
/** machines whose „Frühere Läufe“ are unfolded / whose „Lauf freigeben“ asks for confirmation */
const earlierOpen = new Set<string>();
const confirming = new Set<string>();
/** halted tracks whose „▷ Fortsetzen“ is on its way (`server␁slug␁track`) */
const resuming = new Set<string>();
/** the chips: whether a run or grill of this project shows (`null` slug: an older hollr, matched by name) */
let shows: (slug: string | null, name: string | null) => boolean = () => true;
let barSub: HTMLElement;

interface LogState {
  server: string;
  path: string;
  text: string;
  offset: number;
  loading: boolean;
  error: string | null;
}
let log: LogState | null = null;
let shownSig = "";
let lastSel = "null";
/** what pre shows of `log.text` line by line, so following appends instead of rewriting: complete lines up to
 *  `done`, the unfinished last line in `partial` */
let plain: { path: string; done: number; partial: HTMLElement | null } | null = null;

/** the view with its „‹ Laufplan“ bar */
let outer: HTMLElement | null = null;

export function runsView(): HTMLElement {
  if (outer) return outer;
  machinesEl = h("ul", { class: "rn-machines", "aria-label": "Maschinen und Läufe" });
  grillsEl = h("div", { class: "rn-grills-host" });
  const list = h("nav", { class: "rn-list", "aria-label": "Läufe je Maschine" }, machinesEl, grillsEl);

  // the log: files, the terminal, follow state and tools
  filesEl = h("div", { class: "rn-term-files", role: "tablist", "aria-label": "Log-Dateien des Laufs" });
  pre = h("pre", { class: "rn-log", tabindex: 0 });
  pre.addEventListener("scroll", () => {
    if (atBottom()) {
      following = true;
      unseen = 0;
    } else following = false;
    syncFollow();
  });
  jumpBtn = h("button", { class: "rn-jump", hidden: true, onclick: () => toEnd() }) as HTMLButtonElement;
  followEl = h("span", { class: "rn-follow" });
  info = h("span", { class: "rn-term-info" });
  const onlyErrors = h("button", { class: "rn-tool", "aria-pressed": String(errorsOnly) }, "Nur Fehler");
  onlyErrorsBtn = onlyErrors;
  onlyErrors.addEventListener("click", () => {
    errorsOnly = !errorsOnly;
    onlyErrors.setAttribute("aria-pressed", String(errorsOnly));
    renderLog(true);
  });
  const find = h("input", { type: "search", class: "rn-search", placeholder: "Im Log suchen", "aria-label": "Im Log suchen" }) as HTMLInputElement;
  find.addEventListener("input", () => {
    search = find.value;
    renderLog(true);
  });
  const copy = h("button", { class: "rn-icon-btn", title: "Kopieren", "aria-label": "Log kopieren" }, icon(ICON.fileText, "rn-ico"));
  copy.addEventListener("click", async () => {
    const ok = await copyText(visibleLines().join("\n"));
    toast(ok ? "Log kopiert" : "Kopieren nicht möglich", ok ? "info" : "error");
  });
  termEl = h(
    "section",
    { class: "rn-term", "aria-label": "Log", hidden: true },
    filesEl,
    h("div", { class: "rn-term-body" }, pre, jumpBtn),
    h("div", { class: "rn-term-foot" }, followEl, info, onlyErrors, find, copy),
  );

  const back = () => root?.classList.remove("log-open");
  mobileBar = h("div", { class: "rn-mobilebar" });
  headEl = h("div", { class: "rn-headhost" });
  tabsEl = h("div", { class: "rn-tabs", role: "tablist", "aria-label": "Ansicht des Laufs" });
  ablaufEl = h("div", { class: "rn-ablauf" });
  footEl = h("div", { class: "rn-foot" });
  runPane = h("section", { class: "rn-detail", "aria-label": "Gewählter Lauf", hidden: true }, mobileBar, headEl, tabsEl, ablaufEl, termEl, footEl);
  emptyPane = h("div", { class: "rn-empty", hidden: true });
  grillPane = h("section", { class: "rn-detail rn-grill", "aria-label": "Gewählter Grill", hidden: true });
  const pane = h("div", { class: "rn-pane" }, runPane, grillPane, emptyPane);
  root = h("div", { class: "runs" }, list, pane);
  backBtn = h("button", { class: "btn ghost rn-btn", onclick: back }, icon(ICON.chevLeft, "rn-ico"), "Läufe");
  barSub = h("span", { class: "rn-bar-sub" }, "alle Maschinen und Projekte");
  outer = h(
    "div",
    { class: "runs-wrap" },
    h(
      "div",
      { class: "rn-bar" },
      h("button", { class: "btn ghost rn-btn", onclick: () => hooks.show("plan") }, icon(ICON.chevLeft, "rn-ico"), "Laufplan"),
      h("span", { class: "rn-bar-sep", "aria-hidden": "true" }),
      h("b", {}, "Läufe und Logs"),
      barSub,
    ),
    root,
  );
  return outer;
}

// ---- small pieces

/** „heute, 14:02“ for today, else date and time. */
function startedText(iso: string | null): string {
  if (!iso) return "–";
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? `heute, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : fmtDate(iso);
}

/** „vor 12 Min.“, „gerade eben“ */
const ago = (iso: string | null) => {
  const s = since(iso);
  return !s ? "" : s === "0 Min." ? "gerade eben" : `vor ${s}`;
};

/** What the projects' boards answered last: run titles, children and blockers come from the run's own project. */
const boardTags = () => [...state.boards].map(([slug, b]) => [slug, b.etag, state.jiras.get(slug)?.etag]);

/** The chips' filter: every project with „Alle“ (or when none of the chosen exists any more), else the chosen. */
function chipFilter(): (slug: string | null, name: string | null) => boolean {
  const vis = visibleProjects();
  if (vis.length === projects().length) return () => true;
  const slugs = new Set(vis.map((p) => p.slug));
  const names = new Set(vis.map((p) => p.name));
  return (slug, name) => (slug ? slugs.has(slug) : !!name && names.has(name));
}

/** The run's project tag (a run of an older hollr has no slug: its name). */
const runTag = (r: Run) => (r.slug ? projectTag(r.slug) : h("span", { class: "sc-ptag" }, r.project));

/** Project tag, key(s) and title of a run card; `fallback` stands in for an unknown title. */
function storyEl(tag: HTMLElement, key: string, title: string | null, fallback: string): HTMLElement {
  return h(
    "span",
    { class: "sc-run-story" },
    h("span", { class: "rn-run-keys" }, tag, key ? h("span", { class: "sc-key" }, key) : null),
    h("span", { class: "sc-story-title" }, title ?? fallback),
  );
}

/** A run card's button behaviour: click, Enter and Space select it. */
function cardAttrs(on: boolean, pick: () => void): Record<string, string | number | EventListener> {
  return {
    role: "button",
    tabindex: 0,
    "aria-pressed": String(on),
    onclick: pick,
    onkeydown: (e: Event) => {
      const k = (e as KeyboardEvent).key;
      if (e.target === e.currentTarget && (k === "Enter" || k === " ")) {
        e.preventDefault();
        pick();
      }
    },
  };
}

/** A track the machine cut off („unterbrochen“, a restart): it halted with „Unterbrochen – offen: …“ and waits for
 *  „▷ Fortsetzen“. Its run may be gone from the machine's list (no log within a day) – the queue file still says it. */
interface Halt {
  slug: string;
  track: string;
  reason: string;
  /** what the run left open */
  open: number[];
  /** the issues the run had */
  order: number[];
  endedAt: string | null;
  /** the track's newest run while the machine still reports it */
  run: Run | null;
}

/** The cut-off tracks of the shown projects on a machine; `runs`: the machine's runs the chips show. */
function haltsOn(server: string, runs: readonly Run[]): Halt[] {
  const locks = state.statuses.get(server)?.tracks ?? [];
  const end = (x: Run) => Date.parse(x.endedAt ?? x.startedAt ?? "") || 0;
  return visibleProjects().flatMap((p) =>
    (queueOf(p.slug, server)?.tracks ?? []).flatMap((t): Halt[] => {
      const open = interruptedOpen(t.halt);
      if (!t.halt || !open) return [];
      const mine = runs.filter((r) => r.track?.slug === p.slug && r.track.id === t.id).sort((a, b) => end(b) - end(a));
      if (mine.some((r) => r.status !== "ended")) return [];
      const run = mine[0] ?? null;
      const lock = locks.find((l) => l.slug === p.slug && l.id === t.id)?.lock;
      return [
        {
          slug: p.slug,
          track: t.id,
          reason: t.halt.reason,
          open,
          order: t.ran?.order ?? t.segments[0] ?? [],
          endedAt: run?.endedAt ?? lock?.endedAt ?? t.halt.at,
          run,
        },
      ];
    }),
  );
}

/** slug → its grill issues' families, built once per call site. */
function familiesBySlug(): (slug: string) => Map<number, Family> {
  const cache = new Map<string, Map<number, Family>>();
  return (slug) => {
    let f = cache.get(slug);
    if (!f) {
      f = grillFamilies(state.jiras.get(slug)?.tickets ?? []);
      cache.set(slug, f);
    }
    return f;
  };
}

/** The story of a run's issues: its JIRA key(s) and the story title (its project's board); `null` title: none known
 *  (the head then names project and branch). `named`: the ticket the run was started for. */
function storyFor(slug: string, ns: readonly number[], named: string | null): { key: string; title: string | null } {
  const tickets = state.jiras.get(slug)?.tickets ?? [];
  const keyOf = storyKeyOf({ tickets, issues: projectView(slug).issues });
  const keys = [...new Set(ns.map((n) => keyOf(n)).filter((k) => !k.startsWith("#")))];
  if (!keys.length && named && /^[A-Z][A-Z0-9]*-\d+$/.test(named)) keys.push(named);
  const ticket = tickets.find((t) => t.key === keys[0]);
  const title = ticket ? withoutKey(ticket.summary, ticket.key) : null;
  return { key: keys.join(" · "), title: title && keys.length > 1 ? `${title} + ${keys.length - 1} weitere` : title };
}

// a run without a repo (older hollr) has no board to name its story from
const storyOf = (r: Run) => storyFor(r.slug ?? "", r.issues.map((i) => i.n), r.flow?.ticket ?? r.config.scope);

/** Where each ticket of the run stands, as the Laufplan shows it. */
function kidsOf(r: Run): ChildInfo[] {
  const blind = blindRun(timeline(r));
  const d = projectView(r.slug ?? "");
  return r.issues.map((i) => {
    const issue = d.issues.get(i.n);
    return childStatus(i.n, {
      phase: issue?.state === "closed" ? "merged" : i.phase,
      flow: r.flow,
      blind,
      blocker: issue?.blockedBy.find((b) => b !== i.n && d.open.has(b)) ?? null,
      note: issue?.blockedNotes?.join(" · ") || null,
      reason: i.reason,
    });
  });
}

/** Bar order: done first, then what is at work, then what still waits (the Laufplan's). */
const BAR_RANK: Readonly<Record<ChildStatus, number>> = { merged: 0, ready: 1, review: 2, implementer: 3, failed: 4, empty: 5, blocked: 6, waiting: 6, unknown: 6 };
/** List order: at work on top, merged at the bottom. */
const LIST_RANK: Readonly<Record<ChildStatus, number>> = { implementer: 0, review: 1, ready: 2, failed: 3, empty: 4, blocked: 5, waiting: 5, unknown: 5, merged: 6 };

function kidBar(kids: readonly ChildInfo[]): HTMLElement {
  const merged = kids.filter((k) => k.status === "merged").length;
  return h(
    "span",
    { class: "sc-bar", role: "img", "aria-label": `${merged}/${kids.length} gemergt` },
    ...[...kids].sort((a, b) => BAR_RANK[a.status] - BAR_RANK[b.status]).map((k) => h("span", { class: `seg ${childSegment(k)}` })),
  );
}

const failedRun = (r: Run, stations: Station[]) => r.flow?.outcome === "failed" || r.flow?.outcome === "aborted" || stations.some((s) => s.state === "failed");

const ROLE_FILE: Readonly<Record<LogFile["role"], string>> = { planner: "Planer", merger: "Merge", implementer: "Implementer", reviewer: "Code-Review", other: "" };

function answer(server: string, r: Run): (() => void) | null {
  const pane = r.pane;
  return pane && hasHost() ? () => openSession(server, pane) : null;
}

/** „Ganzes Log ›“ / „Nur Fehler (n) ›“ of the Lauf-Übersicht: the run's log file in this view, its error lines only. */
export function showRunLog(server: string, run: string, path: string | null, errors: boolean): void {
  state.selection = { server, run, n: null, path };
  state.grillSel = null;
  errorsOnly = errors;
  onlyErrorsBtn?.setAttribute("aria-pressed", String(errors));
  hooks.show("runs");
}

function select(server: string, run: string, n: number | null, path: string | null): void {
  state.selection = { server, run, n, path };
  state.grillSel = null;
  root?.classList.add("log-open");
  renderRuns();
}

function setTab(t: Tab): void {
  tab = t;
  renderPane();
  if (t === "log") {
    following = true;
    unseen = 0;
    renderLog(true);
    // the file was chosen while „Ablauf“ showed: load it now, not at the next follow tick
    if (log && !log.text && !log.loading && !log.error) fetchLog(false);
  }
}

// ---- left: machines

function machineSig(s: Server): string {
  return JSON.stringify([
    s,
    state.statuses.get(s.id),
    state.statusErrors.get(s.id),
    state.selection,
    boardTags(),
    visibleProjects().map((p) => [p.slug, !!projectOn(s.id, p.slug), queueOf(p.slug, s.id)?.tracks?.map((t) => t.halt)]),
    [...resuming].filter((k) => k.startsWith(`${s.id}\u0001`)),
    earlierOpen.has(s.id),
    confirming.has(s.id),
    hasHost(),
    // „42 Min.“
    Math.floor(Date.now() / 60_000),
  ]);
}

function machineEl(s: Server): HTMLElement {
  const sig = machineSig(s);
  const hit = machineEls.get(s.id);
  if (hit?.sig === sig) return hit.el;
  const status = state.statuses.get(s.id);
  const err = state.statusErrors.get(s.id);
  const runs = (status?.runs ?? []).filter((r) => shows(r.slug, r.project)).sort((a, b) => Date.parse(b.startedAt ?? "0") - Date.parse(a.startedAt ?? "0"));
  // live runs in track order (Spur 1, Spur 2, then runs without a track), like the Laufplan's columns
  const live = runs.filter((r) => r.status !== "ended").sort((a, b) => (a.track?.id ?? "~").localeCompare(b.track?.id ?? "~", "de", { numeric: true }));
  // a cut-off track stays up top with „▷ Fortsetzen“ instead of under „Frühere Läufe“
  const halts = haltsOn(s.id, runs);
  const earlier = runs.filter((r) => r.status === "ended" && !halts.some((x) => x.run === r));
  const waiting = live.some((r) => r.status === "waiting");
  const st = !s.online
    ? "offline"
    : !status
      ? "loading"
      : waiting
        ? "waiting"
        : live.length
          ? "running"
          : status.lock
            ? "locked"
            : halts.length
              ? "interrupted"
              : "free";
  const cut = `${halts.length} unterbrochen`;
  const stText = {
    offline: "offline",
    loading: err ? "Fehler" : "lädt …",
    waiting: "wartet auf dich",
    running: live.length > 1 ? `${live.length} laufen` : `${live.length} läuft`,
    locked: "gesperrt",
    interrupted: cut,
    free: "frei",
  }[st];
  const body = [
    err ? h("p", { class: "error small" }, err) : null,
    ...halts.map((x) => haltCard(s, x)),
    ...live.flatMap((r) => [runCard(s, r), status?.lock && r.source === "hollr" ? releaseControl(s.id) : null]),
    !live.length && status?.lock ? h("div", { class: "rn-lock" }, h("p", {}, `Sperre: ${String(status.lock.project ?? "?")} – kein laufender Lauf`), releaseControl(s.id)) : null,
    st === "free" ? freeBlock(s) : null,
  ].filter((x): x is HTMLElement => !!x);
  const el = h(
    "li",
    { class: "rn-machine", "data-state": st },
    h(
      "header",
      { class: "rn-machine-head" },
      h("span", { class: "sc-dot", "data-state": st === "running" || st === "waiting" || st === "free" || st === "interrupted" ? st : "" }),
      h("b", { class: "rn-machine-name" }, s.label),
      status && status.machine.host !== s.label ? h("span", { class: "sc-dim rn-host" }, status.machine.host) : null,
      h("span", { class: "sc-grow" }),
      h("span", { class: "sc-state", "data-state": st === "locked" ? "waiting" : st }, halts.length && st !== "interrupted" && s.online ? `${stText} · ${cut}` : stText),
    ),
    body.length ? h("div", { class: "rn-machine-body" }, ...body) : null,
    earlier.length ? earlierEl(s, earlier) : null,
  );
  machineEls.set(s.id, { el, sig });
  return el;
}

/** A live run as the Laufplan's running card: state, story, children bar, roles or „Antworten“. */
function runCard(s: Server, r: Run): HTMLElement {
  const sel = state.selection;
  const on = sel?.server === s.id && sel.run === r.id;
  const waiting = r.status === "waiting";
  const stations = timeline(r);
  const blind = blindRun(stations);
  const kids = kidsOf(r);
  const { key, title } = storyOf(r);
  const merged = kids.filter((k) => k.status === "merged").length;
  const pick = () => select(s.id, r.id, null, null);
  const reply = waiting ? answer(s.id, r) : null;
  return h(
    "article",
    { class: `sc-run rn-run${waiting ? " waiting" : ""}${on ? " on" : ""}`, ...cardAttrs(on, pick) },
    h(
      "span",
      { class: "sc-run-head" },
      h("b", {}, waiting ? "Wartet auf dich" : "Läuft"),
      !waiting && r.track ? h("span", { class: "sc-dim" }, `· Spur ${r.track.id}`) : null,
      !waiting && r.flow?.iteration ? h("span", { class: "sc-dim" }, `· Runde ${r.flow.iteration.n}`) : null,
      r.source === "manual" ? h("span", { class: "sc-dim" }, "· von Hand") : null,
      h(
        "span",
        { class: "sc-run-time" },
        waiting ? `seit ${since(r.agent?.at ?? r.startedAt) || "?"}` : r.startedAt && Date.now() - Date.parse(r.startedAt) >= 60_000 ? since(r.startedAt) : "jetzt",
      ),
    ),
    storyEl(runTag(r), key, title, r.branch || "–"),
    kids.length && !blind ? kidBar(kids) : null,
    waiting ? h("span", { class: "sc-question" }, icon(ICON.message, "sc-ico"), h("span", {}, r.agent?.say || "Der Agent wartet auf deine Antwort.")) : null,
    h(
      "span",
      { class: "sc-run-foot" },
      h("span", { class: "sc-dim sc-grow" }, blind ? `${r.issues.length} Tickets · Stand unbekannt` : kids.length ? `${merged}/${kids.length} gemergt` : "noch keine Tickets"),
      ...(waiting
        ? []
        : workGroups(kids).flatMap((g) =>
            g.numbers.map((n) =>
              h("span", { class: "sc-role", "data-role": g.role, title: `${ROLE_LABEL[g.role]} an #${n}` }, icon(g.role === "implementer" ? ICON.hammer : ICON.search, "sc-ico"), `#${n}`),
            ),
          )),
      h(
        "button",
        {
          class: "btn small",
          title: "Alles über diesen Lauf in einem Fenster",
          onclick: (e: Event) => {
            e.stopPropagation();
            openOverview(s.id, r.id);
          },
        },
        "Übersicht",
      ),
      reply
        ? h(
            "button",
            {
              class: "btn small primary",
              onclick: (e: Event) => {
                e.stopPropagation();
                reply();
              },
            },
            "Antworten",
          )
        : null,
    ),
  );
}

/** A track the machine cut off (drawing „Alle Projekte · Läufe“): what it left open and „▷ Fortsetzen“; its run opens
 *  on the right while the machine still reports it. */
function haltCard(s: Server, halt: Halt): HTMLElement {
  const r = halt.run;
  const sel = state.selection;
  const on = !!r && sel?.server === s.id && sel.run === r.id;
  const kids = r ? kidsOf(r) : [];
  const { key, title } = r ? storyOf(r) : storyFor(halt.slug, halt.order, null);
  // without the run: what is not open any more is merged or closed (the halt counts it so)
  const total = kids.length || halt.order.length;
  const merged = kids.length ? kids.filter((k) => k.status === "merged").length : halt.order.filter((n) => !halt.open.includes(n)).length;
  const bar = r
    ? kids.length && !blindRun(timeline(r))
      ? kidBar(kids)
      : null
    : halt.order.length
      ? h(
          "span",
          { class: "sc-bar", role: "img", "aria-label": `${merged}/${total} gemergt` },
          ...[...halt.order].sort((a, b) => Number(halt.open.includes(a)) - Number(halt.open.includes(b))).map((n) => h("span", { class: `seg ${halt.open.includes(n) ? "queued" : "merged"}` })),
        )
      : null;
  const shown = halt.open.slice(0, 3).map((n) => `#${n}`);
  const more = halt.open.length - shown.length;
  const busyKey = `${s.id}\u0001${halt.slug}\u0001${halt.track}`;
  const entry = state.statuses.get(s.id)?.tracks?.find((x) => x.slug === halt.slug && x.id === halt.track);
  const redraw = () => {
    machineEls.delete(s.id);
    renderRuns();
  };
  return h(
    "article",
    { class: `sc-run rn-run halted${on ? " on" : ""}${r ? "" : " static"}`, ...(r ? cardAttrs(on, () => select(s.id, r.id, null, null)) : {}) },
    h(
      "span",
      { class: "sc-run-head" },
      h("b", {}, "Unterbrochen"),
      h("span", { class: "sc-dim" }, `· Spur ${halt.track}`),
      h("span", { class: "sc-run-time", title: `beendet ${startedText(halt.endedAt)}` }, startedText(halt.endedAt).replace(/^heute, /, "")),
    ),
    storyEl(projectTag(halt.slug), key, title, r?.branch || "–"),
    bar,
    h(
      "span",
      { class: "sc-question rn-halt", title: halt.reason },
      icon(ICON.pause, "sc-ico"),
      h("span", { class: "rn-halt-text" }, ...(halt.open.length ? ["offen: ", h("span", { class: "rn-halt-ns" }, [...shown, more ? `+ ${more}` : ""].filter(Boolean).join(" "))] : [halt.reason])),
    ),
    h(
      "span",
      { class: "sc-run-foot" },
      h("span", { class: "sc-dim sc-grow" }, total ? `${merged}/${total} gemergt` : ""),
      // while its cleanup job lives, the Laufplan's lane shows and steers it
      entry?.cleanup
        ? h("span", { class: "sc-dim", "data-tone": cleanupNote(entry.cleanup).tone }, cleanupNote(entry.cleanup).head)
        : h(
            "button",
            {
              class: "btn small",
              disabled: resuming.has(busyKey) || !s.online,
              title: "Startet die offenen Issues der Spur neu",
              onclick: async (e: Event) => {
                e.stopPropagation();
                resuming.add(busyKey);
                redraw();
                try {
                  await resume(halt.slug, s.id, halt.track);
                } finally {
                  resuming.delete(busyKey);
                  redraw();
                }
              },
            },
            "▷ Fortsetzen",
          ),
      offersCleanup("halted", entry) && s.online
        ? h(
            "button",
            {
              class: "btn small",
              title: "Entfernt, was der Lauf angelegt hat – im Hintergrund",
              onclick: (e: Event) => {
                e.stopPropagation();
                cleanupConfirm(halt.slug, s.id, halt.track, "unterbrochen");
              },
            },
            "Aufräumen",
          )
        : null,
    ),
  );
}

/** „Lauf freigeben“ with an inline confirmation (embedded webviews answer confirm() with „no“ unseen). */
function releaseControl(server: string): HTMLElement {
  const redraw = () => {
    machineEls.delete(server);
    renderRuns();
  };
  if (!confirming.has(server))
    return h(
      "button",
      {
        class: "rn-link",
        onclick: () => {
          confirming.add(server);
          redraw();
        },
      },
      "Lauf freigeben",
    );
  const cancel = () => {
    confirming.delete(server);
    redraw();
  };
  return h(
    "div",
    { class: "rn-confirm", role: "group", "aria-label": "Lauf freigeben bestätigen", onkeydown: (e: Event) => (e as KeyboardEvent).key === "Escape" && cancel() },
    h("p", {}, "Gibt nur die Sperre frei; die Sitzung läuft weiter."),
    h(
      "button",
      {
        class: "btn small",
        onclick: async () => {
          confirming.delete(server);
          try {
            await sc.release(server);
            toast("Sperre freigegeben", "info");
          } catch (err) {
            toast(errorText(err));
          }
          await hooks.reloadStatus();
        },
      },
      "Freigeben",
    ),
    h("button", { class: "btn small ghost", onclick: cancel }, "Abbrechen"),
  );
}

function freeBlock(s: Server): HTMLElement {
  const vis = visibleProjects();
  return h(
    "div",
    { class: "rn-free" },
    h("span", {}, "Hier läuft gerade nichts."),
    vis.some((p) => projectOn(s.id, p.slug))
      ? h("button", { class: "btn ghost small rn-btn", onclick: () => hooks.show("plan"), title: "Im Laufplan einplanen" }, icon(ICON.arrowRight, "rn-ico"), "Einplanen")
      : h("span", { class: "sc-dim" }, vis.length === 1 ? `${vis[0]?.name} hier nicht ausgecheckt` : "Keins der Projekte hier ausgecheckt"),
  );
}

function earlierEl(s: Server, runs: Run[]): HTMLElement {
  const open = earlierOpen.has(s.id);
  const sel = state.selection;
  const id = `rn-earlier-${s.id}`;
  return h(
    "div",
    { class: "rn-earlier" },
    h(
      "button",
      {
        class: "rn-fold",
        "aria-expanded": String(open),
        "aria-controls": id,
        onclick: () => {
          if (open) earlierOpen.delete(s.id);
          else earlierOpen.add(s.id);
          renderRuns();
        },
      },
      icon(open ? ICON.chevDown : ICON.chevRight, "rn-ico"),
      "Frühere Läufe",
      h("span", { class: "rn-count" }, String(runs.length)),
    ),
    open
      ? h(
          "ul",
          { class: "rn-earlier-list", id },
          ...runs.map((r) => {
            const failed = failedRun(r, timeline(r));
            const { key, title } = storyOf(r);
            const done = finishedCount(r);
            return h(
              "li",
              {},
              h(
                "button",
                { class: "rn-earlier-row", "aria-pressed": String(sel?.server === s.id && sel.run === r.id), onclick: () => select(s.id, r.id, null, null) },
                h("span", { class: "rn-outcome", "data-ok": String(!failed), "aria-hidden": "true" }, icon(failed ? ICON.x : ICON.check, "rn-ico")),
                h(
                  "span",
                  { class: "rn-earlier-text" },
                  h("span", { class: "rn-earlier-title" }, key ? h("span", { class: "rn-num" }, key) : null, key ? " " : null, title ?? (r.branch || r.project)),
                  h(
                    "span",
                    { class: "rn-sub" },
                    [failed ? "fehlgeschlagen" : "beendet", ago(r.endedAt ?? r.startedAt), r.pr ? `PR #${r.pr}` : r.issues.length ? `${done}/${r.issues.length} durch` : ""].filter(Boolean).join(" · "),
                  ),
                ),
              ),
            );
          }),
        )
      : null,
  );
}

// ---- left: grills of all machines, folded

function renderGrills(): void {
  const families = familiesBySlug();
  const all = state.servers.flatMap((s) =>
    (state.statuses.get(s.id)?.grills ?? []).flatMap((g) => {
      if (!shows(g.slug, g.project)) return [];
      const v = grillView(g, g.slug ? familyOf({ slug: g.slug, families: families(g.slug) }, g) : undefined);
      return v ? [{ server: s.id, g, v }] : [];
    }),
  );
  if (state.grillSel) grillsOpen = true;
  const sig = JSON.stringify([all, grillsOpen, state.grillSel, boardTags()]);
  if (sig === grillsSig) return;
  grillsSig = sig;
  if (!all.length) {
    fill(grillsEl);
    return;
  }
  const time = (g: Grill) => Date.parse(g.updatedAt ?? g.startedAt ?? "") || 0;
  const sorted = all.sort((a, b) => Number(isLiveGrill(b.g)) - Number(isLiveGrill(a.g)) || time(b.g) - time(a.g));
  fill(
    grillsEl,
    h(
      "section",
      { class: "rn-grills", "aria-label": "Grills" },
      h(
        "button",
        {
          class: "rn-grills-head",
          "aria-expanded": String(grillsOpen),
          "aria-controls": "rn-grill-list",
          onclick: () => {
            grillsOpen = !grillsOpen;
            renderGrills();
          },
        },
        icon(grillsOpen ? ICON.chevDown : ICON.chevRight, "rn-ico"),
        icon(ICON.flame, "rn-ico rn-flame"),
        h("b", {}, "Grills"),
        h("span", { class: "rn-count" }, String(all.length)),
        h("span", { class: "sc-dim rn-grills-sub" }, "alle Maschinen"),
      ),
      grillsOpen
        ? h(
            "ul",
            { class: "rn-grill-list", id: "rn-grill-list" },
            ...sorted.map(({ server, g, v }) => {
              const sel = state.grillSel?.server === server && state.grillSel.id === g.id;
              // the issue's title, else the ticket's; the tag names the project
              const ticket = g.slug && g.key ? state.jiras.get(g.slug)?.tickets.find((t) => t.key === g.key) : undefined;
              const title =
                (g.slug && g.n !== null ? state.boards.get(g.slug)?.issues.find((i) => i.number === g.n)?.title : undefined) ?? (ticket ? withoutKey(ticket.summary, ticket.key) : undefined);
              return h(
                "li",
                {},
                h(
                  "button",
                  {
                    class: `rn-grill-row${isLiveGrill(g) ? "" : " ended"}`,
                    "aria-pressed": String(sel),
                    onclick: () => {
                      state.grillSel = { server, id: g.id };
                      state.selection = null;
                      root?.classList.add("log-open");
                      renderRuns();
                    },
                  },
                  h(
                    "span",
                    { class: "rn-grill-top" },
                    g.slug ? projectTag(g.slug) : null,
                    h("span", { class: "rn-num" }, [g.key, g.n !== null ? `#${g.n}` : null].filter(Boolean).join(" · ")),
                    grillPill(v),
                  ),
                  h("span", { class: "rn-grill-title" }, title ?? (g.slug ? "" : (g.project ?? ""))),
                  grillBar(v),
                  h("span", { class: "sc-dim rn-grill-meta" }, `${modeText(g.mode)} auf ${serverLabel(server)} · ${v.text}`),
                  grillReason(v),
                ),
              );
            }),
          )
        : null,
    ),
  );
}

// ---- right: the selected run

interface Resolved {
  server: string;
  run: Run;
  n: number | null;
  files: LogFile[];
  file: LogFile | null;
}

/** Every log file of the run: the run's own (planner, merger) first, then its tickets', those still written first. */
function runFiles(run: Run): LogFile[] {
  const order = ["planner", "merger", "implementer", "reviewer", "other"];
  const byRole = (a: LogFile, b: LogFile) => order.indexOf(a.role) - order.indexOf(b.role) || a.mtime - b.mtime;
  const own = [...run.logs].sort(byRole);
  const tickets = run.issues.map((i) => [...i.logs].sort(byRole));
  tickets.sort((a, b) => Number(b.some((f) => f.active)) - Number(a.some((f) => f.active)));
  return [...own, ...tickets.flat()];
}

function resolve(): Resolved | null {
  const sel = state.selection;
  if (!sel) return null;
  const run = state.statuses.get(sel.server)?.runs.find((r) => r.id === sel.run);
  if (!run) return null;
  const files = runFiles(run);
  const mine = sel.n === null ? files : files.filter((f) => f.issue === sel.n);
  const file =
    files.find((f) => f.path === sel.path) ?? mine.find((f) => f.active) ?? (sel.n === null ? null : (mine[mine.length - 1] ?? null)) ?? files.find((f) => f.active) ?? files[files.length - 1] ?? null;
  return { server: sel.server, run, n: sel.n, files, file };
}

function renderHead(r: Resolved): void {
  const run = r.run;
  const slug = run.slug ?? "";
  const halt = haltsOn(r.server, shownRuns(r.server)).some((x) => x.run === run);
  const sig = JSON.stringify([r.server, run, halt, hasHost(), state.boards.get(slug)?.etag, state.jiras.get(slug)?.etag, serverLabel(r.server), Math.floor(Date.now() / 60_000)]);
  if (sig === headSig) return;
  headSig = sig;
  const stations = timeline(run);
  const at = currentStation(stations);
  const { key, title } = storyOf(run);
  const where = `${serverLabel(r.server)} · ${run.project}${run.track ? ` · Spur ${run.track.id}` : ""}`;
  const ended = run.status === "ended";
  const failed = ended && failedRun(run, stations);
  const tone = halt ? "waiting" : ended ? (failed ? "failed" : "") : run.status === "waiting" ? "waiting" : "running";
  const badge = ended
    ? `${halt ? "unterbrochen" : failed ? "fehlgeschlagen" : "beendet"}${run.endedAt ? ` · ${ago(run.endedAt)}` : ""}`
    : run.status === "waiting"
      ? `wartet auf dich · ${where}`
      : `läuft auf ${where}`;
  const prUrl = run.pr && run.slug ? `https://github.com/${run.slug}/pull/${run.pr}` : null;
  const lasted = run.startedAt && run.endedAt ? since(run.startedAt, Date.parse(run.endedAt)) : "";
  const when = ended
    ? `lief ${startedText(run.startedAt)}${run.endedAt ? `–${new Date(run.endedAt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : ""}${lasted ? ` (${lasted})` : ""}`
    : `gestartet ${startedText(run.startedAt)}`;
  const reply = answer(r.server, run);
  const session = reply ? h("button", { class: "btn rn-btn", onclick: reply }, icon(ICON.terminal, "rn-ico"), "Sitzung öffnen") : null;
  const waiting = run.status === "waiting";
  fill(
    headEl,
    h(
      "header",
      { class: "rn-head" },
      h(
        "div",
        { class: "rn-head-row" },
        key ? h("span", { class: "sc-key" }, key) : null,
        runTag(run),
        h("span", { class: "sc-badge", "data-tone": tone }, badge),
        h("span", { class: "sc-grow" }),
        // the session may outlive the run (waiting for another PR, follow-ups): reachable while it is open
        waiting ? null : session,
      ),
      h("h2", { class: "rn-title" }, title ?? `${run.project} · ${run.branch || "–"}`),
      h(
        "p",
        { class: "rn-meta" },
        [
          title ? `${run.project} · ${run.branch || "–"}` : "",
          run.config.agentLabel || run.config.agent || "",
          run.config.model ?? "",
          run.config.parallel ? `${run.config.parallel} parallel` : "",
          when,
          run.source === "manual" ? "von Hand gestartet" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        prUrl ? " · " : null,
        prUrl ? h("button", { class: "link rn-pr", onclick: () => openExternal(prUrl) }, `PR #${run.pr}`, icon(ICON.external, "rn-ico")) : null,
      ),
    ),
    waiting
      ? waitBanner(
          `Der Lauf wartet auf deine Antwort${at ? `: ${at.label}` : ""}`,
          `Der Agent steht still, bis du in der Sitzung auf ${serverLabel(r.server)} antwortest.`,
          run.agent?.say?.replace(/\*\*|`/g, "") ?? null,
          reply,
        )
      : null,
  );
  fill(footEl, reply ? h("button", { class: `btn rn-btn${waiting ? " primary" : ""}`, onclick: reply }, icon(ICON.terminal, "rn-ico"), waiting ? "Antworten" : "Sitzung öffnen") : null);
  footEl.hidden = !reply;
  fill(mobileBar, backBtn, h("span", { class: "sc-dim" }, where));
}

function renderTabs(r: Resolved): void {
  const live = r.files.some((f) => f.active);
  const sig = JSON.stringify([tab, live, r.files.length]);
  if (sig === tabsSig) return;
  tabsSig = sig;
  const tabBtn = (t: Tab, ico: string, label: string, dot: boolean) =>
    h(
      "button",
      { class: "rn-tab", role: "tab", "aria-selected": String(tab === t), onclick: () => tab !== t && setTab(t) },
      icon(ico, "rn-ico"),
      label,
      dot ? h("span", { class: "rn-live-dot", title: "wird gerade geschrieben" }) : null,
    );
  fill(tabsEl, tabBtn("ablauf", ICON.list, "Ablauf", false), tabBtn("log", ICON.terminal, "Log", live));
}

const STATION_TEXT: Record<Station["state"], string> = {
  done: "erledigt",
  current: "läuft",
  waiting: "wartet auf dich",
  failed: "fehlgeschlagen",
  skipped: "übersprungen",
  todo: "",
  unknown: "ohne Angabe",
};

function renderAblauf(r: Resolved): void {
  const run = r.run;
  const d = projectView(run.slug ?? "");
  const sig = JSON.stringify([run, r.n, r.files.map((f) => [f.path, f.issue]), state.boards.get(d.slug)?.etag, Math.floor(Date.now() / 60_000)]);
  if (sig === ablaufSig) return;
  ablaufSig = sig;
  const stations = timeline(run);
  const blind = blindRun(stations);
  const ended = run.status === "ended";
  const failed = ended && failedRun(run, stations);
  const kids = kidsOf(run);
  const merged = kids.filter((k) => k.status === "merged").length;
  const openBlockers = (n: number) => d.issues.get(n)?.blockedBy.filter((b) => b !== n && d.open.has(b)) ?? [];
  const roles = workGroups(kids);
  const doing = !ended ? [rolesText(roles, " an "), run.agent?.doing].filter(Boolean).join(" – ") : "";
  const say = !ended && run.status !== "waiting" && run.agent?.say ? run.agent.say.replace(/\*\*|`/g, "") : null;
  const now = h(
    "section",
    { class: "rn-now", "data-tone": failed ? "failed" : "" },
    h("h3", {}, ended ? "So ist der Lauf verlaufen" : "Was passiert gerade"),
    h("p", { class: "rn-now-text" }, clearText(run, stations, openBlockers)),
    doing ? h("p", { class: "rn-doing" }, icon(ICON.terminal, "rn-ico"), h("span", {}, h("b", {}, "Gerade: "), doing)) : null,
    say
      ? h(
          "div",
          { class: "rn-say" },
          h("span", { class: "rn-sub" }, `Zuletzt geschrieben${run.agent?.at ? ` · ${ago(run.agent.at)}` : ""}`),
          h("p", {}, say),
        )
      : null,
  );
  const rows: StepRow[] = stations.map((s) => {
    const hot = s.state === "current" || s.state === "waiting";
    const loop = s.id === "schleife";
    return {
      label: s.label,
      state: s.state,
      stateText: STATION_TEXT[s.state],
      detail: hot ? s.detail : s.state === "failed" ? s.reason : loop && ended && run.issues.length ? tally(run) : null,
      extra:
        loop && hot && kids.length && !blind
          ? h(
              "span",
              { class: "rn-loop" },
              kidBar(kids),
              h("span", { class: "rn-sub" }, [loopPosition(run), `${merged} gemergt`, run.flow?.iteration ? `Runde ${run.flow.iteration.n}` : ""].filter(Boolean).join(" · ")),
            )
          : null,
    };
  });
  const sel = state.selection;
  const storyKey = storyOf(run).key;
  const withLog = new Set(r.files.map((f) => f.issue));
  const tickets = h(
    "section",
    { class: "rn-tickets", "aria-label": "Tickets" },
    h("h3", { class: "rn-cap" }, "Tickets", run.slug ? h("span", { class: "rn-cap-note" }, ` · ${run.slug}`) : null),
    kids.length
      ? h(
          "ul",
          { class: "rn-kids" },
          ...[...kids]
            .sort((a, b) => LIST_RANK[a.status] - LIST_RANK[b.status])
            .map((k) => {
              const label = `${childLabel(k)}${k.since ? ` · ${since(k.since)}` : ""}`;
              return h(
                "li",
                {},
                h(
                  "button",
                  {
                    class: "rn-kid",
                    "data-status": k.status,
                    "aria-pressed": String(sel?.n === k.n),
                    title: withLog.has(k.n) ? `Log von #${k.n} öffnen` : `#${k.n} hat noch kein Log`,
                    onclick: () => {
                      if (sel) select(sel.server, sel.run, k.n, null);
                      setTab("log");
                    },
                  },
                  h("span", { class: "rn-num" }, `#${k.n}`),
                  h("span", { class: "rn-kid-title" }, withoutKey(run.issues.find((i) => i.n === k.n)?.title ?? d?.issues.get(k.n)?.title ?? "", storyKey)),
                  h(
                    "span",
                    { class: "sc-kid-pill", "data-status": k.status },
                    isWorking(k) ? icon(k.status === "implementer" ? ICON.hammer : ICON.search, "sc-ico") : null,
                    k.status === "merged" ? "✓ gemergt" : label,
                  ),
                  k.reason && k.status !== "merged" ? h("span", { class: "rn-kid-reason" }, k.reason) : null,
                ),
              );
            }),
        )
      : h("p", { class: "sc-dim" }, "Dieser Lauf meldet keine Tickets."),
    kids.length ? h("p", { class: "rn-hint" }, "Klick öffnet das Log des Tickets") : null,
  );
  fill(ablaufEl, now, h("div", { class: "rn-grid" }, stepList("Schritte", rows), tickets));
}

// ---- log

const atBottom = () => pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;

function toEnd(): void {
  following = true;
  unseen = 0;
  pre.scrollTop = pre.scrollHeight;
  syncFollow();
}

function syncFollow(): void {
  const live = !!resolve()?.file?.active;
  const st = !live ? "done" : following ? "live" : "paused";
  followEl.dataset.state = st;
  const text = { done: "abgeschlossen", live: "folgt live", paused: "Folgen pausiert" }[st];
  if (followEl.textContent !== text) followEl.textContent = text;
  jumpBtn.hidden = following || !log?.text;
  fill(jumpBtn, icon(ICON.arrowDown, "rn-ico"), unseen ? `${unseen} neue ${unseen === 1 ? "Zeile" : "Zeilen"} · folgen` : "Zum Ende · folgen");
}

function visibleLines(): string[] {
  const lines = (log?.text ?? "").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const q = search.trim().toLocaleLowerCase("de");
  return lines.filter((l) => (!errorsOnly || isErrorLine(l)) && (!q || l.toLocaleLowerCase("de").includes(q)));
}

/** One log line: a block, tinted by what it says, with search hits marked. */
function lineEl(line: string, re: RegExp | null): HTMLElement {
  const cls = OK_MARK.test(line) ? "ok" : ERROR_LINE.test(line) ? "err" : CMD_LINE.test(line) ? "cmd" : OK_LINE.test(line) ? "ok" : HEAD_LINE.test(line) ? "head" : "";
  const el = h("span", { class: cls ? `ln ln-${cls}` : "ln" });
  if (!re) el.textContent = line || " ";
  else {
    let last = 0;
    for (const m of line.matchAll(re)) {
      el.append(line.slice(last, m.index), h("mark", {}, m[0]));
      last = (m.index ?? 0) + m[0].length;
    }
    el.append(line.slice(last) || (last ? "" : " "));
  }
  return el;
}

/** Appends `log.text` from `plain.done` on: complete lines as they are, the unfinished last one replaced each time. */
function appendFrom(text: string): number {
  if (!plain) return 0;
  plain.partial?.remove();
  plain.partial = null;
  const rest = text.slice(plain.done);
  const cut = rest.lastIndexOf("\n");
  const lines = cut < 0 ? [] : rest.slice(0, cut).split("\n");
  const frag = document.createDocumentFragment();
  for (const l of lines) frag.append(lineEl(l, null));
  const tail = rest.slice(cut + 1);
  if (tail) {
    plain.partial = lineEl(tail, null);
    frag.append(plain.partial);
  }
  pre.append(frag);
  plain.done += cut + 1;
  return lines.length;
}

function renderLog(force = false): void {
  const bottom = following || atBottom();
  const sig = `${log?.path}|${log?.text.length}|${log?.error}|${log?.loading}|${errorsOnly}|${search}`;
  if (!force && sig === shownSig) {
    syncFollow();
    return;
  }
  shownSig = sig;
  info.textContent = "";
  if (!log) {
    plain = null;
    fill(pre, h("span", { class: "rn-log-note" }, "Für diese Auswahl gibt es noch kein Log."));
    syncFollow();
    return;
  }
  if (log.error) {
    plain = null;
    fill(pre, h("span", { class: "rn-log-note error" }, log.error));
    syncFollow();
    return;
  }
  if (!log.text && log.loading) {
    plain = null;
    fill(pre, h("span", { class: "rn-log-note" }, "Lädt …"));
    return;
  }
  const q = search.trim();
  let added = 0;
  if (!q && !errorsOnly) {
    // following: only the new tail goes into the DOM, not the whole (up to 2 MB) text again
    if (force || plain?.path !== log.path || log.text.length < plain.done) {
      pre.replaceChildren();
      plain = { path: log.path, done: 0, partial: null };
      appendFrom(log.text);
    } else added = appendFrom(log.text);
    const total = plain.done ? log.text.slice(0, plain.done).split("\n").length - 1 + (plain.partial ? 1 : 0) : plain.partial ? 1 : 0;
    info.textContent = `${total.toLocaleString("de-DE")} Zeilen`;
  } else {
    plain = null;
    const lines = visibleLines();
    // the newest 3000 matching lines are plenty
    const re = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi") : null;
    const frag = document.createDocumentFragment();
    for (const line of lines.slice(-3000)) frag.append(lineEl(line, re));
    pre.replaceChildren(frag);
    if (!lines.length) pre.append(h("span", { class: "rn-log-note" }, errorsOnly && !q ? "Keine Fehlerzeilen." : "Keine Treffer."));
    info.textContent = `${lines.length.toLocaleString("de-DE")} ${q ? "Treffer" : "Fehlerzeilen"}`;
  }
  if (bottom || force) {
    pre.scrollTop = pre.scrollHeight;
    following = true;
    unseen = 0;
  } else unseen += added;
  syncFollow();
}

async function fetchLog(follow: boolean): Promise<void> {
  const cur = log;
  if (!cur || cur.loading) return;
  cur.loading = true;
  try {
    const chunk = await sc.log(cur.server, cur.path, follow ? cur.offset : undefined);
    if (log !== cur) return;
    // truncated or rotated: start over from the tail
    if (follow && chunk.size < cur.offset) {
      cur.offset = 0;
      cur.text = "";
      cur.loading = false;
      return fetchLog(false);
    }
    cur.text = follow ? cur.text + chunk.text : chunk.text;
    if (cur.text.length > MAX_TEXT) {
      cur.text = cur.text.slice(cur.text.indexOf("\n", cur.text.length - MAX_TEXT) + 1);
      plain = null;
    }
    cur.offset = chunk.offset;
    cur.error = null;
  } catch (err) {
    if (log === cur) cur.error = errorText(err);
  } finally {
    cur.loading = false;
  }
  if (log === cur && tab === "log") renderLog(plain === null);
}

/** Called every 1.5 s by app.ts while the Läufe view is visible: follow the shown log. */
export function followLog(): void {
  const r = resolve();
  if (tab !== "log" || !log || !r?.file || r.file.path !== log.path || log.error) return;
  if (!log.text && !log.loading) fetchLog(false);
  else if (r.file.active || r.file.size > log.offset) fetchLog(true);
}

function renderLogPart(r: Resolved): void {
  const sel = state.selection;
  reconcile(
    filesEl,
    r.files.map((f) =>
      h(
        "button",
        {
          class: "rn-file",
          role: "tab",
          "aria-selected": String(f.path === r.file?.path),
          title: f.name,
          onclick: () => sel && f.path !== r.file?.path && select(sel.server, sel.run, f.issue, f.path),
        },
        `${f.issue !== null ? `#${f.issue} ` : ""}${ROLE_FILE[f.role] || f.name}`,
        f.active ? h("span", { class: "rn-live-dot", title: "wird gerade geschrieben" }) : null,
      ),
    ),
  );
  if (!r.file) {
    if (log) {
      log = null;
      if (tab === "log") renderLog(true);
    } else if (tab === "log" && shownSig !== "undefined|undefined|undefined|undefined|false|") renderLog();
    return;
  }
  if (log?.path !== r.file.path || log.server !== r.server) {
    log = { server: r.server, path: r.file.path, text: "", offset: 0, loading: false, error: null };
    plain = null;
    following = true;
    unseen = 0;
    if (tab === "log") {
      renderLog(true);
      fetchLog(false);
    }
  } else if (tab === "log") syncFollow();
}

// ---- right: grill or nothing selected

/** Right side: the selected grill instead of a run (same pane, so phones open it full screen the same way). */
function renderGrillPane(): boolean {
  const sel = state.grillSel;
  grillPane.hidden = !sel;
  if (!sel) return false;
  const g = state.statuses.get(sel.server)?.grills?.find((x) => x.id === sel.id);
  const family = g?.slug ? familyOf({ slug: g.slug, families: familiesBySlug()(g.slug) }, g) : undefined;
  const sig = JSON.stringify([sel, g, family, g?.slug ? state.boards.get(g.slug)?.etag : null, hasHost(), Math.floor(Date.now() / 60_000)]);
  if (sig !== grillPaneSig) {
    grillPaneSig = sig;
    grillLog(grillPane, sel.server, g, family, () => root?.classList.remove("log-open"));
  }
  return true;
}

/** The machine's runs the chips show. */
const shownRuns = (server: string) => (state.statuses.get(server)?.runs ?? []).filter((r) => shows(r.slug, r.project));

function renderEmpty(): void {
  const live = state.servers.some((s) => shownRuns(s.id).some((r) => r.status !== "ended"));
  const free = state.servers.filter(
    (s) => s.online && visibleProjects().some((p) => projectOn(s.id, p.slug)) && !state.statuses.get(s.id)?.lock && !state.statuses.get(s.id)?.runs.some((r) => r.status !== "ended"),
  );
  const earlier = state.servers.some((s) => shownRuns(s.id).some((r) => r.status === "ended"));
  const sig = JSON.stringify([live, earlier, free.map((s) => [s.id, s.label])]);
  if (sig === emptySig) return;
  emptySig = sig;
  const names = free.map((s) => s.label).join(", ").replace(/, ([^,]*)$/, " und $1");
  fill(
    emptyPane,
    h("span", { class: "rn-empty-icon", "aria-hidden": "true" }, icon(ICON.server, "rn-ico")),
    h("h2", {}, live ? "Kein Lauf gewählt" : "Gerade läuft nichts"),
    h(
      "p",
      {},
      live
        ? "Wähle links einen Lauf, um zu sehen, was gerade passiert."
        : `Zieh im Laufplan eine Story auf eine Maschine${free.length ? ` – frei ${free.length === 1 ? "ist" : "sind"} ${names}` : ""}.${earlier ? " Frühere Läufe findest du links unter jeder Maschine." : ""}`,
    ),
    live ? null : h("button", { class: "btn primary rn-btn", onclick: () => hooks.show("plan") }, icon(ICON.arrowRight, "rn-ico"), "Zum Laufplan"),
  );
}

/** Nothing chosen yet: the first live run (the design opens on it); phones stay on the list. */
function autoSelect(): void {
  if (state.selection || state.grillSel) return;
  for (const s of state.servers) {
    const r = shownRuns(s.id).find((x) => x.status !== "ended");
    if (!r) continue;
    state.selection = { server: s.id, run: r.id, n: null, path: null };
    lastSel = JSON.stringify(state.selection);
    return;
  }
}

function renderPane(): void {
  const showGrill = renderGrillPane();
  const r = showGrill ? null : resolve();
  runPane.hidden = !r;
  emptyPane.hidden = showGrill || !!r;
  if (!r) {
    if (!showGrill) renderEmpty();
    if (log) log = null;
    return;
  }
  renderHead(r);
  renderTabs(r);
  ablaufEl.hidden = tab !== "ablauf";
  termEl.hidden = tab !== "log";
  if (tab === "ablauf") renderAblauf(r);
  renderLogPart(r);
}

export function renderRuns(): void {
  if (!root) return;
  shows = chipFilter();
  const vis = visibleProjects();
  fill(barSub, vis.length === projects().length ? "alle Maschinen und Projekte" : `alle Maschinen · ${vis.map((p) => p.name).join(", ")}`);
  // a run the machine no longer reports or the chips hide: drop it, the first live run (if any) takes its place
  const sel = state.selection;
  if (sel && state.statuses.get(sel.server) && !shownRuns(sel.server).some((r) => r.id === sel.run)) state.selection = null;
  const gs = state.grillSel;
  const grill = gs && state.statuses.get(gs.server)?.grills?.find((g) => g.id === gs.id);
  if (grill && !shows(grill.slug, grill.project)) state.grillSel = null;
  autoSelect();
  // machines with a live run first, then this one, offline ones last
  const liveOn = (s: Server) => shownRuns(s.id).some((r) => r.status !== "ended");
  const servers = [...state.servers].sort(
    (a, b) => Number(b.online) - Number(a.online) || Number(liveOn(b)) - Number(liveOn(a)) || Number(b.self) - Number(a.self) || a.label.localeCompare(b.label, "de"),
  );
  reconcile(machinesEl, servers.length ? servers.map(machineEl) : [h("p", { class: "sc-dim rn-searching" }, "Rechner werden gesucht …")]);
  renderGrills();
  // a new selection (a run card, a ticket, „Logs“ in the Laufplan) opens the detail full screen on phones; a ticket
  // or a chosen log file opens the Log tab, a run its Ablauf
  const selKey = JSON.stringify(state.selection);
  if (selKey !== lastSel) {
    const sel = state.selection;
    if (sel) {
      root.classList.add("log-open");
      tab = sel.path || sel.n !== null ? "log" : "ablauf";
      following = true;
      unseen = 0;
    }
  }
  lastSel = selKey;
  renderPane();
}
