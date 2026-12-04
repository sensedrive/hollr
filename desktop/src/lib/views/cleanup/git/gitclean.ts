// „Aufräumen“ › Git: the JSON of the `gitclean` gate (server/src/gitclean.ts), the calls, and what the tab computes
// from it – per repo what is aufräumbar, what a bulk delete takes, why the rest stays, the filter's sections.
import { gate } from "$lib/api";
import type { Job } from "../cleanup";

export interface PrRef { n: number; state: "open" | "merged" | "closed"; url?: string; doneAt?: number }

export interface RemoteBranch {
  name: string; sha: string; date: number; author: string; subject: string;
  /** in the default branch by ancestry */
  merged: boolean;
  pr?: PrRef;
  checkedOut?: string;
  protected: boolean;
  tidy: boolean;
  /** why it isn't aufräumbar (what a forced delete says yes to) */
  why: string | null;
  job?: Job;
}

export interface LocalBranch {
  name: string; sha: string; date: number; subject: string;
  upstream?: string;
  /** its upstream is gone from origin */
  gone: boolean;
  merged: boolean;
  checkedOut?: string;
  protected: boolean;
  tidy: boolean;
  why: string | null;
  job?: Job;
}

export interface Stash { sha: string; ref: string; date: number; message: string; branch?: string; tidy: boolean; job?: Job }

export interface GitObjects {
  size: number; loose: number; looseSize: number; packs: number; packSize: number; garbageSize: number; prunable: number;
  /** worth compacting */
  tidy: boolean;
  job?: Job;
}

export interface GhCache { id: number; key: string; ref: string; size: number; created: number; used: number; tidy: boolean }
export interface GhArtifact { id: number; name: string; size: number; created: number; expires: number; branch?: string; tidy: boolean }
/** one job deletes many: how far it got */
export interface BulkJob extends Job { done: number; total: number }

export interface StalePr { n: number; title: string; url?: string; author?: string; branch: string; draft: boolean; updated: number }

export interface GitRepo {
  root: string; name: string; slug?: string; defaultBranch?: string; defaultRef?: string;
  /** when this repo was scanned */
  at: number;
  fetchError?: string;
  ghError?: string;
  remote: RemoteBranch[];
  local: LocalBranch[];
  stashes: Stash[];
  objects?: GitObjects;
  /** the last compaction: bytes before and after */
  gc?: { before: number; after: number; at: number };
  actions?: { caches: GhCache[]; artifacts: GhArtifact[]; expired: number; jobs: { artifacts?: BulkJob; caches?: BulkJob } };
  stalePrs: StalePr[];
}

export interface GitScan {
  host: string;
  at: number | null;
  scanning: { done: number; total: number; repo?: string } | null;
  repos: GitRepo[];
  jobs: { key: string; phase: Job["phase"] }[];
}

export type Kind = "remote" | "local" | "stash" | "gc" | "artifacts" | "caches";

export const scanGit = (server: string, rescan = false) => gate<GitScan>(server, "gitclean", { op: rescan ? "rescan" : "scan" });
/** checked at once (a refusal throws), then a background job; `force` only after a second confirmation */
export const deleteGit = (server: string, req: { repo: string; kind: Kind; name?: string; ids?: number[]; force?: boolean }) =>
  gate<{ ok: boolean }>(server, "gitclean", { op: "delete", ...req }, true);
/** many branches or stashes of one kind; refused ones fail on their rows */
export const bulkGit = (server: string, req: { repo: string; kind: Kind; names: string[]; force?: boolean }) =>
  gate<{ ok: boolean; queued: number; refused: { name: string; why: string }[] }>(server, "gitclean", { op: "bulk", ...req }, true);
export const retryGit = (server: string, repo: string, kind: Kind, name = "") =>
  gate<{ ok: boolean }>(server, "gitclean", { op: "retry", repo, kind, name }, true);
export const dismissGit = (server: string, repo: string, kind: Kind, name = "") =>
  gate<{ ok: boolean }>(server, "gitclean", { op: "dismiss", repo, kind, name });
