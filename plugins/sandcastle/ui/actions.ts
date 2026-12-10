/**
 * Changes, all optimistic: the board shows the result at once, the network catches up; a failure rolls the local
 * state back and says why. GitHub (labels, open/closed) goes to this plugin's /api, the Laufplan (each machine's
 * queue file: tracks, flags, settings) to the machine's gate (`queue-set`, `advance`, `track-stop`), JIRA (status,
 * labels, drift) to /api/jira/* and /api/drift/apply. Only the user's own action puts a story into a track. Every
 * change names its project (`slug`): the board shows all of them at once.
 */
import { api, sc } from "./api";
import { projectView } from "./derive";
import {
  applyPatch,
  autoOff,
  autoOn,
  cleanupKey,
  dropIndex,
  findStory,
  flagsPatch,
  freeSlot,
  insertStory,
  linkNext,
  type MachineWrite,
  moveBetween,
  nextTrackId,
  type PlanMachine,
  type PlanSegment,
  type PlanTrack,
  removeStory,
  settleCleanups,
  type TrackChange,
  tracksPatch,
  tracksWrite,
  unlink,
} from "./plan";
import { runConfigOn, sessionFields } from "./startmodels";
import { errorText, hooks, pickKey, projectOn, projects, queueOf, serverLabel, setQueue, state, toast } from "./state";
import { openChildren } from "./tickets";
import type {
  AdvanceResult,
  CleanupStepId,
  Column,
  Issue,
  JiraTicket,
  QueueState,
  RunConfig,
  RunConfigPatch,
  StartOverride,
  Status,
  TicketFlags,
  TrackCleanup,
} from "./types";

interface Snapshot {
  issues: Issue[] | undefined;
  queues: Map<string, QueueState> | undefined;
  tickets: JiraTicket[] | undefined;
}

/** What a change of the project may touch: its issues, queue files and tickets. */
const snapshot = (slug: string): Snapshot => {
  const queues = state.queues.get(slug);
  return {
    issues: state.boards.get(slug)?.issues.map((i) => ({ ...i, labels: [...i.labels] })),
    queues: queues && new Map([...queues].map(([k, v]) => [k, { ...v, order: [...v.order], tickets: { ...v.tickets } }])),
    tickets: state.jiras.get(slug)?.tickets.map((t) => ({ ...t, labels: [...t.labels] })),
  };
};

function restore(slug: string, s: Snapshot): void {
  const board = state.boards.get(slug);
  if (board && s.issues) board.issues = s.issues;
  if (s.queues) state.queues.set(slug, s.queues);
  else state.queues.delete(slug);
  const jira = state.jiras.get(slug);
  if (jira && s.tickets) jira.tickets = s.tickets;
}

/** Replaces one ticket in the project's JIRA board data (answer of a write). */
export function putTicket(slug: string, ticket: JiraTicket): void {
  const jira = state.jiras.get(slug);
  if (!jira) return;
  const i = jira.tickets.findIndex((t) => t.key === ticket.key);
  if (i >= 0) jira.tickets[i] = ticket;
  else jira.tickets.push(ticket);
}

const ticketOf = (slug: string, key: string) => state.jiras.get(slug)?.tickets.find((t) => t.key === key);

/** Replaces one issue in the project's board data (answer of a write). */
export function putIssue(slug: string, issue: Issue): void {
  const board = state.boards.get(slug);
  if (!board) return;
  const i = board.issues.findIndex((x) => x.number === issue.number);
  if (i >= 0) board.issues[i] = issue;
  else board.issues.unshift(issue);
}

const projectOf = (slug: string) => projects().find((p) => p.slug === slug);

/** The label/state rules of src/board.ts movePlan, applied locally. */
function applyMove(slug: string, issue: Issue, to: Column): void {
  const p = projectOf(slug);
  if (!p) return;
  const { queue, grill } = p.labels;
  const drop = (l: string | null) => {
    if (l) issue.labels = issue.labels.filter((x) => x !== l);
  };
  if (to === "done") {
    issue.state = "closed";
    issue.closedAt = new Date().toISOString();
    return;
  }
  issue.state = "open";
  issue.closedAt = null;
  if (to === "queue") {
    drop(grill);
    if (!issue.labels.includes(queue)) issue.labels.push(queue);
  } else if (to === "grill") {
    drop(queue);
    if (grill && !issue.labels.includes(grill)) issue.labels.push(grill);
  } else {
    drop(queue);
    drop(grill);
  }
  issue.updatedAt = new Date().toISOString();
}

