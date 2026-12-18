// Spaces Hollr opened itself for a Sandcastle run, a grill or the chats without a project (chats.ts): the apps list
// them apart from the user's own spaces. Recorded when the session's workspace is created (herdr.ts newChat) and by
// the tidy pass (spacetidy.ts: a run's worktree, which run a space belongs to, its pull request, the names Hollr
// gave), kept on the server like hidden spaces. A space named like a grill or a board run counts as one even without
// a record (labelOrigin).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GRILL_SESSION_RE } from "./grills";
import { stateDir } from "./hiddenspaces";

export type SpaceOrigin = "sandcastle" | "grill" | "chat";

export interface SpacePr {
  n: number;
  url: string;
  /** from GitHub; absent while unknown (gh unreachable) */
  state?: "open" | "merged" | "closed";
  title?: string;
  /** ISO */
  mergedAt?: string;
}

/** The Sandcastle run a space belongs to: its session and its worktree share the id. */
export interface SpaceRun {
  /** the run's batch flow */
  id: string;
  project: string;
  kind: "session" | "worktree";
  /** the flow's outcome once it ended (`flow.ended`): the run is through, whatever its session does afterwards */
  outcome?: RunOutcome;
  /** ISO: when the flow ended, with its outcome */
  endedAt?: string;
}

export type RunOutcome = "ok" | "failed" | "aborted";
const OUTCOMES: readonly string[] = ["ok", "failed", "aborted"];

export interface SpaceState {
  origins: Map<string, SpaceOrigin>;
  /** a Sandcastle space's pull request (its run's) */
  prs: Map<string, SpacePr>;
  /** the name Hollr last gave the space – renamed again only while it still has it */
  labels: Map<string, string>;
  runs: Map<string, SpaceRun>;
}

const ORIGINS: readonly SpaceOrigin[] = ["sandcastle", "grill", "chat"];
const PR_STATES: readonly string[] = ["open", "merged", "closed"];
const originsFile = () => join(stateDir(), "space-origins.json");

export function loadSpaceState(): SpaceState {
  const state: SpaceState = {
    origins: new Map(),
    prs: new Map(),
    labels: new Map(),
    runs: new Map(),
  };
  try {
    const data = JSON.parse(readFileSync(originsFile(), "utf8")) as Record<
      string,
      Record<string, unknown> | undefined
    >;
    for (const [id, o] of Object.entries(data.origins ?? {}))
      if (ORIGINS.includes(o as SpaceOrigin)) state.origins.set(id, o as SpaceOrigin);
    for (const [id, p] of Object.entries(data.prs ?? {})) {
      const pr = p as Partial<SpacePr> | null;
      if (typeof pr?.n !== "number" || typeof pr.url !== "string") continue;
      state.prs.set(id, {
        n: pr.n,
        url: pr.url,
        ...(pr.state && PR_STATES.includes(pr.state) ? { state: pr.state } : {}),
        ...(typeof pr.title === "string" ? { title: pr.title } : {}),
        ...(typeof pr.mergedAt === "string" ? { mergedAt: pr.mergedAt } : {}),
      });
    }
    for (const [id, l] of Object.entries(data.labels ?? {}))
      if (typeof l === "string") state.labels.set(id, l);
    for (const [id, r] of Object.entries(data.runs ?? {})) {
      const run = r as Partial<SpaceRun> | null;
      if (typeof run?.id === "string" && typeof run.project === "string")
        state.runs.set(id, {
          id: run.id,
          project: run.project,
          kind: run.kind === "worktree" ? "worktree" : "session",
          ...(run.outcome && OUTCOMES.includes(run.outcome) ? { outcome: run.outcome } : {}),
          ...(typeof run.endedAt === "string" ? { endedAt: run.endedAt } : {}),
        });
    }
  } catch {}
  return state;
}

export const loadOrigins = () => loadSpaceState().origins;

/** Whether a pane still sits in a space Hollr opened for a Sandcastle run. A run's lock keeps its pane id, but herdr
 *  reuses ids (and the mark goes with the space, pruneOrigins): a pane elsewhere is someone else's session by now –
 *  never one to close or interrupt for the run. */
export const inRunSpace = (pane: string) =>
  loadOrigins().get(pane.split(":")[0] ?? "") === "sandcastle";

/** Written whole and renamed into place: gate calls run in parallel and must never read half a file. */
function saveSpaceState(s: SpaceState): void {
  const file = originsFile();
  mkdirSync(stateDir(), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const obj = <T>(m: Map<string, T>) =>
    Object.fromEntries([...m].sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(
    tmp,
    `${JSON.stringify({
      origins: obj(s.origins),
      prs: obj(s.prs),
      labels: obj(s.labels),
      runs: obj(s.runs),
    })}\n`,
  );
  renameSync(tmp, file);
}

export function recordOrigin(ws: string, origin: SpaceOrigin, label?: string): void {
  const s = loadSpaceState();
  if (s.origins.get(ws) === origin && (label === undefined || s.labels.get(ws) === label)) return;
  s.origins.set(ws, origin);
  if (label !== undefined) s.labels.set(ws, label);
  saveSpaceState(s);
}

/** What one tidy pass learned (spacetidy.ts), merged into the file in one write; `gone` are spaces it closed. */
export function recordTidy(t: {
  origins: { ws: string; origin: SpaceOrigin }[];
  prs: { ws: string; pr: SpacePr }[];
  labels: { ws: string; label: string }[];
  runs: { ws: string; run: SpaceRun }[];
  gone: string[];
}): void {
  if (!t.origins.length && !t.prs.length && !t.labels.length && !t.runs.length && !t.gone.length)
    return;
  const s = loadSpaceState();
  for (const o of t.origins) s.origins.set(o.ws, o.origin);
  for (const p of t.prs) s.prs.set(p.ws, p.pr);
  for (const l of t.labels) s.labels.set(l.ws, l.label);
  for (const r of t.runs) s.runs.set(r.ws, r.run);
  for (const ws of t.gone) for (const m of maps(s)) m.delete(ws);
  saveSpaceState(s);
}

const maps = (s: SpaceState): Map<string, unknown>[] => [s.origins, s.prs, s.labels, s.runs];

/** Forgets spaces herdr no longer has: herdr reuses workspace ids, and a new space must not inherit a mark.
 *  An empty list (herdr restarting) forgets nothing. */
export function pruneOrigins(existing: string[]): SpaceState {
  const s = loadSpaceState();
  if (!existing.length || maps(s).every((m) => !m.size)) return s;
  const keep = new Set(existing);
  let changed = false;
  for (const m of maps(s))
    for (const id of [...m.keys()])
      if (!keep.has(id)) {
        m.delete(id);
        changed = true;
      }
  if (changed) saveSpaceState(s);
  return s;
}

/** A space named like a grill session (`Auto-Grill TENDR-1 · #3`, also several tickets) or a board run
 *  (`Sandcastle tendr …`) is one, also when its record is gone (opened by an older Hollr, or herdr gave it a new id). */
export function labelOrigin(label: string): SpaceOrigin | undefined {
  if (GRILL_SESSION_RE.test(label.trim())) return "grill";
  if (/^Sandcastle \S/.test(label)) return "sandcastle";
  return undefined;
}
