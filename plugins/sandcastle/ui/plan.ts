/**
 * Pure logic of the Laufplan (Recto `sandcastle-neu*`, `sandcastle-alle*`, contract v2 „Spuren“): every machine with
 * a project's run tracks, each track an ordered list of segments – a segment is one run and one PR, the children of one
 * story or of several linked ones – the „Bereit“ list, and the edits (move a story within a track or to any other
 * track, link it with the next, split a group, take it out, add or drop a track), each returning the machine's
 * `queue-set` payload. Tracks hold only what the queue files say (a legacy `order` shows as track „1“) plus the
 * children a live run of the track works on: nothing is planned automatically. No DOM, no state – tested in
 * plan.test.ts.
 */
import { ticketPhase } from "./dock";
import { openChildren } from "./tickets";
import type {
  CleanupStep,
  CleanupStepId,
  Issue,
  JiraTicket,
  Phase,
  QueuePatch,
  QueueState,
  Run,
  Server,
  Status,
  StatusTrack,
  StoredRunConfig,
  TicketFlags,
  Track,
  TrackCleanup,
  TrackPatch,
} from "./types";

export type TrackState = "running" | "waiting" | "free" | "paused" | "halted" | "offline" | "setup" | "old";

export interface PlanStory {
  key: string;
  title: string;
  /** this story's issue numbers in the segment – what the queue file holds of it */
  ns: number[];
  /** every child of the story (ticket family, else what the board knows of it) */
  children: number[];
  merged: number;
  /** what the track's live run does with it (the busiest child, `ticketPhase`); queued = not started */
  phase: Phase;
  /** a live run works on it: it stays where it is */
  locked: boolean;
  flags: TicketFlags;
}

export interface PlanSegment {
  stories: PlanStory[];
  /** file: a segment of the track · run: a live run's issues the track doesn't name (hand-started, older board) */
  source: "file" | "run";
  /** the track's live run builds it: it stays first, nothing moves in or out */
  started: boolean;
  /** the stored numbers (written back as they are while the segment is unchanged) */
  raw?: number[];
}

export interface PlanTrack {
  server: Server;
  /** what the user reads as „Spur N“ – the server names tracks by it, so it stays when another track goes */
  id: string;
  state: TrackState;
  /** live run of this track */
  run: Run | null;
  auto: boolean;
  halt: Track["halt"];
  segments: PlanSegment[];
  /** stored in the file (an implicit or migrated track „1“ is not until the first write) */
  stored: boolean;
  /** stories of the track's newest ended run: „Angehalten nach TENDR-412“ */
  after: string[];
  /** the cleanup job of its ended run („Aufräumen“, a server background job); null: none */
  cleanup: TrackCleanup | null;
  /** „Aufräumen“ is offered (`offersCleanup`) */
  cleanable: boolean;
}

export interface PlanMachine {
  server: Server;
  queue: QueueState | null;
  config: StoredRunConfig | null;
  /** the gate predates tracks (`tracks` missing) or didn't know `advance`: „hollr aktualisieren“, no start */
  old: boolean;
  /** offline / setup (the repo isn't checked out there) / ok */
  state: "ok" | "offline" | "setup";
  tracks: PlanTrack[];
}

export interface PlanInput {
  slug: string;
  /** in lane order (own machine first) */
  servers: readonly Server[];
  /** the repo is checked out there */
  checkout: (server: string) => boolean;
  /** the machine's project list answered (only then does a missing checkout mean „einrichten“) */
  known: (server: string) => boolean;
  statuses: ReadonlyMap<string, Status>;
  queues: ReadonlyMap<string, QueueState>;
  issues: ReadonlyMap<number, Pick<Issue, "number" | "state" | "title" | "parent" | "jira">>;
  tickets: readonly Pick<JiraTicket, "key" | "summary" | "family">[];
  /** machines whose gate answered „Unbekannte Operation“ for `advance` */
  oldGates?: ReadonlySet<string>;
}

const NO_FLAGS: TicketFlags = { deploy: false, testnote: false, video: false };

/** Issue → story key: its ticket (family child or `jira` field), else `#<parent story>`, else `#<n>`. */
export function storyKeyOf(input: Pick<PlanInput, "tickets" | "issues">): (n: number) => string {
  const byChild = new Map<number, string>();
  for (const t of input.tickets) for (const c of t.family.children) byChild.set(c.n, t.key);
  return (n) => {
    const i = input.issues.get(n);
    return byChild.get(n) ?? i?.jira ?? (i?.parent ? `#${i.parent}` : `#${n}`);
  };
}

