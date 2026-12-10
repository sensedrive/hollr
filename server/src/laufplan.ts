/**
 * The „Laufplan“ part of queue.json (pure): the board's run tracks („Spuren“) – each an ordered list of segments
 * (one run / one PR each) with its `auto` flag, why auto stopped (`halt`) and the segment `advance` last started
 * (`ran`) – and how a track's run lock finds its flow. The loop never reads any of it.
 */
import type { Flow, FlowAssignment } from "./flows";
import type { RunTest, TicketFlags } from "./sandcastle";

export interface Halt {
  reason: string;
  at: string;
}

export interface Ran {
  at: string;
  order: number[];
  /** the session the run got */
  pane: string | null;
}

export interface Track {
  /** unique in the file, never reused within it */
  id: string;
  /** in order; segments[0] is active (running or next to run) */
  segments: number[][];
  /** continue with the next segment after a run ends */
  auto: boolean;
  halt: Halt | null;
  ran: Ran | null;
}

/** Positive integers of a list, first occurrence kept; not a list: none. */
export const positiveInts = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n > 0))] : [];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Track ids name the track's lock file: letters, digits, `-` and `_`. */
const TRACK_ID = /^[A-Za-z0-9_-]{1,32}$/;

export const haltOf = (v: unknown): Halt | null =>
  isObject(v) && typeof v.reason === "string" && v.reason.trim()
    ? { reason: v.reason.trim(), at: typeof v.at === "string" ? v.at : "" }
    : null;

export const ranOf = (v: unknown): Ran | null =>
  isObject(v) && typeof v.at === "string" && Array.isArray(v.order)
    ? {
        at: v.at,
        order: positiveInts(v.order),
        pane: typeof v.pane === "string" && v.pane ? v.pane : null,
      }
    : null;

/** Segments without numbers `seen` already has (it takes the kept ones), empty ones dropped. */
function segmentsOf(v: unknown, seen: Set<number>): number[][] {
  const out: number[][] = [];
  for (const segment of Array.isArray(v) ? v : []) {
    const kept = positiveInts(segment).filter((n) => !seen.has(n));
    for (const n of kept) seen.add(n);
    if (kept.length) out.push(kept);
  }
  return out;
}

/** The stored tracks, read leniently: broken or repeated ids skipped, numbers unique across the file. */
export function tracksOf(v: unknown): Track[] {
  const seen = new Set<number>();
  const ids = new Set<string>();
  const out: Track[] = [];
  for (const t of Array.isArray(v) ? v : []) {
    if (!isObject(t) || typeof t.id !== "string" || !TRACK_ID.test(t.id) || ids.has(t.id)) continue;
    ids.add(t.id);
    out.push({
      id: t.id,
      segments: segmentsOf(t.segments, seen),
      auto: t.auto === true,
      halt: haltOf(t.halt),
      ran: ranOf(t.ran),
    });
  }
  return out;
}

/**
 * `tracks` of a `queue-set`: replaces the stored list. Ids unique, segments lists of issue numbers (deduplicated
 * across the file, empty ones dropped), `auto` a boolean; `halt`/`ran` stay from the stored track with the same
 * id unless given. Never adds a number.
 */
export function validateTracks(v: unknown, stored: Track[], now: string): Track[] {
  if (!Array.isArray(v)) throw new Error("tracks muss eine Liste von Spuren sein.");
  const seen = new Set<number>();
  const ids = new Set<string>();
  return v.map((t) => {
    if (!isObject(t)) throw new Error("Eine Spur muss ein Objekt sein.");
    if (typeof t.id !== "string" || !TRACK_ID.test(t.id))
      throw new Error(`Ungültige Spur-Kennung „${String(t.id ?? "")}“.`);
    if (ids.has(t.id)) throw new Error(`Spur „${t.id}“ kommt doppelt vor.`);
    ids.add(t.id);
    if (!Array.isArray(t.segments) || !t.segments.every(Array.isArray))
      throw new Error(
        `segments von Spur „${t.id}“ muss eine Liste von Listen von Issue-Nummern sein.`,
      );
    if (t.auto !== undefined && typeof t.auto !== "boolean")
      throw new Error(`auto von Spur „${t.id}“ muss true oder false sein.`);
    const before = stored.find((x) => x.id === t.id);
    let halt = before?.halt ?? null;
    if (t.halt === null) halt = null;
    else if (t.halt !== undefined) {
      const h = haltOf(t.halt);
      if (!h) throw new Error(`halt von Spur „${t.id}“ muss null oder {reason} sein.`);
      halt = { reason: h.reason, at: h.at || now };
    }
    let ran = before?.ran ?? null;
    if (t.ran === null) ran = null;
    else if (t.ran !== undefined) {
      ran = ranOf(t.ran);
      if (!ran) throw new Error(`ran von Spur „${t.id}“ muss null oder {at, order} sein.`);
    }
    return { id: t.id, segments: segmentsOf(t.segments, seen), auto: t.auto === true, halt, ran };
  });
}

