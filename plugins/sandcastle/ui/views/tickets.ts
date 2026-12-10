/**
 * „Tickets“: the JIRA tickets of every visible project as cards in the same six columns (Backlog · Zu grillen ·
 * Ausgewählt · In Arbeit · Testing · Fertig – each project maps them to its own statuses), the project tag after
 * the key. A card says where the Laufplan has the ticket. Dragging onto a column moves the ticket to its project's
 * status for that column; a column the project has no status for is no target for the card. Built once, updated in
 * place per poll.
 */
import { transitionTicket } from "../actions";
import { openExternal } from "../api";
import { type ProjectView, projectView } from "../derive";
import { dragging, enableDrag } from "../drag";
import { fill, h, icon, isNarrow, reconcile } from "../dom";
import { type GrillView, grillView } from "../grill";
import { isStarting } from "../grillqueue";
import { ICON } from "../icons";
import { isBusy, since } from "../model";
import { compileTerms } from "../query";
import { type StoryPlace, storyPlaces } from "../plan";
import { hooks, prefGet, prefSet, serverLabel, state, visibleProjects } from "../state";
import { buildLine, compileTickets, dropStatus, memberPhase, statusText, UNIFIED, type UnifiedColumn, UNIFIED_NAMES, unifiedColumn } from "../tickets";
import type { JiraBoardData, JiraStatus, JiraTicket, Phase, Project } from "../types";
import { filterTerms } from "./filterbar";
import { cardGrill } from "./grilling";
import { longPress, menuRow, popover } from "./menu";
import { type CardHead, cardOf, type TicketCardInfo, ticketCardEl } from "./ticketcard";
import { openTicketSide } from "./ticketside";

interface ColumnEls {
  el: HTMLElement;
  count: HTMLElement;
  list: HTMLElement;
  fold: HTMLButtonElement;
}

/** A visible project whose tickets are loaded. */
interface Board {
  d: ProjectView;
  jira: JiraBoardData;
}

const colEls = new Map<UnifiedColumn, ColumnEls>();
let root: HTMLElement | null = null;
let columnsEl: HTMLElement;
let segsEl: HTMLElement;
let noticeEl: HTMLElement;
let staleEl: HTMLElement;
let seg = "";
let visible = { keys: [] as (string | null)[], count: 0 };
/** keys and count of the visible cards (the JIRA link button) */
export const ticketsVisible = () => visible;
let shownCount = { shown: 0, total: 0 };
/** „22 Tickets“, „4 von 22 Tickets“ for the quick filter row */
export const ticketsCountText = () =>
  shownCount.shown === shownCount.total ? `${shownCount.total} Tickets` : `${shownCount.shown} von ${shownCount.total} Tickets`;

/** Lucide chevrons-right-left (fold) and chevrons-left-right (unfold). */
const FOLD = '<path d="m20 17-5-5 5-5"/><path d="m4 17 5-5-5-5"/>';
const UNFOLD = '<path d="m9 7-5 5 5 5"/><path d="m15 7 5 5-5 5"/>';
/** Lucide panel-right: the details panel */
const PANEL = '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>';

/** The dot of a column: hollow (not started), orange (to grill), blue (in work), green (done). */
const COLUMN_CAT: Readonly<Record<UnifiedColumn, string>> = {
  backlog: "new",
  grill: "new",
  selected: "new",
  progress: "indeterminate",
  testing: "indeterminate",
  done: "done",
};

