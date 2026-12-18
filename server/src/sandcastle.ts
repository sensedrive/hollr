/**
 * `hollr gate sandcastle`: Sandcastle runs on this machine for the Hollr board (plugins/sandcastle) – the
 * lul-workr projects checked out here, a status scan of loop processes and their logs, log tails, this
 * machine's queue (`<git-common-dir>/hollr-sandcastle/queue.json`) and the one-run-per-machine lock.
 *
 * Every open board polls `status` every few seconds, from every machine: it runs `ps` once, reads small files
 * and asks herdr for its agents. Everything slower (the project search under $HOME, PR lookups) comes from
 * caches in the state dir that detached children refresh, so a call never waits for them.
 */
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, hostname } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import {
  collectGrills,
  type Grill,
  grillLabel,
  grillPrompt,
  readGrillRecords,
  recordGrill,
  validateGrillRequest,
} from "./grills";
import { alive, JobQueue } from "./cleanupjobs";
import { type Flow, flowLive, flowPr, readFlows } from "./flows";
import { parseEntry } from "./sessionlog";
import { closePane } from "./close";
import { type Agent, type Exec, execHerdr, Herdr, newChat, promptWhenReady } from "./herdr";
import {
  checkModelChoice,
  fallbackOverlay,
  listModels,
  type ModelLimit,
  type ModelList,
  ompConfig,
  RUN_MODEL_RE,
  sessionModel,
} from "./models";
import { which } from "./tools";
import { satisfies } from "./semver";
import { loadSettings, type ModelRole } from "./settings";
import {
  inRunSpace,
  labelOrigin,
  loadSpaceState,
  recordTidy,
  type SpaceOrigin,
} from "./spaceorigins";
import { groupOf, herdrSpaces, manageSpace, type SpaceRequest, usageLimits } from "./spaces";
import { planTidy, type PrState, prKey, runStartLabel, type TidyPlan } from "./spacetidy";
import type { TrackCleanup } from "./trackclean";
import {
  autopilotTracks,
  haltReason,
  positiveInts,
  type Track,
  testChoice,
  trackFlow,
  trackLockName,
  tracksOf,
  validateTracks,
} from "./laufplan";
import { log } from "./log";

// ── types (the wire format, see the plugin's contract) ──────────────────────────────────────────────

export interface Project {
  /** owner/repo – the key the board uses */
  slug: string;
  name: string;
  root: string;
  gitCommonDir: string;
  defaultBranch: string;
  engine: string;
  /** workflow labels; ready/ciFailed/nogo are null when the project doesn't configure them */
  labels: {
    queue: string;
    story: string;
    grill: string | null;
    ready: string | null;
    ciFailed: string | null;
    nogo: string | null;
    /** further labels the project keeps on GitHub as workflow labels (`github.labels.workflow`) */
    workflow: string[];
  };
  jira: {
    baseUrl: string | null;
    projectKey: string | null;
    boardId: string | null;
    cloudId: string | null;
    /** JIRA status names of the lul-workr workflow steps */
    states: {
      selected: string | null;
      inProgress: string | null;
      testing: string | null;
      done: string | null;
    };
  };
  agents: { key: string; label: string; harness: string; model: string }[];
  defaults: { agent: string; parallel: number };
  /**
   * the loop knows the queue: a bundle project whose `lulWorkr` range the installed lul-workr satisfies, a forked
   * loop whose default branch has the queue mode (lul-workr-setup → Sandcastle nachziehen)
   */
  queueSupported: boolean;
  lulWorkr: LulWorkrFacts;
  /**
   * whether a run can put up a test server on workr: the `workr` keys /lul-deploy-workr runs with and its deploy
   * script; `reason` (German) says what is missing. Measured on every read.
   */
  testServer: { ok: boolean; reason: string | null };
  /**
   * the repo commits through hooks (active, or set up by the skill's repair: `.husky`, `.githooks`); false: the
   * run checks the commit format by hand (skill flag `--ohne-haken`). Measured on every read.
   */
  commitHooks: boolean;
  error?: string;
}

/** Where the project's loop comes from (lul-workr-init `engine/src/project.ts` `Mode`). */
export type LulWorkrMode = "bundle" | "forked" | "none";

export interface LulWorkrFacts {
  /** `lulWorkr` of `.lul-workr.json`: the version range of the bundle the project runs on */
  required: string | null;
  configVersion: number | null;
  mode: LulWorkrMode;
  /** this machine's lul-workr satisfies `required`; null without a range */
  satisfied: boolean | null;
}

export interface TicketFlags {
  /** test stack on workr */
  deploy: boolean;
  testnote: boolean;
  video: boolean;
}

/** What the run does after the PR, for tickets without their own flags: the skill's test-server choice. */
export type RunTest = "none" | "note" | "instructions" | "video";
export const RUN_TESTS: readonly RunTest[] = ["none", "note", "instructions", "video"];

export interface RunConfig {
  agent: string;
  provider: string | null;
  model: string | null;
  parallel: number;
  /** none: no test server; note: test server, only a note; instructions: + test note with test data; video: + video */
  test: RunTest;
  /** several stories in a fixed scope: one batch (one PR) or one run per story */
  split: "batch" | "single";
  /** branch the run builds on and targets with its PR; null = the project's default branch */
  branch: string | null;
}

/** `<state>/sandcastle/run.json`: the run started from the board – at most one per machine. */
export interface RunRecord {
  id: string;
  slug: string;
  project: string;
  root: string;
  pane: string;
  startedAt: string;
  config: RunConfig;
  /** the loop's working folder, from its `loop-start` event once it ran */
  cwd: string | null;
  endedAt: string | null;
  endReason: string | null;
  /** the model and thinking level the run's omp session started with; missing on locks from before */
  session?: RunSession;
}

/** A run session's model and level as it started (`sessionAgent`); null: omp's own default. */
export interface RunSession {
  model: string | null;
  level: string | null;
}

const runSessionOf = (s: SessionAgent): RunSession => ({
  model: s.model ?? null,
  level: s.level ?? null,
});

export type LogRole = "planner" | "merger" | "implementer" | "reviewer" | "other";

export interface LogFile {
  path: string;
  name: string;
  role: LogRole;
  issue: number | null;
  size: number;
  mtime: number;
  /** written less than 90 s ago */
  active: boolean;
}

export type Phase =
  | "queued"
  | "planned"
  | "building"
  | "reviewing"
  | "merged"
  | "failed"
  | "no-commits";

export interface RunIssue {
  n: number;
  title: string | null;
  phase: Phase;
  reason: string | null;
  logs: LogFile[];
  flags: TicketFlags | null;
}

export type RunStatus = "running" | "waiting" | "loop-ended" | "ended";

export interface RunProgress {
  total: number;
  merged: number;
  failed: number;
  active: number;
  queued: number;
  percent: number;
}

export interface Run {
  id: string;
  slug: string | null;
  project: string;
  cwd: string;
  branch: string;
  /** the loop process is running */
  alive: boolean;
  pid: number | null;
  startedAt: string | null;
  /** when the loop stopped (its last log write) – also set while the skill still does checks/PR */
  endedAt: string | null;
  source: "hollr" | "manual";
  pane: string | null;
  status: RunStatus;
  config: {
    agent: string | null;
    agentLabel: string | null;
    model: string | null;
    parallel: number | null;
    scope: string | null;
    /** the board's test-server choice; null for runs not started from the board */
    test: RunTest | null;
    /** what the run's omp session started with; null: a hand-started run or a lock from before */
    session: RunSession | null;
  };
  issues: RunIssue[];
  progress: RunProgress;
  pr: number | null;
  logs: LogFile[];
  /** the batch flow of this run (skippr's „Ablauf-Log v1“); null: none, issues come from events.jsonl/logs */
  flow: Flow | null;
  /** what the run's agent last said and is doing, from its session log; null: no live session */
  agent: AgentNote | null;
  /** the board track whose run this is; null: the legacy run or a run not started from the board */
  track: { slug: string; id: string } | null;
}

/** The tail of a run's agent session: its last answer and the tool it runs since. */
export interface AgentNote {
  say: string | null;
  /** the intent of the newest tool call after that answer */
  doing: string | null;
  /** when it said it (ISO) */
  at: string | null;
}

export interface SandcastleRequest {
  op?: string;
  refresh?: boolean;
  path?: string;
  offset?: number;
  max?: number;
  slug?: string;
  order?: unknown;
  tickets?: unknown;
  /** queue-add: issue numbers to append where missing */
  add?: unknown;
  /** queue-remove: issue numbers to take out */
  remove?: unknown;
  config?: Record<string, unknown> | null;
  /** queue-set: the board's run tracks (replace the stored list) */
  tracks?: unknown;
  /** queue-set: the queue's `rev` the change is based on – refused (STALE_QUEUE) when the file changed since;
   *  absent: written as it is (older boards) */
  rev?: unknown;
  /** advance / track-stop / track-cleanup*: the track's id */
  track?: unknown;
  /** advance: start even though the last run left the active segment undone; track-cleanup: the steps whose
   *  loss was confirmed („Trotzdem verwerfen“) */
  force?: unknown;
  /** track-cleanup: the chosen steps */
  steps?: unknown;
  /** grill-start; `advisor` absent: this machine's (settings.ts), null: none */
  n?: unknown;
  key?: unknown;
  mode?: unknown;
  advisor?: unknown;
  /** start / advance / grill-start / ticket-create: the omp model (id or name from `models omp`) and thinking
   *  level of the session they open; absent: this machine's setting for it (settings.ts), else automatic
   *  (sessionAgent); null: automatic even where a setting exists */
  model?: unknown;
  effort?: unknown;
  /** ticket-create: the raw description `/skill:lul-workr-jira-ticket` turns into a ticket */
  description?: unknown;
  /** setup-check: the files the source machine has (only those are checked) */
  expect?: unknown;
  /** setup-files-read: whitelisted files to read */
  paths?: unknown;
  /** setup-files-write: [{path, content}] – never logged */
  files?: unknown;
  /** setup-files-write: replace existing files */
  overwrite?: unknown;
  /** branch-checkouts / branch-checkout: the PR's branch */
  branch?: unknown;
  /** upkeep-state: repos the board shows that this machine may lack (where a clone would go) */
  slugs?: unknown;
}

/** What a call may replace – tests inject processes and herdr's agents and keep gh out. */
export interface Deps {
  /** argv of this hollr (background refreshes run `<cli> gate`); absent: no background refresh */
  cli?: string[];
  now?: number;
  procs?: LoopProc[];
  /** herdr's agents; null = herdr unreachable (nothing is concluded from it) */
  agents?: Agent[] | null;
  /** false: never start a `gh pr list` */
  prLookup?: boolean;
  /** closes the session of a track's previous run when the next one starts (default: herdr, close.ts) */
  closeSession?: (pane: string) => Promise<unknown>;
  /** opens the omp session for `start` / `grill-start` / `ticket-create` (default: herdr) and returns its pane;
   *  `agent`: the model and thinking level it starts with (omp's `--model` / `--thinking`) */
  startSession?: (
    cwd: string,
    label: string,
    prompt: string,
    origin: SpaceOrigin,
    agent?: SessionAgent,
  ) => Promise<string>;
  /** the providers' usage limits: which models' quota is used up (default: `omp usage`, cached 2 min) */
  usage?: () => Promise<ModelLimit[]>;
  /** omp's own config: its default model and whether it has a default fallback chain (default: config.yml) */
  ompConfig?: () => { defaultModel: string | null; ownChain: boolean };
  /** omp's models and thinking levels for a chosen model or effort (default: `omp models`, cached) */
  ompModels?: () => ModelList;
  /** brings the main checkout up to its upstream before a grill (default: git); returns why not */
  fastForward?: (root: string) => Promise<string | null>;
  /** the queue-labelled open issues for `start` (default: gh); null = unknown */
  queuedIssues?: (p: Project) => Promise<number[] | null>;
  /** queued issue → its story (`## Parent`), for a fixed scope (default: gh) */
  issueParents?: (p: Project, numbers: number[]) => Promise<Map<number, number | null>>;
  /** which of these issues are closed on GitHub (default: gh) */
  closedIssues?: (p: Project, numbers: number[]) => Promise<Set<number>>;
  /** sends keys to a pane for `stop` (default: herdr) */
  sendKeys?: (pane: string, keys: string[]) => Promise<void>;
  /** pane → its herdr tab and workspace labels (default: herdr) */
  labels?: Map<string, string[]>;
  /** this machine's `lul-workr --version` (default: measured, cached); null = not installed */
  lulWorkr?: string | null;
  /** herdr's CLI for `track-cleanup` (spaces, panes, closing them; default: herdr) */
  herdr?: Exec;
  /** git, gh and the workr teardown of `track-cleanup` (default: run) */
  runCmd?: typeof run;
  /** closes a space with its worktree for `track-cleanup` (default: spaces.ts manageSpace) */
  closeSpace?: (req: SpaceRequest) => Promise<unknown>;
  /** the tracks' cleanup jobs by `<slug>#<track>` (trackclean.ts, wired by the gate): `status` shows them on their
   *  tracks, `log` reads their logs; absent: none */
  cleanups?: () => Map<string, TrackCleanup>;
}

// ── small helpers ──────────────────────────────────────────────────────────────────────────────────

const DAY = 24 * 3600_000;
const ACTIVE_MS = 90_000;
const PROJECTS_TTL = 6 * 3600_000;
const PR_TTL = 60_000;
const ESC = String.fromCharCode(27);
const ANSI = new RegExp(`${ESC}\\[[0-9;?]*[A-Za-z]|${ESC}\\][^\\u0007]*\\u0007`, "g");

const home = () => Bun.env.HOME ?? homedir();
export const stateDir = () =>
  join(Bun.env.HOLLR_STATE_DIR ?? join(home(), ".local", "state", "hollr"), "sandcastle");
