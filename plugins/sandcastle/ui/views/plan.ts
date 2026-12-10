/**
 * The Laufplan of every visible project (Recto `sandcastle-alle*`, built on `sandcastle-neu*`): „Bereit“ on the left,
 * grouped by project, then the machines with the visible projects' real tracks („<projekt> · Spur N“) in one of two
 * layouts (`sandcastle-alle-3`, switch „Karten | Tabelle“ by the view tabs, kept in the prefs): „Karten“ – a band
 * per machine as tall as its content, a busy track as a wide card (its running or waiting story, the stories after
 * it, its note and action), a free one as a chip, one „＋ Story hierher ziehen“ per machine that starts a story at
 * once in its project's next free track there – or „Tabelle“ – a row per track, the machine's cell taking the same
 * drop. Stories are dragged from „Bereit“ onto a track of their own project or onto a machine, within a track and
 * between the project's tracks; while one hangs under the pointer the other projects' tracks fade. A story's menu
 * (⋯, right click, long press) links, moves, sets test wishes and takes it out. A running, waiting or halted track's
 * story opens its run's Lauf-Übersicht (views/overview.ts), any other Story-Details in the side panel (a sheet on
 * phones), the run settings of a project on a machine and the cleanup of an ended run in modals. Phones
 * (≤ 699 px): a strip of machines with their track cards and „Frei“, the selected track below, „+ Bereit“ as a
 * sheet; a drag turns the strip into the machine pick. Cards and rows are rebuilt only when what they show changes.
 */
import {
  addTrack,
  linkStory,
  moveStoryTo,
  moveOnFree,
  moveToNewTrack,
  planOnFree,
  planStory,
  removeFromPlan,
  removeTrack,
  resume,
  runConfigOf,
  runSessionOf,
  saveConfig,
  setAuto,
  setStoryFlags,
  stopTrack,
  type TrackRef,
  unlinkGroup,
} from "../actions";
import { hasHost, openSession, sc } from "../api";
import { type Derived, derive, type ProjectView, projectView } from "../derive";
import { type ChildInfo, type ChildStatus, childLabel, childProgress, childSegment, childStatus, isWorking, ROLE_LABEL, roundLine, rolesText, workGroups, withoutKey } from "../dock";
import { dragging, enableDrag } from "../drag";
import { fill, h, icon, isNarrow, narrowQuery, reconcile } from "../dom";
import { ICON } from "../icons";
import { normaliseFlags, since } from "../model";
import { endedRunOf } from "../overview";
import {
  type BlockTrack,
  cleanupNote,
  dropIndex,
  type FreeSlot,
  findStory,
  interruptedOpen,
  isCompact,
  isInterrupted,
  laterStories,
  type MachineBlock,
  machineSummary,
  nextKey,
  type PlanLayout,
  type PlanMachine,
  type PlanSegment,
  type PlanStory,
  type PlanTrack,
  planLayout,
  plannedIssues,
  type ReadyLists,
  type ReadyStory,
  readyLists,
  storyPlaces,
  type TableRow,
  tableRows,
  takesStories,
  trackLabel,
} from "../plan";
import {
  agentOptions,
  agentsLevel,
  agentText,
  agentValue,
  builtAgent,
  choiceText,
  defaultFormConfig,
  MACHINE_MARK,
  previewFacts,
  runConfigPatch,
  sessionFields,
  startChoice,
  storedRunConfig,
  withAgent,
} from "../startmodels";
import { errorText, hooks, pickKey, prefGet, prefSet, projectOn, projects, queueOf, reloadMachineModels, serverLabel, state, toast, visibleProjects } from "../state";
import { hasStep, TEST_STEPS, toggleStep } from "../testLevel";
import type { Run, RunTest, StoredRunConfig, TicketFlags } from "../types";
import { cleanupBox, cleanupConfirm, cleanupFoot } from "./cleanup";
import { machineSwitchModal } from "./machineswitch";
import { menuRow, popover } from "./menu";
import { layer } from "./modal";
import { type ModelPick, modelPart } from "./modelpick";
import { openOverview } from "./overview";
import { claimPanel, closeSidebar, projectTag } from "./sidebar";

// ---- module state

let root: HTMLElement | null = null;
let hintEl: HTMLElement;
let introEl: HTMLElement;
let wideEl: HTMLElement;
let readyEl: HTMLElement;
let lanesEl: HTMLElement;
let narrowEl: HTMLElement;
let stripCapEl: HTMLElement;
let stripEl: HTMLElement;
let laneHostEl: HTMLElement;
let footEl: HTMLElement;
let sheetEl: HTMLElement;
let layoutEl: HTMLElement | null = null;
let tableEl: HTMLElement | null = null;
let tbodyEl: HTMLElement;
/** every visible project's board and the machine blocks, as last rendered */
let last: Derived | null = null;
let sheetOpen = false;
/** folded lists under „Bereit“ */
const folds = { grill: false, noStory: false };
/** „Bereit“ groups showing all their stories („+ N weitere“), until the page reloads */
const moreShown = new Set<string>();
/** how many stories a „Bereit“ group shows before „+ N weitere“ */
const READY_FIRST = 4;
/** tracks whose card lists every waiting segment („+ N weitere Stories“), until the page reloads */
const queueShown = new Set<string>();
/** how many waiting segments a track card lists before „+ N weitere Stories“ */
const QUEUE_FIRST = 3;

/** what a dragged card is: a story in „Bereit“ or on a track, of one project */
interface CardRef {
  slug: string;
  key: string;
  from: TrackRef | null;
  locked: boolean;
}
const cardRefs = new Map<string, CardRef>();
/** a drop target: a project's track (`track` set) or a machine („Frei“: `slug` and `track` null) */
interface ColRef {
  slug: string | null;
  server: string;
  track: string | null;
}
/** drop targets: `lane|…` (ordered stories of a track card or the phone's track), `chip|…`/`row|…` (a free track's
 *  chip, a table row: the story goes to the end), `strip|…` (a phone track card), `free|…`/`sfree|…` (a machine: its
 *  drop chip or table cell / the phone's „Frei“ card), `ready` */
const colRefs = new Map<string, ColRef>();
/** track cards and chips, the machines' drop chips, table rows: rebuilt when their signature changes */
const columnEls = new Map<string, { sig: string; el: HTMLElement }>();
const machineEls = new Map<string, { sig: string; el: HTMLElement; head: HTMLElement; body: HTMLElement; brk: HTMLElement }>();
let readySig = "";
let narrowSig = "";

const refKey = (slug: string, r: TrackRef) => `${slug}\u0001${r.server}\u0001${r.track}`;
const cardId = (slug: string, from: TrackRef | null, key: string) => (from ? `s\u0001${refKey(slug, from)}\u0001${key}` : `r\u0001${slug}\u0001${key}`);
const colKey = (kind: "lane" | "strip" | "chip" | "row", slug: string, r: TrackRef) => {
  const k = `${kind}|${refKey(slug, r)}`;
  colRefs.set(k, { slug, server: r.server, track: r.track });
  return k;
};
const freeKey = (kind: "free" | "sfree", server: string) => {
  const k = `${kind}|${server}`;
  colRefs.set(k, { slug: null, server, track: null });
  return k;
};
const refOf = (t: PlanTrack): TrackRef => ({ server: t.server.id, track: t.id });

/** the phone's selected track */
const selected = (): string => prefGet<string>("planTrack") ?? "";
/** „Bereit“ groups the user folded (persisted) */
const closedGroups = (): string[] => prefGet<string[]>("readyClosed") ?? [];

// ---- view

export function planView(): HTMLElement {
  if (root) return root;
  hintEl = h("p", { class: "sc-hint" });
  introEl = h("div", { class: "sc-intro", hidden: true });
  readyEl = h("section", { class: "sc-ready", "aria-label": "Bereit zum Bauen", "data-column": "ready" });
  lanesEl = h("div", { class: "sc-lanes" });
  wideEl = h("div", { class: "sc-plan" }, readyEl, h("div", { class: "sc-lanes-wrap" }, lanesEl));
  stripCapEl = h("p", { class: "sc-strip-cap" });
  stripEl = h("div", { class: "sc-strip" });
  laneHostEl = h("div", { class: "sc-phone-lane" });
  footEl = h("div", { class: "sc-phone-foot" });
  sheetEl = h("section", { class: "sc-sheet", "aria-label": "Bereit", hidden: true, "data-column": "ready" });
  narrowEl = h("div", { class: "sc-phone" }, stripCapEl, stripEl, laneHostEl, footEl, sheetEl);
  root = h("div", { class: "sc-root" }, hintEl, introEl, wideEl, narrowEl);
  root.addEventListener("click", onClick);
  root.addEventListener("contextmenu", (e) => {
    const card = (e.target as Element).closest<HTMLElement>("[data-card]");
    const ref = card && cardRefs.get(card.dataset.card ?? "");
    if (!card || !ref?.from || ref.locked) return;
    e.preventDefault();
    storyMenu(ref, card);
  });
  enableDrag(root, {
    canDrag: (id) => {
      const ref = cardRefs.get(id);
      return !!ref && !ref.locked;
    },
    ordered: (key) => key.startsWith("lane|"),
    accepts,
    onStart: dragStart,
    onEnd: dragEnd,
    onDrop,
    lineLabel: (key, before) => {
      const c = colRefs.get(key);
      const t = c?.slug && c.track ? trackOf(c.slug, { server: c.server, track: c.track }) : undefined;
      if (!t) return "";
      return `wird Nr. ${dropIndex(t.segments, before ? (cardRefs.get(before)?.key ?? null) : null) + 1}`;
    },
    onHold: (id) => {
      const ref = cardRefs.get(id);
      const card = root?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
      if (ref?.from && card) storyMenu(ref, card);
    },
    scroller: lanesEl,
  });
  narrowQuery.addEventListener("change", () => {
    readySig = "";
    narrowSig = "";
    columnEls.clear();
    machineEls.clear();
    renderPlan();
  });
  return root;
}

const viewOf = (slug: string): ProjectView | undefined => last?.views.get(slug);
const machineOf = (slug: string, server: string): PlanMachine | undefined => viewOf(slug)?.plan.find((m) => m.server.id === server);
const trackOf = (slug: string, r: TrackRef | null | undefined): PlanTrack | undefined =>
  r ? machineOf(slug, r.server)?.tracks.find((t) => t.id === r.track) : undefined;
const blockOf = (server: string): MachineBlock | undefined => last?.machines.find((b) => b.server.id === server);
const slotOf = (slug: string, server: string): FreeSlot | undefined => blockOf(server)?.free.find((f) => f.slug === slug);
const projectName = (slug: string) => projects().find((p) => p.slug === slug)?.name ?? slug;

/** Where a card may go: its own project's tracks on a machine that takes stories (`takesStories`), a „Frei“ that can
 *  start it (an online machine with the project checked out and a hollr that knows tracks), „Bereit“ for a planned one. */
function accepts(id: string, key: string): boolean {
  const ref = cardRefs.get(id);
  if (!ref) return false;
  if (key === "ready") return !!ref.from;
  const c = colRefs.get(key);
  if (!c) return false;
  if (c.track === null) return blockOf(c.server)?.state === "ok" && !!slotOf(ref.slug, c.server)?.target;
  return c.slug === ref.slug && takesStories(machineOf(c.slug, c.server));
}

function onDrop(id: string, to: string, before: string | null): void {
  const ref = cardRefs.get(id);
  if (!ref) return;
  const { slug, key, from } = ref;
  if (to === "ready") {
    if (from) removeFromPlan(slug, from.server, from.track, key);
    return;
  }
  const target = colRefs.get(to);
  if (!target) return;
  if (target.track === null) {
    if (from) moveOnFree(slug, key, from, target.server);
    else planOnFree(slug, key, target.server);
    return;
  }
  if (target.slug !== slug) return;
  const beforeKey = before ? (cardRefs.get(before)?.key ?? null) : null;
  if (!from) planStory(slug, key, target.server, target.track, beforeKey);
  else moveStoryTo(slug, key, from, { server: target.server, track: target.track }, beforeKey);
}

// ---- while a story hangs under the pointer: other projects fade, each „Frei“ says what a drop does

/** what the drag replaced, put back when it ends */
let swapped: [HTMLElement, Node[]][] = [];

function swap(el: HTMLElement, ...nodes: (Node | string | null)[]): void {
  swapped.push([el, [...el.childNodes]]);
  fill(el, ...nodes);
}