/** The file's legacy order as segments, one per story in order of first appearance (migration to track „1“). */
export function legacySegments(order: readonly number[], keyOf: (n: number) => string): number[][] {
  const groups = new Map<string, number[]>();
  for (const n of order) groups.set(keyOf(n), [...(groups.get(keyOf(n)) ?? []), n]);
  return [...groups.values()];
}

/** Every machine of the plan with its tracks. */
export function planMachines(input: PlanInput): PlanMachine[] {
  const keyOf = storyKeyOf(input);
  const members = new Map<string, number[]>();
  for (const t of input.tickets) members.set(t.key, t.family.children.map((c) => c.n));
  // a ticket with a family has its children there: its grill and spec issues carry the key too, but are no children
  // (a closed grill issue showed as a merged child of a run that had merged nothing)
  const families = new Set(members.keys());
  for (const i of input.issues.values()) {
    const key = keyOf(i.number);
    if (key === `#${i.number}` || families.has(key)) continue;
    const list = members.get(key) ?? [];
    if (!list.includes(i.number)) members.set(key, [...list, i.number]);
  }
  const titles = new Map(input.tickets.map((t) => [t.key, t.summary]));
  const titleOf = (key: string, n: number) =>
    titles.get(key) ?? (key.startsWith("#") ? input.issues.get(Number(key.slice(1)))?.title : undefined) ?? input.issues.get(n)?.title ?? key;
  /** a number shows on one track only (the first that names it) */
  const seen = new Set<number>();

  const out: PlanMachine[] = [];
  for (const server of input.servers) {
    const id = server.id;
    const checkout = input.checkout(id);
    if (!checkout && (!server.online || !input.known(id))) continue;
    const status = input.statuses.get(id);
    const q = input.queues.get(id) ?? null;
    const old = (!!q && !("tracks" in q)) || !!input.oldGates?.has(id);
    const runs = (status?.runs ?? []).filter((r) => r.slug === input.slug);
    const live = runs.filter((r) => r.status !== "ended");
    const stored = q?.tracks ?? [];
    const files: { t: Pick<Track, "id" | "segments" | "auto" | "halt">; stored: boolean }[] = stored.length
      ? stored.map((t) => ({ t, stored: true }))
      : [{ t: { id: "1", segments: legacySegments(q?.order ?? [], keyOf), auto: !q?.order.length, halt: null }, stored: false }];
    // runs without a track (hand-started, older hollr) show on the first track
    const runOf = (trackId: string, first: boolean) => live.find((r) => r.track?.id === trackId) ?? (first ? live.find((r) => !r.track) : undefined) ?? null;
    // an ended run's lock stays (the server records why it ended): only an open one keeps the track busy
    const entryOf = (trackId: string) => status?.tracks?.find((t) => t.slug === input.slug && t.id === trackId);
    const lockOf = (trackId: string) => {
      const lock = entryOf(trackId)?.lock ?? null;
      return lock && !lock.endedAt ? lock : null;
    };

    const tracks = files.map(({ t, stored: isStored }, index): PlanTrack => {
      const run = runOf(t.id, index === 0);
      const inRun = new Set(run?.issues.map((i) => i.n) ?? []);
      const flagsOf = (n: number) => q?.tickets[String(n)] ?? null;
      const phaseOf = (n: number): Phase => {
        if (input.issues.get(n)?.state === "closed") return "merged";
        return run?.issues.find((i) => i.n === n)?.phase ?? "queued";
      };
      const storiesOf = (ns: readonly number[]): PlanStory[] => {
        const groups = new Map<string, number[]>();
        for (const n of ns) groups.set(keyOf(n), [...(groups.get(keyOf(n)) ?? []), n]);
        return [...groups].map(([key, list]) => {
          const children = [...new Set([...(members.get(key) ?? []), ...list])];
          const phase = ticketPhase(list.map(phaseOf));
          return {
            key,
            title: titleOf(key, list[0] ?? 0),
            ns: list,
            children,
            merged: children.filter((n) => phaseOf(n) === "merged").length,
            phase,
            locked: !!run && phase !== "queued" && phase !== "merged",
            flags: list.map(flagsOf).find((f) => f) ?? NO_FLAGS,
          };
        });
      };
      const take = (ns: readonly number[]) =>
        ns.filter((n) => {
          if (seen.has(n) || (input.issues.get(n)?.state !== "open" && !inRun.has(n))) return false;
          seen.add(n);
          return true;
        });
      const segments: PlanSegment[] = [];
      const fileSegs = t.segments.map((raw) => ({ raw, ns: take(raw) }));
      const first = fileSegs[0];
      const lock = lockOf(t.id);
      if (run && first && run.issues.some((i) => first.raw.includes(i.n))) {
        const rest = take(run.issues.map((i) => i.n).filter((n) => !first.raw.includes(n)));
        segments.push({ stories: storiesOf([...first.ns, ...rest]), source: "file", started: true, raw: first.raw });
        fileSegs.shift();
      } else if (run) {
        const ns = take(run.issues.map((i) => i.n));
        if (ns.length) segments.push({ stories: storiesOf(ns), source: "run", started: true });
      } else if (lock && first && lock.order?.some((n) => first.raw.includes(n))) {
        // an open lock without its run yet (the server lists one run per folder: a second track's run of the project
        // shows only once its worktree does) – its segment is built already and must not move or start again
        if (first.ns.length) segments.push({ stories: storiesOf(first.ns), source: "file", started: true, raw: first.raw });
        fileSegs.shift();
      }
      for (const s of fileSegs) if (s.ns.length) segments.push({ stories: storiesOf(s.ns), source: "file", started: false, raw: s.raw });
      const waiting = segments.some((s) => !s.started);
      const state: TrackState = !server.online
        ? "offline"
        : !checkout
          ? "setup"
          : run
            ? run.status === "waiting"
              ? "waiting"
              : "running"
            : lock
              ? "running"
              : !waiting
                ? "free"
                : old
                  ? "old"
                  : t.halt
                    ? "halted"
                    : "paused";
      const ended = runs.filter((r) => r.status === "ended" && (r.track?.id ?? "1") === t.id).sort((a, b) => Date.parse(b.endedAt ?? "0") - Date.parse(a.endedAt ?? "0"))[0];
      return {
        server,
        id: t.id,
        state,
        run,
        auto: t.auto,
        halt: t.halt,
        segments,
        stored: isStored,
        after: ended ? [...new Set(ended.issues.map((i) => keyOf(i.n)))] : [],
        cleanup: entryOf(t.id)?.cleanup ?? null,
        cleanable: offersCleanup(state, entryOf(t.id)),
      };
    });
    out.push({ server, queue: q, config: q?.config ?? null, old, state: !server.online ? "offline" : checkout ? "ok" : "setup", tracks });
  }
  return out;
}