const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
const iso = (ms: number) => new Date(ms).toISOString();
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, data: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data)}\n`);
  renameSync(tmp, file);
}

function mtimeOf(file: string): number {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

function listDir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

export async function run(
  cmd: string[],
  opts: { cwd?: string; timeoutMs?: number; env?: Record<string, string | undefined> } = {},
): Promise<{ ok: boolean; out: string; err: string }> {
  let proc: Bun.Subprocess<"ignore", "pipe", "pipe">;
  try {
    proc = Bun.spawn(cmd, {
      cwd: opts.cwd,
      env: opts.env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch (err) {
    return { ok: false, out: "", err: err instanceof Error ? err.message : String(err) };
  }
  const timer = setTimeout(() => proc.kill(), opts.timeoutMs ?? 30_000);
  try {
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { ok: code === 0, out, err };
  } finally {
    clearTimeout(timer);
  }
}

/** Starts a command in its own session so it outlives this gate call and its SSH channel. */
export function spawnDetached(
  cmd: string[],
  opts: { env?: Record<string, string | undefined>; stdin?: string },
) {
  // macOS has no setsid binary: perl's POSIX::setsid (as tools.ts startTool)
  const detach = which("setsid")
    ? ["setsid"]
    : ["perl", "-MPOSIX", "-e", "POSIX::setsid(); exec @ARGV"];
  try {
    const proc = Bun.spawn([...detach, ...cmd], {
      env: opts.env,
      stdin: opts.stdin ? Bun.file(opts.stdin) : "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
    proc.unref();
  } catch {}
}

/** Claims `marker` for `ms` (its mtime): false while an earlier claim is younger – one refresh at a time. */
export function claim(marker: string, ms: number, now: number): boolean {
  if (now - mtimeOf(marker) < ms) return false;
  mkdirSync(dirname(marker), { recursive: true });
  writeFileSync(marker, String(process.pid));
  return true;
}

// ── projects ───────────────────────────────────────────────────────────────────────────────────────

type LabelKey = "queue" | "story" | "grillTicket" | "grill" | "ready" | "ciFailed" | "nogo";

/** `.lul-workr.json` as far as Sandcastle reads it; labels exist as `github.labels.*` and as `github.*`. */
interface Config {
  project?: unknown;
  /** version range of the lul-workr bundle (`^1.1`); set by `lul-workr project migrate` */
  lulWorkr?: unknown;
  configVersion?: unknown;
  repo?: { slug?: unknown; defaultBranch?: unknown };
  jira?: {
    baseUrl?: unknown;
    projectKey?: unknown;
    boardId?: unknown;
    cloudId?: unknown;
    states?: { selected?: unknown; inProgress?: unknown; testing?: unknown; done?: unknown };
  };
  github?: {
    labels?: Partial<Record<LabelKey, unknown>> & { workflow?: unknown };
    queue?: unknown;
    story?: unknown;
    grillTicket?: unknown;
    grill?: unknown;
    ready?: unknown;
    ciFailed?: unknown;
    nogo?: unknown;
  };
  engine?: {
    kind?: unknown;
    sandcastle?: { defaults?: { agent?: unknown; parallel?: unknown }; agents?: unknown };
  };
  workr?: Record<string, unknown>;
}

/** The project of a parsed `.lul-workr.json` in `root` (pure; queue support and the mode are measured by the caller). */
export function projectFromConfig(
  cfg: Config,
  root: string,
  gitCommonDir: string,
  queueSupported: boolean,
  mode: LulWorkrMode = "none",
): Project {
  const gh = cfg.github ?? {};
  const label = (key: LabelKey) => str(gh.labels?.[key]) ?? str(gh[key]);
  const states = cfg.jira?.states;
  const parallel = cfg.engine?.sandcastle?.defaults?.parallel;
  const rawAgents = cfg.engine?.sandcastle?.agents;
  const boardId = cfg.jira?.boardId;
  const slug = str(cfg.repo?.slug) ?? "";
  return {
    slug,
    name: str(cfg.project) ?? basename(root),
    root,
    gitCommonDir,
    defaultBranch: str(cfg.repo?.defaultBranch) ?? "main",
    engine: str(cfg.engine?.kind) ?? "implement",
    labels: {
      queue: label("queue") ?? "Sandcastle",
      story: label("story") ?? "story",
      grill: label("grillTicket") ?? label("grill") ?? null,
      ready: label("ready") ?? null,
      ciFailed: label("ciFailed") ?? null,
      nogo: label("nogo") ?? null,
      workflow: Array.isArray(gh.labels?.workflow)
        ? gh.labels.workflow.filter((l): l is string => typeof l === "string" && !!l.trim())
        : [],
    },
    jira: {
      baseUrl: str(cfg.jira?.baseUrl)?.replace(/\/+$/, "") ?? null,
      projectKey: str(cfg.jira?.projectKey) ?? null,
      boardId: typeof boardId === "number" ? String(boardId) : (str(boardId) ?? null),
      cloudId: str(cfg.jira?.cloudId) ?? null,
      states: {
        selected: str(states?.selected) ?? null,
        inProgress: str(states?.inProgress) ?? null,
        testing: str(states?.testing) ?? null,
        done: str(states?.done) ?? null,
      },
    },
    agents: (Array.isArray(rawAgents) ? rawAgents : [])
      .map((a: Record<string, unknown>) => ({
        key: str(a?.key) ?? "",
        label: str(a?.label) ?? str(a?.key) ?? "",
        harness: str(a?.harness) ?? "",
        model: str(a?.model) ?? "",
      }))
      .filter((a) => a.key),
    defaults: {
      agent: str(cfg.engine?.sandcastle?.defaults?.agent) ?? "opus-5.5",
      parallel:
        typeof parallel === "number" && Number.isInteger(parallel) && parallel >= 1 ? parallel : 1,
    },
    queueSupported,
    lulWorkr: {
      required: str(cfg.lulWorkr) ?? null,
      configVersion: typeof cfg.configVersion === "number" ? cfg.configVersion : null,
      mode,
      satisfied: null,
    },
    // measured from files on every read (localFacts)
    testServer: { ok: false, reason: null },
    commitHooks: false,
    ...(slug ? {} : { error: ".lul-workr.json: repo.slug fehlt" }),
  };
}

/**
 * The mode as lul-workr itself decides it (lul-workr-init `engine/src/project.ts` `detectMode`): a loop of its own
 * (`.sandcastle/main.mts`) = forked, else a `lulWorkr` range = bundle, else none. Read from the main checkout's
 * files, without running lul-workr. `lul-workr project check` additionally checks the Dockerfile's
 * `FROM lul-workr-sandbox` (engine `check.ts`) – a check of the project, not part of the mode.
 */
export function lulWorkrMode(root: string, cfg: Config): LulWorkrMode {
  if (existsSync(join(root, ".sandcastle", "main.mts"))) return "forked";
  return str(cfg.lulWorkr) ? "bundle" : "none";
}

/** `.lul-workr.json` of a checkout; {} when it is missing or broken. */
function readConfig(root: string): Config {
  return readJson<Config>(join(root, ".lul-workr.json")) ?? {};
}

/**
 * The `workr` keys a test server needs: /lul-deploy-workr §1–2 (`scriptsPath`, `host`, `sshUser`, `deploy`) and
 * lul-workr-run-sandcastle §0 „Alte Stacks auf workr“ (`list`).
 */
const WORKR_KEYS = ["scriptsPath", "host", "sshUser", "deploy", "list"];

/**
 * Whether a run can put up a test server, by the rule of /lul-deploy-workr §1: the `workr` keys above, and
 * `<workr.scriptsPath>/scripts/workr-deploy.mjs` on this machine (lul-workr-setup „Woher kommen die
 * workr:*-Befehle?“: a scriptsPath into the void fails every deploy).
 */
export function testServerOf(cfg: Config, root: string): { ok: boolean; reason: string | null } {
  const name = str(cfg.project) ?? basename(root);
  const workr = cfg.workr ?? {};
  const missing = WORKR_KEYS.filter((k) => !str(workr[k]));
  if (missing.length === WORKR_KEYS.length || (missing.length && !cfg.workr))
    return {
      ok: false,
      reason: `${name} hat keinen workr-Abschnitt mit Deploy-Skripten – /lul-workr-setup richtet ihn ein.`,
    };
  if (missing.length)
    return {
      ok: false,
      reason: `${name} hat keinen workr-Abschnitt mit Deploy-Skripten (es fehlt ${missing.map((k) => `workr.${k}`).join(", ")}) – /lul-workr-setup richtet ihn ein.`,
    };
  const script = join(
    resolve(root, expandHome(str(workr.scriptsPath) ?? "")),
    "scripts",
    "workr-deploy.mjs",
  );
  if (!existsSync(script))
    return {
      ok: false,
      reason: `workr.scriptsPath von ${name} zeigt ins Leere: ${script} fehlt – /lul-workr-setup richtet ihn ein.`,
    };
  return { ok: true, reason: null };
}

const expandHome = (p: string) => (p === "~" || p.startsWith("~/") ? join(home(), p.slice(1)) : p);

/** `core.hooksPath` from a git config file's `[core]` section; null when it isn't set there. */
export function hooksPathIn(text: string): string | null {
  let core = false;
  let found: string | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const section = line.match(/^\[\s*([^\]\s"]+)[^\]]*\]/);
    if (section) core = section[1]?.toLowerCase() === "core";
    else if (core) {
      const kv = line.match(/^hookspath\s*=\s*(.*)$/i);
      if (kv)
        found =
          (kv[1] ?? "")
            .replace(/\s+[#;].*$/, "")
            .replace(/^"(.*)"$/, "$1")
            .trim() || null;
    }
  }
  return found;
}

/**
 * Whether the repo commits through hooks, by lul-workr-run-sandcastle §1 (`HP="$(git config core.hooksPath)"`,
 * default `.husky/_`, a hook there) plus what its REPAIRS.md sets up without asking: „Commit-Haken fallen lautlos
 * aus“ (`.husky` → `yarn husky`) and the haccp entry (`.githooks` → `git config core.hooksPath .githooks`).
 * Without any of them the skill had to ask whether to go on without hooks. Reads the repo's and the user's git
 * config files, runs no git.
 */
export function commitHooksAt(root: string, gitCommonDir: string): boolean {
  const read = (f: string) => (existsSync(f) ? readFileSync(f, "utf8") : "");
  const hp =
    hooksPathIn(read(join(gitCommonDir, "config"))) ??
    hooksPathIn(read(join(home(), ".gitconfig"))) ??
    hooksPathIn(read(join(home(), ".config", "git", "config")));
  const hasHook = (d: string) =>
    existsSync(join(d, "pre-commit")) || existsSync(join(d, "commit-msg"));
  return (
    hasHook(resolve(root, expandHome(hp ?? ".husky/_"))) ||
    existsSync(join(root, ".husky")) ||
    hasHook(join(root, ".githooks"))
  );
}

/** A project's test-server and hook facts as the files say now. */
function localFacts(
  p: Project,
  cfg: Config = readConfig(p.root),
): Pick<Project, "testServer" | "commitHooks"> {
  return {
    testServer: testServerOf(cfg, p.root),
    commitHooks: commitHooksAt(p.root, p.gitCommonDir),
  };
}

/** Does `installed` satisfy the project's range? null without a range (engine `checkRange`). */
export function rangeSatisfied(required: string | null, installed: string | null): boolean | null {
  if (!required) return null;
  return !!installed && satisfies(installed, required);
}

const LUL_WORKR_TTL = 10 * 60_000;

/**
 * This machine's `lul-workr --version`; null = not installed. Cached in the state dir for 10 minutes like the tools'
 * latest versions, and measured anew as soon as the launcher changes (`lul-workr install` rewrites it on update).
 */
export function installedLulWorkr(now = Date.now()): string | null {
  const bin = which("lul-workr");
  if (!bin) return null;
  const mtime = mtimeOf(bin);
  const file = join(stateDir(), "lul-workr-version.json");
  const cached = readJson<{ bin: string; mtime: number; at: number; version: string | null }>(file);
  if (cached?.bin === bin && cached.mtime === mtime && now - cached.at < LUL_WORKR_TTL)
    return cached.version;
  let version: string | null = null;
  try {
    const r = Bun.spawnSync([bin, "--version"], {
      stdout: "pipe",
      stderr: "ignore",
      timeout: 10_000,
    });
    version = r.stdout.toString().match(/\d+\.\d+\.\d+[\w.+-]*/)?.[0] ?? null;
  } catch {}
  writeJson(file, { bin, mtime, at: now, version });
  return version;
}

/**
 * Whether the project's loop works a queue: in bundle mode the installed lul-workr satisfies the range (the bundle
 * always knows the queue), a forked loop has the queue mode on its default branch.
 */
export async function measureQueueSupport(
  root: string,
  defaultBranch: string,
  installed: string | null = installedLulWorkr(),
): Promise<boolean> {
  const cfg = readConfig(root);
  if (lulWorkrMode(root, cfg) === "bundle")
    return rangeSatisfied(str(cfg.lulWorkr) ?? null, installed) === true;
  const r = await run(["git", "-C", root, "show", `origin/${defaultBranch}:.sandcastle/queue.mts`]);
  return r.ok && r.out.includes("hollr-sandcastle");
}

/** A checkout of a project's repo; clones of the same slug all count for mapping worktrees to it. */
interface Checkout {
  slug: string;
  root: string;
  gitCommonDir: string;
}

export interface ProjectCache {
  /** PROJECTS_VERSION the cache was written with; an older shape is rescanned */
  version?: number;
  at: number;
  projects: Project[];
  checkouts: Checkout[];
}

/** Bumped whenever Project gains fields, so cached projects never miss them. */
const PROJECTS_VERSION = 4;

const projectsFile = () => join(stateDir(), "projects.json");

async function projectAt(dir: string): Promise<Project | undefined> {
  const git = await run([
    "git",
    "-C",
    dir,
    "rev-parse",
    "--path-format=absolute",
    "--git-dir",
    "--git-common-dir",
  ]);
  const [gitDir, gitCommonDir] = git.out.trim().split("\n");
  // worktrees have their own git dir next to the shared one: only main checkouts count
  if (!git.ok || !gitDir || gitDir !== gitCommonDir) return undefined;
  let cfg: Config;
  try {
    cfg = JSON.parse(readFileSync(join(dir, ".lul-workr.json"), "utf8"));
  } catch {
    return {
      ...projectFromConfig({}, dir, gitCommonDir, false, lulWorkrMode(dir, {})),
      error: ".lul-workr.json ist kein gültiges JSON",
    };
  }
  const p = projectFromConfig(cfg, dir, gitCommonDir, false, lulWorkrMode(dir, cfg));
  // a bundle project's queue support follows the installed version: set on every read (withInstalled)
  if (!p.error && p.lulWorkr.mode !== "bundle")
    p.queueSupported = await measureQueueSupport(dir, p.defaultBranch, null);
  return p;
}

/**
 * The cached projects against this machine as it is now: the installed lul-workr (it changes faster than the
 * cache), the loop's mode and range (a merged migration arrives with a pull, not with a rescan) and the test-server
 * and hook facts (file reads).
 */
function withInstalled(cache: ProjectCache, installed: string | null): ProjectCache {
  for (const p of cache.projects) {
    const cfg = readConfig(p.root);
    p.lulWorkr.mode = lulWorkrMode(p.root, cfg);
    p.lulWorkr.required = str(cfg.lulWorkr) ?? null;
    p.lulWorkr.configVersion = typeof cfg.configVersion === "number" ? cfg.configVersion : null;
    p.lulWorkr.satisfied = rangeSatisfied(p.lulWorkr.required, installed);
    if (p.lulWorkr.mode === "bundle" && !p.error) p.queueSupported = p.lulWorkr.satisfied === true;
    Object.assign(p, localFacts(p, cfg));
  }
  return cache;
}

/** Of two checkouts of one repo the board shows one: the folder named like the repo, else the busier one. */
function preferred(a: Project, b: Project): Project {
  const named = (p: Project) =>
    [p.slug.split("/").pop(), p.name].includes(basename(p.root)) ? 1 : 0;
  if (named(a) !== named(b)) return named(a) > named(b) ? a : b;
  return mtimeOf(join(a.gitCommonDir, "index")) >= mtimeOf(join(b.gitCommonDir, "index")) ? a : b;
}

/** Never home to a project; under ~/Library sit cloud drives whose reads can block without end. */
const SKIP_HOME = ["Library", ".Trash"];
/** One folder's search; well below the 60 s a plugin waits for its gate call. */
const SCAN_MS = 20_000;

async function discover(): Promise<ProjectCache> {
  // One find per folder in the home directory: a folder whose reads block (an unanswered macOS privacy
  // prompt for Desktop or Documents, a hung cloud drive) costs only its own hits, and the search still ends
  // in time. Permission errors make find exit 1: what it printed still counts.
  const scans = listDir(home())
    .filter((name) => !SKIP_HOME.includes(name))
    .map((name) =>
      run(
        [
          "find",
          join(home(), name),
          "-maxdepth",
          "4",
          "(",
          "-name",
          "node_modules",
          "-o",
          "-name",
          ".herdr",
          "-o",
          "-name",
          ".sandcastle",
          "-o",
          "-name",
          "Library",
          ")",
          "-prune",
          "-o",
          "-name",
          ".lul-workr.json",
          "-print",
        ],
        { timeoutMs: SCAN_MS },
      ),
    );
  const dirs = (await Promise.all(scans))
    .flatMap((found) => found.out.split("\n"))
    .filter(Boolean)
    .map((f) => dirname(f));
  const all = (await Promise.all(dirs.map(projectAt))).filter((p): p is Project => !!p);
  const bySlug = new Map<string, Project>();
  const broken: Project[] = [];
  for (const p of all) {
    if (!p.slug) broken.push(p);
    else {
      const seen = bySlug.get(p.slug);
      bySlug.set(p.slug, seen ? preferred(seen, p) : p);
    }
  }
  const projects = [...bySlug.values(), ...broken].sort((a, b) =>
    a.name.localeCompare(b.name, "de"),
  );
  return {
    version: PROJECTS_VERSION,
    at: Date.now(),
    projects,
    checkouts: all
      .filter((p) => p.slug)
      .map((p) => ({ slug: p.slug, root: p.root, gitCommonDir: p.gitCommonDir })),
  };
}

async function rescan(): Promise<ProjectCache> {
  const cache = await discover();
  writeJson(projectsFile(), cache);
  return cache;
}

/**
 * The cached projects: a missing cache is built now (the search takes seconds), an outdated one is
 * returned as is and refreshed by a detached `hollr gate sandcastle {"op":"projects","refresh":true}`.
 */
export async function projectCache(deps: Deps, refresh = false): Promise<ProjectCache> {
  const installed = installedOf(deps);
  if (refresh) return withInstalled(await rescan(), installed);
  const cache = readJson<ProjectCache>(projectsFile());
  if (!cache?.projects || cache.version !== PROJECTS_VERSION)
    return withInstalled(await rescan(), installed);
  const now = deps.now ?? Date.now();
  if (
    now - cache.at > PROJECTS_TTL &&
    deps.cli?.length &&
    claim(join(stateDir(), "projects.refreshing"), 300_000, now)
  ) {
    const req = join(stateDir(), "projects-refresh.json");
    writeFileSync(req, `${JSON.stringify({ op: "projects", refresh: true })}\n`);
    spawnDetached([...deps.cli, "gate"], {
      env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "sandcastle", BUN_BE_BUN: undefined },
      stdin: req,
    });
  }
  return withInstalled({ ...cache, checkouts: cache.checkouts ?? [] }, installed);
}

const installedOf = (deps: Deps) =>
  deps.lulWorkr !== undefined ? deps.lulWorkr : installedLulWorkr();

export function projectBySlug(cache: ProjectCache, slug: unknown): Project {
  const p = cache.projects.find((x) => x.slug === slug);
  if (!p)
    throw new Error(`Projekt ${String(slug ?? "")} ist auf diesem Rechner nicht ausgecheckt.`);
  if (p.error) throw new Error(p.error);
  return p;
}

// ── queue file ─────────────────────────────────────────────────────────────────────────────────────

export const queueDir = (gitCommonDir: string) => join(gitCommonDir, "hollr-sandcastle");
const queueFile = (gitCommonDir: string) => join(queueDir(gitCommonDir), "queue.json");

/** video needs a test note, either needs the test stack; null: not a flags object. */
export function normalizeFlags(v: unknown): TicketFlags | null {
  if (typeof v !== "object" || v === null) return null;
  const f = v as Record<string, unknown>;
  const video = f.video === true;
  const testnote = f.testnote === true || video;
  return { deploy: f.deploy === true || testnote, testnote, video };
}

/** A machine's stored run settings. `agent` null: not pinned – each start builds with this machine's build-agent
 *  model (Settings › Modelle), else the project's default agent, so a later change of the setting still counts. */
export type StoredRunConfig = Omit<RunConfig, "agent"> & { agent: string | null };

export interface QueueState {
  /** counts the writes of the file (each under the queue lock); 0: none yet or a file from before */
  rev: number;
  /** legacy: what the loop builds in queue mode (old boards); the Laufplan never writes it */
  order: number[];
  tickets: Record<string, TicketFlags>;
  /** this machine's run settings for the project (all its tracks); null: the project's defaults */
  config: StoredRunConfig | null;
  /** the board's run tracks („Spuren“) */
  tracks: Track[];
}

/** A `queue-set` based on an older `rev`: nothing is written, the board reads the queue again. */
export const STALE_QUEUE = "stale: Der Laufplan hat sich inzwischen geändert.";

function queueOf(data: Record<string, unknown>): QueueState {
  const tickets: Record<string, TicketFlags> = {};
  if (data.tickets && typeof data.tickets === "object")
    for (const [k, v] of Object.entries(data.tickets)) {
      const f = normalizeFlags(v);
      if (/^\d+$/.test(k) && f) tickets[k] = f;
    }
  const config = data.config;
  return {
    rev:
      typeof data.rev === "number" && Number.isSafeInteger(data.rev) && data.rev > 0 ? data.rev : 0,
    order: positiveInts(data.order),
    tickets,
    // validated when it was set
    config:
      typeof config === "object" && config !== null && !Array.isArray(config)
        ? (config as StoredRunConfig)
        : null,
    tracks: tracksOf(data.tracks),
  };
}

export function readQueue(gitCommonDir: string): QueueState {
  return queueOf(rawQueue(gitCommonDir));
}

/**
 * Read-modify-write of queue.json under a short lock: every open board (one per paired device) and the start write
 * this file through separate gate processes, and an append must never be lost to a write in between.
 */
function withQueueLock<T>(gitCommonDir: string, fn: () => T): T {
  const lock = join(queueDir(gitCommonDir), "queue.lock");
  mkdirSync(queueDir(gitCommonDir), { recursive: true });
  for (let waited = 0; ; waited += 20) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      // held: a write takes milliseconds, a lock older than 10 s is left over from a killed process
      const since = mtimeOf(lock);
      if (since && Date.now() - since > 10_000) rmSync(lock, { recursive: true, force: true });
      else if (waited >= 5000)
        throw new Error("Die Warteschlange wird gerade geschrieben – bitte erneut versuchen.");
      else Bun.sleepSync(20);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/** queue.json as a plain object (other fields are kept on write). */
function rawQueue(gitCommonDir: string): Record<string, unknown> {
  const raw = readJson<Record<string, unknown>>(queueFile(gitCommonDir));
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

/** Writes the state as the next revision; unknown fields of the file stay (the Laufplan's unreleased v1 fields go). */
function storeQueue(gitCommonDir: string, data: Record<string, unknown>, q: QueueState) {
  const { next: _n, auto: _a, halt: _h, ran: _r, ...kept } = data;
  q.rev += 1;
  writeJson(queueFile(gitCommonDir), {
    ...kept,
    version: 1,
    rev: q.rev,
    order: q.order,
    tickets: q.tickets,
    config: q.config,
    tracks: q.tracks,
  });
}

/**
 * Replaces each given field (`tickets` merges, null removes a ticket's flags; `tracks` see validateTracks);
 * `config` comes validated. Other fields of the file stay – the loop reads only `order`. `rev`: the revision the
 * change is based on – another one throws STALE_QUEUE and writes nothing.
 */
export function writeQueue(
  gitCommonDir: string,
  patch: { order?: unknown; tickets?: unknown; config?: StoredRunConfig | null; tracks?: unknown },
  rev?: number,
): QueueState {
  const now = new Date().toISOString();
  return withQueueLock(gitCommonDir, () => {
    const data = rawQueue(gitCommonDir);
    const current = queueOf(data);
    if (rev !== undefined && rev !== current.rev) throw new Error(STALE_QUEUE);
    if (patch.order !== undefined) {
      if (!Array.isArray(patch.order))
        throw new Error("order muss eine Liste von Issue-Nummern sein.");
      current.order = positiveInts(patch.order);
    }
    if (patch.tickets !== undefined) {
      if (
        typeof patch.tickets !== "object" ||
        patch.tickets === null ||
        Array.isArray(patch.tickets)
      )
        throw new Error("tickets muss ein Objekt sein.");
      for (const [k, v] of Object.entries(patch.tickets)) {
        if (!/^\d+$/.test(k)) throw new Error(`Ungültige Issue-Nummer „${k}“.`);
        const f = normalizeFlags(v);
        if (f) current.tickets[k] = f;
        else delete current.tickets[k];
      }
    }
    if (patch.config !== undefined) current.config = patch.config;
    if (patch.tracks !== undefined)
      current.tracks = validateTracks(patch.tracks, current.tracks, now);
    storeQueue(gitCommonDir, data, current);
    return current;
  });
}

/** Changes one stored track under the queue lock (what boards wrote meanwhile stays); a missing track is left. */
function updateTrack(gitCommonDir: string, id: string, change: (t: Track) => void) {
  withQueueLock(gitCommonDir, () => {
    const data = rawQueue(gitCommonDir);
    const current = queueOf(data);
    const track = current.tracks.find((t) => t.id === id);
    if (!track) return;
    change(track);
    storeQueue(gitCommonDir, data, current);
  });
}

/**
 * `queue-add` / `queue-remove`: appends the numbers `order` lacks to its end (in the given order), or takes numbers
 * out – on the stored order under the lock, so boards changing the file at the same time never drop each other's
 * entries. Unchanged: nothing is written. Ticket flags stay.
 */
export function editQueueOrder(
  gitCommonDir: string,
  change: { add?: unknown; remove?: unknown },
): QueueState {
  const list = (v: unknown, name: string) => {
    const ns = positiveInts(v);
    if (!Array.isArray(v) || ns.length !== new Set(v).size)
      throw new Error(`${name} muss eine Liste von Issue-Nummern sein.`);
    return ns;
  };
  const add = change.add === undefined ? [] : list(change.add, "add");
  const remove = new Set(change.remove === undefined ? [] : list(change.remove, "remove"));
  return withQueueLock(gitCommonDir, () => {
    const data = rawQueue(gitCommonDir);
    const current = queueOf(data);
    const kept = current.order.filter((n) => !remove.has(n));
    const order = [...kept, ...add.filter((n) => !kept.includes(n) && !remove.has(n))];
    if (order.length === current.order.length && order.every((n, i) => n === current.order[i]))
      return current;
    current.order = order;
    current.rev += 1;
    writeJson(queueFile(gitCommonDir), {
      ...data,
      version: 1,
      rev: current.rev,
      order,
      tickets: current.tickets,
    });
    return current;
  });
}

/**
 * The loop's order rule: `order` kept to the queued issues (open, not a story, queue label), then queued
 * issues it lacks in ascending number order.
 */
export function effectiveOrder(order: number[], queued: number[]): number[] {
  const set = new Set(queued);
  const kept = [...new Set(order)].filter((n) => set.has(n));
  const known = new Set(kept);
  return [...kept, ...[...set].filter((n) => !known.has(n)).sort((a, b) => a - b)];
}

// ── events.jsonl (queue mode: written by the loop and the skill) ───────────────────────────────────

export interface Progress {
  loop?: { cwd: string; branch: string };
  picked: Set<number>;
  merged: Set<number>;
  failed: Map<number, string>;
  noCommits: Set<number>;
  titles: Map<number, string>;
  loopEnded?: string;
  runEnd?: { result: string; pr: number | null };
}

const field = (v: unknown, key: string): unknown =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>)[key] : undefined;

const nums = (v: unknown): number[] =>
  Array.isArray(v)
    ? v.map((x) => Number(typeof x === "object" ? field(x, "id") : x)).filter((n) => n > 0)
    : [];

/**
 * Events at or after `since` (ms); broken lines are skipped; a later event about an issue wins. With `cwd`
 * only what the loop in that folder wrote counts (events.jsonl is shared by all folders of the repo).
 */
export function parseProgress(text: string, since: number, cwd?: string): Progress {
  const p: Progress = {
    picked: new Set(),
    merged: new Set(),
    failed: new Map(),
    noCommits: new Set(),
    titles: new Map(),
  };
  let current: string | undefined;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let e: unknown;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!(Date.parse(String(field(e, "at") ?? "")) >= since)) continue;
    const t = field(e, "t");
    if (t === "loop-start") current = String(field(e, "cwd") ?? "");
    if (cwd !== undefined && current !== cwd) continue;
    switch (t) {
      case "loop-start":
        p.loop = { cwd: current ?? "", branch: String(field(e, "branch") ?? "") };
        p.loopEnded = undefined;
        break;
      case "picked": {
        const issues = field(e, "issues");
        for (const issue of Array.isArray(issues) ? issues : []) {
          const n = Number(field(issue, "id"));
          if (!(n > 0)) continue;
          p.picked.add(n);
          p.merged.delete(n);
          p.failed.delete(n);
          p.noCommits.delete(n);
          const title = field(issue, "title");
          if (typeof title === "string") p.titles.set(n, title);
        }
        break;
      }
      case "failed": {
        const n = Number(field(e, "issue"));
        if (n > 0) {
          p.failed.set(n, String(field(e, "reason") ?? ""));
          p.merged.delete(n);
          p.noCommits.delete(n);
        }
        break;
      }
      case "no-commits":
        for (const n of nums(field(e, "issues"))) {
          p.noCommits.add(n);
          p.failed.delete(n);
          p.merged.delete(n);
        }
        break;
      case "merged":
        for (const n of nums(field(e, "issues"))) {
          p.merged.add(n);
          p.failed.delete(n);
          p.noCommits.delete(n);
        }
        break;
      case "loop-end":
        p.loopEnded = String(field(e, "reason") ?? "");
        break;
      case "run-end": {
        const pr = field(e, "pr");
        p.runEnd = {
          result: String(field(e, "result") ?? ""),
          pr: typeof pr === "number" ? pr : null,
        };
        break;
      }
    }
  }
  return p;
}

function readProgress(gitCommonDir: string, since: number, cwd?: string): Progress {
  let text = "";
  try {
    text = readFileSync(join(queueDir(gitCommonDir), "events.jsonl"), "utf8");
  } catch {}
  return parseProgress(text, since, cwd);
}

// ── log parsing ────────────────────────────────────────────────────────────────────────────────────

const RUN_START = /^--- Run started: (\S+) ---$/gm;

/** The text of the runs (`--- Run started: <iso> ---` sections) since `since`; no markers: all of it. */
export function sectionsSince(text: string, since: number): string {
  const marks = [...text.matchAll(RUN_START)];
  if (!marks.length) return text;
  let out = "";
  marks.forEach((m, i) => {
    if (!(Date.parse(m[1] ?? "") >= since)) return;
    out += text.slice(m.index, marks[i + 1]?.index ?? text.length);
  });
  return out;
}

/** Start times of the runs in a log (ms). */
const runStarts = (text: string): number[] =>
  [...text.matchAll(RUN_START)].map((m) => Date.parse(m[1] ?? "")).filter((t) => t > 0);

/** Issues of the planner's `<plan>{"issues":[{"id":N,"title":…}]}</plan>` blocks, later titles win. */
export function plannedIssues(text: string): Map<number, string | null> {
  const out = new Map<number, string | null>();
  for (const m of text.matchAll(/<plan>\s*([\s\S]*?)\s*<\/plan>/g)) {
    let plan: unknown;
    try {
      plan = JSON.parse(m[1] ?? "");
    } catch {
      continue;
    }
    const issues = field(plan, "issues");
    for (const issue of Array.isArray(issues) ? issues : []) {
      const n = Number(field(issue, "id"));
      const title = field(issue, "title");
      if (n > 0) out.set(n, typeof title === "string" ? title : (out.get(n) ?? null));
    }
  }
  return out;
}

/** Issues the merger brought in: `merge --squash sandcastle/issue-N` or `Closes #N`. */
export function mergedIssues(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/merge --squash\s+sandcastle\/issue-(\d+)|\bCloses #(\d+)/g))
    out.add(Number(m[1] ?? m[2]));
  return out;
}