function dragStart(id: string): void {
  const ref = cardRefs.get(id);
  if (!root || !ref) return;
  const name = projectName(ref.slug);
  root.classList.add("sc-dragging");
  for (const el of root.querySelectorAll<HTMLElement>("[data-slug]")) if (el.dataset.column) el.classList.toggle("sc-faded", el.dataset.slug !== ref.slug);
  for (const el of root.querySelectorAll<HTMLElement>("[data-column]")) {
    const key = el.dataset.column ?? "";
    el.classList.toggle("sc-takes", key !== "ready" && accepts(id, key));
  }
  // a track card of the project on the phone: the story goes to its end; a free chip or row: it starts there
  for (const el of root.querySelectorAll<HTMLElement>(".sc-strip-card.sc-takes .sc-state")) swap(el, "hinten anstellen");
  for (const el of root.querySelectorAll<HTMLElement>(':is(.sc-tchip, .sc-trow).sc-takes[data-state="free"] :is(.sc-tchip-text, .sc-tdrop)')) swap(el, "Hier ablegen – startet sofort");
  const missing: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("[data-free]")) {
    const server = el.dataset.free ?? "";
    const b = blockOf(server);
    const slot = slotOf(ref.slug, server);
    if (!b || !slot) continue;
    const phone = el.classList.contains("sc-strip-free");
    if (slot.missing && !phone) missing.push(b.server.label);
    if (phone) swap(el, ...freeCardBody(b, slot, true));
    else if (el.classList.contains("sc-tfree")) swap(el, freeShort(slot));
    else swap(el, freeChipBody(b, [slot], true));
  }
  const story = ref.key;
  swap(
    hintEl,
    icon(ICON.arrowRight, "sc-ico"),
    `Nur Spuren von ${name} und ${isNarrow() ? "„Frei“" : "die Rechner"} nehmen die Story · andere Projekte blassen aus${missing.length ? ` · ${listText(missing)} ${missing.length === 1 ? "hat" : "haben"} ${name} nicht` : ""}`,
  );
  swap(stripCapEl, icon(ICON.move, "sc-ico"), `Ziehen: nur ${name}-Spuren und „Frei“ nehmen ${story}`);
}

function dragEnd(): void {
  if (!root) return;
  root.classList.remove("sc-dragging");
  for (const el of root.querySelectorAll<HTMLElement>(".sc-faded, .sc-takes")) el.classList.remove("sc-faded", "sc-takes");
  for (const [el, nodes] of swapped) el.replaceChildren(...nodes);
  swapped = [];
}

const listText = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} und ${names[names.length - 1]}`);

// ---- clicks

function onClick(e: Event): void {
  const t = e.target as Element;
  const act = t.closest<HTMLElement>("[data-act]");
  if (act) {
    e.stopPropagation();
    actOn(act);
    return;
  }
  const card = t.closest<HTMLElement>("[data-card]");
  const ref = card && cardRefs.get(card.dataset.card ?? "");
  if (!ref) return;
  const run = ref.from ? runOfStory(ref.slug, ref.from, ref.key) : null;
  if (run && ref.from) openOverview(ref.from.server, run.id);
  else openStory(ref.slug, ref.key);
}

/** The run a click on a track's story shows in the Lauf-Übersicht: the live run of the track's started segment, or
 *  the ended run a halted track's first story was left by; null – Story-Details (a story still to come). */
function runOfStory(slug: string, from: TrackRef, key: string): Run | null {
  const t = trackOf(slug, from);
  const seg = t?.segments[0];
  if (!t || !seg?.stories.some((s) => s.key === key)) return null;
  if (seg.started) return t.run;
  return t.state === "halted" ? endedRunOf(state.statuses.get(t.server.id)?.runs ?? [], slug, t.id, seg.stories.flatMap((s) => s.ns)) : null;
}

/** buttons inside cards and columns: `data-act` + the project and track (`data-slug`, `data-server`, `data-track`) */
function actOn(el: HTMLElement): void {
  const slug = el.dataset.slug ?? "";
  const server = el.dataset.server ?? "";
  const track = el.dataset.track ?? "";
  const card = el.closest<HTMLElement>("[data-card]");
  const ref = card ? cardRefs.get(card.dataset.card ?? "") : undefined;
  switch (el.dataset.act) {
    case "menu":
      if (ref?.from && card) storyMenu(ref, card);
      break;
    case "settings":
      settingsModal(slug, server, track);
      break;
    case "cleanup": {
      const t = trackOf(slug, { server, track });
      if (t) cleanupConfirm(slug, server, track, stateText(t));
      break;
    }
    case "add-track":
      addTrack(slug, server).then((id) => id && pick(slug, { server, track: id }));
      break;
    case "drop-track":
      removeTrack(slug, server, track);
      break;
    case "pause":
      setAuto(slug, server, track, false);
      break;
    case "go-on":
      setAuto(slug, server, track, true);
      break;
    case "resume":
      resume(slug, server, track);
      break;
    case "unlink":
      unlinkGroup(slug, server, track, Number(el.dataset.seg));
      break;
    case "answer":
      if (el.dataset.pane) openSession(server, el.dataset.pane);
      break;
    case "setup":
      setupMachine(slug, server);
      break;
    case "move-list":
      moveList(slug, server);
      break;
    case "pick":
      pick(slug, { server, track });
      break;
    case "sheet":
      sheetOpen = !sheetOpen;
      narrowSig = "";
      renderPlan();
      break;
    case "fold":
      folds[el.dataset.fold as keyof typeof folds] = !folds[el.dataset.fold as keyof typeof folds];
      readySig = "";
      narrowSig = "";
      renderPlan();
      break;
    case "group": {
      const closed = closedGroups();
      prefSet("readyClosed", closed.includes(slug) ? closed.filter((s) => s !== slug) : [...closed, slug]);
      readySig = "";
      narrowSig = "";
      renderPlan();
      break;
    }
    case "more":
      moreShown.add(slug);
      readySig = "";
      narrowSig = "";
      renderPlan();
      break;
    case "queue-more": {
      const k = refKey(slug, { server, track });
      if (!queueShown.delete(k)) queueShown.add(k);
      renderPlan();
      break;
    }
    case "ticket":
      hooks.openTicket(slug, el.dataset.key ?? "");
      break;
  }
}

function pick(slug: string, r: TrackRef): void {
  prefSet("planTrack", refKey(slug, r));
  narrowSig = "";
  renderPlan();
}

/** „<projekt> fehlt auf <Rechner> – einrichten“: the existing setup flow, copying from a machine that has it. */
function setupMachine(slug: string, server: string): void {
  const source = projectView(slug).plan.find((m) => m.state === "ok");
  if (!source) {
    toast(`Kein Rechner hat ${projectName(slug)} – es gibt nichts zu kopieren.`, "info");
    return;
  }
  machineSwitchModal(slug, source.server.id, { stories: 0, target: server, onDone: (s) => pick(slug, { server: s, track: "1" }) });
}

function moveList(slug: string, server: string): void {
  const m = machineOf(slug, server);
  const stories = m ? m.tracks.reduce((sum, t) => sum + t.segments.filter((s) => !s.started).reduce((x, s) => x + s.stories.length, 0), 0) : 0;
  machineSwitchModal(slug, server, { stories, onDone: (s) => pick(slug, { server: s, track: "1" }) });
}

function showLogs(server: string, runId: string): void {
  const run = state.statuses.get(server)?.runs.find((r) => r.id === runId);
  const log = run?.logs.find((l) => l.active) ?? run?.logs[0];
  state.selection = { server, run: runId, n: null, path: log?.path ?? null };
  state.grillSel = null;
  closeSidebar();
  hooks.show("runs");
}

// ---- texts

const AGENT_HARNESS: Readonly<Record<string, string>> = { claudeCode: "Claude Code", omp: "omp", codex: "Codex", cursor: "Cursor" };

/** „Claude Code · Opus 5.5 · 3 parallel“, with the machine's build-agent model „omp · Claude Sonnet 5.5 · 3 parallel“ */
function configLine(slug: string, server: string): string {
  const cfg = runConfigOf(slug, server);
  const agents = (projectOn(server, slug) ?? viewOf(slug)?.project)?.agents ?? [];
  return `${agentText(cfg, agents, state.machineModels.get(server)?.omp)} · ${cfg.parallel} parallel`;
}

const TEST_AFTER: Readonly<Record<RunTest, string>> = {
  none: "ohne Testserver",
  note: "Testserver danach",
  instructions: "Testserver + Testnotiz danach",
  video: "Testserver + Testnotiz + Video danach",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** the state a track shows: an interrupted halt is its own („unterbrochen“, yellow) */
const shownState = (t: PlanTrack) => (isInterrupted(t) ? "interrupted" : t.state);
const stateText = (t: PlanTrack) => (t.cleanup ? cleanupNote(t.cleanup).state : isInterrupted(t) ? "unterbrochen" : trackLabel(t));
/** the colour of the state word: a cleanup job's own (working / failed), else the track's */
const stateTone = (t: PlanTrack) => (t.cleanup ? (t.cleanup.phase === "failed" ? "halted" : "running") : shownState(t));
/** how long the state lasts: „seit 5 Min.“ waiting, „2 Std. 22 Min.“ or „jetzt“ running, „vor 3 Std.“ interrupted */
function stateTime(t: PlanTrack): string {
  const run = t.run;
  if (run?.status === "waiting" && run.startedAt) return `seit ${since(run.agent?.at ?? run.startedAt)}`;
  if (run) return run.startedAt && Date.now() - Date.parse(run.startedAt) >= 60_000 ? since(run.startedAt) : "jetzt";
  return isInterrupted(t) && t.halt?.at ? `vor ${since(t.halt.at)}` : "";
}
/** „läuft · jetzt“ */
const stateLine = (t: PlanTrack) => [stateText(t), t.cleanup ? "" : stateTime(t)].filter(Boolean).join(" · ");

// ---- pieces

function flagIcons(f: TicketFlags): HTMLElement {
  return h(
    "span",
    { class: "sc-flags" },
    f.deploy ? h("span", { title: "Testserver" }, icon(ICON.globe, "sc-ico")) : null,
    f.testnote ? h("span", { title: "Testnotiz" }, icon(ICON.fileText, "sc-ico")) : null,
    f.video ? h("span", { title: "Video" }, icon(ICON.video, "sc-ico")) : null,
  );
}

/** A queued story (or a „Bereit“ one, with its project tag): grip, key, children count, test wishes, ⋯, title. */
function storyCard(slug: string, s: { key: string; title: string; total: number; flags?: TicketFlags }, from: TrackRef | null, opts: { tag?: boolean; kids?: boolean } = {}): HTMLElement {
  const id = cardId(slug, from, s.key);
  cardRefs.set(id, { slug, key: s.key, from, locked: false });
  return h(
    "article",
    { class: "sc-story", "data-card": id, tabindex: 0 },
    icon(ICON.grip, "sc-grip"),
    h(
      "span",
      { class: "sc-story-body" },
      h(
        "span",
        { class: "sc-story-top" },
        opts.tag ? projectTag(slug) : null,
        h("span", { class: "sc-key" }, s.key),
        opts.kids === false ? null : h("span", { class: "sc-kids" }, plural(s.total, "Kind", "Kinder")),
        s.flags ? flagIcons(s.flags) : null,
        from ? h("button", { class: "sc-more", "data-act": "menu", "aria-label": `${s.key}: Menü` }, icon(ICON.more, "sc-ico")) : null,
      ),
      h("span", { class: "sc-story-title" }, withoutKey(s.title, s.key)),
    ),
  );
}

export function kidsOf(d: ProjectView, story: Pick<PlanStory, "children">, run: Run | null): ChildInfo[] {
  return story.children.map((n) =>
    childStatus(n, {
      phase: d.issues.get(n)?.state === "closed" ? "merged" : run?.issues.find((i) => i.n === n)?.phase,
      flow: run?.flow,
      blind: false,
      blocker: d.issues.get(n)?.blockedBy.find((b) => b !== n && d.open.has(b)) ?? null,
      note: d.issues.get(n)?.blockedNotes?.join(" · ") || null,
      reason: run?.issues.find((i) => i.n === n)?.reason ?? null,
    }),
  );
}

/** Bar order: done first, then what is at work, then what still waits (Recto: green · cyan · purple · grey). */
const BAR_RANK: Readonly<Record<ChildStatus, number>> = { merged: 0, ready: 1, review: 2, implementer: 3, failed: 4, empty: 5, blocked: 6, waiting: 6, unknown: 6 };
/** Story-Details list order: what is at work on top, merged at the bottom. */
const LIST_RANK: Readonly<Record<ChildStatus, number>> = { implementer: 0, review: 1, ready: 2, failed: 3, empty: 4, blocked: 5, waiting: 5, unknown: 5, merged: 6 };

/** One segment per child; a mini bar of many children (a strip card is ~100 px wide) runs them together as one bar. */
export function kidBar(kids: readonly ChildInfo[], label: string, mini = false): HTMLElement {
  return h(
    "span",
    { class: `sc-bar${mini ? " mini" : ""}${mini && kids.length > 16 ? " dense" : ""}`, role: "img", "aria-label": label },
    ...[...kids].sort((a, b) => BAR_RANK[a.status] - BAR_RANK[b.status]).map((k) => h("span", { class: `seg ${childSegment(k)}` })),
  );
}

function rolePills(kids: readonly ChildInfo[]): HTMLElement[] {
  return workGroups(kids).flatMap((g) =>
    g.numbers.map((n) =>
      h(
        "span",
        { class: "sc-role", "data-role": g.role, title: `${ROLE_LABEL[g.role]} an #${n}` },
        icon(g.role === "implementer" ? ICON.hammer : ICON.search, "sc-ico"),
        `#${n}`,
      ),
    ),
  );
}

