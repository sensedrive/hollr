// Spaces Hollr opened itself for a Sandcastle run, a grill or the chats without a project (chats.ts): the apps list
// them apart from the user's own spaces. Recorded when the session's workspace is created (herdr.ts newChat) and by
// the tidy pass (spacetidy.ts: a run's worktree, its pull request, the names Hollr gave), kept on the server like
// hidden spaces. A space named like a grill or a board run counts as one even without a record (labelOrigin).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GRILL_LABEL_RE } from "./grills";
import { stateDir } from "./hiddenspaces";

export type SpaceOrigin = "sandcastle" | "grill" | "chat";

export interface SpacePr {
  n: number;
  url: string;
}

export interface SpaceState {
  origins: Map<string, SpaceOrigin>;
  /** a Sandcastle space's pull request (its run's) */
  prs: Map<string, SpacePr>;
  /** the name Hollr last gave the space – renamed again only while it still has it */
  labels: Map<string, string>;
}

const ORIGINS: readonly SpaceOrigin[] = ["sandcastle", "grill", "chat"];
const originsFile = () => join(stateDir(), "space-origins.json");

export function loadSpaceState(): SpaceState {
  const state: SpaceState = { origins: new Map(), prs: new Map(), labels: new Map() };
  try {
    const data = JSON.parse(readFileSync(originsFile(), "utf8")) as {
      origins?: Record<string, unknown>;
      prs?: Record<string, unknown>;
      labels?: Record<string, unknown>;
    };
    for (const [id, o] of Object.entries(data.origins ?? {}))
      if (ORIGINS.includes(o as SpaceOrigin)) state.origins.set(id, o as SpaceOrigin);
    for (const [id, p] of Object.entries(data.prs ?? {})) {
      const pr = p as Partial<SpacePr>;
      if (typeof pr?.n === "number" && typeof pr.url === "string")
        state.prs.set(id, { n: pr.n, url: pr.url });
    }
    for (const [id, l] of Object.entries(data.labels ?? {}))
      if (typeof l === "string") state.labels.set(id, l);
  } catch {}
  return state;
}

export const loadOrigins = () => loadSpaceState().origins;

/** Written whole and renamed into place: gate calls run in parallel and must never read half a file. */
function saveSpaceState(s: SpaceState): void {
  const file = originsFile();
  mkdirSync(stateDir(), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const obj = <T>(m: Map<string, T>) =>
    Object.fromEntries([...m].sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(
    tmp,
    `${JSON.stringify({ origins: obj(s.origins), prs: obj(s.prs), labels: obj(s.labels) })}\n`,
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

/** What one tidy pass learned (spacetidy.ts), merged into the file in one write. */
export function recordTidy(t: {
  origins: { ws: string; origin: SpaceOrigin }[];
  prs: { ws: string; pr: SpacePr }[];
  labels: { ws: string; label: string }[];
}): void {
  if (!t.origins.length && !t.prs.length && !t.labels.length) return;
  const s = loadSpaceState();
  for (const o of t.origins) s.origins.set(o.ws, o.origin);
  for (const p of t.prs) s.prs.set(p.ws, p.pr);
  for (const l of t.labels) s.labels.set(l.ws, l.label);
  saveSpaceState(s);
}

/** Forgets spaces herdr no longer has: herdr reuses workspace ids, and a new space must not inherit a mark.
 *  An empty list (herdr restarting) forgets nothing. */
export function pruneOrigins(existing: string[]): SpaceState {
  const s = loadSpaceState();
  if (!existing.length || (!s.origins.size && !s.prs.size && !s.labels.size)) return s;
  const keep = new Set(existing);
  let changed = false;
  for (const m of [s.origins, s.prs, s.labels] as Map<string, unknown>[])
    for (const id of [...m.keys()])
      if (!keep.has(id)) {
        m.delete(id);
        changed = true;
      }
  if (changed) saveSpaceState(s);
  return s;
}

/** A space named like a grill session (`Auto-Grill TENDR-1 · #3`) or a board run (`Sandcastle tendr …`) is one,
 *  also when its record is gone (opened by an older Hollr, or herdr gave it a new id). */
export function labelOrigin(label: string): SpaceOrigin | undefined {
  if (GRILL_LABEL_RE.test(label)) return "grill";
  if (/^Sandcastle \S/.test(label)) return "sandcastle";
  return undefined;
}