export function ticketsView(): HTMLElement {
  if (root) return root;
  seg = prefGet<string>("tseg") ?? "";
  segsEl = h("div", { class: "segs", role: "tablist", "aria-label": "Spalte" });
  columnsEl = h("div", { class: "columns tcolumns" });
  noticeEl = h("div", { class: "notice-host", hidden: true });
  staleEl = h("div", { class: "stale", hidden: true });
  root = h("div", { class: "board tboard" }, staleEl, noticeEl, segsEl, columnsEl);
  columnsEl.addEventListener("click", (e) => {
    const t = e.target as Element;
    const link = t.closest<HTMLElement>("[data-url]");
    if (link) {
      e.preventDefault();
      openExternal(link.dataset.url ?? "");
      return;
    }
    const card = t.closest<HTMLElement>("[data-card]");
    if (card) open(card.dataset.card ?? "");
  });
  columnsEl.addEventListener("keydown", (e) => {
    const target = e.target as Element;
    const card = target.closest<HTMLElement>("[data-card]");
    // Enter on a PR link is its click
    if (card && e.key === "Enter" && !target.closest("[data-url]")) open(card.dataset.card ?? "");
  });
  enableDrag(root, { canDrag: (id) => !isNarrow() && dropHints(id), ordered: () => false, onDrop: (id, to) => onDrop(id, to as UnifiedColumn), scroller: columnsEl });
  longPress(columnsEl, cardMenu);
  matchMedia("(max-width: 699px)").addEventListener("change", () => renderTickets());
  return root;
}

const open = (id: string) => {
  const { slug, key } = cardOf(id);
  openTicketSide(slug, key);
};

/** The ticket behind a card and what its project calls each column. */
function ticketOf(id: string): { slug: string; t: JiraTicket; project: { states: Project["jira"]["states"]; statuses: JiraStatus[] }; name: string } | null {
  const { slug, key } = cardOf(id);
  const jira = state.jiras.get(slug);
  const p = projectView(slug).project;
  const t = jira?.tickets.find((x) => x.key === key);
  return t && jira && p ? { slug, t, project: { states: p.jira.states, statuses: jira.statuses }, name: p.name } : null;
}

/**
 * Pressed on a card (a drag may follow): every column says what a drop of this card does there; a column its project
 * has no status for is marked as no target. Always lets the drag start.
 */
function dropHints(id: string): boolean {
  const x = ticketOf(id);
  if (!x) return true;
  const here = unifiedColumn(x.t, x.project.states);
  for (const c of UNIFIED) {
    const els = colEls.get(c);
    if (!els) continue;
    const status = dropStatus(c, x.t, x.project);
    els.el.classList.toggle("no-drop", !status && c !== here);
    els.list.dataset.drop = status ? `Status wird „${statusText(status)}“` : `${x.name} hat dafür keinen Status`;
  }
  return true;
}

function onDrop(id: string, to: UnifiedColumn): void {
  const x = ticketOf(id);
  const status = x && dropStatus(to, x.t, x.project);
  if (x && status) transitionTicket(x.slug, x.t.key, status);
}

/** Long press / right click: details, then every other column with the status it means in the ticket's project. */
function cardMenu(id: string): void {
  const x = ticketOf(id);
  if (!x) return;
  const { slug, t } = x;
  const here = unifiedColumn(t, x.project.states);
  let close = () => {};
  const run = (fn: () => unknown) => () => {
    close();
    fn();
  };
  const body = h(
    "div",
    { class: "sc-menu" },
    menuRow(PANEL, "Details öffnen", { run: run(() => openTicketSide(slug, t.key)) }),
    h("hr"),
    h("span", { class: "sc-set-label tc-menu-cap" }, "Status ändern"),
    ...UNIFIED.map((c) => {
      if (c === here) return menuRow(ICON.check, UNIFIED_NAMES[c], { right: "hier", disabled: true });
      const status = dropStatus(c, t, x.project);
      return menuRow(ICON.arrowRight, UNIFIED_NAMES[c], {
        right: status ? statusText(status) : "kein Status",
        disabled: !status,
        run: status ? run(() => transitionTicket(slug, t.key, status)) : undefined,
      });
    }),
  );
  const title = isNarrow() ? h("header", { class: "sc-pop-title" }, h("b", {}, t.key), h("span", { class: "sc-dim" }, t.summary)) : undefined;
  close = popover(columnsEl.querySelector(`[data-card="${CSS.escape(id)}"]`), body, { title });
}

/** Columns folded to a thin rail (e.g. Done); the cards inside aren't rendered while folded. Older entries (a
 *  project's own status columns) match none of the six and are ignored. */
const hiddenCols = (): string[] => {
  const stored = prefGet<string[] | Record<string, string[]>>("hiddenCols");
  return Array.isArray(stored) ? stored : [];
};

function toggleColumn(key: UnifiedColumn): void {
  const cur = hiddenCols();
  prefSet("hiddenCols", cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]);
  renderTickets();
}

