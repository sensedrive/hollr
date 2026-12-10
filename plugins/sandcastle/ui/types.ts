/**
 * What the UI talks to, mirrored from the shared contract: A = `hollr gate sandcastle` on any machine (via the host
 * relay), C = this plugin's own /api (GitHub only). Kept self-contained so server refactors can't break the bundle.
 */

// ---- A: gate `sandcastle`

export interface Project {
  slug: string;
  name: string;
  root: string;
  gitCommonDir: string;
  defaultBranch: string;
  engine: string;
  labels: {
    queue: string;
    story: string;
    grill: string | null;
    ready: string | null;
    ciFailed: string | null;
    nogo: string | null;
    workflow: string[];
  };
  jira: {
    baseUrl: string | null;
    projectKey: string | null;
    boardId: string | null;
    cloudId: string | null;
    states: { selected: string | null; inProgress: string | null; testing: string | null; done: string | null };
  };
  agents: { key: string; label: string; harness: string; model: string }[];
  defaults: { agent: string; parallel: number };
  queueSupported: boolean;
  /** missing on machines with an older hollr */
  lulWorkr?: LulWorkrFacts;
  /** a run can put up a test server (workr keys and deploy script on that machine); missing with an older hollr */
  testServer?: { ok: boolean; reason: string | null };
  /** the repo commits through hooks; false: the run checks the format by hand (`--ohne-haken`); missing with an older hollr */
  commitHooks?: boolean;
  error?: string;
}

export type Phase = "queued" | "planned" | "building" | "reviewing" | "merged" | "failed" | "no-commits";
export type RunStatus = "running" | "waiting" | "loop-ended" | "ended";

export interface LogFile {
  path: string;
  name: string;
  role: "planner" | "merger" | "implementer" | "reviewer" | "other";
  issue: number | null;
  size: number;
  mtime: number;
  active: boolean;
}

export interface TicketFlags {
  deploy: boolean;
  testnote: boolean;
  video: boolean;
}

export interface RunIssue {
  n: number;
  title: string | null;
  phase: Phase;
  reason: string | null;
  logs: LogFile[];
  flags: TicketFlags | null;
}

/** What a run does after the PR (skill flags --kein-testserver / --no-testnote / --testnote / --screencast). */
export type RunTest = "none" | "note" | "instructions" | "video";

/** A run config with its agent named: what a start builds with (`start`/`preview` of the gate). */
export interface RunConfig {
  agent: string;
  provider?: string;
  model?: string;
  parallel: number;
  test: RunTest;
  /** several stories in a fixed scope: one batch or one run per story */
  split: "batch" | "single";
  branch?: string;
}

/**
 * A run config as the board sends it (`queue-set`, `preview`). Without `agent` it is not pinned: every start builds
 * with the machine's build-agent model (Settings › Modelle), else the project's default agent – a later change of
 * the setting still counts. With one it stays as it is.
 */
export type RunConfigPatch = Omit<RunConfig, "agent"> & { agent?: string };

/** A machine's run settings as `queue` returns them; `agent` null: not pinned (see `RunConfigPatch`). */
export interface StoredRunConfig {
  agent: string | null;
  provider?: string | null;
  model?: string | null;
  parallel: number;
  test: RunTest;
  split: "batch" | "single";
  branch?: string | null;
}

/**
 * `preview`: the skill line a start would send; scope = stories/issues of a loop without queue mode, else null.
 * `session` (what the driving omp session would start with; empty = omp's defaults) and `agents` (the build agents;
 * `thinking` = the level from the machine's setting) are missing with a hollr from before the `settings` gate.
 */
export interface RunPreview {
  prompt: string;
  queueMode: boolean;
  order: number[];
  scope: number[] | null;
  session?: { model?: string; level?: string };
  agents?: { agent: string; provider: string | null; model: string | null; thinking: string | null };
}

// ---- gate `settings`: this machine's omp models (Settings › Modelle), per machine and not synced

export type ModelRole = "grill" | "autoGrill" | "ticket" | "sandcastleSession" | "sandcastleAgents";

/** null = not set: omp's default (`sandcastleAgents`: the project's default agent) */
export interface ModelChoice {
  model: string | null;
  level: string | null;
}

export interface MachineSettings {
  models: Record<ModelRole, ModelChoice>;
  /** auto-grill: the advisor a start without one consults */
  advisor: string | null;
  updatedAt: string | null;
}