/** „Runde 3“, „Planer“, or nothing yet */
const roundWord = (run: Run | null, kids: readonly ChildInfo[]) =>
  run?.flow?.iteration ? `Runde ${run.flow.iteration.n}` : roundLine(run?.flow, false, kids).step === "planner" ? "Planer" : "";

/** „Antworten“: the waiting run's session in Hollr. */
const answerBtn = (t: PlanTrack) =>
  t.run?.status === "waiting" && t.run.pane && hasHost()
    ? h("button", { class: "btn small primary", "data-act": "answer", "data-server": t.server.id, "data-pane": t.run.pane }, "Antworten")
    : null;

/** The card of a started segment: „Läuft · Runde 3“ or „Wartet auf dich“, each story with its children, roles. */
function runningCard(d: ProjectView, t: PlanTrack, seg: PlanSegment): HTMLElement {
  const run = t.run;
  const waiting = run?.status === "waiting";
  const all = seg.stories.flatMap((s) => kidsOf(d, s, run));
  const round = roundWord(run, all);
  const key = seg.stories[0]?.key ?? "";
  const id = cardId(d.slug, refOf(t), key);
  cardRefs.set(id, { slug: d.slug, key, from: refOf(t), locked: true });
  return h(
    "article",
    { class: `sc-run${waiting ? " waiting" : ""}`, "data-card": id, tabindex: 0 },
    h(
      "span",
      { class: "sc-run-head" },
      h("span", { title: "Läuft schon – bleibt an seinem Platz" }, icon(ICON.lock, "sc-ico")),
      h("b", {}, waiting ? "Wartet auf dich" : "Läuft"),
      round && !waiting ? h("span", { class: "sc-dim" }, `· ${round}`) : null,
      h("span", { class: "sc-run-time" }, stateTime(t) || "jetzt"),
    ),
    ...seg.stories.map((s) => {
      const kids = kidsOf(d, s, run);
      return h(
        "span",
        { class: "sc-run-story" },
        h("span", { class: "sc-story-top" }, h("span", { class: "sc-key" }, s.key), flagIcons(s.flags)),
        h("span", { class: "sc-story-title" }, withoutKey(s.title, s.key)),
        kids.length ? kidBar(kids, `${s.key}: ${s.merged}/${s.children.length} gemergt`) : null,
      );
    }),
    waiting
      ? h("span", { class: "sc-question" }, icon(ICON.message, "sc-ico"), h("span", {}, run?.agent?.say || "Der Agent wartet auf deine Antwort."))
      : null,
    h(
      "span",
      { class: "sc-run-foot" },
      // the run's own issues, as Läufe & Grills counts them; the story bars above also show children done before it
      h("span", { class: "sc-dim sc-grow" }, run?.progress.total
        ? `${run.progress.merged}/${run.progress.total} gemergt`
        : `${all.filter((k) => k.status === "merged").length}/${all.length} gemergt`),
      ...(waiting ? [] : rolePills(all)),
      answerBtn(t),
    ),
  );
}

/** The story an interrupted run left (Recto `sandcastle-alle` „Unterbrochen“): its children so far, what is open. */
function interruptedCard(d: ProjectView, t: PlanTrack, s: PlanStory): HTMLElement {
  const from = refOf(t);
  const id = cardId(d.slug, from, s.key);
  cardRefs.set(id, { slug: d.slug, key: s.key, from, locked: false });
  const kids = kidsOf(d, s, null);
  const merged = kids.filter((k) => k.status === "merged").length;
  return h(
    "article",
    { class: "sc-story sc-interrupted", "data-card": id, tabindex: 0 },
    h(
      "span",
      { class: "sc-run-head" },
      icon(ICON.pause, "sc-ico"),
      h("b", {}, "Unterbrochen"),
      t.halt?.at ? h("span", { class: "sc-run-time" }, `vor ${since(t.halt.at)}`) : null,
    ),
    h(
      "span",
      { class: "sc-story-body" },
      h(
        "span",
        { class: "sc-story-top" },
        h("span", { class: "sc-key" }, s.key),
        h("span", { class: "sc-kids" }, plural(s.children.length, "Kind", "Kinder")),
        flagIcons(s.flags),
        h("button", { class: "sc-more", "data-act": "menu", "aria-label": `${s.key}: Menü` }, icon(ICON.more, "sc-ico")),
      ),
      h("span", { class: "sc-story-title" }, withoutKey(s.title, s.key)),
    ),
    kids.length ? kidBar(kids, `${s.key}: ${merged}/${kids.length} gemergt`) : null,
    kids.length
      ? h("span", { class: "sc-run-foot" }, h("span", { class: "sc-dim sc-grow" }, `${merged}/${kids.length} gemergt`), h("span", { class: "sc-dim" }, `${kids.length - merged} offen`))
      : null,
  );
}

/** Linked stories „Zusammen · ein PR“ with „Trennen“ (segment `i` of the track). */
function groupEl(slug: string, t: PlanTrack, i: number, cards: HTMLElement[]): HTMLElement {
  return h(
    "div",
    { class: "sc-group" },
    h(
      "span",
      { class: "sc-group-head" },
      icon(ICON.link, "sc-ico"),
      h("span", { class: "sc-grow" }, "Zusammen · ein PR"),
      h("button", { class: "link sc-unlink", "data-act": "unlink", "data-slug": slug, "data-server": t.server.id, "data-track": t.id, "data-seg": i }, "Trennen"),
    ),
    ...cards,
  );
}

/** One segment on the phone's spine: running card, a single story, or a linked group „Zusammen · ein PR“. */
function segmentEl(d: ProjectView, t: PlanTrack, seg: PlanSegment, i: number): HTMLElement {
  const halted = i === 0 && !seg.started && isInterrupted(t);
  const tone = seg.started ? (t.run?.status === "waiting" ? "waiting" : "running") : halted ? "interrupted" : "";
  const body = seg.started
    ? runningCard(d, t, seg)
    : seg.stories.length > 1
      ? groupEl(
          d.slug,
          t,
          i,
          seg.stories.map((s) => storyCard(d.slug, { key: s.key, title: s.title, total: s.children.length, flags: s.flags }, refOf(t))),
        )
      : halted && seg.stories[0]
        ? interruptedCard(d, t, seg.stories[0])
        : storyCard(d.slug, { key: seg.stories[0]?.key ?? "", title: seg.stories[0]?.title ?? "", total: seg.stories[0]?.children.length ?? 0, flags: seg.stories[0]?.flags }, refOf(t));
  return h("li", { class: "sc-seg" }, h("span", { class: "sc-num", "data-tone": tone }, i + 1), body);
}

/** „Unterbrochen – offen: #12 #13 #14 + 7“ and what ▷ Fortsetzen does. */
function interruptedNote(t: PlanTrack): HTMLElement {
  const open = (interruptedOpen(t.halt) ?? []).map((n) => `#${n}`);
  return h(
    "div",
    { class: "sc-halt" },
    h(
      "span",
      { class: "sc-halt-head" },
      icon(ICON.pause, "sc-ico"),
      h("span", {}, "Unterbrochen – offen: ", h("span", { class: "sc-halt-ns" }, open.slice(0, 3).join(" ")), open.length > 3 ? ` + ${open.length - 3}` : ""),
    ),
    h("span", { class: "sc-dim" }, `Der Lauf auf ${t.server.label} hörte ohne Meldung auf – meist ein Neustart. Die Liste bleibt – ▷ Fortsetzen baut die offenen weiter.`),
  );
}

/** What a track says about itself under its head (special states). */
function noteOf(t: PlanTrack, m: PlanMachine): HTMLElement | null {
  if (t.cleanup) return cleanupBox(t.cleanup);
  if (isInterrupted(t)) return interruptedNote(t);
  const label = t.server.label;
  const text =
    t.state === "offline"
      ? `Offline. Die Liste bleibt und startet, sobald ${label} wieder da ist.`
      : t.state === "paused"
        ? t.auto
          ? "Startet gleich – die Maschine nimmt die nächste Story."
          : `Angehalten${t.after.length ? ` nach ${t.after.join(", ")}` : ""}. Neue Stories kommen in die Liste – los geht’s mit ▷ Fortsetzen.`
        : t.state === "halted"
          ? // a reason from a run's end („Gestoppt – offen: …“) names the state itself
            `${/^Gestoppt\b/.test(t.halt?.reason ?? "") ? "" : "Gestoppt: "}${t.halt?.reason ?? "der letzte Lauf kam nicht durch"}. Die Liste bleibt – ▷ Fortsetzen baut sie weiter.`
          : m.old
            ? `hollr auf ${label} aktualisieren – diese Version kennt keine Spuren und startet nichts.`
            : null;
  return text ? h("p", { class: "sc-note", "data-state": t.state }, text) : null;
}

interface TrackAct {
  act: string;
  text: string;
  ico: string | null;
  /** primary: the track's next step; plain: an outlined button; ghost: a quiet one (an icon in the table) */
  look: "primary" | "plain" | "ghost";
  title?: string;
}

/** A track's action by state (an ended run: also „Aufräumen“) and a word before it („hält danach an“). */
export function trackActs(t: PlanTrack): { note: { text: string; ico: string | null } | null; acts: TrackAct[] } {
  if (t.state === "running" || t.state === "waiting")
    return t.auto
      ? { note: null, acts: [{ act: "pause", text: "Anhalten", ico: ICON.pause, look: "ghost" }] }
      : { note: { text: "hält danach an", ico: ICON.pause }, acts: [{ act: "go-on", text: "Doch weiter", ico: ICON.play, look: "ghost" }] };
  if (t.state === "paused" || t.state === "halted") {
    const acts: TrackAct[] = [{ act: "resume", text: "Fortsetzen", ico: ICON.play, look: "primary" }];
    if (t.cleanable) acts.push({ act: "cleanup", text: "Aufräumen", ico: null, look: "plain", title: "Entfernt, was der Lauf angelegt hat – im Hintergrund" });
    return { note: null, acts };
  }
  if (t.state === "offline" && t.segments.some((s) => !s.started)) return { note: null, acts: [{ act: "move-list", text: "Liste umziehen", ico: ICON.move, look: "plain" }] };
  // any empty, idle track can go – the first one too: a project then shows no track there until a story comes
  if (t.state === "free" && !t.run && !t.segments.length) return { note: { text: "leer", ico: null }, acts: [{ act: "drop-track", text: "Spur entfernen", ico: ICON.x, look: "ghost" }] };
  return { note: null, acts: [] };
}

const trackAt = (slug: string, t: PlanTrack) => ({ "data-slug": slug, "data-server": t.server.id, "data-track": t.id });

/** The track's foot (phone, track card): its actions as buttons; its cleanup job's own while one lives. */
function footOf(slug: string, t: PlanTrack): HTMLElement | null {
  if (t.cleanup) return cleanupFoot(slug, t, t.cleanup);
  const { note, acts } = trackActs(t);
  if (!acts.length) return null;
  return h(
    "footer",
    { class: "sc-foot" },
    note ? h("span", { class: "sc-dim sc-grow" }, note.ico ? icon(note.ico, "sc-ico") : null, note.ico ? ` ${note.text}` : note.text) : null,
    ...acts.map((a) =>
      h("button", { class: `btn small${a.look === "plain" ? "" : ` ${a.look}`}`, "data-act": a.act, ...trackAt(slug, t), title: a.title }, a.ico ? icon(a.ico, "sc-ico") : null, a.text),
    ),
  );
}

