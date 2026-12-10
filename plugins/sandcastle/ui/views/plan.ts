/**
 * The Laufplan of every visible project (Recto `sandcastle-alle*`, built on `sandcastle-neu*`): „Bereit“ on the left,
 * grouped by project, then one block per machine with the visible projects' real tracks („<projekt> · Spur N“) and a
 * „Frei“ column that starts a story at once in its project's next free track there. Each track is a numbered spine of
 * segments (running / waiting card, queued stories, linked groups „Zusammen · ein PR“) with its state, note and one
 * action. Stories are dragged from „Bereit“ onto a track of their own project or onto „Frei“, within a track and
 * between the project's tracks; while one hangs under the pointer the other projects' tracks fade. A story's menu
 * (⋯, right click, long press) links, moves, sets test wishes and takes it out. Story-Details open in the side panel
 * (a sheet on phones), the run settings of a project on a machine and the cleanup of an ended run in modals. Phones (≤ 699 px): a strip of
 * machines with their track cards and „Frei“, the selected track below, „+ Bereit“ as a sheet; a drag turns the strip
 * into the machine pick. Columns are rebuilt only when what they show changes, so polls never reset a scrolled list.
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
import {
  type BlockTrack,
  cleanupNote,
  dropIndex,
  type FreeSlot,
  findStory,
  interruptedOpen,
  type MachineBlock,
  nextKey,
  type PlanMachine,
  type PlanSegment,
  type PlanStory,
  type PlanTrack,
  plannedIssues,
  type ReadyLists,
  type ReadyStory,
  readyLists,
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
/** every visible project's board and the machine blocks, as last rendered */
let last: Derived | null = null;
let sheetOpen = false;
/** folded lists under „Bereit“ */
const folds = { grill: false, noStory: false };
/** „Bereit“ groups showing all their stories („+ N weitere“), until the page reloads */
const moreShown = new Set<string>();
/** how many stories a „Bereit“ group shows before „+ N weitere“ */
const READY_FIRST = 4;

/** what a dragged card is: a story in „Bereit“ or on a track, of one project */
interface CardRef {
  slug: string;
  key: string;
  from: TrackRef | null;
  locked: boolean;
}
const cardRefs = new Map<string, CardRef>();
/** a drop target: a project's track (`track` set) or a machine's „Frei“ (`slug` and `track` null) */
interface ColRef {
  slug: string | null;
  server: string;
  track: string | null;
}
/** drop targets: `lane|…` (ordered list of a track), `strip|…` (a phone track card), `free|…`/`sfree|…` (a machine's
 *  „Frei“ column / phone card), `ready` */
const colRefs = new Map<string, ColRef>();
const columnEls = new Map<string, { sig: string; el: HTMLElement }>();
const machineEls = new Map<string, { sig: string; el: HTMLElement; head: HTMLElement; body: HTMLElement }>();
let readySig = "";
let narrowSig = "";

