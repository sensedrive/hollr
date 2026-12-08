/**
 * „Build-Ordner entfernen“ (`hollr gate artifacts`): the folders a project recreates – dependencies (node_modules,
 * .venv/venv, vendor, Pods: back with the next install, a download) and build output (target, .next, dist, build,
 * DerivedData: back with the next build) – removed from a main checkout or worktree the Worktrees scan knows.
 *
 * Only those exact names, only folders the scan measured inside that checkout, each one checked right before it goes:
 * a real folder (no symlink) inside the checkout, git ignores it and tracks nothing in it, the manifest that recreates
 * it lies beside it (node_modules ↔ package.json, target ↔ Cargo.toml …), and no process works anywhere in the
 * checkout. A folder changed in the last 24 h (an install or build may be running) goes only after a second
 * confirmation (`force`). Removal runs as a background job per checkout (cleanupjobs); then the checkout is measured
 * again. Hollr deletes nothing else – no plain folders, no checkout.
 */
import { lstatSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, normalize, sep } from "node:path";
import { type CleanJob, JobQueue, type Spawn, tail } from "./cleanupjobs";
import { log } from "./log";
import { readCwds, readProcs } from "./procs";
import { run, spawnDetached } from "./sandcastle";
import { type ArtifactsJob, knownArtifacts, remeasure } from "./worktrees";

// ── the rules (pure, tested) ───────────────────────────────────────────────────────────────────────

export type ArtifactKind = "deps" | "build";

export interface ArtifactRule {
  kind: ArtifactKind;
  /** files beside it whose project recreates it (a name, or a pattern for `requirements-dev.txt`, `App.xcodeproj`) */
  manifests: (string | RegExp)[];
  /** how it comes back */
  back: string;
}

export const ARTIFACTS: Record<string, ArtifactRule> = {
  node_modules: { kind: "deps", manifests: ["package.json"], back: "bun/npm install" },
  ".venv": {
    kind: "deps",
    manifests: ["pyproject.toml", /^requirements.*\.txt$/, "setup.py", "Pipfile", "uv.lock"],
    back: "uv sync / pip install",
  },
  venv: {
    kind: "deps",
    manifests: ["pyproject.toml", /^requirements.*\.txt$/, "setup.py", "Pipfile", "uv.lock"],
    back: "uv sync / pip install",
  },
  vendor: {
    kind: "deps",
    manifests: ["composer.json", "Gemfile", "go.mod"],
    back: "composer install / bundle install / go mod vendor",
  },
  Pods: { kind: "deps", manifests: ["Podfile"], back: "pod install" },
  target: { kind: "build", manifests: ["Cargo.toml", "pom.xml", "build.sbt"], back: "cargo build" },
  ".next": { kind: "build", manifests: ["package.json"], back: "next build" },
  dist: {
    kind: "build",
    manifests: ["package.json", "pyproject.toml", "setup.py"],
    back: "dem nächsten Build",
  },
  build: {
    kind: "build",
    manifests: [
      "package.json",
      "build.gradle",
      "build.gradle.kts",
      "CMakeLists.txt",
      "pubspec.yaml",
      "pyproject.toml",
      "setup.py",
    ],
    back: "dem nächsten Build",
  },
  DerivedData: {
    kind: "build",
    manifests: [/\.xcodeproj$/, /\.xcworkspace$/, "Package.swift", "project.yml"],
    back: "Xcode",
  },
};

/** a folder changed this recently may be in the middle of an install or build */
export const RECENT_MS = 24 * 3600_000;

/** The rule for a folder given relative to its checkout, or null: a clean relative path whose last part is one of the
 *  names, not inside another such folder (that one goes whole). */
export function artifactOf(rel: string): (ArtifactRule & { name: string }) | null {
  if (!rel || isAbsolute(rel) || normalize(rel) !== rel || rel.split(sep).includes(".."))
    return null;
  const parts = rel.split(sep);
  const name = parts[parts.length - 1] ?? "";
  const rule = Object.hasOwn(ARTIFACTS, name) ? ARTIFACTS[name] : undefined;
  if (!rule || parts.slice(0, -1).some((p) => Object.hasOwn(ARTIFACTS, p))) return null;
  return { ...rule, name };
}

