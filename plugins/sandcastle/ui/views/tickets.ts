/**
 * „Tickets“: the JIRA tickets of the project as cards, one column per JIRA status in workflow order, plus the
 * derived „Zu grillen“ (Selected without a story on GitHub) before Selected. A card says where the Laufplan has
 * the ticket. Dragging onto a status column moves the ticket in JIRA. Built once, updated in place per poll.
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
import { hooks, prefGet, prefSet, serverLabel, state, viewSlug } from "../state";
import { buildLine, compileTickets, memberPhase, statusColumn, statusText, type TicketColumn, ticketColumns, workflowDropStatus } from "../tickets";
import type { JiraTicket, Phase } from "../types";
import { filterTerms } from "./filterbar";
import { cardGrill } from "./grilling";
import { longPress, menuRow, popover } from "./menu";
import { type CardHead, type TicketCardInfo, ticketCardEl } from "./ticketcard";
import { openTicketSide } from "./ticketside";

interface ColumnEls {
  el: HTMLElement;
  count: HTMLElement;
  list: HTMLElement;
  fold: HTMLButtonElement;
}

const colEls = new Map<string, ColumnEls>();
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

/** the column definitions of the last render (drop and menu targets) */
let columns: TicketColumn[] = [];

/** Lucide chevrons-right-left (fold) and chevrons-left-right (unfold). */
const FOLD = '<path d="m20 17-5-5 5-5"/><path d="m4 17 5-5-5-5"/>';
const UNFOLD = '<path d="m9 7-5 5 5 5"/><path d="m15 7 5 5-5 5"/>';
/** Lucide panel-right: the details panel */
const PANEL = '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>';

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
    if (card) openTicketSide(tslug, card.dataset.card ?? "");
  });
  columnsEl.addEventListener("keydown", (e) => {
    const target = e.target as Element;
    const card = target.closest<HTMLElement>("[data-card]");
    // Enter on a PR link is its click
    if (card && e.key === "Enter" && !target.closest("[data-url]")) openTicketSide(tslug, card.dataset.card ?? "");
  });
  enableDrag(root, { canDrag: () => !isNarrow(), ordered: () => false, onDrop: (key, to) => onDrop(key, to), scroller: columnsEl });
  longPress(columnsEl, cardMenu);
  matchMedia("(max-width: 699px)").addEventListener("change", () => renderTickets());
  return root;
}

/** the shown project (the first visible one until the Tickets show every visible project) */
let tslug = "";
const selectedState = (d: ProjectView) => d.project?.jira.states.selected ?? null;
const ticketOf = (key: string) => state.jiras.get(tslug)?.tickets.find((t) => t.key === key);

function onDrop(key: string, to: string): void {
  const t = ticketOf(key);
  const status = t && workflowDropStatus(to, t, selectedState(projectView(tslug)));
  if (status) transitionTicket(tslug, key, status);
}

/** Long press / right click: details, then every other column as a status to move to (Recto „Karten-Menü“). */
function cardMenu(key: string): void {
  const t = ticketOf(key);
  if (!t) return;
  const selected = selectedState(projectView(tslug));
  const here = statusColumn(t, selected);
  let close = () => {};
  const run = (fn: () => unknown) => () => {
    close();
    fn();
  };
  const body = h(
    "div",
    { class: "sc-menu" },
    menuRow(PANEL, "Details öffnen", { run: run(() => openTicketSide(tslug, key)) }),
    h("hr"),
    h("span", { class: "sc-set-label tc-menu-cap" }, "Status ändern"),
    ...columns.map((c) => {
      const status = workflowDropStatus(c.key, t, selected);
      return c.key === here
        ? menuRow(ICON.check, statusText(c.name), { right: "hier", disabled: true })
        : menuRow(ICON.arrowRight, statusText(c.name), { disabled: !status, run: status ? run(() => transitionTicket(tslug, key, status)) : undefined });
    }),
  );
  const title = isNarrow() ? h("header", { class: "sc-pop-title" }, h("b", {}, t.key), h("span", { class: "sc-dim" }, t.summary)) : undefined;
  close = popover(columnsEl.querySelector(`[data-card="${CSS.escape(key)}"]`), body, { title });
}

/** Columns folded to a thin rail (e.g. Done); the cards inside aren't rendered while folded. An older per-project
 *  list starts empty (its columns were the project's statuses). */
const hiddenCols = (): string[] => {
  const stored = prefGet<string[] | Record<string, string[]>>("hiddenCols");
  return Array.isArray(stored) ? stored : [];
};

function toggleColumn(key: string): void {
  const cur = hiddenCols();
  prefSet("hiddenCols", cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]);
  renderTickets();
}

