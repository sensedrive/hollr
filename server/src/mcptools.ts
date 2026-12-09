/**
 * The tools `hollr mcp` offers (mcp.ts): each one a `hollr gate` command – the same path, checks, log and error codes
 * the apps use. Only `read_session` (shortens the timeline), `wait_session` (polls herdr) and `hollr_status` (several
 * gate commands, cut down to what is going on) add logic of their own.
 */
import { z } from "zod";
import { type Kind, KINDS } from "./gitclean";
import { ADVISOR_RE, type Grill, KEY_RE } from "./grills";
import type { Agent, TreeWorkspace } from "./herdr";
import { OMP_LEVELS, RUN_MODEL_RE } from "./models";
import { PROVIDERS, RUN_TESTS, type Run, type RunRecord, type TrackLock } from "./sandcastle";
import { SETUP_FILES } from "./sandcastlesetup";
import { DISMISS_KINDS, JOB_KINDS, RETRY_KINDS, type ServerJob } from "./serverjobs";
import { MODEL_ROLES, type ModelRole } from "./settings";
import type { UsageLimit } from "./spaces";
import type { AskQuestion, TimelineItem, ToolCall } from "./timeline";
import { TOOL_NAMES } from "./tools";
import { cut } from "./wire";

export type ToolGroup = "sessions" | "spaces" | "git" | "server" | "sandcastle" | "cleanup";

export interface ToolCtx {
  gate(command: string, body?: unknown, opts?: { timeoutMs?: number }): Promise<unknown>;
  agents(): Promise<Agent[]>;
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
  run(args: z.infer<S>, ctx: ToolCtx): Promise<unknown>;
}

const tool = <S extends z.ZodObject>(d: ToolDef<S>) => d as unknown as ToolDef;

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
    "omp model for the session: its id (anthropic/claude-opus-5-5) or name (claude-opus-5-5), see list_models kind omp. Left out: this machine's setting (get_settings), else omp's default; null: omp's default even where a setting exists",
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
      "The conversation of an agent pane: user prompts, answers, tool calls (shortened), status and the open question if the agent is asking one. If the status is blocked but no question is listed (a permission dialog), read_screen shows it and send_keys answers it.",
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
    description: "Opens a new chat that continues with this pane's session history.",
    input: z.object({ pane, label }),
    readOnly: false,
    run: (a, ctx) => ctx.gate(cmd("fork", a.pane), { label: a.label }),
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
      "This machine's settings: the omp model and thinking level per role that Hollr starts its own sessions with when a call names none – grill, autoGrill, ticket (jira_ticket_create), sandcastleSession (the session that drives a run), sandcastleAgents (the run's build agents when its config names no agent: custom omp with this model) – and the auto-grill advisor. A null model or level means omp's default (sandcastleAgents: the project's default agent). `omp: true` adds omp's models and thinking levels to choose from.",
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
      "Sets the project's run plan on this machine and returns the stored queue (as sandcastle_queue). Each field given replaces the stored one, a field left out stays; what sandcastle_queue returns can be sent back as it is. `tracks` are the board's tracks („Spuren“): the list replaces every stored track, so call sandcastle_queue first and send all that should stay; sandcastle_advance starts a track's active segment. `tickets` is merged into the stored per-issue test flags. `config` are this machine's run settings for the project's tracks: with an `agent` the build agents are pinned, without one every start follows this machine's build-agent model (get_settings), else the project's default agent; null puts all of it back to the defaults. `order` is the plain queue a run without tracks builds, what sandcastle_queue_add and sandcastle_queue_remove edit.",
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
];