/** omp's models and thinking levels on a machine – the pickers' choices; `models` is empty when omp did not answer */
export interface ModelList {
  kind: string;
  models: { id: string; name: string; group: string }[];
  levels: string[];
  levelName: string;
  canSwitch: boolean;
  fast?: string;
}

/** `settings` `get` with `omp: true` */
export interface MachineModels {
  settings: MachineSettings;
  /** omp's models whose quota lasts (hollr ≥ 0.73 offers no used-up ones) */
  omp?: ModelList;
  /** what a session without a model starts with on the machine (hollr ≥ 0.73); absent: omp's own default */
  auto?: string | null;
}

/** The model and level a user picked for one start, on top of the machine's setting; "" = not picked. */
export interface StartOverride {
  model: string;
  effort: string;
}

/** What a start (`grill-start`, `advance`, `preview`) carries for its session: only what was picked. */
export interface SessionFields {
  model?: string;
  effort?: string;
}

/**
 * The ticket and mode of a `grill-start`. `advisor` (auto-grill): a model; null – none, also where the machine has
 * one of its own; absent – the machine's, if it has one.
 */
export interface GrillStart {
  n: number;
  key: string | null;
  mode: GrillMode;
  advisor?: string | null;
}

export interface Run {
  id: string;
  slug: string | null;
  project: string;
  cwd: string;
  branch: string;
  alive: boolean;
  pid: number | null;
  startedAt: string | null;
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
    /** the model and level the run's omp session started with; null: unknown (hand-started, an older lock), absent
     *  with an older hollr */
    session?: { model: string | null; level: string | null } | null;
  };
  issues: RunIssue[];
  progress: { total: number; merged: number; failed: number; active: number; queued: number; percent: number };
  pr: number | null;
  logs: LogFile[];
  /** the run's batch flow (skippr's „Ablauf-Log v1“); absent on older hollr, null without a flow file */
  flow?: Flow | null;
  /** what the run's agent last said and is doing (its session log); absent on older hollr */
  agent?: { say: string | null; doing: string | null; at: string | null } | null;
  /** the board track this run belongs to (its track lock); absent for loop and hand-started runs */
  track?: { slug: string; id: string };
}

export type FlowRole = "planner" | "implementer" | "reviewer" | "merger";
export type StageState = "pending" | "running" | "ok" | "failed" | "skipped";

/** A batch flow folded from its event file (server/src/flows.ts Flow). */
export interface Flow {
  kind: string;
  id: string;
  project: string | null;
  ticket: string | null;
  branch: string | null;
  worktree: string | null;
  startedAt: string;
  updatedAt: string;
  endedAt: string | null;
  outcome: "ok" | "failed" | "aborted" | null;
  /** worktree, sandcastle, checks, pr, deploy, testplan in this order, then stages seen beyond them */
  stages: { stage: string; state: StageState; startedAt: string | null; endedAt: string | null; reason: string | null; data: Record<string, unknown> }[];
  /** running stage, else a failed one, else the next pending one while the flow goes on */
  current: string | null;
  pass: { n: number; state: "running" | "ended"; reason: string | null; pid: number | null; host: string | null } | null;
  iteration: { n: number; max: number | null } | null;
  /** roles running now; `since` = when the role started (absent on older hollr) */
  active: { role: FlowRole; assignment: number | null; since?: string }[];
  assignments: {
    id: number;
    title: string | null;
    branch: string | null;
    role: FlowRole | null;
    result: "running" | "merged" | "failed" | "rejected";
    by: string | null;
    reason: string | null;
    reviewed: boolean;
    commits: number;
  }[];
  paused: string | null;
}

/** The machine's lock (run.json); only `project` is relied on. */
export interface RunRecord {
  id?: string;
  project?: string;
  pane?: string | null;
  startedAt?: string;
  /** a track's lock stays after its run: set once the flow ended or the session closed */
  endedAt?: string;
  [k: string]: unknown;
}

/** A track's lock (server `TrackLock`): its run record with the segment it started. */
export interface TrackLockRecord extends RunRecord {
  track?: string;
  /** the segment's issues; missing with an older hollr */
  order?: number[];
}

export type GrillMode = "interactive" | "auto";
export type GrillStatus = "running" | "waiting" | "idle" | "done" | "ended";

/** One step of a grill from its Ablauf-Log flow (server/src/grills.ts flowSteps). */
export interface GrillStep {
  n: number;
  stage: string;
  label: string;
  state: "pending" | "running" | "ok" | "failed" | "skipped";
  /** ok or skipped */
  done: boolean;
  reason: string | null;
}

