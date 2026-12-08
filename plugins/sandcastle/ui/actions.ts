/**
 * Changes, all optimistic: the board shows the result at once, the network catches up; a failure rolls the local
 * state back and says why. GitHub (labels, open/closed) goes to this plugin's /api, the Laufplan (each machine's
 * queue file: tracks, flags, settings) to the machine's gate (`queue-set`, `advance`, `track-stop`), JIRA (status,
 * labels, drift) to /api/jira/* and /api/drift/apply. Only the user's own action puts a story into a track.
 */
import { api, sc } from "./api";
import { derive } from "./derive";
import {
  applyPatch,
  dropIndex,
  findStory,
  flagsPatch,
  insertStory,
  linkNext,
  type MachineWrite,
  moveBetween,
  nextTrackId,
  type PlanMachine,
  type PlanTrack,
  removeStory,
  type TrackChange,
  tracksPatch,
  unlink,
} from "./plan";
import { runConfigOn, sessionFields } from "./startmodels";
import { currentProject, errorText, hooks, projectOn, state, toast } from "./state";
import { openChildren } from "./tickets";
import type { AdvanceResult, Column, Issue, JiraTicket, QueueState, RunConfig, RunConfigPatch, StartOverride, TicketFlags } from "./types";

interface Snapshot {
  issues: Issue[] | undefined;
  queues: Map<string, QueueState>;
  tickets: JiraTicket[] | undefined;
}

const snapshot = (): Snapshot => ({
  issues: state.board?.issues.map((i) => ({ ...i, labels: [...i.labels] })),
  queues: new Map([...state.queues].map(([k, v]) => [k, { ...v, order: [...v.order], tickets: { ...v.tickets } }])),
  tickets: state.jira?.tickets.map((t) => ({ ...t, labels: [...t.labels] })),
});

function restore(s: Snapshot): void {
  if (state.board && s.issues) state.board.issues = s.issues;
  state.queues = s.queues;
  if (state.jira && s.tickets) state.jira.tickets = s.tickets;
}

/** Replaces one ticket in the JIRA board data (answer of a write). */
export function putTicket(ticket: JiraTicket): void {
  if (!state.jira) return;
  const i = state.jira.tickets.findIndex((t) => t.key === ticket.key);
  if (i >= 0) state.jira.tickets[i] = ticket;
  else state.jira.tickets.push(ticket);
}

const ticketOf = (key: string) => state.jira?.tickets.find((t) => t.key === key);

/** Replaces one issue in the board data (answer of a write). */
export function putIssue(issue: Issue): void {
  if (!state.board) return;
  const i = state.board.issues.findIndex((x) => x.number === issue.number);
  if (i >= 0) state.board.issues[i] = issue;
  else state.board.issues.unshift(issue);
}

