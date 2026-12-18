// A Sandcastle run's session that outlived its run: omp keeps its turn open while it waits on background jobs it
// started (watchers that never end), so herdr calls the session working for days after the run is through. The
// `tree` gate command marks such panes, and the apps file them as quiet instead of „Arbeitet gerade“.
// Cheap enough for every poll: only with a working pane in a run space, then the space file and the run locks as
// stored (a few small files) – no scan, no process list.
import type { TreeWorkspace } from "./herdr";
import { type RunRecord, readRunLocks } from "./sandcastle";
import { labelOrigin, loadSpaceState, type SpaceRun } from "./spaceorigins";

export interface Lingering {
  /** server time (ms) the run ended, when known */
  runEnded?: number;
}

/**
 * Whether a working pane of a run space lingers. The run ended: its space's link carries the flow's outcome
 * (spacetidy.ts) or a run lock of this pane recorded its end. Still live: a lock of this pane without an end that
 * started after that end (any such lock, when the end's time is unknown) – a lock that started before is the
 * ended run's own, not yet marked by a board scan.
 */
export function lingeringOf(
  pane: string,
  status: string,
  run: SpaceRun | undefined,
  locks: RunRecord[],
): Lingering | undefined {
  if (status !== "working") return undefined;
  const own = locks.filter((l) => l.pane === pane);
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

/** Marks the lingering panes of a `tree` reply (`lingering`). */
export function markLingering(workspaces: TreeWorkspace[]): void {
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
        const l = lingeringOf(p.pane, p.status, runs.get(w.id), locks);
        if (l) p.lingering = l;
      }
}