/** Every track of every machine, in lane order. */
export const allTracks = (machines: readonly PlanMachine[]): PlanTrack[] => machines.flatMap((m) => m.tracks);

// ---- Bereit

export interface ReadyStory {
  key: string;
  title: string;
  /** its open children: what planning it puts into a track */
  ns: number[];
  total: number;
}

export interface ReadyLists {
  /** grilled (open children), none of them on a track */
  ready: ReadyStory[];
  /** an open grill issue, no story yet */
  grill: ReadyStory[];
  /** Selected or in progress, nothing on GitHub */
  noStory: ReadyStory[];
}

/** „Bereit“ and its folded lists; `planned`: issues on some track (queue labels don't count). */
export function readyLists(
  tickets: readonly Pick<JiraTicket, "key" | "summary" | "family" | "category" | "status">[],
  planned: (n: number) => boolean,
  selected: string | null,
): ReadyLists {
  const out: ReadyLists = { ready: [], grill: [], noStory: [] };
  for (const t of tickets) {
    if (t.category === "done") continue;
    const f = t.family;
    const ns = openChildren(t);
    const s = { key: t.key, title: t.summary, ns, total: f.children.length };
    if (ns.length) {
      if (!ns.some(planned)) out.ready.push(s);
    } else if (f.grill?.state === "open" && !f.story) out.grill.push(s);
    else if (!f.story && !f.grill && !f.children.length && (t.status === selected || t.category === "indeterminate")) out.noStory.push(s);
  }
  return out;
}

/** Issue numbers on any track of the plan. */
export function plannedIssues(machines: readonly PlanMachine[]): Set<number> {
  return new Set(allTracks(machines).flatMap((t) => t.segments.flatMap((s) => s.stories.flatMap((x) => x.ns))));
}

// ---- edits on a track's segments: unchanged segments stay the same objects; null when nothing changes

type Story = Pick<PlanStory, "key" | "ns"> & Partial<PlanStory>;

/** First segment that may change (started ones stay on top). */
export const firstMovable = (segs: readonly PlanSegment[]): number => {
  const i = segs.findIndex((s) => !s.started);
  return i < 0 ? segs.length : i;
};

/** Segment index of a drop before story `before` (null: the end), never above a started one. */
export function dropIndex(segs: readonly PlanSegment[], before: string | null): number {
  const i = before === null ? -1 : segs.findIndex((s) => s.stories.some((x) => x.key === before));
  return Math.max(firstMovable(segs), i < 0 ? segs.length : i);
}

const asStory = (s: Story): PlanStory => ({ title: s.key, children: s.ns, merged: 0, phase: "queued", locked: false, flags: NO_FLAGS, ...s });