/** Lock file name of a track: `<slug with / → __>__<id>.json`. */
export const trackLockName = (slug: string, id: string) =>
  `${slug.replaceAll("/", "__")}__${id}.json`;

/** Weakest to strongest: note = test server only, instructions = + test note with test data, video = + screencast. */
const TEST_RANK: readonly RunTest[] = ["none", "note", "instructions", "video"];

/** The run's test choice: the stronger of the machine's and what the segment's tickets ask for. */
export function testChoice(configured: RunTest, flags: (TicketFlags | undefined)[]): RunTest {
  const asked = (f: TicketFlags | undefined): RunTest =>
    f?.video ? "video" : f?.testnote ? "instructions" : f?.deploy ? "note" : "none";
  return [configured, ...flags.map(asked)].reduce((a, b) =>
    TEST_RANK.indexOf(b) > TEST_RANK.indexOf(a) ? b : a,
  );
}

/**
 * The flow of a track's run: started at or after its lock (and, once the lock ended, before that end – a later run
 * on the same issues is not this one's), and working on the lock's segment – else, before its plan is known, in the
 * run's folder (the lock's cwd or its session's). Never just the newest flow of the repo: several runs of one repo
 * overlap.
 */
export function trackFlow(
  lock: { startedAt: string; endedAt: string | null; order: number[]; cwd: string | null },
  flows: Flow[],
  sessionCwd: string | null,
): Flow | undefined {
  const since = Date.parse(lock.startedAt);
  const until = lock.endedAt ? Date.parse(lock.endedAt) : Number.POSITIVE_INFINITY;
  const after = flows.filter((f) => {
    const t = Date.parse(f.startedAt);
    return t >= since && t <= until;
  });
  const cwd = lock.cwd ?? sessionCwd;
  return (
    after.find((f) => f.assignments.some((a) => lock.order.includes(a.id))) ??
    (cwd ? after.find((f) => !f.assignments.length && f.worktree === cwd) : undefined)
  );
}

/** Why the last run left `remaining` undone – shown in the track, German and short. */
export function haltReason(
  remaining: number[],
  assignments: FlowAssignment[],
  endReason: string | null,
): string {
  const done = assignments.filter(
    (a) => remaining.includes(a.id) && a.result !== "running" && a.result !== "merged",
  );
  // an implementer rejecting its own assignment brought no commits; anything else failed
  const failed = done.find((a) => a.result !== "rejected" || a.by !== "implementer");
  if (failed) {
    const why = (failed.reason ?? "").split("\n")[0]?.trim();
    const text = `#${failed.id} fehlgeschlagen${why ? `: ${why}` : ""}`;
    return text.length > 140 ? `${text.slice(0, 139)}…` : text;
  }
  if (done[0]) return `#${done[0].id} ohne Commits`;
  const open = remaining.map((n) => `#${n}`).join(" ");
  return endReason && endReason !== "fertig"
    ? `${endReason[0]?.toUpperCase()}${endReason.slice(1)} – offen: ${open}`
    : `Letzter Lauf ließ offen: ${open}`;
}

/** The autopilot's candidates, in project and track order: tracks with `auto` and a segment. */
export function autopilotTracks(
  lanes: { slug: string; queue: Record<string, unknown> }[],
): { slug: string; id: string }[] {
  return lanes.flatMap(({ slug, queue }) =>
    tracksOf(queue.tracks)
      .filter((t) => t.auto && t.segments.length > 0)
      .map((t) => ({ slug, id: t.id })),
  );
}
