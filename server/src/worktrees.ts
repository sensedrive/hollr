/**
 * „Worktrees & Speicher“ (`hollr gate worktrees`): every git worktree on this machine, whichever tool made it –
 * herdr, Sandcastle, orca, buzz, conductor, Codex, Claude Code, Cursor or by hand – with what it costs on disk and
 * whether it can go without losing anything.
 *
 * The home directory is never searched whole. The main repos come from the open herdr spaces, the project folders
 * (`~/projects`, `~/PhpstormProjects`, … two levels deep), the Sandcastle project cache and the tools' worktree folders
 * (a shallow walk for `.git` files whose `gitdir:` leads to the repo); `git worktree list --porcelain` of each repo
 * (deduplicated by its common dir) then names every worktree. A `.git` file whose entry git has pruned is a folder git
 * forgot („von git vergessen“): shown with its size, never deleted – Hollr deletes no plain folders.
 *
 * Scanning runs in a detached `hollr gate worktrees {"op":"refresh"}` (the gate reply never waits): first the git
 * facts, then the sizes one by one (`du`, cached per folder until it changes), the progress in the state dir. Nothing
 * is removed automatically: `remove` is `git worktree remove` for one worktree the user picked, refused while it holds
 * work that exists nowhere else unless the request carries `force` – which the app only sends after a second
 * confirmation that listed those losses. `prune` lets git forget worktrees whose folder is gone. Both are checked at
 * once (a refusal answers right away) and then run as background jobs (WorktreeJob): a detached worker removes one
 * after the other, `scan` shows each worktree's job until it is gone, a failure stays on its row (`retry`/`dismiss`).
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, hostname, platform } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { artifactsLive } from "./artifacts";
import type { CleanJob } from "./cleanupjobs";
import { PLACES } from "./dirs";
import { type Exec, execHerdr } from "./herdr";
import { stateDir as hollrStateDir } from "./hiddenspaces";
import { log } from "./log";
import { claim, run, stateDir as sandcastleStateDir, spawnDetached } from "./sandcastle";
import { labelOrigin, loadSpaceState } from "./spaceorigins";
import { herdrSpaces, type Space } from "./spaces";

// ── types ──────────────────────────────────────────────────────────────────────────────────────────

export const WORKTREE_TOOLS = [
  "herdr",
  "sandcastle",
  "orca",
  "buzz",
  "conductor",
  "codex",
  "claude",
  "cursor",
  "superset",
  "manual",
] as const;
export type WorktreeTool = (typeof WORKTREE_TOOLS)[number];

/** One block of `git worktree list --porcelain`. */
export interface PorcelainEntry {
  path: string;
  head: string;
  /** short name; null when detached */
  branch: string | null;
  bare: boolean;
  /** git's reason ("" without one); absent = not locked */
  locked?: string;
  /** git's reason ("gitdir file points to non-existent location"); absent = the folder is there */
  prunable?: string;
}

export interface WorktreePr {
  n: number;
  state: "open" | "merged" | "closed";
  url?: string;
}

export interface HeavyDir {
  /** node_modules, vendor, target, … */
  name: string;
  /** worktrees: bytes summed over every such folder; a main checkout's: this one folder's */
  size: number;
  /** a main checkout's: where it is, relative to the checkout (`desktop/src-tauri/target`) */
  path?: string;
}

/** A worktree as the scan found it (the cache); `view` adds the live parts (space, tool from it, tidy). */
export interface ScannedWorktree {
  path: string;
  /** the main checkout of its repo; "" for a forgotten folder whose repo is gone */
  repo: string;
  branch: string | null;
  head: string;
  /** made by (from its folder) */
  tool: WorktreeTool;
  /** ms */
  lastCommit: number | null;
  /** ms: the newest of the last commit and git's index/HEAD of this worktree */
  lastChange: number | null;
  /** changed and untracked entries (`git status`) */
  dirty: number;
  /** commits that exist only here: on no remote, not in the default branch, not in a merged PR */
  unpushed: number;
  /** its HEAD is in the default branch */
  merged: boolean;
  pr?: WorktreePr;
  /** the folder is gone, git still lists it (`git worktree prune` forgets it) */
  missing: boolean;
  locked?: string;
  /** the folder is there, git forgot it (its entry was pruned): only shown, never deleted */
  orphan?: boolean;
  /** bytes; absent until measured */
  size?: number;
  heavy?: HeavyDir[];
  /** each build/dependency folder on its own, relative, the biggest first („Build-Ordner entfernen“) */
  dirs?: Required<HeavyDir>[];
}

/** a removal of build folders (artifacts.ts) on a worktree's or main checkout's row */
export type ArtifactsJob = Pick<CleanJob, "phase" | "startedAt" | "error">;

export interface Worktree extends ScannedWorktree {
  /** an open herdr space works in it */
  space?: { id: string; label: string };
  /** a space of the same repo: „Space öffnen“ opens the worktree through it (herdr's worktree open) */
  openVia?: string;
  /** removable without losing anything: see isTidy */
  tidy: boolean;
  /** its removal running in the background, or failed (a missing one: its repo's prune) */
  job?: Pick<WorktreeJob, "phase" | "startedAt" | "error">;
  /** its build folders being removed, or that failed */
  artifacts?: ArtifactsJob;
}

/**
 * A removal running as a background job (AGENTS.md: slow work is a job on the server): `remove` checks at once and
 * answers, a detached worker runs `git worktree remove` (+ branch) one job after the other. A finished job is gone
 * (so is its worktree); a failed one stays until retried or dropped. One file per job in `<state>/worktrees/jobs/`.
 */
export interface WorktreeJob {
  op: "remove" | "prune";
  /** remove: the worktree; prune: the repo's main checkout */
  path: string;
  /** the repo's main checkout */
  repo: string;
  branch: string | null;
  /** queued: waits for the worker (one removal at a time) */
  phase: "queued" | "removing" | "failed";
  startedAt: number;
  /** ms of its last phase change */
  at: number;
  deleteBranch: boolean;
  /** the losses were confirmed: `git worktree remove --force` */
  force: boolean;
  /** bytes it frees, from the scan */
  size?: number;
  /** the worker running it */
  pid?: number;
  error?: string;
}

export interface RepoInfo {
  root: string;
  name: string;
  /** GitHub owner/name, when origin is GitHub */
  slug?: string;
  /** e.g. origin/main */
  defaultRef?: string;
  /** bytes of the main checkout, its own worktrees inside it left out; absent until measured */
  size?: number;
  /** its biggest build/dependency folders, one by one (`desktop/src-tauri/target`) */
  heavy?: HeavyDir[];
  /** all of them (its worktrees' inside it left out): what „Build-Ordner entfernen“ offers */
  dirs?: Required<HeavyDir>[];
  /** its build folders being removed, or that failed (view only) */
  artifacts?: ArtifactsJob;
}

export interface Disk {
  mount: string;
  /** bytes */
  total: number;
  free: number;
}