function columnEl(c: TicketColumn): ColumnEls {
  let el = colEls.get(c.key);
  if (!el) {
    const count = h("span", { class: "count" });
    const list = h("div", { class: "list", "data-list": true });
    const fold = h("button", { class: "col-fold", onclick: (e: Event) => { e.stopPropagation(); toggleColumn(c.key); } });
    const dot = h("span", { class: "col-dot", "aria-hidden": "true" });
    const header = h("header", { onclick: () => { if (hiddenCols().includes(c.key)) toggleColumn(c.key); } }, dot, h("span", { class: "col-name" }, statusText(c.name)), count, fold);
    const section = h("section", { class: `column tcol-${c.kind}${c.kind === "status" ? ` cat-${c.status.category}` : ""}`, "data-column": c.key }, header, list);
    el = { el: section, count, list, fold };
    colEls.set(c.key, el);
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

export function renderTickets(): void {
  if (!root || dragging()) return;
  const d = projectView(viewSlug());
  tslug = d.slug;
  const jira = state.jiras.get(d.slug);
  visible = { keys: [], count: 0 };
  const toPlan = () => h("button", { class: "btn", onclick: () => hooks.show("plan") }, "Zum Laufplan");
  let note: HTMLElement | null = null;
  if (state.jiraMissing)
    note = notice(
      "Kein JIRA-Zugang hinterlegt",
      "JIRA-Zugang in Hollr › Einstellungen › Integrationen eintragen. Dann erscheinen die Tickets deines Projekts hier.",
      [toPlan()],
    );
  else if (d.project && !d.project.jira.projectKey)
    note = notice(
      "Kein JIRA-Projekt eingerichtet",
      `Projekt ${d.project.name} nennt keinen JIRA-Projektschlüssel (.lul-workr.json › jira.projectKey).`,
      [toPlan()],
    );
  else if (!jira && state.jiraErrors.has(d.slug)) note = notice("JIRA nicht erreichbar", state.jiraErrors.get(d.slug) ?? "", [toPlan()]);
  const sig = note?.textContent ?? "";
  if (noticeEl.dataset.sig !== sig) {
    noticeEl.dataset.sig = sig;
    fill(noticeEl, note);
  }
  noticeEl.hidden = !note;
  if (note || !jira) {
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

  const selected = selectedState(d);
  columns = ticketColumns(jira.statuses, selected);
  // sc: asks every machine's live runs, not only the plugin's own machine
  const livePhase = (n: number) => {
    const tr = d.runs.get(n);
    return tr && tr.run.status !== "ended" ? tr.issue.phase : undefined;
  };
  const test = compileTerms(filterTerms(), (tokens) => compileTickets(tokens, livePhase));
  const byCol = new Map<string, JiraTicket[]>(columns.map((c) => [c.key, []]));
  let shown = 0;
  for (const t of jira.tickets) {
    if (!test(t)) continue;
    shown++;
    const key = statusColumn(t, selected);
    let list = byCol.get(key);
    if (!list) {
      // a status the workflow list lacks (sub-task workflows): its own column at the end
      const c: TicketColumn = { key, kind: "status", name: t.status, status: { name: t.status, category: t.category } };
      columns.push(c);
      list = [];
      byCol.set(key, list);
    }
    list.push(t);
  }
  const places = storyPlaces(d.plan);
  const counts = new Map<string, number>();
  const folded = new Set(isNarrow() ? [] : hiddenCols());
  for (const c of columns) {
    const els = columnEl(c);
    const isFolded = folded.has(c.key);
    const name = statusText(c.name);
    if (els.el.classList.contains("col-folded") !== isFolded || !els.fold.firstChild) {
      els.el.classList.toggle("col-folded", isFolded);
      els.el.querySelector("header")?.setAttribute("title", isFolded ? `${name} – klicken zum Aufklappen` : "");
      fill(els.fold, icon(isFolded ? UNFOLD : FOLD, "tc-ico"));
      els.fold.title = isFolded ? "Spalte aufklappen" : "Spalte einklappen";
      els.fold.setAttribute("aria-label", `${name} ${isFolded ? "aufklappen" : "einklappen"}`);
    }
    // what a drop here does (shown while a card hangs over the column)
    const to = c.kind === "grill" ? selected : c.status.name;
    els.list.dataset.drop = to ? `Status wird „${statusText(to)}“` : "";
    let list = byCol.get(c.key) ?? [];
    counts.set(c.key, list.length);
    if (isFolded) {
      // folded: count only, no cards (a dropped card still lands here via the header's data-column)
      reconcile(els.list, []);
      continue;
    }
    if (c.kind === "status" && c.status.category === "done") list = [...list].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
    for (const t of list) visible.keys.push(t.key);
    reconcile(
      els.list,
      list.length
        ? list.map((t) => ticketCardEl(cardInfo(d, t, places)))
        : [h("div", { class: "tc-empty" }, h("span", {}, "Keine Tickets"), h("span", { class: "tc-empty-sub" }, "Hierher ziehen setzt den Status"))],
    );
  }
  visible.count = visible.keys.length;
  for (const c of columns) columnEl(c).count.textContent = String(counts.get(c.key) ?? 0);
  const narrow = isNarrow();
  if (!columns.some((c) => c.key === seg)) seg = columns[0]?.key ?? "";
  reconcile(columnsEl, columns.map((c) => columnEl(c).el));
  for (const c of columns) columnEl(c).el.classList.toggle("seg-hidden", narrow && c.key !== seg);
  segsEl.hidden = !narrow;
  if (narrow)
    reconcile(
      segsEl,
      columns.map((c) =>
        h(
          "button",
          { class: `seg-btn${c.key === seg ? " active" : ""}`, role: "tab", "aria-selected": String(c.key === seg), onclick: () => pickSeg(c.key) },
          shortName(c.name),
          h("span", { class: "count" }, counts.get(c.key) ?? 0),
        ),
      ),
    );
  shownCount = { shown, total: jira.tickets.length };
  staleEl.hidden = !jira.refreshError;
  staleEl.textContent = jira.refreshError
    ? `Nicht aktuell – Stand ${new Date(jira.fetchedAt).toLocaleTimeString("de-DE", { timeStyle: "short" })}: ${jira.refreshError}`
    : "";
}

/** „🔖 Selected for Development“ → „Selected“, „🏗 In Progress“ → „In Progress“ for the narrow switcher. */
function shortName(name: string): string {
  const words = name.replace(/^[^\p{L}\d]+/u, "").split(/\s+/);
  return (words[0]?.length ?? 0) <= 3 ? words.slice(0, 2).join(" ") : (words[0] ?? name);
}

function pickSeg(key: string): void {
  seg = key;
  prefSet("tseg", key);
  renderTickets();
  columnsEl.scrollTop = 0;
}