function columnEl(c: UnifiedColumn): ColumnEls {
  let el = colEls.get(c);
  if (!el) {
    const count = h("span", { class: "count" });
    const list = h("div", { class: "list", "data-list": true });
    const fold = h("button", { class: "col-fold", onclick: (e: Event) => { e.stopPropagation(); toggleColumn(c); } });
    const dot = h("span", { class: "col-dot", "aria-hidden": "true" });
    const header = h("header", { onclick: () => { if (hiddenCols().includes(c)) toggleColumn(c); } }, dot, h("span", { class: "col-name" }, UNIFIED_NAMES[c]), count, fold);
    const section = h("section", { class: `column tcol-${c} cat-${COLUMN_CAT[c]}`, "data-column": c }, header, list);
    el = { el: section, count, list, fold };
    colEls.set(c, el);
  }
  return el;
}

const PHASE_RANK: Phase[] = ["reviewing", "building", "failed", "no-commits", "planned", "merged", "queued"];

/**
 * What a card shows of the ticket's GitHub family and the Laufplan: the head (a waiting or failed run, building,
 * a live grill), the children or grill bar, the foot, the place in a track.
 */
function cardInfo(d: ProjectView, t: JiraTicket, places: Map<string, StoryPlace>): TicketCardInfo {
  const f = t.family;
  const pr = t.prs[0] ?? null;
  const live = f.children.flatMap((c) => {
    const tr = d.runs.get(c.n);
    return tr && tr.run.status !== "ended" ? [{ n: c.n, tr }] : [];
  });
  const children = f.children.map((c) => ({ n: c.n, seg: memberPhase(c, live.find((x) => x.n === c.n)?.tr.issue.phase) }));
  const phase = PHASE_RANK.find((p) => live.some((x) => x.tr.issue.phase === p));
  const busy = live.some((x) => isBusy(x.tr.issue.phase));
  const place = t.category === "done" ? undefined : places.get(t.key);
  const build = buildLine({ story: f.story?.n ?? null, children, run: null, grill: null, pr });
  const merged = children.filter((c) => c.seg === "merged").length;
  const run = live.find((x) => x.tr.run.status === "waiting")?.tr ?? live[0]?.tr;
  const machine = run ? serverLabel(run.server) : "";
  const failed = live.find((x) => x.tr.issue.phase === "failed" || x.tr.issue.phase === "no-commits");
  let head: CardHead | undefined;
  let note: string | null = null;
  let grill: GrillView | undefined;
  if (run?.run.status === "waiting") {
    head = { tone: "wait", icon: ICON.message, label: "Wartet auf dich", right: since(run.run.agent?.at ?? run.run.startedAt) };
    note = run.run.agent?.say ?? null;
  } else if (failed) head = { tone: "bad", icon: ICON.x, label: "Fehlgeschlagen", right: `#${failed.n}` };
  else if (busy || place?.started) head = { tone: "work", icon: ICON.hammer, label: busy ? "Wird gebaut" : "Läuft", right: run ? since(run.run.startedAt) : "" };
  const g = f.grill ? cardGrill(d, f.grill.n, t.category !== "done") : undefined;
  if (!head && f.grill && g && g.tone !== "done") {
    const tg = d.grills.get(f.grill.n);
    const v = grillView(tg?.grill ?? null, f);
    const at = tg ? serverLabel(tg.server) : "";
    if (isStarting(d.slug, f.grill.n)) head = { tone: "work", icon: ICON.flame, label: "Grill startet …", right: at };
    else if (v) {
      head = { tone: v.status === "waiting" ? "wait" : "work", icon: ICON.flame, label: v.status === "waiting" ? "Wartet auf dich" : v.status === "idle" ? "Grill pausiert" : "Wird gegrillt", right: at };
      note = v.reason;
      grill = v;
    }
  }
  const ready = !!f.story && !place && !live.length && t.category !== "done" && children.some((c) => c.seg !== "merged");
  const foot = grill?.text || [
    children.length && (head || !place || merged) ? `${merged}/${children.length} gemergt` : "",
    machine,
    ready ? "bereit" : "",
  ].filter(Boolean).join(" · ");
  const building = live.find((x) => x.tr.issue.phase === "building");
  const track = place?.track;
  const tracks = track ? (d.plan.find((m) => m.tracks.includes(track))?.tracks.length ?? 1) : 1;
  return {
    slug: d.slug,
    t,
    build,
    head,
    grill,
    note,
    foot,
    role: phase === "reviewing" ? { text: "🔍 Review", review: true } : building ? { text: `🔨 #${building.n}`, review: false } : undefined,
    grilled: g?.tone === "done",
    place: place && !busy ? { pos: place.pos, text: `${place.started ? "läuft" : "eingeplant"} auf ${place.track.server.label}${tracks > 1 ? ` · Spur ${place.track.index}` : ""}`, started: place.started } : undefined,
    busy,
  };
}