/** A grill on one machine (gate `status.grills`, server/src/grills.ts). */
export interface Grill {
  /** `${slug}#${n}`, or `${cwd}|${key}` when slug or n is unknown */
  id: string;
  slug: string | null;
  project: string | null;
  n: number | null;
  key: string | null;
  /** null = hand-started without a Grill label */
  mode: GrillMode | null;
  source: "hollr" | "manual";
  pane: string | null;
  status: GrillStatus;
  /** the 7 steps from the Ablauf-Log; null = no flow for this grill (progress unknown) */
  steps: GrillStep[] | null;
  /** first step not done, 1–7; 8 when all are done; null without a flow */
  step: number | null;
  /** `flow.paused` reason while the flow waits („wartet auf Antworten an #247“) */
  paused: string | null;
  /** id of the grill's flow in the Ablauf-Log */
  flow: string | null;
  cwd: string | null;
  startedAt: string | null;
  updatedAt: string | null;
}

export interface Status {
  /** lulWorkr: `lul-workr --version` of the machine, null = not installed; missing with an older hollr */
  machine: { host: string; lulWorkr?: string | null };
  runs: Run[];
  lock: RunRecord | null;
  /** missing on machines with an older hollr */
  grills?: Grill[];
  /** active and recent track locks; missing with an older hollr */
  tracks?: StatusTrack[];
}

/** A track's lock in `status`; `cleanup` is missing with a hollr from before „Aufräumen“ (gate `track-cleanup`). */
export interface StatusTrack {
  slug: string;
  id: string;
  lock: TrackLockRecord | null;
  cleanup?: TrackCleanup | null;
}

/** What „Aufräumen“ removes of an ended track run, in this order (server `track-cleanup-check`). */
export type CleanupStepId = "session" | "stack" | "pr" | "worktree" | "story";

export interface CleanupStep {
  id: CleanupStepId;
  /** „Pull Request schließen“ */
  title: string;
  /** „#412 „<title>“ · Entwurf · ohne Merge“ */
  detail: string;
  /** what would be lost – the step runs only with „Trotzdem verwerfen“ (sent as `force`); null: nothing */
  loss: string | null;
}

/** `track-cleanup-check`: only the steps with something to do, in order. */
export interface CleanupCheck {
  endReason: string | null;
  steps: CleanupStep[];
}

/** A track's cleanup job (a server background job); gone once it finished. */
export interface TrackCleanup {
  phase: "queued" | "running" | "failed";
  /** 1-based index of the current (or failed) step among the chosen ones */
  step: number;
  of: number;
  /** the current step's title and detail: „Pull Request #412 schließen …“ */
  label: string;
  /** failed: the step's error, the end of its output */
  error: string | null;
  /** failed: the job's log (gate `log`) */
  log: string | null;
  at: string;
}

/** A run track („Spur“) of one repo on one machine: segments in order, `segments[0]` is running or next. */
export interface Track {
  /** "1", "2", … unique in the file */
  id: string;
  /** each segment = one run = one PR (child issue numbers) */
  segments: number[][];
  /** continue with the next segment after a run ends */
  auto: boolean;
  /** why the autopilot stopped this track (failed or aborted run) */
  halt: { reason: string; at: string } | null;
  /** the segment the last advance started */
  ran: { at: string; order: number[]; pane: string | null } | null;
}

/**
 * A machine's queue file of one repo. `order` is legacy (old boards, queue mode) – the UI writes it only to clear it
 * once tracks hold it (`tracksWrite`); `config` and `tracks` are missing with an older hollr.
 */
export interface QueueState {
  /** counts the file's writes; sent back with a `queue-set` so the machine refuses one based on an older plan.
   *  Missing with an older hollr (nothing is sent then). */
  rev?: number;
  order: number[];
  tickets: Record<string, TicketFlags>;
  /** this machine's run settings for the repo (all its tracks); null = project defaults */
  config?: StoredRunConfig | null;
  tracks?: Track[];
}

/** What `queue-set` replaces (`tickets` merges: null removes an issue's flags; a track keeps its stored halt/ran unless given). */
export interface QueuePatch {
  tickets?: Record<string, TicketFlags | null>;
  config?: RunConfigPatch | null;
  /** only ever [] (`tracksWrite`): the legacy order, cleared so it does not come back as an implicit track */
  order?: number[];
  tracks?: TrackPatch[];
}