/** The same actions in a row or chip, as icons (the track's next step in the accent colour; „Aufräumen“ a bin). */
function actButtons(slug: string, t: PlanTrack): HTMLElement[] {
  const { note, acts } = trackActs(t);
  return acts.map((a) =>
    h(
      "button",
      { class: `sc-icon-btn${a.look === "primary" ? " primary" : ""}`, "data-act": a.act, ...trackAt(slug, t), "aria-label": a.text, title: note?.ico ? `${note.text} · ${a.text}` : (a.title ?? a.text) },
      icon(a.ico ?? ICON.trash, "sc-ico"),
    ),
  );
}

/** ⚙ „Lauf einstellen“ and – on the project's last track there, `addable` – ＋ „Weitere Spur“. */
function trackTools(d: ProjectView, m: PlanMachine, t: PlanTrack, addable: boolean): [HTMLElement | null, HTMLElement | null] {
  const name = d.project?.name ?? d.slug;
  return [
    m.state === "ok"
      ? h("button", { class: "sc-icon-btn", "data-act": "settings", ...trackAt(d.slug, t), "aria-label": "Lauf einstellen", title: `Lauf einstellen · ${name} · ${t.server.label}` }, icon(ICON.sliders, "sc-ico"))
      : null,
    addable && m.state === "ok" && !m.old
      ? h(
          "button",
          { class: "sc-icon-btn", "data-act": "add-track", ...trackAt(d.slug, t), "aria-label": `Weitere Spur für ${name} auf ${t.server.label}`, title: `＋ Weitere Spur für ${name} auf ${t.server.label} – läuft gleichzeitig` },
          icon(ICON.plus, "sc-ico"),
        )
      : null,
  ];
}

/** An empty real track (stored, nothing on it). */
function emptyEl(t: PlanTrack): HTMLElement {
  return h(
    "div",
    { class: "sc-dropzone" },
    icon(ICON.plus, "sc-ico"),
    h("b", {}, "Story hierher ziehen"),
    h("span", { class: "sc-dim" }, t.state === "offline" ? `${t.server.label} ist offline` : t.state === "free" ? "startet sofort" : `${trackLabel(t)} – sie startet, sobald es weitergeht`),
  );
}

/** The phone's selected track: „<Rechner> <projekt> Spur N“, state, config, ⚙ and its numbered stories. */
function trackEl(d: ProjectView, m: PlanMachine, t: PlanTrack): HTMLElement {
  const [settings] = trackTools(d, m, t, false);
  return h(
    "section",
    {
      class: "sc-lane phone",
      "aria-label": `${t.server.label} · ${d.project?.name ?? d.slug} · Spur ${t.id}`,
      "data-column": colKey("lane", d.slug, refOf(t)),
      "data-slug": d.slug,
      "data-state": shownState(t),
    },
    h(
      "header",
      { class: "sc-lane-head" },
      h(
        "span",
        { class: "sc-lane-main" },
        h(
          "span",
          { class: "sc-lane-row" },
          h("span", { class: "sc-dot", "data-state": shownState(t) }),
          h("b", { class: "sc-lane-name" }, t.server.label),
          projectTag(d.slug),
          h("b", { class: "sc-lane-spur" }, `Spur ${t.id}`),
          h("span", { class: "sc-dim" }, "Reihenfolge ↓"),
          h("span", { class: "sc-state", "data-state": stateTone(t) }, stateText(t)),
        ),
        h("span", { class: "sc-config" }, configLine(d.slug, t.server.id)),
      ),
      settings,
    ),
    noteOf(t, m),
    h("ol", { class: "sc-queue", "data-list": true }, ...(t.segments.length ? t.segments.map((s, i) => segmentEl(d, t, s, i)) : [h("li", { class: "sc-empty" }, emptyEl(t))])),
  );
}

// ---- the machines (desktop): „Karten“ or „Tabelle“ (Recto sandcastle-alle-3)

/** A waiting story in a track card or a table row: key and title on one line, test wishes, ⋯. */
function storyRow(slug: string, s: PlanStory, from: TrackRef): HTMLElement {
  const id = cardId(slug, from, s.key);
  cardRefs.set(id, { slug, key: s.key, from, locked: false });
  const title = withoutKey(s.title, s.key);
  return h(
    "article",
    { class: "sc-qrow", "data-card": id, tabindex: 0, title },
    h("span", { class: "sc-key" }, s.key),
    h("span", { class: "sc-qrow-title" }, title),
    flagIcons(s.flags),
    h("button", { class: "sc-more", "data-act": "menu", "aria-label": `${s.key}: Menü` }, icon(ICON.more, "sc-ico")),
  );
}

/** A track card's waiting segments from `first` on (an ordered drop list): a story per line, a linked group boxed,
 *  the interrupted one as its card; the first few, then „+ N weitere Stories“. */
function queueEl(d: ProjectView, t: PlanTrack, first: number): HTMLElement {
  const segs = t.segments.slice(first);
  const all = queueShown.has(refKey(d.slug, refOf(t)));
  const shown = all ? segs : segs.slice(0, QUEUE_FIRST);
  const rest = segs.slice(shown.length).reduce((n, s) => n + s.stories.length, 0);
  return h(
    "div",
    { class: "sc-tqueue" },
    h(
      "ol",
      { class: "sc-tlist", "data-list": true },
      ...shown.map((seg, j) => {
        const i = first + j;
        const [one] = seg.stories;
        return h(
          "li",
          {},
          seg.stories.length > 1
            ? groupEl(
                d.slug,
                t,
                i,
                seg.stories.map((s) => storyRow(d.slug, s, refOf(t))),
              )
            : one && i === 0 && isInterrupted(t)
              ? nowEl(d, t, seg, false)
              : one
                ? storyRow(d.slug, one, refOf(t))
                : null,
        );
      }),
    ),
    rest || (all && segs.length > QUEUE_FIRST)
      ? h("button", { class: "link sc-tmore", "data-act": "queue-more", ...trackAt(d.slug, t) }, rest ? `+ ${plural(rest, "weitere Story", "weitere Stories")}` : "weniger zeigen")
      : null,
  );
}

/** What the run does now: the roles at work („🔨 #3871“), else its round, else „Vorbereitung“; nothing while it waits. */
function nowWork(d: ProjectView, t: PlanTrack, seg: PlanSegment): HTMLElement[] {
  if (t.run?.status === "waiting") return [];
  const kids = seg.stories.flatMap((s) => kidsOf(d, s, t.run));
  const pills = rolePills(kids);
  return pills.length ? pills : [h("span", { class: "sc-role" }, icon(ICON.hammer, "sc-ico"), roundWord(t.run, kids) || "Vorbereitung")];
}

/** The running or waiting segment on top of a track card – or, not `locked`, the story an interrupted run left –: each
 *  story with its children's bar, the agent's question. */
function nowEl(d: ProjectView, t: PlanTrack, seg: PlanSegment, locked = true): HTMLElement {
  const key = seg.stories[0]?.key ?? "";
  const id = cardId(d.slug, refOf(t), key);
  cardRefs.set(id, { slug: d.slug, key, from: refOf(t), locked });
  return h(
    "article",
    { class: "sc-tnow", "data-card": id, tabindex: 0, title: locked ? "Läuft schon – bleibt an seinem Platz" : undefined },
    ...seg.stories.map((s) => {
      const kids = kidsOf(d, s, t.run);
      const merged = `${kids.filter((k) => k.status === "merged").length}/${kids.length} gemergt`;
      return h(
        "span",
        { class: "sc-tnow-story" },
        h(
          "span",
          { class: "sc-tnow-line" },
          h("span", { class: "sc-key" }, s.key),
          h("span", { class: "sc-tnow-title" }, withoutKey(s.title, s.key)),
          flagIcons(s.flags),
          kids.length ? h("span", { class: "sc-dim" }, merged) : null,
          locked ? null : h("button", { class: "sc-more", "data-act": "menu", "aria-label": `${s.key}: Menü` }, icon(ICON.more, "sc-ico")),
        ),
        kids.length ? kidBar(kids, `${s.key}: ${merged}`) : null,
      );
    }),
    t.run?.status === "waiting" ? h("span", { class: "sc-question" }, icon(ICON.message, "sc-ico"), h("span", {}, t.run.agent?.say || "Der Agent wartet auf deine Antwort.")) : null,
  );
}

const dotEl = (t: PlanTrack) => h("span", { class: "sc-dot", "data-state": shownState(t) });

/**
 * A busy track as a card (Recto `sandcastle-alle-3` „Laufplan · Karten“): project, track, config, state with its
 * time, ⚙ ＋; its note; the running story with what is at work and the track's action; the stories after it.
 */
function trackCard(d: ProjectView, bt: BlockTrack, addable: boolean): HTMLElement {
  const { machine: m, track: t } = bt;
  const now = t.segments[0]?.started ? t.segments[0] : undefined;
  const foot = footOf(d.slug, t);
  const answer = answerBtn(t);
  const work = now ? nowWork(d, t, now) : [];
  const footRow = foot || answer || work.length ? h("div", { class: "sc-tfoot" }, ...work, h("span", { class: "sc-grow" }), answer, foot) : null;
  return h(
    "section",
    {
      class: "sc-tcard",
      "aria-label": `${t.server.label} · ${bt.project} · Spur ${t.id}`,
      "data-column": colKey("lane", d.slug, refOf(t)),
      "data-slug": d.slug,
      "data-state": shownState(t),
    },
    h(
      "header",
      { class: "sc-tcard-head" },
      dotEl(t),
      projectTag(d.slug),
      h("b", {}, `Spur ${t.id}`),
      h("span", { class: "sc-config" }, configLine(d.slug, t.server.id)),
      h("span", { class: "sc-state", "data-state": stateTone(t) }, stateLine(t)),
      ...trackTools(d, m, t, addable),
    ),
    noteOf(t, m),
    now ? nowEl(d, t, now) : null,
    now ? footRow : null,
    queueEl(d, t, now ? 1 : 0),
    now ? null : footRow,
  );
}

/** A free track as a chip: „<projekt> Spur 2 frei – Story hierher ziehen“, ⚙ (＋; ✕ on an empty later track). */
function trackChip(d: ProjectView, bt: BlockTrack, addable: boolean): HTMLElement {
  const { machine: m, track: t } = bt;
  const [settings, add] = trackTools(d, m, t, addable);
  return h(
    "div",
    {
      class: "sc-tchip",
      role: "group",
      "aria-label": `${t.server.label} · ${bt.project} · Spur ${t.id}`,
      "data-column": colKey("chip", d.slug, refOf(t)),
      "data-slug": d.slug,
      "data-state": shownState(t),
    },
    dotEl(t),
    projectTag(d.slug),
    h("span", { class: "sc-tchip-spur" }, `Spur ${t.id}`),
    h("span", { class: "sc-dim sc-tchip-text" }, t.state === "free" && takesStories(m) ? "frei – Story hierher ziehen" : stateText(t)),
    settings,
    ...actButtons(d.slug, t),
    add,
  );
}

/** A missing checkout: „<projekt> fehlt auf <Rechner> – einrichten“ (the existing setup flow). `card`: inside the
 *  phone's „Frei“ button while a story hangs – the words only, no button in a button. */
function missingEl(slot: FreeSlot, b: MachineBlock, card = false): HTMLElement {
  return h(
    "div",
    { class: `sc-missing${card ? " card" : ""}` },
    icon(ICON.alert, "sc-ico"),
    h(
      "span",
      {},
      `${slot.project} fehlt auf ${b.server.label} – `,
      card
        ? h("span", { class: "link sc-setup-link" }, "einrichten")
        : h("button", { class: "link sc-setup-link", "data-act": "setup", "data-slug": slot.slug, "data-server": b.server.id }, "einrichten"),
    ),
  );
}

/**
 * What a machine's drop chip says: at rest „＋ Story hierher ziehen – startet in der nächsten freien Spur“ (or why it
 * takes none – offline, no visible project checked out, an old hollr); while a story of a project hangs (`slots` = its
 * one slot) „Hier ablegen – startet sofort als <projekt> · Spur N“ or the missing checkout.
 */