/** what dropping a stash throws away (`git stash show --stat`) */
export const stashStat = (server: string, repo: string, sha: string) => gate<{ stat: string }>(server, "gitclean", { op: "stash", repo, name: sha });

// ── what the tab computes ────────────────────────────────────────────────────────────────────────────

export type GitFilter = "all" | "tidy" | "remote" | "local" | "stash" | "git" | "actions" | "prs";

const open = (j?: Job) => !!j && j.phase !== "failed";
const bytesOf = (l: { size: number }[]) => l.reduce((n, x) => n + x.size, 0);

/** what of a repo is aufräumbar and not already going */
export function repoTidy(r: GitRepo) {
  const remote = r.remote.filter((b) => b.tidy && !open(b.job));
  const local = r.local.filter((b) => b.tidy && !open(b.job));
  const stashes = r.stashes.filter((s) => s.tidy && !open(s.job));
  const artifacts = r.actions && !open(r.actions.jobs.artifacts) ? r.actions.artifacts.filter((a) => a.tidy) : [];
  const caches = r.actions && !open(r.actions.jobs.caches) ? r.actions.caches.filter((c) => c.tidy) : [];
  const gc = r.objects?.tidy && !open(r.objects.job) ? 1 : 0;
  return {
    remote, local, stashes, artifacts, caches, gc,
    /** local branches whose commits main doesn't have (upstream gone after a squash merge): `-D` */
    unmerged: local.filter((b) => !b.merged),
    artifactBytes: bytesOf(artifacts),
    cacheBytes: bytesOf(caches),
    total: remote.length + local.length + stashes.length + artifacts.length + caches.length + gc,
  };
}

/** a job of this repo is queued or running */
export function repoBusy(r: GitRepo): boolean {
  return (
    [...r.remote, ...r.local, ...r.stashes].some((x) => open(x.job)) ||
    open(r.objects?.job) || open(r.actions?.jobs.artifacts) || open(r.actions?.jobs.caches)
  );
}

/** the scan runs or a job does: the tab asks again soon */
export const scanBusy = (s: GitScan | undefined) => !!s && (!!s.scanning || s.jobs.some((j) => j.phase !== "failed"));

/** the repos with the most to tidy first, then by name */
export function sortRepos(repos: GitRepo[]): GitRepo[] {
  return repos
    .map((r) => ({ r, n: repoTidy(r).total, busy: repoBusy(r) }))
    .sort((a, b) => Number(b.busy) - Number(a.busy) || b.n - a.n || a.r.name.localeCompare(b.r.name))
    .map((x) => x.r);
}

/** a repo worth a section in „Alle“: something besides its default branch, or a job, or a failure */
export function interesting(r: GitRepo): boolean {
  return (
    r.remote.some((b) => !b.protected) || r.local.some((b) => !b.protected) || r.stashes.length > 0 || !!r.objects?.tidy ||
    (r.actions?.artifacts.length ?? 0) > 0 || (r.actions?.caches.length ?? 0) > 0 || r.stalePrs.length > 0 || !!r.fetchError
  );
}

/** a row the filter shows: aufräumbar, or with a job (a failure stays visible) */
const keepRow = (f: GitFilter, x: { tidy: boolean; job?: Job }) => f !== "tidy" || x.tidy || !!x.job;

/** what a repo shows under a filter: the sections, each only with its rows */
export function repoSections(r: GitRepo, f: GitFilter) {
  const on = (k: GitFilter) => f === "all" || f === "tidy" || f === k;
  const remote = on("remote") ? r.remote.filter((b) => keepRow(f, b)) : [];
  const actionsTidy = !!r.actions && (r.actions.artifacts.some((a) => a.tidy) || r.actions.caches.some((c) => c.tidy) || !!r.actions.jobs.artifacts || !!r.actions.jobs.caches);
  return {
    remote,
    /** aufräumbar (and going) first, newest first within */
    remoteTidy: remote.filter((b) => b.tidy || b.job),
    remoteKeep: remote.filter((b) => !b.tidy && !b.job),
    local: on("local") ? r.local.filter((b) => keepRow(f, b)) : [],
    stashes: on("stash") ? r.stashes.filter((s) => keepRow(f, s)) : [],
    objects: on("git") && r.objects && keepRow(f, r.objects) ? r.objects : undefined,
    actions: on("actions") && r.actions && (f !== "tidy" || actionsTidy) && (r.actions.artifacts.length || r.actions.caches.length || r.actions.jobs.artifacts || r.actions.jobs.caches) ? r.actions : undefined,
    stalePrs: (f === "all" || f === "prs") ? r.stalePrs : [],
  };
}