interface ScanFile {
  version: number;
  host: string;
  at: number;
  repos: RepoInfo[];
  worktrees: ScannedWorktree[];
}

export interface ScanProgress {
  phase: "repos" | "git" | "sizes";
  done: number;
  total: number;
  startedAt: number;
}

export interface WorktreesRequest {
  op?:
    | "scan"
    | "rescan"
    | "refresh"
    | "check"
    | "remove"
    | "bulk"
    | "prune"
    | "retry"
    | "dismiss"
    | "work"
    | "reveal";
  /** remove, retry, dismiss: the worktree (a prune job's: the repo) */
  path?: string;
  /** bulk: worktrees to remove (missing ones: their repo is pruned), never forced */
  paths?: string[];
  /** prune: the repo's main checkout */
  repo?: string;
  deleteBranch?: boolean;
  /** remove: go ahead although work would be lost – only after the app showed those losses */
  force?: boolean;
}

// ── pure parts (tested) ────────────────────────────────────────────────────────────────────────────

export function parsePorcelain(text: string): PorcelainEntry[] {
  const out: PorcelainEntry[] = [];
  let cur: PorcelainEntry | null = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("worktree ")) {
      cur = { path: line.slice(9), head: "", branch: null, bare: false };
      out.push(cur);
      continue;
    }
    if (!cur || !line) continue;
    const sp = line.indexOf(" ");
    const key = sp < 0 ? line : line.slice(0, sp);
    const val = sp < 0 ? "" : line.slice(sp + 1);
    if (key === "HEAD") cur.head = val;
    else if (key === "branch") cur.branch = val.replace(/^refs\/heads\//, "");
    else if (key === "bare") cur.bare = true;
    else if (key === "locked") cur.locked = val;
    else if (key === "prunable") cur.prunable = val;
  }
  return out;
}