/** The story as its own segment at index `at`. */
export function insertStory(segs: readonly PlanSegment[], story: Story, at: number): PlanSegment[] {
  const out = [...segs];
  out.splice(Math.min(Math.max(at, firstMovable(segs)), segs.length), 0, { stories: [asStory(story)], source: "file", started: false });
  return out;
}

/** Without the story (in segments that have not started); empty segments drop out. */
export function removeStory(segs: readonly PlanSegment[], key: string): PlanSegment[] {
  return segs.flatMap((s) => {
    if (s.started || !s.stories.some((x) => x.key === key)) return [s];
    const stories = s.stories.filter((x) => x.key !== key);
    return stories.length ? [{ stories, source: s.source, started: false }] : [];
  });
}

/** The waiting story with this key and its segment. */
export function findStory(segs: readonly PlanSegment[], key: string): { seg: PlanSegment; story: PlanStory } | null {
  for (const seg of segs) {
    if (seg.started) continue;
    const story = seg.stories.find((x) => x.key === key);
    if (story) return { seg, story };
  }
  return null;
}

const shape = (segs: readonly PlanSegment[]) => JSON.stringify(segs.map((s) => s.stories.map((x) => x.key)));

/** Moves a waiting story to its own segment before `before` (null: the end). */
export function moveStory(segs: readonly PlanSegment[], key: string, before: string | null): PlanSegment[] | null {
  const hit = findStory(segs, key);
  if (!hit || before === key) return null;
  const rest = removeStory(segs, key);
  const next = insertStory(rest, hit.story, dropIndex(rest, before));
  return shape(segs) === shape(next) ? null : next;
}

/** The story the menu would link with: the first of the next segment, when this story ends its own (both waiting). */
export function nextKey(segs: readonly PlanSegment[], key: string): string | null {
  const i = segs.findIndex((s) => s.stories.some((x) => x.key === key));
  const a = segs[i];
  const b = segs[i + 1];
  if (!a || !b || a.started || b.started || a.stories[a.stories.length - 1]?.key !== key) return null;
  return b.stories[0]?.key ?? null;
}

/** The story with its following one in one segment („Mit nächster verbinden“). */
export function linkNext(segs: readonly PlanSegment[], key: string): PlanSegment[] | null {
  if (!nextKey(segs, key)) return null;
  const i = segs.findIndex((s) => s.stories.some((x) => x.key === key));
  const a = segs[i] as PlanSegment;
  const b = segs[i + 1] as PlanSegment;
  const out = [...segs];
  out.splice(i, 2, { stories: [...a.stories, ...b.stories], source: "file", started: false });
  return out;
}

/** A linked group into one segment per story („Trennen“). */
export function unlink(segs: readonly PlanSegment[], index: number): PlanSegment[] | null {
  const s = segs[index];
  if (!s || s.started || s.stories.length < 2) return null;
  const out = [...segs];
  out.splice(index, 1, ...s.stories.map((x): PlanSegment => ({ stories: [x], source: "file", started: false })));
  return out;
}

// ---- payloads

/** What the file stores of the segments: run-only segments aren't the track's; unchanged ones as stored. */
export const fileSegments = (segs: readonly PlanSegment[]): number[][] =>
  segs.filter((s) => s.source === "file").map((s) => s.raw ?? s.stories.flatMap((x) => x.ns));

/** The next free track id of the machine („1“, „2“, …). */
export function nextTrackId(m: Pick<PlanMachine, "tracks">): string {
  return String(Math.max(0, ...m.tracks.map((t) => Number(t.id)).filter(Number.isFinite)) + 1);
}

export interface TrackChange {
  segments?: PlanSegment[];
  auto?: boolean;
  /** clears the halt */
  halt?: null;
}

/**
 * The machine's whole `tracks` list for `queue-set` with some tracks changed (`changes` by id), one dropped
 * (`drop`) or one new one (`add`, with `changes[add].segments` if given, else empty). An implicit track („1“ without
 * a stored list, or a migrated legacy order) is written once anything changes on the machine.
 */
export function tracksPatch(m: Pick<PlanMachine, "tracks">, changes: Record<string, TrackChange>, opts: { drop?: string; add?: string } = {}): TrackPatch[] {
  const out: TrackPatch[] = m.tracks
    .filter((t) => t.id !== opts.drop)
    .map((t) => {
      const c = changes[t.id] ?? {};
      return { id: t.id, segments: fileSegments(c.segments ?? t.segments), auto: c.auto ?? t.auto, ...(c.halt === null ? { halt: null } : {}) };
    });
  if (opts.add) out.push({ id: opts.add, segments: fileSegments(changes[opts.add]?.segments ?? []), auto: true });
  return out;
}

/**
 * `queue-set` of the machine's whole tracks list. The legacy `order` is cleared by the write that first stores tracks
 * (they hold it now, as track „1“) and by the one that drops the last track – else it came back as an implicit track.
 */