function freeChipBody(b: MachineBlock, slots: readonly FreeSlot[], dragged = false): HTMLElement {
  const label = b.server.label;
  const say = (tone: string, ico: string, text: string) => h("span", { class: `sc-free-in${tone}` }, icon(ico, "sc-ico"), text);
  if (b.state === "offline") return say(" off", ICON.wifiOff, `${label} ist offline`);
  const ok = slots.filter((s) => !s.missing && !s.pending);
  if (!ok.length) {
    if (slots.some((s) => s.pending)) return say(" off", ICON.loader, `Projekte auf ${label} werden geladen …`);
    const [only] = slots;
    return only && slots.length === 1 ? missingEl(only, b) : say(" off", ICON.alert, `Kein sichtbares Projekt ist auf ${label} ausgecheckt`);
  }
  const target = ok.find((s) => s.target)?.target;
  if (!target) return say(" off", ICON.alert, `hollr auf ${label} aktualisieren – erst dann startet hier eine Story`);
  const [one] = ok;
  if (dragged && one) return say(" on", ICON.plus, `Hier ablegen – startet sofort als ${one.project} · Spur ${target.track}`);
  return say("", ICON.plus, b.tracks.length ? "Story hierher ziehen – startet in der nächsten freien Spur" : "Story hierher ziehen – legt die erste Spur an und startet sofort");
}

/** A machine as a drop target („Frei“): the story starts at once in its project's next free track there. */
function freeChip(b: MachineBlock): HTMLElement {
  return h(
    "div",
    { class: "sc-free-chip", role: "group", "data-column": freeKey("free", b.server.id), "data-free": b.server.id, "data-state": b.state, "aria-label": `${b.server.label}: Story hierher ziehen` },
    freeChipBody(b, b.free),
  );
}

/** The table's machine cell while a story hangs: where a drop there goes, in a few words. */
function freeShort(slot: FreeSlot): string {
  if (slot.missing) return `${slot.project} fehlt hier`;
  if (slot.pending) return "lädt …";
  return slot.target ? `＋ Spur ${slot.target.track}` : "hollr aktualisieren";
}

/** Each project's last track on the machine carries „＋ Weitere Spur“. */
const lastOfProject = (b: MachineBlock, bt: BlockTrack) => b.tracks.filter((x) => x.slug === bt.slug).at(-1) === bt;

/** The element under `key`, rebuilt only when its signature changed (a poll keeps what it did not touch). */
function cached(key: string, sig: unknown, make: () => HTMLElement): HTMLElement {
  const s = JSON.stringify(sig);
  let c = columnEls.get(key);
  if (c?.sig !== s) {
    c = { sig: s, el: make() };
    columnEls.set(key, c);
  }
  return c.el;
}

/** What a track's card, chip or row shows: the track, its machine and config, the project, the clock. */
const trackSig = (bt: BlockTrack, addable: boolean) => [
  bt.track,
  addable,
  bt.machine.old,
  bt.machine.state,
  configLine(bt.slug, bt.track.server.id),
  bt.project,
  queueShown.has(refKey(bt.slug, refOf(bt.track))),
  hasHost(),
  Math.floor(Date.now() / 60_000),
];

/** A band per machine („Karten“): its summary, busy tracks as cards, free ones as chips, its drop chip. */
function machineEl(b: MachineBlock): HTMLElement {
  const sig = JSON.stringify([b.server, b.state, machineSummary(b)]);
  let m = machineEls.get(b.server.id);
  if (!m) {
    const head = h("header", { class: "sc-machine-head" });
    const body = h("div", { class: "sc-machine-body" });
    m = { sig: "", el: h("section", { class: "sc-machine", "data-server": b.server.id }, head, body), head, body, brk: h("span", { class: "sc-break", "aria-hidden": "true" }) };
    machineEls.set(b.server.id, m);
  }
  if (m.sig !== sig) {
    m.sig = sig;
    m.el.setAttribute("aria-label", b.server.label);
    fill(m.head, h("span", { class: "sc-dot", "data-state": b.state === "ok" ? "online" : "offline" }), h("b", {}, b.server.label), h("span", { class: "sc-dim" }, machineSummary(b)));
  }
  // busy tracks first, then – on a line of their own – the free ones and the machine's drop chip
  const tracks = b.tracks.filter((bt) => viewOf(bt.slug));
  const item = (bt: BlockTrack) => {
    const addable = lastOfProject(b, bt);
    const compact = isCompact(bt.track);
    const d = viewOf(bt.slug) as ProjectView;
    return cached(`${compact ? "chip" : "card"}\u0001${refKey(bt.slug, refOf(bt.track))}`, trackSig(bt, addable), () => (compact ? trackChip(d, bt, addable) : trackCard(d, bt, addable)));
  };
  const cards = tracks.filter((bt) => !isCompact(bt.track)).map(item);
  reconcile(m.body, [
    ...cards,
    ...(cards.length ? [m.brk] : []),
    ...tracks.filter((bt) => isCompact(bt.track)).map(item),
    cached(`free\u0001${b.server.id}`, [b.state, b.free, b.server.label, b.tracks.length > 0], () => freeChip(b)),
  ]);
  return m.el;
}

/** The machine's cell over its rows („Tabelle“): its name; a drop there goes to the machine, as on its drop chip. */
function machineCell(b: MachineBlock, span: number): HTMLElement {
  return h(
    "td",
    { class: "sc-tmachine", rowspan: span, "data-column": freeKey("free", b.server.id), title: `${b.server.label}: Story hierher ziehen – startet in der nächsten freien Spur` },
    h("span", { class: "sc-tmachine-name" }, b.server.label),
    b.state === "offline" ? h("span", { class: "sc-dim" }, " · offline") : null,
    h("span", { class: "sc-tfree", "data-free": b.server.id }),
  );
}

/** The Story cell: the running story with its bar and what is at work, the next waiting one, a free track's drop field. */
function storyCell(d: ProjectView, t: PlanTrack): (HTMLElement | null)[] {
  if (t.cleanup) return [cleanupBox(t.cleanup)];
  const [seg] = t.segments;
  if (!seg) {
    const takes = takesStories(machineOf(d.slug, t.server.id));
    return [
      h(
        "span",
        { class: "sc-tdrop" },
        t.state === "offline"
          ? `${t.server.label} ist offline`
          : !takes
            ? t.state === "setup"
              ? trackLabel(t)
              : `hollr auf ${t.server.label} aktualisieren`
            : t.state === "free"
              ? "Story hierher ziehen – startet sofort"
              : `Story hierher ziehen – ${trackLabel(t)}`,
      ),
    ];
  }
  if (!seg.started) {
    const open = (isInterrupted(t) ? (interruptedOpen(t.halt) ?? []) : []).map((n) => `#${n}`);
    return [
      ...seg.stories.map((s) => storyRow(d.slug, s, refOf(t))),
      open.length ? h("span", { class: "sc-dim sc-topen" }, `offen: ${open.slice(0, 3).join(" ")}${open.length > 3 ? ` + ${open.length - 3}` : ""}`) : null,
    ];
  }
  const [s] = seg.stories;
  const key = s?.key ?? "";
  const id = cardId(d.slug, refOf(t), key);
  cardRefs.set(id, { slug: d.slug, key, from: refOf(t), locked: true });
  const kids = seg.stories.flatMap((x) => kidsOf(d, x, t.run));
  const merged = `${kids.filter((k) => k.status === "merged").length}/${kids.length}`;
  return [
    h(
      "article",
      { class: "sc-tnow", "data-card": id, tabindex: 0, title: "Läuft schon – bleibt an seinem Platz" },
      h(
        "span",
        { class: "sc-tnow-line" },
        h("span", { class: "sc-key" }, key),
        h("span", { class: "sc-tnow-title" }, s ? withoutKey(s.title, s.key) : ""),
        seg.stories.length > 1 ? h("span", { class: "sc-dim" }, `+ ${seg.stories.length - 1} verbunden`) : null,
      ),
      h("span", { class: "sc-tprog" }, kids.length ? kidBar(kids, `${merged} gemergt`) : null, h("span", { class: "sc-dim" }, merged), ...nowWork(d, t, seg)),
    ),
  ];
}

/**
 * A track's row (Recto `sandcastle-alle-3` „Laufplan · Tabelle“): Spur, Zustand (its note as the tooltip), Story,
 * Danach, ⚙ and the track's action; the row takes a story of its project – at the end, a free track starts it.
 */
function trackRow(d: ProjectView, r: TableRow, bt: BlockTrack, addable: boolean): HTMLElement {
  const { machine: m, track: t } = bt;
  const later = laterStories(t);
  const [settings, add] = trackTools(d, m, t, addable);
  const why = t.run?.status === "waiting" ? (t.run.agent?.say ?? undefined) : noteOf(t, m)?.textContent;
  // the card's foot says it („hält danach an“ beside „Doch weiter“); the table has only the icon, so the state does
  const after = t.state === "running" || t.state === "waiting" ? trackActs(t).note?.text : undefined;
  return h(
    "tr",
    { class: "sc-trow", "data-column": colKey("row", d.slug, refOf(t)), "data-slug": d.slug, "data-state": shownState(t), "aria-label": `${t.server.label} · ${bt.project} · Spur ${t.id}` },
    r.first ? machineCell(r.block, r.span) : null,
    h("td", { class: "sc-tspur" }, h("span", { class: "sc-lane-row" }, projectTag(d.slug), h("span", {}, `Spur ${t.id}`))),
    h("td", { title: why || undefined }, h("span", { class: "sc-tstate" }, dotEl(t), h("span", { class: "sc-state", "data-state": stateTone(t) }, stateLine(t), after ? h("span", { class: "sc-dim" }, ` · ${after}`) : null))),
    h("td", { class: "sc-tstory" }, ...storyCell(d, t)),
    h("td", { class: "sc-tlater" }, h("span", { class: "sc-dim" }, later ? `+ ${plural(later, "Story", "Stories")}` : isCompact(t) ? "" : "–")),
    h(
      "td",
      { class: "sc-tact" },
      h(
        "span",
        { class: "sc-tact-in" },
        settings,
        ...(t.cleanup ? [cleanupFoot(d.slug, t, t.cleanup)] : actButtons(d.slug, t)),
        t.run?.status === "waiting" && t.run.pane && hasHost()
          ? h("button", { class: "sc-icon-btn primary", "data-act": "answer", "data-server": t.server.id, "data-pane": t.run.pane, "aria-label": "Antworten", title: "Antworten" }, icon(ICON.message, "sc-ico"))
          : null,
        add,
      ),
    ),
  );
}

/** A machine without a track: one row, its summary and its drop chip. */
function machineRow(b: MachineBlock): HTMLElement {
  return h(
    "tr",
    { class: "sc-trow sc-tnone" },
    h(
      "td",
      { colspan: 6 },
      h(
        "div",
        { class: "sc-tnone-in" },
        h("span", { class: "sc-dot", "data-state": b.state === "ok" ? "online" : "offline" }),
        h("span", {}, h("b", {}, b.server.label), ` · ${machineSummary(b)}`),
        h("span", { class: "sc-grow" }),
        freeChip(b),
      ),
    ),
  );
}

/** „Tabelle“: a row per track, the machine's cell over its rows, a machine without tracks as one row. */
function tableView(d: Derived): HTMLElement {
  if (!tableEl) {
    tbodyEl = h("tbody");
    const th = (text: string) => h("th", { scope: "col" }, text);
    tableEl = h(
      "div",
      { class: "sc-tbox" },
      h("table", { class: "sc-table" }, h("thead", {}, h("tr", {}, th("Rechner"), th("Spur"), th("Zustand"), th("Story"), th("Danach"), h("th", { scope: "col", "aria-label": "Aktionen" }))), tbodyEl),
    );
  }
  const rows = tableRows(d.machines).flatMap((r) => {
    const bt = r.track;
    if (!bt) return [cached(`m\u0001${r.block.server.id}`, [r.block.server, r.block.state, r.block.free, machineSummary(r.block)], () => machineRow(r.block))];
    const v = viewOf(bt.slug);
    if (!v) return [];
    const addable = lastOfProject(r.block, bt);
    return [cached(`row\u0001${refKey(bt.slug, refOf(bt.track))}`, [...trackSig(bt, addable), r.first, r.span, r.block.server, r.block.state], () => trackRow(v, r, bt, addable))];
  });
  reconcile(tbodyEl, rows);
  return tableEl;
}

// ---- Bereit (grouped by project)

interface ReadyGroup {
  slug: string;
  lists: ReadyLists;
}