const unknownOp = (err: unknown) => errorText(err).includes("Unbekannte Operation");

/** A `queue-set` the machine refused: its plan changed after the `rev` this board sent (a start, another board). */
class StaleQueue extends Error {
  constructor(readonly server: string) {
    super(`Der Laufplan auf ${serverLabel(server)} hat sich gerade geändert – bitte noch einmal.`);
  }
}

/** Runs a queue file write and keeps its answer (`keep`); failures name the machine. */
export async function machineWrite(server: string, slug: string, write: () => Promise<QueueState>, keep = true): Promise<QueueState> {
  const q = await write().catch((err) => {
    throw errorText(err).startsWith("stale:") ? new StaleQueue(server) : new Error(`Laufplan auf ${serverLabel(server)}: ${errorText(err)}`);
  });
  if (keep) setQueue(slug, server, q);
  return q;
}

/**
 * After a stale refusal: the machine's queue, the statuses and the project's board (a label may have moved before
 * the refused write) as they are now, then the toast.
 */
async function reloadStale(slug: string, server: string, message: string): Promise<void> {
  await Promise.allSettled([sc.queue(server, slug).then((q) => setQueue(slug, server, q)), hooks.reloadStatus(), hooks.reloadBoard(slug)]);
  toast(message);
}

let busy = 0;
/** Writes in flight: polls must not overwrite the optimistic state with an older answer. */
export const writing = () => busy > 0;

async function optimistic(slug: string, apply: () => void, remote: () => Promise<unknown>): Promise<boolean> {
  const before = snapshot(slug);
  apply();
  hooks.render();
  busy++;
  let stale: StaleQueue | null = null;
  try {
    await remote();
    return true;
  } catch (err) {
    restore(slug, before);
    if (err instanceof StaleQueue) stale = err;
    else toast(errorText(err));
    return false;
  } finally {
    busy--;
    if (stale) await reloadStale(slug, stale.server, stale.message);
    hooks.render();
  }
}

/** Labels by hand (GitHub only – a label never puts an issue into a track). */
export function editLabels(slug: string, n: number, add: string[], remove: string[]): Promise<boolean> {
  const issue = state.boards.get(slug)?.issues.find((i) => i.number === n);
  if (!issue) return Promise.resolve(false);
  return optimistic(
    slug,
    () => {
      issue.labels = [...issue.labels.filter((l) => !remove.includes(l)), ...add.filter((l) => !issue.labels.includes(l))];
    },
    async () => {
      const { issue: fresh } = await api<{ issue: Issue }>("/api/labels", { slug, n, add, remove });
      putIssue(slug, fresh);
    },
  );
}

// ---- JIRA tickets

/** Moves a ticket to another JIRA status (by target status name). */
export function transitionTicket(slug: string, key: string, to: string): Promise<boolean> {
  const t = ticketOf(slug, key);
  if (!t || t.status === to) return Promise.resolve(false);
  const category = state.jiras.get(slug)?.statuses.find((s) => s.name === to)?.category ?? t.category;
  return optimistic(
    slug,
    () => {
      t.status = to;
      t.category = category;
    },
    async () => {
      const { ticket } = await api<{ ticket: JiraTicket }>("/api/jira/transition", { slug, key, to });
      putTicket(slug, ticket);
    },
  );
}

/** Labels on the JIRA ticket; the server takes a label written here off the ticket's GitHub issues. */
export function editTicketLabels(slug: string, key: string, add: string[], remove: string[]): Promise<boolean> {
  const t = ticketOf(slug, key);
  if (!t) return Promise.resolve(false);
  const done = optimistic(
    slug,
    () => {
      t.labels = [...t.labels.filter((l) => !remove.includes(l)), ...add.filter((l) => !t.labels.includes(l))];
    },
    async () => {
      const { ticket } = await api<{ ticket: JiraTicket }>("/api/jira/labels", { slug, key, add, remove });
      putTicket(slug, ticket);
    },
  );
  // GitHub may have lost the same label: fetch it once polls may write again
  done.then((ok) => {
    if (ok) hooks.reloadBoard(slug);
  });
  return done;
}