export function tracksWrite(m: Pick<PlanMachine, "queue">, tracks: TrackPatch[]): QueuePatch {
  return m.queue?.order.length && (!m.queue.tracks?.length || !tracks.length) ? { tracks, order: [] } : { tracks };
}

/** The patch with the track's autopilot off: what a board's own start writes first (`hollr watch` would start it). */
export const autoOff = (p: QueuePatch, track: string): QueuePatch => (p.tracks ? { ...p, tracks: p.tracks.map((t) => (t.id === track ? { ...t, auto: false } : t)) } : p);

/** The stored tracks with the track's autopilot on, the rest as stored (what the start changed stays). */
export const autoOn = (q: Pick<QueueState, "tracks">, track: string): QueuePatch => ({
  tracks: (q.tracks ?? []).map((t) => ({ id: t.id, segments: t.segments, auto: t.id === track || t.auto })),
});

// ---- every project at once: the Laufplan by machine

/** One real track of a project on the machine. */
export interface BlockTrack {
  slug: string;
  /** the project's name */
  project: string;
  machine: PlanMachine;
  track: PlanTrack;
}

/** Where a story of the project dropped on the machine's „Frei“ goes. */
export interface FreeSlot {
  slug: string;
  project: string;
  /** the project's free track there (`exists`: stored or implicit, else a new one is written with the story); null:
   *  the machine's hollr predates tracks, the project is missing there, or its project list has not answered yet */
  target: { track: string; exists: boolean } | null;
  /** the project is not checked out there */
  missing: boolean;
  /** the machine's project list has not answered yet: whether the project is there is not known */
  pending: boolean;
}

/** A machine with every visible project's real tracks and one „Frei“ slot per visible project. */
export interface MachineBlock {
  server: Server;
  state: "ok" | "offline";
  tracks: BlockTrack[];
  free: FreeSlot[];
}

const BUSY: Readonly<Partial<Record<TrackState, true>>> = { running: true, waiting: true, halted: true };

/** A track worth a column: stored, running, holding stories or halted (an implicit empty track „1“ is not). */
const isRealTrack = (t: PlanTrack) => t.stored || !!t.run || t.segments.length > 0 || !!BUSY[t.state];

/** A track of the machine takes a story (drop, „Auf andere Spur“): it answers and its hollr knows tracks – a write
 *  to any other could only fail. */
export const takesStories = (m: Pick<PlanMachine, "state" | "old"> | undefined): boolean => m?.state === "ok" && !m.old;

/**
 * The „Frei“ slot of a project on a machine (`machine`: its PlanMachine there, undefined when the machine has none;
 * `known`: the machine's project list answered): missing without a checkout, pending while that is not known yet;
 * the first free empty track (an implicit „1“ counts, not stored = `exists: false`), else the next track id, to be
 * written with the story.
 */
export function freeSlot(machine: PlanMachine | undefined, slug: string, project: string, known = true): FreeSlot {
  if (!machine && !known) return { slug, project, target: null, missing: false, pending: true };
  if (!machine || machine.state === "setup") return { slug, project, target: null, missing: true, pending: false };
  if (machine.old) return { slug, project, target: null, missing: false, pending: false };
  const free = machine.tracks.find((t) => t.state === "free" && !t.segments.length);
  return { slug, project, target: free ? { track: free.id, exists: free.stored } : { track: nextTrackId(machine), exists: false }, missing: false, pending: false };
}

/** Every machine (in the order given) with the projects' real tracks, by project name and track, and their „Frei“. */
export function machineBlocks(
  servers: readonly Server[],
  projects: readonly { slug: string; name: string; plan: readonly PlanMachine[] }[],
  known: (server: string) => boolean = () => true,
): MachineBlock[] {
  const byName = [...projects].sort((a, b) => a.name.localeCompare(b.name, "de") || a.slug.localeCompare(b.slug));
  return servers.map((server) => {
    const tracks: BlockTrack[] = [];
    const free: FreeSlot[] = [];
    for (const p of byName) {
      const machine = p.plan.find((m) => m.server.id === server.id);
      for (const track of machine?.tracks ?? []) if (isRealTrack(track)) tracks.push({ slug: p.slug, project: p.name, machine: machine as PlanMachine, track });
      free.push(freeSlot(machine, p.slug, p.name, known(server.id)));
    }
    return { server, state: server.online ? "ok" : "offline", tracks, free };
  });
}

/**
 * The halt the server writes when a run stopped without a word (server `sandcastle.ts` ends its lock „unterbrochen“,
 * `laufplan.ts` haltReason „Unterbrochen – offen: #12 #13“): the issues it left open; null for any other halt.
 */
