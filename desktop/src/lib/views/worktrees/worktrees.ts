// „Worktrees & Speicher“: every git worktree on a machine with its size (`worktrees` gate, server/src/worktrees.ts).
// The JSON shapes mirror the server; grouping, filtering and the counts the page shows live here.
import { gate } from "$lib/api";

export type WorktreeTool =
  | "herdr" | "sandcastle" | "orca" | "buzz" | "conductor" | "codex" | "claude" | "cursor" | "superset" | "manual";

/** node_modules, target, …: a worktree's summed by name; a main checkout's one by one with its `path` */
export interface HeavyDir { name: string; size: number; path?: string }

export interface Worktree {
  path: string;
  /** main checkout of its repo; "" when git forgot the folder and its repo is gone */
  repo: string;
  branch: string | null;
  head: string;
  tool: WorktreeTool;
  lastCommit: number | null;
  lastChange: number | null;
  dirty: number;
  /** commits only here (on no remote, not merged, not in a merged PR) */
  unpushed: number;
  merged: boolean;
  pr?: { n: number; state: "open" | "merged" | "closed"; url?: string };
  /** the folder is gone, git still lists it */
  missing: boolean;
  locked?: string;
  /** the folder is there, git forgot it: shown, never deleted */
  orphan?: boolean;
  /** bytes; absent until measured */
  size?: number;
  heavy?: HeavyDir[];
  space?: { id: string; label: string };
  openVia?: string;
  /** removable without losing anything */
  tidy: boolean;
  /** its removal in the background (a missing one: its repo's prune); gone once done */
  job?: { phase: JobPhase; startedAt: number; error?: string };
}

/** queued: waits for the server's worker (one removal at a time) */
export type JobPhase = "queued" | "removing" | "failed";

/** a removal running on the server (server/src/worktrees.ts WorktreeJob) */
export interface WorktreeJob {
  op: "remove" | "prune";
  /** remove: the worktree; prune: the repo's main checkout */
  path: string;
  repo: string;
  branch: string | null;
  phase: JobPhase;
  startedAt: number;
  at: number;
  deleteBranch: boolean;
  force: boolean;
  /** bytes it frees */
  size?: number;
  error?: string;
}

export interface RepoInfo {
  root: string; name: string; slug?: string; defaultRef?: string;
  /** the main checkout without the worktrees inside it */
  size?: number;
  /** its biggest build/dependency folders (`desktop/src-tauri/target`) */
  heavy?: HeavyDir[];
}

export interface ScanProgress { phase: "repos" | "git" | "sizes"; done: number; total: number; startedAt: number }

export interface WorktreeScan {
  host: string;
  /** when the cached list was made; null before the first scan finished its git part */
  at: number | null;
  scanning: ScanProgress | null;
  disk?: { mount: string; total: number; free: number };
  repos: RepoInfo[];
  worktrees: Worktree[];
  /** removals running or failed (older servers: absent) */
  jobs?: WorktreeJob[];
  /** the server is a Mac: „Im Finder zeigen“ works there */
  finder: boolean;
}

/** what removing one would throw away, checked live */
export interface WorktreeCheck {
  path: string;
  repo: string;
  branch: string | null;
  missing: boolean;
  locked?: string;
  space?: { id: string; label: string };
  files: string[];
  dirty: number;
  commits: { hash: string; subject: string }[];
  unpushed: number;
  size?: number;
  heavy?: HeavyDir[];
  branchDeletable: boolean;
  /** why it can't go at all (main checkout, folder gone, locked, a space works in it) */
  blocked: string | null;
}

export const scanWorktrees = (server: string, rescan = false) =>
  gate<WorktreeScan>(server, "worktrees", { op: rescan ? "rescan" : "scan" });
export const checkWorktree = (server: string, path: string) => gate<WorktreeCheck>(server, "worktrees", { op: "check", path });
/** checks at once (a refusal throws), then the server removes it in the background; `force` only after the user saw
 *  the losses (RemoveDialog) */
export const removeWorktree = (server: string, path: string, opts: { deleteBranch: boolean; force?: boolean }) =>
  gate<{ ok: boolean; job: WorktreeJob }>(server, "worktrees", { op: "remove", path, ...opts }, true);
/** „Aufräumbare entfernen“: each checked and queued; a refused one comes back as a failed job on its row */
export const removeMany = (server: string, paths: string[], deleteBranch: boolean) =>
  gate<{ ok: boolean; queued: number; failed: number }>(server, "worktrees", { op: "bulk", paths, deleteBranch }, true);
