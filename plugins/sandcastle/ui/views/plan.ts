/**
 * The Laufplan (Recto `sandcastle-neu*`, contract v2 „Spuren“): „Bereit“ on the left, then one column per run track,
 * grouped by machine; each column a numbered spine of segments (running / waiting card, queued stories, linked
 * groups „Zusammen · ein PR“) with the track's state, note and one action. Stories are dragged from „Bereit“ onto a
 * track, within a track and between tracks; a story's menu (⋯, right click, long press) links, moves, sets test
 * wishes and takes it out. Story-Details open in the side panel (a sheet on phones), the machine's settings in a
 * popover. Phones (≤ 699 px): a strip of compact track cards, the selected track below, „+ Bereit“ as a sheet.
 * Columns are rebuilt only when what they show changes, so polls never reset a scrolled list.
 */
import {
  addTrack,
  linkStory,
  moveStoryTo,
  moveToNewTrack,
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
import { type ProjectView, projectView } from "../derive";
import { type ChildInfo, type ChildStatus, childLabel, childProgress, childSegment, childStatus, isWorking, ROLE_LABEL, roundLine, rolesText, workGroups, withoutKey } from "../dock";
import { dragging, enableDrag } from "../drag";
import { fill, h, icon, isNarrow, narrowQuery, reconcile } from "../dom";
import { ICON } from "../icons";
import { normaliseFlags, since } from "../model";
import {
  allTracks,
  dropIndex,
  findStory,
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
import { errorText, hooks, pickKey, prefGet, prefSet, projectOn, queueOf, reloadMachineModels, state, toast, viewSlug } from "../state";
import { hasStep, TEST_STEPS, toggleStep } from "../testLevel";
import type { Project, Run, RunTest, StoredRunConfig, TicketFlags } from "../types";
import { machineSwitchModal } from "./machineswitch";
import { menuRow, popover } from "./menu";
import { type ModelPick, modelPart } from "./modelpick";
import { claimPanel, closeSidebar } from "./sidebar";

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
/** the shown project's board (the first visible project until the Laufplan shows them all) */
let last: ProjectView | null = null;
const shown = () => last?.slug ?? "";
let sheetOpen = false;
/** folded lists under „Bereit“ */
const folds = { grill: false, noStory: false };

/** what a dragged card is: a story in „Bereit“ or on a track */
interface CardRef {
  key: string;
  from: TrackRef | null;
  locked: boolean;
}
const cardRefs = new Map<string, CardRef>();
/** drop targets: `lane|…` (ordered list of a track), `strip|…` (a phone track card), `ready` */
const colRefs = new Map<string, TrackRef>();
const columnEls = new Map<string, { sig: string; el: HTMLElement }>();
let readySig = "";
let narrowSig = "";

const refKey = (r: TrackRef) => `${r.server}\u0001${r.track}`;
const cardId = (from: TrackRef | null, key: string) => (from ? `s\u0001${refKey(from)}\u0001${key}` : `r\u0001${key}`);
const laneKey = (r: TrackRef) => {
  const k = `lane|${refKey(r)}`;
  colRefs.set(k, r);
  return k;
};
const stripKey = (r: TrackRef) => {
  const k = `strip|${refKey(r)}`;
  colRefs.set(k, r);
  return k;
};
const refOf = (t: PlanTrack): TrackRef => ({ server: t.server.id, track: t.id });

/** the phone's selected track */
const selected = (): string => prefGet<string>("planTrack") ?? "";

// ---- view

export function planView(): HTMLElement {
  if (root) return root;
  hintEl = h("p", { class: "sc-hint" });
  introEl = h("div", { class: "sc-intro", hidden: true });
  readyEl = h("section", { class: "sc-ready", "aria-label": "Bereit zum Bauen", "data-column": "ready" });
  lanesEl = h("div", { class: "sc-lanes" });
  wideEl = h("div", { class: "sc-plan" }, readyEl, lanesEl);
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
    onDrop,
    lineLabel: (key, before) => {
      const t = trackOf(colRefs.get(key));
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
    renderPlan();
  });
  return root;
}

const trackOf = (r: TrackRef | undefined): PlanTrack | undefined =>
  r ? last?.plan.find((m) => m.server.id === r.server)?.tracks.find((t) => t.id === r.track) : undefined;
const machineOf = (server: string): PlanMachine | undefined => last?.plan.find((m) => m.server.id === server);

function onDrop(id: string, to: string, before: string | null): void {
  const ref = cardRefs.get(id);
  if (!ref) return;
  if (to === "ready") {
    if (ref.from) removeFromPlan(shown(), ref.from.server, ref.from.track, ref.key);
    return;
  }
  const target = colRefs.get(to);
  if (!target) return;
  const beforeKey = before ? (cardRefs.get(before)?.key ?? null) : null;
  if (!ref.from) planStory(shown(), ref.key, target.server, target.track, beforeKey);
  else moveStoryTo(shown(), ref.key, ref.from, target, beforeKey);
}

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
  if (ref) openStory(ref.key, ref.from);
}