/** The manifest beside the folder that recreates it, or null. */
export function manifestFor(name: string, siblings: string[]): string | null {
  const rule = Object.hasOwn(ARTIFACTS, name) ? ARTIFACTS[name] : undefined;
  if (!rule) return null;
  for (const m of rule.manifests) {
    const hit = siblings.find((s) => (typeof m === "string" ? s === m : m.test(s)));
    if (hit) return hit;
  }
  return null;
}

/** A process working in a checkout, as found */
export interface ProcIn {
  pid: number;
  name: string;
  /** its command line: an agent CLI may run as `node …/claude-code/cli.js` */
  args?: string;
}

/** Processes whose working folder is the checkout or inside it. */
export function processesIn(root: string, procs: (ProcIn & { cwd: string })[]): ProcIn[] {
  const top = root.replace(/\/+$/, "");
  return procs
    .filter((p) => p.cwd === top || p.cwd.startsWith(`${top}/`))
    .map(({ pid, name, args }) => ({ pid, name, ...(args ? { args } : {}) }));
}

/** shell: an interactive shell or a terminal multiplexer; agent: an agent CLI – both only sit in the folder, they
 *  don't write node_modules & Co., so they don't block (they're named as „offen“). Anything else (node, bun, esbuild,
 *  turbo, vite, cargo, python, docker compose, gradle …) may be building or installing right there: it blocks. */
export type ProcRole = "shell" | "agent" | "blocking";

const SHELLS: Record<string, true> = {
  zsh: true,
  bash: true,
  fish: true,
  sh: true,
  dash: true,
  ksh: true,
  tcsh: true,
  csh: true,
  nu: true,
};
const MULTIPLEXERS: Record<string, true> = { herdr: true, tmux: true, screen: true, zellij: true };
const AGENTS: Record<string, true> = {
  omp: true,
  claude: true,
  codex: true,
  "cursor-agent": true,
  gemini: true,
};
const RUNTIMES: Record<string, true> = { node: true, bun: true, deno: true };
/** an agent CLI's script when it runs through its runtime: `…/bin/claude`, `…/@anthropic-ai/claude-code/cli.js` */
const AGENT_SCRIPT =
  /(?:^|\/)(?:omp|claude|claude-code|codex|cursor-agent|gemini|gemini-cli)(?:\/|\.[cm]?[jt]s$|$)/;

/** The process's name as ps shows it: `-zsh` (a login shell), `/bin/zsh`, `zsh`. */
const bare = (name: string) => (name.split("/").pop() ?? name).replace(/^-/, "").toLowerCase();

export function procRole(name: string, args = ""): ProcRole {
  const n = bare(name);
  if (Object.hasOwn(SHELLS, n) || Object.hasOwn(MULTIPLEXERS, n)) return "shell";
  if (Object.hasOwn(AGENTS, n)) return "agent";
  if (Object.hasOwn(RUNTIMES, n)) {
    // the first argument that isn't an option: the script the runtime runs
    const script =
      args
        .split(/\s+/)
        .slice(1)
        .find((a) => a && !a.startsWith("-")) ?? "";
    if (AGENT_SCRIPT.test(script)) return "agent";
  }
  return "blocking";
}

/** What is open in the checkout without blocking: „2 Shells, herdr, omp ×2“; null when nothing. */
export function openSummary(procs: ProcIn[]): string | null {
  const open = procs.filter((p) => procRole(p.name, p.args) !== "blocking");
  if (!open.length) return null;
  const shells = open.filter((p) => Object.hasOwn(SHELLS, bare(p.name))).length;
  const rest = groupProcs(
    open
      .filter((p) => !Object.hasOwn(SHELLS, bare(p.name)))
      .map((p) => ({ ...p, name: agentName(p) })),
  );
  return [
    shells ? (shells === 1 ? "1 Shell" : `${shells} Shells`) : "",
    ...rest.map((g) => (g.count > 1 ? `${g.name} ×${g.count}` : g.name)),
  ]
    .filter(Boolean)
    .join(", ");
}