export type TrackPatch = Pick<Track, "id" | "segments" | "auto"> & Partial<Pick<Track, "halt">>;

/** `advance`: whether the track started its next segment; `reason` when not („busy“, „leer“, why it halted). */
export interface AdvanceResult {
  started: boolean;
  pane?: string | null;
  reason?: string;
}

/** Where a project's loop comes from (server `LulWorkrFacts`, lul-workr-init `engine/src/project.ts`). */
export interface LulWorkrFacts {
  /** `lulWorkr` of `.lul-workr.json`, e.g. `^1.1` */
  required: string | null;
  configVersion: number | null;
  mode: "bundle" | "forked" | "none";
  /** the machine's lul-workr satisfies `required`; null without a range */
  satisfied: boolean | null;
}

/** One tool of gate `tools` (the Werkzeuge screen) – only what the Versionen view reads. */
export interface ToolState {
  name: string;
  version?: string;
  /** newest release (cached 1 h by the machine); undefined = unknown */
  latest?: string;
  latestError?: string;
  updateAvailable?: boolean;
  running: boolean;
  exit?: number;
  log?: string;
}

export interface LogChunk {
  text: string;
  offset: number;
  size: number;
}

// ---- A: setup ops (Maschine wechseln) – gate sandcastle setup-*

/** The only files setup copies between machines. */
export type SetupFilePath = ".lul-workr.json" | ".env" | ".sandcastle/.env";

export interface SetupFileInfo {
  path: SetupFilePath;
  exists: boolean;
  size: number;
  secret: boolean;
  /** names of secret-looking keys, never values */
  keys: string[];
}

export interface SetupJob {
  kind: "clone" | "install" | "migrate" | "pull" | "image";
  running: boolean;
  exit: number | null;
  log: string | null;
  startedAt: string | null;
}

export interface CheckItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  fix: "clone" | "files" | "install" | null;
  /** only a hint, never stops the move (the central sandcastle.env) */
  hint: boolean;
}

export interface SetupCheck {
  host: string;
  slug: string;
  /** the checkout, or where the clone goes */
  path: string;
  cloned: boolean;
  /** the machine's project scan lists it */
  known: boolean;
  pm: { name: string; lockfile: string | null; version: string | null } | null;
  items: CheckItem[];
  jobs: { clone: SetupJob | null; install: SetupJob | null };
}

// ---- A: checkout ops (Ticket-Details „Auschecken“) – gate sandcastle branch-checkout(s), src/sandcastlecheckout.ts

/** A checkout of the project's repo that has the branch. */
export interface BranchCheckout {
  path: string;
  /** its herdr workspace when open as a space */
  ws?: string;
  /** the main checkout, not a linked worktree */
  main: boolean;
}

export interface CheckoutResult {
  ws: string;
  pane: string;
  path: string;
  /** an existing checkout was opened – nothing created */
  existed: boolean;
  /** a diverged local branch was checked out as it is */
  note?: string;
}

// ---- B: host relay

export interface Server {
  id: string;
  label: string;
  self: boolean;
  online: boolean;
}

// ---- C: plugin /api

export type Column = "grill" | "backlog" | "queue" | "done";

export interface Issue {
  number: number;
  title: string;
  state: "open" | "closed";
  labels: string[];
  assignees: string[];
  author: string;
  parent: number | null;
  jira: string | null;
  blockedBy: number[];
  /** „Blockiert von“ entries without #N; absent in board copies cached before (the next full fetch fills it) */
  blockedNotes?: string[];
  updatedAt: string;
  closedAt: string | null;
  url: string;
  commentsCount: number;
}

export interface Label {
  name: string;
  color?: string;
}

export interface Assignee {
  login: string;
  name?: string | null;
  avatarUrl?: string | null;
}

export type PullState = "open" | "draft" | "merged" | "closed";

/** The PR of a fixed head branch (plugin /api/upkeep/pulls: the migration's `lul-workr/migrate-bundle`). */
export interface HeadPull {
  number: number;
  url: string;
  state: PullState;
}

/** A pull request (src/pulls.ts PullOut); checks and review are only known for open ones. */
export interface PullRequest {
  n: number;
  title: string;
  url: string;
  state: PullState;
  checks: "success" | "failure" | "pending" | null;
  /** approved | changes-requested | review-required */
  review: string | null;
  /** head branch */
  branch: string;
  /** base branch */
  base: string;
  mergedAt: string | null;
  /** documentation only (src/pulls.ts isDocsPull): never counts as the ticket's code */
  docs: boolean;
}