function notice(title: string, text: string, actions: HTMLElement[]): HTMLElement {
  return h("div", { class: "notice" }, h("b", {}, title), h("p", { class: "notice-text" }, text), actions.length ? h("div", { class: "btn-row" }, ...actions) : null);
}

/** Each project's lists one after another, round by round: every project's first tickets (JIRA rank) stand on top. */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i] as T);
  return out;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("de-DE", { timeStyle: "short" });

export function renderTickets(): void {
  if (!root || dragging()) return;
  const views = visibleProjects().map((p) => projectView(p.slug));
  const withKey = views.filter((d) => d.project?.jira.projectKey);
  const boards: Board[] = withKey.flatMap((d) => {
    const jira = state.jiras.get(d.slug);
    return jira ? [{ d, jira }] : [];
  });
  visible = { keys: [], count: 0 };
  const toPlan = () => h("button", { class: "btn", onclick: () => hooks.show("plan") }, "Zum Laufplan");
  let note: HTMLElement | null = null;
  if (state.jiraMissing)
    note = notice(
      "Kein JIRA-Zugang hinterlegt",
      "JIRA-Zugang in Hollr › Einstellungen › Integrationen eintragen. Dann erscheinen die Tickets deiner Projekte hier.",
      [toPlan()],
    );
  else if (views.length && !withKey.length)
    note = notice(
      "Kein JIRA-Projekt eingerichtet",
      views.length === 1
        ? `Projekt ${views[0]?.project?.name ?? views[0]?.slug} nennt keinen JIRA-Projektschlüssel (.lul-workr.json › jira.projectKey).`
        : "Keins der gezeigten Projekte nennt einen JIRA-Projektschlüssel (.lul-workr.json › jira.projectKey).",
      [toPlan()],
    );
  else if (!boards.length && withKey.length && withKey.every((d) => state.jiraErrors.has(d.slug)))
    note = notice("JIRA nicht erreichbar", [...new Set(withKey.map((d) => state.jiraErrors.get(d.slug) ?? ""))].join(" · "), [toPlan()]);
  const sig = note?.textContent ?? "";
  if (noticeEl.dataset.sig !== sig) {
    noticeEl.dataset.sig = sig;
    fill(noticeEl, note);
  }
  noticeEl.hidden = !note;
  if (note || !boards.length) {
    columnsEl.hidden = true;
    segsEl.hidden = true;
    staleEl.hidden = true;
    if (!note) {
      noticeEl.hidden = false;
      fill(noticeEl, h("p", { class: "tc-loading" }, "Tickets laden …"));
      noticeEl.dataset.sig = "loading";
    }
    return;
  }
  columnsEl.hidden = false;

  // per project: its filter (live phases of its own runs) and its tickets per column, in JIRA rank
  const terms = filterTerms();
  const perCol = new Map<UnifiedColumn, { d: ProjectView; t: JiraTicket }[][]>(UNIFIED.map((c) => [c, []]));
  const places = new Map<string, Map<string, StoryPlace>>();
  let shown = 0;
  let total = 0;
  for (const { d, jira } of boards) {
    const states = d.project?.jira.states ?? { selected: null, inProgress: null, testing: null, done: null };
    // sc: asks every machine's live runs, not only the plugin's own machine
    const livePhase = (n: number) => {
      const tr = d.runs.get(n);
      return tr && tr.run.status !== "ended" ? tr.issue.phase : undefined;
    };
    const test = compileTerms(terms, (tokens) => compileTickets(tokens, livePhase));
    const own = new Map<UnifiedColumn, { d: ProjectView; t: JiraTicket }[]>(UNIFIED.map((c) => [c, []]));
    for (const t of jira.tickets) {
      if (!test(t)) continue;
      shown++;
      own.get(unifiedColumn(t, states))?.push({ d, t });
    }
    total += jira.tickets.length;
    for (const c of UNIFIED) perCol.get(c)?.push(own.get(c) ?? []);
    places.set(d.slug, storyPlaces(d.plan));
  }
  const counts = new Map<UnifiedColumn, number>();
  const narrow = isNarrow();
  const folded = new Set(narrow ? [] : hiddenCols());
  for (const c of UNIFIED) {
    const els = columnEl(c);
    const isFolded = folded.has(c);
    const name = UNIFIED_NAMES[c];
    els.el.classList.remove("no-drop");
    if (els.el.classList.contains("col-folded") !== isFolded || !els.fold.firstChild) {
      els.el.classList.toggle("col-folded", isFolded);
      els.el.querySelector("header")?.setAttribute("title", isFolded ? `${name} – klicken zum Aufklappen` : "");
      fill(els.fold, icon(isFolded ? UNFOLD : FOLD, "tc-ico"));
      els.fold.title = isFolded ? "Spalte aufklappen" : "Spalte einklappen";
      els.fold.setAttribute("aria-label", `${name} ${isFolded ? "aufklappen" : "einklappen"}`);
    }
    const lists = perCol.get(c) ?? [];
    const list = c === "done" ? lists.flat().sort((a, b) => Date.parse(b.t.updated) - Date.parse(a.t.updated)) : interleave(lists);
    counts.set(c, list.length);
    if (isFolded) {
      // folded: count only, no cards (a dropped card still lands here via the section's data-column)
      reconcile(els.list, []);
      continue;
    }
    for (const x of list) visible.keys.push(x.t.key);
    reconcile(
      els.list,
      list.length
        ? list.map((x) => ticketCardEl(cardInfo(x.d, x.t, places.get(x.d.slug) ?? new Map())))
        : [h("div", { class: "tc-empty" }, h("span", {}, "Keine Tickets"), h("span", { class: "tc-empty-sub" }, "Hierher ziehen setzt den Status"))],
    );
  }
  visible.count = visible.keys.length;
  for (const c of UNIFIED) columnEl(c).count.textContent = String(counts.get(c) ?? 0);
  if (!UNIFIED.includes(seg as UnifiedColumn)) seg = "backlog";
  reconcile(columnsEl, UNIFIED.map((c) => columnEl(c).el));
  for (const c of UNIFIED) columnEl(c).el.classList.toggle("seg-hidden", narrow && c !== seg);
  segsEl.hidden = !narrow;
  if (narrow)
    reconcile(
      segsEl,
      UNIFIED.map((c) =>
        h(
          "button",
          { class: `seg-btn${c === seg ? " active" : ""}`, role: "tab", "aria-selected": String(c === seg), onclick: () => pickSeg(c) },
          UNIFIED_NAMES[c],
          h("span", { class: "count" }, counts.get(c) ?? 0),
        ),
      ),
    );
  shownCount = { shown, total };
  // what is not current: a board that kept its last state, a project JIRA did not answer for
  const many = withKey.length > 1;
  const lines = withKey.flatMap((d) => {
    const jira = state.jiras.get(d.slug);
    const who = many ? `${d.project?.name ?? d.slug}: ` : "";
    if (jira?.refreshError) return [`${who}Nicht aktuell – Stand ${timeOf(jira.fetchedAt)}: ${jira.refreshError}`];
    const err = state.jiraErrors.get(d.slug);
    return !jira && err ? [`${who}JIRA nicht erreichbar – ${err}`] : [];
  });
  staleEl.hidden = !lines.length;
  staleEl.textContent = lines.join("\n");
}

function pickSeg(key: UnifiedColumn): void {
  seg = key;
  prefSet("tseg", key);
  renderTickets();
  columnsEl.scrollTop = 0;
}