/** buttons inside cards and columns: `data-act` + the track (`data-server`, `data-track`) */
function actOn(el: HTMLElement): void {
  const server = el.dataset.server ?? "";
  const track = el.dataset.track ?? "";
  const card = el.closest<HTMLElement>("[data-card]");
  const ref = card ? cardRefs.get(card.dataset.card ?? "") : undefined;
  switch (el.dataset.act) {
    case "menu":
      if (ref?.from && card) storyMenu(ref, card);
      break;
    case "settings":
      settingsPopover(server, el);
      break;
    case "add-track":
      addTrack(shown(), server).then((id) => id && pick({ server, track: id }));
      break;
    case "drop-track":
      removeTrack(shown(), server, track);
      break;
    case "pause":
      setAuto(shown(), server, track, false);
      break;
    case "go-on":
      setAuto(shown(), server, track, true);
      break;
    case "resume":
      resume(shown(), server, track);
      break;
    case "unlink":
      unlinkGroup(shown(), server, track, Number(el.dataset.seg));
      break;
    case "answer":
      if (el.dataset.pane) openSession(server, el.dataset.pane);
      break;
    case "setup":
      setupMachine(server);
      break;
    case "move-list":
      moveList(server);
      break;
    case "runs":
      showLogs(server, el.dataset.run ?? "");
      break;
    case "pick":
      pick({ server, track });
      break;
    case "sheet":
      sheetOpen = !sheetOpen;
      narrowSig = "";
      renderPlan();
      break;
    case "fold":
      folds[el.dataset.fold as keyof typeof folds] = !folds[el.dataset.fold as keyof typeof folds];
      readySig = "";
      renderPlan();
      break;
    case "ticket":
      hooks.openTicket(shown(), el.dataset.key ?? "");
      break;
  }
}

function pick(r: TrackRef): void {
  prefSet("planTrack", refKey(r));
  narrowSig = "";
  renderPlan();
}

function setupMachine(server: string): void {
  const source = last?.plan.find((m) => m.state === "ok");
  if (!source) {
    toast("Kein Rechner hat das Projekt – es gibt nichts zu kopieren.", "info");
    return;
  }
  machineSwitchModal(shown(), source.server.id, { stories: 0, target: server, onDone: (s) => pick({ server: s, track: "1" }) });
}

