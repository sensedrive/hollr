/**
 * The tools `hollr mcp` offers (mcp.ts): each one a `hollr gate` command – the same path, checks, log and error codes
 * the apps use. Only `read_session` (shortens the timeline), `wait_session` (polls herdr), `hollr_status` (several
 * gate commands, cut down to what is going on) and `integrations_status` (names each field it passes on, so no token
 * could slip through) add logic of their own. GATE_SURFACE says for every gate command which tools cover it.
 * Every tool but `list_machines` and `link_machine` takes `machine` and then runs on that machine of the user
 * (mcp.ts runTool, remote.ts): one parameter of the catalog, not of each tool. Those two read and change the device
 * list through this machine's `gate machines` like any tool. What GATE_SURFACE keeps app-only is also what another
 * machine's hollr, linked as a peer, is refused (peerRefuses).
 */
import { z } from "zod";
import { MOLE_JOBS } from "./caches";
import type { GateCommand } from "./gatecommands";
import { type Kind, KINDS } from "./gitclean";
import { ADVISOR_RE, type Grill, KEY_RE } from "./grills";
import type { Agent, TreeWorkspace } from "./herdr";
import { OMP_LEVELS, RUN_MODEL_RE } from "./models";
import { PROVIDERS, RUN_TESTS, type Run, type RunRecord, type TrackLock } from "./sandcastle";
import { SETUP_FILES } from "./sandcastlesetup";
import { DISMISS_KINDS, JOB_KINDS, RETRY_KINDS, type ServerJob } from "./serverjobs";
import { MODEL_ROLES, type ModelRole } from "./settings";
import { SHARED_KEYS } from "./shared";
import { STEP_IDS } from "./trackclean";
import type { UsageLimit } from "./spaces";
import type { AskQuestion, TimelineItem, ToolCall } from "./timeline";
import { TOOL_NAMES } from "./tools";
import { UPLOAD_LIMIT } from "./uploads";
import { cut } from "./wire";

export type ToolGroup =
  | "machines"
  | "sessions"
  | "spaces"
  | "git"
  | "server"
  | "sandcastle"
  | "cleanup";

/** The user's machines as this one sees them (remote.ts): what list_machines and link_machine do. */
export interface Fleet {
  list(probe: boolean): Promise<unknown>;
  link(args: { machine?: string; link?: string }): Promise<unknown>;
}

export interface ToolCtx {
  /** the gate of the machine the call names (`machine`), else this one's */
  gate(command: string, body?: unknown, opts?: { timeoutMs?: number }): Promise<unknown>;
  agents(): Promise<Agent[]>;
  machines: Fleet;
  signal: AbortSignal;
}

export interface ToolDef<S extends z.ZodObject = z.ZodObject> {
  name: string;
  group: ToolGroup;
  title: string;
  description: string;
  input: S;
  readOnly: boolean;
  destructive?: boolean;
  /** about this machine's own view of the others: no `machine` parameter, never runs elsewhere */
  local?: boolean;
  run(args: z.infer<S>, ctx: ToolCtx): Promise<unknown>;
}

/** `machine`, which every tool but the local ones takes: runTool reads it, the tool itself never sees it. */
const machine = z
  .string()
  .min(1)
  .max(200)
  .optional()
  .describe(
    "the machine of the user to run on – its name, host name or id from list_machines (a unique prefix is enough); left out: this machine. „This machine“ in the description means that one then",
  );

const tool = <S extends z.ZodObject>(d: ToolDef<S>) =>
  (d.local ? d : { ...d, input: d.input.extend({ machine }) }) as unknown as ToolDef;

/** Thrown for a `{"error"}` reply of the gate and for timeouts / cancellation (mcp.ts turns it into isError). */
export class GateError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "GateError";
  }
}

// ---- shared schemas ----

const pane = z
  .string()
  .regex(/^[\w-]+:[\w-]+$/)
  .describe("pane id from list_sessions");
const ws = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .describe("space (herdr workspace) id from list_spaces");
const relPath = z.string().min(1).max(1000).describe("path relative to the space root");
const absPath = z
  .string()
  .regex(/^(\/|~\/)/)
  .max(1000);
const slug = z.string().min(1).max(200).describe("project slug from sandcastle_projects");
const issues = z.array(z.number().int().positive()).min(1).max(100);
const label = z.string().max(40).optional();
const model = z
  .string()
  .regex(/^[\w.:/-]{1,80}$/)
  .describe("model id or alias, see list_models");
const level = z
  .string()
  .regex(/^[a-z]{2,10}$/)
  .describe("thinking level (omp) or effort (claude, codex), e.g. low, medium, high");
const prompt = z.string().min(1).max(20_000);
const focus = z
  .boolean()
  .default(false)
  .describe("bring the new session to the front in herdr; false opens it in the background");
const hash = z
  .string()
  .regex(/^[0-9a-f]{4,40}$/)
  .describe("commit hash from git_log");
const force = z.boolean().default(false);
const runConfig = z
  .record(z.string(), z.unknown())
  .describe(
    "run settings, each optional: agent (an agent key of the project from sandcastle_projects, or custom – then also provider and model; default: this machine's build-agent model from get_settings, else the project's default agent), parallel (integer ≥ 1, default: the project's), branch (target branch), test (none | note | instructions | video, default none), split (batch | single)",
  );

const START_MS = 180_000;
/** one part of hollr_status: a part that hangs must not hold the others back */
const STATUS_MS = 30_000;

/** the omp session a grill, ticket or run starts with: left out, the machine's setting decides; null overrides it */
const ompModel = model
  .nullable()
  .optional()
  .describe(
    "omp model for the session: its id (anthropic/claude-opus-5-5) or name (claude-opus-5-5), see list_models kind omp. Left out: this machine's setting (get_settings), else automatic – omp's configured default while its quota lasts, else the best model whose quota lasts (get_settings `auto`); null: automatic even where a setting exists",
  );
const effort = z
  .enum(OMP_LEVELS)
  .nullable()
  .optional()
  .describe(
    "omp thinking level for the session (--thinking). Left out: this machine's setting (get_settings), else omp's default; null: omp's default even where a setting exists",
  );
const advisor = z.string().regex(ADVISOR_RE).nullable().optional();
/** one role of set_settings */
const modelChoice = z
  .object({
    model: model.nullable().optional().describe("omp model id or name, see get_settings omp"),
    level: z.enum(OMP_LEVELS).nullable().optional().describe("omp thinking level"),
  })
  .nullable()
  .optional();
const jiraKey = z.string().regex(KEY_RE).describe("JIRA key, e.g. TENDR-1070");
const repoSlug = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/)
  .describe("GitHub repo as owner/repo – a slug from sandcastle_projects, or a repo to set up");
const branch = z
  .string()
  .regex(/^[\w][\w./-]{0,120}$/)
  .describe("branch name, e.g. a pull request's head branch");
const issueNumber = z.number().int().positive();
const setupFile = z.enum(SETUP_FILES);
const jobId = z.string().min(1).max(1500).describe("job id from list_jobs");
const pluginId = z
  .string()
  .regex(/^[a-z0-9-]{1,40}$/)
  .describe("plugin id from list_plugins");

/** one track („Spur“) of sandcastle_queue_set */
const track = z.object({
  id: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,32}$/)
    .describe(
      "the track's id, unique in the project (the board counts 1, 2 …); a track that stays keeps its id",
    ),
  segments: z
    .array(z.array(issueNumber).max(100))
    .max(100)
    .describe(
      "the track's runs in order, each a list of GitHub issue numbers that become one run and one pull request; segments[0] is the active one (running, or next to run). An issue stands in one segment of one track only: a repeat is dropped, so is an empty segment",
    ),
  auto: z
    .boolean()
    .default(false)
    .describe(
      "start the next segment by itself when the track's run has ended; a failed run halts the track and turns this off",
    ),
  halt: z
    .object({
      reason: z.string().min(1).max(500),
      at: z.string().max(40).optional().describe("when it halted (ISO); left out: now"),
    })
    .nullable()
    .optional()
    .describe(
      "why the track halted, as sandcastle_queue returns it; null clears it, left out it stays as stored",
    ),
});
/** per-issue test flags of sandcastle_queue_set */
const ticketFlags = z.object({
  deploy: z.boolean().optional().describe("put up the test stack"),
  testnote: z.boolean().optional().describe("write test instructions (implies deploy)"),
  video: z.boolean().optional().describe("record a screencast (implies testnote)"),
});
/** this machine's run settings for a project's tracks, as sandcastle_queue returns them (its nulls included) */
const queueConfig = z.object({
  agent: z
    .string()
    .min(1)
    .max(80)
    .nullable()
    .optional()
    .describe(
      "pins the build agents: an agent key of the project from sandcastle_projects, or custom (then provider and model). Left out or null: not pinned – every start builds with this machine's build-agent model (get_settings), else the project's default agent",
    ),
  provider: z.enum(PROVIDERS).nullable().optional().describe("agent custom only"),
  model: z
    .string()
    .regex(RUN_MODEL_RE)
    .nullable()
    .optional()
    .describe("agent custom only: the model id"),
  parallel: z
    .number()
    .int()
    .min(1)
    .nullable()
    .optional()
    .describe("how many issues are built at the same time; default: the project's"),
  test: z
    .enum(RUN_TESTS)
    .optional()
    .describe(
      "what follows the pull request: none (default), note (test server), instructions (+ test instructions), video (+ screencast)",
    ),
  split: z.enum(["batch", "single"]).optional().describe("default batch"),
  branch: branch
    .nullable()
    .optional()
    .describe("target branch; default: the project's default branch"),
});

/** `cmd a b` from validated tokens. */
const cmd = (...parts: Array<string | number>) => parts.join(" ");

// ---- read_session ----

type Msg = Record<string, unknown>;

export interface CompactSession {
  pane: string;
  status?: unknown;
  title?: unknown;
  model?: unknown;
  running?: unknown;
  line?: unknown;
  todo?: unknown;
  messages: Msg[];
  question?: { id: string; questions: AskQuestion[] };
  /** background jobs of the session still running: ids for read_session_job */
  jobs?: unknown[];
}

