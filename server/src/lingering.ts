// A Sandcastle run's session that outlived its run: omp keeps its turn open while it waits on background jobs it
// started (watchers that never end), so herdr calls the session working for days after the run is through. The
// `tree` gate command marks such panes, and the apps file them as quiet instead of „Arbeitet gerade“.
// Cheap enough for every poll: only with a working pane in a run space, then the space file and the run locks as
// stored (a few small files) – no scan, no process list.
import type { TreePane, TreeWorkspace } from "./herdr";
import { type RunRecord, readRunLocks } from "./sandcastle";
import { labelOrigin, loadSpaceState, type SpaceRun } from "./spaceorigins";

export interface Lingering {
  /** server time (ms) the run ended, when known */
  runEnded?: number;
}

/** a run's session counts as lingering only once it has worked this long without a break: someone who prompts a
 *  finished run's session by hand gets an answer that is real work */
export const LINGER_MS = 30 * 60_000;

/**
 * Whether a working pane of a run space lingers. The run ended: its space's link carries the flow's outcome
 * (spacetidy.ts) or a run lock of this pane recorded its end. Still live: a lock of this pane without an end that
 * started after that end (any such lock, when the end's time is unknown) – a lock that started before is the
 * ended run's own, not yet marked by a board scan. And the pane has been working without a break for
 * `LINGER_MS` (`since`, stampPanes); unknown: not lingering.
 */
export function lingeringOf(
  p: Pick<TreePane, "pane" | "status" | "since">,
  run: SpaceRun | undefined,
  locks: RunRecord[],
  now: number,
): Lingering | undefined {
  if (p.status !== "working" || p.since === undefined || now - p.since < LINGER_MS)
    return undefined;
  const own = locks.filter((l) => l.pane === p.pane);
  const linked = run?.kind === "session" && !!run.outcome;
  const ends = [
    ...(linked && run.endedAt ? [Date.parse(run.endedAt)] : []),
    ...own.flatMap((l) => (l.endedAt ? [Date.parse(l.endedAt)] : [])),
  ].filter(Number.isFinite);
  if (!linked && !ends.length) return undefined;
  const runEnded = ends.length ? Math.max(...ends) : undefined;
  const live = own.some(
    (l) => !l.endedAt && (runEnded === undefined || Date.parse(l.startedAt) > runEnded),
  );
  if (live) return undefined;
  return runEnded === undefined ? {} : { runEnded };
}

/** Marks the lingering panes of a `tree` reply (`lingering`); needs their `since` (stampPanes). */
export function markLingering(workspaces: TreeWorkspace[], now = Date.now()): void {
  const busy = workspaces.filter((w) =>
    w.tabs.some((t) => t.panes.some((p) => p.status === "working")),
  );
  if (!busy.length) return;
  const { origins, runs } = loadSpaceState();
  const castles = busy.filter((w) => (origins.get(w.id) ?? labelOrigin(w.label)) === "sandcastle");
  if (!castles.length) return;
  const locks = readRunLocks();
  for (const w of castles)
    for (const t of w.tabs)
      for (const p of t.panes) {
        const l = lingeringOf(p, runs.get(w.id), locks, now);
        if (l) p.lingering = l;
      }
}
