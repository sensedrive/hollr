/**
 * The tools `hollr mcp` offers (mcp.ts): each one a `hollr gate` command – the same path, checks, log and error codes
 * the apps use. Only `read_session` (shortens the timeline) and `wait_session` (polls herdr) add logic of their own.
 */
import { z } from "zod";
import { type Kind, KINDS } from "./gitclean";
import { type Grill, KEY_RE } from "./grills";
import type { Agent } from "./herdr";
import { OMP_LEVELS } from "./models";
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

/** the omp session a grill, ticket or run starts with */
const ompModel = model.describe(
  "omp model for the session: its id (anthropic/claude-opus-5-5) or name (claude-opus-5-5), see list_models kind omp; default: this machine's setting (get_settings), else omp's default",
);
const effort = z
  .enum(OMP_LEVELS)
  .describe(
    "omp thinking level for the session (--thinking); default: this machine's setting (get_settings), else omp's default",
  );
/** one role of set_settings */
const modelChoice = z
  .object({
    model: model.nullable().optional().describe("omp model id or name, see get_settings omp"),
    level: z.enum(OMP_LEVELS).nullable().optional().describe("omp thinking level"),
  })
  .nullable()
  .optional();
const jiraKey = z.string().regex(KEY_RE).describe("JIRA key, e.g. TENDR-1070");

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
        .object({
          grill: modelChoice,
          autoGrill: modelChoice,
          ticket: modelChoice,
          sandcastleSession: modelChoice,
          sandcastleAgents: modelChoice,
        })
        .optional(),
      advisor: z
        .string()
        .regex(/^[\w.:/-]{1,60}$/)
        .nullable()
        .optional()
        .describe("the advisor model an auto-grill consults when its start names none; null: none"),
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
    name: "sandcastle_preview",
    group: "sandcastle",
    title: "Sandcastle preview",
    description:
      "What a run with this config would do – the skill line, the tickets, and the models its session and build agents would get – without starting it. `tickets` defaults to the queue.",
    input: z.object({
      slug,
      config: runConfig.default({}),
      tickets: issues.optional(),
      model: ompModel.optional(),
      effort: effort.optional(),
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
      model: ompModel.optional(),
      effort: effort.optional(),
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
      model: ompModel.optional(),
      effort: effort.optional(),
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
      advisor: z
        .string()
        .regex(/^[\w.:/-]{1,60}$/)
        .optional()
        .describe("auto mode only: the advisor model the skill consults"),
      model: ompModel.optional(),
      effort: effort.optional(),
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
      model: ompModel.optional(),
      effort: effort.optional(),
    }),
    readOnly: false,
    run: (a, ctx) => ctx.gate("sandcastle", { op: "ticket-create", ...a }, { timeoutMs: START_MS }),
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