/** The object without its undefined fields. */
function defined<T extends Record<string, unknown>>(o: T): T {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

/** The gate's timeline (up to ~100 KB) cut down to what a model needs: messages, tool calls, the open question. */
export function compactTimeline(pane: string, full: Record<string, unknown>): CompactSession {
  const items = (Array.isArray(full.items) ? full.items : []) as TimelineItem[];
  const messages: Msg[] = [];
  let question: CompactSession["question"];
  for (const item of items) {
    switch (item.k) {
      case "user":
        messages.push({ role: "user", text: cut(item.text, 20_000), at: item.at });
        break;
      case "text":
        messages.push(defined({ role: "assistant", text: cut(item.text, 20_000), at: item.at }));
        break;
      case "tools":
        messages.push({
          role: "tools",
          calls: item.calls.map((c: ToolCall) =>
            defined({
              name: c.name,
              label: c.label,
              detail: c.detail,
              status: c.status,
              result: c.result,
              exit: c.exit,
              file: c.file,
              sub: c.sub?.answer ? cut(c.sub.answer, 2000) : undefined,
            }),
          ),
        });
        break;
      case "ask": {
        const questions: AskQuestion[] = item.questions ?? [
          defined({
            question: item.question,
            options: item.options,
            header: item.header,
            descriptions: item.descriptions,
            recommended: item.recommended,
            multi: item.multi,
          }),
        ];
        messages.push(
          defined({
            role: "ask",
            id: item.id,
            pending: item.pending,
            answer: item.answer,
            questions,
          }),
        );
        if (item.pending) question = { id: item.id, questions };
        break;
      }
      case "end":
        messages.push(
          defined({ role: "end", status: item.status, error: item.error, ms: item.ms }),
        );
        break;
      case "info":
        messages.push({ role: "info", text: item.text });
        break;
    }
  }
  return defined({
    pane,
    status: full.status,
    title: full.title,
    model: full.model,
    running: full.running,
    line: full.line,
    todo: full.todo,
    messages,
    question,
    jobs: Array.isArray(full.jobs) && full.jobs.length ? full.jobs : undefined,
  });
}

// ---- wait_session ----

/** How long a non-working status has to hold: omp is idle for a moment between tool calls (watch.ts CONFIRM_MS). */
const SETTLE_MS = 3500;

/** Polls herdr once a second until the pane's agent asks something, has settled, is gone or `timeoutMs` passed. */
export async function waitSession(
  pane: string,
  deps: {
    agents(): Promise<Agent[]>;
    sleep(ms: number): Promise<void>;
    now(): number;
    signal?: AbortSignal;
  },
  timeoutMs: number,
): Promise<{ pane: string; status: string; waitedMs: number; timedOut: boolean }> {
  const t0 = deps.now();
  let idleSince: number | undefined;
  const done = (status: string, timedOut = false) => ({
    pane,
    status,
    waitedMs: deps.now() - t0,
    timedOut,
  });
  for (;;) {
    const a = (await deps.agents()).find((x) => x.pane === pane);
    // closed, or a plain terminal
    if (!a) return done("gone");
    if (a.status === "blocked") return done("blocked");
    if (a.status === "working") idleSince = undefined;
    else {
      idleSince ??= deps.now();
      if (deps.now() - idleSince >= SETTLE_MS) return done(a.status);
    }
    if (deps.now() - t0 >= timeoutMs) return done(a.status, true);
    if (deps.signal?.aborted) throw new GateError("cancelled");
    await deps.sleep(1000);
  }
}

// ---- grill_status ----

/** A grill as grill_status shows it: the 7 steps by label, and how far it is. */
export function grillSummary(g: Grill) {
  const steps = g.steps?.map((s) =>
    defined({ n: s.n, label: s.label, state: s.state, reason: s.reason ?? undefined }),
  );
  const done = g.steps?.filter((s) => s.done).length;
  const current = g.step !== null && g.step <= 7 ? g.steps?.[g.step - 1]?.label : undefined;
  return defined({
    id: g.id,
    slug: g.slug ?? undefined,
    project: g.project ?? undefined,
    n: g.n ?? undefined,
    key: g.key ?? undefined,
    mode: g.mode ?? undefined,
    status: g.status,
    pane: g.pane ?? undefined,
    // without a flow in the Ablauf-Log the progress is unknown, never guessed
    progress:
      done === undefined
        ? "unknown"
        : `${done}/${g.steps?.length ?? 7}${current ? ` – ${g.step}. ${current}` : " – fertig"}`,
    paused: g.paused ?? undefined,
    steps,
    startedAt: g.startedAt ?? undefined,
    updatedAt: g.updatedAt ?? undefined,
  });
}

// ---- hollr_status ----

/** ended runs hollr_status still names */
const ENDED_RUNS = 3;

/** Every pane of the tree in one flat list. */
function sessionList(tree: { workspaces?: TreeWorkspace[] }) {
  return (tree.workspaces ?? []).flatMap((w) =>
    w.tabs.flatMap((t) =>
      t.panes.map((p) =>
        defined({
          pane: p.pane,
          kind: p.agent ?? "shell",
          status: p.status,
          cwd: p.cwd,
          label: w.tabs.length > 1 && t.label ? `${w.label} › ${t.label}` : w.label,
          title: p.agent ? cut(p.title, 80) : undefined,
        }),
      ),
    ),
  );
}

function runSummary(r: Run) {
  // merged and queued issues are in the counts of `progress`
  const open = r.issues.filter((i) => i.phase !== "merged" && i.phase !== "queued");
  return defined({
    id: r.id,
    slug: r.slug ?? undefined,
    project: r.project,
    status: r.status,
    source: r.source,
    pane: r.pane ?? undefined,
    track: r.track?.id,
    branch: r.branch,
    startedAt: r.startedAt ?? undefined,
    endedAt: r.endedAt ?? undefined,
    progress: r.progress,
    pr: r.pr ?? undefined,
    issues: open.length
      ? open.map((i) => defined({ n: i.n, phase: i.phase, reason: i.reason ?? undefined }))
      : undefined,
    doing: r.agent?.doing ?? undefined,
  });
}

/** The sandcastle gate's `status` without logs, flows and what is finished. */
function sandcastleSummary(s: {
  machine?: { host?: string };
  runs?: Run[];
  lock?: RunRecord | null;
  tracks?: { slug: string; id: string; lock: TrackLock }[];
  grills?: Grill[];
}) {
  const runs = s.runs ?? [];
  const ended = runs
    .filter((r) => r.status === "ended")
    .sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""));
  const grills = s.grills ?? [];
  const live = grills.filter((g) => g.status !== "done" && g.status !== "ended");
  return defined({
    host: s.machine?.host,
    lock: s.lock ? { slug: s.lock.slug, pane: s.lock.pane, startedAt: s.lock.startedAt } : null,
    runs: [...runs.filter((r) => r.status !== "ended"), ...ended.slice(0, ENDED_RUNS)].map(
      runSummary,
    ),
    endedRunsOmitted: ended.length > ENDED_RUNS ? ended.length - ENDED_RUNS : undefined,
    tracks: (s.tracks ?? []).map((t) =>
      defined({
        slug: t.slug,
        id: t.id,
        pane: t.lock.pane,
        issues: t.lock.order,
        startedAt: t.lock.startedAt,
        endedAt: t.lock.endedAt ?? undefined,
        endReason: t.lock.endReason ?? undefined,
      }),
    ),
    grills: live.map((g) => {
      const { steps: _, ...summary } = grillSummary(g);
      return summary;
    }),
    grillsFinished: grills.length - live.length || undefined,
  });
}

// ---- the catalog ----

const AGENT = z.enum(["omp", "claude", "codex"]);