function moveList(server: string): void {
  const m = machineOf(server);
  const stories = m ? m.tracks.reduce((sum, t) => sum + t.segments.filter((s) => !s.started).reduce((x, s) => x + s.stories.length, 0), 0) : 0;
  machineSwitchModal(shown(), server, { stories, onDone: (s) => pick({ server: s, track: "1" }) });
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
function configLine(server: string): string {
  const cfg = runConfigOf(shown(), server);
  return `${agentText(cfg, (projectOn(server, shown()) ?? last?.project)?.agents ?? [], state.machineModels.get(server)?.omp)} · ${cfg.parallel} parallel`;
}

const TEST_AFTER: Readonly<Record<RunTest, string>> = {
  none: "ohne Testserver",
  note: "Testserver danach",
  instructions: "Testserver + Testnotiz danach",
  video: "Testserver + Testnotiz + Video danach",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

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

/** A queued story (or a „Bereit“ one): grip, key, children count, test wishes, ⋯, title. */
function storyCard(s: { key: string; title: string; total: number; flags?: TicketFlags }, from: TrackRef | null): HTMLElement {
  const id = cardId(from, s.key);
  cardRefs.set(id, { key: s.key, from, locked: false });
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
        h("span", { class: "sc-key" }, s.key),
        h("span", { class: "sc-kids" }, plural(s.total, "Kind", "Kinder")),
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
  const id = cardId(refOf(t), key);
  cardRefs.set(id, { key, from: refOf(t), locked: true });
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

/** One segment on the spine: running card, a single story, or a linked group „Zusammen · ein PR“. */
function segmentEl(d: ProjectView, t: PlanTrack, seg: PlanSegment, i: number): HTMLElement {
  const tone = seg.started ? (t.run?.status === "waiting" ? "waiting" : "running") : "";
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
            h("button", { class: "link sc-unlink", "data-act": "unlink", "data-server": t.server.id, "data-track": t.id, "data-seg": i }, "Trennen"),
          ),
          ...seg.stories.map((s) => storyCard({ key: s.key, title: s.title, total: s.children.length, flags: s.flags }, refOf(t))),
        )
      : storyCard({ key: seg.stories[0]?.key ?? "", title: seg.stories[0]?.title ?? "", total: seg.stories[0]?.children.length ?? 0, flags: seg.stories[0]?.flags }, refOf(t));
  return h("li", { class: "sc-seg" }, h("span", { class: "sc-num", "data-tone": tone }, i + 1), body);
}

/** What a track says about itself under its head (special states). */
function noteOf(t: PlanTrack, m: PlanMachine): HTMLElement | null {
  const label = t.server.label;
  const text =
    t.state === "offline"
      ? `Offline. Die Liste bleibt und startet, sobald ${label} wieder da ist.`
      : t.state === "paused"
        ? t.auto
          ? "Startet gleich – die Maschine nimmt die nächste Story."
          : `Angehalten${t.after.length ? ` nach ${t.after.join(", ")}` : ""}. Neue Stories kommen in die Liste – los geht’s mit ▷ Fortsetzen.`
        : t.state === "halted"
          ? `Gestoppt: ${t.halt?.reason ?? "der letzte Lauf kam nicht durch"}. Die Liste bleibt – ▷ Fortsetzen baut sie weiter.`
          : m.old
            ? `hollr auf ${label} aktualisieren – diese Version kennt keine Spuren und startet nichts.`
            : null;
  return text ? h("p", { class: "sc-note", "data-state": t.state }, text) : null;
}

/** The track's one action at the bottom. */
function footOf(t: PlanTrack): HTMLElement | null {
  const at = { "data-server": t.server.id, "data-track": t.id };
  const btn = (act: string, ico: string, text: string, primary = false) =>
    h("button", { class: `btn small${primary ? " primary" : " ghost"}`, "data-act": act, ...at }, icon(ico, "sc-ico"), text);
  const waiting = t.segments.some((s) => !s.started);
  if (t.state === "running" || t.state === "waiting")
    return t.auto
      ? h("footer", { class: "sc-foot" }, btn("pause", ICON.pause, "Anhalten"))
      : h("footer", { class: "sc-foot" }, h("span", { class: "sc-dim sc-grow" }, icon(ICON.pause, "sc-ico"), " hält danach an"), btn("go-on", ICON.play, "Doch weiter"));
  if (t.state === "paused" || t.state === "halted") return h("footer", { class: "sc-foot" }, btn("resume", ICON.play, "Fortsetzen", true));
  if (t.state === "offline")
    return waiting ? h("footer", { class: "sc-foot" }, h("button", { class: "btn small", "data-act": "move-list", ...at }, icon(ICON.move, "sc-ico"), "Liste umziehen")) : null;
  if (t.state === "setup") return h("footer", { class: "sc-foot sc-dim" }, "Nach dem Einrichten frei – Stories starten dann sofort.");
  if (t.state === "free" && t.index > 1 && !t.run)
    return h("footer", { class: "sc-foot" }, h("span", { class: "sc-dim sc-grow" }, "leer"), btn("drop-track", ICON.x, "Spur entfernen"));
  return null;
}

function emptyEl(t: PlanTrack, m: PlanMachine, project: Project | undefined): HTMLElement {
  if (t.state === "setup")
    return h(
      "div",
      { class: "sc-setup" },
      icon(ICON.wrench, "sc-ico"),
      h("b", {}, `${project?.name ?? "Das Projekt"} fehlt auf ${t.server.label}`),
      h("p", {}, `Klonen, .env übernehmen, Abhängigkeiten installieren, prüfen – dann kann ${t.server.label} Stories bauen.`),
      h("button", { class: "btn primary", "data-act": "setup", "data-server": t.server.id }, "Einrichten"),
    );
  const who = m.tracks.length > 1 ? `Spur ${t.index}` : t.server.label;
  return h(
    "div",
    { class: "sc-dropzone" },
    icon(ICON.plus, "sc-ico"),
    h("b", {}, "Story hierher ziehen"),
    h("span", { class: "sc-dim" }, emptyHint(t, who)),
  );
}

/** Under „Story hierher ziehen“: when a story dropped here would start. */
function emptyHint(t: PlanTrack, who: string): string {
  if (t.state === "offline") return `${t.server.label} ist offline`;
  if (t.state === "free") return `${who} ist frei – sie startet sofort`;
  if (t.state === "running" || t.state === "waiting") return `${who} baut gerade außerhalb des Plans – sie startet danach`;
  return `${who}: ${trackLabel(t)} – sie startet, sobald es weitergeht`;
}

/** A track's column (desktop) or the selected track (phone). */
function trackEl(d: ProjectView, m: PlanMachine, t: PlanTrack, phone: boolean): HTMLElement {
  const ref = refOf(t);
  const many = m.tracks.length > 1;
  const lastOfMachine = m.tracks[m.tracks.length - 1] === t;
  const head = h(
    "header",
    { class: "sc-lane-head" },
    h(
      "span",
      { class: "sc-lane-row" },
      phone ? null : h("span", { class: "sc-dot", "data-state": t.state }),
      h("b", { class: "sc-lane-name" }, t.server.label),
      many || phone ? h("span", { class: "sc-dim" }, phone ? `${many ? `Spur ${t.index} · ` : ""}Reihenfolge ↓` : `Spur ${t.index}`) : null,
      h("span", { class: "sc-grow" }),
      phone ? null : h("span", { class: "sc-state", "data-state": t.state }, trackLabel(t)),
      m.state === "ok"
        ? h("button", { class: "sc-icon-btn", "data-act": "settings", "data-server": t.server.id, "aria-label": "Lauf einstellen", title: `So baut ${t.server.label}` }, icon(ICON.sliders, "sc-ico"))
        : null,
      !phone && lastOfMachine && m.state === "ok" && !m.old
        ? h("button", { class: "sc-icon-btn", "data-act": "add-track", "data-server": t.server.id, "aria-label": `Weitere Spur auf ${t.server.label}`, title: `Weitere Spur auf ${t.server.label} – läuft gleichzeitig zur ersten` }, icon(ICON.plus, "sc-ico"))
        : null,
    ),
    h("span", { class: "sc-config" }, configLine(t.server.id)),
  );
  const list = h(
    "ol",
    { class: "sc-queue", "data-list": true },
    ...(t.segments.length ? t.segments.map((s, i) => segmentEl(d, t, s, i)) : [h("li", { class: "sc-empty" }, emptyEl(t, m, d.project))]),
  );
  return h(
    "section",
    { class: `sc-lane${phone ? " phone" : ""}`, "aria-label": `${t.server.label}${many ? ` Spur ${t.index}` : ""}`, "data-column": laneKey(ref), "data-state": t.state },
    head,
    noteOf(t, m),
    list,
    phone ? null : footOf(t),
  );
}

// ---- Bereit

function readyCards(list: readonly ReadyStory[]): HTMLElement[] {
  return list.map((s) => storyCard({ key: s.key, title: s.title, total: s.total }, null));
}

function foldEl(key: keyof typeof folds, label: string, list: readonly ReadyStory[]): HTMLElement {
  return h(
    "div",
    { class: "sc-fold" },
    h(
      "button",
      { class: "sc-fold-btn", "data-act": "fold", "data-fold": key, "aria-expanded": String(folds[key]) },
      icon(folds[key] ? ICON.chevDown : ICON.chevRight, "sc-ico"),
      h("span", {}, label),
      h("span", { class: "sc-count" }, list.length),
    ),
    folds[key]
      ? h(
          "ul",
          { class: "sc-fold-list" },
          ...list.map((s) => h("li", {}, h("button", { class: "sc-fold-item", "data-act": "ticket", "data-key": s.key }, h("span", { class: "sc-key" }, s.key), " ", s.title))),
        )
      : null,
  );
}

function renderReady(lists: ReadyLists): void {
  const sig = JSON.stringify([lists, folds]);
  if (sig === readySig) return;
  readySig = sig;
  fill(
    readyEl,
    h(
      "header",
      { class: "sc-ready-head" },
      h("span", {}, h("b", {}, "Bereit"), " ", h("span", { class: "sc-dim" }, lists.ready.length)),
      h("span", { class: "sc-dim" }, "gegrillt, noch keiner Maschine zugeteilt"),
    ),
    h(
      "div",
      { class: "sc-ready-list", "data-list": true },
      ...(lists.ready.length ? readyCards(lists.ready) : [h("p", { class: "sc-dim sc-pad" }, "Nichts bereit – erst grillen (Tickets).")]),
    ),
    h("div", { class: "sc-ready-folds" }, foldEl("grill", "Zu grillen", lists.grill), foldEl("noStory", "Ohne Story", lists.noStory)),
  );
}

// ---- render

export function renderPlan(): void {
  if (!root || dragging()) return;
  const d = projectView(viewSlug());
  last = d;
  const planned = plannedIssues(d.plan);
  const lists = readyLists(state.jiras.get(d.slug)?.tickets ?? [], (n) => planned.has(n), d.project?.jira.states.selected ?? null);
  const tracks = allTracks(d.plan);
  const severalTracks = d.plan.some((m) => m.tracks.length > 1);
  const nothing = tracks.every((t) => !t.segments.length && !t.run);
  hintEl.hidden = nothing && !isNarrow();
  hintEl.replaceChildren(
    icon(ICON.arrowRight, "sc-ico"),
    severalTracks
      ? "Spuren bauen gleichzeitig · jede arbeitet ihre Liste von oben nach unten ab · ＋ im Kopf legt eine weitere Spur an"
      : "Maschinen bauen gleichzeitig · jede arbeitet ihre Liste von oben nach unten ab · Ziehen ändert Maschine und Reihenfolge",
  );
  renderIntro(nothing && !isNarrow() && tracks.length > 0);
  const narrow = isNarrow();
  wideEl.hidden = narrow;
  narrowEl.hidden = !narrow;
  if (narrow) renderPhone(d, lists);
  else {
    renderReady(lists);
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
    step(1, "Story auf eine freie Maschine ziehen", "Sie startet sofort. Spalten nebeneinander bauen gleichzeitig."),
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

function renderLanes(d: ProjectView): void {
  const els: HTMLElement[] = [];
  const rebuilt: [HTMLElement, number][] = [];
  for (const m of d.plan)
    for (const t of m.tracks) {
      const k = refKey(refOf(t));
      const sig = JSON.stringify([t, m.tracks.length, m.old, m.state, configLine(t.server.id), d.project?.name, Math.floor(Date.now() / 60_000)]);
      let c = columnEls.get(k);
      if (c?.sig !== sig) {
        const top = c?.el.querySelector(".sc-queue")?.scrollTop ?? 0;
        c = { sig, el: trackEl(d, m, t, false) };
        columnEls.set(k, c);
        rebuilt.push([c.el, top]);
      }
      els.push(c.el);
    }
  reconcile(lanesEl, els.length ? els : [h("p", { class: "sc-dim sc-pad" }, state.servers.length ? "Kein Rechner hat dieses Projekt ausgecheckt." : "Rechner werden gesucht …")]);
  for (const [el, top] of rebuilt) restoreTop(el, top);
}

// ---- phone

function stripCard(d: ProjectView, t: PlanTrack, m: PlanMachine, on: boolean): HTMLElement {
  const run = t.segments.find((s) => s.started);
  const kids = run ? run.stories.flatMap((s) => kidsOf(d, s, t.run)) : [];
  // the run's own issues, as the run card's foot and Läufe & Grills count them; the bar shows all children
  const p = t.run?.progress;
  const count = p?.total ? `${p.merged}/${p.total}` : `${kids.filter((k) => k.status === "merged").length}/${kids.length}`;
  const waiting = t.segments.filter((s) => !s.started).length;
  // waiting: the state alone („wartet auf dich“), the bar shows the progress
  const sub = run && t.state !== "waiting" ? `${trackLabel(t)} · ${count}` : t.state === "paused" && waiting ? `${trackLabel(t)} · ${waiting}` : trackLabel(t);
  return h(
    "button",
    { class: `sc-strip-card${on ? " on" : ""}`, "data-act": "pick", "data-server": t.server.id, "data-track": t.id, "data-column": stripKey(refOf(t)), "data-state": t.state },
    h("span", { class: "sc-lane-row" }, h("span", { class: "sc-dot", "data-state": t.state }), h("b", {}, m.tracks.length > 1 ? `${t.server.label} · ${t.index}` : t.server.label)),
    h("span", { class: "sc-state", "data-state": t.state }, sub),
    kids.length ? kidBar(kids, `${count} gemergt`, true) : h("span", { class: "sc-bar mini" }, h("span", { class: "seg empty" })),
  );
}

function renderPhone(d: ProjectView, lists: ReadyLists): void {
  const tracks = allTracks(d.plan);
  let sel = tracks.find((t) => refKey(refOf(t)) === selected()) ?? tracks[0];
  if (!sel) {
    reconcile(laneHostEl, [h("p", { class: "sc-dim sc-pad" }, state.servers.length ? "Kein Rechner hat dieses Projekt ausgecheckt." : "Rechner werden gesucht …")]);
    return;
  }
  const m = d.plan.find((x) => x.server.id === sel?.server.id) as PlanMachine;
  sel = sel as PlanTrack;
  const sig = JSON.stringify([tracks, refKey(refOf(sel)), lists.ready, sheetOpen, m.old, configLine(sel.server.id), Math.floor(Date.now() / 60_000)]);
  if (sig === narrowSig) return;
  narrowSig = sig;
  const several = d.plan.some((x) => x.tracks.length > 1);
  stripCapEl.replaceChildren(icon(ICON.move, "sc-ico"), several ? "Spuren bauen gleichzeitig · seitlich wischen" : "Maschinen bauen gleichzeitig");
  const addable = m.state === "ok" && !m.old;
  reconcile(stripEl, [
    ...tracks.map((t) => stripCard(d, t, d.plan.find((x) => x.server.id === t.server.id) as PlanMachine, t === sel)),
    addable
      ? h("button", { class: "sc-strip-add", "data-act": "add-track", "data-server": sel.server.id, "aria-label": `Weitere Spur auf ${sel.server.label}` }, icon(ICON.plus, "sc-ico"))
      : h("span"),
  ]);
  const top = laneHostEl.querySelector(".sc-queue")?.scrollTop ?? 0;
  const lane = trackEl(d, m, sel, true);
  fill(laneHostEl, lane);
  // the same track again: where its list was scrolled to (another track starts at the top)
  if (laneHostEl.dataset.track === refKey(refOf(sel))) restoreTop(lane, top);
  laneHostEl.dataset.track = refKey(refOf(sel));
  const foot = footOf(sel);
  fill(
    footEl,
    foot ? foot : h("span", { class: "sc-grow" }),
    h(
      "button",
      { class: `btn sc-ready-btn${sheetOpen ? " on" : ""}`, "data-act": "sheet", "aria-expanded": String(sheetOpen) },
      icon(ICON.plus, "sc-ico"),
      "Bereit",
      h("span", { class: "sc-count" }, lists.ready.length),
    ),
  );
  sheetEl.hidden = !sheetOpen;
  if (sheetOpen)
    fill(
      sheetEl,
      h("button", { class: "sc-handle", "data-act": "sheet", "aria-label": "Bereit schließen" }),
      h("header", { class: "sc-ready-head" }, h("b", {}, "Bereit"), h("span", { class: "sc-dim" }, "gegrillt, noch keiner Maschine zugeteilt")),
      h("div", { class: "sc-ready-list", "data-list": true }, ...(lists.ready.length ? readyCards(lists.ready) : [h("p", { class: "sc-dim" }, "Nichts bereit – erst grillen (Tickets).")])),
      h("p", { class: "sc-sheet-hint" }, icon(ICON.arrowRight, "sc-ico"), "Halten und nach oben auf eine Maschine ziehen. Auf einer freien startet sie sofort."),
    );
}

// ---- story menu

function storyMenu(ref: CardRef, anchor: Element): void {
  const slug = shown();
  const from = ref.from;
  const t = trackOf(from ?? undefined);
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
  const others = () => {
    const plan = last?.plan ?? [];
    fill(
      body,
      menuRow(ICON.chevLeft, "Zurück", { run: main }),
      h("hr"),
      ...plan.flatMap((m) => [
        ...m.tracks
          .filter((x) => x !== t && m.state !== "setup" && !m.old)
          .map((x) => menuRow(ICON.arrowRight, m.tracks.length > 1 ? `${x.server.label} · Spur ${x.index}` : x.server.label, { right: trackLabel(x), run: () => done(moveStoryTo(slug, ref.key, from, refOf(x), null)) })),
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

/**
 * „So baut <Rechner>“ (Recto „Lauf einstellen“, sandcastle-neu-4 with the machine's models): build agents,
 * parallelism, what follows the PR, and the model of the run's session. The machine is asked for its models when the
 * form opens; one with an older hollr answers none, and the form is the one from before them. No agent is pinned
 * unless the user picks one here (or one is stored): parallelism or the test server alone never store the model.
 */
function settingsPopover(server: string, anchor: Element): void {
  const slug = shown();
  const p = projectOn(server, slug) ?? last?.project;
  if (!p) return;
  const label = state.servers.find((s) => s.id === server)?.label ?? server;
  const stored = queueOf(slug, server)?.config ?? null;
  let cfg: StoredRunConfig = { ...(stored ?? defaultFormConfig(p)) };
  const agents = p.agents.length ? p.agents : [{ key: p.defaults.agent, label: p.defaults.agent, harness: "", model: "" }];
  const locked = p.testServer?.ok === false;
  if (locked) cfg.test = "none";
  const models = () => state.machineModels.get(server) ?? null;
  // a hollr without the `settings` gate wants a complete config: its agent is stored as before
  const legacy = () => state.noSettingsGate.has(server);
  const was = runSessionOf(slug, server);
  const session: ModelPick = { pick: { model: was?.model ?? "", effort: was?.effort ?? "" }, open: !!was };
  const body = h("div", { class: "sc-settings" });
  const preview = h("pre", { class: "sc-preview", hidden: true });
  const facts = h("div", { class: "sc-preview-facts", hidden: true });
  const error = h("p", { class: "error small" });
  let close = () => {};
  const chip = (text: string, on: boolean, pickIt: () => void, title?: string, disabled = false) =>
    h(
      "button",
      {
        class: `sc-chip${on ? " on" : ""}`,
        type: "button",
        title,
        disabled,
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
    const select = h("select", { "aria-label": "Modell" }, ...options.filter((o) => o.harness === harness).map((o) => h("option", { value: o.value }, o.label)));
    select.value = agentValue(cfg, p, m);
    // the machine's level goes with the machine's model only
    const level = h("p", { class: "sc-dim small" });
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
    fill(
      body,
      h("span", { class: "sc-set-label" }, "Agent"),
      h(
        "div",
        { class: "sc-chips" },
        ...harnesses.map((x) =>
          chip(AGENT_HARNESS[x] ?? (x || "Standard"), x === harness, () => {
            const first = options.find((o) => o.harness === x);
            if (first) cfg = withAgent(cfg, first.agent);
          }),
        ),
      ),
      h("span", { class: "sc-set-label" }, "Modell"),
      select,
      level,
      h("span", { class: "sc-set-label" }, "Kinder gleichzeitig"),
      h(
        "div",
        { class: "sc-stepper" },
        h("button", { class: "sc-step-btn", type: "button", "aria-label": "Weniger", disabled: cfg.parallel <= 1, onclick: () => setParallel(cfg.parallel - 1) }, "−"),
        h("b", {}, cfg.parallel),
        h("button", { class: "sc-step-btn", type: "button", "aria-label": "Mehr", disabled: cfg.parallel >= PARALLEL_MAX, onclick: () => setParallel(cfg.parallel + 1) }, "+"),
        h("span", { class: "sc-squares", "aria-hidden": "true" }, ...Array.from({ length: PARALLEL_MAX }, (_, i) => h("span", { class: i < cfg.parallel ? "on" : "" }))),
      ),
      h("p", { class: "sc-dim small" }, `Bis zu ${cfg.parallel} ${cfg.parallel === 1 ? "Kind" : "Kinder"} einer Story werden zugleich gebaut (1–${PARALLEL_MAX}).`),
      h("span", { class: "sc-set-label" }, "Nach dem PR"),
      h(
        "div",
        { class: "sc-chips" },
        ...TEST_STEPS.map((step) =>
          chip(
            AFTER_PR[step].label,
            hasStep(cfg.test, step),
            () => {
              cfg.test = toggleStep(cfg.test, step);
            },
            locked ? `nicht wählbar – kein Testserver für ${p.name}` : AFTER_PR[step].title,
            locked,
          ),
        ),
      ),
      h("p", { class: "sc-dim small" }, `${TEST_AFTER[cfg.test][0]?.toUpperCase()}${TEST_AFTER[cfg.test].slice(1)} – Video nimmt Testnotiz und Testserver mit.`),
      ...(m
        ? [
            h("span", { class: "sc-set-label" }, "Lauf-Sitzung"),
            modelPart(m, [{ role: "sandcastleSession" }], session, "run-session", "Gilt für den nächsten Start, den du hier auslöst. Ohne Angabe bleibt es bei der Vorgabe."),
          ]
        : []),
      preview,
      facts,
      error,
      h(
        "footer",
        { class: "sc-set-foot" },
        h("button", { class: "link", type: "button", onclick: showCommand }, "Befehl anzeigen ›"),
        h("span", { class: "sc-grow" }),
        h("button", { class: "btn", type: "button", onclick: () => close() }, "Abbrechen"),
        h("button", { class: "btn primary", type: "button", onclick: apply }, "Übernehmen"),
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
      toast(`Nächster Start auf ${label}: Lauf-Sitzung mit ${choiceText(startChoice(m, "sandcastleSession", session.pick), m.omp)}`, "info");
    } else state.runSessionPicks.delete(pickKey(server, slug));
    close();
  }
  async function showCommand(): Promise<void> {
    preview.hidden = false;
    preview.textContent = "…";
    facts.hidden = true;
    const next = machineOf(server)?.tracks.flatMap((t) => t.segments.filter((s) => !s.started)).find(Boolean);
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
  close = popover(anchor, body, { title: h("header", { class: "sc-pop-title" }, h("b", {}, `So baut ${label}`), h("span", { class: "sc-dim" }, isNarrow() ? "gilt ab dem nächsten Start" : "ab dem nächsten Start")) });
  reloadMachineModels(server).then(() => {
    paint();
    // the track's config line follows the same answer
    hooks.render();
  });
}

// ---- Story-Details

let story: { key: string; from: TrackRef | null } | null = null;
let storyPanel: HTMLElement | null = null;
let storySig = "";

function openStory(key: string, from: TrackRef | null): void {
  storyPanel = claimPanel(() => {
    storyPanel?.classList.remove("sc-detail");
    story = null;
    storyPanel = null;
  });
  storyPanel.classList.add("sc-detail");
  story = { key, from };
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
  const d = last;
  const { key, from } = story;
  const t = trackOf(from ?? undefined);
  const seg = t?.segments.find((s) => s.stories.some((x) => x.key === key));
  const s = seg?.stories.find((x) => x.key === key);
  const ticket = state.jiras.get(d.slug)?.tickets.find((x) => x.key === key);
  const run = seg?.started ? (t?.run ?? null) : null;
  const children = s?.children ?? ticket?.family.children.map((c) => c.n) ?? [];
  const kids = s ? kidsOf(d, s, run) : children.map((n) => childStatus(n, { phase: d.issues.get(n)?.state === "closed" ? "merged" : undefined, flow: null, blind: false }));
  const titles = new Map(children.map((n) => [n, d.issues.get(n)?.title ?? run?.issues.find((i) => i.n === n)?.title ?? ""]));
  const sig = JSON.stringify([key, t?.state, t?.index, seg?.started, s, run, kids, [...titles], ticket?.summary, isNarrow(), Math.floor(Date.now() / 60_000)]);
  if (sig === storySig) return;
  storySig = sig;
  const title = s?.title ?? ticket?.summary ?? key;
  const where = t ? `${t.server.label}${(machineOf(t.server.id)?.tracks.length ?? 1) > 1 ? ` · Spur ${t.index}` : ""}` : "";
  const pos = seg && t ? t.segments.indexOf(seg) + 1 : 0;
  const badge = run
    ? h("span", { class: "sc-badge", "data-tone": run.status === "waiting" ? "waiting" : "running" }, run.status === "waiting" ? `wartet auf dich · ${where}` : `läuft auf ${where}`)
    : t
      ? h("span", { class: "sc-badge" }, `Nr. ${pos} auf ${where}`)
      : h("span", { class: "sc-badge", "data-tone": "free" }, "bereit");
  const r = run ? roundLine(run.flow, false, kids) : null;
  const at = run && r ? STEPS.findIndex((x) => x.id === r.step) : -1;
  const merged = kids.filter((k) => k.status === "merged").length;
  const cfg = t ? runConfigOf(d.slug, t.server.id) : null;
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
    stopTrack(d.slug, t.server.id, t.id);
  });
  fill(
    storyPanel,
    isNarrow() ? h("span", { class: "sc-handle" }) : null,
    h("div", { class: "sc-detail-head" }, h("span", { class: "sc-key" }, key), badge, h("span", { class: "sc-grow" }), h("button", { class: "btn ghost", "aria-label": "Schließen", onclick: closeSidebar }, "✕")),
    h(
      "div",
      { class: "sc-detail-body" },
      h("h2", { class: "sc-detail-title" }, withoutKey(title, key)),
      run && cfg
        ? h("p", { class: "sc-dim small" }, `seit ${since(run.startedAt)} · ${configLine(t?.server.id ?? "")} · ${TEST_AFTER[cfg.test]}`)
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
            ticket ? h("button", { class: "btn", onclick: () => hooks.openTicket(d.slug, key) }, "Ticket öffnen") : null,
            h("span", { class: "sc-grow" }),
            t && from ? h("button", { class: "btn sc-danger", onclick: () => removeFromPlan(d.slug, from.server, from.track, key).then(() => closeSidebar()) }, "Aus dem Plan nehmen") : null,
          ]),
    ),
  );
}