const refKey = (slug: string, r: TrackRef) => `${slug}\u0001${r.server}\u0001${r.track}`;
const cardId = (slug: string, from: TrackRef | null, key: string) => (from ? `s\u0001${refKey(slug, from)}\u0001${key}` : `r\u0001${slug}\u0001${key}`);
const colKey = (kind: "lane" | "strip", slug: string, r: TrackRef) => {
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

/** Where a card may go: its own project's tracks, a „Frei“ that can start it (an online machine with the project
 *  checked out and a hollr that knows tracks), „Bereit“ for a planned one. */
function accepts(id: string, key: string): boolean {
  const ref = cardRefs.get(id);
  if (!ref) return false;
  if (key === "ready") return !!ref.from;
  const c = colRefs.get(key);
  if (!c) return false;
  return c.track === null ? blockOf(c.server)?.state === "ok" && !!slotOf(ref.slug, c.server)?.target : c.slug === ref.slug;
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
  // a track card of the project on the phone: the story goes to its end
  for (const el of root.querySelectorAll<HTMLElement>(".sc-strip-card.sc-takes .sc-state")) swap(el, "hinten anstellen");
  const missing: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("[data-free]")) {
    const server = el.dataset.free ?? "";
    const b = blockOf(server);
    const slot = slotOf(ref.slug, server);
    if (!b || !slot) continue;
    const phone = el.classList.contains("sc-strip-free");
    if (slot.missing && !phone) missing.push(b.server.label);
    if (phone) swap(el, ...freeCardBody(b, slot, true));
    else swap(el, freeBody(b, [slot], true));
  }
  const story = ref.key;
  swap(
    hintEl,
    icon(ICON.arrowRight, "sc-ico"),
    `Nur Spuren von ${name} und „Frei“ nehmen die Story · andere Projekte blassen aus${missing.length ? ` · ${listText(missing)} ${missing.length === 1 ? "hat" : "haben"} ${name} nicht` : ""}`,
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
  if (ref) openStory(ref.slug, ref.key, ref.from);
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

/** The server stopped a run that ended without a word (restart, killed session): „Unterbrochen – offen: #12 #13“. */
const interrupted = (t: Pick<PlanTrack, "state" | "halt">) => t.state === "halted" && interruptedOpen(t.halt) !== null;
/** the state a track shows: an interrupted halt is its own („unterbrochen“, yellow) */
const shownState = (t: PlanTrack) => (interrupted(t) ? "interrupted" : t.state);
const stateText = (t: PlanTrack) => (t.cleanup ? cleanupNote(t.cleanup).state : interrupted(t) ? "unterbrochen" : trackLabel(t));
/** the colour of the state word: a cleanup job's own (working / failed), else the track's */
const stateTone = (t: PlanTrack) => (t.cleanup ? (t.cleanup.phase === "failed" ? "halted" : "running") : shownState(t));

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

function kidsOf(d: ProjectView, story: PlanStory, run: Run | null): ChildInfo[] {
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
function kidBar(kids: readonly ChildInfo[], label: string, mini = false): HTMLElement {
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

/** The card of a started segment: „Läuft · Runde 3“ or „Wartet auf dich“, each story with its children, roles. */
function runningCard(d: ProjectView, t: PlanTrack, seg: PlanSegment): HTMLElement {
  const run = t.run;
  const waiting = run?.status === "waiting";
  const all = seg.stories.flatMap((s) => kidsOf(d, s, run));
  const round = run?.flow?.iteration ? `Runde ${run.flow.iteration.n}` : roundLine(run?.flow, false, all).step === "planner" ? "Planer" : "";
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
      h(
        "span",
        { class: "sc-run-time" },
        waiting && run?.startedAt
          ? `seit ${since(run.agent?.at ?? run.startedAt)}`
          : run?.startedAt && Date.now() - Date.parse(run.startedAt) >= 60_000
            ? since(run.startedAt)
            : "jetzt",
      ),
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
      waiting && run?.pane && hasHost()
        ? h("button", { class: "btn small primary", "data-act": "answer", "data-server": t.server.id, "data-pane": run.pane }, "Antworten")
        : null,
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

/** One segment on the spine: running card, a single story, or a linked group „Zusammen · ein PR“. */
function segmentEl(d: ProjectView, t: PlanTrack, seg: PlanSegment, i: number): HTMLElement {
  const halted = i === 0 && !seg.started && interrupted(t);
  const tone = seg.started ? (t.run?.status === "waiting" ? "waiting" : "running") : halted ? "interrupted" : "";
  const at = { "data-slug": d.slug, "data-server": t.server.id, "data-track": t.id };
  const body = seg.started
    ? runningCard(d, t, seg)
    : seg.stories.length > 1
      ? h(
          "div",
          { class: "sc-group" },
          h(
            "span",
            { class: "sc-group-head" },
            icon(ICON.link, "sc-ico"),
            h("span", { class: "sc-grow" }, "Zusammen · ein PR"),
            h("button", { class: "link sc-unlink", "data-act": "unlink", ...at, "data-seg": i }, "Trennen"),
          ),
          ...seg.stories.map((s) => storyCard(d.slug, { key: s.key, title: s.title, total: s.children.length, flags: s.flags }, refOf(t))),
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
  if (interrupted(t)) return interruptedNote(t);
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

/** The track's one action at the bottom (an ended run: also „Aufräumen“; its cleanup job: the job's). */
function footOf(slug: string, t: PlanTrack): HTMLElement | null {
  if (t.cleanup) return cleanupFoot(slug, t, t.cleanup);
  const at = { "data-slug": slug, "data-server": t.server.id, "data-track": t.id };
  const btn = (act: string, ico: string, text: string, primary = false) =>
    h("button", { class: `btn small${primary ? " primary" : " ghost"}`, "data-act": act, ...at }, icon(ico, "sc-ico"), text);
  const waiting = t.segments.some((s) => !s.started);
  if (t.state === "running" || t.state === "waiting")
    return t.auto
      ? h("footer", { class: "sc-foot" }, btn("pause", ICON.pause, "Anhalten"))
      : h("footer", { class: "sc-foot" }, h("span", { class: "sc-dim sc-grow" }, icon(ICON.pause, "sc-ico"), " hält danach an"), btn("go-on", ICON.play, "Doch weiter"));
  if (t.state === "paused" || t.state === "halted")
    return h(
      "footer",
      { class: "sc-foot" },
      btn("resume", ICON.play, "Fortsetzen", true),
      t.cleanable ? h("button", { class: "btn small", "data-act": "cleanup", ...at, title: "Entfernt, was der Lauf angelegt hat – im Hintergrund" }, "Aufräumen") : null,
    );
  if (t.state === "offline")
    return waiting ? h("footer", { class: "sc-foot" }, h("button", { class: "btn small", "data-act": "move-list", ...at }, icon(ICON.move, "sc-ico"), "Liste umziehen")) : null;
  if (t.state === "free" && t.index > 1 && !t.run)
    return h("footer", { class: "sc-foot" }, h("span", { class: "sc-dim sc-grow" }, "leer"), btn("drop-track", ICON.x, "Spur entfernen"));
  return null;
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

/** A track's column (desktop) or the selected track (phone): „<projekt> · Spur N“, state, config, ⚙ and ＋. */
function trackEl(d: ProjectView, m: PlanMachine, t: PlanTrack, phone: boolean, addable: boolean): HTMLElement {
  const at = { "data-slug": d.slug, "data-server": t.server.id };
  const settings =
    m.state === "ok"
      ? h("button", { class: "sc-icon-btn", "data-act": "settings", ...at, "data-track": t.id, "aria-label": "Lauf einstellen", title: `Lauf einstellen · ${d.project?.name ?? d.slug} · ${t.server.label}` }, icon(ICON.sliders, "sc-ico"))
      : null;
  const add =
    addable && !phone && m.state === "ok" && !m.old
      ? h("button", { class: "sc-icon-btn", "data-act": "add-track", ...at, "aria-label": `Weitere Spur für ${d.project?.name ?? d.slug} auf ${t.server.label}`, title: `＋ Weitere Spur für ${d.project?.name ?? d.slug} auf ${t.server.label} – läuft gleichzeitig` }, icon(ICON.plus, "sc-ico"))
      : null;
  const stateEl = h("span", { class: "sc-state", "data-state": stateTone(t) }, stateText(t));
  const head = phone
    ? h(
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
            h("b", { class: "sc-lane-spur" }, `Spur ${t.index}`),
            h("span", { class: "sc-dim" }, "Reihenfolge ↓"),
            stateEl,
          ),
          h("span", { class: "sc-config" }, configLine(d.slug, t.server.id)),
        ),
        settings,
      )
    : h(
        "header",
        { class: "sc-lane-head" },
        h("span", { class: "sc-lane-row" }, h("span", { class: "sc-dot", "data-state": shownState(t) }), projectTag(d.slug), h("b", { class: "sc-lane-spur" }, `Spur ${t.index}`), stateEl),
        h("span", { class: "sc-lane-row sc-lane-tools" }, h("span", { class: "sc-config" }, configLine(d.slug, t.server.id)), settings, add),
      );
  const list = h(
    "ol",
    { class: "sc-queue", "data-list": true },
    ...(t.segments.length ? t.segments.map((s, i) => segmentEl(d, t, s, i)) : [h("li", { class: "sc-empty" }, emptyEl(t))]),
  );
  return h(
    "section",
    {
      class: `sc-lane${phone ? " phone" : ""}`,
      "aria-label": `${t.server.label} · ${d.project?.name ?? d.slug} · Spur ${t.index}`,
      "data-column": colKey("lane", d.slug, refOf(t)),
      "data-slug": d.slug,
      "data-state": shownState(t),
    },
    head,
    noteOf(t, m),
    list,
    phone ? null : footOf(d.slug, t),
  );
}

// ---- machine blocks (desktop)

/** „dieser Mac · 1 läuft · 1 unterbrochen“: the machine's tracks by state, „keine Spur“ without any. */
function machineLine(b: MachineBlock): string {
  if (b.state === "offline") return `${b.server.self ? "dieser Mac · " : ""}offline`;
  const words: [string, string, string][] = [];
  const add = (one: string, many: string) => {
    const w = words.find((x) => x[1] === one);
    if (w) w[0] = String(Number(w[0]) + 1);
    else words.push(["1", one, many]);
  };
  for (const { track: t } of b.tracks) {
    if (interrupted(t)) add("unterbrochen", "unterbrochen");
    else if (t.state === "running") add("läuft", "laufen");
    else if (t.state === "waiting") add("wartet auf dich", "warten auf dich");
    else if (t.state === "halted") add("gestoppt", "gestoppt");
    else if (t.state === "paused") add(t.auto ? "startet gleich" : "angehalten", t.auto ? "starten gleich" : "angehalten");
    else if (t.state === "free") add("frei", "frei");
  }
  const parts = words.map(([n, one, many]) => `${n} ${n === "1" ? one : many}`);
  return [b.server.self ? "dieser Mac" : null, ...(parts.length ? parts : ["keine Spur"])].filter(Boolean).join(" · ");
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
 * What the machine's „Frei“ says: at rest „Story hierher ziehen · startet sofort“ (or why it takes none – offline,
 * no visible project checked out, an old hollr); while a story of a project hangs (`slots` = its one slot) „Hier
 * ablegen · startet sofort als <projekt> · Spur N“ or the missing checkout.
 */
function freeBody(b: MachineBlock, slots: readonly FreeSlot[], dragged = false): HTMLElement {
  const zone = (cls: string, ico: string, title: string | null, sub: string) =>
    h("div", { class: `sc-dropzone ${cls}` }, icon(ico, "sc-ico"), title ? h("b", {}, title) : null, h("span", { class: "sc-dim" }, sub));
  if (b.state === "offline") return zone("off", ICON.wifiOff, null, `${b.server.label} ist offline`);
  const ok = slots.filter((s) => !s.missing && !s.pending);
  if (!ok.length) {
    if (slots.some((s) => s.pending)) return zone("off", ICON.loader, null, `Projekte auf ${b.server.label} werden geladen …`);
    const [only] = slots;
    return only && slots.length === 1 ? missingEl(only, b) : zone("off", ICON.alert, null, `Kein sichtbares Projekt ist auf ${b.server.label} ausgecheckt`);
  }
  const target = ok.find((s) => s.target)?.target;
  if (!target) return zone("off", ICON.alert, null, `hollr auf ${b.server.label} aktualisieren – erst dann startet „Frei“`);
  const [one] = ok;
  return dragged && one
    ? zone("on", ICON.plus, "Hier ablegen", `startet sofort als ${one.project} · Spur ${target.track}`)
    : zone("", ICON.plus, "Story hierher ziehen", "startet sofort");
}

function freeEl(b: MachineBlock): HTMLElement {
  return h(
    "section",
    { class: "sc-lane sc-free", "aria-label": `${b.server.label} · Frei`, "data-column": freeKey("free", b.server.id), "data-state": b.state },
    h(
      "header",
      { class: "sc-lane-head" },
      h("span", { class: "sc-lane-row" }, h("span", { class: "sc-ring" }), h("b", { class: "sc-lane-spur" }, "Frei")),
      h("span", { class: "sc-config" }, "nächste Spur"),
    ),
    h("div", { class: "sc-free-body", "data-free": b.server.id }, freeBody(b, b.free)),
  );
}

/** Each project's last track on the machine carries „＋ Weitere Spur“. */
const lastOfProject = (b: MachineBlock, bt: BlockTrack) => b.tracks.filter((x) => x.slug === bt.slug).at(-1) === bt;

function machineEl(b: MachineBlock, rebuilt: [HTMLElement, number][]): HTMLElement {
  const sig = JSON.stringify([b.server, b.state, machineLine(b)]);
  let m = machineEls.get(b.server.id);
  if (!m) {
    const head = h("header", { class: "sc-machine-head" });
    const body = h("div", { class: "sc-machine-lanes" });
    m = { sig: "", el: h("section", { class: "sc-machine", "data-server": b.server.id }, head, body), head, body };
    machineEls.set(b.server.id, m);
  }
  if (m.sig !== sig) {
    m.sig = sig;
    m.el.setAttribute("aria-label", b.server.label);
    fill(
      m.head,
      h("span", { class: "sc-lane-row" }, h("span", { class: "sc-dot", "data-state": b.state === "ok" ? "online" : "offline" }), h("b", {}, b.server.label)),
      h("span", { class: "sc-dim" }, machineLine(b)),
    );
  }
  const cols: HTMLElement[] = [];
  for (const bt of b.tracks) {
    const d = viewOf(bt.slug);
    if (!d) continue;
    const t = bt.track;
    const addable = lastOfProject(b, bt);
    const k = refKey(bt.slug, refOf(t));
    const colSig = JSON.stringify([t, addable, bt.machine.old, bt.machine.state, configLine(bt.slug, t.server.id), d.project?.name, Math.floor(Date.now() / 60_000)]);
    let c = columnEls.get(k);
    if (c?.sig !== colSig) {
      const top = c?.el.querySelector(".sc-queue")?.scrollTop ?? 0;
      c = { sig: colSig, el: trackEl(d, bt.machine, t, false, addable) };
      columnEls.set(k, c);
      rebuilt.push([c.el, top]);
    }
    cols.push(c.el);
  }
  const fk = `free\u0001${b.server.id}`;
  const freeSig = JSON.stringify([b.state, b.free, b.server.label]);
  let f = columnEls.get(fk);
  if (f?.sig !== freeSig) {
    f = { sig: freeSig, el: freeEl(b) };
    columnEls.set(fk, f);
  }
  cols.push(f.el);
  reconcile(m.body, cols);
  return m.el;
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

export function renderPlan(): void {
  if (!root || dragging()) return;
  const d = derive();
  last = d;
  const groups = readyGroups(d);
  const nothing = d.machines.every((b) => !b.tracks.length);
  const all = projects();
  const picked = visibleProjects();
  hintEl.hidden = nothing && !isNarrow();
  hintEl.replaceChildren(
    icon(ICON.arrowRight, "sc-ico"),
    picked.length < all.length
      ? `Gefiltert auf ${listText(picked.map((p) => p.name))} · die Auswahl bleibt gespeichert`
      : "Alle Projekte nebeneinander · je Maschine ihre Spuren · „Frei“ startet eine Story in der nächsten freien Spur ihres Projekts",
  );
  renderIntro(nothing && !isNarrow() && d.machines.length > 0);
  const narrow = isNarrow();
  wideEl.hidden = narrow;
  narrowEl.hidden = !narrow;
  if (narrow) renderPhone(d, groups);
  else {
    renderReady(groups);
    renderLanes(d);
  }
  renderStory();
}

function renderIntro(show: boolean): void {
  introEl.hidden = !show;
  if (!show || introEl.firstChild) return;
  const step = (n: number, title: string, text: string) => h("div", { class: "sc-intro-step" }, h("span", { class: "sc-num" }, n), h("span", {}, h("b", {}, title), h("span", { class: "sc-dim" }, text)));
  fill(
    introEl,
    step(1, "Story auf „Frei“ einer Maschine ziehen", "Sie startet sofort in einer Spur ihres Projekts. Spuren nebeneinander bauen gleichzeitig."),
    step(2, "Weitere darunter ziehen", "Oben zuerst. Zwei verbinden = ein PR."),
    step(3, "Anhalten, wann du willst", "Die laufende Story wird fertig, danach ▷ Fortsetzen."),
  );
}

/** A rebuilt lane keeps where its list was scrolled to: every poll that changes its run rebuilds it, and a fresh list
 *  starts at the top. The old list's offset is read before it leaves the page, set here once the new lane is in it. */
function restoreTop(lane: Element, top: number): void {
  const q = top ? lane.querySelector(".sc-queue") : null;
  if (q) q.scrollTop = top;
}

function renderLanes(d: Derived): void {
  const rebuilt: [HTMLElement, number][] = [];
  const els = d.machines.map((b) => machineEl(b, rebuilt));
  reconcile(lanesEl, els.length ? els : [h("p", { class: "sc-dim sc-pad" }, "Rechner werden gesucht …")]);
  for (const [el, top] of rebuilt) restoreTop(el, top);
}

// ---- phone

function stripCard(d: ProjectView, t: PlanTrack, on: boolean): HTMLElement {
  const run = t.segments.find((s) => s.started);
  const halted = interrupted(t) ? t.segments[0] : undefined;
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
    h("span", { class: "sc-lane-row" }, h("span", { class: "sc-dot", "data-state": shownState(t) }), projectTag(d.slug), h("b", {}, `Spur ${t.index}`)),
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
      h("span", { class: "sc-dim" }, machineLine(b).replace(/^dieser Mac · /, "")),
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
    const lane = trackEl(selView, sel.machine, sel.track, true, false);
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
          .filter((x) => x !== t && m.state !== "setup" && !m.old)
          .map((x) => menuRow(ICON.arrowRight, `${x.server.label} · Spur ${x.index}`, { right: stateText(x), run: () => done(moveStoryTo(slug, ref.key, from, refOf(x), null)) })),
        ...(m.state === "ok" && !m.old ? [menuRow(ICON.plus, `Neue Spur auf ${m.server.label}`, { run: () => done(moveToNewTrack(slug, ref.key, from, m.server.id)) })] : []),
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
function settingsModal(slug: string, server: string, track: string): void {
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

let story: { slug: string; key: string; from: TrackRef | null } | null = null;
let storyPanel: HTMLElement | null = null;
let storySig = "";

function openStory(slug: string, key: string, from: TrackRef | null): void {
  storyPanel = claimPanel(() => {
    storyPanel?.classList.remove("sc-detail");
    story = null;
    storyPanel = null;
  });
  storyPanel.classList.add("sc-detail");
  story = { slug, key, from };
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
  const { slug, key, from } = story;
  const d = viewOf(slug) ?? projectView(slug);
  const t = trackOf(slug, from) ?? (from ? d.plan.find((m) => m.server.id === from.server)?.tracks.find((x) => x.id === from.track) : undefined);
  const seg = t?.segments.find((s) => s.stories.some((x) => x.key === key));
  const s = seg?.stories.find((x) => x.key === key);
  const ticket = state.jiras.get(slug)?.tickets.find((x) => x.key === key);
  const run = seg?.started ? (t?.run ?? null) : null;
  const children = s?.children ?? ticket?.family.children.map((c) => c.n) ?? [];
  const kids = s ? kidsOf(d, s, run) : children.map((n) => childStatus(n, { phase: d.issues.get(n)?.state === "closed" ? "merged" : undefined, flow: null, blind: false }));
  const titles = new Map(children.map((n) => [n, d.issues.get(n)?.title ?? run?.issues.find((i) => i.n === n)?.title ?? ""]));
  const sig = JSON.stringify([slug, key, t?.state, t?.index, seg?.started, s, run, kids, [...titles], ticket?.summary, isNarrow(), Math.floor(Date.now() / 60_000)]);
  if (sig === storySig) return;
  storySig = sig;
  const title = s?.title ?? ticket?.summary ?? key;
  const where = t ? `${t.server.label} · Spur ${t.index}` : "";
  const pos = seg && t ? t.segments.indexOf(seg) + 1 : 0;
  const badge = run
    ? h("span", { class: "sc-badge", "data-tone": run.status === "waiting" ? "waiting" : "running" }, run.status === "waiting" ? `wartet auf dich · ${where}` : `läuft auf ${where}`)
    : t
      ? h("span", { class: "sc-badge" }, `Nr. ${pos} auf ${where}`)
      : h("span", { class: "sc-badge", "data-tone": "free" }, "bereit");
  const r = run ? roundLine(run.flow, false, kids) : null;
  const at = run && r ? STEPS.findIndex((x) => x.id === r.step) : -1;
  const merged = kids.filter((k) => k.status === "merged").length;
  const cfg = t ? runConfigOf(slug, t.server.id) : null;
  const roles = workGroups(kids);
  const stop = h("button", { class: "btn sc-danger" }, icon(ICON.x, "sc-ico"), isNarrow() ? "Stoppen" : "Lauf stoppen");
  stop.addEventListener("click", () => {
    if (!t) return;
    if (stop.dataset.armed !== "1") {
      stop.dataset.armed = "1";
      if (stop.lastChild) stop.lastChild.textContent = "Wirklich stoppen?";
      setTimeout(() => {
        stop.dataset.armed = "";
        if (stop.lastChild) stop.lastChild.textContent = isNarrow() ? "Stoppen" : "Lauf stoppen";
      }, 4000);
      return;
    }
    stop.disabled = true;
    stopTrack(slug, t.server.id, t.id);
  });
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
            stop,
          ]
        : [
            ticket ? h("button", { class: "btn", onclick: () => hooks.openTicket(slug, key) }, "Ticket öffnen") : null,
            h("span", { class: "sc-grow" }),
            t && from ? h("button", { class: "btn sc-danger", onclick: () => removeFromPlan(slug, from.server, from.track, key).then(() => closeSidebar()) }, "Aus dem Plan nehmen") : null,
          ]),
    ),
  );
}