export const TOOLS: ToolDef[] = [
  // machines
  tool({
    name: "list_machines",
    group: "machines",
    title: "List machines",
    description:
      "The user's machines: this one (self: true) and every machine the user's Hollr apps are paired with – name, id (a short, stable form of its host key), addresses, user, and whether tools can run there (linked; link_machine connects one, waiting: the user's apps were asked to). Every other tool takes `machine` with a name, host name or id from here. probe: true also asks each machine in parallel whether it answers (online) and its hollr version – a few seconds.",
    input: z.object({
      probe: z
        .boolean()
        .default(false)
        .describe("ask every machine whether it answers, and its hollr version"),
    }),
    readOnly: true,
    local: true,
    run: (a, ctx) => ctx.machines.list(a.probe),
  }),
  tool({
    name: "link_machine",
    group: "machines",
    title: "Link machine",
    description:
      "Connects this machine to another of the user's machines, so tools run there with `machine`: this machine's own key is enrolled there like a paired app's – it only runs `hollr gate`, shows in `hollr devices` on that machine and goes with `hollr revoke` there. With `link` (from `hollr pair --link` on that machine, 10 minutes, one use; a terminal there asks to confirm) it links at once. Without, it asks the user's apps: one paired with that machine hands over a link as soon as it runs, and the next call with `machine` takes it (the answer says so). The host key is checked against the fingerprint the pairing carries; a machine that is linked already answers already: true.",
    input: z.object({
      machine: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("the machine to link: name, host name or id from list_machines"),
      link: z
        .string()
        .regex(/^hollr:\/\/pair\?c=[\w-]+=*$/)
        .max(8000)
        .optional()
        .describe("pairing link from `hollr pair --link` on that machine"),
    }),
    readOnly: false,
    local: true,
    run: (a, ctx) => ctx.machines.link(a),
  }),
  // sessions
  tool({
    name: "list_sessions",
    group: "sessions",
    title: "List sessions",
    description:
      "All herdr workspaces on this machine with their tabs and panes: pane ids, agent kind, status (working, idle, blocked, done), title and folder. Start here to find a pane id.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("tree"),
  }),
  tool({
    name: "read_session",
    group: "sessions",
    title: "Read session",
    description:
      "The conversation of an agent pane: user prompts, answers, tool calls (shortened), status, the open question if the agent is asking one, and the session's running background jobs (`jobs`, ids for read_session_job). If the status is blocked but no question is listed (a permission dialog), read_screen shows it and send_keys answers it.",
    input: z.object({ pane, limit: z.number().int().min(1).max(150).default(40) }),
    readOnly: true,
    run: async (a, ctx) =>
      compactTimeline(
        a.pane,
        (await ctx.gate(cmd("timeline", a.pane, a.limit))) as Record<string, unknown>,
      ),
  }),
  tool({
    name: "read_screen",
    group: "sessions",
    title: "Read screen",
    description:
      "The visible bottom lines of a pane's terminal as plain text – for plain terminals and dialogs the session log does not show.",
    input: z.object({ pane, lines: z.number().int().min(1).max(200).default(40) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(cmd("screen", a.pane, a.lines)),
  }),
  tool({
    name: "wait_session",
    group: "sessions",
    title: "Wait for session",
    description:
      "Waits until the pane's agent is blocked (a question or dialog is open), has settled (idle/done), is gone, or timeout_s passed. Call read_session afterwards.",
    input: z.object({ pane, timeout_s: z.number().int().min(5).max(600).default(120) }),
    readOnly: true,
    run: (a, ctx) =>
      waitSession(
        a.pane,
        { agents: ctx.agents, sleep: (ms) => Bun.sleep(ms), now: Date.now, signal: ctx.signal },
        a.timeout_s * 1000,
      ),
  }),
  tool({
    name: "start_session",
    group: "sessions",
    title: "Start session",
    description:
      "Starts an agent (omp, claude, codex) or a plain shell in a new herdr workspace, or as a new tab in `workspace`; `prompt` is sent once the agent takes prompts. Returns {pane}, or {pane, promptError} when the session started but the prompt failed.",
    input: z.object({
      kind: z.enum(["omp", "claude", "codex", "shell"]),
      cwd: absPath.optional().describe("absolute folder to start in"),
      workspace: ws.optional(),
      label,
      model: z.string().max(80).optional(),
      level: level.optional(),
      prompt: prompt.optional(),
      focus,
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("new", a, { timeoutMs: START_MS }),
  }),
  tool({
    name: "send_prompt",
    group: "sessions",
    title: "Send prompt",
    description:
      "Sends a prompt to the pane's agent (or runs it as a command in a plain terminal). If the agent is blocked on a question, the text answers that question instead.",
    input: z.object({ pane, text: prompt }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("prompt", a.pane), { text: a.text }),
  }),
  tool({
    name: "answer_question",
    group: "sessions",
    title: "Answer question",
    description:
      "Answers the agent's open question (id and questions from read_session): one pick per question, `options` as 0-based option indexes or a free `text`.",
    input: z.object({
      pane,
      id: z.string().max(200).optional().describe("question id from read_session"),
      picks: z
        .array(
          z.object({
            options: z.array(z.number().int().min(0)).optional(),
            text: z.string().max(2000).optional(),
          }),
        )
        .min(1)
        .max(10),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("answer", a.pane), { id: a.id, picks: a.picks }),
  }),
  tool({
    name: "send_keys",
    group: "sessions",
    title: "Send keys",
    description:
      "Presses keys in the pane, in order – for dialogs and terminals. Examples: enter, esc, up, down, tab, ctrl+c, shift+tab, y.",
    input: z.object({
      pane,
      keys: z
        .array(z.string().regex(/^[a-z0-9+]{1,20}$/))
        .min(1)
        .max(10),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("keys", a.pane, ...a.keys)),
  }),
  tool({
    name: "close_session",
    group: "sessions",
    title: "Close session",
    description:
      "Closes the pane and ends its agent; the space stays (its last pane is replaced by a terminal).",
    input: z.object({ pane }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate(cmd("close", a.pane)),
  }),
  tool({
    name: "fork_session",
    group: "sessions",
    title: "Fork session",
    description:
      "Opens a new chat that continues with this pane's session history. `replace` resets an earlier fork of the same pane: a fresh fork takes its place in its tab.",
    input: z.object({
      pane,
      label,
      replace: pane.optional().describe("pane id of an earlier fork of this pane to replace"),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("fork", a.pane), { label: a.label, replace: a.replace }),
  }),
  tool({
    name: "switch_model",
    group: "sessions",
    title: "Switch model",
    description: "Switches the pane's agent to another model (and thinking level).",
    input: z.object({ pane, model, level: level.optional() }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("model", a.pane), { model: a.model, level: a.level }),
  }),
  tool({
    name: "list_models",
    group: "sessions",
    title: "List models",
    description: "The models an agent kind offers on this machine.",
    input: z.object({ kind: AGENT, refresh: z.boolean().default(false) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(a.refresh ? cmd("models", a.kind, "refresh") : cmd("models", a.kind)),
  }),
  tool({
    name: "rename_tab",
    group: "sessions",
    title: "Rename tab",
    description: "Renames a herdr tab (tab id from list_sessions).",
    input: z.object({
      tab: z
        .string()
        .regex(/^[\w-]+:[\w-]+$/)
        .describe("tab id from list_sessions"),
      label: z.string().min(1).max(80),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("rename", a.tab), { label: a.label }),
  }),
  tool({
    name: "list_skills",
    group: "sessions",
    title: "List skills",
    description: "The skills the pane's agent can call from its folder.",
    input: z.object({ pane }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(cmd("skills", a.pane)),
  }),
  tool({
    name: "list_chats",
    group: "sessions",
    title: "List chats",
    description:
      "Chats without a project (the „Chats“ workspace), open and past ones; ids for resume_chat.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("chats", { op: "list" }),
  }),
  tool({
    name: "start_chat",
    group: "sessions",
    title: "Start chat",
    description:
      "Starts a chat without a project in the „Chats“ workspace; `prompt` is sent once the agent takes prompts. Returns {pane} or {pane, promptError}.",
    input: z.object({
      model: model.optional(),
      level: level.optional(),
      label,
      prompt: prompt.optional(),
      focus,
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("chats", { op: "new", ...a }, { timeoutMs: START_MS }),
  }),
  tool({
    name: "resume_chat",
    group: "sessions",
    title: "Resume chat",
    description: "Reopens a past chat (id from list_chats) in a new pane.",
    input: z.object({ id: z.string().min(1).max(200), focus }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("chats", { op: "resume", id: a.id, focus: a.focus }),
  }),
  tool({
    name: "list_agent_kinds",
    group: "sessions",
    title: "List agent kinds",
    description:
      "The kinds start_session can start on this machine: the installed agents (omp, claude, codex) and shell, which always works.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("kinds"),
  }),
  tool({
    name: "session_links",
    group: "sessions",
    title: "Session links",
    description:
      "What ticket keys and issue numbers in the pane point at: the GitHub repo (owner/name) of its folder's origin and the JIRA site with the project key(s) of its .lul-workr.json; null where there is none.",
    input: z.object({ pane }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("links", { pane: a.pane }),
  }),
  tool({
    name: "read_session_job",
    group: "sessions",
    title: "Read session job",
    description:
      "One background job of the pane's omp session (id from read_session `jobs`, or a wait call's jobs): the tool and command that started it, when, its status and – once done – the output the agent got.",
    input: z.object({
      pane,
      id: z
        .string()
        .regex(/^[\w-]{1,40}$/)
        .describe("job id from read_session"),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(cmd("job", a.pane, a.id)),
  }),
  tool({
    name: "upload_file",
    group: "sessions",
    title: "Upload file",
    description:
      "Stores a file (a screenshot, a document) on this machine for an agent – outside every repo, under ~/.cache/hollr/uploads, deleted after 7 days – and returns its path to put into send_prompt. An agent on this machine can name its own file's path instead.",
    input: z.object({
      name: z.string().min(1).max(200).describe("file name; only its last part is kept"),
      data: z
        .string()
        .min(1)
        .max(Math.ceil(UPLOAD_LIMIT / 3) * 4)
        .describe("the file's bytes as base64, at most 20 MB"),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("upload", { name: a.name, data: a.data }),
  }),
  tool({
    name: "get_shared_state",
    group: "sessions",
    title: "Shared app state",
    description:
      "What the desktop app and the phone share about this machine, so both show the same: chatPins and chatTitles (pinned and renamed chats), mySessions („Meine Sitzungen“), unread (panes marked unread), spaceOrder, worktreeOrder and tabOrder (the dragged order), seen, dismissed and hiddenLong (results looked at or removed from the dashboard, keyed by pane with the `since` of its status from list_sessions).",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("shared", { op: "get" }),
  }),
  tool({
    name: "set_shared_state",
    group: "sessions",
    title: "Change shared app state",
    description:
      "Changes one entry of the shared app state (get_shared_state) and returns all of it; both apps follow at once. A list (mySessions, spaceOrder, chatPins) is replaced whole, so read it first – no entry. A map (chatTitles, unread, seen, dismissed, hiddenLong, worktreeOrder, tabOrder) changes one `entry` (the pane, chat or space id). Values: chatTitles a one-line title, unread true, seen / dismissed / hiddenLong the pane's `since`, the orders and lists ids; null removes the entry or empties the list.",
    input: z.object({
      key: z.enum(SHARED_KEYS),
      entry: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("the map's key: pane, chat or space id; left out for a list"),
      value: z
        .union([
          z.number(),
          z.literal(true),
          z.string().min(1).max(120),
          z.array(z.string().min(1).max(200)).max(500),
        ])
        .nullable(),
    }),
    readOnly: false,
    // a list is replaced whole and null empties it: pins or „Meine Sitzungen“ can be gone
    destructive: true,
    run: (a, ctx) =>
      ctx.gate("shared", {
        op: "patch",
        changes: [{ path: a.entry === undefined ? [a.key] : [a.key, a.entry], value: a.value }],
      }),
  }),

  // spaces
  tool({
    name: "list_spaces",
    group: "spaces",
    title: "List spaces",
    description:
      "Spaces (herdr workspaces) with folder, git branch, worktree, origin (Sandcastle run, grill) and pull request.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("spaces"),
  }),
  tool({
    name: "space_info",
    group: "spaces",
    title: "Space info",
    description:
      "What closing the space would lose: uncommitted changes, unpushed commits, running agents, its group.",
    input: z.object({ ws }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("space", { op: "info", ws: a.ws }),
  }),
  tool({
    name: "create_space",
    group: "spaces",
    title: "Create space",
    description: "Opens a new space for a folder, optionally with an agent in it.",
    input: z.object({ cwd: absPath.describe("absolute folder"), label, agent: AGENT.optional() }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("space", { op: "create", ...a }),
  }),
  tool({
    name: "create_worktree",
    group: "spaces",
    title: "Create worktree",
    description:
      "Creates a git worktree with a new branch from the repo of space `ws` and opens it as its own space, optionally with an agent.",
    input: z.object({
      ws: ws.describe("space of the repo, from list_spaces"),
      branch: z.string().min(1).max(200),
      base: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("branch to fork from (default: current)"),
      label,
      agent: AGENT.optional(),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("space", { op: "worktree", ...a }),
  }),
  tool({
    name: "list_space_worktrees",
    group: "spaces",
    title: "List worktrees of a space",
    description: "The git worktrees of the space's repo, with their absolute paths.",
    input: z.object({ ws }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("space", { op: "worktrees", ws: a.ws }),
  }),
  tool({
    name: "open_worktree",
    group: "spaces",
    title: "Open worktree",
    description: "Opens an existing worktree (path from list_space_worktrees) as a space.",
    input: z.object({
      ws,
      path: absPath.describe("absolute worktree path from list_space_worktrees"),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("space", { op: "open", ws: a.ws, cwd: a.path }),
  }),
  tool({
    name: "rename_space",
    group: "spaces",
    title: "Rename space",
    description: "Renames a space.",
    input: z.object({ ws, label: z.string().min(1).max(40) }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("space", { op: "rename", ws: a.ws, label: a.label }),
  }),
  tool({
    name: "close_space",
    group: "spaces",
    title: "Close space",
    description:
      "Closes a space and its agents; optionally removes its worktree and deletes the branch locally and on the remote. Call space_info first and show the user what would be lost; set group only when the user named the group.",
    input: z.object({
      ws,
      removeWorktree: z.boolean().default(false),
      deleteBranch: z.boolean().default(false),
      deleteRemote: z.boolean().default(false),
      force: force.describe("remove although changes or unpushed commits would be lost"),
      group: z.boolean().default(false).describe("close every space of its group"),
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("space", { op: "close", ...a }),
  }),
  tool({
    name: "hide_space",
    group: "spaces",
    title: "Hide space",
    description:
      "Hides a space from both apps' lists, or shows it again with hidden: false; herdr keeps it and its agents running. Spaces Hollr opened for a Sandcastle run or a grill always show. Returns the hidden space ids.",
    input: z.object({ ws, hidden: z.boolean().default(true) }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("space", { op: a.hidden ? "hide" : "unhide", ws: a.ws }),
  }),
  tool({
    name: "list_dirs",
    group: "spaces",
    title: "List folders",
    description:
      "The subfolders of a folder in the home directory, git repos marked with their branch, its parent, and at ~ the usual project places – to pick the folder for create_space or start_session. Never outside the home directory.",
    input: z.object({
      path: z
        .string()
        .max(1000)
        .optional()
        .describe("~/… or absolute inside the home directory; default ~"),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("dirs", { path: a.path }),
  }),

  // git & files
  tool({
    name: "git_status",
    group: "git",
    title: "Git status",
    description: "Changed, staged and untracked files of the space's checkout.",
    input: z.object({ ws }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "changes", ws: a.ws }),
  }),
  tool({
    name: "git_diff",
    group: "git",
    title: "Git diff",
    description: "The uncommitted diff of one file (staged or not).",
    input: z.object({ ws, path: relPath, staged: z.boolean().default(false) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "diff", ...a }),
  }),
  tool({
    name: "git_log",
    group: "git",
    title: "Git log",
    description: "The latest commits of the space's branch.",
    input: z.object({ ws, limit: z.number().int().min(1).max(200).default(40) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "log", ...a }),
  }),
  tool({
    name: "git_show",
    group: "git",
    title: "Git show",
    description: "One commit: message, author and changed files.",
    input: z.object({ ws, hash }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "commit", ...a }),
  }),
  tool({
    name: "git_commit_diff",
    group: "git",
    title: "Git commit diff",
    description: "The diff a commit made, optionally of one file.",
    input: z.object({ ws, hash, path: relPath.optional() }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "commitdiff", ...a }),
  }),
  tool({
    name: "git_branches",
    group: "git",
    title: "Git branches",
    description: "Local and remote branches of the space's repo.",
    input: z.object({ ws }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "branches", ws: a.ws }),
  }),
  tool({
    name: "git_stage",
    group: "git",
    title: "Git stage",
    description: "Stages one file.",
    input: z.object({ ws, path: relPath }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("fs", { op: "stage", ...a }),
  }),
  tool({
    name: "git_unstage",
    group: "git",
    title: "Git unstage",
    description: "Unstages one file; its changes stay in the working tree.",
    input: z.object({ ws, path: relPath }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("fs", { op: "unstage", ...a }),
  }),
  tool({
    name: "git_discard",
    group: "git",
    title: "Git discard",
    description: "Discards the uncommitted changes of one file – they are lost.",
    input: z.object({ ws, path: relPath }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("fs", { op: "discard", ...a }),
  }),
  tool({
    name: "git_commit",
    group: "git",
    title: "Git commit",
    description: "Commits the staged changes, or every change with all: true.",
    input: z.object({ ws, message: z.string().min(1).max(5000), all: z.boolean().default(false) }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("fs", { op: "gitcommit", ...a }),
  }),
  tool({
    name: "git_push",
    group: "git",
    title: "Git push",
    description: "Pushes the space's branch to its remote.",
    input: z.object({ ws }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("fs", { op: "push", ws: a.ws }),
  }),
  tool({
    name: "git_open_pr",
    group: "git",
    title: "Open pull request",
    description:
      "Pushes the branch and opens a pull request with `gh pr create --fill`, or returns the one that exists.",
    input: z.object({ ws }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("fs", { op: "pr", ws: a.ws }),
  }),
  tool({
    name: "git_graph",
    group: "git",
    title: "Git graph",
    description:
      "The history of the space's repo in topological order, newest first: each commit with hash, parents, subject, author, time and refs – with remotes: true also what exists only on a remote-tracking branch (no fetch). Lists the remote names and the uncommitted changes' summary.",
    input: z.object({
      ws,
      limit: z.number().int().min(1).max(400).default(150),
      remotes: z.boolean().default(false).describe("include remote-tracking branches"),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "graph", ...a }),
  }),
  tool({
    name: "list_files",
    group: "git",
    title: "List files",
    description: "The entries of a folder in the space (its root without path).",
    input: z.object({ ws, path: relPath.optional() }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "ls", ...a }),
  }),
  tool({
    name: "find_files",
    group: "git",
    title: "Find files",
    description: "Files in the space whose path matches `query` (fuzzy).",
    input: z.object({
      ws,
      query: z.string().min(1).max(200),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("fs", { op: "files", ...a }),
  }),
  tool({
    name: "read_file",
    group: "git",
    title: "Read file",
    description:
      "A file's content: absolute, or relative to the pane's folder (to home without pane). Secret files (keys, .env …) are refused.",
    input: z.object({
      path: z.string().min(1).max(1000),
      pane: pane.optional(),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(a.pane ? cmd("file", a.pane) : "file", { path: a.path }),
  }),

  // server
  tool({
    name: "hollr_status",
    group: "server",
    title: "Hollr status",
    description:
      "What is going on on this machine, in one call: `sessions` (every pane with its kind – omp, claude, codex or shell –, status, folder, its space's label and the agent's title), `sandcastle` (the run lock, the runs with status and progress – the live ones and the last ended –, the tracks' runs, the live grills with their progress), `jobs` (the background jobs that run or failed, as list_jobs) and `usage` (the coding plans' limits, `used` from 0 to 1). Compact – no logs, nothing finished long ago: read_session, sandcastle_status, grill_status, list_jobs and usage_limits have the details. A part that could not be read is {error} in its place.",
    input: z.object({}),
    readOnly: true,
    run: async (_, ctx) => {
      const part = async <T>(command: string, body: unknown, shape: (reply: T) => unknown) => {
        try {
          return shape((await ctx.gate(command, body, { timeoutMs: STATUS_MS })) as T);
        } catch (err) {
          // the client went away: nobody is left to report a part to
          if (ctx.signal.aborted) throw err;
          return { error: err instanceof Error ? err.message : String(err) };
        }
      };
      const [sessions, sandcastle, jobs, usage] = await Promise.all([
        part("tree", undefined, sessionList),
        part("sandcastle", { op: "status" }, sandcastleSummary),
        part("jobs", { op: "list" }, (r: { jobs?: ServerJob[] }) =>
          (r.jobs ?? []).filter((j) => j.state !== "done"),
        ),
        part("usage", undefined, (r: { limits?: UsageLimit[]; fetchedAt?: number }) => ({
          limits: r.limits ?? [],
          fetchedAt: r.fetchedAt,
        })),
      ]);
      return { sessions, sandcastle, jobs, usage };
    },
  }),
  tool({
    name: "server_info",
    group: "server",
    title: "Server info",
    description: "This machine: hollr version, setup checks, CPU, memory, disk.",
    input: z.object({ lang: z.enum(["de", "en"]).default("de") }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(cmd("sysinfo", a.lang)),
  }),
  tool({
    name: "usage_limits",
    group: "server",
    title: "Usage limits",
    description: "The coding plans' current usage and limits (Claude, Codex …).",
    input: z.object({ refresh: z.boolean().default(false) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(a.refresh ? "usage refresh" : "usage"),
  }),
  tool({
    name: "usage_history",
    group: "server",
    title: "Usage history",
    description: "Usage per day over the last days.",
    input: z.object({ days: z.number().int().min(1).max(90).default(7) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(cmd("usage", "history", a.days)),
  }),
  tool({
    name: "get_settings",
    group: "server",
    title: "Settings",
    description:
      "This machine's settings: the omp model and thinking level per role that Hollr starts its own sessions with when a call names none – grill, autoGrill, ticket (jira_ticket_create), sandcastleSession (the session that drives a run), sandcastleAgents (the run's build agents when its config names no agent: custom omp with this model) – and the auto-grill advisor. A null model means automatic: omp's configured default while its quota lasts, else the best model whose quota lasts (sandcastleAgents: the project's default agent); a null level means omp's default. `omp: true` adds omp's models whose quota lasts and thinking levels to choose from, and `auto`: the model a session without one starts with now.",
    input: z.object({ omp: z.boolean().default(false) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("settings", { op: "get", omp: a.omp }),
  }),
  tool({
    name: "set_settings",
    group: "server",
    title: "Change settings",
    description:
      "Changes this machine's settings (get_settings) and returns them. A patch: a role given replaces that role – null or an empty object puts it back to the default –, a role left out stays. Models are checked against omp's list on this machine and stored by id. From then on every grill, ticket and run started without its own model or effort uses them, from the apps, the board and MCP alike.",
    input: z.object({
      models: z
        .object(
          Object.fromEntries(MODEL_ROLES.map((role) => [role, modelChoice])) as Record<
            ModelRole,
            typeof modelChoice
          >,
        )
        .optional(),
      advisor: advisor.describe(
        "the advisor model an auto-grill consults when its start names none; null: none",
      ),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("settings", { op: "set", ...a }),
  }),
  tool({
    name: "list_ports",
    group: "server",
    title: "List ports",
    description: "Web servers listening on this machine.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("ports"),
  }),
  tool({
    name: "tool_versions",
    group: "server",
    title: "Tool versions",
    description:
      "Installed versions of herdr, omp, claude, codex, lul-workr and hollr, with running updates; check: true looks up the latest versions.",
    input: z.object({ check: z.boolean().default(false) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("tools", { op: a.check ? "check" : "list", lang: "de" }),
  }),
  tool({
    name: "update_tool",
    group: "server",
    title: "Update tool",
    description:
      "Starts updating a tool in the background and returns at once; tool_versions shows its progress.",
    input: z.object({ name: z.enum(TOOL_NAMES) }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("tools", { op: "run", name: a.name, lang: "de" }),
  }),
  tool({
    name: "restart_watcher",
    group: "server",
    title: "Restart watcher",
    description:
      "Restarts Hollr's watcher on this machine (the setup checklist's fix): the service that keeps herdr running, sends the push notices and runs the Sandcastle autopilot. Answers ok when it came back.",
    input: z.object({}),
    readOnly: false,
    run: (_, ctx) => ctx.gate("tools", { op: "restart-watch" }),
  }),
  tool({
    name: "push_test",
    group: "server",
    title: "Send test notice",
    description:
      "Sends a test push notice to every paired phone, as the apps' „Test-Mitteilung“ does; answers whether push is set up and how many notices went out.",
    input: z.object({}),
    readOnly: false,
    run: (_, ctx) => ctx.gate("push", { op: "test" }),
  }),
  tool({
    name: "list_jobs",
    group: "server",
    title: "List jobs",
    description:
      "This machine's background jobs – the slow work Hollr runs on the server once it was confirmed: cleanup (kind worktrees, artifacts = build folders, docker, caches, gitclean, procs = ending processes), the Sandcastle setup steps (kind setup: clone, install) and upkeep steps (kind upkeep: migrate, pull, image) per repo, and tool updates (kind tools). Each job has its id, a label saying what it does, state (running, done, failed), `progress` while it runs (the queue's step – queued, running … – or the last line of its log) and, when it failed, the tail of its output in `error`. Lists the running and failed ones; a finished cleanup job is gone, the last run of a step or tool update stays on record and shows with finished: true. A clone of a repo this machine does not know yet shows only with its slug in `slugs`.",
    input: z.object({
      finished: z.boolean().default(false).describe("also list finished jobs still on record"),
      slugs: z
        .array(repoSlug)
        .max(60)
        .optional()
        .describe("repos whose setup jobs to look for besides this machine's projects"),
    }),
    readOnly: true,
    run: async (a, ctx) => {
      const r = (await ctx.gate("jobs", { op: "list", slugs: a.slugs })) as {
        jobs?: ServerJob[];
      };
      const jobs = r.jobs ?? [];
      return { ...r, jobs: a.finished ? jobs : jobs.filter((j) => j.state !== "done") };
    },
  }),
  tool({
    name: "read_job",
    group: "server",
    title: "Read job output",
    description:
      "One background job (kind and id from list_jobs) with everything that was kept of its output: the whole log of a setup or upkeep step or a tool update (the last 150,000 characters of a longer one, `truncated` then), for a cleanup job what its failure left – a cleanup job that runs has no output yet.",
    input: z.object({ kind: z.enum(JOB_KINDS), id: jobId }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("jobs", { op: "output", kind: a.kind, id: a.id }),
  }),
  tool({
    name: "retry_job",
    group: "server",
    title: "Retry job",
    description:
      "Runs a failed cleanup job again (kind and id from list_jobs) with what was confirmed for it – checked again like a new one, queued, and back at once; list_jobs shows it. Only the cleanup kinds have a retry of their own. A failed setup or upkeep step or tool update is retried by starting the same request again: setup_clone, setup_install, upkeep_migrate (goes on where it failed), upkeep_pull, upkeep_image, update_tool; a process that did not end: end_process again, with signal KILL.",
    input: z.object({ kind: z.enum(RETRY_KINDS), id: jobId }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("jobs", { op: "retry", kind: a.kind, id: a.id }),
  }),
  tool({
    name: "dismiss_job",
    group: "server",
    title: "Dismiss job",
    description:
      "Drops a failed cleanup job (kind and id from list_jobs) from its entry without running it again; what it should have removed stays. For the cleanup kinds, and for a procs job that is over. Setup and upkeep steps and tool updates keep their last result until they run again.",
    input: z.object({ kind: z.enum(DISMISS_KINDS), id: jobId }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("jobs", { op: "dismiss", kind: a.kind, id: a.id }),
  }),
  tool({
    name: "integrations_status",
    group: "server",
    title: "Integrations status",
    description:
      "Which accesses this machine has stored (the apps' Settings › Zugänge): JIRA with site, e-mail and account, GitHub with account, scopes, expiry and whether gh uses it; null where none is stored. Never a token – storing or removing an access stays in the apps.",
    input: z.object({}),
    readOnly: true,
    run: async (_, ctx) => {
      const r = (await ctx.gate("secrets", { op: "status" })) as {
        jira?: Record<string, unknown> | null;
        github?: Record<string, unknown> | null;
      };
      // field by field: a token in the reply would never be passed on
      const { jira, github } = r;
      return {
        jira: jira
          ? {
              site: jira.site,
              email: jira.email,
              account: jira.account ?? null,
              updatedAt: jira.updatedAt,
            }
          : null,
        github: github
          ? {
              account: github.account,
              scopes: github.scopes ?? null,
              expiresAt: github.expiresAt ?? null,
              updatedAt: github.updatedAt,
              gh: github.gh,
            }
          : null,
      };
    },
  }),
  tool({
    name: "github_setup_git",
    group: "server",
    title: "Let git use gh",
    description:
      "Runs `gh auth setup-git` for github.com, so git pushes over https with gh's stored login – the fix for server_info's „git → GitHub“ check. Takes and returns no token.",
    input: z.object({}),
    readOnly: false,
    run: (_, ctx) => ctx.gate("secrets", { op: "setup-git" }),
  }),
  tool({
    name: "list_plugins",
    group: "server",
    title: "List plugins",
    description:
      "The plugins linked on this machine (the apps' Plugins): id, name, description, version, and an error for one whose manifest is broken.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("plugins", { op: "list" }),
  }),
  tool({
    name: "plugin_updates",
    group: "server",
    title: "Plugin updates",
    description:
      "Per linked plugin: its version, the version its checkout's upstream brings (fetched first), the commits there that touch it, and whether update_plugin can run or what stops it.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("plugins", { op: "updates" }),
  }),
  tool({
    name: "update_plugin",
    group: "server",
    title: "Update plugin",
    description:
      "Fast-forwards the checkout a plugin lives in to its upstream – never a merge commit, never over local changes in the plugin folder – and stops the plugin, so its next start runs the new code.",
    input: z.object({ id: pluginId }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("plugins", { op: "update", id: a.id }),
  }),
  tool({
    name: "plugin_api",
    group: "server",
    title: "Plugin API",
    description:
      "A GET of the plugin's own API (`/api/…`, with a query if it takes one), started if it is not running; returns the plugin's JSON. The Sandcastle board, for one, answers its issues and runs here. Not a reading tool: it may start the plugin's process.",
    input: z.object({
      id: pluginId,
      path: z
        .string()
        .regex(/^\/api\/[^\s\\#]*$/)
        .max(2000)
        .describe("path under /api/, e.g. /api/issues?slug=acme/shop"),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("plugins", { op: "api", id: a.id, path: a.path }),
  }),

  // sandcastle
  tool({
    name: "sandcastle_projects",
    group: "sandcastle",
    title: "Sandcastle projects",
    description:
      "Projects set up for Sandcastle runs on this machine, with their agents and slugs.",
    input: z.object({ refresh: z.boolean().default(false) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "projects", refresh: a.refresh }),
  }),
  tool({
    name: "sandcastle_status",
    group: "sandcastle",
    title: "Sandcastle status",
    description: "The running Sandcastle run: its tracks, their state and log paths.",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("sandcastle", { op: "status" }),
  }),
  tool({
    name: "sandcastle_log",
    group: "sandcastle",
    title: "Sandcastle log",
    description: "A piece of a run's log (path from sandcastle_status), from `offset` bytes on.",
    input: z.object({
      path: z.string().min(1).max(1000),
      offset: z.number().int().min(0).optional(),
      max: z.number().int().min(1).max(2_000_000).optional(),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "log", ...a }),
  }),
  tool({
    name: "sandcastle_queue",
    group: "sandcastle",
    title: "Sandcastle queue",
    description: "The issues queued for the project's next run.",
    input: z.object({ slug }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "queue", slug: a.slug }),
  }),
  tool({
    name: "sandcastle_queues",
    group: "sandcastle",
    title: "Sandcastle queues",
    description:
      "Every project's queue on this machine in one call, by project slug (each as sandcastle_queue returns it).",
    input: z.object({}),
    readOnly: true,
    run: (_, ctx) => ctx.gate("sandcastle", { op: "queues" }),
  }),
  tool({
    name: "sandcastle_queue_add",
    group: "sandcastle",
    title: "Add to Sandcastle queue",
    description: "Adds issue numbers to the project's queue.",
    input: z.object({ slug, issues }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "queue-add", slug: a.slug, add: a.issues }),
  }),
  tool({
    name: "sandcastle_queue_remove",
    group: "sandcastle",
    title: "Remove from Sandcastle queue",
    description: "Removes issue numbers from the project's queue.",
    input: z.object({ slug, issues }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "queue-remove", slug: a.slug, remove: a.issues }),
  }),
  tool({
    name: "sandcastle_queue_set",
    group: "sandcastle",
    title: "Set Sandcastle queue",
    description:
      "Sets the project's run plan on this machine and returns the stored queue (as sandcastle_queue). Each field given replaces the stored one, a field left out stays; what sandcastle_queue returns can be sent back as it is. `tracks` are the board's tracks („Spuren“): the list replaces every stored track, so call sandcastle_queue first and send all that should stay, with its `rev`: the write is then refused (\"stale: …\") when the plan changed since – read it again and redo the change; sandcastle_advance starts a track's active segment. `tickets` is merged into the stored per-issue test flags. `config` are this machine's run settings for the project's tracks: with an `agent` the build agents are pinned, without one every start follows this machine's build-agent model (get_settings), else the project's default agent; null puts all of it back to the defaults. `order` is the plain queue a run without tracks builds, what sandcastle_queue_add and sandcastle_queue_remove edit.",
    input: z.object({
      slug,
      order: z
        .array(issueNumber)
        .max(500)
        .optional()
        .describe("the plain queue: GitHub issue numbers in build order"),
      tickets: z
        .record(z.string().regex(/^\d+$/), ticketFlags.nullable())
        .optional()
        .describe(
          "test flags per issue, key = issue number: {deploy, testnote, video}; null removes that issue's flags",
        ),
      tracks: z.array(track).max(50).optional(),
      config: queueConfig.nullable().optional(),
      rev: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          "the queue's rev from sandcastle_queue: refused when the stored plan changed since",
        ),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "queue-set", ...a }),
  }),
  tool({
    name: "sandcastle_preview",
    group: "sandcastle",
    title: "Sandcastle preview",
    description:
      "What a run with this config would do – the skill line, the tickets, and the models its session and build agents would get – without starting it. `tickets` defaults to the queue.",
    input: z.object({
      slug,
      config: runConfig.default({}),
      tickets: issues.optional(),
      model: ompModel,
      effort,
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "preview", ...a }),
  }),
  tool({
    name: "sandcastle_start",
    group: "sandcastle",
    title: "Start Sandcastle run",
    description:
      "Starts a Sandcastle run in its own omp session and returns at once; sandcastle_status shows its progress. Call sandcastle_preview first. `model` / `effort` are the session's; the build agents come from `config`.",
    input: z.object({
      slug,
      config: runConfig.default({}),
      tickets: issues.optional(),
      model: ompModel,
      effort,
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "start", ...a }, { timeoutMs: START_MS }),
  }),
  tool({
    name: "sandcastle_advance",
    group: "sandcastle",
    title: "Advance Sandcastle track",
    description:
      "Moves a track of the running run on to its next stage. `model` / `effort` are those of the session it starts.",
    input: z.object({
      slug,
      track: z.string().min(1).max(200),
      force: z.boolean().default(false),
      model: ompModel,
      effort,
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "advance", ...a }, { timeoutMs: START_MS }),
  }),
  tool({
    name: "sandcastle_stop_track",
    group: "sandcastle",
    title: "Stop Sandcastle track",
    description: "Stops one track of the running run.",
    input: z.object({ slug, track: z.string().min(1).max(200) }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "track-stop", ...a }),
  }),
  tool({
    name: "sandcastle_cleanup_check",
    group: "sandcastle",
    title: "Check Sandcastle track cleanup",
    description:
      "What an ended track run left behind (track id from sandcastle_status `tracks`): only the steps with something to do – session, stack (workr test server), pr, worktree (folder and branch), story (back to „Bereit“) – each with what it would lose (`loss`). Refused while the run is still going. Show the losses to the user before sandcastle_cleanup.",
    input: z.object({ slug, track: z.string().min(1).max(200) }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "track-cleanup-check", ...a }),
  }),
  tool({
    name: "sandcastle_cleanup",
    group: "sandcastle",
    title: "Clean up Sandcastle track",
    description:
      "Queues removing what an ended track run left behind as a background job and returns at once; sandcastle_status shows its progress as the track's `cleanup`. `steps` from sandcastle_cleanup_check; a step with a `loss` goes only when it is also in `force` – set that only after showing the user the loss. A failed job: retry_job / dismiss_job with kind trackclean and id `<slug>#<track>`. Its story step also takes the queue and grill labels off the issues.",
    input: z.object({
      slug,
      track: z.string().min(1).max(200),
      steps: z.array(z.enum(STEP_IDS)).min(1).max(STEP_IDS.length),
      force: z.array(z.enum(STEP_IDS)).max(STEP_IDS.length).default([]),
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "track-cleanup", ...a }),
  }),
  tool({
    name: "sandcastle_stop",
    group: "sandcastle",
    title: "Stop Sandcastle run",
    description: "Stops the running run (Ctrl-C into its session).",
    input: z.object({}),
    readOnly: false,
    destructive: true,
    run: (_, ctx) => ctx.gate("sandcastle", { op: "stop" }),
  }),
  tool({
    name: "sandcastle_release",
    group: "sandcastle",
    title: "Release Sandcastle lock",
    description: "Releases a stale run lock only; nothing running is stopped.",
    input: z.object({}),
    readOnly: false,
    run: (_, ctx) => ctx.gate("sandcastle", { op: "release" }),
  }),
  tool({
    name: "grill_status",
    group: "sandcastle",
    title: "Grill status",
    description:
      "The grills on this machine (all, or one project's), live ones first: ticket (issue n, JIRA key), mode, status (running, waiting, idle, done, ended), pane, and progress through the 7 steps (Ticket gelesen … Bericht) from the Ablauf-Log; progress is unknown until the skill logs its flow.",
    input: z.object({ slug: slug.optional() }),
    readOnly: true,
    run: async (a, ctx) => {
      const r = (await ctx.gate("sandcastle", { op: "grills", slug: a.slug })) as {
        grills?: Grill[];
      };
      return { grills: (r.grills ?? []).map(grillSummary) };
    },
  }),
  tool({
    name: "grill_start",
    group: "sandcastle",
    title: "Start grill",
    description:
      "Starts grilling a ticket in an omp session in the project's main checkout (/skill:lul-workr-grill-jira-ticket, or -auto-grill- with mode auto) and returns at once with the grill and its pane; follow it with wait_session / read_session / answer_question, or grill_status. Give the GitHub issue `n`, the JIRA `key`, or both – a key alone works before any GitHub issue exists. At most one live grill per ticket.",
    input: z.object({
      slug,
      n: z.number().int().positive().optional().describe("GitHub issue number of the ticket"),
      key: jiraKey.optional(),
      mode: z.enum(["interactive", "auto"]).default("interactive"),
      advisor: advisor.describe(
        "auto mode only: the advisor model the skill consults. Left out: this machine's advisor (get_settings); null: no advisor even where one is set",
      ),
      model: ompModel,
      effort,
    }),
    readOnly: false,
    run: (a, ctx) => {
      if (a.n === undefined && a.key === undefined)
        throw new GateError("bad_request", "give n (GitHub issue) or key (JIRA key)");
      return ctx.gate("sandcastle", { op: "grill-start", ...a }, { timeoutMs: START_MS });
    },
  }),
  tool({
    name: "jira_ticket_create",
    group: "sandcastle",
    title: "Create JIRA ticket",
    description:
      "Starts an omp session in the project's main checkout that turns a raw description into a JIRA ticket of the project's JIRA project (/skill:lul-workr-jira-ticket) with this machine's stored JIRA access, and returns at once with its pane. The skill researches, asks what is open and shows a preview before it creates anything: follow it with wait_session / read_session / answer_question.",
    input: z.object({
      slug,
      description: z
        .string()
        .min(1)
        .max(20_000)
        .describe("what the ticket is about, in plain words"),
      model: ompModel,
      effort,
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "ticket-create", ...a }, { timeoutMs: START_MS }),
  }),

  // sandcastle: setup, checkouts, upkeep
  tool({
    name: "setup_check",
    group: "sandcastle",
    title: "Sandcastle setup check",
    description:
      "Whether a repo is ready for Sandcastle runs on this machine: where its checkout is (or where setup_clone would put it), a checklist (cloned, Docker, GitHub CLI, Node, package manager, agent CLI, dependencies, the untracked setup files, the central sandcastle.env, queue support) whose items carry ok, detail and the step that mends them (`fix` clone → setup_clone, files → setup_files_write, install → setup_install), and the clone and install jobs with state and log tail. `expect` names the setup files that have to be there (default: all three).",
    input: z.object({ slug: repoSlug, expect: z.array(setupFile).optional() }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "setup-check", ...a }),
  }),
  tool({
    name: "setup_clone",
    group: "sandcastle",
    title: "Clone repo",
    description:
      "Starts cloning a GitHub repo into this machine's projects folder as a background job and returns at once with the target path and the job; setup_check shows it, so does list_jobs with the slug in `slugs`. Never over an existing folder. Over SSH when this machine's checkouts use SSH, else with gh.",
    input: z.object({ slug: repoSlug }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "setup-clone", slug: a.slug }),
  }),
  tool({
    name: "setup_files",
    group: "sandcastle",
    title: "Setup files",
    description:
      "Which of the untracked setup files (.lul-workr.json, .env, .sandcastle/.env) the repo's checkout has: size, whether a file carries secrets, and the names of its secret-looking keys – never a value.",
    input: z.object({ slug: repoSlug }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "setup-files", slug: a.slug }),
  }),
  tool({
    name: "setup_files_read",
    group: "sandcastle",
    title: "Read setup files",
    description:
      "The contents of setup files of the repo's checkout (.lul-workr.json, .env, .sandcastle/.env, up to 64 KiB each) – to carry them to another machine's setup_files_write. They hold env secrets: read them only for a move the user asked for, and never quote them.",
    input: z.object({ slug: repoSlug, paths: z.array(setupFile).min(1) }),
    // changes nothing, but its answer is the files' contents, env secrets included: not a reading tool, so
    // `hollr mcp --read-only` never hands them out
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "setup-files-read", ...a }),
  }),
  tool({
    name: "setup_files_write",
    group: "sandcastle",
    title: "Write setup files",
    description:
      "Writes setup files into the repo's checkout on this machine: the env files with mode 600, .lul-workr.json (valid JSON whose repo.slug is this repo) with 644. A file that exists is refused unless overwrite: true – then it is replaced and its old content is lost. Every file is checked before the first one is written.",
    input: z.object({
      slug: repoSlug,
      files: z
        .array(z.object({ path: setupFile, content: z.string().max(64 * 1024) }))
        .min(1)
        .max(SETUP_FILES.length),
      overwrite: z.boolean().default(false).describe("replace files that exist"),
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "setup-files-write", ...a }),
  }),
  tool({
    name: "setup_install",
    group: "sandcastle",
    title: "Install dependencies",
    description:
      "Starts installing the checkout's dependencies with its lockfile's package manager (frozen lockfile) as a background job and returns at once with the job; setup_check and list_jobs show it.",
    input: z.object({ slug: repoSlug }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "setup-install", slug: a.slug }),
  }),
  tool({
    name: "branch_checkouts",
    group: "sandcastle",
    title: "Checkouts of a branch",
    description:
      "The checkouts of a branch of the project on this machine: path, its open space (`ws`) if it has one, and whether it is the project's main checkout.",
    input: z.object({ slug, branch }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "branch-checkouts", ...a }),
  }),
  tool({
    name: "branch_checkout",
    group: "sandcastle",
    title: "Check out branch",
    description:
      "Opens a branch of the project (a pull request's, say) as a worktree space and returns {ws, pane, path, existed, note?}. A checkout of the branch that exists is opened, never a second one made; otherwise the branch is fetched from origin and a worktree created. A checkout it opens or makes gets the main checkout's setup files, and its dependency install starts in its pane. Nothing is deleted or reset: a local branch is only fast-forwarded to origin, one that went its own way is checked out as it is (`note` says so).",
    input: z.object({ slug, branch }),
    readOnly: false,
    run: (a, ctx) =>
      ctx.gate("sandcastle", { op: "branch-checkout", ...a }, { timeoutMs: START_MS }),
  }),
  tool({
    name: "upkeep_state",
    group: "sandcastle",
    title: "Sandcastle upkeep state",
    description:
      "What each lul-workr project on this machine needs next: `check` (lul-workr's project check: mode bundle, forked or none, the required and installed version, problems, warnings), `image` (why the sandbox image has to be built; null = current), `git` (branch, clean, default branch), the jobs of its steps (clone, migrate, pull, image) with state and log tail, and the pull request its last migration opened. `slugs` adds repos this machine may lack, with where a clone would go. Takes a few seconds per project.",
    input: z.object({ slugs: z.array(repoSlug).max(60).optional() }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "upkeep-state", slugs: a.slugs }),
  }),
  tool({
    name: "upkeep_preview",
    group: "sandcastle",
    title: "Preview migration",
    description:
      "What migrating a forked project to the lul-workr bundle would change: each file it adds, changes or removes with its diff against the checkout, and the base it would start from. Nothing is written into the project.",
    input: z.object({ slug: repoSlug }),
    readOnly: true,
    run: (a, ctx) =>
      ctx.gate("sandcastle", { op: "upkeep-preview", slug: a.slug }, { timeoutMs: START_MS }),
  }),
  tool({
    name: "upkeep_migrate",
    group: "sandcastle",
    title: "Migrate to the bundle",
    description:
      "Starts migrating a forked project to the lul-workr bundle as a background job and returns at once with the job: in a worktree of its own on branch lul-workr/migrate-bundle, pushed and opened as a pull request – never a commit on the default branch. upkeep_state shows the job and its pull request, list_jobs the job; started again after a failure it goes on where it stopped. Call upkeep_preview first.",
    input: z.object({ slug: repoSlug }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "upkeep-migrate", slug: a.slug }),
  }),
  tool({
    name: "upkeep_pull",
    group: "sandcastle",
    title: "Pull project",
    description:
      "Starts `git pull --ff-only` in the project's main checkout as a background job and returns at once with the job; upkeep_state and list_jobs show it. Refused unless the checkout is clean and on its default branch.",
    input: z.object({ slug: repoSlug }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "upkeep-pull", slug: a.slug }),
  }),
  tool({
    name: "upkeep_image",
    group: "sandcastle",
    title: "Build sandbox image",
    description:
      "Starts building the project's sandbox image (`lul-workr image build`: the base image, then the project's) as a background job and returns at once with the job; upkeep_state and list_jobs show it. Bundle projects only, and Docker has to run.",
    input: z.object({ slug: repoSlug }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "upkeep-image", slug: a.slug }),
  }),

  // cleanup
  tool({
    name: "cleanup_scan",
    group: "cleanup",
    title: "Cleanup scan",
    description:
      "What can be cleaned up in one area, with sizes, what would be lost, and the cleanup jobs (`jobs`) with their progress and failures. A scan runs in the background: call again until it is done; rescan starts a fresh one.",
    input: z.object({
      area: z.enum(["worktrees", "docker", "caches", "procs", "gitclean"]),
      rescan: z.boolean().default(false),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate(a.area, { op: a.rescan && a.area !== "procs" ? "rescan" : "scan" }),
  }),
  tool({
    name: "build_dirs_check",
    group: "cleanup",
    title: "Check build folders",
    description:
      "The build and dependency folders of a checkout (root from the worktrees scan) with their sizes.",
    input: z.object({ root: absPath }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("artifacts", { op: "check", root: a.root }),
  }),
  tool({
    name: "remove_worktree",
    group: "cleanup",
    title: "Remove worktree",
    description:
      "Queues removing a worktree (path from the worktrees scan) as a background job and returns at once; cleanup_scan shows its progress. Set force only after showing the user what the scan reports as lost.",
    input: z.object({ path: absPath, deleteBranch: z.boolean().default(false), force }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("worktrees", { op: "remove", ...a }),
  }),
  tool({
    name: "worktree_check",
    group: "cleanup",
    title: "Check worktree",
    description:
      "What removing a worktree (path from the worktrees scan) would lose, checked now: uncommitted and unpushed changes, its open space, size, whether its branch can be deleted, and `blocked` – why it cannot go even with force.",
    input: z.object({ path: absPath }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("worktrees", { op: "check", path: a.path }),
  }),
  tool({
    name: "prune_worktrees",
    group: "cleanup",
    title: "Prune worktrees",
    description:
      "Queues `git worktree prune` for a repo as a background job and returns at once; cleanup_scan shows its progress.",
    input: z.object({ repo: absPath }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("worktrees", { op: "prune", repo: a.repo }),
  }),
  tool({
    name: "remove_build_dirs",
    group: "cleanup",
    title: "Remove build folders",
    description:
      "Queues removing build folders of a checkout (from build_dirs_check) as a background job and returns at once. Set force only after showing the user what the check reports as lost.",
    input: z.object({
      root: absPath,
      dirs: z.array(z.string().min(1).max(1000)).min(1).max(200),
      force,
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("artifacts", { op: "remove", ...a }),
  }),
  tool({
    name: "remove_docker",
    group: "cleanup",
    title: "Remove Docker items",
    description:
      "Queues removing Docker images, containers, volumes or stacks (keys from the docker scan) as a background job and returns at once. Set force only after showing the user what the scan reports as lost.",
    input: z.object({
      keys: z.array(z.string().min(1).max(300)).min(1).max(200),
      force,
      volumes: z.boolean().default(false).describe("also remove a stack's volumes"),
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("docker", { op: "remove", ...a }),
  }),
  tool({
    name: "clean_cache",
    group: "cleanup",
    title: "Clean cache",
    description:
      "Queues clearing a tool cache (id from the caches scan) as a background job and returns at once.",
    input: z.object({ id: z.string().regex(/^[\w.-]{1,64}$/) }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("caches", { op: "clean", id: a.id }),
  }),
  tool({
    name: "run_mole",
    group: "cleanup",
    title: "Run Mole",
    description:
      "Queues a Mole job (the caches scan's `mole` part, macOS) as a background job and returns at once: mole-install (brew install mole), mole-clean (`mo clean`: the system caches its preview lists), mole-purge (`mo purge --yes`: the project build folders its preview lists – `paths` must name every one of them that is not cloud-synced). Show the user the preview first.",
    input: z.object({
      id: z.enum(MOLE_JOBS),
      paths: z
        .array(z.string().min(1).max(1000))
        .max(5000)
        .optional()
        .describe("mole-purge: the preview's paths, as the caches scan lists them"),
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("caches", { op: "mole", id: a.id, paths: a.paths }),
  }),
  tool({
    name: "end_process",
    group: "cleanup",
    title: "End process",
    description:
      "Queues ending a process (pid and started from the procs scan) as a background job and returns at once; agent: true is needed for an agent's process.",
    input: z.object({
      pid: z.number().int().positive(),
      started: z.number().describe("the process's start time from the procs scan"),
      signal: z.enum(["TERM", "KILL"]).default("TERM"),
      agent: z.boolean().default(false),
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("procs", { op: "end", ...a }),
  }),
  tool({
    name: "git_cleanup",
    group: "cleanup",
    title: "Git cleanup",
    description:
      "Queues deleting branches, stashes, Actions caches/artifacts or a gc of a repo (from the gitclean scan) as a background job and returns at once; `names` deletes several of one kind. Set force only after showing the user what the scan reports as lost.",
    input: z.object({
      repo: absPath,
      kind: z.enum(KINDS as [Kind, ...Kind[]]),
      name: z.string().max(300).optional(),
      names: z.array(z.string().min(1).max(300)).min(1).max(200).optional(),
      ids: z.array(z.number().int()).optional(),
      force,
    }),
    readOnly: false,
    destructive: true,
    run: (a, ctx) => ctx.gate("gitclean", { op: a.names?.length ? "bulk" : "delete", ...a }),
  }),
  tool({
    name: "read_stash",
    group: "cleanup",
    title: "Show stash",
    description:
      "What dropping a stash (sha from the gitclean scan) would throw away: `git stash show --stat` with untracked files.",
    input: z.object({
      repo: absPath,
      sha: z
        .string()
        .regex(/^[0-9a-f]{7,40}$/)
        .describe("the stash's sha from the gitclean scan"),
    }),
    readOnly: true,
    run: (a, ctx) => ctx.gate("gitclean", { op: "stash", repo: a.repo, name: a.sha }),
  }),
];

// ---- the gate's surface ----

/** What covers one gate command for outside agents: tools (they need not send this very command – `history` is
 *  covered by read_session, which reads the same session file), or nothing, with the reason. */
export type GateCover =
  | {
      tools: string[];
      /** ops of the command deliberately without a tool, each with its reason */
      appOnlyOps?: Record<string, string>;
    }
  | { appOnly: string };

/**
 * For every `hollr gate` command, the tools that give an outside agent (`hollr mcp`, `hollr <tool>`) what it gives
 * the apps. The rule: what a person can see or do in the apps gets a tool. App-only stays what is transport (byte and
 * event streams – terminal, live feed, voice –, the pairing handshake and device sync, push device tokens, app
 * diagnostics), a view on the device itself (reveal in Finder, read aloud), or an access Hollr stores: no tool takes
 * or returns a JIRA or GitHub token or a plugin's page token, none returns a pairing secret – link_machine takes the
 * one-time pairing link the user made with `hollr pair --link`, uses it at once and keeps nothing of it –, and a tool
 * that carries a project's env files (setup_files_read / _write) is never a reading tool. A command added to
 * GATE_COMMANDS does not compile until it is decided here; ops are not typed – a new op of a command is checked by
 * hand against `appOnlyOps`.
 */
export const GATE_SURFACE: Record<GateCommand, GateCover> = {
  hello: {
    appOnly:
      "the apps' connection handshake: host and the LAN / Tailscale addresses they connect over (server_info and list_machines with probe have the version)",
  },
  agents: { tools: ["list_sessions", "wait_session"] },
  tree: { tools: ["list_sessions", "hollr_status"] },
  shared: { tools: ["get_shared_state", "set_shared_state"] },
  kinds: { tools: ["list_agent_kinds"] },
  new: { tools: ["start_session"] },
  chats: { tools: ["list_chats", "start_chat", "resume_chat"] },
  scrollinfo: {
    appOnly:
      "the desktop terminal's scroll position, part of the live terminal (read_screen reads the screen)",
  },
  scrollmap: {
    appOnly: "the desktop terminal's scrollback in miniature, part of the live terminal",
  },
  screen: { tools: ["read_screen"] },
  close: { tools: ["close_session"] },
  fork: { tools: ["fork_session"] },
  follow: {
    appOnly: "the open chat as a stream of changes; read_session and wait_session read the same",
  },
  brain: { appOnly: "the voice conversation's model channel, a stream until the device closes it" },
  timeline: { tools: ["read_session"] },
  ports: { tools: ["list_ports"] },
  sysinfo: { tools: ["server_info"] },
  models: { tools: ["list_models"] },
  model: { tools: ["switch_model"] },
  tools: { tools: ["tool_versions", "update_tool", "restart_watcher"] },
  links: { tools: ["session_links"] },
  plugins: {
    tools: ["list_plugins", "plugin_updates", "update_plugin", "plugin_api"],
    appOnlyOps: {
      open: "answers the plugin page's URL with its per-start token, a credential, for the app's web view; plugin_api reads the plugin's data",
    },
  },
  secrets: {
    tools: ["integrations_status", "github_setup_git"],
    appOnlyOps: {
      set: "takes a token: no tool takes a credential",
      delete:
        "removes a stored access: credentials are managed where they are entered, in the apps",
    },
  },
  settings: { tools: ["get_settings", "set_settings"] },
  sandcastle: {
    tools: [
      "hollr_status",
      "sandcastle_projects",
      "sandcastle_status",
      "sandcastle_log",
      "sandcastle_queue",
      "sandcastle_queues",
      "sandcastle_queue_add",
      "sandcastle_queue_remove",
      "sandcastle_queue_set",
      "sandcastle_preview",
      "sandcastle_start",
      "sandcastle_advance",
      "sandcastle_stop_track",
      "sandcastle_cleanup_check",
      "sandcastle_cleanup",
      "sandcastle_stop",
      "sandcastle_release",
      "grill_status",
      "grill_start",
      "jira_ticket_create",
      "setup_check",
      "setup_clone",
      "setup_files",
      "setup_files_read",
      "setup_files_write",
      "setup_install",
      "branch_checkouts",
      "branch_checkout",
      "upkeep_state",
      "upkeep_preview",
      "upkeep_migrate",
      "upkeep_pull",
      "upkeep_image",
    ],
    appOnlyOps: {
      tidy: "the detached tidy pass's own entry (spaces starts it), not a request",
    },
  },
  push: {
    tools: ["push_test"],
    appOnlyOps: {
      setup: "stores the APNs key: an access Hollr stores",
      export: "hands the APNs key to a paired device: an access Hollr stores",
      register: "a phone's device token: push transport",
      activity: "a Live Activity's token: push transport",
      unregister: "a phone's device token: push transport",
    },
  },
  spaces: { tools: ["list_spaces"] },
  attach: { appOnly: "the pane's real terminal as a byte stream" },
  shell: { appOnly: "the phone's own shell as a byte stream" },
  term: { appOnly: "the live terminal: screen out, typing in, as a stream" },
  machines: {
    // get: list_machines and the `machine` of every tool read the list; request / take / withdraw: link_machine
    // and a writing tool's `machine` that is not linked yet ask the apps for a pairing link, take it, drop the ask
    tools: ["list_machines", "link_machine"],
    appOnlyOps: {
      merge:
        "device sync: each app writes the machines it is paired with and the user's own settings",
      invite:
        "an app answers another installation's request with a one-time pairing link: a pairing secret, handed from app to app",
    },
  },
  pairlink: {
    appOnly:
      "the pairing handshake: a one-time pairing link, a credential, for an app that brokers an invite",
  },
  diag: { appOnly: "app diagnostics: the phone's breadcrumbs" },
  upload: { tools: ["upload_file"] },
  fs: {
    tools: [
      "git_status",
      "git_diff",
      "git_log",
      "git_show",
      "git_commit_diff",
      "git_branches",
      "git_graph",
      "git_stage",
      "git_unstage",
      "git_discard",
      "git_commit",
      "git_push",
      "git_open_pr",
      "list_files",
      "find_files",
    ],
    appOnlyOps: {
      show: "no app sends it any more; git_show gives the commit",
      status: "no app sends it any more; git_status gives the changes",
      read: "read_file reads a space's file by its absolute path (list_files names the root) and refuses secret files, which this op does not",
    },
  },
  file: {
    tools: ["read_file"],
    appOnlyOps: {
      offset: "a file's bytes piece by piece (a video, a file handed to the system): a byte stream",
    },
  },
  space: {
    tools: [
      "space_info",
      "create_space",
      "create_worktree",
      "list_space_worktrees",
      "open_worktree",
      "rename_space",
      "close_space",
      "hide_space",
    ],
  },
  usage: { tools: ["usage_limits", "usage_history", "hollr_status"] },
  skills: { tools: ["list_skills"] },
  job: { tools: ["read_session_job"] },
  // the events of the pane's session file; read_session reads the same file
  history: { tools: ["read_session"] },
  events: { appOnly: "the live feed: a stream of what changes on the machine" },
  dirs: { tools: ["list_dirs"] },
  worktrees: {
    tools: [
      "cleanup_scan",
      "worktree_check",
      "remove_worktree",
      "prune_worktrees",
      "retry_job",
      "dismiss_job",
    ],
    appOnlyOps: {
      refresh: "the detached scan's own entry",
      work: "the job worker's own entry",
      bulk: "several removals in one request; remove_worktree per path does the same",
      reveal: "shows the folder in this Mac's Finder: a view of the desktop app",
    },
  },
  artifacts: {
    tools: ["build_dirs_check", "remove_build_dirs", "retry_job", "dismiss_job"],
    appOnlyOps: {
      work: "the job worker's own entry",
      bulk: "several checkouts in one request; remove_build_dirs per checkout does the same",
    },
  },
  docker: {
    tools: ["cleanup_scan", "remove_docker", "retry_job", "dismiss_job"],
    appOnlyOps: {
      refresh: "the detached scan's own entry",
      work: "the job worker's own entry",
    },
  },
  caches: {
    tools: ["cleanup_scan", "clean_cache", "run_mole", "retry_job", "dismiss_job"],
    appOnlyOps: {
      refresh: "the detached scan's own entry",
      work: "the job worker's own entry",
    },
  },
  procs: {
    tools: ["cleanup_scan", "end_process", "dismiss_job"],
    appOnlyOps: { work: "the job worker's own entry" },
  },
  gitclean: {
    tools: ["cleanup_scan", "git_cleanup", "read_stash", "retry_job", "dismiss_job"],
    appOnlyOps: {
      refresh: "the detached scan's own entry",
      work: "the job worker's own entry",
    },
  },
  trackclean: {
    tools: ["sandcastle_cleanup", "retry_job", "dismiss_job"],
    appOnlyOps: { work: "the job worker's own entry" },
  },
  jobs: { tools: ["list_jobs", "read_job", "retry_job", "dismiss_job", "hollr_status"] },
  live: { appOnly: "the voice conversation's stream for a pane" },
  prompt: { tools: ["send_prompt"] },
  answer: { tools: ["answer_question"] },
  keys: { tools: ["send_keys"] },
  rename: { tools: ["rename_tab"] },
  summarize: {
    appOnly:
      "voice: the spoken summary the apps read aloud; an outside agent summarizes with its own model",
  },
};

// ---- what a linked machine's key may do ----

/** App-only commands another machine's hollr still sends: list_machines' probe and the too-old check ask `hello`. */
const PEER_SENDS: readonly GateCommand[] = ["hello"];
/** Ops of tools that only ever act on their own machine (link_machine, a tool's `machine`): another machine's
 *  hollr has no reason to send them here. */
const OWN_MACHINE_OPS: Partial<Record<GateCommand, readonly string[]>> = {
  machines: ["request", "take", "withdraw"],
};
/** App-only ops that are a field of the request rather than its `op` */
const OP_FIELDS: Partial<Record<GateCommand, readonly string[]>> = { file: ["offset"] };

/** The ops a peer key is refused, per command – the app-only ops of GATE_SURFACE and the own-machine ops. */
const PEER_REFUSED_OPS = Object.fromEntries(
  Object.entries(GATE_SURFACE).flatMap(([command, cover]) => {
    const ops = [
      ...("appOnlyOps" in cover ? Object.keys(cover.appOnlyOps ?? {}) : []),
      ...(OWN_MACHINE_OPS[command as GateCommand] ?? []),
    ];
    return ops.length ? [[command, ops]] : [];
  }),
) as Partial<Record<GateCommand, string[]>>;

/** A command whose body decides whether a peer key may send it (the gate reads it first). */
export const peerChecksBody = (command: GateCommand) => !!PEER_REFUSED_OPS[command];

/**
 * What `hollr gate --peer` – the key another machine's hollr enrolled with link_machine – refuses: everything no tool
 * sends, taken from GATE_SURFACE so it cannot drift: every app-only command but `hello` (shell, terminal, attach,
 * pairing links, streams, voice, diagnostics) and every app-only op (stored accesses, push keys, a plugin's page
 * token, device sync), plus the device-list ops link_machine only uses on its own machine. A peer key is tools, not
 * an app.
 */
export function peerRefuses(command: GateCommand, body: Record<string, unknown> = {}): boolean {
  const cover = GATE_SURFACE[command];
  if ("appOnly" in cover) return !PEER_SENDS.includes(command);
  const fields = OP_FIELDS[command] ?? [];
  return (PEER_REFUSED_OPS[command] ?? []).some((op) =>
    fields.includes(op) ? body[op] !== undefined : body.op === op,
  );
}