/** „Angleichen“: product labels from GitHub into the ticket and off GitHub, JIRA status forward. */
export async function applyTicketDrift(slug: string, key: string): Promise<boolean> {
  busy++;
  try {
    const { ticket } = await api<{ ticket: JiraTicket }>("/api/drift/apply", { slug, key });
    putTicket(slug, ticket);
    toast(`${key} angeglichen`, "info");
    return true;
  } catch (err) {
    toast(errorText(err));
    return false;
  } finally {
    busy--;
    // GitHub lost labels: fetch it fresh now that polls may write again
    hooks.reloadBoard(slug);
    hooks.render();
  }
}

// ---- Laufplan

/** A story this board starts on a free track: the track of `server` it goes to and the story for the toast. */
interface StartHere {
  server: string;
  track: string;
  key: string;
}

/**
 * Queue files of one or two machines (target first: a failure in between leaves a story on both, never on none) and
 * the queue label of the issues: into the plan the files come before the label, out of it the label first.
 * `start`: the story goes onto a free track and this board starts it – written with the track's autopilot off, started,
 * then the autopilot on again, all before the labels move: `hollr watch` (every 2 s) takes a track with autopilot and
 * a segment and would start it itself, without „Rückgängig“ and without this board's model pick for the start.
 * Each write carries the `rev` the patch was made from (a second one on the same machine the first one's answer).
 */
function planWrite(slug: string, writes: MachineWrite[], labelIn: Issue[] = [], labelOut: Issue[] = [], start?: StartHere): Promise<boolean> {
  const move = async (i: Issue, to: Column) => putIssue(slug, (await api<{ issue: Issue }>("/api/move", { slug, n: i.number, to })).issue);
  const revs = new Map(writes.map((w) => [w.server, queueOf(slug, w.server)?.rev]));
  return optimistic(
    slug,
    () => {
      for (const w of writes) setQueue(slug, w.server, applyPatch(queueOf(slug, w.server), w.patch));
      for (const i of labelIn) applyMove(slug, i, "queue");
      for (const i of labelOut) applyMove(slug, i, "backlog");
    },
    async () => {
      for (const i of labelOut) await move(i, "backlog");
      for (const w of writes) {
        // the held write's answer is not kept: the board shows the autopilot on until the last write says so
        const held = start?.server === w.server;
        const patch = start && held ? autoOff(w.patch, start.track) : w.patch;
        const rev = revs.get(w.server);
        revs.set(w.server, (await machineWrite(w.server, slug, () => sc.queueSet(w.server, slug, patch, rev), !held)).rev);
      }
      if (start) {
        await startNow(slug, start.server, start.track, start.key);
        await autopilotOn(slug, start.server, start.track);
      }
      for (const i of labelIn) await move(i, "queue");
    },
  );
}

/** The track's autopilot on, written over the machine's file as it is now (what a start changed there stays). */
const autopilotOn = (slug: string, server: string, track: string) =>
  machineWrite(server, slug, async () => {
    const now = await sc.queue(server, slug);
    return sc.queueSet(server, slug, autoOn(now, track), now.rev);
  });

const machineOf = (slug: string, server: string) => projectView(slug).plan.find((m) => m.server.id === server);

function find(slug: string, server: string, track: string): { machine: PlanMachine; track: PlanTrack } | null {
  const machine = machineOf(slug, server);
  const t = machine?.tracks.find((x) => x.id === track);
  return machine && t ? { machine, track: t } : null;
}

/** Writes one machine's tracks with some of them changed. */
const writeTracks = (slug: string, m: PlanMachine, changes: Record<string, TrackChange>, opts?: { drop?: string; add?: string }) =>
  planWrite(slug, [{ server: m.server.id, patch: tracksWrite(m, tracksPatch(m, changes, opts)) }]);

/** Why nothing of the project can be planned on the machine now, null when it can. */
function blocked(slug: string, m: PlanMachine): string | null {
  const project = projectOf(slug)?.name ?? slug;
  if (m.state === "setup") return `Erst ${project} auf ${m.server.label} einrichten.`;
  if (m.old) return `hollr auf ${m.server.label} aktualisieren – erst dann lassen sich dort Spuren planen.`;
  return null;
}