export const pruneRepo = (server: string, repo: string) => gate<{ ok: boolean }>(server, "worktrees", { op: "prune", repo }, true);
/** a failed removal again (checked again first), or dropped from its row */
export const retryRemoval = (server: string, path: string) => gate<{ ok: boolean }>(server, "worktrees", { op: "retry", path }, true);
export const dismissRemoval = (server: string, path: string) => gate<{ ok: boolean }>(server, "worktrees", { op: "dismiss", path });
export const revealWorktree = (server: string, path: string) => gate<{ ok: boolean }>(server, "worktrees", { op: "reveal", path });

export const TOOL_LABEL: Record<WorktreeTool, string> = {
  herdr: "herdr", sandcastle: "Sandcastle", orca: "orca", buzz: "buzz", conductor: "Conductor", codex: "Codex",
  claude: "Claude Code", cursor: "Cursor", superset: "Superset", manual: "von Hand",
};
const TOOL_ORDER = Object.keys(TOOL_LABEL) as WorktreeTool[];

/** Alle · Aufräumbar · one tool */
export type WorktreeFilter = "all" | "tidy" | WorktreeTool;

export const matches = (w: Worktree, f: WorktreeFilter) => f === "all" || (f === "tidy" ? w.tidy : w.tool === f);

/** the counts of the filter chips over the given lists: every tool that occurs, in a fixed order */
export function filterCounts(lists: Worktree[][]): { all: number; tidy: number; tools: [WorktreeTool, number][] } {
  const tools: Partial<Record<WorktreeTool, number>> = {};
  let all = 0;
  let tidy = 0;
  for (const list of lists)
    for (const w of list) {
      all++;
      if (w.tidy) tidy++;
      tools[w.tool] = (tools[w.tool] ?? 0) + 1;
    }
  return { all, tidy, tools: TOOL_ORDER.filter((t) => tools[t]).map((t) => [t, tools[t]!]) };
}

export interface RepoGroup {
  /** "" collects folders whose repo is gone */
  root: string;
  name: string;
  /** the main checkout's own size */
  mainSize?: number;
  /** the main checkout's biggest build/dependency folders */
  mainHeavy?: HeavyDir[];
  /** every worktree of the repo, the biggest first */
  all: Worktree[];
  /** those the filter lets through */
  shown: Worktree[];
  /** bytes of all measured worktrees */
  size: number;
  tidy: number;
}

/** biggest first; unmeasured ones after the measured, the most recently changed first */
const bySize = (a: Worktree, b: Worktree) =>
  (b.size ?? -1) - (a.size ?? -1) || (b.lastChange ?? 0) - (a.lastChange ?? 0) || a.path.localeCompare(b.path);

/** The worktrees by repo, repos by their worktrees' size; a filter keeps only repos with a match. */
export function groupByRepo(scan: Pick<WorktreeScan, "repos" | "worktrees">, filter: WorktreeFilter): RepoGroup[] {
  const groups = new Map<string, RepoGroup>();
  for (const r of scan.repos)
    groups.set(r.root, { root: r.root, name: r.name, mainSize: r.size, mainHeavy: r.heavy, all: [], shown: [], size: 0, tidy: 0 });
  for (const w of scan.worktrees) {
    let g = groups.get(w.repo);
    if (!g) groups.set(w.repo, (g = { root: w.repo, name: w.repo ? w.repo.split("/").pop()! : "", all: [], shown: [], size: 0, tidy: 0 }));
    g.all.push(w);
    g.size += w.size ?? 0;
    if (w.tidy) g.tidy++;
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.all.sort(bySize);
    g.shown = g.all.filter((w) => matches(w, filter));
  }
  // „Alle“ also lists repos without worktrees: their main checkout's build folders eat space too
  const all = filter === "all";
  const weight = (g: RepoGroup) => g.size + (all ? (g.mainSize ?? 0) : 0);
  return out
    .filter((g) => g.shown.length || (all && g.mainSize !== undefined))
    .sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name));
}

/** one worktree of „Aufräumbare entfernen“; `machine` under „Alle“ */
export interface BulkItem { server: string; machine?: string; w: Worktree }

/** what the heavy folders (node_modules & Co.) of a worktree take together */
export const heavySize = (w: Pick<Worktree, "heavy">) => (w.heavy ?? []).reduce((n, h) => n + h.size, 0);

/** the measured worktrees' bytes, and of those aufräumbar */
export function totals(list: Worktree[]): { size: number; tidy: number; tidyCount: number; measured: number } {
  let size = 0, tidy = 0, tidyCount = 0, measured = 0;
  for (const w of list) {
    size += w.size ?? 0;
    if (w.size !== undefined) measured++;
    if (w.tidy) {
      tidyCount++;
      tidy += w.size ?? 0;
    }
  }
  return { size, tidy, tidyCount, measured };
}