/** tool folders anywhere (a repo's own `.sandcastle/worktrees`, `~/.herdr/worktrees`, …) */
const DOT_DIRS: [string, WorktreeTool][] = [
  ["/.sandcastle/worktrees/", "sandcastle"],
  ["/.herdr/worktrees/", "herdr"],
  ["/.claude/worktrees/", "claude"],
  ["/.codex/worktrees/", "codex"],
  ["/.cursor/worktrees/", "cursor"],
  ["/.superset/worktrees/", "superset"],
];
/** apps that keep their worktrees in a folder of their own right in the home directory */
const HOME_DIRS: [RegExp, WorktreeTool][] = [
  [/^\.?orca\//, "orca"],
  [/^\.?buzz[^/]*\//, "buzz"],
  [/^\.?conductor\//, "conductor"],
];

/** Which tool made a worktree, from where it lives; a space Hollr opened for a Sandcastle run makes it one. */
export function classifyTool(path: string, home: string, origin?: string): WorktreeTool {
  if (origin === "sandcastle") return "sandcastle";
  const p = `${path.replace(/\/+$/, "")}/`;
  for (const [part, tool] of DOT_DIRS) if (p.includes(part)) return tool;
  const rel = relative(home, p);
  if (!rel.startsWith("..") && !isAbsolute(rel))
    for (const [re, tool] of HOME_DIRS) if (re.test(`${rel}/`)) return tool;
  return "manual";
}

/** a worktree merged only by ancestry (no PR known) counts as done after this long untouched */
export const IDLE_MS = 24 * 3600_000;

/**
 * „Aufräumbar“: it can go and nothing is lost – merged into the default branch (untouched for a day) or its PR
 * merged/closed, nothing unsaved, no commit only here, no space working in it, not locked. A worktree whose folder
 * is already gone is aufräumbar too (git only forgets it). A folder git forgot never is: Hollr deletes no folders.
 */
export function isTidy(
  w: Pick<
    ScannedWorktree,
    "orphan" | "locked" | "missing" | "dirty" | "unpushed" | "merged" | "pr" | "lastChange"
  > & { space?: unknown },
  now: number,
): boolean {
  if (w.orphan || w.locked !== undefined || w.space) return false;
  if (w.missing) return true;
  if (w.dirty || w.unpushed) return false;
  if (w.pr) return w.pr.state !== "open";
  return w.merged && (w.lastChange ?? 0) < now - IDLE_MS;
}

/** What removing a worktree would throw away. */
export interface Loss {
  /** `git status --porcelain` lines, the first ones */
  files: string[];
  dirty: number;
  /** commits only here, the newest first (the first ones) */
  commits: { hash: string; subject: string }[];
  unpushed: number;
}

/** Why `remove` won't, or null. Work that exists nowhere else goes only with `force`. */
export function removeRefusal(
  t: {
    main: boolean;
    missing: boolean;
    locked?: string;
    space?: { label: string };
    loss: Pick<Loss, "dirty" | "unpushed">;
  },
  force: boolean,
): string | null {
  if (t.main) return "Das ist der Hauptordner des Repos, kein Worktree";
  if (t.missing) return "Der Ordner fehlt schon – „Aufräumen“ lässt git ihn vergessen";
  if (t.locked !== undefined)
    return `Der Worktree ist gesperrt${t.locked ? ` (${t.locked})` : ""} – erst „git worktree unlock“`;
  if (t.space) return `Der Space „${t.space.label}“ arbeitet darin – erst den Space schließen`;
  if (force) return null;
  const lost = [
    t.loss.dirty ? `${t.loss.dirty} ungespeicherte Änderung${t.loss.dirty === 1 ? "" : "en"}` : "",
    t.loss.unpushed
      ? `${t.loss.unpushed} Commit${t.loss.unpushed === 1 ? "" : "s"} nicht gepusht`
      : "",
  ].filter(Boolean);
  return lost.length ? `${lost.join(" und ")} – gingen verloren, erst bestätigen` : null;
}

/** folders that are big and come back with an install or a build */
export const HEAVY_NAMES: Record<string, true> = {
  node_modules: true,
  vendor: true,
  target: true,
  ".next": true,
  dist: true,
  build: true,
  DerivedData: true,
  ".venv": true,
  venv: true,
  Pods: true,
};

/** a folder's size from `du`: total, heavy folders by name, each heavy folder on its own */
export interface DuSizes {
  size: number;
  heavy: HeavyDir[];
  dirs: Required<HeavyDir>[];
}

/** `du -k -d N <root>` → the root's size, its heavy folders summed by name, and each heavy folder on its own (`dirs`,
 *  relative paths, the biggest first). A heavy folder inside another counts once, with the outer one. */
export function parseDu(out: string, root: string): DuSizes {
  let size = 0;
  const heavy = new Map<string, number>();
  const dirs: Required<HeavyDir>[] = [];
  const top = root.replace(/\/+$/, "");
  for (const line of out.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const kb = Number(line.slice(0, tab));
    const path = line.slice(tab + 1).replace(/\/+$/, "");
    if (!Number.isFinite(kb)) continue;
    if (path === top) {
      size = kb * 1024;
      continue;
    }
    const rel = relative(top, path);
    const parts = rel.split("/");
    const name = parts[parts.length - 1] ?? "";
    if (!HEAVY_NAMES[name] || parts.slice(0, -1).some((p) => HEAVY_NAMES[p])) continue;
    heavy.set(name, (heavy.get(name) ?? 0) + kb * 1024);
    dirs.push({ name, path: rel, size: kb * 1024 });
  }
  return {
    size,
    heavy: [...heavy].map(([name, s]) => ({ name, size: s })).sort((a, b) => b.size - a.size),
    dirs: dirs.sort((a, b) => b.size - a.size),
  };
}

/** GitHub owner/name of a remote URL (https or ssh), else undefined. */
export function githubSlug(url: string): string | undefined {
  return url.trim().match(/github\.com[:/]+([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/)?.[1];
}

// ── files ──────────────────────────────────────────────────────────────────────────────────────────

const VERSION = 1;
/** a scan older than this is redone in the background when the app asks */
const TTL = 10 * 60_000;
/** one scan at a time; a crashed one blocks no longer than this */
const JOB_MS = 20 * 60_000;
/** a measured size is trusted this long while its folder looks unchanged */
const SIZE_TTL = 6 * 3600_000;
const PR_TTL = 10 * 60_000;

const home = () => Bun.env.HOME ?? homedir();
const dir = () => join(hollrStateDir(), "worktrees");
const scanFile = () => join(dir(), "scan.json");
const progressFile = () => join(dir(), "progress.json");
const sizesFile = () => join(dir(), "sizes.json");
const prsFile = () => join(dir(), "prs.json");
const claimFile = () => join(dir(), "refresh.claim");

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** written whole and renamed into place: the gate reads while the scan writes */
function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data)}\n`);
  renameSync(tmp, file);
}

function mtimeOf(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function subdirs(path: string): string[] {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }
}

const readScan = () => {
  const s = readJson<ScanFile>(scanFile());
  return s?.version === VERSION ? s : null;
};

// ── git ────────────────────────────────────────────────────────────────────────────────────────────

const GIT_ENV = { ...Bun.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
const git = (cwd: string, ...args: string[]) =>
  run(["git", "-C", cwd, ...args], { timeoutMs: 60_000, env: GIT_ENV });
const gitDirCmd = (common: string, ...args: string[]) =>
  run(["git", `--git-dir=${common}`, ...args], { timeoutMs: 60_000, env: GIT_ENV });

/** A checkout's git dir and common dir from its `.git` – a dir, or a worktree's `gitdir:` file – without git.
 *  `forgotten`: the worktree's entry under `<common>/worktrees/` is gone (pruned), the folder is still there. */
export function checkoutOf(
  root: string,
): { gitDir: string; common: string; forgotten?: boolean } | null {
  const dotGit = join(root, ".git");
  let isDir: boolean;
  try {
    isDir = statSync(dotGit).isDirectory();
  } catch {
    return null;
  }
  if (isDir) return { gitDir: real(dotGit), common: real(dotGit) };
  try {
    const ref = readFileSync(dotGit, "utf8")
      .match(/^gitdir:\s*(.+)$/m)?.[1]
      ?.trim();
    if (!ref) return null;
    const gitDir = isAbsolute(ref) ? ref : resolve(root, ref);
    if (!existsSync(gitDir)) {
      // only a linked worktree's gitdir looks like `<common>/worktrees/<name>`
      if (basename(dirname(gitDir)) !== "worktrees") return null;
      const common = dirname(dirname(gitDir));
      return { gitDir, common: real(common), forgotten: true };
    }
    const c = readFileSync(join(gitDir, "commondir"), "utf8").trim();
    return { gitDir: real(gitDir), common: real(isAbsolute(c) ? c : resolve(gitDir, c)) };
  } catch {
    // a submodule's `.git` file: its git dir has no commondir
    return null;
  }
}

/** The branch the repo merges into, as a ref git can resolve: origin's HEAD, else origin/main|master, else main|master. */
export async function defaultRefOf(common: string): Promise<string | undefined> {
  const head = await gitDirCmd(common, "symbolic-ref", "--short", "refs/remotes/origin/HEAD");
  if (head.ok && head.out.trim()) return head.out.trim();
  for (const ref of ["origin/main", "origin/master", "main", "master"]) {
    const name = ref.includes("/") ? `refs/remotes/${ref}` : `refs/heads/${ref}`;
    if ((await gitDirCmd(common, "rev-parse", "--verify", "--quiet", name)).ok) return ref;
  }
  return undefined;
}

const isAncestor = async (cwd: string, a: string, b: string) =>
  (await git(cwd, "merge-base", "--is-ancestor", a, b)).ok;

/** What only this worktree holds: changes, and commits on no remote that neither the default branch nor a merged
 *  PR contains (a squash merge leaves the branch's commits unmerged; the PR's head names them). */
export async function lossOf(
  path: string,
  defaultRef: string | undefined,
  pr: { state: string; head?: string } | undefined,
  allFiles = true,
): Promise<Loss> {
  const st = await git(
    path,
    "status",
    "--porcelain",
    `--untracked-files=${allFiles ? "all" : "normal"}`,
  );
  const lines = st.out.split("\n").filter(Boolean);
  const loss: Loss = {
    files: lines.slice(0, 30).map((l) => `${l.slice(0, 2).trim()} ${l.slice(3)}`),
    dirty: lines.length,
    commits: [],
    unpushed: 0,
  };
  const n = Number((await git(path, "rev-list", "--count", "HEAD", "--not", "--remotes")).out);
  if (!n) return loss;
  if (defaultRef && (await isAncestor(path, "HEAD", defaultRef))) return loss;
  if (
    pr?.state === "merged" &&
    pr.head &&
    ((await git(path, "rev-parse", "HEAD")).out.trim() === pr.head ||
      (await isAncestor(path, "HEAD", pr.head)))
  )
    return loss;
  loss.unpushed = n;
  const list = await git(
    path,
    "log",
    "--format=%h%x1f%s",
    "-n",
    "15",
    "HEAD",
    "--not",
    "--remotes",
  );
  loss.commits = list.out
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [hash = "", subject = ""] = l.split("\x1f");
      return { hash, subject };
    });
  return loss;
}

// ── discovery ──────────────────────────────────────────────────────────────────────────────────────

const SKIP: Record<string, true> = {
  node_modules: true,
  Library: true,
  ".git": true,
  ".Trash": true,
  Applications: true,
};

/** Folders holding a `.git` (dir or file) under `roots`, at most `depth` levels down; a checkout is not entered. */
function findCheckouts(roots: string[], depth: number, out: Set<string>, hidden = false): void {
  let budget = 4000;
  let level = roots.filter((r) => existsSync(r));
  for (let d = 0; d <= depth && level.length && budget > 0; d++) {
    const next: string[] = [];
    for (const p of level) {
      if (budget-- <= 0) break;
      if (existsSync(join(p, ".git"))) {
        out.add(p);
        continue;
      }
      if (d < depth)
        for (const name of subdirs(p))
          if (!SKIP[name] && (hidden || !name.startsWith("."))) next.push(join(p, name));
    }
    level = next;
  }
}

/** the folders worktree tools keep their checkouts in (whichever exist) */
function toolRoots(h: string): string[] {
  return [
    ".herdr/worktrees",
    "orca",
    ".orca",
    "buzz",
    ".buzz",
    "conductor",
    ".conductor",
    ".codex/worktrees",
    ".claude/worktrees",
    ".cursor/worktrees",
    ".superset/worktrees",
    ".sandcastle/worktrees",
  ].map((d) => join(h, d));
}

/** worktree folders a repo may hold itself */
const IN_REPO = [".sandcastle/worktrees", ".claude/worktrees", ".herdr/worktrees"];

interface Found {
  /** common dir → its checkouts found on disk */
  commons: Set<string>;
  /** folders git forgot: path → common dir */
  forgotten: Map<string, string>;
}

export function discover(spaceRoots: string[]): Found {
  const h = home();
  const checkouts = new Set<string>(spaceRoots.filter(Boolean));
  // project folders: ~/projects/x, ~/projects/group/x; the home directory's own repos (~/dotfiles)
  findCheckouts(
    PLACES.map((p) => join(h, p)),
    2,
    checkouts,
  );
  findCheckouts(
    subdirs(h)
      .filter((n) => !n.startsWith(".") && !SKIP[n] && !PLACES.includes(n))
      .map((n) => join(h, n)),
    0,
    checkouts,
  );
  // the Sandcastle board's projects (found by its own search, cached)
  const cache = readJson<{ checkouts?: { root?: string }[]; projects?: { root?: string }[] }>(
    join(sandcastleStateDir(), "projects.json"),
  );
  for (const c of [...(cache?.checkouts ?? []), ...(cache?.projects ?? [])])
    if (typeof c.root === "string") checkouts.add(c.root);
  // the tools' worktree folders: ~/.herdr/worktrees/<repo>/<n>, ~/orca/workspaces/<repo>/<name>, …
  findCheckouts(toolRoots(h), 3, checkouts, true);

  const found: Found = { commons: new Set(), forgotten: new Map() };
  const take = (path: string) => {
    const c = checkoutOf(path);
    if (!c) return false;
    if (c.forgotten) found.forgotten.set(real(path), c.common);
    else found.commons.add(c.common);
    return true;
  };
  for (const p of checkouts) take(p);
  // worktrees a repo keeps inside itself that git forgot (Sandcastle's, Claude Code's)
  for (const common of [...found.commons]) {
    if (basename(common) !== ".git") continue;
    const root = dirname(common);
    for (const d of IN_REPO) for (const name of subdirs(join(root, d))) take(join(root, d, name));
  }
  return found;
}

/** Every repo's PRs by branch (`gh pr list`, once per repo, cached): the newest PR of each head branch. */
async function prsOf(slugs: string[], now: number): Promise<Map<string, Map<string, PrRow>>> {
  const cache = readJson<Record<string, { at: number; prs: PrRow[] }>>(prsFile()) ?? {};
  const gh = Bun.which("gh");
  let changed = false;
  for (const slug of slugs) {
    if (!gh || (cache[slug] && now - cache[slug].at < PR_TTL)) continue;
    const r = await run(
      [
        gh,
        "pr",
        "list",
        "--repo",
        slug,
        "--state",
        "all",
        "--limit",
        "300",
        "--json",
        "number,state,headRefName,headRefOid,url",
      ],
      { timeoutMs: 30_000 },
    );
    if (!r.ok) continue;
    try {
      const rows = JSON.parse(r.out) as Record<string, unknown>[];
      cache[slug] = {
        at: now,
        prs: rows.flatMap((p) => {
          const state = String(p.state ?? "").toLowerCase();
          if (typeof p.number !== "number" || typeof p.headRefName !== "string") return [];
          if (state !== "open" && state !== "merged" && state !== "closed") return [];
          return [
            {
              n: p.number,
              state,
              branch: p.headRefName,
              head: typeof p.headRefOid === "string" ? p.headRefOid : undefined,
              url: typeof p.url === "string" ? p.url : undefined,
            },
          ];
        }),
      };
      changed = true;
    } catch {}
  }
  if (changed) writeJson(prsFile(), cache);
  const out = new Map<string, Map<string, PrRow>>();
  for (const slug of slugs) {
    const m = new Map<string, PrRow>();
    // gh lists the newest first: the first PR of a branch is its current one
    for (const p of cache[slug]?.prs ?? []) if (!m.has(p.branch)) m.set(p.branch, p);
    out.set(slug, m);
  }
  return out;
}

interface PrRow {
  n: number;
  state: "open" | "merged" | "closed";
  branch: string;
  head?: string;
  url?: string;
}

export async function pool<T>(
  items: T[],
  n: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++] as T);
    }),
  );
}

// ── sizes ──────────────────────────────────────────────────────────────────────────────────────────

interface SizeEntry {
  key: string;
  at: number;
  size: number;
  heavy: HeavyDir[];
  /** each heavy folder on its own (parseDu) */
  dirs?: Required<HeavyDir>[];
}

/** changes when the folder's top level, its git index or its node_modules change */
function sizeKey(path: string): string {
  const c = checkoutOf(path);
  return [path, join(path, "node_modules"), c ? join(c.gitDir, "index") : ""]
    .map((p) => (p ? Math.round(mtimeOf(p)) : 0))
    .join(":");
}

async function measure(path: string): Promise<DuSizes | null> {
  // one filesystem, three levels listed: enough to find node_modules & Co. in monorepo packages
  const r = await run(["du", "-x", "-k", "-d", "3", path], { timeoutMs: 15 * 60_000 });
  // du exits 1 on unreadable files and still prints what it could
  const parsed = parseDu(r.out, path);
  return parsed.size ? parsed : null;
}

/** The measured sizes onto the list: each worktree's size and folders; a main checkout's without the worktrees kept
 *  inside it (.sandcastle/worktrees, …) – those count with them – and only its own build folders. */
function applySizes(
  repos: RepoInfo[],
  worktrees: ScannedWorktree[],
  sizes: Record<string, SizeEntry>,
): void {
  for (const w of worktrees) {
    const s = sizes[w.path];
    if (s && !w.missing) {
      w.size = s.size;
      w.heavy = s.heavy;
      w.dirs = s.dirs ?? [];
    }
  }
  for (const r of repos) {
    const s = sizes[r.root];
    if (!s) continue;
    const inside = worktrees.filter((w) => w.path.startsWith(`${r.root}/`));
    r.size = Math.max(0, s.size - inside.reduce((n, w) => n + (w.size ?? 0), 0));
    const own = (s.dirs ?? []).filter(
      (d) => !inside.some((w) => `${r.root}/${d.path}`.startsWith(`${w.path}/`)),
    );
    r.heavy = own.slice(0, 5);
    r.dirs = own;
  }
}

// ── the scan (detached) ────────────────────────────────────────────────────────────────────────────

function setProgress(p: ScanProgress): void {
  try {
    writeJson(progressFile(), p);
  } catch {}
}

/** Finds every worktree, then measures them; writes the result as it goes. Runs in the detached child. */
export async function refresh(exec: Exec = execHerdr, now = Date.now()): Promise<ScanFile> {
  const startedAt = now;
  setProgress({ phase: "repos", done: 0, total: 0, startedAt });
  try {
    const spaces = await herdrSpaces(exec).catch(() => [] as Space[]);
    const found = discover(spaces.map((s) => s.root));
    for (const common of found.forgotten.values())
      if (existsSync(common)) found.commons.add(common);

    // the repos and their worktrees
    const repos = new Map<string, RepoInfo & { common: string; entries: PorcelainEntry[] }>();
    await pool([...found.commons], 6, async (common) => {
      const listed = await gitDirCmd(common, "worktree", "list", "--porcelain");
      if (!listed.ok) return;
      const entries = parsePorcelain(listed.out);
      const main = entries[0];
      if (!main) return;
      const root = main.bare ? common : main.path;
      const url = await gitDirCmd(common, "remote", "get-url", "origin");
      repos.set(common, {
        common,
        root,
        name: basename(root.replace(/\/\.git$/, "")),
        slug: url.ok ? githubSlug(url.out) : undefined,
        defaultRef: await defaultRefOf(common),
        entries: entries.slice(1),
      });
    });
    const prs = await prsOf(
      [...new Set([...repos.values()].flatMap((r) => (r.slug ? [r.slug] : [])))],
      now,
    );

    const linked = [...repos.values()].flatMap((r) => r.entries.map((e) => ({ repo: r, e })));
    setProgress({ phase: "git", done: 0, total: linked.length, startedAt });
    const worktrees: ScannedWorktree[] = [];
    let done = 0;
    await pool(linked, 6, async ({ repo, e }) => {
      const missing = e.prunable !== undefined || !existsSync(e.path);
      const prRow = e.branch && repo.slug ? prs.get(repo.slug)?.get(e.branch) : undefined;
      const pr = prRow ? { n: prRow.n, state: prRow.state, url: prRow.url } : undefined;
      const w: ScannedWorktree = {
        path: e.path,
        repo: repo.root,
        branch: e.branch,
        head: e.head,
        tool: classifyTool(e.path, home()),
        lastCommit: null,
        lastChange: null,
        dirty: 0,
        unpushed: 0,
        merged: false,
        ...(pr ? { pr } : {}),
        missing,
        ...(e.locked !== undefined ? { locked: e.locked } : {}),
      };
      if (!missing) {
        const [last, loss, merged] = await Promise.all([
          git(e.path, "log", "-1", "--format=%ct"),
          lossOf(e.path, repo.defaultRef, prRow, false),
          repo.defaultRef ? isAncestor(e.path, "HEAD", repo.defaultRef) : Promise.resolve(false),
        ]);
        const c = checkoutOf(e.path);
        const commit = Number(last.out.trim()) * 1000 || null;
        const touched = c
          ? Math.max(mtimeOf(join(c.gitDir, "index")), mtimeOf(join(c.gitDir, "HEAD")))
          : 0;
        w.lastCommit = commit;
        w.lastChange = Math.max(commit ?? 0, Math.round(touched)) || null;
        w.dirty = loss.dirty;
        w.unpushed = loss.unpushed;
        w.merged = merged;
      }
      worktrees.push(w);
      setProgress({ phase: "git", done: ++done, total: linked.length, startedAt });
    });
    // folders git forgot
    for (const [path, common] of found.forgotten) {
      if (worktrees.some((w) => real(w.path) === path)) continue;
      worktrees.push({
        path,
        repo: repos.get(common)?.root ?? "",
        branch: null,
        head: "",
        tool: classifyTool(path, home()),
        lastCommit: null,
        lastChange: Math.round(mtimeOf(path)) || null,
        dirty: 0,
        unpushed: 0,
        merged: false,
        missing: false,
        orphan: true,
      });
    }

    // the list is there: sizes from the cache where the folder is unchanged, the rest measured one by one
    const sizes = readJson<Record<string, SizeEntry>>(sizesFile()) ?? {};
    const repoList: RepoInfo[] = [...repos.values()].map(({ root, name, slug, defaultRef }) => ({
      root,
      name,
      ...(slug ? { slug } : {}),
      ...(defaultRef ? { defaultRef } : {}),
    }));
    const apply = () => applySizes(repoList, worktrees, sizes);
    const save = () => {
      apply();
      writeJson(scanFile(), {
        version: VERSION,
        host: hostname(),
        at: now,
        repos: repoList,
        worktrees,
      } satisfies ScanFile);
    };
    save();

    const todo = [
      ...worktrees.filter((w) => !w.missing).map((w) => w.path),
      ...repoList.filter((r) => !r.root.endsWith(".git")).map((r) => r.root),
    ].filter((p) => {
      const s = sizes[p];
      // measured before main checkouts got their folder breakdown: once more
      return !s || !s.dirs || s.key !== sizeKey(p) || now - s.at > SIZE_TTL;
    });
    setProgress({ phase: "sizes", done: 0, total: todo.length, startedAt });
    let measured = 0;
    // two at a time: du is disk-bound
    await pool(todo, 2, async (p) => {
      const key = sizeKey(p);
      const m = await measure(p);
      if (m) sizes[p] = { key, at: Date.now(), ...m };
      writeJson(sizesFile(), sizes);
      save();
      setProgress({ phase: "sizes", done: ++measured, total: todo.length, startedAt });
    });
    // forget sizes of folders that are gone
    const keep = new Set([...worktrees.map((w) => w.path), ...repoList.map((r) => r.root)]);
    for (const p of Object.keys(sizes)) if (!keep.has(p)) delete sizes[p];
    writeJson(sizesFile(), sizes);
    save();
    return readScan() as ScanFile;
  } finally {
    rmSync(progressFile(), { force: true });
    rmSync(claimFile(), { force: true });
  }
}

/** Starts a scan in the background: when the last one is older than TTL (or `force`), at most one at a time. */
function kick(cli: string[], force: boolean, now: number, spawn: Spawn): void {
  const last = readScan();
  if (!force && last && now - last.at < TTL) return;
  if (!cli.length || !claim(claimFile(), JOB_MS, now)) return;
  setProgress({ phase: "repos", done: 0, total: 0, startedAt: now });
  const req = join(dir(), "refresh-request.json");
  writeFileSync(req, `${JSON.stringify({ op: "refresh" })}\n`);
  spawn([...cli, "gate"], {
    env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "worktrees", BUN_BE_BUN: undefined },
    stdin: req,
  });
}

function scanning(now: number): ScanProgress | null {
  if (now - mtimeOf(claimFile()) >= JOB_MS) return null;
  return readJson<ScanProgress>(progressFile());
}

function disk(): Disk | undefined {
  const r = Bun.spawnSync(["df", "-k", "-P", home()], { stdout: "pipe", stderr: "ignore" });
  const line = r.stdout.toString().trim().split("\n")[1];
  const f = line?.split(/\s+/);
  if (!f || f.length < 6) return undefined;
  const total = Number(f[1]) * 1024;
  const free = Number(f[3]) * 1024;
  return Number.isFinite(total) && Number.isFinite(free)
    ? { mount: f.slice(5).join(" "), total, free }
    : undefined;
}

/** The cached scan with the live parts: which space works in a worktree (and the tool that follows from it),
 *  aufräumbar, the disk, the progress of a running scan, the removal jobs (`jobs`, and each worktree's own). */
async function view(
  exec: Exec,
  now: number,
  jobs: WorktreeJob[],
  artifacts: Map<string, ArtifactsJob>,
) {
  const scan = readScan();
  const spaces = await herdrSpaces(exec).catch(() => [] as Space[]);
  const origins = loadSpaceState().origins;
  const byRoot = spaces.filter((s) => s.root && !s.missing).map((s) => ({ s, root: real(s.root) }));
  const repoSpace = (repo: string) => {
    const common = checkoutOf(repo)?.common;
    return (
      spaces.find((s) => !s.isWorktree && s.root && real(s.root) === real(repo)) ??
      spaces.find((s) => !!common && !!s.repoKey && real(s.repoKey) === common)
    );
  };
  const jobOf = (w: ScannedWorktree) =>
    jobs.find((j) => j.op === "remove" && j.path === w.path) ??
    (w.missing ? jobs.find((j) => j.op === "prune" && j.path === w.repo) : undefined);
  // gone since the scan (a finished job, removed elsewhere) – a folder the scan saw missing stays listed
  const listed = (scan?.worktrees ?? []).filter((w) => w.missing || existsSync(w.path));
  const worktrees: Worktree[] = listed.map((w) => {
    const p = real(w.path);
    const hit = w.missing
      ? undefined
      : byRoot.find(({ root }) => root === p || root.startsWith(`${p}/`))?.s;
    const origin = hit ? (origins.get(hit.id) ?? labelOrigin(hit.label)) : undefined;
    const via = !hit && w.repo && !w.missing && !w.orphan ? repoSpace(w.repo) : undefined;
    const job = jobOf(w);
    const out: Worktree = {
      ...w,
      tool: origin === "sandcastle" ? "sandcastle" : w.tool,
      ...(hit ? { space: { id: hit.id, label: hit.label } } : {}),
      ...(via ? { openVia: via.id } : {}),
      tidy: false,
      ...(job
        ? {
            job: {
              phase: job.phase,
              startedAt: job.startedAt,
              ...(job.error ? { error: job.error } : {}),
            },
          }
        : {}),
    };
    out.tidy = isTidy(out, now);
    const a = artifacts.get(w.path);
    if (a) out.artifacts = a;
    return out;
  });
  return {
    host: scan?.host ?? hostname(),
    at: scan?.at ?? null,
    scanning: scanning(now),
    disk: disk(),
    repos: (scan?.repos ?? []).map((r) => {
      const a = artifacts.get(r.root);
      return a ? { ...r, artifacts: a } : r;
    }),
    worktrees,
    jobs,
    finder: platform() === "darwin",
  };
}

// ── build folders (artifacts.ts) ──────────────────────────────────────────────────────────────────

/** A checkout the scan knows (a main checkout, or a worktree whose folder is there and that git still lists) and its
 *  build/dependency folders as last measured; null for any other folder. */
export function knownArtifacts(
  root: string,
): { kind: "main" | "worktree"; dirs: Required<HeavyDir>[] } | null {
  const scan = readScan();
  if (!scan) return null;
  const repo = scan.repos.find((r) => r.root === root);
  const wt = scan.worktrees.find((w) => w.path === root && !w.missing && !w.orphan);
  if (!repo && !wt) return null;
  let dirs = repo ? repo.dirs : wt?.dirs;
  if (!dirs) {
    // a list from before the scan kept each folder: the measured sizes have them
    const sizes = readJson<Record<string, SizeEntry>>(sizesFile()) ?? {};
    const copy = {
      repos: repo ? [{ ...repo }] : [],
      worktrees: scan.worktrees.map((w) => ({ ...w })),
    };
    applySizes(copy.repos, copy.worktrees, sizes);
    dirs = repo ? copy.repos[0]?.dirs : copy.worktrees.find((w) => w.path === root)?.dirs;
  }
  return { kind: repo ? "main" : "worktree", dirs: dirs ?? [] };
}

/** Measures one checkout again (after its build folders went) and puts the new sizes into the cached list. */
export async function remeasure(root: string): Promise<void> {
  const sizes = readJson<Record<string, SizeEntry>>(sizesFile()) ?? {};
  const m = await measure(root);
  if (m) sizes[root] = { key: sizeKey(root), at: Date.now(), ...m };
  else delete sizes[root];
  writeJson(sizesFile(), sizes);
  const scan = readScan();
  if (!scan) return;
  applySizes(scan.repos, scan.worktrees, sizes);
  writeJson(scanFile(), scan);
}

// ── one worktree: check, remove, prune, reveal ─────────────────────────────────────────────────────

/** A worktree as git has it right now: its repo, its entry, what would be lost, the space working in it. */
async function target(path: string, exec: Exec) {
  if (!isAbsolute(path)) throw new Error("Pfad muss absolut sein");
  const cached = readScan()?.worktrees.find((w) => w.path === path);
  const common = checkoutOf(path)?.common ?? (cached?.repo ? checkoutOf(cached.repo)?.common : "");
  if (!common) throw new Error(existsSync(path) ? "Kein git-Worktree" : stale(path));
  const listed = await gitDirCmd(common, "worktree", "list", "--porcelain");
  const entries = parsePorcelain(listed.out);
  const p = real(path);
  const i = entries.findIndex((e) => e.path === path || real(e.path) === p);
  const entry = entries[i];
  if (!entry) throw new Error(stale(path));
  const mainRoot = entries[0]?.bare ? common : (entries[0]?.path ?? "");
  const missing = entry.prunable !== undefined || !existsSync(path);
  const defaultRef = await defaultRefOf(common);
  const slug = githubSlug((await gitDirCmd(common, "remote", "get-url", "origin")).out);
  const prRow =
    slug && entry.branch
      ? readJson<Record<string, { prs: PrRow[] }>>(prsFile())?.[slug]?.prs.find(
          (r) => r.branch === entry.branch,
        )
      : undefined;
  const loss = missing
    ? { files: [], dirty: 0, commits: [], unpushed: 0 }
    : await lossOf(path, defaultRef, prRow);
  const spaces = await herdrSpaces(exec).catch(() => [] as Space[]);
  const hit = missing
    ? undefined
    : spaces.find((s) => s.root && (real(s.root) === p || real(s.root).startsWith(`${p}/`)));
  const defaultBranch = defaultRef?.replace(/^origin\//, "");
  return {
    path,
    common,
    repo: mainRoot,
    branch: entry.branch,
    main: i === 0,
    missing,
    ...(entry.locked !== undefined ? { locked: entry.locked } : {}),
    ...(hit ? { space: { id: hit.id, label: hit.label } } : {}),
    isDefault: !!entry.branch && [defaultBranch, "main", "master"].includes(entry.branch),
    loss,
    size: cached?.size,
    heavy: cached?.heavy,
  };
}

async function check(path: string, exec: Exec) {
  const t = await target(path, exec);
  return {
    path: t.path,
    repo: t.repo,
    branch: t.branch,
    missing: t.missing,
    ...(t.locked !== undefined ? { locked: t.locked } : {}),
    ...(t.space ? { space: t.space } : {}),
    ...t.loss,
    ...(t.size !== undefined ? { size: t.size, heavy: t.heavy } : {}),
    branchDeletable: !!t.branch && !t.isDefault,
    /** why it can't go even with force (main, missing, locked, in use) */
    blocked: removeRefusal({ ...t, loss: { dirty: 0, unpushed: 0 } }, true),
  };
}

function dropFromCache(paths: (w: ScannedWorktree) => boolean): void {
  const scan = readScan();
  if (!scan) return;
  writeJson(scanFile(), { ...scan, worktrees: scan.worktrees.filter((w) => !paths(w)) });
}

/** git no longer lists `path` though the (older) list still has it: removed meanwhile (Sandcastle's tidy, a ticket
 *  closed, a terminal) or pruned while the folder stayed. The cache learns it, the answer says which. */
function stale(path: string): string {
  if (!existsSync(path)) {
    dropFromCache((w) => w.path === path);
    return "Dieser Worktree ist schon entfernt – die Liste war älter.";
  }
  const scan = readScan();
  if (scan)
    writeJson(scanFile(), {
      ...scan,
      worktrees: scan.worktrees.map((w) =>
        w.path === path ? { ...w, branch: null, head: "", orphan: true } : w,
      ),
    });
  return "git hat diesen Worktree vergessen – der Ordner liegt noch da. Hollr löscht keine Ordner.";
}

// ── removal jobs ───────────────────────────────────────────────────────────────────────────────────

/** a job „removing“ this long without finishing, or whose worker is gone, failed */
export const STALE_MS = 30 * 60_000;

const jobsDir = () => join(dir(), "jobs");
const jobFile = (j: Pick<WorktreeJob, "op" | "path">) =>
  join(
    jobsDir(),
    `${createHash("sha1").update(`${j.op}\n${j.path}`).digest("hex").slice(0, 16)}.json`,
  );
const workerLock = () => join(jobsDir(), "worker.lock");

function readJobs(): WorktreeJob[] {
  let names: string[];
  try {
    names = readdirSync(jobsDir()).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  return names
    .map((n) => readJson<WorktreeJob>(join(jobsDir(), n)))
    .filter((j): j is WorktreeJob => !!j?.op && !!j.path)
    .sort((a, b) => a.startedAt - b.startedAt);
}

function alive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: it runs, as another user
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

const workerPid = () => Number(readJson<number>(workerLock()) ?? 0);

/** One worker at a time: the lock file holds its pid; a dead worker's lock is taken over. */
function lockWorker(): boolean {
  mkdirSync(jobsDir(), { recursive: true });
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(workerLock(), String(process.pid), { flag: "wx" });
      return true;
    } catch {
      if (alive(workerPid())) return false;
      rmSync(workerLock(), { force: true });
    }
  }
  return false;
}

type Spawn = typeof spawnDetached;

/** Starts the worker for queued jobs unless one runs (`hollr gate worktrees {"op":"work"}`, detached). */
function kickWorker(cli: string[], spawn: Spawn): void {
  if (!cli.length || !readJobs().some((j) => j.phase === "queued") || alive(workerPid())) return;
  const req = join(dir(), "work-request.json");
  writeFileSync(req, `${JSON.stringify({ op: "work" })}\n`);
  spawn([...cli, "gate"], {
    env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "worktrees", BUN_BE_BUN: undefined },
    stdin: req,
  });
}

/** The jobs as the apps see them: a removal whose worker died (restart, crash) or that hangs turns into a failure,
 *  queued ones without a worker get one. */
export function liveJobs(now: number, cli: string[], spawn: Spawn): WorktreeJob[] {
  const jobs = readJobs().map((j) => {
    if (j.phase !== "removing" || (alive(j.pid) && now - j.at < STALE_MS)) return j;
    const failed: WorktreeJob = {
      ...j,
      phase: "failed",
      at: now,
      error: alive(j.pid)
        ? "Abgebrochen: lief länger als 30 Minuten ohne fertig zu werden."
        : "Abgebrochen: der Hintergrundprozess endete vorher (Neustart?). Nochmal versuchen.",
    };
    writeJson(jobFile(failed), failed);
    return failed;
  });
  kickWorker(cli, spawn);
  return jobs;
}

/** Checks a removal now (refusals answer at once) and queues it. */
async function queueRemove(
  req: { path: string; deleteBranch?: boolean; force?: boolean },
  exec: Exec,
  now: number,
): Promise<WorktreeJob> {
  const busy = readJobs().find((j) => j.op === "remove" && j.path === req.path);
  if (busy && busy.phase !== "failed") throw new Error("Wird schon entfernt");
  const t = await target(req.path, exec);
  const why = removeRefusal(t, req.force === true);
  if (why) throw new Error(why);
  const job: WorktreeJob = {
    op: "remove",
    path: t.path,
    repo: t.repo,
    branch: t.branch,
    phase: "queued",
    startedAt: now,
    at: now,
    deleteBranch: req.deleteBranch === true && !!t.branch && !t.isDefault,
    force: t.loss.dirty > 0 || t.loss.unpushed > 0,
    ...(t.size !== undefined ? { size: t.size } : {}),
  };
  writeJson(jobFile(job), job);
  return job;
}

function queuePrune(repo: string, now: number): WorktreeJob {
  if (!readScan()?.repos.some((r) => r.root === repo)) throw new Error("Unbekanntes Repo");
  const busy = readJobs().find((j) => j.op === "prune" && j.path === repo);
  if (busy && busy.phase !== "failed") return busy;
  const job: WorktreeJob = {
    op: "prune",
    path: repo,
    repo,
    branch: null,
    phase: "queued",
    startedAt: now,
    at: now,
    deleteBranch: false,
    force: false,
  };
  writeJson(jobFile(job), job);
  return job;
}

/** Many at once („Aufräumbare entfernen“): each checked and queued; a refused one becomes a failed job on its row. */
async function bulk(req: WorktreesRequest, exec: Exec, now: number) {
  const cached = readScan()?.worktrees ?? [];
  let queued = 0;
  let failed = 0;
  for (const path of req.paths ?? []) {
    const w = cached.find((x) => x.path === path);
    if (w?.missing) {
      queuePrune(w.repo, now);
      queued++;
      continue;
    }
    try {
      await queueRemove({ path, deleteBranch: req.deleteBranch }, exec, now);
      queued++;
    } catch (err) {
      // gone already (the list was older): nothing to show
      if (!w || !existsSync(path)) continue;
      const job: WorktreeJob = {
        op: "remove",
        path,
        repo: w.repo,
        branch: w.branch,
        phase: "failed",
        startedAt: now,
        at: now,
        deleteBranch: req.deleteBranch === true,
        force: false,
        error: err instanceof Error ? err.message : String(err),
      };
      writeJson(jobFile(job), job);
      failed++;
    }
  }
  return { ok: true, queued, failed };
}

/** A failed job again, with its options (a confirmed loss stays confirmed); checked again like a new one. */
async function retry(path: string, exec: Exec, now: number): Promise<WorktreeJob> {
  const job = readJobs().find((j) => j.path === path && j.phase === "failed");
  if (!job) throw new Error("Kein fehlgeschlagenes Entfernen");
  if (job.op === "prune") {
    const again: WorktreeJob = { ...job, phase: "queued", startedAt: now, at: now };
    delete again.error;
    writeJson(jobFile(again), again);
    return again;
  }
  try {
    return await queueRemove({ path, deleteBranch: job.deleteBranch, force: job.force }, exec, now);
  } catch (err) {
    // still refused: the row says why, now
    writeJson(jobFile(job), {
      ...job,
      at: now,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

function dismiss(path: string) {
  for (const j of readJobs())
    if (j.path === path && j.phase === "failed") rmSync(jobFile(j), { force: true });
  return { ok: true };
}

/** `git worktree remove` (+ branch) for a queued job – checked once more: a space may have opened it since,
 *  new work may have appeared that the confirmation didn't list. */
async function removeNow(job: WorktreeJob, exec: Exec): Promise<void> {
  // removed meanwhile (Sandcastle's tidy, a terminal): what the job wanted
  const t = await target(job.path, exec).catch((err: unknown) => {
    if (existsSync(job.path)) throw err;
    return null;
  });
  if (!t) return;
  const why = removeRefusal(t, job.force);
  if (why) throw new Error(why);
  const lossy = t.loss.dirty > 0 || t.loss.unpushed > 0;
  const rm = await git(t.repo, "worktree", "remove", ...(lossy ? ["--force"] : []), t.path);
  if (!rm.ok) throw new Error(`git worktree remove: ${rm.err.trim().split("\n")[0]}`);
  log("worktrees", `entfernt: ${t.path}${lossy ? " (mit Verlust, bestätigt)" : ""}`);
  dropFromCache((w) => w.path === t.path);
  if (job.deleteBranch && t.branch && !t.isDefault) {
    // its commits are elsewhere (a remote, the default branch, a merged PR) or their loss was confirmed
    const del = await git(t.repo, "branch", "-D", t.branch);
    if (del.ok) log("worktrees", `Branch gelöscht: ${t.branch}`);
    else log("worktrees", `Branch ${t.branch} blieb: ${del.err.trim().split("\n")[0]}`);
  }
}

async function pruneNow(repo: string): Promise<void> {
  const r = await git(repo, "worktree", "prune");
  if (!r.ok) throw new Error(`git worktree prune: ${r.err.trim().split("\n")[0]}`);
  log("worktrees", `aufgeräumt (prune): ${repo}`);
  // what git forgot: entries whose folder is gone (a locked one stays listed)
  const left = new Set(
    parsePorcelain((await git(repo, "worktree", "list", "--porcelain")).out).map((e) => e.path),
  );
  dropFromCache((w) => w.repo === repo && w.missing && !left.has(w.path));
}

/** The worker (detached): the queued jobs, oldest first, one at a time – git takes one remove per repo, and the
 *  disk is the bottleneck anyway. A job queued while it releases its lock gets it back. */
export async function work(exec: Exec = execHerdr): Promise<void> {
  for (;;) {
    if (!lockWorker()) return;
    try {
      for (;;) {
        const job = readJobs().find((j) => j.phase === "queued");
        if (!job) break;
        const running: WorktreeJob = {
          ...job,
          phase: "removing",
          pid: process.pid,
          at: Date.now(),
        };
        writeJson(jobFile(running), running);
        try {
          if (job.op === "prune") await pruneNow(job.path);
          else await removeNow(job, exec);
          rmSync(jobFile(job), { force: true });
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          log("worktrees", `Entfernen fehlgeschlagen: ${job.path}: ${error}`);
          writeJson(jobFile(job), { ...running, phase: "failed", at: Date.now(), error });
        }
      }
    } finally {
      rmSync(workerLock(), { force: true });
    }
    if (!readJobs().some((j) => j.phase === "queued")) return;
  }
}

function reveal(path: string) {
  const scan = readScan();
  const known =
    scan?.worktrees.some((w) => w.path === path) || scan?.repos.some((r) => r.root === path);
  if (!known || !existsSync(path)) throw new Error("Ordner nicht gefunden");
  if (platform() !== "darwin") throw new Error("Nur auf einem Mac");
  Bun.spawn(["open", "-R", path], { stdout: "ignore", stderr: "ignore" }).unref();
  return { ok: true };
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

export async function worktrees(
  req: WorktreesRequest,
  deps: { cli: string[]; exec?: Exec; now?: number; spawn?: Spawn },
): Promise<unknown> {
  const exec = deps.exec ?? execHerdr;
  const now = deps.now ?? Date.now();
  const spawn = deps.spawn ?? spawnDetached;
  switch (req.op ?? "scan") {
    case "scan":
    case "rescan":
      kick(deps.cli, req.op === "rescan", now, spawn);
      return view(exec, now, liveJobs(now, deps.cli, spawn), artifactsLive(now, deps.cli, spawn));
    case "refresh":
      await refresh(exec, now);
      return { ok: true };
    case "check":
      return check(req.path ?? "", exec);
    case "remove": {
      const job = await queueRemove(
        { path: req.path ?? "", deleteBranch: req.deleteBranch, force: req.force },
        exec,
        now,
      );
      log(
        "worktrees",
        `Entfernen eingereiht: ${job.path}${job.force ? " (mit Verlust, bestätigt)" : ""}`,
      );
      kickWorker(deps.cli, spawn);
      return { ok: true, job };
    }
    case "bulk": {
      const r = await bulk(req, exec, now);
      log("worktrees", `Aufräumen eingereiht: ${r.queued}, abgelehnt: ${r.failed}`);
      kickWorker(deps.cli, spawn);
      return r;
    }
    case "prune": {
      const job = queuePrune(req.repo ?? "", now);
      kickWorker(deps.cli, spawn);
      return { ok: true, job };
    }
    case "retry": {
      const job = await retry(req.path ?? "", exec, now);
      kickWorker(deps.cli, spawn);
      return { ok: true, job };
    }
    case "dismiss":
      return dismiss(req.path ?? "");
    case "work":
      await work(exec);
      return { ok: true };
    case "reveal":
      return reveal(req.path ?? "");
    default:
      throw new Error("unbekannte Aktion");
  }
}