export interface BoardData {
  etag: string;
  fetchedAt: string;
  stale: boolean;
  issues: Issue[];
  labels: Label[];
  assignees: Assignee[];
  stories: { number: number; title: string }[];
  hasGrill: boolean;
  closedOlder: number;
  /** gh login of the plugin machine's user, for `@ich` */
  viewer?: string | null;
  /** PRs closing an issue of the board, main PR first */
  pulls: (PullRequest & { closes: number[] })[];
  refreshError?: string;
}

export interface Comment {
  author: string;
  createdAt: string;
  bodyHtml: string;
}

export interface IssueDetail extends Issue {
  bodyHtml: string;
  comments: Comment[];
}

// ---- C: plugin /api, JIRA (src/jira.ts, src/drift.ts, src/jiraboard.ts)

export type StatusCategory = "new" | "indeterminate" | "done";

export interface JiraStatus {
  name: string;
  category: StatusCategory;
}

/** A GitHub issue of a ticket's family. */
export interface FamilyMember {
  n: number;
  title: string;
  state: "open" | "closed";
  labels: string[];
  /** phase in a live Sandcastle run */
  phase?: string;
}

export interface Family {
  grill?: FamilyMember;
  story?: FamilyMember;
  /** what the loop builds (src/drift.ts families) */
  children: FamilyMember[];
  /** spec/doc issues naming the ticket, not built by the loop */
  related?: FamilyMember[];
}

export type DriftKind = "label-on-gh" | "state-behind" | "done-candidate" | "done-not-in-main" | "no-key";

export interface DriftItem {
  kind: DriftKind;
  issue?: number;
  label?: string;
  /** label-on-gh: the ticket already has the label in JIRA */
  inJira?: boolean;
  expected?: string;
  actual?: string;
  /** done-not-in-main: the open/draft build PR keeping the work out of main (absent: no merged PR at all) */
  pr?: { n: number; state: PullState; checks: PullRequest["checks"] };
}

/** Whether the work is merged into the default branch (src/drift.ts inMain; released counts as yes); null: nothing on GitHub. */
export type InMain = "yes" | "partly" | "no";

/** The version tag a ticket's code first shipped in, and the later ones that added to it (src/types.ts Released). */
export interface Released {
  version: string;
  at: string;
  later: { version: string; at: string }[];
}

export interface JiraTicket {
  key: string;
  summary: string;
  status: string;
  category: StatusCategory;
  labels: string[];
  assignee: { accountId: string; name: string; avatarUrl: string | null } | null;
  type: string;
  subtask: boolean;
  epic: { key: string; summary: string } | null;
  parent: string | null;
  priority: string | null;
  created: string;
  updated: string;
  /** browse link, null without jira.baseUrl */
  url: string | null;
  family: Family;
  derived: "selected" | "inProgress" | "testing" | null;
  drift: DriftItem[];
  /** its pull requests, main PR first */
  prs: PullRequest[];
  inMain: InMain | null;
  released: Released | null;
}

export interface UnlinkedIssue extends FamilyMember {
  drift: DriftItem[];
}

export interface JiraBoardData {
  etag: string;
  fetchedAt: string;
  stale: boolean;
  refreshError?: string;
  /** workflow order */
  statuses: JiraStatus[];
  tickets: JiraTicket[];
  unlinked: UnlinkedIssue[];
  counts: { drift: number; info: number; tickets: number };
}

export interface JiraTransition {
  id: string;
  name: string;
  to: string;
  category: StatusCategory;
}

export interface JiraIssueDetail {
  ticket: JiraTicket;
  description: string;
  descriptionHtml: string;
  comments: Comment[];
  transitions: JiraTransition[];
}

// ---- C: the drift guard (/api/guard, src/guard.ts)

export interface GuardApplied {
  key: string;
  kind: "label-on-gh" | "state-behind";
  issue?: number;
  label?: string;
  to?: string;
}

export interface GuardStatus {
  enabled: boolean;
  intervalMin: number;
  lastRun: string | null;
  nextRun: string | null;
  running: boolean;
  lastResult: { at: string; finishedAt: string; manual: boolean; projects: number; tickets: number; applied: number; errors: number; deferred: number } | null;
  /** project runs with something applied or failed, newest first */
  recent: { at: string; project: string; applied: GuardApplied[]; errors: { key?: string; message: string }[]; stopped?: boolean }[];
}