/** an agent by its own name (`claude`, not the `node` it runs in) */
function agentName(p: ProcIn): string {
  const n = bare(p.name);
  if (!Object.hasOwn(RUNTIMES, n)) return n;
  const script =
    (p.args ?? "")
      .split(/\s+/)
      .slice(1)
      .find((a) => a && !a.startsWith("-")) ?? "";
  return (
    script
      .match(AGENT_SCRIPT)?.[0]
      .replace(/^\//, "")
      .replace(/[/.].*$/, "").replace(/-(code|cli)$/, "") ?? n
  );
}

/** What was found about one folder, right now. */
export interface FolderFacts {
  rel: string;
  /** exists as a directory, not a symlink */
  dir: boolean;
  symlink: boolean;
  /** stays inside the checkout once symlinks above it are resolved */
  inside: boolean;
  /** `git check-ignore` says yes */
  ignored: boolean;
  /** `git ls-files` lists something in it */
  tracked: boolean;
  manifest: string | null;
  /** ms: the newest change of the folder or what it directly holds */
  changedAt: number;
}

/** Why a folder can't go – `soft` ones only after a second confirmation (`force`) –, or null. */
export function folderRefusal(
  f: FolderFacts,
  now: number,
  force: boolean,
): { why: string; soft: boolean } | null {
  const a = artifactOf(f.rel);
  if (!a)
    return {
      why: "Kein bekannter Build-Ordner (node_modules, target, .next, dist, build, .venv, vendor, Pods, DerivedData).",
      soft: false,
    };
  if (f.symlink) return { why: "Ist ein Verweis (Symlink) – Hollr folgt ihm nicht.", soft: false };
  if (!f.dir) return { why: "Den Ordner gibt es nicht mehr.", soft: false };
  if (!f.inside) return { why: "Liegt nicht im Checkout.", soft: false };
  if (!f.ignored)
    return { why: "git ignoriert ihn nicht – er könnte Eigenes enthalten.", soft: false };
  if (f.tracked) return { why: "git verfolgt Dateien darin.", soft: false };
  if (!f.manifest) {
    const want = a.manifests
      .map((m) => (typeof m === "string" ? m : m.source.replace(/[\\^$]/g, "")))
      .join(" / ");
    return { why: `Kein ${want} daneben – nicht sicher, dass er wiederkommt.`, soft: false };
  }
  if (!force && now - f.changedAt < RECENT_MS)
    return {
      why: "In den letzten 24 Stunden geändert – läuft gerade ein Install oder Build?",
      soft: true,
    };
  return null;
}

/** The processes by name, the most first: `node ×110`. */
export function groupProcs(
  procs: { pid: number; name: string }[],
): { name: string; count: number }[] {
  const by = new Map<string, number>();
  for (const p of procs) by.set(p.name, (by.get(p.name) ?? 0) + 1);
  return [...by]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Why nothing in the checkout can go now, or null: a process that may be building or installing there (shells and
 *  agent CLIs don't count, see procRole). */
export function rootRefusal(all: ProcIn[]): string | null {
  const procs = all.filter((p) => procRole(p.name, p.args) === "blocking");
  if (!procs.length) return null;
  const groups = groupProcs(procs);
  const names = groups
    .slice(0, 4)
    .map((g) => (g.count > 1 ? `${g.name} ×${g.count}` : g.name))
    .join(", ");
  const n = procs.length === 1 ? "Ein Prozess arbeitet" : `${procs.length} Prozesse arbeiten`;
  return `${n} darin (${names}${groups.length > 4 ? " …" : ""}) – erst beenden.`;
}

// ── facts from the disk ────────────────────────────────────────────────────────────────────────────

function list(path: string): string[] {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

function newest(path: string): number {
  let at = 0;
  try {
    at = statSync(path).mtimeMs;
  } catch {
    return 0;
  }
  for (const n of list(path)) {
    try {
      at = Math.max(at, lstatSync(join(path, n)).mtimeMs);
    } catch {}
  }
  return at;
}

const GIT_ENV = { ...Bun.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };

async function factsOf(root: string, rel: string): Promise<FolderFacts> {
  const path = join(root, rel);
  let dir = false;
  let symlink = false;
  try {
    const st = lstatSync(path);
    symlink = st.isSymbolicLink();
    dir = st.isDirectory();
  } catch {}
  let inside = false;
  try {
    inside = realpathSync(path).startsWith(`${realpathSync(root)}/`);
  } catch {}
  const [ign, tracked] =
    dir && !symlink
      ? await Promise.all([
          run(["git", "-C", root, "check-ignore", "-q", "--", rel], { env: GIT_ENV }),
          run(["git", "-C", root, "ls-files", "--", rel], { env: GIT_ENV }),
        ])
      : [null, null];
  return {
    rel,
    dir,
    symlink,
    inside,
    ignored: !!ign?.ok,
    tracked: !!tracked?.out.trim(),
    manifest: manifestFor(basename(rel), list(dirname(path))),
    changedAt: dir ? newest(path) : 0,
  };
}

/** The user's processes working in the checkout (`ps` + their working folders, procs.ts). */
function procsIn(root: string): ProcIn[] {
  const me = userInfo().username;
  const own = readProcs().filter(
    (p) => p.user === me && p.pid !== process.pid && !p.stat.startsWith("Z"),
  );
  const cwds = readCwds(own.map((p) => p.pid));
  const byPid = new Map(own.map((p) => [p.pid, p]));
  return processesIn(
    root,
    [...cwds].map(([pid, cwd]) => {
      const p = byPid.get(pid);
      return {
        pid,
        cwd,
        name: (p && (basename(p.comm) || p.args.split(" ")[0])) || "?",
        args: p?.args ?? "",
      };
    }),
  );
}

// ── check, remove ──────────────────────────────────────────────────────────────────────────────────

export interface FolderCheck {
  path: string;
  name: string;
  kind: ArtifactKind;
  back: string;
  size: number;
  manifest: string | null;
  ignored: boolean;
  changedAt: number;
  refusal: string | null;
  /** only a second confirmation („trotzdem“) lets it go */
  soft: boolean;
}

export interface ArtifactsCheck {
  root: string;
  kind: "main" | "worktree";
  folders: FolderCheck[];
  /** the processes that block it (building, installing …), by name */
  procs: { name: string; count: number }[];
  /** shells, multiplexers and agent CLIs open in it – they don't block: „2 Shells, herdr, omp“ */
  open: string | null;
  /** why nothing can go now (a process works in it) */
  blocked: string | null;
}

/** Every build folder of the checkout as it is right now, with why each can't go. */
export async function check(root: string, now = Date.now()): Promise<ArtifactsCheck> {
  const known = knownArtifacts(root);
  if (!known)
    throw new Error("Hollr kennt diesen Ordner nicht als Repo oder Worktree – neu prüfen.");
  const procs = procsIn(root);
  const folders: FolderCheck[] = [];
  for (const d of known.dirs) {
    const a = artifactOf(d.path);
    if (!a) continue;
    const f = await factsOf(root, d.path);
    const r = folderRefusal(f, now, false);
    folders.push({
      path: d.path,
      name: a.name,
      kind: a.kind,
      back: a.back,
      size: d.size,
      manifest: f.manifest,
      ignored: f.ignored,
      changedAt: f.changedAt,
      refusal: r?.why ?? null,
      soft: !!r?.soft,
    });
  }
  return {
    root,
    kind: known.kind,
    folders,
    procs: groupProcs(procs.filter((p) => procRole(p.name, p.args) === "blocking")),
    open: openSummary(procs),
    blocked: rootRefusal(procs),
  };
}

/** Checks what the request names (refusals answer at once) and returns the folders that may go. */
async function validate(
  root: string,
  dirs: string[],
  force: boolean,
  now: number,
): Promise<string[]> {
  const known = knownArtifacts(root);
  if (!known)
    throw new Error("Hollr kennt diesen Ordner nicht als Repo oder Worktree – neu prüfen.");
  const blocked = rootRefusal(procsIn(root));
  if (blocked) throw new Error(blocked);
  const measured = new Set(known.dirs.map((d) => d.path));
  const want = [...new Set(dirs)];
  if (!want.length) throw new Error("Nichts ausgewählt.");
  for (const rel of want) {
    if (!measured.has(rel))
      throw new Error(`${rel}: nicht unter den gemessenen Build-Ordnern – neu prüfen.`);
    const r = folderRefusal(await factsOf(root, rel), now, force);
    if (r) throw new Error(`${rel}: ${r.why}`);
  }
  return want;
}

/** Runs one checkout's removal: each folder checked once more right before it goes (a process may have started,
 *  an install may have run since the confirmation). What can't go stays, with why. */
async function runJob(job: CleanJob): Promise<void> {
  const root = job.key.replace(/^artifacts:/, "");
  const force = !!job.opts?.force;
  const blocked = rootRefusal(procsIn(root));
  if (blocked) throw new Error(blocked);
  const failed: string[] = [];
  for (const rel of job.paths ?? []) {
    const f = await factsOf(root, rel);
    // gone meanwhile (an earlier attempt, by hand): what the job wanted
    if (!f.dir && !f.symlink) continue;
    const r = folderRefusal(f, Date.now(), force);
    if (r) {
      failed.push(`${rel}: ${r.why}`);
      continue;
    }
    try {
      rmSync(join(root, rel), { recursive: true });
      log("artifacts", `entfernt: ${join(root, rel)}`);
    } catch (err) {
      failed.push(`${rel}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  await remeasure(root).catch(() => {});
  if (failed.length) throw new Error(tail(failed.join("\n")));
}

const jobs = new JobQueue("artifacts", runJob);

/** The removal jobs as the apps see them (a job whose worker died has failed); queued ones get a worker. */
export const liveJobs = (now: number, cli: string[], spawn: Spawn): CleanJob[] =>
  jobs.live(now, cli, spawn);

/** What `retry` / `dismiss` take for a job's key: its checkout. */
export const jobRef = (key: string) => ({ root: key.replace(/^artifacts:/, "") });

/** The removals as the Worktrees view shows them, by checkout; queued ones get a worker. */
export function artifactsLive(now: number, cli: string[], spawn: Spawn): Map<string, ArtifactsJob> {
  return new Map(
    liveJobs(now, cli, spawn).map((j) => [
      jobRef(j.key).root,
      { phase: j.phase, startedAt: j.startedAt, ...(j.error ? { error: j.error } : {}) },
    ]),
  );
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

export interface ArtifactsRequest {
  op?: "check" | "remove" | "bulk" | "retry" | "dismiss" | "work";
  root?: string;
  /** remove: folders relative to `root` */
  dirs?: string[];
  /** remove: folders changed in the last 24 h too – only after the second confirmation */
  force?: boolean;
  /** bulk: several checkouts, never forced; a refused one fails on its row */
  items?: { root: string; dirs: string[] }[];
}

export async function artifacts(
  req: ArtifactsRequest,
  deps: { cli: string[]; now?: number; spawn?: Spawn },
): Promise<unknown> {
  const now = deps.now ?? Date.now();
  const spawn = deps.spawn ?? spawnDetached;
  const root = req.root ?? "";
  switch (req.op ?? "check") {
    case "check":
      return check(root, now);
    case "remove": {
      const dirs = await validate(root, req.dirs ?? [], !!req.force, now);
      const job = jobs.queue(
        `artifacts:${root}`,
        `Build-Ordner in ${root}`,
        now,
        req.force ? { force: true } : undefined,
        dirs,
      );
      log(
        "artifacts",
        `eingereiht: ${dirs.length} Ordner in ${root}${req.force ? " (trotzdem bestätigt)" : ""}`,
      );
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "bulk": {
      let queued = 0;
      let failed = 0;
      for (const it of req.items ?? []) {
        try {
          const dirs = await validate(it.root, it.dirs, false, now);
          jobs.queue(`artifacts:${it.root}`, `Build-Ordner in ${it.root}`, now, undefined, dirs);
          queued++;
        } catch (err) {
          jobs.fail(
            `artifacts:${it.root}`,
            `Build-Ordner in ${it.root}`,
            now,
            err instanceof Error ? err.message : String(err),
          );
          failed++;
        }
      }
      log("artifacts", `Build-Ordner eingereiht: ${queued}, abgelehnt: ${failed}`);
      jobs.kick(deps.cli, spawn);
      return { ok: true, queued, failed };
    }
    case "retry": {
      const old = jobs.get(`artifacts:${root}`);
      if (!old || old.phase !== "failed" || !old.paths?.length)
        throw new Error("Kein fehlgeschlagener Auftrag.");
      jobs.dismiss(old.key);
      // what is still there of the confirmed list (some may have gone before it failed)
      const left = old.paths.filter((rel) => {
        try {
          return lstatSync(join(root, rel)).isDirectory();
        } catch {
          return false;
        }
      });
      if (!left.length) return { ok: true };
      const dirs = await validate(root, left, !!old.opts?.force, now);
      const job = jobs.queue(old.key, old.label, now, old.opts, dirs);
      jobs.kick(deps.cli, spawn);
      return { ok: true, job };
    }
    case "dismiss":
      jobs.dismiss(`artifacts:${root}`);
      return { ok: true };
    case "work":
      await jobs.work();
      return { ok: true };
    default:
      throw new Error("unbekannte Aktion");
  }
}