function readyGroups(d: Derived): ReadyGroup[] {
  return [...d.views.values()].map((v) => {
    const planned = plannedIssues(v.plan);
    return { slug: v.slug, lists: readyLists(state.jiras.get(v.slug)?.tickets ?? [], (n) => planned.has(n), v.project?.jira.states.selected ?? null) };
  });
}

/** A project's „Bereit“ stories: heading with tag and count (folds, persisted), the first few, „+ N weitere“. */
function readyGroupEl(g: ReadyGroup, phone: boolean): HTMLElement {
  const list = g.lists.ready;
  const open = list.length > 0 && !closedGroups().includes(g.slug);
  const shown = moreShown.has(g.slug) ? list : list.slice(0, READY_FIRST);
  const name = projectName(g.slug);
  return h(
    "div",
    { class: "sc-rgroup" },
    h(
      "button",
      { class: "sc-rgroup-head", "data-act": "group", "data-slug": g.slug, "aria-expanded": String(open), disabled: !list.length, title: open ? `${name} einklappen` : `${name} aufklappen` },
      icon(open ? ICON.chevDown : ICON.chevRight, "sc-ico"),
      phone ? h("b", {}, name) : projectTag(g.slug),
      h("span", { class: "sc-rcount" }, list.length),
      !list.length ? h("span", { class: "sc-dim sc-rnote" }, "nichts bereit") : phone && open ? h("span", { class: "sc-dim sc-rnote" }, "Reihenfolge des Projekts") : null,
    ),
    open
      ? h(
          "ul",
          { class: "sc-rgroup-list" },
          ...shown.map((s) => h("li", {}, storyCard(g.slug, { key: s.key, title: s.title, total: s.total }, null, { tag: true, kids: phone }))),
        )
      : null,
    open && shown.length < list.length ? h("button", { class: "link sc-rmore", "data-act": "more", "data-slug": g.slug }, `+ ${list.length - shown.length} weitere`) : null,
  );
}

/** „Zu grillen“ / „Ohne Story“ of every visible project, folded; each ticket opens in the Tickets view. */
function foldEl(key: keyof typeof folds, label: string, groups: readonly ReadyGroup[]): HTMLElement {
  const items: [string, ReadyStory][] = groups.flatMap((g) => g.lists[key].map((s): [string, ReadyStory] => [g.slug, s]));
  const several = groups.length > 1;
  return h(
    "div",
    { class: "sc-fold" },
    h(
      "button",
      { class: "sc-fold-btn", "data-act": "fold", "data-fold": key, "aria-expanded": String(folds[key]) },
      icon(folds[key] ? ICON.chevDown : ICON.chevRight, "sc-ico"),
      h("span", {}, label),
      h("span", { class: "sc-count" }, items.length),
    ),
    folds[key]
      ? h(
          "ul",
          { class: "sc-fold-list" },
          ...items.map(([slug, s]) =>
            h("li", {}, h("button", { class: "sc-fold-item", "data-act": "ticket", "data-slug": slug, "data-key": s.key }, several ? projectTag(slug) : null, h("span", { class: "sc-key" }, s.key), " ", s.title)),
          ),
        )
      : null,
  );
}

const readyTotal = (groups: readonly ReadyGroup[]) => groups.reduce((n, g) => n + g.lists.ready.length, 0);

function readyBody(groups: readonly ReadyGroup[], phone: boolean): HTMLElement[] {
  return groups.length && readyTotal(groups)
    ? groups.map((g) => readyGroupEl(g, phone))
    : [h("p", { class: "sc-dim sc-pad" }, groups.length ? "Nichts bereit – erst grillen (Tickets)." : "Projekte werden gesucht …")];
}

function renderReady(groups: readonly ReadyGroup[]): void {
  const sig = JSON.stringify([groups, folds, closedGroups(), [...moreShown]]);
  if (sig === readySig) return;
  readySig = sig;
  fill(
    readyEl,
    h(
      "header",
      { class: "sc-ready-head" },
      h("span", {}, h("b", {}, "Bereit"), " ", h("span", { class: "sc-dim" }, readyTotal(groups))),
      h("span", { class: "sc-dim" }, "gegrillt, keiner Maschine zugeteilt"),
    ),
    h("div", { class: "sc-ready-list", "data-list": true }, ...readyBody(groups, false)),
    h("div", { class: "sc-ready-folds" }, foldEl("grill", "Zu grillen", groups), foldEl("noStory", "Ohne Story", groups)),
  );
}

// ---- render

const layout = (): PlanLayout => planLayout(prefGet("planLayout"));

function paintLayout(): void {
  for (const b of layoutEl?.querySelectorAll<HTMLElement>("[data-layout]") ?? []) {
    const on = b.dataset.layout === layout();
    b.classList.toggle("active", on);
    b.setAttribute("aria-checked", String(on));
  }
}

/** „Karten | Tabelle“ by the view tabs (Recto `sandcastle-alle-3`): the Laufplan's desktop layout, kept in the prefs. */
export function layoutSwitch(): HTMLElement {
  if (layoutEl) return layoutEl;
  const pickLayout = (value: PlanLayout) => {
    prefSet("planLayout", value);
    paintLayout();
    renderPlan();
  };
  layoutEl = h(
    "div",
    { class: "tabs sc-layout", role: "radiogroup", "aria-label": "Ansicht des Laufplans", title: "Ansicht des Laufplans" },
    h("button", { class: "tab", role: "radio", "data-layout": "cards", onclick: () => pickLayout("cards") }, "Karten"),
    h("button", { class: "tab", role: "radio", "data-layout": "table", onclick: () => pickLayout("table") }, "Tabelle"),
  );
  paintLayout();
  return layoutEl;
}

export function renderPlan(): void {
  if (!root || dragging()) return;
  const d = derive();
  last = d;
  const groups = readyGroups(d);
  const nothing = d.machines.every((b) => !b.tracks.length);
  const all = projects();
  const picked = visibleProjects();
  const narrow = isNarrow();
  hintEl.hidden = nothing && !narrow;
  hintEl.replaceChildren(
    icon(ICON.arrowRight, "sc-ico"),
    picked.length < all.length
      ? `Gefiltert auf ${listText(picked.map((p) => p.name))} · die Auswahl bleibt gespeichert`
      : narrow
        ? "Alle Projekte nebeneinander · je Maschine ihre Spuren · „Frei“ startet eine Story in der nächsten freien Spur ihres Projekts"
        : "Alle Projekte · je Rechner seine Spuren, nur so groß wie nötig · eine Story auf eine freie Spur oder einen Rechner ziehen startet sie",
  );
  renderIntro(nothing && !narrow && d.machines.length > 0);
  wideEl.hidden = narrow;
  narrowEl.hidden = !narrow;
  if (narrow) renderPhone(d, groups);
  else {
    renderReady(groups);
    reconcile(
      lanesEl,
      !d.machines.length ? [h("p", { class: "sc-dim sc-pad" }, "Rechner werden gesucht …")] : layout() === "table" ? [tableView(d)] : d.machines.map(machineEl),
    );
  }
  renderStory();
}

function renderIntro(show: boolean): void {
  introEl.hidden = !show;
  if (!show || introEl.firstChild) return;
  const step = (n: number, title: string, text: string) => h("div", { class: "sc-intro-step" }, h("span", { class: "sc-num" }, n), h("span", {}, h("b", {}, title), h("span", { class: "sc-dim" }, text)));
  fill(
    introEl,
    step(1, "Story auf einen Rechner ziehen", "Sie startet sofort in einer Spur ihres Projekts. Mehrere Spuren bauen gleichzeitig."),
    step(2, "Weitere darunter ziehen", "Oben zuerst. Zwei verbinden = ein PR."),
    step(3, "Anhalten, wann du willst", "Die laufende Story wird fertig, danach ▷ Fortsetzen."),
  );
}

/** The phone's lane keeps where its list was scrolled to when the same track is drawn again (a poll changed it). */
function restoreTop(lane: Element, top: number): void {
  const q = top ? lane.querySelector(".sc-queue") : null;
  if (q) q.scrollTop = top;
}

// ---- phone

function stripCard(d: ProjectView, t: PlanTrack, on: boolean): HTMLElement {
  const run = t.segments.find((s) => s.started);
  const halted = isInterrupted(t) ? t.segments[0] : undefined;
  const kids = run ? run.stories.flatMap((s) => kidsOf(d, s, t.run)) : halted ? halted.stories.flatMap((s) => kidsOf(d, s, null)) : [];
  // the run's own issues, as the run card's foot and Läufe & Grills count them; the bar shows all children
  const p = t.run?.progress;
  const count = p?.total ? `${p.merged}/${p.total}` : `${kids.filter((k) => k.status === "merged").length}/${kids.length}`;
  const waiting = t.segments.filter((s) => !s.started).length;
  // waiting: the state alone („wartet auf dich“), the bar shows the progress
  const sub = (run || halted) && t.state !== "waiting" ? `${stateText(t)} · ${count}` : t.state === "paused" && waiting ? `${stateText(t)} · ${waiting}` : stateText(t);
  return h(
    "button",
    {
      class: `sc-strip-card${on ? " on" : ""}`,
      "data-act": "pick",
      "data-slug": d.slug,
      "data-server": t.server.id,
      "data-track": t.id,
      "data-column": colKey("strip", d.slug, refOf(t)),
      "data-state": shownState(t),
    },
    h("span", { class: "sc-lane-row" }, h("span", { class: "sc-dot", "data-state": shownState(t) }), projectTag(d.slug), h("b", {}, `Spur ${t.id}`)),
    h("span", { class: "sc-state", "data-state": stateTone(t) }, sub),
    kids.length ? kidBar(kids, `${count} gemergt`, true) : h("span", { class: "sc-bar mini" }, h("span", { class: "seg empty" })),
  );
}

/** The phone's „Frei“ card: at rest „＋ Frei“ (a tap opens „Bereit“); while a story hangs what a drop there does. */
function freeCardBody(b: MachineBlock, slot: FreeSlot | null, dragged: boolean): (HTMLElement | string)[] {
  if (b.state === "offline") return [h("b", {}, "Frei"), h("span", { class: "sc-state" }, "offline")];
  if (!dragged || !slot) {
    const none = b.free.every((s) => s.missing || !s.target);
    const state = b.free.some((s) => s.pending) && none ? "lädt …" : none ? "nichts ausgecheckt" : "";
    return [h("span", { class: "sc-lane-row" }, icon(ICON.plus, "sc-ico"), h("b", {}, "Frei")), state ? h("span", { class: "sc-state" }, state) : ""];
  }
  if (slot.missing) return [missingEl(slot, b, true)];
  if (slot.pending) return [h("b", {}, "Frei"), h("span", { class: "sc-state" }, "lädt …")];
  if (!slot.target) return [h("b", {}, "Frei"), h("span", { class: "sc-state" }, "hollr aktualisieren")];
  return [h("span", { class: "sc-lane-row" }, icon(ICON.plus, "sc-ico"), h("b", {}, "Frei")), h("span", { class: "sc-state" }, "startet sofort")];
}

function phoneMachine(b: MachineBlock, sel: BlockTrack | undefined): HTMLElement {
  return h(
    "section",
    { class: "sc-pm", "data-server": b.server.id },
    h(
      "span",
      { class: "sc-lane-row sc-pm-head" },
      h("span", { class: "sc-dot", "data-state": b.state === "ok" ? (b.tracks.some((x) => x.track.state === "running") ? "running" : "online") : "offline" }),
      h("b", {}, b.server.label),
      h("span", { class: "sc-dim" }, machineSummary(b).replace(/^dieser Mac · /, "")),
    ),
    h(
      "div",
      { class: "sc-pm-row" },
      ...b.tracks.flatMap((bt) => {
        const d = viewOf(bt.slug);
        return d ? [stripCard(d, bt.track, bt === sel)] : [];
      }),
      h(
        "button",
        { class: "sc-strip-card sc-strip-free", "data-act": "sheet", "data-column": freeKey("sfree", b.server.id), "data-free": b.server.id, "aria-label": `${b.server.label}: Frei` },
        ...freeCardBody(b, null, false),
      ),
    ),
  );
}

