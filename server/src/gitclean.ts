/**
 * „Aufräumen · Git“ (`hollr gate gitclean`): what keeps a project's git tidy, per repo this machine knows (the repos
 * of „Worktrees“: worktrees.ts `discover`) – remote branches on origin whose work is done, local branches merged or
 * with their upstream gone, stashes, the size of `.git`, the GitHub Actions caches and artifacts that eat the repo's
 * storage quota, and open PRs nobody touched for two weeks (listed only, with links).
 *
 * Scanning runs detached (`{"op":"refresh"}`): per repo `git fetch --prune`, the refs, the stashes, `count-objects`,
 * one `gh pr list --state all` and the Actions lists; the result is cached in the state dir, the gate answers from
 * it. Nothing goes by itself: deleting a remote branch, a local branch, dropping a stash, compacting `.git` and
 * deleting Actions caches/artifacts are checked at once (a refusal answers right away) and then run as background
 * jobs (cleanupjobs.ts), one after the other; a failure stays on its row with the output until retried or dropped.
 * Protected branches (main, master, develop, release/*, production, staging, gh-pages, the default branch and what
 * GitHub protects) are never deleted; what isn't aufräumbar goes only with `force`, which the app sends after a
 * second confirmation.
 */
import { createHash } from "node:crypto";
import { existsSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { basename, join } from "node:path";
import { type CleanJob, JobQueue, readJson, type Spawn, tail, writeJson } from "./cleanupjobs";
import { type Exec, execHerdr } from "./herdr";
import { stateDir as hollrStateDir } from "./hiddenspaces";
import { log } from "./log";
import { claim, run, spawnDetached } from "./sandcastle";
import { jobEnv } from "./sandcastlesetup";
import { herdrSpaces, type Space } from "./spaces";
import { defaultRefOf, discover, githubSlug, parsePorcelain, pool } from "./worktrees";

// ── types ──────────────────────────────────────────────────────────────────────────────────────────

export interface PrInfo {
  n: number;
  state: "open" | "merged" | "closed";
  branch: string;
  /** the PR's head commit */
  head?: string;
  url?: string;
  title?: string;
  author?: string;
  draft?: boolean;
  /** ms */
  updated?: number;
  /** ms: merged or closed */
  doneAt?: number;
}

export interface RemoteBranch {
  name: string;
  sha: string;
  /** last commit, ms */
  date: number;
  author: string;
  subject: string;
  /** contained in the default branch (ancestry) */
  merged: boolean;
  /** its newest PR */
  pr?: { n: number; state: PrInfo["state"]; url?: string; doneAt?: number };
  /** a worktree on this machine has it checked out */
  checkedOut?: string;
  protected: boolean;
  tidy: boolean;
  /** why it isn't aufräumbar (what a forced delete says yes to); null when it is */
  why: string | null;
}

export interface LocalBranch {
  name: string;
  sha: string;
  date: number;
  subject: string;
  upstream?: string;
  /** its upstream is gone from origin (`[gone]`) */
  gone: boolean;
  merged: boolean;
  checkedOut?: string;
  protected: boolean;
  tidy: boolean;
  why: string | null;
}

export interface Stash {
  sha: string;
  /** `stash@{0}` when scanned – the index moves, the job drops by sha */
  ref: string;
  date: number;
  message: string;
  branch?: string;
  tidy: boolean;
}

export interface GitObjects {
  /** bytes of loose objects + packs + garbage */
  size: number;
  loose: number;
  looseSize: number;
  packs: number;
  packSize: number;
  garbageSize: number;
  prunable: number;
  tidy: boolean;
}

export interface GhCache {
  id: number;
  key: string;
  ref: string;
  size: number;
  created: number;
  used: number;
  tidy: boolean;
}

export interface GhArtifact {
  id: number;
  name: string;
  size: number;
  created: number;
  expires: number;
  branch?: string;
  tidy: boolean;
}

export interface StalePr {
  n: number;
  title: string;
  url?: string;
  author?: string;
  branch: string;
  draft: boolean;
  updated: number;
}

export interface GitRepo {
  root: string;
  name: string;
  slug?: string;
  /** e.g. `main` */
  defaultBranch?: string;
  defaultRef?: string;
  /** when this repo was scanned */
  at: number;
  /** `git fetch --prune` failed: the remote branches are as of the last fetch */
  fetchError?: string;
  /** gh failed or is missing: no PR states, no Actions */
  ghError?: string;
  remote: RemoteBranch[];
  local: LocalBranch[];
  stashes: Stash[];
  objects?: GitObjects;
  actions?: { caches: GhCache[]; artifacts: GhArtifact[]; expired: number };
  stalePrs: StalePr[];
}

export type Kind = "remote" | "local" | "stash" | "gc" | "artifacts" | "caches";
export const KINDS: Kind[] = ["remote", "local", "stash", "gc", "artifacts", "caches"];

export interface GitCleanRequest {
  op?: "scan" | "rescan" | "refresh" | "delete" | "bulk" | "retry" | "dismiss" | "work" | "stash";
  /** the repo's root */
  repo?: string;
  kind?: Kind;
  /** branch, stash sha; empty for `gc`, `artifacts`, `caches` */
  name?: string;
  /** bulk: several branches or stashes of one kind */
  names?: string[];
  /** delete `artifacts` / `caches`: their ids, one job for all */
  ids?: number[];
  /** go ahead although not aufräumbar (unmerged: `git branch -D`) – only after a second confirmation */
  force?: boolean;
}

export type Runner = (
  cmd: string[],
  opts?: { cwd?: string; timeoutMs?: number },
) => Promise<{ ok: boolean; out: string; err: string }>;

// ── pure parts (tested) ────────────────────────────────────────────────────────────────────────────

export const DAY = 24 * 3600_000;
/** an open PR untouched this long is listed as stale */
export const STALE_PR_MS = 14 * DAY;
/** a stash this old is aufräumbar */
export const OLD_STASH_MS = 30 * DAY;
/** an Actions cache unused this long, an artifact this old */
export const OLD_CACHE_MS = 3 * DAY;
export const OLD_ARTIFACT_MS = 7 * DAY;

const PROTECTED =
  /^(main|master|develop|development|production|prod|staging|gh-pages|releases?|(releases?|hotfix)\/.+)$/;

/** Never deleted: the usual long-lived names, the repo's default branch, what GitHub protects. */
export function isProtected(
  name: string,
  defaultBranch?: string,
  ghProtected?: ReadonlySet<string>,
) {
  return PROTECTED.test(name) || name === defaultBranch || !!ghProtected?.has(name);
}

const SEP = "\x00";
const FIELDS = [
  "%(refname)",
  "%(objectname)",
  "%(committerdate:unix)",
  "%(authorname)",
  "%(upstream:short)",
  "%(upstream:track)",
  "%(subject)",
];
export const REF_FORMAT = FIELDS.join("%00");

export interface Ref {
  ref: string;
  sha: string;
  date: number;
  author: string;
  upstream: string;
  track: string;
  subject: string;
}

/** `git for-each-ref --format=REF_FORMAT` → refs; origin's symbolic HEAD is left out */
export function parseRefs(out: string): Ref[] {
  const refs: Ref[] = [];
  for (const line of out.split("\n")) {
    const f = line.split(SEP);
    if (f.length < FIELDS.length || !f[0] || f[0].endsWith("/HEAD")) continue;
    refs.push({
      ref: f[0],
      sha: f[1] ?? "",
      date: Number(f[2]) * 1000 || 0,
      author: f[3] ?? "",
      upstream: f[4] ?? "",
      track: f[5] ?? "",
      subject: f.slice(6).join(" "),
    });
  }
  return refs;
}

/** `git count-objects -v` (KiB) → bytes */
export function parseCountObjects(out: string): Omit<GitObjects, "tidy"> {
  const v: Record<string, number> = {};
  for (const line of out.split("\n")) {
    const [k, n] = line.split(":");
    if (k && n !== undefined) v[k.trim()] = Number(n.trim()) || 0;
  }
  const kib = (k: string) => (v[k] ?? 0) * 1024;
  return {
    size: kib("size") + kib("size-pack") + kib("size-garbage"),
    loose: v.count ?? 0,
    looseSize: kib("size"),
    packs: v.packs ?? 0,
    packSize: kib("size-pack"),
    garbageSize: kib("size-garbage"),
    prunable: v["prune-packable"] ?? 0,
  };
}

/** worth compacting: many loose objects (or many already packed), many packs, or garbage – a fetch's few don't count */
export function objectsTidy(o: Omit<GitObjects, "tidy">): boolean {
  return (
    o.looseSize >= 50 * 1024 * 1024 ||
    o.loose >= 5000 ||
    o.packs >= 10 ||
    o.garbageSize > 0 ||
    o.prunable >= 1000
  );
}

export const STASH_FORMAT = "%H%x00%ct%x00%gd%x00%gs";

/** `git stash list --format=STASH_FORMAT` → stashes; „WIP on main: …“ / „On main: …“ name their branch */
export function parseStashes(out: string, now: number): Stash[] {
  const stashes: Stash[] = [];
  for (const line of out.split("\n")) {
    const [sha, ct, ref, ...rest] = line.split(SEP);
    if (!sha || !ref) continue;
    const subject = rest.join(" ");
    const m = subject.match(/^(?:WIP on|On) ([^:]+): (.*)$/);
    const date = Number(ct) * 1000 || 0;
    stashes.push({
      sha,
      ref,
      date,
      message: m ? (m[2] ?? "") : subject,
      ...(m ? { branch: m[1] } : {}),
      tidy: now - date > OLD_STASH_MS,
    });
  }
  return stashes;
}

const ms = (s: unknown) => (typeof s === "string" && s ? Date.parse(s) || undefined : undefined);

/** `gh pr list --json …` → PRs, newest first as gh lists them */
export function parsePrs(json: string): PrInfo[] {
  let rows: unknown;
  try {
    rows = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((p: Record<string, unknown>) => {
    const state = String(p.state ?? "").toLowerCase();
    if (typeof p.number !== "number" || typeof p.headRefName !== "string") return [];
    if (state !== "open" && state !== "merged" && state !== "closed") return [];
    const author = (p.author as { login?: string } | undefined)?.login;
    const doneAt = ms(p.mergedAt) ?? ms(p.closedAt);
    const updated = ms(p.updatedAt);
    return [
      {
        n: p.number,
        state,
        branch: p.headRefName,
        ...(typeof p.headRefOid === "string" ? { head: p.headRefOid } : {}),
        ...(typeof p.url === "string" ? { url: p.url } : {}),
        ...(typeof p.title === "string" ? { title: p.title } : {}),
        ...(author ? { author } : {}),
        ...(typeof p.isDraft === "boolean" ? { draft: p.isDraft } : {}),
        ...(updated ? { updated } : {}),
        ...(doneAt ? { doneAt } : {}),
      },
    ];
  });
}

/** JSON lines (`gh api --paginate --jq '.x[] | {…}'`) → objects; broken lines are skipped */
export function parseLines<T>(out: string): T[] {
  return out.split("\n").flatMap((l) => {
    if (!l.trim()) return [];
    try {
      return [JSON.parse(l) as T];
    } catch {
      return [];
    }
  });
}

const short = (path: string) => path.replace(homedir(), "~");

/**
 * A remote branch is aufräumbar when its work is done – its PR merged or closed (and the branch still at that PR's
 * head) or it is contained in the default branch – no PR of it is open, it is not protected, no worktree here has it
 * checked out, and its last commit is older than a day. `why` names the first reason it isn't.
 */
export function remoteVerdict(
  b: { name: string; sha: string; date: number; merged: boolean; checkedOut?: string },
  prs: PrInfo[],
  ctx: { defaultBranch?: string; protected?: ReadonlySet<string>; now: number },
): { tidy: boolean; why: string | null; protected: boolean } {
  if (isProtected(b.name, ctx.defaultBranch, ctx.protected))
    return { tidy: false, why: "Geschützter Branch", protected: true };
  const no = (why: string) => ({ tidy: false, why, protected: false });
  const open = prs.find((p) => p.state === "open");
  if (open) return no(`PR #${open.n} ist offen`);
  if (b.checkedOut) return no(`Ausgecheckt in ${short(b.checkedOut)}`);
  const pr = prs[0];
  const prDone = !!pr && (!pr.head || pr.head === b.sha);
  if (!b.merged && !prDone)
    return no(pr ? `Neue Commits nach PR #${pr.n}` : "Nicht gemergt, kein PR");
  if (ctx.now - b.date < DAY) return no("Letzter Commit vor weniger als einem Tag");
  return { tidy: true, why: null, protected: false };
}

/** A local branch is aufräumbar when it is merged into the default branch or its upstream is gone, and nothing has
 *  it checked out. Unmerged it needs `git branch -D` (a second confirmation), checked out or protected never goes. */
export function localVerdict(
  b: { name: string; gone: boolean; merged: boolean; checkedOut?: string },
  ctx: { defaultBranch?: string; protected?: ReadonlySet<string> },
): { tidy: boolean; why: string | null; protected: boolean } {
  if (isProtected(b.name, ctx.defaultBranch, ctx.protected))
    return { tidy: false, why: "Geschützter Branch", protected: true };
  if (b.checkedOut)
    return { tidy: false, why: `Ausgecheckt in ${short(b.checkedOut)}`, protected: false };
  if (b.merged || b.gone) return { tidy: true, why: null, protected: false };
  return { tidy: false, why: "Nicht gemergt", protected: false };
}

/** why a delete is refused now – `hard`: not even with force */
export function refusal(
  kind: Kind,
  item:
    | {
        tidy: boolean;
        why: string | null;
        protected?: boolean;
        merged?: boolean;
        checkedOut?: string;
      }
    | undefined,
  force: boolean,
): { why: string; hard: boolean } | null {
  if (!item) return { why: "Nicht mehr in der Liste – neu prüfen.", hard: true };
  if (kind === "remote" || kind === "local") {
    if (item.protected) return { why: "Geschützter Branch – wird nie gelöscht.", hard: true };
    if (kind === "local" && item.checkedOut)
      return { why: `${item.why} – erst dort einen anderen Branch auschecken.`, hard: true };
    // a local branch without its commits in the default branch goes only with -D
    if (kind === "local" && !item.merged && !force)
      return {
        why: "Nicht gemergt – nur mit „git branch -D“ nach zweiter Bestätigung.",
        hard: false,
      };
    if (kind === "remote" && !item.tidy && !force)
      return {
        why: `${item.why ?? "Nicht aufräumbar"} – nur nach zweiter Bestätigung.`,
        hard: false,
      };
  }
  return null;
}

/** an Actions cache GitHub keeps for a PR that is no longer open, or one unused for days */
export function cacheTidy(
  c: { ref: string; used: number },
  prs: Map<number, PrInfo>,
  now: number,
): boolean {
  const n = Number(c.ref.match(/^refs\/pull\/(\d+)\//)?.[1]);
  if (n && prs.get(n) && prs.get(n)?.state !== "open") return true;
  return now - c.used > OLD_CACHE_MS;
}

/** an artifact older than a week, or of a branch whose work is done (its PR merged/closed, the branch gone) */
export function artifactTidy(
  a: { created: number; branch?: string },
  ctx: { done: (branch: string) => boolean; now: number },
): boolean {
  return ctx.now - a.created > OLD_ARTIFACT_MS || (!!a.branch && ctx.done(a.branch));
}

// ── scanning one repo ──────────────────────────────────────────────────────────────────────────────

export interface ScanDeps {
  git: (cwd: string, ...args: string[]) => Promise<{ ok: boolean; out: string; err: string }>;
  /** null: gh is not installed */
  gh: ((...args: string[]) => Promise<{ ok: boolean; out: string; err: string }>) | null;
  now: number;
  /** `git fetch --prune` first (the scan; a repo rescanned after a job skips it) */
  fetch?: boolean;
}

const CACHE_JQ =
  ".actions_caches[] | {id, key, ref, size: .size_in_bytes, created: .created_at, used: .last_accessed_at}";
const ARTIFACT_JQ =
  ".artifacts[] | {id, name, size: .size_in_bytes, expired, created: .created_at, expires: .expires_at, branch: .workflow_run.head_branch}";
const PR_FIELDS =
  "number,state,headRefName,headRefOid,url,mergedAt,closedAt,updatedAt,isDraft,title,author";

const firstLine = (r: { out: string; err: string }) =>
  tail(`${r.err}\n${r.out}`, 3) || "unbekannter Fehler";

export async function scanRepo(
  repo: { root: string; name: string; slug?: string; defaultRef?: string; hasOrigin: boolean },
  deps: ScanDeps,
): Promise<GitRepo> {
  const { git, gh, now } = deps;
  const out: GitRepo = {
    root: repo.root,
    name: repo.name,
    ...(repo.slug ? { slug: repo.slug } : {}),
    ...(repo.defaultRef
      ? { defaultRef: repo.defaultRef, defaultBranch: repo.defaultRef.replace(/^origin\//, "") }
      : {}),
    at: now,
    remote: [],
    local: [],
    stashes: [],
    stalePrs: [],
  };
  if (repo.hasOrigin && deps.fetch !== false) {
    const f = await git(repo.root, "fetch", "--prune", "--quiet", "origin");
    if (!f.ok) out.fetchError = firstLine(f);
  }

  // GitHub: PRs, protected branches, Actions – each on its own, a failure only costs its part
  const ghCall = async (...args: string[]) => {
    if (!gh) return null;
    const r = await gh(...args);
    if (!r.ok) out.ghError ??= firstLine(r);
    return r.ok ? r.out : null;
  };
  const slug = repo.slug;
  if (slug && !gh) out.ghError = "gh ist nicht installiert – ohne PR-Status und Actions";
  const [prJson, protJson, cacheJson, artJson] = slug
    ? await Promise.all([
        ghCall(
          "pr",
          "list",
          "--repo",
          slug,
          "--state",
          "all",
          "--limit",
          "1000",
          "--json",
          PR_FIELDS,
        ),
        ghCall(
          "api",
          "--paginate",
          `repos/${slug}/branches?protected=true&per_page=100`,
          "--jq",
          ".[].name",
        ),
        ghCall("api", "--paginate", `repos/${slug}/actions/caches?per_page=100`, "--jq", CACHE_JQ),
        ghCall(
          "api",
          "--paginate",
          `repos/${slug}/actions/artifacts?per_page=100`,
          "--jq",
          ARTIFACT_JQ,
        ),
      ])
    : [null, null, null, null];
  const prs = prJson ? parsePrs(prJson) : [];
  const prsOf = new Map<string, PrInfo[]>();
  for (const p of prs) prsOf.set(p.branch, [...(prsOf.get(p.branch) ?? []), p]);
  const prot = new Set(
    (protJson ?? "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const [wt, remoteRefs, localRefs, mergedRefs, stashes, objects] = await Promise.all([
    git(repo.root, "worktree", "list", "--porcelain"),
    git(repo.root, "for-each-ref", `--format=${REF_FORMAT}`, "refs/remotes/origin"),
    git(repo.root, "for-each-ref", `--format=${REF_FORMAT}`, "refs/heads"),
    repo.defaultRef
      ? git(
          repo.root,
          "for-each-ref",
          `--merged=${repo.defaultRef}`,
          "--format=%(refname)",
          "refs/remotes/origin",
          "refs/heads",
        )
      : Promise.resolve({ ok: false, out: "", err: "" }),
    git(repo.root, "stash", "list", `--format=${STASH_FORMAT}`),
    git(repo.root, "count-objects", "-v"),
  ]);
  const merged = new Set(mergedRefs.ok ? mergedRefs.out.split("\n").filter(Boolean) : []);
  // a branch checked out by a worktree of this repo (all of them share its refs), and its upstream
  const checkedOut = new Map<string, string>();
  for (const e of wt.ok ? parsePorcelain(wt.out) : [])
    if (e.branch && !e.bare) checkedOut.set(e.branch, e.path);
  const locals = parseRefs(localRefs.out);
  const remoteCheckedOut = new Map<string, string>();
  for (const l of locals) {
    const name = l.ref.replace(/^refs\/heads\//, "");
    const at = checkedOut.get(name);
    if (!at) continue;
    remoteCheckedOut.set(name, at);
    if (l.upstream.startsWith("origin/")) remoteCheckedOut.set(l.upstream.slice(7), at);
  }
  const ctx = { defaultBranch: out.defaultBranch, protected: prot, now };

  out.remote = parseRefs(remoteRefs.out)
    .map((r) => {
      const name = r.ref.replace(/^refs\/remotes\/origin\//, "");
      const own = prsOf.get(name) ?? [];
      const b = {
        name,
        sha: r.sha,
        date: r.date,
        author: r.author,
        subject: r.subject,
        merged: merged.has(r.ref),
        ...(remoteCheckedOut.get(name) ? { checkedOut: remoteCheckedOut.get(name) } : {}),
      };
      const pr = own[0];
      return {
        ...b,
        ...(pr
          ? {
              pr: {
                n: pr.n,
                state: pr.state,
                ...(pr.url ? { url: pr.url } : {}),
                ...(pr.doneAt ? { doneAt: pr.doneAt } : {}),
              },
            }
          : {}),
        ...remoteVerdict(b, own, ctx),
      };
    })
    .sort((a, b) => b.date - a.date);

  out.local = locals
    .map((r) => {
      const name = r.ref.replace(/^refs\/heads\//, "");
      const b = {
        name,
        sha: r.sha,
        date: r.date,
        subject: r.subject,
        ...(r.upstream ? { upstream: r.upstream } : {}),
        gone: r.track === "[gone]",
        merged: merged.has(r.ref),
        ...(checkedOut.get(name) ? { checkedOut: checkedOut.get(name) } : {}),
      };
      return { ...b, ...localVerdict(b, ctx) };
    })
    .sort((a, b) => b.date - a.date);

  out.stashes = stashes.ok ? parseStashes(stashes.out, now) : [];
  if (objects.ok) {
    const o = parseCountObjects(objects.out);
    out.objects = { ...o, tidy: objectsTidy(o) };
  }

  const byNumber = new Map(prs.map((p) => [p.n, p]));
  const remoteNames = new Set(out.remote.map((r) => r.name));
  const done = (branch: string) => {
    const p = prsOf.get(branch)?.[0];
    if (p) return p.state !== "open";
    // a branch origin no longer has (its PR may be older than the list)
    return repo.hasOrigin && !remoteNames.has(branch) && branch !== out.defaultBranch;
  };
  if (cacheJson !== null || artJson !== null) {
    type RawCache = {
      id: number;
      key: string;
      ref: string;
      size: number;
      created: string;
      used: string;
    };
    type RawArt = {
      id: number;
      name: string;
      size: number;
      expired: boolean;
      created: string;
      expires: string;
      branch?: string | null;
    };
    const arts = parseLines<RawArt>(artJson ?? "");
    out.actions = {
      caches: parseLines<RawCache>(cacheJson ?? "").map((c) => {
        const x = {
          id: c.id,
          key: c.key,
          ref: c.ref,
          size: c.size,
          created: ms(c.created) ?? 0,
          used: ms(c.used) ?? 0,
        };
        return { ...x, tidy: cacheTidy(x, byNumber, now) };
      }),
      // expired ones GitHub has already freed: counted, not listed
      artifacts: arts
        .filter((a) => !a.expired)
        .map((a) => {
          const x = {
            id: a.id,
            name: a.name,
            size: a.size,
            created: ms(a.created) ?? 0,
            expires: ms(a.expires) ?? 0,
            ...(a.branch ? { branch: a.branch } : {}),
          };
          return { ...x, tidy: artifactTidy(x, { done, now }) };
        }),
      expired: arts.filter((a) => a.expired).length,
    };
  }

  out.stalePrs = prs
    .filter((p) => p.state === "open" && now - (p.updated ?? now) > STALE_PR_MS)
    .map((p) => ({
      n: p.n,
      title: p.title ?? "",
      ...(p.url ? { url: p.url } : {}),
      ...(p.author ? { author: p.author } : {}),
      branch: p.branch,
      draft: !!p.draft,
      updated: p.updated ?? 0,
    }))
    .sort((a, b) => a.updated - b.updated);
  return out;
}

// ── files ──────────────────────────────────────────────────────────────────────────────────────────

interface ScanFile {
  version: number;
  host: string;
  at: number;
  repos: GitRepo[];
}

interface GcResult {
  before: number;
  after: number;
  at: number;
}

/** an Actions job's ids: what is left to delete, and how far it got */
interface IdList {
  ids: number[];
  total: number;
  done: number;
}

const VERSION = 1;
/** a scan older than this is redone in the background when the app asks */
const TTL = 15 * 60_000;
const JOB_MS = 20 * 60_000;
const dir = () => join(hollrStateDir(), "gitclean");
const scanFile = () => join(dir(), "scan.json");
const progressFile = () => join(dir(), "progress.json");
const claimFile = () => join(dir(), "refresh.claim");
const gcFile = () => join(dir(), "gc.json");
const listFile = (key: string) =>
  join(dir(), "lists", `${createHash("sha1").update(key).digest("hex").slice(0, 16)}.json`);

function readScan(): ScanFile | null {
  const s = readJson<ScanFile>(scanFile());
  return s?.version === VERSION ? s : null;
}

function mtimeOf(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

/** no prompt anybody would see: ssh in batch mode, git and gh never ask */
function env(): Record<string, string | undefined> {
  return { ...jobEnv(), GIT_SSH_COMMAND: Bun.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes" };
}

const git = (cwd: string, ...args: string[]) =>
  run(["git", "-C", cwd, ...args], {
    timeoutMs: 120_000,
    env: { ...env(), GIT_OPTIONAL_LOCKS: "0" },
  });

function ghRunner(): ScanDeps["gh"] {
  const exe = Bun.which("gh", { PATH: env().PATH ?? "" });
  return exe
    ? (...args: string[]) => run([exe, ...args], { timeoutMs: 120_000, env: env() })
    : null;
}

/** The repos this machine knows – those of „Worktrees“ (worktrees.ts): open spaces, project folders, tool folders. */
async function knownRepos(exec: Exec) {
  const spaces = await herdrSpaces(exec).catch(() => [] as Space[]);
  const found = discover(spaces.map((s) => s.root));
  const repos = new Map<
    string,
    { root: string; name: string; slug?: string; defaultRef?: string; hasOrigin: boolean }
  >();
  await pool([...found.commons], 6, async (common) => {
    const listed = await run(["git", `--git-dir=${common}`, "worktree", "list", "--porcelain"], {
      timeoutMs: 30_000,
    });
    const main = listed.ok ? parsePorcelain(listed.out)[0] : undefined;
    if (!main) return;
    const root = main.bare ? common : main.path;
    if (!existsSync(root)) return;
    const url = await run(["git", `--git-dir=${common}`, "remote", "get-url", "origin"], {
      timeoutMs: 30_000,
    });
    const slug = url.ok ? githubSlug(url.out) : undefined;
    repos.set(root, {
      root,
      name: basename(root.replace(/\/\.git$/, "")),
      ...(slug ? { slug } : {}),
      defaultRef: await defaultRefOf(common),
      hasOrigin: url.ok,
    });
  });
  return [...repos.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Scans the repos (all, or `only` after jobs) one by one, writing as it goes; runs detached. */
export async function refresh(
  opts: { only?: string[]; exec?: Exec; now?: number } = {},
): Promise<void> {
  const now = opts.now ?? Date.now();
  try {
    let repos = await knownRepos(opts.exec ?? execHerdr);
    if (opts.only) repos = repos.filter((r) => opts.only?.includes(r.root));
    const last = readScan();
    if (!opts.only)
      // repos no longer found go; the others keep their last result until rescanned
      writeJson(scanFile(), {
        version: VERSION,
        host: hostname(),
        at: last?.at ?? 0,
        repos: (last?.repos ?? []).filter((r) => repos.some((x) => x.root === r.root)),
      });
    const gh = ghRunner();
    let done = 0;
    writeJson(progressFile(), { done, total: repos.length, startedAt: now });
    await pool(repos, 4, async (r) => {
      const scanned = await scanRepo(r, { git, gh, now: Date.now(), fetch: !opts.only });
      // the file is read again for every repo: a job's rescan may have written meanwhile
      const cur = readScan() ?? { version: VERSION, host: hostname(), at: 0, repos: [] };
      const list = cur.repos.filter((x) => x.root !== r.root);
      list.push(scanned);
      list.sort((a, b) => a.name.localeCompare(b.name) || a.root.localeCompare(b.root));
      writeJson(scanFile(), { ...cur, repos: list });
      writeJson(progressFile(), {
        done: ++done,
        total: repos.length,
        startedAt: now,
        repo: r.name,
      });
    });
    if (!opts.only) {
      const cur = readScan();
      if (cur) writeJson(scanFile(), { ...cur, at: now });
    }
  } finally {
    if (!opts.only) rmSync(claimFile(), { force: true });
  }
}

function kick(cli: string[], force: boolean, now: number, spawn: Spawn): void {
  const last = readScan();
  if (!force && last?.at && now - last.at < TTL) return;
  if (!cli.length || !claim(claimFile(), JOB_MS, now)) return;
  writeJson(progressFile(), { done: 0, total: 0, startedAt: now });
  const req = join(dir(), "refresh-request.json");
  writeFileSync(req, `${JSON.stringify({ op: "refresh" })}\n`);
  spawn([...cli, "gate"], {
    env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "gitclean", BUN_BE_BUN: undefined },
    stdin: req,
  });
}

// ── jobs ───────────────────────────────────────────────────────────────────────────────────────────

const keyOf = (kind: Kind, repo: string, name: string) => `${kind}|${repo}|${name}`;
/** A job's key read back: what `retry` / `dismiss` take for it. */
export function parseKey(key: string): { kind: Kind; repo: string; name: string } {
  const [kind, repo, ...rest] = key.split("|");
  return { kind: kind as Kind, repo: repo ?? "", name: rest.join("|") };
}

const repoOf = (root: string) => readScan()?.repos.find((r) => r.root === root);

type Item = {
  tidy: boolean;
  why: string | null;
  protected?: boolean;
  merged?: boolean;
  checkedOut?: string;
  sha?: string;
};

function itemOf(repo: GitRepo | undefined, kind: Kind, name: string): Item | undefined {
  if (!repo) return undefined;
  switch (kind) {
    case "remote":
      return repo.remote.find((b) => b.name === name);
    case "local":
      return repo.local.find((b) => b.name === name);
    case "stash": {
      const s = repo.stashes.find((x) => x.sha === name);
      return s ? { ...s, why: null } : undefined;
    }
    case "gc":
      return repo.objects ? { tidy: repo.objects.tidy, why: null } : { tidy: false, why: null };
    case "artifacts":
    case "caches":
      return repo.actions ? { tidy: true, why: null } : undefined;
  }
}

function labelOf(kind: Kind, repo: GitRepo | undefined, name: string): string {
  const r = repo?.name ?? "?";
  switch (kind) {
    case "remote":
      return `${r}: git push origin --delete ${name}`;
    case "local":
      return `${r}: git branch -d ${name}`;
    case "stash":
      return `${r}: git stash drop ${repo?.stashes.find((s) => s.sha === name)?.ref ?? name.slice(0, 8)}`;
    case "gc":
      return `${r}: git maintenance run --task=gc`;
    case "artifacts":
    case "caches":
      return `${r}: ${kind === "artifacts" ? "Artifacts" : "Actions-Caches"} löschen (gh api -X DELETE)`;
  }
}

/** repos a job changed: rescanned (without fetch) once the queue is empty */
const touched = new Set<string>();

async function runJob(job: CleanJob): Promise<void> {
  const { kind, repo: root, name } = parseKey(job.key);
  const repo = repoOf(root);
  if (!repo || !existsSync(root)) throw new Error("Repo nicht mehr gefunden – neu prüfen.");
  const force = !!job.opts?.force;
  const item = itemOf(repo, kind, name);
  const why = refusal(kind, item, force);
  if (why) throw new Error(why.why);
  touched.add(root);
  const fail = (what: string, r: { out: string; err: string }) => {
    throw new Error(`${what}: ${tail(`${r.out}\n${r.err}`)}`);
  };
  const checkedOutNow = async (branch: string) => {
    const wt = await git(root, "worktree", "list", "--porcelain");
    return parsePorcelain(wt.out).find((e) => e.branch === branch)?.path;
  };

  switch (kind) {
    case "remote": {
      // checked again: a protected name never, and only while origin still has what the confirmation showed
      if (isProtected(name, repo.defaultBranch))
        throw new Error("Geschützter Branch – wird nie gelöscht.");
      const sha = repo.remote.find((b) => b.name === name)?.sha ?? "";
      const r = await git(
        root,
        "push",
        `--force-with-lease=refs/heads/${name}:${sha}`,
        "origin",
        "--delete",
        name,
      );
      if (r.ok) return;
      const text = `${r.out}\n${r.err}`;
      if (/remote ref does not exist|unable to delete .*: remote ref does not exist/.test(text)) {
        // gone already (deleted on GitHub, by a merge): only the local tracking ref remains
        await git(root, "update-ref", "-d", `refs/remotes/origin/${name}`);
        return;
      }
      if (/stale info|rejected/.test(text))
        throw new Error(`Der Branch hat sich auf GitHub geändert – neu prüfen.\n${tail(text)}`);
      return fail(`git push origin --delete ${name}`, r);
    }
    case "local": {
      const at = await checkedOutNow(name);
      if (at)
        throw new Error(`Ausgecheckt in ${short(at)} – erst dort einen anderen Branch auschecken.`);
      // `-d` asks git whether HEAD (wherever it is) has it; the rule is the default branch, so check that ourselves
      if (!force) {
        const ok =
          repo.defaultRef &&
          (await git(root, "merge-base", "--is-ancestor", `refs/heads/${name}`, repo.defaultRef))
            .ok;
        if (!ok)
          throw new Error(
            "Nicht (mehr) gemergt – nur mit „git branch -D“ nach zweiter Bestätigung.",
          );
      }
      const r = await git(root, "branch", "-D", name);
      if (!r.ok) fail(`git branch ${force ? "-D" : "-d"} ${name}`, r);
      return;
    }
    case "stash": {
      const list = await git(root, "stash", "list", "--format=%H");
      const i = list.out.split("\n").indexOf(name);
      if (i < 0) return; // dropped elsewhere already
      const r = await git(root, "stash", "drop", `stash@{${i}}`);
      if (!r.ok) fail("git stash drop", r);
      return;
    }
    case "gc": {
      const size = async () => parseCountObjects((await git(root, "count-objects", "-v")).out).size;
      const before = await size();
      let r = await run(["git", "-C", root, "maintenance", "run", "--task=gc"], {
        timeoutMs: 45 * 60_000,
        env: env(),
      });
      if (!r.ok && /unknown|usage/.test(r.err))
        r = await run(["git", "-C", root, "gc"], { timeoutMs: 45 * 60_000, env: env() });
      if (!r.ok) fail("git gc", r);
      const results = readJson<Record<string, GcResult>>(gcFile()) ?? {};
      results[root] = { before, after: await size(), at: Date.now() };
      writeJson(gcFile(), results);
      return;
    }
    case "artifacts":
    case "caches": {
      const gh = ghRunner();
      if (!gh || !repo.slug)
        throw new Error("gh ist nicht installiert oder das Repo liegt nicht auf GitHub.");
      const file = listFile(job.key);
      const list = readJson<IdList>(file);
      if (!list?.ids.length) return;
      const failed: number[] = [];
      let first = "";
      let done = 0;
      await pool(list.ids, 4, async (id) => {
        const r = await gh("api", "-X", "DELETE", `repos/${repo.slug}/actions/${kind}/${id}`);
        // gone already (expired, evicted): fine
        if (!r.ok && !/Not Found|HTTP 404/.test(`${r.out}\n${r.err}`)) {
          failed.push(id);
          first ||= tail(`${r.out}\n${r.err}`, 3);
        }
        if (++done % 10 === 0) writeJson(file, { ...list, done });
      });
      // a retry goes on with what failed
      writeJson(file, { ids: failed, total: list.total, done });
      if (failed.length)
        throw new Error(`${failed.length} von ${list.ids.length} nicht gelöscht: ${first}`);
      rmSync(file, { force: true });
      return;
    }
  }
}

const jobs = new JobQueue("gitclean", runJob);

/** The delete jobs as the apps see them (a job whose worker died has failed); queued ones get a worker. */
export const liveJobs = (now: number, cli: string[], spawn: Spawn): CleanJob[] =>
  jobs.live(now, cli, spawn);

/** Checks a delete now (a refusal throws at once) and queues it. Actions artifacts/caches go as one job per repo
 *  with their ids (`ids`; a retry takes the ones that failed). */
function queue(
  kind: Kind,
  root: string,
  name: string,
  force: boolean,
  now: number,
  ids?: number[],
): CleanJob {
  if (!KINDS.includes(kind)) throw new Error("unbekannte Art");
  const repo = repoOf(root);
  const why = refusal(kind, itemOf(repo, kind, name), force);
  if (why) throw new Error(why.why);
  const key = keyOf(kind, root, name);
  let label = labelOf(kind, repo, name);
  if (kind === "artifacts" || kind === "caches") {
    const old = jobs.get(key);
    if (old && old.phase !== "failed") return old;
    const known = new Set(
      (kind === "artifacts" ? repo?.actions?.artifacts : repo?.actions?.caches)?.map((x) => x.id),
    );
    const list = ids
      ? ids.filter((id) => known.has(id))
      : (readJson<IdList>(listFile(key))?.ids ?? []);
    if (!list.length) throw new Error("Nichts mehr zu löschen – neu prüfen.");
    writeJson(listFile(key), { ids: list, total: list.length, done: 0 });
    label = `${repo?.name ?? "?"}: ${list.length} ${kind === "artifacts" ? "Artifacts" : "Actions-Caches"} löschen`;
  }
  log("gitclean", `eingereiht: ${label}${force ? " (bestätigt trotz Warnung)" : ""}`);
  return jobs.queue(key, label, now, force ? { force: true } : undefined);
}

/** Many of one kind at once (one confirmation): each checked and queued; a refused one fails on its row. */
function bulk(req: GitCleanRequest, now: number) {
  const kind = req.kind as Kind;
  const root = req.repo ?? "";
  const repo = repoOf(root);
  const queued: CleanJob[] = [];
  const refused: { name: string; why: string }[] = [];
  for (const name of req.names ?? []) {
    try {
      queued.push(queue(kind, root, name, !!req.force, now));
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      refused.push({ name, why });
      jobs.fail(keyOf(kind, root, name), labelOf(kind, repo, name), now, why);
    }
  }
  return { ok: true, queued: queued.length, refused };
}

// ── the view ───────────────────────────────────────────────────────────────────────────────────────

type JobView = { phase: CleanJob["phase"]; startedAt: number; error?: string };

function view(now: number, list: CleanJob[]) {
  const scan = readScan();
  const byKey = new Map(list.map((j) => [j.key, j]));
  const gc = readJson<Record<string, GcResult>>(gcFile()) ?? {};
  const jobOf = (kind: Kind, root: string, name: string): { job?: JobView } => {
    const j = byKey.get(keyOf(kind, root, name));
    return j
      ? { job: { phase: j.phase, startedAt: j.startedAt, ...(j.error ? { error: j.error } : {}) } }
      : {};
  };
  /** an Actions job with how far it got */
  const bulkOf = (kind: "artifacts" | "caches", root: string) => {
    const { job } = jobOf(kind, root, "");
    if (!job) return {};
    const l = readJson<IdList>(listFile(keyOf(kind, root, "")));
    return { [kind]: { ...job, done: l?.done ?? 0, total: l?.total ?? 0 } };
  };
  const scanning = now - mtimeOf(claimFile()) < JOB_MS;
  return {
    host: scan?.host ?? hostname(),
    at: scan?.at || null,
    scanning: scanning
      ? (readJson<{ done: number; total: number; repo?: string }>(progressFile()) ?? {
          done: 0,
          total: 0,
        })
      : null,
    repos: (scan?.repos ?? []).map((r) => ({
      ...r,
      remote: r.remote.map((b) => ({ ...b, ...jobOf("remote", r.root, b.name) })),
      local: r.local.map((b) => ({ ...b, ...jobOf("local", r.root, b.name) })),
      stashes: r.stashes.map((s) => ({ ...s, ...jobOf("stash", r.root, s.sha) })),
      ...(r.objects ? { objects: { ...r.objects, ...jobOf("gc", r.root, "") } } : {}),
      ...(gc[r.root] ? { gc: gc[r.root] } : {}),
      ...(r.actions
        ? {
            actions: {
              ...r.actions,
              jobs: { ...bulkOf("artifacts", r.root), ...bulkOf("caches", r.root) },
            },
          }
        : {}),
    })),
    jobs: list,
  };
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

export async function gitclean(
  req: GitCleanRequest,
  deps: { cli: string[]; now?: number; spawn?: Spawn; exec?: Exec },
): Promise<unknown> {
  const now = deps.now ?? Date.now();
  const spawn = deps.spawn ?? spawnDetached;
  const root = req.repo ?? "";
  const name = req.name ?? "";
  switch (req.op ?? "scan") {
    case "scan":
    case "rescan":
      kick(deps.cli, req.op === "rescan", now, spawn);
      return view(now, jobs.live(now, deps.cli, spawn));
    case "refresh":
      await refresh({ exec: deps.exec, now });
      return { ok: true };
    case "delete": {
      const job = queue(req.kind as Kind, root, name, !!req.force, now, req.ids);
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "bulk": {
      const res = bulk(req, now);
      jobs.kick(deps.cli, spawn);
      return res;
    }
    case "retry": {
      const key = keyOf(req.kind as Kind, root, name);
      const old = jobs.get(key);
      if (old?.phase !== "failed") throw new Error("Kein fehlgeschlagener Auftrag.");
      jobs.dismiss(key);
      // what the confirmation said yes to stays confirmed
      const job = queue(req.kind as Kind, root, name, !!old.opts?.force || !!req.force, now);
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "dismiss":
      jobs.dismiss(keyOf(req.kind as Kind, root, name));
      if (!jobs.get(keyOf(req.kind as Kind, root, name)))
        rmSync(listFile(keyOf(req.kind as Kind, root, name)), { force: true });
      return { ok: true };
    case "stash": {
      // the confirmation shows what dropping it throws away
      if (!repoOf(root)?.stashes.some((s) => s.sha === name))
        throw new Error("Nicht mehr in der Liste – neu prüfen.");
      const r = await git(root, "stash", "show", "--stat", "--include-untracked", name);
      if (!r.ok) throw new Error(tail(`${r.out}\n${r.err}`));
      return { stat: r.out.trimEnd() };
    }
    case "work":
      await jobs.work(async () => {
        const only = [...touched];
        touched.clear();
        if (only.length) await refresh({ only });
      });
      return { ok: true };
    default:
      throw new Error("unbekannte Aktion");
  }
}