/** The label/state rules of src/board.ts movePlan, applied locally. */
function applyMove(issue: Issue, to: Column): void {
  const p = derive().project;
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

/** Runs a queue file write and keeps its answer; failures name the machine. */
async function machineWrite(server: string, slug: string, write: () => Promise<QueueState>): Promise<void> {
  const q = await write().catch((err) => {
    throw new Error(`Laufplan auf ${state.servers.find((s) => s.id === server)?.label ?? server}: ${errorText(err)}`);
  });
  if (slug === state.slug) state.queues.set(server, q);
}

let busy = 0;
/** Writes in flight: polls must not overwrite the optimistic state with an older answer. */
export const writing = () => busy > 0;

async function optimistic(apply: () => void, remote: () => Promise<void>): Promise<boolean> {
  const before = snapshot();
  apply();
  hooks.render();
  busy++;
  try {
    await remote();
    return true;
  } catch (err) {
    restore(before);
    toast(errorText(err));
    return false;
  } finally {
    busy--;
    hooks.render();
  }
}

/** Labels by hand (GitHub only – a label never puts an issue into a track). */
export function editLabels(n: number, add: string[], remove: string[]): Promise<boolean> {
  const issue = derive().issues.get(n);
  if (!issue) return Promise.resolve(false);
  const slug = state.slug;
  return optimistic(
    () => {
      issue.labels = [...issue.labels.filter((l) => !remove.includes(l)), ...add.filter((l) => !issue.labels.includes(l))];
    },
    async () => {
      const { issue: fresh } = await api<{ issue: Issue }>("/api/labels", { slug, n, add, remove });
      putIssue(fresh);
    },
  );
}

// ---- JIRA tickets

/** Moves a ticket to another JIRA status (by target status name). */
export function transitionTicket(key: string, to: string): Promise<boolean> {
  const t = ticketOf(key);
  if (!t || t.status === to) return Promise.resolve(false);
  const slug = state.slug;
  const category = state.jira?.statuses.find((s) => s.name === to)?.category ?? t.category;
  return optimistic(
    () => {
      t.status = to;
      t.category = category;
    },
    async () => {
      const { ticket } = await api<{ ticket: JiraTicket }>("/api/jira/transition", { slug, key, to });
      if (slug === state.slug) putTicket(ticket);
    },
  );
}


/** Labels on the JIRA ticket; the server takes a label written here off the ticket's GitHub issues. */
export function editTicketLabels(key: string, add: string[], remove: string[]): Promise<boolean> {
  const t = ticketOf(key);
  if (!t) return Promise.resolve(false);
  const slug = state.slug;
  const done = optimistic(
    () => {
      t.labels = [...t.labels.filter((l) => !remove.includes(l)), ...add.filter((l) => !t.labels.includes(l))];
    },
    async () => {
      const { ticket } = await api<{ ticket: JiraTicket }>("/api/jira/labels", { slug, key, add, remove });
      if (slug === state.slug) putTicket(ticket);
    },
  );
  // GitHub may have lost the same label: fetch it once polls may write again
  done.then((ok) => {
    if (ok) hooks.reloadBoard();
  });
  return done;
}

/** „Angleichen“: product labels from GitHub into the ticket and off GitHub, JIRA status forward. */
export async function applyTicketDrift(key: string): Promise<boolean> {
  const slug = state.slug;
  busy++;
  try {
    const { ticket } = await api<{ ticket: JiraTicket }>("/api/drift/apply", { slug, key });
    if (slug === state.slug) putTicket(ticket);
    toast(`${key} angeglichen`, "info");
    return true;
  } catch (err) {
    toast(errorText(err));
    return false;
  } finally {
    busy--;
    // GitHub lost labels: fetch it fresh now that polls may write again
    hooks.reloadBoard();
    hooks.render();
  }
}

// ---- Laufplan

/**
 * Queue files of one or two machines (target first: a failure in between leaves a story on both, never on none) and
 * the queue label of the issues: into the plan the files come before the label, out of it the label first.
 */
function planWrite(writes: MachineWrite[], labelIn: Issue[] = [], labelOut: Issue[] = []): Promise<boolean> {
  const slug = state.slug;
  const move = async (i: Issue, to: Column) => putIssue((await api<{ issue: Issue }>("/api/move", { slug, n: i.number, to })).issue);
  return optimistic(
    () => {
      for (const w of writes) state.queues.set(w.server, applyPatch(state.queues.get(w.server), w.patch));
      for (const i of labelIn) applyMove(i, "queue");
      for (const i of labelOut) applyMove(i, "backlog");
    },
    async () => {
      for (const i of labelOut) await move(i, "backlog");
      for (const w of writes) await machineWrite(w.server, slug, () => sc.queueSet(w.server, slug, w.patch));
      for (const i of labelIn) await move(i, "queue");
    },
  );
}

function find(server: string, track: string): { machine: PlanMachine; track: PlanTrack } | null {
  const machine = derive().plan.find((m) => m.server.id === server);
  const t = machine?.tracks.find((x) => x.id === track);
  return machine && t ? { machine, track: t } : null;
}

/** Writes one machine's tracks with some of them changed. */
const writeTracks = (m: PlanMachine, changes: Record<string, TrackChange>, opts?: { drop?: string; add?: string }) =>
  planWrite([{ server: m.server.id, patch: { tracks: tracksPatch(m, changes, opts) } }]);

/** Why nothing can be planned on the machine now, null when it can. */
function blocked(m: PlanMachine): string | null {
  const project = currentProject()?.name ?? "Das Projekt";
  if (m.state === "setup") return `Erst ${project} auf ${m.server.label} einrichten.`;
  if (m.old) return `hollr auf ${m.server.label} aktualisieren – erst dann lassen sich dort Spuren planen.`;
  return null;
}

/**
 * The settings a start uses: the machine's own (queue file), else the project's defaults. Where no agent is pinned,
 * the one every start fills in – the machine's build-agent model (Settings › Modelle), else the project's default.
 */
export function runConfigOf(server: string): RunConfig {
  return runConfigOn(state.queues.get(server)?.config, projectOn(server) ?? currentProject(), state.machineModels.get(server) ?? null);
}

/** The Lauf-Sitzung pick waiting for the machine's next start of the shown repo („Lauf einstellen“); null: none. */
export function runSessionOf(server: string): StartOverride | null {
  const pick = state.runSessionPicks.get(server);
  return pick && pick.slug === state.slug ? pick : null;
}

/**
 * Starts the track's next segment (`advance`), its session with the model and level picked for this one start if
 * any. A hollr from before that op starts nothing: its tracks say „hollr aktualisieren“ from then on. Null when the
 * call failed (the toast says why).
 */
export async function advanceTrack(server: string, track: string, force = false): Promise<AdvanceResult | null> {
  const slug = state.slug;
  const label = state.servers.find((s) => s.id === server)?.label ?? server;
  busy++;
  try {
    const pick = runSessionOf(server);
    const r = await sc.advance(server, slug, track, force, sessionFields(state.machineModels.get(server) ?? null, pick));
    // the pick was for this start
    if (r.started && pick) state.runSessionPicks.delete(server);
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
    await Promise.all([hooks.reloadStatus(), hooks.reloadQueues()]);
  }
}

/** A story dropped on a free track starts right away; „Rückgängig“ (8 s) stops it and puts it back to „Bereit“. */
async function startNow(server: string, track: string, key: string): Promise<void> {
  const r = await advanceTrack(server, track);
  if (!r?.started) return;
  const label = state.servers.find((s) => s.id === server)?.label ?? server;
  toast(`${key} startet auf ${label}`, "info", { label: "Rückgängig", run: () => undoStart(server, track, key) });
}

async function undoStart(server: string, track: string, key: string): Promise<void> {
  try {
    await sc.trackStop(server, state.slug, track);
  } catch (err) {
    toast(errorText(err));
    return;
  }
  await hooks.reloadStatus();
  const hit = find(server, track);
  if (!hit) return;
  // the stopped run's segment is waiting again (no live run): take the story out
  await removeFromPlan(server, track, key);
}

/**
 * A story onto a track before story `before` (null: the end): its open children not planned yet as their own
 * segment, with the queue label. On a free track it starts at once.
 */
export async function planStory(key: string, server: string, track: string, before: string | null = null): Promise<boolean> {
  const d = derive();
  const hit = find(server, track);
  const t = ticketOf(key);
  if (!hit || !d.project) return false;
  const why = blocked(hit.machine);
  if (why) {
    toast(why, "info");
    return false;
  }
  const ns = t ? openChildren(t).filter((n) => !d.trackOf.has(n)) : [];
  if (!ns.length) {
    toast(t?.family.children.length ? `${key} ist schon eingeplant.` : `${key} hat keine offenen Kinder auf GitHub – erst grillen.`, "info");
    return false;
  }
  const free = hit.track.state === "free";
  const segs = insertStory(hit.track.segments, { key, ns, title: t?.summary ?? key }, dropIndex(hit.track.segments, before));
  const queue = d.project.labels.queue;
  const relabel = ns.map((n) => d.issues.get(n)).filter((i): i is Issue => !!i && !i.labels.includes(queue));
  if (!(await planWrite([{ server, patch: { tracks: tracksPatch(hit.machine, { [track]: { segments: segs } }) } }], relabel))) return false;
  if (free) await startNow(server, track, key);
  return true;
}

export interface TrackRef {
  server: string;
  track: string;
}

/** A waiting story to another place on its track or onto any other track (its test flags move along). */
export async function moveStoryTo(key: string, from: TrackRef, to: TrackRef, before: string | null): Promise<boolean> {
  const source = find(from.server, from.track);
  const target = find(to.server, to.track);
  if (!source || !target) return false;
  const why = blocked(target.machine);
  if (why) {
    toast(why, "info");
    return false;
  }
  const writes = moveBetween({ machine: source.machine, track: from.track }, { machine: target.machine, track: to.track }, key, before);
  if (!writes) return false;
  const free = (to.server !== from.server || to.track !== from.track) && target.track.state === "free";
  const ok = await planWrite(writes);
  if (ok && free) await startNow(to.server, to.track, key);
  return ok;
}

/** „＋ Weitere Spur“: a new empty track on the machine; its id. */
export async function addTrack(server: string): Promise<string | null> {
  const m = derive().plan.find((x) => x.server.id === server);
  if (!m) return null;
  const why = blocked(m);
  if (why) {
    toast(why, "info");
    return null;
  }
  const id = nextTrackId(m);
  return (await writeTracks(m, {}, { add: id })) ? id : null;
}

/** „Auf andere Spur › Neue Spur auf …“: a new track on that machine with the story in it. */
export async function moveToNewTrack(key: string, from: TrackRef, server: string): Promise<boolean> {
  const id = await addTrack(server);
  return id !== null && moveStoryTo(key, from, { server, track: id }, null);
}

/** „Spur entfernen“: an empty, idle extra track goes away. */
export function removeTrack(server: string, track: string): Promise<boolean> {
  const hit = find(server, track);
  if (!hit || hit.track.segments.length || hit.track.run) return Promise.resolve(false);
  return writeTracks(hit.machine, {}, { drop: track });
}

/** „Mit nächster verbinden“: one run, one PR. */
export function linkStory(server: string, track: string, key: string): Promise<boolean> {
  const hit = find(server, track);
  const segs = hit && linkNext(hit.track.segments, key);
  return hit && segs ? writeTracks(hit.machine, { [track]: { segments: segs } }) : Promise.resolve(false);
}

/** „Trennen“: every story of the group its own run again. */
export function unlinkGroup(server: string, track: string, index: number): Promise<boolean> {
  const hit = find(server, track);
  const segs = hit && unlink(hit.track.segments, index);
  return hit && segs ? writeTracks(hit.machine, { [track]: { segments: segs } }) : Promise.resolve(false);
}

/** „Aus dem Plan nehmen“: the story's waiting issues lose the queue label and leave the track (flags too). */
export function removeFromPlan(server: string, track: string, key: string): Promise<boolean> {
  const d = derive();
  const hit = find(server, track);
  const story = hit && findStory(hit.track.segments, key)?.story;
  if (!hit || !story) return Promise.resolve(false);
  const issues = story.ns.map((n) => d.issues.get(n)).filter((i): i is Issue => !!i);
  const tickets = Object.fromEntries(story.ns.filter((n) => hit.machine.queue?.tickets[String(n)]).map((n) => [String(n), null]));
  const patch = { tracks: tracksPatch(hit.machine, { [track]: { segments: removeStory(hit.track.segments, key) } }), ...(Object.keys(tickets).length ? { tickets } : {}) };
  return planWrite([{ server, patch }], [], issues);
}

/** Testserver / Testnotiz / Video of a story (every issue of it on that machine). */
export function setStoryFlags(server: string, ns: number[], flags: TicketFlags): Promise<boolean> {
  return planWrite([{ server, patch: { tickets: flagsPatch(ns, flags) } }]);
}

/** „Anhalten“ (false) / „Doch weiter“ (true): whether the track starts its next segment when the run ends. */
export function setAuto(server: string, track: string, auto: boolean): Promise<boolean> {
  const hit = find(server, track);
  return hit ? writeTracks(hit.machine, { [track]: { auto } }) : Promise.resolve(false);
}

/** „▷ Fortsetzen“: on again, the halt cleared, and the next segment started now (also after a failed run). */
export async function resume(server: string, track: string): Promise<void> {
  const hit = find(server, track);
  if (hit && (await writeTracks(hit.machine, { [track]: { auto: true, halt: null } }))) await advanceTrack(server, track, true);
}

/** „Lauf stoppen“: Ctrl-C into the track's run. */
export async function stopTrack(server: string, track: string): Promise<void> {
  try {
    await sc.trackStop(server, state.slug, track);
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
export function saveConfig(server: string, config: RunConfigPatch | null): Promise<boolean> {
  return planWrite([{ server, patch: { config } }]);
}