function renderPhone(d: Derived, groups: readonly ReadyGroup[]): void {
  const tracks = d.machines.flatMap((b) => b.tracks);
  const sel = tracks.find((bt) => refKey(bt.slug, refOf(bt.track)) === selected()) ?? tracks[0];
  const selView = sel && viewOf(sel.slug);
  const sig = JSON.stringify([
    d.machines.map((b) => [b.server, b.state, b.free, b.tracks.map((x) => [x.slug, x.track, x.machine.old])]),
    sel ? refKey(sel.slug, refOf(sel.track)) : "",
    groups,
    sheetOpen,
    folds,
    closedGroups(),
    [...moreShown],
    sel ? configLine(sel.slug, sel.track.server.id) : "",
    Math.floor(Date.now() / 60_000),
  ]);
  if (sig === narrowSig) return;
  narrowSig = sig;
  stripCapEl.replaceChildren(icon(ICON.move, "sc-ico"), "Spuren je Maschine · seitlich wischen");
  reconcile(stripEl, d.machines.map((b) => phoneMachine(b, sel)));
  if (sel && selView) {
    const top = laneHostEl.querySelector(".sc-queue")?.scrollTop ?? 0;
    const lane = trackEl(selView, sel.machine, sel.track);
    fill(laneHostEl, lane);
    // the same track again: where its list was scrolled to (another track starts at the top)
    const key = refKey(sel.slug, refOf(sel.track));
    if (laneHostEl.dataset.track === key) restoreTop(lane, top);
    laneHostEl.dataset.track = key;
  } else
    fill(
      laneHostEl,
      h("p", { class: "sc-dim sc-pad" }, d.machines.length ? "Noch keine Spur – eine Story aus „Bereit“ auf „Frei“ einer Maschine ziehen startet sie sofort." : "Rechner werden gesucht …"),
    );
  const foot = sel ? footOf(sel.slug, sel.track) : null;
  fill(
    footEl,
    foot ? foot : h("span", { class: "sc-grow" }),
    h(
      "button",
      { class: `btn sc-ready-btn${sheetOpen ? " on" : ""}`, "data-act": "sheet", "aria-expanded": String(sheetOpen) },
      icon(ICON.plus, "sc-ico"),
      "Bereit",
      h("span", { class: "sc-count" }, readyTotal(groups)),
    ),
  );
  sheetEl.hidden = !sheetOpen;
  if (sheetOpen)
    fill(
      sheetEl,
      h("button", { class: "sc-handle", "data-act": "sheet", "aria-label": "Bereit schließen" }),
      h(
        "header",
        { class: "sc-ready-head" },
        h("span", {}, h("b", {}, "Bereit"), " ", h("span", { class: "sc-dim" }, readyTotal(groups))),
        h("span", { class: "sc-dim" }, `gegrillt, noch keiner Spur zugeteilt${groups.length > 1 ? " · alle Projekte" : ""}`),
      ),
      h("div", { class: "sc-ready-list", "data-list": true }, ...readyBody(groups, true)),
      h("p", { class: "sc-sheet-hint" }, icon(ICON.arrowRight, "sc-ico"), "Halten und nach oben auf eine Spur des eigenen Projekts ziehen – oder auf „Frei“, dann startet sie sofort."),
    );
}

// ---- story menu

function storyMenu(ref: CardRef, anchor: Element): void {
  const { slug, from } = ref;
  const t = trackOf(slug, from);
  const hit = t && findStory(t.segments, ref.key);
  if (!from || !t || !hit) return;
  const story = hit.story;
  const next = nextKey(t.segments, ref.key);
  const body = h("div", { class: "sc-menu" });
  let close = () => {};
  const done = (p: Promise<unknown>) => {
    close();
    return p;
  };
  const flagRow = (key: keyof TicketFlags, ico: string, label: string) => {
    const box = h("input", { type: "checkbox", checked: story.flags[key] });
    box.addEventListener("change", () => setStoryFlags(slug, from.server, story.ns, normaliseFlags({ ...story.flags, [key]: box.checked }, key)).then(() => close()));
    return h("label", { class: "sc-menu-row switch" }, icon(ico, "sc-ico"), h("span", { class: "sc-grow" }, label), box);
  };
  const main = () =>
    fill(
      body,
      menuRow(ICON.link, "Mit nächster verbinden", { right: next ? `${next} · ein PR` : "", disabled: !next, run: () => done(linkStory(slug, from.server, from.track, ref.key)) }),
      menuRow(ICON.arrowRight, "Auf andere Spur", { chevron: true, run: others }),
      h("hr"),
      flagRow("deploy", ICON.globe, "Testserver"),
      flagRow("testnote", ICON.fileText, "Testnotiz"),
      flagRow("video", ICON.video, "Video"),
      h("hr"),
      menuRow(ICON.x, "Aus dem Plan nehmen", { danger: true, run: () => done(removeFromPlan(slug, from.server, from.track, ref.key)) }),
    );
  // the project's own tracks only: a story never leaves its repo
  const others = () => {
    const plan = viewOf(slug)?.plan ?? [];
    fill(
      body,
      menuRow(ICON.chevLeft, "Zurück", { run: main }),
      h("hr"),
      ...plan.flatMap((m) => [
        ...m.tracks
          .filter((x) => x !== t && takesStories(m))
          .map((x) => menuRow(ICON.arrowRight, `${x.server.label} · Spur ${x.id}`, { right: stateText(x), run: () => done(moveStoryTo(slug, ref.key, from, refOf(x), null)) })),
        ...(takesStories(m) ? [menuRow(ICON.plus, `Neue Spur auf ${m.server.label}`, { run: () => done(moveToNewTrack(slug, ref.key, from, m.server.id)) })] : []),
      ]),
    );
  };
  main();
  const title = isNarrow() ? h("header", { class: "sc-pop-title" }, h("b", {}, ref.key), h("span", { class: "sc-dim" }, withoutKey(story.title, ref.key))) : undefined;
  close = popover(anchor, body, { title });
}

// ---- settings

const PARALLEL_MAX = 6;
const AFTER_PR: Readonly<Record<Exclude<RunTest, "none">, { label: string; title: string }>> = {
  note: { label: "Testserver", title: "Stack auf workr – ohne ihn wird lokal am PR abgenommen" },
  instructions: { label: "Testnotiz", title: "Testanweisung samt Testdaten ans Ticket – braucht den Testserver" },
  video: { label: "Video", title: "Screencast nach der Testnotiz – sie ist sein Drehbuch" },
};
/** what the run does after its PR, as the ladder stands */
const AFTER_PR_TEXT: Readonly<Record<RunTest, string>> = {
  none: "Kein Testserver – abgenommen wird lokal am PR.",
  note: "Stack auf workr.",
  instructions: "Stack auf workr, dann die Testanweisung samt Testdaten ans Ticket.",
  video: "Stack auf workr, die Testanweisung samt Testdaten ans Ticket, dann der Screencast.",
};

/** A section of a modal column: „Bau-Agenten“ and what they do. */
const section = (label: string, caption: string, ...children: (HTMLElement | null)[]) =>
  h("section", { class: "sc-set-sec", "aria-label": label }, h("div", { class: "sc-set-h" }, h("b", {}, label), h("span", { class: "sc-cap" }, caption)), ...children);
const field = (label: string, ...children: (HTMLElement | null)[]) => h("div", { class: "sc-set-field" }, h("span", { class: "sc-set-label" }, label), ...children);

/**
 * „Lauf einstellen“ (Recto `sandcastle-alle-2` „Lauf einstellen · Fenster“, the form of sandcastle-neu-4 with the
 * machine's models): a centred modal, the build agents on the left – tool, model, how many issues at once – and on
 * the right what follows the PR and the model of the run's session; stored per project and machine, so every track
 * of the project there follows it. The machine is asked for its models when the form opens; one with an older hollr
 * answers none, and the form is the one from before them. No agent is pinned unless the user picks one here (or one
 * is stored): parallelism or the test server alone never store the model.
 */
export function settingsModal(slug: string, server: string, track: string): void {
  const p = projectOn(server, slug) ?? viewOf(slug)?.project;
  if (!p) return;
  const label = serverLabel(server);
  const stored = queueOf(slug, server)?.config ?? null;
  let cfg: StoredRunConfig = { ...(stored ?? defaultFormConfig(p)) };
  const agents = p.agents.length ? p.agents : [{ key: p.defaults.agent, label: p.defaults.agent, harness: "", model: "" }];
  const locked = p.testServer?.ok === false;
  if (locked) cfg.test = "none";
  const models = () => state.machineModels.get(server) ?? null;
  // a hollr without the `settings` gate wants a complete config: its agent is stored as before
  const legacy = () => state.noSettingsGate.has(server);
  const was = runSessionOf(slug, server);
  // the modal has room: the pick for this start is open from the start
  const session: ModelPick = { pick: { model: was?.model ?? "", effort: was?.effort ?? "" }, open: true };
  const cols = h("div", { class: "sc-set-cols" });
  const preview = h("pre", { class: "sc-preview", hidden: true });
  const facts = h("div", { class: "sc-preview-facts", hidden: true });
  const { el: overlay, close } = layer("");
  const chip = (text: string, on: boolean, pickIt: () => void, opts: { title?: string; disabled?: boolean; role: "radio" | "checkbox" }) =>
    h(
      "button",
      {
        class: `sc-chip${on ? " on" : ""}`,
        type: "button",
        role: opts.role,
        "aria-checked": String(on),
        title: opts.title,
        disabled: opts.disabled,
        onclick: () => {
          pickIt();
          paint();
        },
      },
      text,
    );
  const setParallel = (n: number) => {
    cfg.parallel = Math.min(PARALLEL_MAX, Math.max(1, n));
    paint();
  };
  const paint = () => {
    const m = models();
    const options = agentOptions(agents, cfg, m);
    const harnesses = [...new Set(options.map((o) => o.harness))];
    const harness = options.find((o) => o.value === agentValue(cfg, p, m))?.harness ?? harnesses[0] ?? "";
    const select = h("select", { "aria-label": "Modell der Bau-Agenten" }, ...options.filter((o) => o.harness === harness).map((o) => h("option", { value: o.value }, o.label)));
    select.value = agentValue(cfg, p, m);
    // the machine's level goes with the machine's model only
    const level = h("span", { class: "sc-cap" });
    const paintLevel = () => {
      const l = agentsLevel(builtAgent(cfg, p, m), m);
      level.hidden = !l;
      level.textContent = l ? `${MACHINE_MARK} · Thinking ${l}` : "";
    };
    paintLevel();
    select.addEventListener("change", () => {
      const o = options.find((x) => x.value === select.value);
      if (!o) return;
      cfg = withAgent(cfg, o.agent);
      paintLevel();
    });
    const tool = AGENT_HARNESS[harness] ?? harness;
    const steps = TEST_STEPS.flatMap((step, i) => [
      i ? h("span", { class: "sc-chip-arrow", "aria-hidden": "true" }, "→") : null,
      chip(
        AFTER_PR[step].label,
        hasStep(cfg.test, step),
        () => {
          cfg.test = toggleStep(cfg.test, step);
        },
        { title: locked ? `nicht wählbar – kein Testserver für ${p.name}` : AFTER_PR[step].title, disabled: locked, role: "checkbox" },
      ),
    ]);
    fill(
      cols,
      section(
        "Bau-Agenten",
        "schreiben den Code – je Issue ein Agent in einem eigenen Arbeitsordner",
        field(
          "Werkzeug",
          h(
            "div",
            { class: "sc-chips", role: "radiogroup", "aria-label": "Werkzeug" },
            ...harnesses.map((x) =>
              chip(
                AGENT_HARNESS[x] ?? (x || "Standard"),
                x === harness,
                () => {
                  const first = options.find((o) => o.harness === x);
                  if (first) cfg = withAgent(cfg, first.agent);
                },
                { role: "radio" },
              ),
            ),
          ),
        ),
        field("Modell der Bau-Agenten", select, level, h("span", { class: "sc-cap" }, `die Agenten, die ${p.name} in .lul-workr.json${tool ? ` für ${tool}` : ""} nennt`)),
        field(
          "Issues gleichzeitig bauen",
          h(
            "div",
            { class: "sc-stepper" },
            h(
              "span",
              { class: "sc-step-box" },
              h("button", { class: "sc-step-btn", type: "button", "aria-label": "weniger", disabled: cfg.parallel <= 1, onclick: () => setParallel(cfg.parallel - 1) }, "−"),
              h("b", {}, cfg.parallel),
              h("button", { class: "sc-step-btn", type: "button", "aria-label": "mehr", disabled: cfg.parallel >= PARALLEL_MAX, onclick: () => setParallel(cfg.parallel + 1) }, "+"),
            ),
            h("span", { class: "sc-squares", "aria-hidden": "true" }, ...Array.from({ length: PARALLEL_MAX }, (_, i) => h("span", { class: i < cfg.parallel ? "on" : "" }))),
          ),
          h(
            "span",
            { class: "sc-cap" },
            cfg.parallel === 1
              ? `Die Issues einer Story entstehen nacheinander, jedes von einem eigenen Agenten (1–${PARALLEL_MAX}).`
              : `Bis zu ${cfg.parallel} Issues einer Story entstehen zugleich, jedes von einem eigenen Agenten (1–${PARALLEL_MAX}).`,
          ),
        ),
      ),
      h(
        "div",
        { class: "sc-set-right" },
        section(
          "Nach dem PR",
          "was der Lauf nach dem Pull Request noch erledigt",
          h("div", { class: "sc-chips", role: "group", "aria-label": "Nach dem PR" }, ...steps),
          h("span", { class: "sc-cap" }, `${locked ? `Kein Testserver für ${p.name} – abgenommen wird lokal am PR.` : AFTER_PR_TEXT[cfg.test]} Video nimmt Testnotiz und Testserver mit.`),
        ),
        m
          ? section(
              "Lauf-Sitzung",
              "steuert den Lauf: Branch, Prüfungen, PR und Stand am JIRA-Ticket – schreibt selbst keinen Code. Läuft immer in omp.",
              modelPart(m, [{ role: "sandcastleSession" }], session, "run-session", "Leer lassen: omps Standard, solange sein Kontingent reicht, sonst das beste verfügbare Modell. Ein Modell hier gilt nur für den nächsten Start."),
            )
          : null,
      ),
    );
  };
  async function apply(): Promise<void> {
    const m = models();
    const next = storedRunConfig({ ...cfg, split: "batch" }, p, legacy());
    // nothing of its own stored and nothing to store: the defaults stay
    if (!(next === null && stored === null) && !(await saveConfig(slug, server, next))) return;
    const pick = sessionFields(m, session.pick);
    if (m && (pick.model || pick.effort)) {
      state.runSessionPicks.set(pickKey(server, slug), { model: pick.model ?? "", effort: pick.effort ?? "" });
      toast(`Nächster Start von ${projectName(slug)} auf ${label}: Lauf-Sitzung mit ${choiceText(startChoice(m, "sandcastleSession", session.pick), m.omp, m.auto)}`, "info");
    } else state.runSessionPicks.delete(pickKey(server, slug));
    close();
  }
  async function showCommand(): Promise<void> {
    preview.hidden = false;
    preview.textContent = "…";
    facts.hidden = true;
    const t = trackOf(slug, { server, track });
    const next = (t?.segments ?? machineOf(slug, server)?.tracks.flatMap((x) => x.segments) ?? []).find((s) => !s.started);
    try {
      const r = await sc.preview(server, slug, runConfigPatch({ ...cfg, split: "batch" }, p, legacy()), next?.stories.flatMap((s) => s.ns) ?? [], sessionFields(models(), session.pick));
      preview.textContent = r.prompt;
      const rows = previewFacts(r, agents, models()?.omp);
      facts.hidden = !rows.length;
      fill(facts, ...rows.flatMap((x) => [h("span", { class: "sc-dim" }, x.label), h("span", {}, x.text)]));
    } catch (err) {
      preview.textContent = errorText(err);
    }
  }
  paint();
  overlay.append(
    h(
      "div",
      { class: "modal sc-modal sc-set-modal", role: "dialog", "aria-modal": "true", "aria-label": `Lauf einstellen · ${p.name} auf ${label}` },
      h(
        "header",
        { class: "sc-modal-head" },
        h(
          "div",
          {},
          h("h2", {}, "Lauf einstellen"),
          h("span", { class: "sc-modal-sub" }, `${p.name} auf ${label} · gilt ab dem nächsten Start für jede Spur von ${p.name} auf diesem Rechner`),
        ),
        h("button", { class: "btn ghost sc-modal-x", type: "button", "aria-label": "Schließen", onclick: () => close() }, icon(ICON.x, "sc-ico")),
      ),
      h("div", { class: "sc-modal-body" }, cols, h("div", { class: "sc-set-out" }, preview, facts)),
      h(
        "footer",
        { class: "sc-modal-foot" },
        h("button", { class: "link", type: "button", onclick: showCommand }, "Befehl anzeigen ›"),
        h("span", { class: "sc-grow" }),
        h("button", { class: "btn", type: "button", onclick: () => close() }, "Abbrechen"),
        h("button", { class: "btn primary", type: "button", onclick: apply }, `Für alle Spuren von ${p.name} auf ${label} speichern`),
      ),
    ),
  );
  reloadMachineModels(server).then(() => {
    paint();
    // the track's config line follows the same answer
    hooks.render();
  });
}