/**
 * The settings a start uses: the machine's own (queue file), else the project's defaults. Where no agent is pinned,
 * the one every start fills in – the machine's build-agent model (Settings › Modelle), else the project's default.
 */
export function runConfigOf(slug: string, server: string): RunConfig {
  return runConfigOn(queueOf(slug, server)?.config, projectOn(server, slug) ?? projectOf(slug), state.machineModels.get(server) ?? null);
}

/** The Lauf-Sitzung pick waiting for the machine's next start of the project („Lauf einstellen“); null: none. */
export function runSessionOf(slug: string, server: string): StartOverride | null {
  return state.runSessionPicks.get(pickKey(server, slug)) ?? null;
}

/**
 * Starts the track's next segment (`advance`), its session with the model and level picked for this one start if
 * any. A hollr from before that op starts nothing: its tracks say „hollr aktualisieren“ from then on. Null when the
 * call failed (the toast says why).
 */
export async function advanceTrack(slug: string, server: string, track: string, force = false): Promise<AdvanceResult | null> {
  const label = serverLabel(server);
  busy++;
  try {
    const pick = runSessionOf(slug, server);
    const r = await sc.advance(server, slug, track, force, sessionFields(state.machineModels.get(server) ?? null, pick));
    // the pick was for this start
    if (r.started && pick) state.runSessionPicks.delete(pickKey(server, slug));
    if (!r.started && r.reason && r.reason !== "leer")
      toast(r.reason === "busy" ? `Auf dieser Spur von ${label} läuft schon ein Lauf.` : `${label}: ${r.reason}`, "info");
    return r;
  } catch (err) {
    if (unknownOp(err)) {
      state.oldGates.add(server);
      toast(`hollr auf ${label} aktualisieren – diese Version startet keine Spuren.`);
    } else toast(`${label}: ${errorText(err)}`);
    return null;
  } finally {
    busy--;
    await Promise.all([hooks.reloadStatus(), hooks.reloadQueues(slug)]);
  }
}

/** A story dropped on a free track starts right away; „Rückgängig“ (8 s) stops it and puts it back to „Bereit“. */
async function startNow(slug: string, server: string, track: string, key: string): Promise<void> {
  const r = await advanceTrack(slug, server, track);
  if (!r?.started) return;
  toast(`${key} startet auf ${serverLabel(server)}`, "info", { label: "Rückgängig", run: () => undoStart(slug, server, track, key) });
}

async function undoStart(slug: string, server: string, track: string, key: string): Promise<void> {
  try {
    await sc.trackStop(server, slug, track);
  } catch (err) {
    toast(errorText(err));
    return;
  }
  await hooks.reloadStatus();
  if (!find(slug, server, track)) return;
  // the stopped run's segment is waiting again (no live run): take the story out
  await removeFromPlan(slug, server, track, key);
}

/**
 * The story's open children not planned yet as its own segment before `before` on a track of the machine – an
 * existing one (`segs`: its segments) or a new one written with it (`segs` null) – with the queue label; on a free
 * track this board starts it at once.
 */
async function placeStory(slug: string, key: string, m: PlanMachine, track: string, segs: readonly PlanSegment[] | null, before: string | null, free: boolean): Promise<boolean> {
  const why = blocked(slug, m);
  if (why) {
    toast(why, "info");
    return false;
  }
  const v = projectView(slug);
  const t = ticketOf(slug, key);
  if (!v.project) return false;
  const ns = t ? openChildren(t).filter((n) => !v.trackOf.has(n)) : [];
  if (!ns.length) {
    toast(t?.family.children.length ? `${key} ist schon eingeplant.` : `${key} hat keine offenen Kinder auf GitHub – erst grillen.`, "info");
    return false;
  }
  const story = { key, ns, title: t?.summary ?? key };
  const next = insertStory(segs ?? [], story, dropIndex(segs ?? [], before));
  const queue = v.project.labels.queue;
  const relabel = ns.map((n) => v.issues.get(n)).filter((i): i is Issue => !!i && !i.labels.includes(queue));
  const patch = tracksWrite(m, tracksPatch(m, { [track]: { segments: next } }, segs ? {} : { add: track }));
  return planWrite(slug, [{ server: m.server.id, patch }], relabel, [], free ? { server: m.server.id, track, key } : undefined);
}