/** counts for the filter chips, over all shown repos */
export function gitCounts(repos: GitRepo[]): Record<GitFilter, number> {
  const c: Record<GitFilter, number> = { all: 0, tidy: 0, remote: 0, local: 0, stash: 0, git: 0, actions: 0, prs: 0 };
  for (const r of repos) {
    c.tidy += repoTidy(r).total;
    c.remote += r.remote.length;
    c.local += r.local.length;
    c.stash += r.stashes.length;
    c.git += r.objects ? 1 : 0;
    c.actions += (r.actions?.artifacts.length ?? 0) + (r.actions?.caches.length ?? 0);
    c.prs += r.stalePrs.length;
  }
  c.all = c.remote + c.local + c.stash + c.actions + c.prs;
  return c;
}

export type KeepReason = "protected" | "open" | "checkedOut" | "newCommits" | "unmerged" | "young";

/** why a remote branch stays – from the server's `why` (its first reason) */
export function keepReason(b: Pick<RemoteBranch, "protected" | "why" | "checkedOut">): KeepReason {
  if (b.protected) return "protected";
  const w = b.why ?? "";
  if (/^PR #\d+ ist offen/.test(w)) return "open";
  if (b.checkedOut || w.startsWith("Ausgecheckt")) return "checkedOut";
  if (w.startsWith("Neue Commits")) return "newCommits";
  if (w.startsWith("Letzter Commit")) return "young";
  return "unmerged";
}

/** the remote branches that stay, counted by why – the bulk confirmation and the fold say it */
export function keepCounts(list: RemoteBranch[]): [KeepReason, number][] {
  const order: KeepReason[] = ["protected", "open", "checkedOut", "young", "unmerged", "newCommits"];
  const n = new Map<KeepReason, number>();
  for (const b of list) n.set(keepReason(b), (n.get(keepReason(b)) ?? 0) + 1);
  return order.filter((k) => n.has(k)).map((k) => [k, n.get(k) ?? 0]);
}

/** why a remote branch is aufräumbar, short */
export const tidyWhy = (b: RemoteBranch) =>
  b.pr && b.pr.state !== "open" ? (b.pr.state === "merged" ? "PR #{n} gemergt" : "PR #{n} geschlossen") : "in main enthalten";

/** what a confirmation asks about; the dialog closes at once on yes, the rows then show the jobs */
export type Ask =
  | { kind: "remote"; repo: GitRepo; branches: RemoteBranch[] }
  | { kind: "local"; repo: GitRepo; branches: LocalBranch[] }
  | { kind: "stash"; repo: GitRepo; stash: Stash }
  | { kind: "gc"; repo: GitRepo }
  | { kind: "artifacts"; repo: GitRepo; items: GhArtifact[] }
  | { kind: "caches"; repo: GitRepo; items: GhCache[] };

/** why a remote branch stays, as the app says it (German source, `{n}` the PR) */
export const REASON: Record<KeepReason, string> = {
  protected: "Geschützter Branch",
  open: "PR #{n} ist offen",
  checkedOut: "Hier in einem Worktree ausgecheckt",
  young: "Letzter Commit vor weniger als einem Tag",
  unmerged: "Nicht gemergt, kein PR",
  newCommits: "Neue Commits nach PR #{n}",
};

/** `t(...whyOf(b))`: the reason a remote branch stays, with its PR number */
export const whyOf = (b: Pick<RemoteBranch, "protected" | "why" | "checkedOut">): [string, { n: string }] => [
  REASON[keepReason(b)],
  { n: b.why?.match(/#(\d+)/)?.[1] ?? "" },
];