// ---- Story-Details

/** „Lauf stoppen“: a first click asks „Wirklich stoppen?“ for 4 s, a second stops the track's run (Ctrl-C). */
export function stopButton(slug: string, t: Pick<PlanTrack, "server" | "id">): HTMLButtonElement {
  const word = () => (isNarrow() ? "Stoppen" : "Lauf stoppen");
  const stop = h("button", { class: "btn sc-danger" }, icon(ICON.x, "sc-ico"), word());
  stop.addEventListener("click", () => {
    if (stop.dataset.armed !== "1") {
      stop.dataset.armed = "1";
      if (stop.lastChild) stop.lastChild.textContent = "Wirklich stoppen?";
      setTimeout(() => {
        stop.dataset.armed = "";
        if (stop.lastChild) stop.lastChild.textContent = word();
      }, 4000);
      return;
    }
    stop.disabled = true;
    stopTrack(slug, t.server.id, t.id);
  });
  return stop;
}

let story: { slug: string; key: string } | null = null;
let storyPanel: HTMLElement | null = null;
let storySig = "";

function openStory(slug: string, key: string): void {
  storyPanel = claimPanel(() => {
    storyPanel?.classList.remove("sc-detail");
    story = null;
    storyPanel = null;
  });
  storyPanel.classList.add("sc-detail");
  story = { slug, key };
  storySig = "";
  renderStory();
}

const STEPS = [
  { id: "planner", label: "Planer" },
  { id: "building", label: "Kinder bauen" },
  { id: "merge", label: "Merge" },
] as const;

function renderStory(): void {
  if (!story || !storyPanel || !last) return;
  const { slug, key } = story;
  const d = viewOf(slug) ?? projectView(slug);
  // looked up on every render: the story may have moved, finished or left the plan since the panel opened
  const place = storyPlaces(d.plan).get(key);
  const t = place?.track;
  const seg = place?.seg;
  const s = seg?.stories.find((x) => x.key === key);
  const ticket = state.jiras.get(slug)?.tickets.find((x) => x.key === key);
  const run = seg?.started ? (t?.run ?? null) : null;
  const children = s?.children ?? ticket?.family.children.map((c) => c.n) ?? [];
  const kids = s ? kidsOf(d, s, run) : children.map((n) => childStatus(n, { phase: d.issues.get(n)?.state === "closed" ? "merged" : undefined, flow: null, blind: false }));
  const titles = new Map(children.map((n) => [n, d.issues.get(n)?.title ?? run?.issues.find((i) => i.n === n)?.title ?? ""]));
  const sig = JSON.stringify([slug, key, t?.state, t?.id, place?.pos, seg?.started, s, run, kids, [...titles], ticket?.summary, isNarrow(), Math.floor(Date.now() / 60_000)]);
  if (sig === storySig) return;
  storySig = sig;
  const title = s?.title ?? ticket?.summary ?? key;
  const where = t ? `${t.server.label} · Spur ${t.id}` : "";
  const badge = run
    ? h("span", { class: "sc-badge", "data-tone": run.status === "waiting" ? "waiting" : "running" }, run.status === "waiting" ? `wartet auf dich · ${where}` : `läuft auf ${where}`)
    : place?.started
      ? h("span", { class: "sc-badge", "data-tone": "running" }, `läuft auf ${where}`)
      : place
        ? h("span", { class: "sc-badge" }, `Nr. ${place.pos} auf ${where}`)
        : h("span", { class: "sc-badge", "data-tone": "free" }, "bereit");
  const r = run ? roundLine(run.flow, false, kids) : null;
  const at = run && r ? STEPS.findIndex((x) => x.id === r.step) : -1;
  const merged = kids.filter((k) => k.status === "merged").length;
  const cfg = t ? runConfigOf(slug, t.server.id) : null;
  const roles = workGroups(kids);
  fill(
    storyPanel,
    isNarrow() ? h("span", { class: "sc-handle" }) : null,
    h("div", { class: "sc-detail-head" }, projectTag(slug), h("span", { class: "sc-key" }, key), badge, h("span", { class: "sc-grow" }), h("button", { class: "btn ghost", "aria-label": "Schließen", onclick: closeSidebar }, "✕")),
    h(
      "div",
      { class: "sc-detail-body" },
      h("h2", { class: "sc-detail-title" }, withoutKey(title, key)),
      run && cfg
        ? h("p", { class: "sc-dim small" }, `seit ${since(run.startedAt)} · ${configLine(slug, t?.server.id ?? "")} · ${TEST_AFTER[cfg.test]}`)
        : null,
      run && r
        ? h(
            "div",
            { class: "sc-round" },
            h("span", { class: "sc-lane-row" }, h("b", {}, run.flow?.iteration ? `Runde ${run.flow.iteration.n}` : "Runde"), h("span", { class: "sc-grow" }), h("span", { class: "sc-dim small" }, childProgress(kids, false).text)),
            h(
              "ol",
              { class: "sc-steps" },
              ...STEPS.map((x, i) =>
                h(
                  "li",
                  { "data-state": at < 0 ? "todo" : i < at ? "done" : i === at ? "active" : "todo" },
                  h("span", { class: "sc-step-dot" }, i < at ? icon(ICON.check, "sc-ico") : null),
                  isNarrow() && x.id === "building" ? "Kinder" : x.label,
                ),
              ),
            ),
            kidBar(kids, `${merged}/${kids.length} gemergt`),
          )
        : null,
      h("h3", {}, "Kinder"),
      h(
        "ul",
        { class: "sc-kids-list" },
        ...[...kids]
          .sort((a, b) => LIST_RANK[a.status] - LIST_RANK[b.status])
          .map((k) => {
            const label = `${childLabel(k)}${k.since ? ` · ${since(k.since)}` : ""}`;
            return h(
              "li",
              { "data-status": k.status },
              h("span", { class: "sc-key" }, `#${k.n}`),
              h("span", { class: "sc-grow sc-kid-title" }, withoutKey(titles.get(k.n) ?? "", key)),
              h(
                "span",
                { class: "sc-kid-pill", "data-status": k.status, title: isWorking(k) ? label : undefined },
                isWorking(k) ? icon(k.status === "implementer" ? ICON.hammer : ICON.search, "sc-ico") : null,
                // the phone shows the role by its icon only: the titles keep their room
                k.status === "merged" ? "✓ gemergt" : isWorking(k) && isNarrow() && k.since ? since(k.since) : label,
              ),
            );
          }),
        kids.length ? null : h("li", { class: "sc-dim" }, "Noch keine Kinder auf GitHub."),
      ),
      run && (roles.length || run.agent?.doing)
        ? h("p", { class: "sc-now" }, icon(ICON.terminal, "sc-ico"), h("b", {}, "Gerade: "), [rolesText(roles, " an "), run.agent?.doing].filter(Boolean).join(" – "))
        : null,
    ),
    h(
      "footer",
      { class: "sc-detail-foot" },
      ...(run && t
        ? [
            run.pane && hasHost() ? h("button", { class: "btn", onclick: () => run.pane && openSession(t.server.id, run.pane) }, icon(ICON.terminal, "sc-ico"), "Sitzung öffnen") : null,
            h("button", { class: "btn ghost", onclick: () => showLogs(t.server.id, run.id) }, icon(ICON.list, "sc-ico"), "Logs"),
            h("span", { class: "sc-grow" }),
            stopButton(slug, t),
          ]
        : [
            ticket ? h("button", { class: "btn", onclick: () => hooks.openTicket(slug, key) }, "Ticket öffnen") : null,
            h("span", { class: "sc-grow" }),
            t && place && !place.started ? h("button", { class: "btn sc-danger", onclick: () => removeFromPlan(slug, t.server.id, t.id, key).then(() => closeSidebar()) }, "Aus dem Plan nehmen") : null,
          ]),
    ),
  );
}