export function interruptedOpen(halt: Track["halt"] | null | undefined): number[] | null {
  if (!halt || !/^Unterbrochen\b/.test(halt.reason)) return null;
  return [...(halt.reason.split("offen:")[1] ?? "").matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
}

/** The server stopped the track's run when it ended without a word („unterbrochen“, its own state on the board). */
export const isInterrupted = (t: Pick<PlanTrack, "state" | "halt">) => t.state === "halted" && interruptedOpen(t.halt) !== null;

// ---- the two desktop layouts (Recto `sandcastle-alle-3` „Laufplan · Karten“ and „· Tabelle“)

export type PlanLayout = "cards" | "table";

/** The stored layout; anything else is the cards. */
export const planLayout = (stored: unknown): PlanLayout => (stored === "table" ? "table" : "cards");

/** A track with nothing on it and nothing going on: a chip in „Karten“, a row with a drop field in „Tabelle“. */
export const isCompact = (t: Pick<PlanTrack, "state" | "run" | "segments" | "cleanup">): boolean =>
  !t.run && !t.cleanup && !t.segments.length && t.state !== "running" && t.state !== "waiting";

/** Stories after the track's first segment („Danach“ in the table). */
export const laterStories = (t: Pick<PlanTrack, "segments">): number => t.segments.slice(1).reduce((n, s) => n + s.stories.length, 0);

/** „dieser Mac · 2 laufen · 1 frei“: the machine's tracks by state, „keine Spur“ without any. */
export function machineSummary(b: Pick<MachineBlock, "server" | "state" | "tracks">): string {
  if (b.state === "offline") return `${b.server.self ? "dieser Mac · " : ""}offline`;
  const words: [number, string, string][] = [];
  const add = (one: string, many: string) => {
    const w = words.find((x) => x[1] === one);
    if (w) w[0]++;
    else words.push([1, one, many]);
  };
  for (const { track: t } of b.tracks) {
    if (isInterrupted(t)) add("unterbrochen", "unterbrochen");
    else if (t.state === "running") add("läuft", "laufen");
    else if (t.state === "waiting") add("wartet auf dich", "warten auf dich");
    else if (t.state === "halted") add("gestoppt", "gestoppt");
    else if (t.state === "paused") add(t.auto ? "startet gleich" : "angehalten", t.auto ? "starten gleich" : "angehalten");
    else if (t.state === "free") add("frei", "frei");
  }
  const parts = words.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  return [b.server.self ? "dieser Mac" : null, ...(parts.length ? parts : ["keine Spur"])].filter(Boolean).join(" · ");
}

/** One row of the table: a track of the machine (`first`: the row that names the machine, `span` rows long), or the
 *  machine alone when it has no track (`track` null). */
export interface TableRow {
  block: MachineBlock;
  track: BlockTrack | null;
  first: boolean;
  span: number;
}

/** The table's rows: per machine (in the blocks' order) one per track, or one for the machine without any. */
export function tableRows(blocks: readonly MachineBlock[]): TableRow[] {
  return blocks.flatMap((block): TableRow[] =>
    block.tracks.length
      ? block.tracks.map((track, i) => ({ block, track, first: i === 0, span: block.tracks.length }))
      : [{ block, track: null, first: true, span: 1 }],
  );
}

/** The same test flags on every issue of a story. */
export const flagsPatch = (ns: readonly number[], flags: TicketFlags): QueuePatch["tickets"] => Object.fromEntries(ns.map((n) => [String(n), flags]));

export interface MachineWrite {
  server: string;
  patch: QueuePatch;
}

/**
 * A waiting story from one track to another (same or other machine) before story `before`: on one machine one write,
 * across machines the target first (it gains the story with its test flags), then the source (it loses both).
 * Machines and tracks count by id: each caller's `derive()` makes new objects for the same plan.
 */
export function moveBetween(
  from: { machine: PlanMachine; track: string },
  to: { machine: PlanMachine; track: string },
  key: string,
  before: string | null,
): MachineWrite[] | null {
  const sameMachine = from.machine.server.id === to.machine.server.id;
  const source = from.machine.tracks.find((t) => t.id === from.track);
  const target = (sameMachine ? from.machine : to.machine).tracks.find((t) => t.id === to.track);
  const hit = source && findStory(source.segments, key);
  if (!source || !target || !hit) return null;
  if (source === target) {
    const segs = moveStory(source.segments, key, before);
    return segs ? [{ server: from.machine.server.id, patch: tracksWrite(from.machine, tracksPatch(from.machine, { [source.id]: { segments: segs } })) }] : null;
  }
  const without = removeStory(source.segments, key);
  const withIt = insertStory(target.segments, hit.story, dropIndex(target.segments, before));
  if (sameMachine)
    return [{ server: from.machine.server.id, patch: tracksWrite(from.machine, tracksPatch(from.machine, { [source.id]: { segments: without }, [target.id]: { segments: withIt } })) }];
  const flags: Record<string, TicketFlags> = {};
  const cleared: Record<string, null> = {};
  for (const n of hit.story.ns) {
    const f = from.machine.queue?.tickets[String(n)];
    if (f) {
      flags[String(n)] = f;
      cleared[String(n)] = null;
    }
  }
  const has = Object.keys(flags).length > 0;
  return [
    { server: to.machine.server.id, patch: { ...tracksWrite(to.machine, tracksPatch(to.machine, { [target.id]: { segments: withIt } })), ...(has ? { tickets: flags } : {}) } },
    { server: from.machine.server.id, patch: { ...tracksWrite(from.machine, tracksPatch(from.machine, { [source.id]: { segments: without } })), ...(has ? { tickets: cleared } : {}) } },
  ];
}

/** The stored queue after a `queue-set` (the optimistic copy until the gate answers). */
export function applyPatch(q: QueueState | null | undefined, p: QueuePatch): QueueState {
  const base: QueueState = q ?? { order: [], tickets: {}, config: null, tracks: [] };
  const tickets = { ...base.tickets };
  for (const [k, v] of Object.entries(p.tickets ?? {})) {
    if (v) tickets[k] = v;
    else delete tickets[k];
  }
  const out: QueueState = { ...base, tickets };
  if (p.order) out.order = p.order;
  // stored as the gate stores it: a config without an agent is not pinned
  if (p.config !== undefined) out.config = p.config && { ...p.config, agent: p.config.agent ?? null };
  if (p.tracks) {
    const before = new Map((base.tracks ?? []).map((t) => [t.id, t]));
    out.tracks = p.tracks.map((t) => {
      const was = before.get(t.id);
      return { id: t.id, segments: t.segments.filter((s) => s.length), auto: t.auto, halt: t.halt === undefined ? (was?.halt ?? null) : t.halt, ran: was?.ran ?? null };
    });
  }
  return out;
}

/**
 * „Liste umziehen“: every waiting segment of the source machine's tracks moves to the target as new tracks behind
 * its own (same order, flags along); the source keeps only what runs. Null when nothing waits.
 */
export function planMove(source: PlanMachine, target: Pick<PlanMachine, "tracks" | "queue">): { target: QueuePatch; source: QueuePatch; stories: number } | null {
  const moving = source.tracks.map((t) => t.segments.filter((s) => !s.started && s.source === "file")).filter((segs) => segs.length);
  if (!moving.length) return null;
  let next = Number(nextTrackId(target));
  const added = moving.map((segs): TrackPatch => ({ id: String(next++), segments: fileSegments(segs), auto: true }));
  const flags: Record<string, TicketFlags> = {};
  const cleared: Record<string, null> = {};
  for (const n of added.flatMap((t) => t.segments.flat())) {
    const f = source.queue?.tickets[String(n)];
    if (f) {
      flags[String(n)] = f;
      cleared[String(n)] = null;
    }
  }
  const kept = Object.fromEntries(source.tracks.map((t) => [t.id, { segments: t.segments.filter((s) => s.started) }]));
  return {
    // the target's own tracks stay; an implicit empty one (nothing stored) gives way to the moved ones
    target: { ...tracksWrite(target, [...tracksPatch(target, {}).filter((t, i) => t.segments.length || target.tracks[i]?.stored), ...added]), tickets: flags },
    source: { ...tracksWrite(source, tracksPatch(source, kept)), tickets: cleared },
    stories: moving.flat().reduce((sum, s) => sum + s.stories.length, 0),
  };
}

// ---- where a story is

export interface StoryPlace {
  track: PlanTrack;
  seg: PlanSegment;
  /** its number in the track (1 = first segment) */
  pos: number;
  /** the track's live run builds its segment */
  started: boolean;
}

/** Story key → its first place in the plan (done stories of a running segment don't count). */
export function storyPlaces(machines: readonly PlanMachine[]): Map<string, StoryPlace> {
  const out = new Map<string, StoryPlace>();
  for (const track of allTracks(machines))
    track.segments.forEach((seg, i) => {
      for (const x of seg.stories) if (!out.has(x.key) && !(seg.started && x.phase === "merged")) out.set(x.key, { track, seg, pos: i + 1, started: seg.started });
    });
  return out;
}

/** „workr“, or „workr · Spur 2“ when the machine has more than one track or its only one is not „Spur 1“. */
export function trackName(m: Pick<PlanMachine, "tracks">, t: Pick<PlanTrack, "server" | "id">): string {
  return m.tracks.length > 1 || t.id !== "1" ? `${t.server.label} · Spur ${t.id}` : t.server.label;
}

/** The state word in the track's head. */
export function trackLabel(t: Pick<PlanTrack, "state" | "auto">): string {
  switch (t.state) {
    case "running":
      return "läuft";
    case "waiting":
      return "wartet auf dich";
    case "free":
      return "frei";
    case "paused":
      return t.auto ? "startet gleich" : "angehalten";
    case "halted":
      return "gestoppt";
    case "offline":
      return "offline";
    case "setup":
      return "nicht eingerichtet";
    case "old":
      return "hollr veraltet";
  }
}

// ---- Aufräumen (gate `track-cleanup*`)

/**
 * „Aufräumen“ is offered on a track whose run ended and left things behind: halted, or paused after a run that did
 * not finish („gestoppt“, „unterbrochen“ …) – with its lock in the machine's status, on a hollr that knows the op
 * (its status entries carry `cleanup`), and no job yet.
 */
export function offersCleanup(state: TrackState, entry: StatusTrack | undefined): boolean {
  if (!entry || !("cleanup" in entry) || entry.cleanup || !entry.lock?.endedAt) return false;
  return state === "halted" || (state === "paused" && entry.lock.endReason !== "fertig");
}

/** What the confirm sends: the ticked steps – one with a loss only with „Trotzdem verwerfen“ – and those forced. */
export function cleanupRequest(
  steps: readonly CleanupStep[],
  chosen: ReadonlySet<CleanupStepId>,
  forced: ReadonlySet<CleanupStepId>,
): { steps: CleanupStepId[]; force: CleanupStepId[] } {
  const go = steps.filter((s) => chosen.has(s.id) && (!s.loss || forced.has(s.id)));
  return { steps: go.map((s) => s.id), force: go.filter((s) => s.loss).map((s) => s.id) };
}

export interface CleanupNote {
  tone: "working" | "failed";
  /** the lane's state word */
  state: string;
  head: string;
  text: string;
  /** bar segments filled (steps done), of `of` */
  done: number;
  of: number;
}

/** A track's cleanup job as its lane shows it (Recto `sandcastle-alle-2` „Lauf aufräumen · Zustände“). */
export function cleanupNote(c: TrackCleanup): CleanupNote {
  const failed = c.phase === "failed";
  const of = Math.max(1, c.of);
  const step = Math.min(of, Math.max(1, c.step));
  return {
    tone: failed ? "failed" : "working",
    state: failed ? "Fehler" : "räumt auf",
    head: failed ? `Aufräumen hängt bei ${step} von ${of}` : `Räumt auf · ${step} von ${of}`,
    text: failed ? c.error || c.label : c.label || "wartet auf den Start …",
    done: step - 1,
    of,
  };
}

/** `<slug>#<track>`: a cleanup job within one machine's status */
export const cleanupKey = (slug: string, track: string) => `${slug}#${track}`;

/**
 * A machine's new status against its last one and the jobs this board queued there (`queued`: key → the job's
 * answer and when it was queued). `asked`: when the new status was asked for – one asked before a job was queued
 * does not know it yet, so the job is shown as queued and not counted as done. `finished`: jobs that were queued or
 * running and are gone (done); `settled`: queued keys the new status answers for (shown or done).
 */
export function settleCleanups(
  prev: Status | undefined,
  next: Status,
  asked: number,
  queued: ReadonlyMap<string, { job: TrackCleanup; at: number }>,
): { status: Status; finished: string[]; settled: string[] } {
  const jobs = new Set((next.tracks ?? []).filter((t) => t.cleanup).map((t) => cleanupKey(t.slug, t.id)));
  const candidates = new Set((prev?.tracks ?? []).filter((t) => t.cleanup && t.cleanup.phase !== "failed").map((t) => cleanupKey(t.slug, t.id)));
  const settled: string[] = [];
  const early = new Map<string, TrackCleanup>();
  for (const [key, q] of queued) {
    if (q.at > asked) early.set(key, q.job);
    else {
      settled.push(key);
      candidates.add(key);
    }
  }
  const finished = [...candidates].filter((key) => !jobs.has(key) && !early.has(key));
  if (!early.size) return { status: next, finished, settled };
  const tracks = [...(next.tracks ?? [])];
  for (const [key, job] of early) {
    if (jobs.has(key)) continue;
    const at = key.lastIndexOf("#");
    const slug = key.slice(0, at);
    const id = key.slice(at + 1);
    const i = tracks.findIndex((t) => t.slug === slug && t.id === id);
    if (i < 0) tracks.push({ slug, id, lock: null, cleanup: job });
    else tracks[i] = { ...tracks[i], slug, id, lock: tracks[i]?.lock ?? null, cleanup: job };
  }
  return { status: { ...next, tracks }, finished, settled };
}