/**
 * A story onto a track before story `before` (null: the end): its open children not planned yet as their own
 * segment, with the queue label. On a free track it starts at once.
 */
export function planStory(slug: string, key: string, server: string, track: string, before: string | null = null): Promise<boolean> {
  const hit = find(slug, server, track);
  if (!hit) return Promise.resolve(false);
  return placeStory(slug, key, hit.machine, track, hit.track.segments, before, hit.track.state === "free");
}

/** The project's „Frei“ target on the machine with its PlanMachine and the track there if it exists (the implicit
 *  „1“ or a free stored one); null after a toast saying why nothing can start there. */
function freeTarget(slug: string, server: string): { m: PlanMachine; id: string; track: PlanTrack | undefined } | null {
  const m = machineOf(slug, server);
  const project = projectOf(slug)?.name ?? slug;
  const slot = freeSlot(m, slug, project);
  if (slot.missing || !m) {
    toast(`${project} fehlt auf ${serverLabel(server)} – einrichten`, "info");
    return null;
  }
  const id = slot.target?.track;
  if (!id) {
    toast(blocked(slug, m) ?? `hollr auf ${m.server.label} aktualisieren.`, "info");
    return null;
  }
  return { m, id, track: m.tracks.find((t) => t.id === id) };
}

/**
 * The „Frei“ drop from „Bereit“: the story onto the project's free track of the machine – a new one, written with the
 * story in one `queue-set`, when it has none – and started at once.
 */
export function planOnFree(slug: string, key: string, server: string): Promise<boolean> {
  const hit = freeTarget(slug, server);
  return hit ? placeStory(slug, key, hit.m, hit.id, hit.track?.segments ?? null, null, true) : Promise.resolve(false);
}

/** A planned story dragged onto „Frei“: onto that free track (or a new one) and started at once. */
export function moveOnFree(slug: string, key: string, from: TrackRef, server: string): Promise<boolean> {
  const hit = freeTarget(slug, server);
  if (!hit) return Promise.resolve(false);
  return hit.track ? moveStoryTo(slug, key, from, { server, track: hit.id }, null) : moveToNewTrack(slug, key, from, server);
}

export interface TrackRef {
  server: string;
  track: string;
}

/** A waiting story to another place on its track or onto any other track of the project (its test flags move along). */
export function moveStoryTo(slug: string, key: string, from: TrackRef, to: TrackRef, before: string | null): Promise<boolean> {
  const source = find(slug, from.server, from.track);
  const target = find(slug, to.server, to.track);
  if (!source || !target) return Promise.resolve(false);
  const why = blocked(slug, target.machine);
  if (why) {
    toast(why, "info");
    return Promise.resolve(false);
  }
  const writes = moveBetween({ machine: source.machine, track: from.track }, { machine: target.machine, track: to.track }, key, before);
  if (!writes) return Promise.resolve(false);
  const free = (to.server !== from.server || to.track !== from.track) && target.track.state === "free";
  return planWrite(slug, writes, [], [], free ? { server: to.server, track: to.track, key } : undefined);
}

/** „＋ Weitere Spur“: a new empty track of the project on the machine; its id. */
export async function addTrack(slug: string, server: string): Promise<string | null> {
  const m = machineOf(slug, server);
  if (!m) return null;
  const why = blocked(slug, m);
  if (why) {
    toast(why, "info");
    return null;
  }
  const id = nextTrackId(m);
  return (await writeTracks(slug, m, {}, { add: id })) ? id : null;
}

/** „Auf andere Spur › Neue Spur auf …“: a new track on that machine with the story in it. */
export async function moveToNewTrack(slug: string, key: string, from: TrackRef, server: string): Promise<boolean> {
  const id = await addTrack(slug, server);
  return id !== null && moveStoryTo(slug, key, from, { server, track: id }, null);
}

/** „Spur entfernen“: an empty, idle extra track goes away. */
export function removeTrack(slug: string, server: string, track: string): Promise<boolean> {
  const hit = find(slug, server, track);
  if (!hit || hit.track.segments.length || hit.track.run) return Promise.resolve(false);
  return writeTracks(slug, hit.machine, {}, { drop: track });
}