const ERROR_LINE =
  /\b(error|errors|fehler|failed|fehlgeschlagen|fatal|timeout|timed out|zeitüberschreitung|killed|oom|exit code [1-9]\d*|exited with code [1-9]\d*)\b/i;

/** The last line that looks like an error, without the agent's own tool calls (`Bash(…)` …). */
export function lastErrorLine(text: string): string | null {
  const lines = text.replace(ANSI, "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = (lines[i] ?? "").trim();
    if (line && !/^\w+\(/.test(line) && ERROR_LINE.test(line)) return line.slice(0, 300);
  }
  return null;
}

/** The last run of an implementer/reviewer log, from its last 256 KiB. */
interface IssueLogRun {
  /** that run started at or after `since` */
  inWindow: boolean;
  /** its `--- Run started` time (ms), null when the tail has no marker */
  started: number | null;
  /** synced commits to the host; false: collected none; null: still running */
  commits: boolean | null;
  error: string | null;
}

function issueLogRun(file: LogFile, since: number): IssueLogRun {
  const text = readTail(file.path, 256 * 1024);
  const marks = [...text.matchAll(RUN_START)];
  const last = marks[marks.length - 1];
  const started = last ? Date.parse(last[1] ?? "") || null : null;
  // no marker in the tail: one long run – its file was written in the window
  const inWindow = started !== null ? started >= since : file.mtime >= since;
  const section = last ? text.slice(last.index) : text;
  return {
    inWindow,
    started,
    commits: /Syncing \d+ commits? to host/.test(section)
      ? true
      : /Collecting commits done/.test(section)
        ? false
        : null,
    error: lastErrorLine(section),
  };
}

function readTail(path: string, max: number): string {
  let fd: number | undefined;
  try {
    fd = openSync(path, "r");
    const size = statSync(path).size;
    const start = Math.max(0, size - max);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    return buf.toString("utf8");
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function roleOf(name: string): { role: LogRole; issue: number | null } {
  const m = name.match(/^sandcastle-issue-(\d+)-(implementer|reviewer)\.log$/);
  if (m) return { role: m[2] as LogRole, issue: Number(m[1]) };
  if (name.endsWith("-planner.log")) return { role: "planner", issue: null };
  if (name.endsWith("-merger.log")) return { role: "merger", issue: null };
  return { role: "other", issue: null };
}

/** `<cwd>/.sandcastle/logs/*.log` written at or after `since`. */
export function listLogs(cwd: string, since: number, now: number): LogFile[] {
  const dir = join(cwd, ".sandcastle", "logs");
  const out: LogFile[] = [];
  for (const name of listDir(dir)) {
    if (!name.endsWith(".log")) continue;
    try {
      const st = statSync(join(dir, name));
      if (!st.isFile() || st.mtimeMs < since) continue;
      out.push({
        path: join(dir, name),
        name,
        ...roleOf(name),
        size: st.size,
        mtime: Math.round(st.mtimeMs),
        active: now - st.mtimeMs < ACTIVE_MS,
      });
    } catch {}
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// ── loop processes ─────────────────────────────────────────────────────────────────────────────────

export interface LoopProc {
  pid: number;
  /** process start (ms) */
  start: number;
  args: string;
  cwd: string | null;
  /** SANDCASTLE_* of its environment */
  env: Record<string, string>;
}

const LOOP_ARGS = [
  /\.sandcastle\/main\.m?[jt]s\b/,
  // `yarn sandcastle`, `npm run sandcastle` … (yarn runs as `node …/yarn-4.x.cjs sandcastle`)
  /(?:^|[\s/])(?:yarn|npm|pnpm|bun)(?:-[\d.]+)?(?:\.c?js)?(?:\s+run)?\s+sandcastle(?:\s|$)/,
  // the bundle's loop: `node …/lul-workr.mjs sandcastle run` (not its --dry-run)
  /\blul-workr(?:\.mjs)?\s+sandcastle\s+run\b(?!.*--dry-run)/,
];

/** `ps -axww -o pid=,lstart=,args=` lines that are Sandcastle loops (pure). */
export function parsePs(text: string, self = process.pid): Omit<LoopProc, "cwd" | "env">[] {
  const out: Omit<LoopProc, "cwd" | "env">[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const args = m[3] ?? "";
    if (pid === self || !LOOP_ARGS.some((re) => re.test(args))) continue;
    out.push({ pid, start: Date.parse(m[2] ?? "") || 0, args });
  }
  return out;
}

/** SANDCASTLE_* variables in `ps eww` output or a NUL-separated environ. */
export function sandcastleEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const m of text.matchAll(/(?:^|[\s\0])(SANDCASTLE_[A-Z_]+)=([^\s\0]*)/g))
    env[m[1] ?? ""] = m[2] ?? "";
  return env;
}

async function loopProcesses(): Promise<LoopProc[]> {
  const env = { ...Bun.env, LC_ALL: "C" };
  const ps = await run(["ps", "-axww", "-o", "pid=,lstart=,args="], { env, timeoutMs: 5000 });
  const found = parsePs(ps.out);
  if (!found.length) return [];
  const pids = found.map((p) => p.pid);
  const cwds = new Map<number, string>();
  const envs = new Map<number, Record<string, string>>();
  if (existsSync("/proc/self/environ")) {
    for (const pid of pids) {
      try {
        cwds.set(pid, readlinkSync(`/proc/${pid}/cwd`));
      } catch {}
      try {
        envs.set(pid, sandcastleEnv(readFileSync(`/proc/${pid}/environ`, "utf8")));
      } catch {}
    }
  } else {
    const [lsof, penv] = await Promise.all([
      run(["lsof", "-a", "-p", pids.join(","), "-d", "cwd", "-Fn"], { timeoutMs: 5000 }),
      run(["ps", "eww", "-o", "pid=,command=", "-p", pids.join(",")], { env, timeoutMs: 5000 }),
    ]);
    let pid = 0;
    for (const line of lsof.out.split("\n")) {
      if (line.startsWith("p")) pid = Number(line.slice(1));
      else if (line.startsWith("n") && pid) cwds.set(pid, line.slice(1));
    }
    for (const line of penv.out.split("\n")) {
      const m = line.match(/^\s*(\d+)\s/);
      if (m) envs.set(Number(m[1]), sandcastleEnv(line));
    }
  }
  return found.map((p) => ({ ...p, cwd: cwds.get(p.pid) ?? null, env: envs.get(p.pid) ?? {} }));
}

async function herdrAgents(): Promise<Agent[] | null> {
  try {
    return await new Herdr().agents();
  } catch {
    return null;
  }
}

/** pane → [tab label, workspace label]: grills are recognised by their session label. */
async function herdrLabels(): Promise<Map<string, string[]>> {
  const labels = new Map<string, string[]>();
  try {
    const [ws, tabs, panes] = (await Promise.all([
      execHerdr(["workspace", "list"]),
      execHerdr(["tab", "list"]),
      execHerdr(["pane", "list"]),
    ])) as [
      { workspaces?: { workspace_id?: string; label?: string }[] },
      { tabs?: { tab_id?: string; label?: string }[] },
      { panes?: { pane_id?: string; tab_id?: string; workspace_id?: string }[] },
    ];
    const wsLabel = new Map((ws.workspaces ?? []).map((w) => [w.workspace_id, w.label ?? ""]));
    const tabLabel = new Map((tabs.tabs ?? []).map((t) => [t.tab_id, t.label ?? ""]));
    for (const p of panes.panes ?? [])
      if (p.pane_id)
        labels.set(p.pane_id, [tabLabel.get(p.tab_id) ?? "", wsLabel.get(p.workspace_id) ?? ""]);
  } catch {}
  return labels;
}

// ── git facts of a working folder (files only, no git process) ──────────────────────────────────────

/** git dir, common dir and branch of `cwd` from its `.git` (a dir, or a worktree's `gitdir:` file). */
export function gitFacts(
  cwd: string,
): { gitDir: string; commonDir: string; branch: string } | null {
  const dotGit = join(cwd, ".git");
  let gitDir = dotGit;
  let commonDir = dotGit;
  try {
    if (statSync(dotGit).isFile()) {
      const ref = readFileSync(dotGit, "utf8")
        .match(/^gitdir:\s*(.+)$/m)?.[1]
        ?.trim();
      if (!ref) return null;
      gitDir = isAbsolute(ref) ? ref : resolve(cwd, ref);
      const common = readFileSync(join(gitDir, "commondir"), "utf8").trim();
      commonDir = isAbsolute(common) ? common : resolve(gitDir, common);
    }
    const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
    const branch = head.startsWith("ref: refs/heads/") ? head.slice(16) : head.slice(0, 9);
    return { gitDir, commonDir, branch };
  } catch {
    return null;
  }
}

/** Working folders of a repo's linked worktrees (`<common>/worktrees/*\/gitdir` → `<folder>/.git`). */
function worktreesOf(gitCommonDir: string): string[] {
  const base = join(gitCommonDir, "worktrees");
  return listDir(base)
    .map((w) => {
      try {
        return dirname(readFileSync(join(base, w, "gitdir"), "utf8").trim());
      } catch {
        return "";
      }
    })
    .filter(Boolean);
}

// ── PR lookup (cached, refreshed in the background) ────────────────────────────────────────────────

export function cachedPr(
  slug: string | null,
  cwd: string,
  branch: string,
  now: number,
  lookup: boolean,
): number | null {
  const file = join(stateDir(), "pr", `${sha1(`${slug ?? cwd}\n${branch}`).slice(0, 16)}.json`);
  let pr: number | null = null;
  const data = readJson<{ number?: number }[]>(file);
  if (Array.isArray(data) && typeof data[0]?.number === "number") pr = data[0].number;
  if (lookup && now - mtimeOf(file) > PR_TTL && claim(`${file}.pending`, 30_000, now)) {
    // gh's answer lands in the file; an error leaves it empty (= no PR) and is retried after PR_TTL
    const script =
      'cd "$4" 2>/dev/null; gh pr list $1 --head "$2" --state all --json number --limit 1 > "$3.tmp" 2>/dev/null; mv -f "$3.tmp" "$3"';
    spawnDetached(["sh", "-c", script, "sh", slug ? `--repo=${slug}` : "", branch, file, cwd], {
      env: Bun.env,
    });
  }
  return pr;
}

// ── run lock ───────────────────────────────────────────────────────────────────────────────────────

const lockFile = () => join(stateDir(), "run.json");
export const readLock = () => readJson<RunRecord>(lockFile());

/**
 * The lock with what its run did since it started; records the end once it shows (the skill's `run-end`,
 * or its session is gone). `active`: not ended.
 */
function evaluateLock(
  cache: ProjectCache,
  agents: Agent[] | null,
  flowsOf: Map<string, Flow[]>,
  procs: LoopProc[],
  now: number,
): { lock: RunRecord | null; progress: Progress | null; active: boolean } {
  const lock = readLock();
  if (!lock) return { lock: null, progress: null, active: false };
  const project = cache.projects.find((p) => p.slug === lock.slug);
  const progress = project ? readProgress(project.gitCommonDir, Date.parse(lock.startedAt)) : null;
  if (lock.endedAt) return { lock, progress, active: false };
  const flow = project ? lockFlow(lock, flowsOf.get(project.gitCommonDir) ?? []) : undefined;
  let changed = false;
  const cwd = flow?.worktree ?? progress?.loop?.cwd;
  if (cwd && lock.cwd !== cwd) {
    lock.cwd = cwd;
    changed = true;
  }
  const session = agents?.find((a) => a.pane === lock.pane);
  const end =
    flow?.outcome === "ok" || progress?.runEnd?.result === "ok"
      ? "fertig"
      : flow?.outcome === "aborted" || progress?.runEnd
        ? "abgebrochen"
        : agents && !session
          ? "Sitzung geschlossen"
          : agents && stalled(flow, session, procs, lock.cwd, now)
            ? "unterbrochen"
            : null;
  if (end) {
    lock.endedAt = new Date(now).toISOString();
    lock.endReason = end;
    changed = true;
  }
  if (changed) writeJson(lockFile(), lock);
  return { lock, progress, active: !lock.endedAt };
}

/**
 * A run that stopped without saying so – the machine restarted, its session was killed mid-turn: its flow is quiet
 * (no live pass, no event for two hours), no loop process works in its folder, and its session sits idle (herdr
 * brings sessions back after a restart, so „the session is gone“ never shows). Without a flow nothing tells.
 */
function stalled(
  flow: Flow | null | undefined,
  session: Agent | undefined,
  procs: LoopProc[],
  cwd: string | null,
  now: number,
): boolean {
  if (!flow || flowLive(flow, now, hostname())) return false;
  if (session?.status === "working" || session?.status === "blocked") return false;
  const folder = flow.worktree ?? cwd;
  return !procs.some((p) => p.cwd === folder);
}

/** The board's run's flow: the newest one of its project started at or after the lock. */
const lockFlow = (lock: RunRecord, flows: Flow[]) =>
  flows.find((f) => Date.parse(f.startedAt) >= Date.parse(lock.startedAt));

// ── track locks ────────────────────────────────────────────────────────────────────────────────────

/** A track's run (`<state>/sandcastle/tracks/<slug>__<id>.json`): its run record, its track and segment. */
export interface TrackLock extends RunRecord {
  track: string;
  /** the segment's issues: the only ones the run got */
  order: number[];
  /** what the skill took as its scope: stories and stand-alone issues */
  scope: number[];
}

const tracksDir = () => join(stateDir(), "tracks");
const trackLockFile = (slug: string, id: string) => join(tracksDir(), trackLockName(slug, id));

/** The board's run lock and every track lock as stored – no scan, their ends as `status` last recorded them. */
export function readRunLocks(): RunRecord[] {
  const tracks = listDir(tracksDir())
    .filter((n) => n.endsWith(".json"))
    .map((n) => readJson<TrackLock>(join(tracksDir(), n)));
  return [readLock(), ...tracks].filter(
    (l): l is RunRecord => typeof l?.pane === "string" && typeof l.startedAt === "string",
  );
}

export interface TrackRun {
  lock: TrackLock;
  /** the run's flow, matched to its segment (laufplan.ts trackFlow) */
  flow: Flow | null;
  active: boolean;
}

/**
 * The track locks (or the one of `only`) with their flows; records the cwd and the end once they show: flow ok →
 * „fertig“, failed or aborted → „abgebrochen“, session gone → „Sitzung geschlossen“, stopped without a word →
 * „unterbrochen“.
 */
function evaluateTrackLocks(
  cache: ProjectCache,
  agents: Agent[] | null,
  flowsOf: Map<string, Flow[]>,
  procs: LoopProc[],
  now: number,
  only?: { slug: string; id: string },
): TrackRun[] {
  const names = only ? [trackLockName(only.slug, only.id)] : listDir(tracksDir());
  const out: TrackRun[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const file = join(tracksDir(), name);
    const lock = readJson<TrackLock>(file);
    if (!lock?.slug || typeof lock.track !== "string" || !Array.isArray(lock.order)) continue;
    const project = cache.projects.find((p) => p.slug === lock.slug);
    const flows = (project && flowsOf.get(project.gitCommonDir)) ?? [];
    const session = agents?.find((a) => a.pane === lock.pane);
    const flow = trackFlow(lock, flows, session?.cwd ?? null) ?? null;
    if (!lock.endedAt) {
      let changed = false;
      if (flow?.worktree && lock.cwd !== flow.worktree) {
        lock.cwd = flow.worktree;
        changed = true;
      }
      const end =
        flow?.outcome === "ok"
          ? "fertig"
          : flow?.outcome
            ? "abgebrochen"
            : agents && !session
              ? "Sitzung geschlossen"
              : agents && stalled(flow, session, procs, lock.cwd, now)
                ? "unterbrochen"
                : null;
      if (end) {
        lock.endedAt = new Date(now).toISOString();
        lock.endReason = end;
        changed = true;
      }
      if (changed) writeJson(file, lock);
    }
    out.push({ lock, flow, active: !lock.endedAt });
  }
  return out;
}

/** A track's last run (its end recorded once it shows), with the loop processes and herdr's agents it was judged by. */
export async function lastTrackRun(
  cache: ProjectCache,
  project: Project,
  id: string,
  deps: Deps,
  now: number,
): Promise<{ last: TrackRun | undefined; agents: Agent[] | null; procs: LoopProc[] }> {
  const [agents, procs] = await Promise.all([
    deps.agents !== undefined ? deps.agents : herdrAgents(),
    deps.procs ?? loopProcesses(),
  ]);
  const flowsOf = readFlows([project.gitCommonDir], flowsCacheFile(), now, ["batch"]);
  const [last] = evaluateTrackLocks(cache, agents, flowsOf, procs, now, { slug: project.slug, id });
  return { last, agents, procs };
}

/** The id of a track's current lock; null: none. */
export const trackLockId = (slug: string, track: string): string | null =>
  readJson<TrackLock>(trackLockFile(slug, track))?.id ?? null;

/** The background jobs of a track's „Aufräumen“ (trackclean.ts): their kind and key. */
export const TRACK_CLEAN_KIND = "trackclean";
export const trackCleanKey = (slug: string, track: string) => `${slug}#${track}`;

/** What `advance` answers while the track's cleanup works: not a halt, the autopilot tries again later. */
export const CLEANING = "Diese Spur räumt gerade ihren letzten Lauf auf.";

/** Whether a cleanup of the track waits or works: a failed one acts no more (its retry checks the lock first). */
function cleaning(slug: string, track: string): boolean {
  const job = new JobQueue(TRACK_CLEAN_KIND, async () => {}).get(trackCleanKey(slug, track));
  return job?.phase === "queued" || (job?.phase === "running" && alive(job.pid));
}

/**
 * A cleaned-up run's story goes back to „Bereit“: its issues leave the track's segments, the track forgets the run
 * (halt, ran) and stops (auto off), the issues' test flags go, and the run's lock – only while it is still this
 * run's, a newer start keeps its own.
 */
export function releaseTrackStory(
  gitCommonDir: string,
  slug: string,
  track: string,
  lockId: string,
  order: number[],
): void {
  updateTrack(gitCommonDir, track, (t) => {
    t.segments = t.segments.map((s) => s.filter((n) => !order.includes(n))).filter((s) => s.length);
    t.halt = null;
    t.ran = null;
    t.auto = false;
  });
  writeQueue(gitCommonDir, { tickets: Object.fromEntries(order.map((n) => [String(n), null])) });
  const file = trackLockFile(slug, track);
  if (readJson<TrackLock>(file)?.id === lockId) rmSync(file, { force: true });
}

// ── status ─────────────────────────────────────────────────────────────────────────────────────────

/** percent = merged + failed of all, rounded (pure). */
export function progressOf(issues: RunIssue[]): RunProgress {
  const count = (...phases: Phase[]) => issues.filter((i) => phases.includes(i.phase)).length;
  const merged = count("merged");
  const failed = count("failed", "no-commits");
  return {
    total: issues.length,
    merged,
    failed,
    active: count("building", "reviewing"),
    queued: count("queued", "planned"),
    percent: Math.round((100 * (merged + failed)) / Math.max(issues.length, 1)),
  };
}

interface RunInput {
  cwd: string;
  logs: LogFile[];
  procs: LoopProc[];
  project: Project | null;
  /** the lock (the legacy machine lock or a track's), when it belongs to this folder */
  lock: RunRecord | TrackLock | null;
  lockActive: boolean;
  agents: Agent[] | null;
  since: number;
  now: number;
  prLookup: boolean;
  /** the batch flow matched to this run */
  flow: Flow | null;
  /** the flow still goes on (flows.ts flowLive) */
  flowLive: boolean;
}

/** An assignment of a batch flow as an issue phase (pure). */
export function flowPhase(x: Flow["assignments"][number]): { phase: Phase; reason: string | null } {
  if (x.result === "merged") return { phase: "merged", reason: null };
  // the implementer rejects its own assignment when it brought no commits (ereignis-vertrag.md)
  if (x.result === "rejected" && x.by === "implementer")
    return { phase: "no-commits", reason: x.reason };
  if (x.result !== "running") return { phase: "failed", reason: x.reason ?? "nicht gemergt" };
  if (x.role === "implementer") return { phase: "building", reason: null };
  if (x.role === "reviewer" || x.role === "merger" || x.reviewed)
    return { phase: "reviewing", reason: null };
  return { phase: "planned", reason: null };
}

/** One run: a working folder with a loop process, the board's lock, or logs from the last day. */
function buildRun(a: RunInput): Run {
  const facts = gitFacts(a.cwd);
  const proc = [...a.procs].sort((x, y) => x.start - y.start)[0];
  const env: Record<string, string> = Object.assign({}, ...a.procs.map((p) => p.env));
  const alive = a.procs.length > 0 || a.logs.some((l) => l.active);
  const p = a.project;

  const progress = p ? readProgress(p.gitCommonDir, a.since, a.cwd) : null;
  const branch = facts?.branch ?? a.flow?.branch ?? progress?.loop?.branch ?? "";
  // a track's run has a fixed scope: the loop's queue mode is never used for it
  const track = a.lock && "track" in a.lock ? a.lock : null;
  const queueMode =
    env.SANDCASTLE_STORY_IDS === "queue" || !!progress?.loop || (!!a.lock && !track);
  const queue: Pick<QueueState, "order" | "tickets"> = p
    ? readQueue(p.gitCommonDir)
    : { order: [], tickets: {} };

  // each issue's implementer/reviewer run in the window, read once
  const byIssue = new Map<number, LogFile[]>();
  for (const l of a.logs)
    if (l.issue !== null) byIssue.set(l.issue, [...(byIssue.get(l.issue) ?? []), l]);
  const issueRuns = new Map<
    number,
    { implementer: IssueLogRun | null; reviewer: IssueLogRun | null }
  >();
  for (const [n, logs] of byIssue) {
    const of = (role: LogRole) => {
      const f = logs.find((l) => l.role === role);
      const r = f ? issueLogRun(f, a.since) : null;
      return r?.inWindow ? r : null;
    };
    const runs = { implementer: of("implementer"), reviewer: of("reviewer") };
    if (runs.implementer || runs.reviewer) issueRuns.set(n, runs);
  }
  /** an issue between pick and merge: building or reviewing while the loop runs, else how it ended */
  const unfinished = (n: number): { phase: Phase; reason: string | null } => {
    const { implementer = null, reviewer = null } = issueRuns.get(n) ?? {};
    if (alive)
      return { phase: reviewer ? "reviewing" : implementer ? "building" : "planned", reason: null };
    if (!reviewer && !implementer) return { phase: "planned", reason: null };
    if (implementer?.commits === false) return { phase: "no-commits", reason: null };
    return {
      phase: "failed",
      reason: reviewer?.error ?? implementer?.error ?? "nicht gemergt",
    };
  };
  const text = (role: LogRole) =>
    a.logs
      .filter((l) => l.role === role)
      .map((f) => sectionsSince(readTail(f.path, 4 * 1024 * 1024), a.since))
      .join("\n");
  const plannerText = text("planner");
  const mergerText = text("merger");

  const issues = new Map<number, { title: string | null; phase: Phase; reason: string | null }>();
  if (a.flow) {
    for (const x of a.flow.assignments) issues.set(x.id, { title: x.title, ...flowPhase(x) });
    if (queueMode && (alive || a.lockActive || a.flowLive))
      for (const n of queue.order)
        if (!issues.has(n)) issues.set(n, { title: null, phase: "queued", reason: null });
  } else if (queueMode && progress) {
    for (const n of progress.picked) issues.set(n, { title: null, ...unfinished(n) });
    for (const [n, reason] of progress.failed)
      issues.set(n, { title: null, phase: "failed", reason });
    for (const n of progress.noCommits)
      issues.set(n, { title: null, phase: "no-commits", reason: null });
    for (const n of progress.merged) issues.set(n, { title: null, phase: "merged", reason: null });
    for (const [n, t] of progress.titles) {
      const i = issues.get(n);
      if (i) i.title = t;
    }
    // what the board queued and the loop has not picked yet – only while this run goes on
    if (alive || a.lockActive)
      for (const n of queue.order)
        if (!issues.has(n)) issues.set(n, { title: null, phase: "queued", reason: null });
  } else {
    const planned = plannedIssues(plannerText);
    const merged = mergedIssues(mergerText);
    for (const n of new Set([...planned.keys(), ...issueRuns.keys()]))
      issues.set(n, {
        title: planned.get(n) ?? null,
        ...(merged.has(n) ? { phase: "merged" as Phase, reason: null } : unfinished(n)),
      });
  }
  // what the track's segment holds and the run has not taken up yet – only while it goes on
  if (track && (alive || a.lockActive || a.flowLive))
    for (const n of track.order)
      if (!issues.has(n)) issues.set(n, { title: null, phase: "queued", reason: null });

  const list: RunIssue[] = [...issues.entries()].map(([n, i]) => ({
    n,
    ...i,
    logs: (byIssue.get(n) ?? []).sort((x, y) =>
      x.role === "implementer" ? -1 : y.role === "implementer" ? 1 : 0,
    ),
    flags: queue.tickets[String(n)] ?? null,
  }));
  const order = new Map((track?.order ?? queue.order).map((n, i) => [n, i]));
  const rank: Record<Phase, number> = {
    building: 0,
    reviewing: 0,
    planned: 1,
    queued: 2,
    merged: 3,
    "no-commits": 3,
    failed: 3,
  };
  list.sort(
    (x, y) =>
      rank[x.phase] - rank[y.phase] ||
      (order.get(x.n) ?? Number.MAX_SAFE_INTEGER) - (order.get(y.n) ?? Number.MAX_SAFE_INTEGER) ||
      x.n - y.n,
  );

  // the session running the skill: the lock's, else an agent working in this folder
  const lockPane = a.lock ? (a.agents?.find((x) => x.pane === a.lock?.pane) ?? null) : null;
  const here = (a.agents ?? []).filter((x) => x.cwd === a.cwd && x.kind !== "unknown");
  const agent =
    lockPane ??
    here.find((x) => x.status === "blocked" || x.status === "working") ??
    here[0] ??
    null;
  const pane = agent?.pane ?? (a.lockActive ? (a.lock?.pane ?? null) : null);
  const blocked = agent?.status === "blocked";
  const busy = agent?.status === "working" || blocked;
  // with a flow: running while the sandcastle stage runs, then the skill's checks/PR/deploy
  const sandcastleStage = a.flow?.stages.find((s) => s.stage === "sandcastle")?.state;
  const flowStatus: RunStatus | null =
    a.flow && a.flowLive
      ? sandcastleStage === "ok" || sandcastleStage === "failed" || sandcastleStage === "skipped"
        ? "loop-ended"
        : "running"
      : null;
  let status: RunStatus;
  // the skill said it is through (flow outcome, run-end event, the board's lock closed): what the session does
  // afterwards – waiting for another PR, answering follow-ups – is no longer this run
  const through = !!a.flow?.outcome || !!progress?.runEnd || !!a.lock?.endedAt;
  // the board's run whose own session sits idle (its turn ended – interrupted, an error, a cancelled question)
  // while no loop works: nothing moves until someone answers there, so it waits for you rather than runs. The
  // first minute is the session starting up.
  const stuck =
    (lockPane?.status === "idle" || lockPane?.status === "done") &&
    !!a.lock &&
    a.now - Date.parse(a.lock.startedAt) > 60_000;
  if (alive) status = blocked ? "waiting" : "running";
  else if (a.lockActive)
    status =
      blocked || stuck ? "waiting" : (flowStatus ?? (progress?.loop ? "loop-ended" : "running"));
  else if (flowStatus) status = blocked ? "waiting" : flowStatus;
  else if (busy && !through) status = blocked ? "waiting" : "loop-ended";
  else status = "ended";

  const starts = [
    ...runStarts(plannerText),
    ...runStarts(mergerText),
    ...[...issueRuns.values()].flatMap((r) => [r.implementer?.started, r.reviewer?.started]),
  ].filter((t): t is number => !!t && t >= a.since);
  const startedAt = proc
    ? iso(proc.start)
    : a.lock
      ? a.lock.startedAt
      : a.flow?.startedAt
        ? a.flow.startedAt
        : starts.length
          ? iso(Math.min(...starts))
          : a.logs.length
            ? iso(Math.min(...a.logs.map((l) => l.mtime)))
            : null;
  const lastWrite = a.logs.length ? Math.max(...a.logs.map((l) => l.mtime)) : null;
  // the loop's end: with a flow its sandcastle stage's end
  const flowEnd = a.flow
    ? (a.flow.stages.find((s) => s.stage === "sandcastle")?.endedAt ?? a.flow.endedAt)
    : null;
  const endedAt = alive
    ? null
    : (a.lock?.endedAt ?? flowEnd ?? (a.flowLive ? null : lastWrite ? iso(lastWrite) : null));

  const cfg = a.lock?.config;
  const loopEnv = Object.keys(env).length > 0;
  const agentKey = env.SANDCASTLE_AGENT ?? cfg?.agent ?? (loopEnv ? "opus-5.5" : null);
  const preset = p?.agents.find((x) => x.key === agentKey);
  const model = env.SANDCASTLE_MODEL ?? cfg?.model ?? preset?.model ?? null;
  const provider = env.SANDCASTLE_PROVIDER ?? cfg?.provider ?? null;
  const parallel = Number(
    env.SANDCASTLE_MAX_PARALLEL ?? cfg?.parallel ?? (loopEnv ? 1 : Number.NaN),
  );
  const issueIds = env.SANDCASTLE_ISSUE_IDS ? ` + #${env.SANDCASTLE_ISSUE_IDS}` : "";

  return {
    id: sha1(a.cwd).slice(0, 12),
    slug: p?.slug ?? null,
    project: p?.name ?? a.lock?.project ?? basename(a.cwd),
    cwd: a.cwd,
    branch,
    alive,
    pid: proc?.pid ?? null,
    startedAt,
    endedAt,
    source: a.lock ? "hollr" : "manual",
    pane,
    status,
    config: {
      agent: agentKey,
      agentLabel:
        preset?.label ??
        (agentKey === "custom" && provider ? `${provider} · ${model ?? "?"}` : agentKey),
      model,
      parallel: Number.isInteger(parallel) && parallel > 0 ? parallel : null,
      scope: env.SANDCASTLE_STORY_IDS
        ? `${env.SANDCASTLE_STORY_IDS}${issueIds}`
        : track
          ? track.scope.join(",")
          : a.lock
            ? "queue"
            : null,
      // locks written before the test choice existed have none
      test: cfg?.test ?? null,
      session: a.lock?.session ?? null,
    },
    issues: list,
    progress: progressOf(list),
    pr:
      progress?.runEnd?.pr ??
      (a.flow ? flowPr(a.flow) : null) ??
      (branch && branch !== p?.defaultBranch
        ? cachedPr(p?.slug ?? null, a.cwd, branch, a.now, a.prLookup)
        : null),
    logs: a.logs.filter((l) => l.issue === null),
    flow: a.flow,
    agent: null,
    track: track ? { slug: track.slug, id: track.track } : null,
  };
}

/** Repo (git common dir) → project, clones of a slug included. */
function projectsByCommon(cache: ProjectCache): Map<string, Project> {
  const byCommon = new Map<string, Project>();
  const projectsBySlug = new Map(cache.projects.map((p) => [p.slug, p]));
  for (const c of cache.checkouts) {
    const p = projectsBySlug.get(c.slug);
    if (p) byCommon.set(c.gitCommonDir, p);
  }
  for (const p of cache.projects) if (!p.error) byCommon.set(p.gitCommonDir, p);
  return byCommon;
}

/** Working folders runs and grills can live in: project roots, their worktrees, herdr's worktrees. */
function candidateDirs(cache: ProjectCache, byCommon: Map<string, Project>): Set<string> {
  const dirs = new Set<string>();
  const roots = [...cache.checkouts.map((c) => c.root), ...cache.projects.map((p) => p.root)];
  for (const root of new Set(roots)) {
    dirs.add(root);
    for (const w of listDir(join(root, ".herdr", "worktrees")))
      dirs.add(join(root, ".herdr", "worktrees", w));
  }
  for (const common of byCommon.keys()) for (const w of worktreesOf(common)) dirs.add(w);
  const herdrRoot = join(home(), ".herdr", "worktrees");
  for (const proj of listDir(herdrRoot))
    for (const w of listDir(join(herdrRoot, proj))) dirs.add(join(herdrRoot, proj, w));
  return dirs;
}

const grillsFile = () => join(stateDir(), "grills.json");

function grillsOf(a: {
  cache: ProjectCache;
  byCommon: Map<string, Project>;
  /** git common dir → its skill flows */
  skillFlows: Map<string, Flow[]>;
  agents: Agent[] | null;
  labels: Map<string, string[]>;
  now: number;
  /** done grills last updated longer ago drop out (default 24 h; tidy wants older ones too) */
  doneTtl?: number;
}): Grill[] {
  const known = new Map<string, { slug: string; name: string } | null>();
  const flows = [...a.skillFlows].flatMap(([common, list]) => {
    const p = a.byCommon.get(common);
    return p ? list.map((flow) => ({ slug: p.slug, name: p.name, root: p.root, flow })) : [];
  });
  return collectGrills({
    flows,
    agents: a.agents,
    labels: a.labels,
    records: readGrillRecords(grillsFile()),
    projectOf: (cwd) => {
      if (!known.has(cwd)) {
        const facts = gitFacts(cwd);
        const p = facts ? a.byCommon.get(facts.commonDir) : undefined;
        known.set(cwd, p ? { slug: p.slug, name: p.name } : null);
      }
      return known.get(cwd) ?? null;
    },
    nameOf: (slug) => a.cache.projects.find((p) => p.slug === slug)?.name ?? null,
    now: a.now,
    ...(a.doneTtl ? { doneTtl: a.doneTtl } : {}),
  });
}

const flowsCacheFile = () => join(stateDir(), "flows.json");

/** Splits flows of several kinds by kind (a flow without a `flow.kind` counts as its file's). */
function flowsOfKind(all: Map<string, Flow[]>, kind: "batch" | "skill"): Map<string, Flow[]> {
  const kindOf = (f: Flow) => f.kind || (basename(f.file).startsWith("skill-") ? "skill" : "batch");
  return new Map(
    [...all].map(([common, flows]) => [common, flows.filter((f) => kindOf(f) === kind)]),
  );
}

/** All runs on this machine: loop processes, the lock's run, folders with logs from the last 24 h, batch flows. */
async function scan(
  deps: Deps,
  opts: { agents: boolean; grillTtl?: number; cleanups?: Map<string, TrackCleanup> },
): Promise<{
  runs: Run[];
  lock: RunRecord | null;
  /** the track locks running or ended within a day, and older ended ones something is left of (`leftOver`) */
  tracks: { slug: string; id: string; lock: TrackLock }[];
  grills: Grill[];
  /** git common dir → its batch flows, and the projects by common dir (the tidy pass) */
  batchFlows: Map<string, Flow[]>;
  byCommon: Map<string, Project>;
}> {
  const now = deps.now ?? Date.now();
  const [cache, procs, agents, labels] = await Promise.all([
    projectCache(deps),
    deps.procs ? Promise.resolve(deps.procs) : loopProcesses(),
    !opts.agents
      ? Promise.resolve(null)
      : deps.agents !== undefined
        ? Promise.resolve(deps.agents)
        : herdrAgents(),
    !opts.agents ? Promise.resolve(null) : (deps.labels ?? herdrLabels()),
  ]);
  const byCommon = projectsByCommon(cache);
  const allFlows = readFlows(byCommon.keys(), flowsCacheFile(), now, ["batch", "skill"]);
  const flowsOf = flowsOfKind(allFlows, "batch");
  const host = hostname();
  const { lock, active } = opts.agents
    ? evaluateLock(cache, agents, flowsOf, procs, now)
    : { lock: readLock(), active: !readLock()?.endedAt };
  const lockActive = !!lock && active;
  const allTrackRuns = evaluateTrackLocks(cache, agents, flowsOf, procs, now);
  const trackRuns = allTrackRuns.filter(
    (t) => t.active || Date.parse(t.lock.endedAt ?? "") >= now - DAY,
  );
  // the board's runs: the tracks' (with their flows), then the legacy machine lock
  const board: { lock: RunRecord | TrackLock; active: boolean; flow: Flow | null | undefined }[] = [
    ...trackRuns,
    ...(lock ? [{ lock, active: lockActive, flow: undefined }] : []),
  ];

  // candidate folders: cheap to list, most have no recent logs
  const roots = candidateDirs(cache, byCommon);
  const dirs = new Set<string>();
  for (const p of procs) if (p.cwd) dirs.add(p.cwd);
  for (const b of board) if (b.active) dirs.add(b.lock.cwd ?? b.lock.root);
  for (const d of roots) dirs.add(d);
  // a flow's worktree is a run from its first event on, before any log exists
  for (const flows of flowsOf.values())
    for (const f of flows)
      if (f.worktree && Date.parse(f.updatedAt) >= now - DAY && existsSync(f.worktree))
        dirs.add(f.worktree);

  const entries: (RunInput & { flows: Flow[]; lockFlow: Flow | null | undefined })[] = [];
  for (const cwd of dirs) {
    const own = procs.filter((p) => p.cwd === cwd);
    const held = board.filter((b) => (b.lock.cwd ?? b.lock.root) === cwd);
    const ours = held.find((b) => b.active) ?? held[0];
    const isLockDir = !!ours?.active;
    const mine = ours?.lock ?? null;
    const proc = [...own].sort((x, y) => x.start - y.start)[0];
    // a process or the board's run bound the window, else a day of logs counts
    const since = proc
      ? proc.start - 5000
      : mine && (isLockDir || Date.parse(mine.startedAt) >= now - DAY)
        ? Date.parse(mine.startedAt)
        : now - DAY;
    const facts = gitFacts(cwd);
    const flows = (facts && flowsOf.get(facts.commonDir)) ?? [];
    const here = flows.find((f) => f.worktree === cwd && Date.parse(f.updatedAt) >= since);
    const logs = listLogs(cwd, since, now);
    if (!own.length && !isLockDir && !logs.length && !here) continue;
    entries.push({
      cwd,
      logs,
      procs: own,
      project: (facts && byCommon.get(facts.commonDir)) ?? null,
      // the board's live lock is this run, also when its loop process started minutes after it (the session first
      // sets up the worktree): without it the run loses its session pane and the apps list the session apart
      lock: mine && (isLockDir || Date.parse(mine.startedAt) >= since - 5000) ? mine : null,
      lockActive: isLockDir,
      agents,
      since,
      now,
      prLookup: deps.prLookup ?? true,
      flow: here ?? null,
      flowLive: false,
      flows,
      lockFlow: ours?.flow,
    });
  }
  // flow → run: its worktree, else a track's run gets the flow of its segment and the legacy lock the flow
  // started after it, else the newest unfinished one still going
  const claimed = new Set(entries.map((e) => e.flow));
  const claim = (e: (typeof entries)[number], pick: (f: Flow) => boolean) => {
    if (e.flow) return;
    e.flow = e.flows.find((f) => !claimed.has(f) && pick(f)) ?? null;
    claimed.add(e.flow);
  };
  for (const e of entries) if (e.lockFlow) claim(e, (f) => f === e.lockFlow);
  for (const e of entries) {
    const l = e.lock;
    if (l && e.lockFlow === undefined) claim(e, (f) => f === lockFlow(l, e.flows));
  }
  for (const e of entries) claim(e, (f) => !f.outcome && flowLive(f, now, host));
  const runs = entries.map(({ flows: _, lockFlow: _f, ...e }) =>
    buildRun({ ...e, flowLive: !!e.flow && flowLive(e.flow, now, host) }),
  );
  // without a flow log the agent's own words are the only report of where a running run stands
  for (const r of runs) {
    if (r.status === "ended" || !r.pane) continue;
    const file = agents?.find((x) => x.pane === r.pane)?.sessionFile;
    if (file) r.agent = agentNote(file);
  }
  runs.sort(
    (a, b) =>
      Number(b.alive) - Number(a.alive) ||
      Number(b.status !== "ended") - Number(a.status !== "ended") ||
      (b.startedAt ?? "").localeCompare(a.startedAt ?? ""),
  );
  const grills = labels
    ? grillsOf({
        cache,
        byCommon,
        skillFlows: flowsOfKind(allFlows, "skill"),
        agents,
        labels,
        now,
        ...(opts.grillTtl ? { doneTtl: opts.grillTtl } : {}),
      })
    : [];
  // an older ended run stays listed while something of it is left – its story still on the track or the track halted
  // on it (the board offers „Aufräumen“ there), or its cleanup job
  const queues = new Map<string, QueueState>();
  const leftOver = (l: TrackLock) => {
    if (opts.cleanups?.has(`${l.slug}#${l.track}`)) return true;
    const p = cache.projects.find((x) => x.slug === l.slug);
    if (!p) return false;
    const q = queues.get(p.gitCommonDir) ?? readQueue(p.gitCommonDir);
    queues.set(p.gitCommonDir, q);
    const t = q.tracks.find((x) => x.id === l.track);
    return !!t && (!!t.halt || t.segments.some((s) => s.some((n) => l.order.includes(n))));
  };
  const tracks = allTrackRuns
    .filter((t) => trackRuns.includes(t) || leftOver(t.lock))
    .map((t) => ({ slug: t.lock.slug, id: t.lock.track, lock: t.lock }));
  return { runs, lock: lockActive ? lock : null, tracks, grills, batchFlows: flowsOf, byCommon };
}

/** The run agent's last answer and current tool, read from the session log's tail only (logs grow to MBs). */
export function agentNote(file: string, tailBytes = 256 * 1024): AgentNote | null {
  let text: string;
  try {
    const size = statSync(file).size;
    const start = Math.max(0, size - tailBytes);
    const buf = Buffer.alloc(size - start);
    const fd = openSync(file, "r");
    try {
      readSync(fd, buf, 0, buf.length, start);
    } finally {
      closeSync(fd);
    }
    text = buf.toString("utf8");
    // the first line may be cut
    if (start > 0) text = text.slice(text.indexOf("\n") + 1);
  } catch {
    return null;
  }
  let doing: string | null = null;
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    for (const ev of parseEntry(line).reverse()) {
      if (ev.t === "tool" && !doing && ev.intent) doing = ev.intent;
      if (ev.t === "answer" && ev.text.trim()) {
        let at: string | null = null;
        try {
          at = (JSON.parse(line) as { timestamp?: string }).timestamp ?? null;
        } catch {}
        // a teaser: the prose before a table or code block – raw pipes and fences read as noise in one paragraph
        const say = ev.text.trim();
        const prose = say.split(/\n(?=[ \t]*(?:\||```))/)[0]?.trim() ?? say;
        const cut =
          prose.length > 600
            ? `${prose.slice(0, 600)} …`
            : prose.length < say.length
              ? `${prose} …`
              : prose;
        return { say: cut, doing, at };
      }
    }
  }
  return doing ? { say: null, doing, at: null } : null;
}

// ── log tail ───────────────────────────────────────────────────────────────────────────────────────

/**
 * Bytes of a log as text: without `offset` the last `max` bytes from a line start, with `offset` (follow)
 * the bytes from there. Ends at a line end, so the returned `offset` is where the next call continues;
 * an `offset` beyond the size (the file was rewritten) reads the tail again.
 */
export function readLogText(
  path: string,
  offset?: number,
  max = 65536,
): { text: string; offset: number; size: number } {
  const size = statSync(path).size;
  const limit = Math.min(Math.max(Math.floor(max) || 65536, 1024), 1024 * 1024);
  const tail = offset === undefined || !Number.isFinite(offset) || offset > size || offset < 0;
  let start = tail ? Math.max(0, size - limit) : Math.floor(offset);
  const len = Math.min(limit, size - start);
  const buf = Buffer.alloc(len);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, len, start);
  } finally {
    closeSync(fd);
  }
  let from = 0;
  if (tail && start > 0) {
    const nl = buf.indexOf(10);
    from = nl < 0 ? len : nl + 1;
  }
  let to = len;
  const lastNl = buf.lastIndexOf(10);
  // an unfinished last line comes with the next call – unless one line fills the whole window
  if (lastNl >= from) to = lastNl + 1;
  else if (len < limit) to = from;
  const text = buf
    .subarray(from, to)
    .toString("utf8")
    .replace(ANSI, "")
    .replace(/\r(?!\n)/g, "\n");
  start += to;
  return { text, offset: start, size };
}

// ── start / release ────────────────────────────────────────────────────────────────────────────────

export const AGENT_PRESETS = [
  "opus-5.5",
  "opus-5.5-high",
  "opus-5",
  "cursor-grok",
  "cursor-composer",
];
export const PROVIDERS = ["claudeCode", "cursor", "omp"];

export function validateConfig(raw: Record<string, unknown>, project: Project): RunConfig {
  const agent = String(raw.agent ?? "");
  const known = project.agents.length ? project.agents.map((a) => a.key) : AGENT_PRESETS;
  let provider: string | null = null;
  let model: string | null = null;
  if (agent === "custom") {
    provider = String(raw.provider ?? "");
    model = String(raw.model ?? "").trim();
    if (!PROVIDERS.includes(provider))
      throw new Error(`Unbekannter Anbieter „${provider}“ (${PROVIDERS.join(", ")}).`);
    if (!RUN_MODEL_RE.test(model))
      throw new Error("Modell: nur Buchstaben, Ziffern und . : / - _ (höchstens 80 Zeichen).");
  } else if (!known.includes(agent))
    throw new Error(`Unbekannter Agent „${agent}“ (${known.join(", ")}).`);
  const parallel = Number(raw.parallel);
  if (!Number.isInteger(parallel) || parallel < 1)
    throw new Error("Parallelität muss eine ganze Zahl ab 1 sein.");
  const rawBranch = typeof raw.branch === "string" ? raw.branch.trim() : "";
  if (rawBranch && (!BRANCH_RE.test(rawBranch) || rawBranch.includes("..")))
    throw new Error(`Ungültiger Ziel-Branch „${rawBranch}“.`);
  const test = raw.test === undefined ? "none" : raw.test;
  if (!RUN_TESTS.includes(test as RunTest))
    throw new Error(`Unbekannte Testserver-Wahl „${String(test)}“ (${RUN_TESTS.join(", ")}).`);
  const split = raw.split === undefined ? "batch" : raw.split;
  if (split !== "batch" && split !== "single")
    throw new Error(`Unbekannte Aufteilung „${String(split)}“ (batch, single).`);
  return {
    agent,
    provider,
    model,
    parallel,
    test: test as RunTest,
    split,
    branch: rawBranch && rawBranch !== project.defaultBranch ? rawBranch : null,
  };
}

/** Git branch names the run accepts as target: no spaces, no leading dash. */
const BRANCH_RE = /^[\w][\w./-]{0,119}$/;

/** The skill's flag for each test-server choice. */
const TEST_FLAG: Record<RunTest, string> = {
  none: "--kein-testserver",
  note: "--no-testnote",
  instructions: "--testnote",
  video: "--screencast",
};

/**
 * The line the omp session gets: the whole skill, scope = this machine's queue – or, for a project whose loop
 * doesn't know the queue yet, the queued tickets as a fixed list (`scope`: stories and stand-alone issues; with
 * more than one, `cfg.split` decides batch or one run each; what is queued later waits for the next run).
 * In queue mode the skill reads each ticket's own flags from queue.json: a ticket that asks for the test stack
 * keeps it, so „no test server“ is not passed then. Without commit hooks `--ohne-haken` settles the skill's
 * „go on without hooks?“: it checks the commit format by hand before each push.
 */
export function skillPrompt(
  projectName: string,
  cfg: RunConfig,
  ticketWantsDeploy: boolean,
  scope?: number[],
  commitHooks = true,
): string {
  const agentArg = cfg.agent === "custom" ? `custom:${cfg.provider}:${cfg.model}` : cfg.agent;
  const fixed = !!scope?.length;
  // one story (or one stand-alone issue) is one run anyway: batch or single only when there are several
  const umfang = scope?.length
    ? `${scope.join(",")}${scope.length > 1 ? (cfg.split === "single" ? " --einzeln" : " --batch") : ""}`
    : "warteschlange";
  const test = cfg.test === "none" && !fixed && ticketWantsDeploy ? "" : ` ${TEST_FLAG[cfg.test]}`;
  return [
    `/skill:lul-workr-run-sandcastle ${projectName} ${agentArg} ${cfg.parallel} ${umfang}`,
    test,
    cfg.branch ? ` --ziel-branch ${cfg.branch}` : "",
    commitHooks ? "" : " --ohne-haken",
  ].join("");
}

/** `## Parent` of an issue body: the story a child belongs to. */
export function parentOf(body: string): number | null {
  const lines = body.split("\n");
  const at = lines.findIndex((l) => /^##\s*Parent\s*$/i.test(l.trim()));
  if (at < 0) return null;
  for (const l of lines.slice(at + 1)) {
    if (/^##\s/.test(l.trim())) break;
    const n = l.match(/#(\d+)/);
    if (n) return Number(n[1]);
  }
  return null;
}

/** Queued issues → what the skill takes as its scope: a child's story, a stand-alone issue itself; in queue order. */
export function fixedScope(order: number[], parents: Map<number, number | null>): number[] {
  const out: number[] = [];
  for (const n of order) {
    const s = parents.get(n) ?? n;
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

async function ghParents(p: Project, numbers: number[]): Promise<Map<number, number | null>> {
  const parents = new Map<number, number | null>();
  await Promise.all(
    numbers.map(async (n) => {
      const r = await run(["gh", "issue", "view", String(n), "--repo", p.slug, "--json", "body"], {
        timeoutMs: 30_000,
      });
      let body = "";
      try {
        body = r.ok ? ((JSON.parse(r.out) as { body?: string }).body ?? "") : "";
      } catch {}
      parents.set(n, parentOf(body));
    }),
  );
  return parents;
}

/** Held while a start runs: two clicks at once must not both pass the "nothing running yet" check. */
function takeStartLock(
  name = "run-start.lock",
  busy = "Ein Lauf wird gerade gestartet.",
): () => void {
  const lock = join(stateDir(), name);
  mkdirSync(stateDir(), { recursive: true });
  // a start takes at most ~1 min; older locks are left over from a crash
  if (Date.now() - mtimeOf(lock) > 180_000) rmSync(lock, { recursive: true, force: true });
  try {
    mkdirSync(lock);
  } catch {
    throw new Error(busy);
  }
  return () => rmSync(lock, { recursive: true, force: true });
}

async function ghQueued(p: Project): Promise<number[] | null> {
  const r = await run(
    [
      "gh",
      "issue",
      "list",
      "--repo",
      p.slug,
      "--state",
      "open",
      "--label",
      p.labels.queue,
      "--limit",
      "500",
      "--json",
      "number,labels",
    ],
    { timeoutMs: 30_000 },
  );
  if (!r.ok) return null;
  try {
    const list = JSON.parse(r.out) as { number: number; labels: { name: string }[] }[];
    return list
      .filter((i) => !i.labels.some((l) => l.name === p.labels.story))
      .map((i) => i.number);
  } catch {
    return null;
  }
}

/** The model and thinking level a session Hollr starts begins with; absent = omp's defaults. `env`: extra
 *  environment of the session (a run's `SANDCASTLE_THINKING` for the loop it starts); `config`: an omp config
 *  overlay with the fallback chain for when the model's quota runs out (models.ts fallbackOverlay). */
export interface SessionAgent {
  model?: string;
  level?: string;
  env?: Record<string, string>;
  config?: string;
}

/** The omp session of a start; `exec`: herdr's CLI (tests inject it). */
export async function heardSession(
  cwd: string,
  label: string,
  prompt: string,
  origin: SpaceOrigin,
  agent: SessionAgent = {},
  exec: Exec = execHerdr,
): Promise<string> {
  const herdr = new Herdr(exec);
  // in the background: a start from the phone must not pull the Mac's herdr to that tab
  const pane = await newChat(
    herdr,
    exec,
    {
      kind: "omp",
      cwd,
      label,
      focus: false,
      origin,
      ...(agent.model ? { model: agent.model } : {}),
      ...(agent.level ? { level: agent.level } : {}),
    },
    { env: agent.env, ...(agent.config ? { args: [`--config=${agent.config}`] } : {}) },
  );
  try {
    await promptWhenReady(herdr, pane, prompt);
  } catch (err) {
    // a session without its prompt does nothing, and every retry would leave another one behind
    await exec(["pane", "close", pane]).catch(() => {});
    throw err;
  }
  return pane;
}

/**
 * What a start would send, computed exactly as the start does: scope (queue mode, else the queued tickets as
 * stories and stand-alone issues) and the skill line. `write`: put the explicit tickets at the front of the
 * queue file (the start); without it the file stays untouched (the preview).
 */
async function planRun(
  project: Project,
  req: SandcastleRequest,
  deps: Deps,
  write: boolean,
  /** a track's segment: a fixed scope of exactly these issues, never the loop's queue mode */
  segment?: number[],
) {
  const { config, thinking } = runConfigOf(req.config, project);
  const cfg = validateConfig(config, project);
  if (project.engine !== "sandcastle")
    throw new Error(`Projekt ${project.name} nutzt den Motor ${project.engine}, nicht Sandcastle.`);
  // bundle mode: the same skill line – the skill sees the mode and runs `lul-workr sandcastle run`, which refuses a
  // range the installed lul-workr doesn't satisfy; say so before a session opens
  const installed = installedOf(deps);
  const cfgFile = readConfig(project.root);
  const required = str(cfgFile.lulWorkr) ?? null;
  if (lulWorkrMode(project.root, cfgFile) === "bundle" && !rangeSatisfied(required, installed))
    throw new Error(
      `lul-workr ${installed ?? "(nicht installiert)"} erfüllt den Bereich „${required}“ von ${project.name} nicht – unter Versionen aktualisieren.`,
    );
  // what the dialog showed, measured again: no test server without the deploy scripts, hooks for the skill line
  const facts = localFacts(project, cfgFile);
  if (!facts.testServer.ok && cfg.test !== "none")
    throw new Error(facts.testServer.reason ?? "Für dieses Projekt gibt es keinen Testserver.");
  if (segment) {
    const { tickets } = readQueue(project.gitCommonDir);
    const run: RunConfig = {
      ...cfg,
      // a ticket's own test-stack flag can't put up a server the project has no scripts for
      test: facts.testServer.ok
        ? testChoice(
            cfg.test,
            segment.map((n) => tickets[String(n)]),
          )
        : cfg.test,
      // one segment is one run, one PR
      split: "batch",
    };
    const scope = fixedScope(segment, await (deps.issueParents ?? ghParents)(project, segment));
    return {
      cfg: run,
      thinking,
      queueMode: false,
      order: segment,
      scope,
      prompt: skillPrompt(project.name, run, false, scope, facts.commitHooks),
    };
  }
  // a forked loop without queue mode (not yet „Sandcastle nachziehen“) still runs: with the queued tickets as a list
  const queueMode = await measureQueueSupport(project.root, project.defaultBranch, installed);
  // an explicit ticket list goes to the front of the queue, in the given order
  const first = positiveInts(req.tickets);
  if (Array.isArray(req.tickets) && first.length !== req.tickets.length)
    throw new Error("tickets muss eine Liste von Issue-Nummern sein.");
  const current = readQueue(project.gitCommonDir);
  const ordered = first.length
    ? [...first, ...current.order.filter((n) => !first.includes(n))]
    : current.order;
  const queue =
    write && first.length ? writeQueue(project.gitCommonDir, { order: ordered }) : current;
  const labelled = await (deps.queuedIssues ?? ghQueued)(project);
  // the explicit tickets get their queue label right before the start: they count as queued
  const order = labelled ? effectiveOrder(ordered, [...labelled, ...first]) : ordered;
  if (!order.length) throw new Error("Die Warteschlange ist leer.");
  // a ticket's own test-stack flag can't put up a server the project has no scripts for
  const wantsDeploy = facts.testServer.ok && order.some((n) => queue.tickets[String(n)]?.deploy);
  const scope = queueMode
    ? undefined
    : fixedScope(order, await (deps.issueParents ?? ghParents)(project, order));
  return {
    cfg,
    thinking,
    queueMode,
    order,
    scope: scope ?? null,
    prompt: skillPrompt(project.name, cfg, wantsDeploy, scope, facts.commitHooks),
  };
}

/** The exact skill line a start with this config and these tickets would send, and the model and level its
 *  session and build agents would get from the call or this machine's settings – nothing is started or written. */
async function previewRun(req: SandcastleRequest, deps: Deps) {
  const project = projectBySlug(await projectCache(deps), req.slug);
  const { prompt, queueMode, order, scope, cfg, thinking } = await planRun(
    project,
    req,
    deps,
    false,
  );
  return {
    prompt,
    queueMode,
    order,
    scope,
    session: (({ config: _, ...s }) => s)(await sessionAgent(req, deps, "sandcastleSession")),
    agents: { agent: cfg.agent, provider: cfg.provider, model: cfg.model, thinking },
  };
}

async function startRun(req: SandcastleRequest, deps: Deps) {
  const cache = await projectCache(deps);
  const project = projectBySlug(cache, req.slug);
  validateConfig(runConfigOf(req.config, project).config, project);
  const session = await sessionAgent(req, deps, "sandcastleSession");
  const release = takeStartLock();
  try {
    const [agents, procs] = await Promise.all([
      deps.agents !== undefined ? deps.agents : herdrAgents(),
      deps.procs ?? loopProcesses(),
    ]);
    const now = Date.now();
    const flowsOf = readFlows(projectsByCommon(cache).keys(), flowsCacheFile(), now, ["batch"]);
    const current = evaluateLock(cache, agents, flowsOf, procs, now);
    if (current.active && current.lock)
      throw new Error(`Auf diesem Rechner läuft schon ein Lauf (${current.lock.project}).`);
    const { cfg, prompt, scope, order, thinking } = await planRun(project, req, deps, true);
    // before the session starts: its events must not predate the run
    const startedAt = new Date().toISOString();
    // named after its tickets; the tidy pass adds the PR once there is one (spacetidy.ts)
    const pane = await (deps.startSession ?? heardSession)(
      project.root,
      runStartLabel(project.name, scope ?? order),
      prompt,
      "sandcastle",
      runSession(session, thinking),
    );
    const lock: RunRecord = {
      id: String(Date.parse(startedAt)),
      slug: project.slug,
      project: project.name,
      root: project.root,
      pane,
      startedAt,
      config: cfg,
      cwd: null,
      endedAt: null,
      endReason: null,
      session: runSessionOf(session),
    };
    writeJson(lockFile(), lock);
    return { lock, pane };
  } finally {
    release();
  }
}

/** Frees the lock without touching the session. */
function releaseRun() {
  const lock = readLock();
  if (lock && !lock.endedAt) {
    lock.endedAt = new Date().toISOString();
    lock.endReason = "manuell freigegeben";
    writeJson(lockFile(), lock);
  }
  return { lock: null };
}

/** Stops the board's run: Ctrl-C into its omp session (aborts the running loop), then frees the lock. */
async function stopRun(deps: Deps) {
  const lock = readLock();
  if (!lock || lock.endedAt) throw new Error("Auf diesem Rechner läuft kein Lauf aus dem Board.");
  const send =
    deps.sendKeys ?? ((pane: string, keys: string[]) => new Herdr().sendKeys(pane, keys));
  await send(lock.pane, ["ctrl+c"]);
  lock.endedAt = new Date().toISOString();
  lock.endReason = "gestoppt";
  writeJson(lockFile(), lock);
  return { lock: null };
}

export interface AdvanceResult {
  started: boolean;
  pane?: string;
  /** not started: "busy" (the track's run goes on), CLEANING (its cleanup works), "leer" (nothing left) or why the
   *  track halted */
  reason?: string;
}

export const trackIdOf = (v: unknown): string => {
  if (typeof v !== "string" || !v) throw new Error("track fehlt.");
  return v;
};

async function ghClosed(p: Project, numbers: number[]): Promise<Set<number>> {
  const closed = new Set<number>();
  await Promise.all(
    numbers.map(async (n) => {
      const r = await run(["gh", "issue", "view", String(n), "--repo", p.slug, "--json", "state"], {
        timeoutMs: 30_000,
      });
      try {
        if (r.ok && (JSON.parse(r.out) as { state?: string }).state === "CLOSED") closed.add(n);
      } catch {}
    }),
  );
  return closed;
}

/**
 * Moves a track on: the active segment's children that are still open and were not merged by the track's last
 * run start again – unless the segment advance started last left exactly those undone (the run failed: the track
 * halts, auto off) and `force` is not given. A done segment leaves the track and the next one starts. The run gets
 * a fixed scope of that segment's numbers only, with the machine's settings (or the project's defaults).
 */
async function advance(req: SandcastleRequest, deps: Deps): Promise<AdvanceResult> {
  const cache = await projectCache(deps);
  const project = projectBySlug(cache, req.slug);
  const id = trackIdOf(req.track);
  const gitCommonDir = project.gitCommonDir;
  let release: () => void;
  try {
    release = takeStartLock(`track-start-${sha1(`${project.slug}#${id}`).slice(0, 12)}.lock`);
  } catch {
    // another start of this track right now
    return { started: false, reason: "busy" };
  }
  try {
    const now = Date.now();
    const { last, agents } = await lastTrackRun(cache, project, id, deps, now);
    if (last?.active) return { started: false, reason: "busy" };
    // „Aufräumen“ of the track's last run still at work: a run started now would lose its story to the cleanup
    if (cleaning(project.slug, id)) return { started: false, reason: CLEANING };
    const queue = readQueue(gitCommonDir);
    const track = queue.tracks.find((t) => t.id === id);
    // the implicit empty track "1" of a project without stored tracks
    if (!track && id !== "1") throw new Error(`Spur ${id} gibt es in ${project.name} nicht.`);
    const active = track?.segments[0];
    if (!track || !active) return { started: false, reason: "leer" };
    const closed = await (deps.closedIssues ?? ghClosed)(project, active);
    const assignments = last?.flow?.assignments ?? [];
    const merged = new Set(assignments.filter((a) => a.result === "merged").map((a) => a.id));
    const remaining = active.filter((n) => !closed.has(n) && !merged.has(n));
    let segment = remaining;
    if (remaining.length) {
      if (req.force !== true && track.ran?.order.some((n) => remaining.includes(n))) {
        const reason = haltReason(remaining, assignments, last?.lock.endReason ?? null);
        const at = new Date().toISOString();
        updateTrack(gitCommonDir, id, (t) => {
          t.auto = false;
          t.halt = { reason, at };
        });
        return { started: false, reason };
      }
      // what is closed or merged already leaves the segment: the next look at it must not count it as undone
      if (remaining.length < active.length)
        updateTrack(gitCommonDir, id, (t) => {
          t.segments = t.segments.map((s) => (s.every((n) => active.includes(n)) ? remaining : s));
        });
    } else {
      // done: the segment leaves the track
      updateTrack(gitCommonDir, id, (t) => {
        t.segments = t.segments.filter((s) => !s.every((n) => active.includes(n)));
      });
      const next = readQueue(gitCommonDir).tracks.find((t) => t.id === id)?.segments[0];
      if (!next) return { started: false, reason: "leer" };
      segment = next;
    }
    const cfg = queue.config;
    const config = cfg
      ? {
          agent: cfg.agent,
          provider: cfg.provider,
          model: cfg.model,
          parallel: cfg.parallel,
          test: cfg.test,
          branch: cfg.branch,
        }
      : // no choice of the board's own; a stored one without an agent is filled in the same way (runConfigOf)
        { test: "none" };
    const session = await sessionAgent(req, deps, "sandcastleSession");
    const planned = await planRun(
      project,
      { op: "advance", slug: project.slug, config },
      deps,
      false,
      segment,
    );
    // always set for a segment (fixed scope)
    const scope = planned.scope ?? segment;
    const { cfg: runCfg, prompt, thinking } = planned;
    // before the session starts: its flow must not predate the run
    const startedAt = new Date().toISOString();
    const pane = await (deps.startSession ?? heardSession)(
      project.root,
      runStartLabel(project.name, scope),
      prompt,
      "sandcastle",
      runSession(session, thinking),
    );
    const lock: TrackLock = {
      id: String(Date.parse(startedAt)),
      slug: project.slug,
      project: project.name,
      root: project.root,
      pane,
      startedAt,
      config: runCfg,
      cwd: null,
      endedAt: null,
      endReason: null,
      session: runSessionOf(session),
      track: id,
      order: segment,
      scope,
    };
    writeJson(trackLockFile(project.slug, id), lock);
    updateTrack(gitCommonDir, id, (t) => {
      t.ran = { at: startedAt, order: segment, pane };
      t.halt = null;
    });
    // the run before, still sitting in its session (blocked on an error, idle after a stop): it is over – its pane
    // goes, so old sessions do not pile up on the machine. A session still working is left alone.
    const old = last?.lock.pane;
    if (
      old &&
      old !== pane &&
      inRunSpace(old) &&
      agents?.some((a) => a.pane === old && a.status !== "working")
    )
      await (deps.closeSession ?? ((p: string) => closePane(execHerdr, p)))(old).catch((err) =>
        log(
          "sandcastle",
          `alte Sitzung ${old} nicht geschlossen: ${err instanceof Error ? err.message : err}`,
        ),
      );
    return { started: true, pane };
  } finally {
    release();
  }
}

/** Stops a track's run: Ctrl-C into its session, the lock ends „gestoppt“. */
async function stopTrack(req: SandcastleRequest, deps: Deps) {
  const project = projectBySlug(await projectCache(deps), req.slug);
  const file = trackLockFile(project.slug, trackIdOf(req.track));
  const lock = readJson<TrackLock>(file);
  if (!lock || lock.endedAt) throw new Error("Auf dieser Spur läuft kein Lauf.");
  const send =
    deps.sendKeys ?? ((pane: string, keys: string[]) => new Herdr().sendKeys(pane, keys));
  // a pane in no run space is someone else's session by now (herdr reuses ids): the lock just ends
  if (inRunSpace(lock.pane)) await send(lock.pane, ["ctrl+c"]);
  lock.endedAt = new Date().toISOString();
  lock.endReason = "gestoppt";
  writeJson(file, lock);
  return { lock };
}

/**
 * The `hollr watch` step: advances tracks with `auto` and a segment whose run has ended – at most one start per
 * call, so worktrees of one machine are created one after the other. Reads only the cached projects' queue files
 * until a track qualifies. A track whose start fails halts with the error, so it is not retried every step.
 */
export async function autopilot(
  deps: Deps = {},
): Promise<{ slug: string; track: string; result: AdvanceResult }[]> {
  const cache = readJson<ProjectCache>(projectsFile());
  if (!cache?.projects) return [];
  const candidates = autopilotTracks(
    cache.projects
      .filter((p) => p.slug && !p.error)
      .map((p) => ({ slug: p.slug, queue: rawQueue(p.gitCommonDir) })),
  );
  const done: { slug: string; track: string; result: AdvanceResult }[] = [];
  for (const { slug, id } of candidates) {
    let result: AdvanceResult;
    try {
      result = await advance({ op: "advance", slug, track: id }, deps);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const project = cache.projects.find((p) => p.slug === slug);
      const at = new Date().toISOString();
      if (project)
        updateTrack(project.gitCommonDir, id, (t) => {
          t.auto = false;
          t.halt = { reason, at };
        });
      result = { started: false, reason };
    }
    done.push({ slug, track: id, result });
    if (result.started) break;
  }
  return done;
}

/** Opens an omp session grilling one ticket – at most one live grill per ticket on this machine. */
async function startGrill(
  req: SandcastleRequest,
  deps: Deps,
): Promise<{ grill: Grill; note?: string }> {
  const cache = await projectCache(deps);
  const project = projectBySlug(cache, req.slug);
  const g = validateGrillRequest(req);
  // an auto-grill that names no advisor consults this machine's (Settings › Modelle); null asks for none
  if (g.mode === "auto" && (req.advisor === undefined || req.advisor === ""))
    g.advisor = loadSettings().advisor;
  const agent = await sessionAgent(req, deps, g.mode === "auto" ? "autoGrill" : "grill");
  const ticket = g.n !== null ? `#${g.n}` : (g.key ?? "");
  const release = takeStartLock(
    `grill-start-${sha1(`${project.slug}${g.n !== null ? `#${g.n}` : `|${g.key}`}`).slice(0, 12)}.lock`,
    `Für ${ticket} wird gerade ein Grill gestartet.`,
  );
  // the same ticket: by its issue number, else (a key alone) by its key
  const same = (x: Grill) =>
    x.slug === project.slug && (g.n !== null ? x.n === g.n : x.key === g.key);
  try {
    const now = deps.now ?? Date.now();
    const [agents, labels] = await Promise.all([
      deps.agents !== undefined ? deps.agents : herdrAgents(),
      deps.labels ?? herdrLabels(),
    ]);
    const byCommon = projectsByCommon(cache);
    const skillFlows = readFlows(byCommon.keys(), flowsCacheFile(), now, ["skill"]);
    const live = grillsOf({ cache, byCommon, skillFlows, agents, labels, now }).find(
      (x) => same(x) && (x.status === "running" || x.status === "waiting" || x.status === "idle"),
    );
    if (live)
      throw new Error(
        `Für ${ticket} läuft schon ein Grill (${hostname().replace(/\.local$/, "")}).`,
      );
    const label = grillLabel(g);
    // the grill reads the main checkout: it should see what is on the server, not a stale main
    const note = await (deps.fastForward ?? fastForward)(project.root);
    const startedAt = new Date().toISOString();
    const pane = await (deps.startSession ?? heardSession)(
      project.root,
      label,
      grillPrompt(g),
      "grill",
      agent,
    );
    recordGrill(grillsFile(), { slug: project.slug, ...g, pane, startedAt }, now);
    // herdr may not list the new pane yet: it is the grill, working
    const started: Agent = {
      pane,
      kind: "omp",
      status: "working",
      title: label,
      cwd: project.root,
      workspace: "",
    };
    const grills = grillsOf({
      cache,
      byCommon,
      skillFlows,
      agents: [...(agents ?? []).filter((x) => x.pane !== pane), started],
      labels: new Map([...labels, [pane, [label]]]),
      now,
    });
    const grill = grills.find(same);
    if (!grill) throw new Error(`Grill für ${ticket} gestartet, aber nicht gefunden.`);
    return note ? { grill, note } : { grill };
  } finally {
    release();
  }
}

/** The grills on this machine (all, or one project's), live ones first – what `status` lists, without the runs. */
async function listGrills(req: SandcastleRequest, deps: Deps): Promise<{ grills: Grill[] }> {
  const cache = await projectCache(deps);
  const slug = req.slug === undefined || req.slug === null || req.slug === "" ? null : req.slug;
  // an unknown slug is an error, not an empty list
  if (slug !== null) projectBySlug(cache, slug);
  const now = deps.now ?? Date.now();
  const [agents, labels] = await Promise.all([
    deps.agents !== undefined ? deps.agents : herdrAgents(),
    deps.labels ?? herdrLabels(),
  ]);
  const byCommon = projectsByCommon(cache);
  const skillFlows = readFlows(byCommon.keys(), flowsCacheFile(), now, ["skill"]);
  const grills = grillsOf({ cache, byCommon, skillFlows, agents, labels, now });
  return { grills: slug === null ? grills : grills.filter((g) => g.slug === slug) };
}

/**
 * The model and thinking level of the omp session a request starts: its own `model` / `effort`; absent, this
 * machine's setting for the role (Settings › Modelle); null or unset, omp's configured default while its quota
 * lasts, else the best model whose quota lasts (models.ts sessionModel) – never omp's own pick, which may be a
 * provider whose quota is used up. A chosen model is checked against omp's list. Unless omp's config has a default
 * fallback chain of its own, the session gets one (an overlay), so it moves on when its model's quota runs out.
 */
async function sessionAgent(
  req: SandcastleRequest,
  deps: Deps,
  role: Exclude<ModelRole, "sandcastleAgents">,
): Promise<SessionAgent> {
  const own = loadSettings().models[role];
  const model = req.model === undefined || req.model === "" ? own.model : req.model;
  const level = req.effort === undefined || req.effort === "" ? own.level : req.effort;
  const list = (deps.ompModels ?? (() => listModels("omp")))();
  const chosen = checkModelChoice(list, { model, level });
  const [limits, omp] = await Promise.all([
    (deps.usage ?? (async () => (await usageLimits()).limits))().catch((): ModelLimit[] => []),
    (deps.ompConfig ?? (() => ompConfig()))(),
  ]);
  const pick = sessionModel(list, limits, chosen.model ?? null, omp.defaultModel);
  const config = omp.ownChain ? null : fallbackOverlay(pick.fallbacks, join(stateDir(), "omp"));
  const lvl = chosen.level ?? pick.level;
  return {
    ...(pick.model ? { model: pick.model } : {}),
    ...(lvl ? { level: lvl } : {}),
    ...(config ? { config } : {}),
  };
}

/** A run's session with the build agents' thinking level for the loop it starts (lul-workr's engine reads
 *  `SANDCASTLE_THINKING` from its environment). */
const runSession = (session: SessionAgent, thinking: string | null): SessionAgent =>
  thinking ? { ...session, env: { SANDCASTLE_THINKING: thinking } } : session;

/**
 * A start's run config with what it leaves out filled in: without an agent, this machine's model for the build
 * agents (Settings › Modelle: `custom` omp with that model), else the project's default agent; without a
 * parallelism, the project's. `thinking`: the machine's level for the build agents – it goes with the machine's
 * model, so it also holds for a stored or given config that builds with exactly that model (a board config that
 * changed only the parallelism or the test server keeps it).
 */
function runConfigOf(
  raw: Record<string, unknown> | null | undefined,
  project: Project,
): { config: Record<string, unknown>; thinking: string | null } {
  const config = { ...raw };
  const own = loadSettings().models.sandcastleAgents;
  if (config.agent === undefined || config.agent === null || config.agent === "") {
    if (own.model) Object.assign(config, { agent: "custom", provider: "omp", model: own.model });
    else config.agent = project.defaults.agent;
  }
  if (config.parallel === undefined || config.parallel === null)
    config.parallel = project.defaults.parallel;
  const machineModel =
    !!own.model &&
    config.agent === "custom" &&
    config.provider === "omp" &&
    String(config.model ?? "").trim() === own.model;
  return { config, thinking: machineModel ? own.level : null };
}

/** A `queue-set` config, checked. Without an agent it is stored without one: every start then fills it in anew
 *  (runConfigOf), so the machine's build-agent model is followed, not pinned. */
function storedConfig(raw: Record<string, unknown>, project: Project): StoredRunConfig {
  const cfg = validateConfig(runConfigOf(raw, project).config, project);
  return raw.agent === undefined || raw.agent === null || raw.agent === ""
    ? { ...cfg, agent: null, provider: null, model: null }
    : cfg;
}

const DESCRIPTION_MAX = 20_000;

/** `Ticket · <first words>` – herdr keeps 40 characters of a label (newChat). */
export function ticketLabel(description: string): string {
  const words = description
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  // whole words; newChat cuts the label at 40 characters
  const head = words.length > 30 ? words.slice(0, 31).replace(/\s*\S*$/, "") : words;
  return `Ticket · ${head || words.slice(0, 30)}`;
}

/** Opens an omp session in the project's main checkout that turns a raw description into a JIRA ticket
 *  (`/skill:lul-workr-jira-ticket`). JIRA access reaches it like every session Hollr starts (Settings › Zugänge,
 *  secrets.ts); the project's JIRA project comes from its `.lul-workr.json`. Returns the pane to follow. */
async function createTicket(
  req: SandcastleRequest,
  deps: Deps,
): Promise<{ pane: string; label: string; prompt: string; note?: string }> {
  const project = projectBySlug(await projectCache(deps), req.slug);
  const description = typeof req.description === "string" ? req.description.trim() : "";
  if (!description) throw new Error("Eine Beschreibung ist nötig.");
  if (description.length > DESCRIPTION_MAX)
    throw new Error(`Die Beschreibung ist zu lang (höchstens ${DESCRIPTION_MAX} Zeichen).`);
  if (!project.jira.projectKey)
    throw new Error(`${project.name} hat kein JIRA-Projekt in .lul-workr.json (/lul-workr-setup).`);
  const agent = await sessionAgent(req, deps, "ticket");
  // the skill researches the code: it should see what is on the server, not a stale main
  const note = await (deps.fastForward ?? fastForward)(project.root);
  const label = ticketLabel(description);
  const prompt = `/skill:lul-workr-jira-ticket ${description}`;
  const pane = await (deps.startSession ?? heardSession)(
    project.root,
    label,
    prompt,
    "grill",
    agent,
  );
  return note ? { pane, label, prompt, note } : { pane, label, prompt };
}

/** Brings a main checkout up to its upstream: fast-forward only, so local changes and local commits stay
 *  untouched. Returns why it stayed behind (shown to the user), null when it is up to date. */
export async function fastForward(root: string): Promise<string | null> {
  const git = (...args: string[]) => run(["git", "-C", root, ...args], { timeoutMs: 60_000 });
  const first = (s: string) => s.trim().split("\n")[0] ?? "";
  const fetched = await git("fetch", "--quiet");
  if (!fetched.ok) return `Hauptordner nicht aktualisiert – git fetch: ${first(fetched.err)}`;
  const behind = await git("rev-list", "--count", "HEAD..@{u}");
  // no upstream (a local branch): nothing to catch up with
  const n = behind.ok ? Number(behind.out.trim()) : 0;
  if (!n) return null;
  const merged = await git("merge", "--ff-only", "--quiet", "@{u}");
  return merged.ok
    ? null
    : `Hauptordner ist ${n} Commit(s) hinter dem Server und ließ sich nicht vorspulen (${first(merged.err)}) – der Grill liest den alten Stand.`;
}

const prStatesFile = () => join(stateDir(), "pr-states.json");
/** an open PR is asked again after this; a merged or closed one never */
const PR_STATE_TTL = 5 * 60_000;
const PR_FETCH_MAX = 20;

/** What GitHub says about the runs' PRs (`gh pr view`), cached in the state dir. */
async function prStatesOf(
  refs: { slug: string; n: number }[],
  now: number,
): Promise<Map<string, PrState>> {
  const cache = readJson<Record<string, PrState & { at: number }>>(prStatesFile()) ?? {};
  let fetched = 0;
  let changed = false;
  for (const { slug, n } of refs) {
    const key = prKey(slug, n);
    const known = cache[key];
    if (known && (known.state !== "open" || now - known.at < PR_STATE_TTL)) continue;
    if (fetched++ >= PR_FETCH_MAX) break;
    const r = await run(
      ["gh", "pr", "view", String(n), "--repo", slug, "--json", "state,title,mergedAt,headRefOid"],
      { timeoutMs: 20_000 },
    );
    if (!r.ok) continue;
    try {
      const j = JSON.parse(r.out) as Record<string, unknown>;
      const state = String(j.state ?? "").toLowerCase();
      if (state !== "open" && state !== "merged" && state !== "closed") continue;
      cache[key] = {
        state,
        title: typeof j.title === "string" ? j.title : "",
        mergedAt: typeof j.mergedAt === "string" && j.mergedAt ? j.mergedAt : null,
        head: typeof j.headRefOid === "string" && j.headRefOid ? j.headRefOid : null,
        at: now,
      };
      changed = true;
    } catch {}
  }
  if (changed) writeJson(prStatesFile(), cache);
  return new Map(
    Object.entries(cache).map(([k, v]) => [
      k,
      { state: v.state, title: v.title, mergedAt: v.mergedAt, head: v.head },
    ]),
  );
}

/** A merged run's worktree may go: nothing unsaved, and its commit is the PR's or one the PR contains. */
async function untouchedSincePr(root: string, head: string): Promise<boolean> {
  const git = (...args: string[]) => run(["git", "-C", root, ...args], { timeoutMs: 30_000 });
  const status = await git("status", "--porcelain");
  if (!status.ok || status.out.trim()) return false;
  const at = await git("rev-parse", "HEAD");
  if (!at.ok) return false;
  return at.out.trim() === head || (await git("merge-base", "--is-ancestor", "HEAD", head)).ok;
}

/** What is left of a run's worktree: nothing, a folder git no longer knows as a worktree, or the worktree. */
async function worktreeLeft(root: string): Promise<"none" | "folder" | "worktree"> {
  if (!existsSync(root)) return "none";
  const r = await run(["git", "-C", root, "rev-parse", "--is-inside-work-tree"], {
    timeoutMs: 30_000,
  });
  return r.ok && r.out.trim() === "true" ? "worktree" : "folder";
}

/** Tidies Hollr's run and grill spaces (spacetidy.ts): closes finished grills, files run worktrees under
 *  „Sandcastle & Grills“ and links them to their session, names run spaces after their tickets and PR, removes a
 *  run's worktree and closes its session a day after the PR was merged. Started by `scheduleTidy`. */
async function tidy(deps: Deps): Promise<TidyPlan> {
  const now = deps.now ?? Date.now();
  const [{ runs, grills, batchFlows, byCommon }, spaces] = await Promise.all([
    // a grill done days ago still has its space open: look back as far as the flows go
    scan(deps, { agents: true, grillTtl: 14 * DAY }),
    herdrSpaces(execHerdr),
  ]);
  const state = loadSpaceState();
  const flows = [...batchFlows].flatMap(([common, list]) => {
    const p = byCommon.get(common);
    return p ? list.map((flow) => ({ project: p.name, slug: p.slug, flow })) : [];
  });
  const refs = new Map<string, { slug: string; n: number }>();
  for (const { slug, flow } of flows) {
    const n = flowPr(flow);
    if (n) refs.set(prKey(slug, n), { slug, n });
  }
  for (const r of runs)
    if (r.slug && r.pr) refs.set(prKey(r.slug, r.pr), { slug: r.slug, n: r.pr });
  const plan = planTidy({
    spaces: spaces.map((s) => ({
      id: s.id,
      label: s.label,
      root: s.root,
      status: s.status,
      focused: s.focused,
      paneCount: s.paneCount,
      origin: state.origins.get(s.id) ?? labelOrigin(s.label),
      group: groupOf(s, spaces).length > 0,
      isWorktree: s.isWorktree,
    })),
    flows,
    runs: runs.map((r) => ({
      project: r.project,
      slug: r.slug,
      pane: r.pane,
      pr: r.pr,
      flow: r.flow,
    })),
    grills,
    labels: state.labels,
    links: state.runs,
    prStates: await prStatesOf([...refs.values()], now),
    now,
  });
  const gone: string[] = [];
  for (const r of plan.remove) {
    // the worktree went another way (removed by hand, pruned in Aufräumen): only its space is left – it goes too. A
    // folder git no longer knows stays on disk: what is in it is no longer git's to judge.
    const left = await worktreeLeft(r.root);
    if (left !== "worktree") {
      if (
        await execHerdr(["workspace", "close", r.ws]).then(
          () => true,
          () => false,
        )
      ) {
        log(
          "tidy",
          `PR gemergt, Worktree war schon weg – Space geschlossen${left === "folder" ? ` (Ordner ohne Git bleibt: ${r.root})` : ""}: ${r.label}`,
        );
        gone.push(r.ws);
      }
      continue;
    }
    if (!(await untouchedSincePr(r.root, r.head))) {
      log("tidy", `PR gemergt, Worktree bleibt (Änderungen oder Commits nach dem PR): ${r.label}`);
      continue;
    }
    try {
      await manageSpace({ op: "close", ws: r.ws, removeWorktree: true, deleteBranch: true });
      log("tidy", `PR gemergt, Worktree entfernt: ${r.label} (${r.root})`);
      gone.push(r.ws);
    } catch (err) {
      log(
        "tidy",
        `Worktree ${r.label} ließ sich nicht entfernen: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
  for (const c of plan.close) {
    log("tidy", `fertig, Space geschlossen: ${c.label} (${c.ws})`);
    if (
      await execHerdr(["workspace", "close", c.ws]).then(
        () => true,
        () => false,
      )
    )
      gone.push(c.ws);
  }
  const renamed: TidyPlan["rename"] = [];
  for (const r of plan.rename)
    if (
      !gone.includes(r.ws) &&
      (await execHerdr(["workspace", "rename", r.ws, r.label]).then(
        () => true,
        () => false,
      ))
    )
      renamed.push(r);
  recordTidy({ origins: plan.origins, prs: plan.prs, labels: renamed, runs: plan.runs, gone });
  return plan;
}

/** Starts a tidy pass in the background – at most one a minute; the `spaces` gate command calls this all the time. */
export function scheduleTidy(cli: string[]): void {
  try {
    if (!claim(join(stateDir(), "tidy.claim"), 60_000, Date.now())) return;
    const req = join(stateDir(), "tidy-request.json");
    writeFileSync(req, `${JSON.stringify({ op: "tidy" })}\n`);
    spawnDetached([...cli, "gate"], {
      env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "sandcastle", BUN_BE_BUN: undefined },
      stdin: req,
    });
  } catch {}
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

export async function sandcastle(req: SandcastleRequest, deps: Deps = {}): Promise<unknown> {
  switch (req.op) {
    case "projects":
      return { projects: (await projectCache(deps, req.refresh === true)).projects };
    case "status": {
      const cleanups = deps.cleanups?.() ?? new Map<string, TrackCleanup>();
      const { runs, lock, tracks, grills } = await scan(deps, { agents: true, cleanups });
      return {
        machine: { host: hostname(), lulWorkr: installedOf(deps) },
        runs,
        lock,
        // `cleanup` on every track, null without a job: the board tells a hollr with „Aufräumen“ by the key
        tracks: tracks.map((t) => ({ ...t, cleanup: cleanups.get(`${t.slug}#${t.id}`) ?? null })),
        grills,
      };
    }
    case "log": {
      const path = String(req.path ?? "");
      // only logs the status lists: the gate must not become a reader for arbitrary files
      if ([...(deps.cleanups?.().values() ?? [])].some((c) => c.log === path))
        return readLogText(path, req.offset, req.max);
      const { runs } = await scan({ ...deps, prLookup: false }, { agents: false });
      const known = runs.some(
        (r) =>
          r.logs.some((l) => l.path === path) ||
          r.issues.some((i) => i.logs.some((l) => l.path === path)),
      );
      if (!known) throw new Error("Dieses Log gehört zu keinem Lauf auf diesem Rechner.");
      return readLogText(path, req.offset, req.max);
    }
    case "queue":
      return readQueue(projectBySlug(await projectCache(deps), req.slug).gitCommonDir);
    case "queues": {
      // every project's queue file of this machine in one call (the board shows all projects at once)
      const { projects } = await projectCache(deps);
      return {
        queues: Object.fromEntries(
          projects.filter((p) => !p.error).map((p) => [p.slug, readQueue(p.gitCommonDir)]),
        ),
      };
    }
    case "queue-set": {
      const project = projectBySlug(await projectCache(deps), req.slug);
      const config = req.config;
      if (config !== undefined && (typeof config !== "object" || Array.isArray(config)))
        throw new Error("config muss ein Objekt oder null sein.");
      const rev = req.rev ?? undefined;
      if (rev !== undefined && (typeof rev !== "number" || !Number.isSafeInteger(rev) || rev < 0))
        throw new Error("rev muss eine ganze Zahl ≥ 0 sein.");
      return writeQueue(
        project.gitCommonDir,
        {
          order: req.order,
          tickets: req.tickets,
          tracks: req.tracks,
          config: config ? storedConfig(config, project) : config,
        },
        rev,
      );
    }
    case "advance":
      return advance(req, deps);
    case "track-stop":
      return stopTrack(req, deps);
    case "queue-add":
      return editQueueOrder(projectBySlug(await projectCache(deps), req.slug).gitCommonDir, {
        add: req.add ?? null,
      });
    case "queue-remove":
      return editQueueOrder(projectBySlug(await projectCache(deps), req.slug).gitCommonDir, {
        remove: req.remove ?? null,
      });
    case "preview":
      return previewRun(req, deps);
    case "start":
      return startRun(req, deps);
    case "grill-start":
      return startGrill(req, deps);
    case "ticket-create":
      return createTicket(req, deps);
    case "grills":
      return listGrills(req, deps);
    case "tidy":
      return tidy(deps);
    case "release":
      return releaseRun();
    case "stop":
      return stopRun(deps);
    default:
      throw new Error(`Unbekannte Operation „${String(req.op ?? "")}“.`);
  }
}