/** „Mit nächster verbinden“: one run, one PR. */
export function linkStory(slug: string, server: string, track: string, key: string): Promise<boolean> {
  const hit = find(slug, server, track);
  const segs = hit && linkNext(hit.track.segments, key);
  return hit && segs ? writeTracks(slug, hit.machine, { [track]: { segments: segs } }) : Promise.resolve(false);
}

/** „Trennen“: every story of the group its own run again. */
export function unlinkGroup(slug: string, server: string, track: string, index: number): Promise<boolean> {
  const hit = find(slug, server, track);
  const segs = hit && unlink(hit.track.segments, index);
  return hit && segs ? writeTracks(slug, hit.machine, { [track]: { segments: segs } }) : Promise.resolve(false);
}

/** „Aus dem Plan nehmen“: the story's waiting issues lose the queue label and leave the track (flags too). */
export function removeFromPlan(slug: string, server: string, track: string, key: string): Promise<boolean> {
  const v = projectView(slug);
  const machine = v.plan.find((m) => m.server.id === server);
  const t = machine?.tracks.find((x) => x.id === track);
  const story = t && findStory(t.segments, key)?.story;
  if (!machine || !t || !story) return Promise.resolve(false);
  const issues = story.ns.map((n) => v.issues.get(n)).filter((i): i is Issue => !!i);
  const tickets = Object.fromEntries(story.ns.filter((n) => machine.queue?.tickets[String(n)]).map((n) => [String(n), null]));
  const patch = { ...tracksWrite(machine, tracksPatch(machine, { [track]: { segments: removeStory(t.segments, key) } })), ...(Object.keys(tickets).length ? { tickets } : {}) };
  return planWrite(slug, [{ server, patch }], [], issues);
}

/** Testserver / Testnotiz / Video of a story (every issue of it on that machine). */
export function setStoryFlags(slug: string, server: string, ns: number[], flags: TicketFlags): Promise<boolean> {
  return planWrite(slug, [{ server, patch: { tickets: flagsPatch(ns, flags) } }]);
}

/** „Anhalten“ (false) / „Doch weiter“ (true): whether the track starts its next segment when the run ends. */
export function setAuto(slug: string, server: string, track: string, auto: boolean): Promise<boolean> {
  const hit = find(slug, server, track);
  return hit ? writeTracks(slug, hit.machine, { [track]: { auto } }) : Promise.resolve(false);
}

/**
 * „▷ Fortsetzen“: the next segment started now (forced: also after a failed run), then the autopilot on – in this
 * order: `hollr watch` takes a track with autopilot, and its unforced start halts one whose last segment did not
 * finish while holding the start lock this one needs. The server clears the halt when it starts.
 */
export async function resume(slug: string, server: string, track: string): Promise<void> {
  const hit = find(slug, server, track);
  if (!hit) return;
  // `advance` starts only a stored track: an implicit one (a legacy order) is stored first, autopilot still off
  if (!hit.track.stored && !(await writeTracks(slug, hit.machine, { [track]: { auto: false } }))) return;
  const r = await advanceTrack(slug, server, track, true);
  if (!r?.started) return;
  const now = queueOf(slug, server);
  await optimistic(
    slug,
    () => {
      if (now) setQueue(slug, server, applyPatch(now, autoOn(now, track)));
    },
    () => autopilotOn(slug, server, track),
  );
}

/** „Lauf stoppen“: Ctrl-C into the track's run. */
export async function stopTrack(slug: string, server: string, track: string): Promise<void> {
  try {
    await sc.trackStop(server, slug, track);
    toast("Lauf gestoppt", "info");
  } catch (err) {
    toast(errorText(err));
  }
  await hooks.reloadStatus();
}

/**
 * The machine's run settings for this project („So baut …“), from its next start on; null: none of its own – the
 * project's defaults. Without an agent none is pinned.
 */
export function saveConfig(slug: string, server: string, config: RunConfigPatch | null): Promise<boolean> {
  return planWrite(slug, [{ server, patch: { config } }]);
}

// ---- „Aufräumen“: what an ended track run left behind, removed by a server background job

/** server → `cleanupKey` → a job this board queued there and when, until a status asked after it answers for it */
const queuedCleanups = new Map<string, Map<string, { job: TrackCleanup; at: number }>>();
/** `<server>\u0001<cleanupKey>` → the stories a job of this board takes back to „Bereit“ (empty: they stay) */
const cleanupStories = new Map<string, string[]>();

function rememberCleanup(server: string, slug: string, track: string, job: TrackCleanup): void {
  const mine = queuedCleanups.get(server) ?? new Map();
  mine.set(cleanupKey(slug, track), { job, at: Date.now() });
  queuedCleanups.set(server, mine);
}

/**
 * The confirm's choice, queued on the machine (the confirm has closed already – errors come as a toast). The job's
 * story step takes the issues off the track and their queue labels off GitHub; the stories named here are only for
 * the toast when it is done.
 */
export async function cleanUpTrack(slug: string, server: string, track: string, steps: CleanupStepId[], force: CleanupStepId[]): Promise<void> {
  const t = find(slug, server, track)?.track;
  // the story step takes the lock's issues (its `order`; else the first segment's) off the track: their stories
  const order = state.statuses.get(server)?.tracks?.find((x) => x.slug === slug && x.id === track)?.lock?.order;
  const ran = Array.isArray(order) ? (order as number[]) : (t?.segments[0]?.stories.flatMap((s) => s.ns) ?? []);
  const stories = t && steps.includes("story") ? t.segments.flatMap((s) => s.stories).filter((s) => s.ns.some((n) => ran.includes(n))) : [];
  try {
    const { cleanup } = await sc.trackCleanup(server, slug, track, steps, force);
    rememberCleanup(server, slug, track, cleanup);
    cleanupStories.set(`${server}\u0001${cleanupKey(slug, track)}`, stories.map((s) => s.key));
  } catch (err) {
    toast(`${serverLabel(server)}: ${errorText(err)}`);
    return;
  }
  // the lane shows the job before the next status says so
  const st = state.statuses.get(server);
  const queued = queuedCleanups.get(server);
  if (st && queued) state.statuses.set(server, settleCleanups(st, st, -1, queued).status);
  hooks.render();
  await hooks.reloadStatus();
}

/** „Nochmal“: the failed job again from its failed step. */
export async function retryCleanup(slug: string, server: string, track: string): Promise<void> {
  try {
    const { cleanup } = await sc.trackCleanupRetry(server, slug, track);
    if (cleanup) rememberCleanup(server, slug, track, cleanup);
  } catch (err) {
    toast(`${serverLabel(server)}: ${errorText(err)}`);
  }
  await hooks.reloadStatus();
}

/** „Verwerfen“: the failed job is dropped; what it removed so far stays removed. */
export async function dismissCleanup(slug: string, server: string, track: string): Promise<void> {
  try {
    await sc.trackCleanupDismiss(server, slug, track);
    cleanupStories.delete(`${server}\u0001${cleanupKey(slug, track)}`);
    const entry = state.statuses.get(server)?.tracks?.find((x) => x.slug === slug && x.id === track);
    if (entry) entry.cleanup = null;
    hooks.render();
  } catch (err) {
    toast(`${serverLabel(server)}: ${errorText(err)}`);
  }
  await hooks.reloadStatus();
}

/**
 * A machine's status as it answered (`asked`: when it was asked for), with the jobs this board queued after that;
 * a job that is gone after it ran says so in a toast and its project's tracks are read again.
 */
export function statusAnswered(server: string, asked: number, next: Status): Status {
  const queued = queuedCleanups.get(server) ?? new Map();
  const { status, finished, settled } = settleCleanups(state.statuses.get(server), next, asked, queued);
  for (const key of settled) queued.delete(key);
  for (const key of finished) {
    const slug = key.slice(0, key.lastIndexOf("#"));
    const track = key.slice(key.lastIndexOf("#") + 1);
    const stories = cleanupStories.get(`${server}\u0001${key}`) ?? [];
    cleanupStories.delete(`${server}\u0001${key}`);
    const back = stories.length ? ` – ${stories.join(", ")} ${stories.length === 1 ? "steht" : "stehen"} wieder in „Bereit“.` : ".";
    toast(`${projectOf(slug)?.name ?? slug} · Spur ${track} aufgeräumt${back}`, "info");
    hooks.reloadQueues(slug);
  }
  return status;
}
