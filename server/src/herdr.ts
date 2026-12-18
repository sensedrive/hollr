import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeSessionFile } from "./claudelog";
import { type ForkMark, forkMarks } from "./fork";
import type { Lingering } from "./lingering";
import { startArgs } from "./models";
import { findSessionByTitle } from "./sessionlog";
import { recordOrigin, type SpaceOrigin } from "./spaceorigins";
import { sessionEnvArgs } from "./secrets";

export interface Agent {
  pane: string;
  kind: string;
  status: string;
  title: string;
  cwd: string;
  workspace: string;
  sessionFile?: string;
}

export interface TreePane {
  pane: string;
  /** omp, claude, codex, … – undefined for a plain shell */
  agent?: string;
  status: string;
  title: string;
  cwd: string;
  focused: boolean;
  /** omp panes can do /live */
  live: boolean;
  /** a fork (`hollr gate fork`): the pane it was forked from and when */
  fork?: ForkMark;
  /** server time (ms) the pane entered its current status – set by the `tree` gate command (shared.ts) */
  since?: number;
  /** a Sandcastle run's session herdr still calls working after its run ended – set by the `tree` gate command
   *  (lingering.ts) */
  lingering?: Lingering;
}

export interface TreeTab {
  id: string;
  label: string;
  number: number;
  focused: boolean;
  panes: TreePane[];
}

export interface TreeWorkspace {
  id: string;
  label: string;
  number: number;
  focused: boolean;
  status: string;
  tabs: TreeTab[];
}

export class HerdrError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HerdrError";
  }
}

export function herdrBin(): string {
  const fromEnv = Bun.env.HERDR_BIN_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const local = join(homedir(), ".local", "bin", "herdr");
  return existsSync(local) ? local : "herdr";
}

export type Exec = (args: string[]) => Promise<unknown>;

/** A herdr call that hangs (herdr restarting, its socket stuck) must not hold a follow stream's pings or a
 *  gate command forever: after this long it is killed and fails like any herdr error. */
const HERDR_TIMEOUT_MS = 30_000;

export const execHerdr: Exec = async (args) => {
  const proc = Bun.spawn([herdrBin(), ...args], { stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    proc.kill();
  }, HERDR_TIMEOUT_MS);
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]).finally(() => clearTimeout(timer));
  await proc.exited;
  if (timedOut)
    throw new HerdrError("herdr_timeout", `herdr ${args.slice(0, 2).join(" ")}: keine Antwort`);
  let json: { result?: unknown; error?: { code?: string; message?: string } };
  try {
    json = JSON.parse(stdout);
  } catch {
    if (proc.exitCode === 0) return stdout;
    // refusals (agent_blocked …) come as JSON on stderr
    let refusal: typeof json | undefined;
    try {
      refusal = JSON.parse(stderr);
    } catch {}
    if (!refusal?.error)
      throw new HerdrError(
        "herdr_failed",
        (stderr || stdout).trim() || `herdr exit ${proc.exitCode}`,
      );
    json = refusal;
  }
  if (json.error)
    throw new HerdrError(json.error.code ?? "error", json.error.message ?? "herdr error");
  return json.result;
};

interface RawAgent {
  agent?: string;
  pane_id: string;
  agent_status?: string;
  terminal_title_stripped?: string;
  cwd?: string;
  workspace_id?: string;
  agent_session?: { kind?: string; value?: string };
}

/** The pane's terminal title without omp's prompt glyph and private-use icons (omp sets it to the session title). */
function terminalTitle(raw: RawAgent): string {
  return (raw.terminal_title_stripped ?? "")
    .replace(/^π\s*\S*\s*/u, "")
    .replace(/^[\p{Co}\s]+/u, "")
    .trim();
}

/**
 * omp puts a braille spinner after its „π“ in the terminal title while it works („π ⠸ title“; „π > title“ when
 * idle). herdr knows the state only through its omp integration; a session started before it was installed
 * (or on a machine without it) reads as idle all the time – the title tells the truth then.
 */
function statusOf(raw: RawAgent): string {
  const status = raw.agent_status ?? "unknown";
  if (status !== "idle" && status !== "unknown") return status;
  return raw.agent === "omp" && /^π\s*[\u2801-\u28ff]/u.test(raw.terminal_title_stripped ?? "")
    ? "working"
    : status;
}

export function toAgent(raw: RawAgent): Agent {
  const title = terminalTitle(raw);
  return {
    pane: raw.pane_id,
    kind: raw.agent ?? "unknown",
    status: statusOf(raw),
    title: title || raw.cwd?.split("/").pop() || raw.pane_id,
    cwd: raw.cwd ?? "",
    workspace: raw.workspace_id ?? "",
    sessionFile: raw.agent_session?.kind === "path" ? raw.agent_session.value : undefined,
  };
}

/** Label of the tab that records omp's voice during a live call on a Mac (macaudio.ts). */
export const LIVE_AUDIO_TAB = "hollr live audio";

export class Herdr {
  constructor(private readonly exec: Exec = execHerdr) {}

  async agents(): Promise<Agent[]> {
    const res = (await this.exec(["agent", "list"])) as { agents?: RawAgent[] };
    return (res.agents ?? []).map(toAgent);
  }

  /** herdr's own structure: workspaces → tabs → panes, with the labels you see in herdr. */
  async tree(): Promise<TreeWorkspace[]> {
    const [ws, tabs, panes] = (await Promise.all([
      this.exec(["workspace", "list"]),
      this.exec(["tab", "list"]),
      this.exec(["pane", "list"]),
    ])) as [
      { workspaces?: Array<Record<string, unknown>> },
      { tabs?: Array<Record<string, unknown>> },
      { panes?: Array<Record<string, unknown>> },
    ];
    const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
    const num = (v: unknown) => (typeof v === "number" ? v : 0);
    const rawPanes = panes.panes ?? [];
    // forks (fork.ts); forks whose pane is gone leave the registry here
    const forks = forkMarks(new Map(rawPanes.map((p) => [str(p.pane_id), str(p.terminal_id)])));
    const treePanes = rawPanes.map((p) => {
      const agent = typeof p.agent === "string" && p.agent ? p.agent : undefined;
      const raw = toAgent(p as unknown as RawAgent);
      return {
        tab: str(p.tab_id),
        workspace: str(p.workspace_id),
        pane: {
          pane: str(p.pane_id),
          agent,
          status: agent ? raw.status : str(p.agent_status, "unknown"),
          title: agent ? raw.title : str(p.cwd).split("/").pop() || str(p.pane_id),
          cwd: str(p.cwd),
          focused: p.focused === true,
          live: agent === "omp",
          fork: forks.get(str(p.pane_id)),
        } satisfies TreePane,
      };
    });
    return (ws.workspaces ?? [])
      .map((w) => ({
        id: str(w.workspace_id),
        label: str(w.label) || `Workspace ${num(w.number)}`,
        number: num(w.number),
        focused: w.focused === true,
        // herdr's workspace state is idle when its omp integration is missing – a working pane wins
        status:
          str(w.agent_status, "unknown") === "idle" &&
          treePanes.some((p) => p.workspace === w.workspace_id && p.pane.status === "working")
            ? "working"
            : str(w.agent_status, "unknown"),
        tabs: (tabs.tabs ?? [])
          // the Mac's live call records omp's voice in its own tab – plumbing, not a session
          .filter((t) => t.workspace_id === w.workspace_id && t.label !== LIVE_AUDIO_TAB)
          .map((t) => ({
            id: str(t.tab_id),
            label: str(t.label) || `Tab ${num(t.number)}`,
            number: num(t.number),
            focused: t.focused === true,
            panes: treePanes.filter((p) => p.tab === t.tab_id).map((p) => p.pane),
          }))
          .sort((a, b) => a.number - b.number),
      }))
      .sort((a, b) => a.number - b.number);
  }

  async agent(pane: string): Promise<Agent> {
    const res = (await this.exec(["agent", "get", pane])) as { agent: RawAgent };
    const agent = toAgent(res.agent);
    if (agent.kind === "omp") {
      // the session file omp actually has open beats herdr's (sometimes stale/missing) hint
      const pid = await this.agentPid(pane).catch(() => undefined);
      const open = pid ? openSessionFile(pid) : undefined;
      if (open) agent.sessionFile = open;
      // no path from herdr (older herdr, no omp hook): the file with this pane's title. A fresh omp shows just
      // its folder name as title and has no file yet – none then, not some other session's
      else if (!agent.sessionFile) {
        const title = terminalTitle(res.agent);
        const untitled = !title || title === agent.cwd.split("/").pop();
        agent.sessionFile = untitled ? undefined : findSessionByTitle(agent.cwd, title);
      }
    } else if (agent.kind === "claude" && !agent.sessionFile) {
      // herdr knows Claude's session id (its hook), the transcript lies under the folder Claude started in
      const session = res.agent.agent_session;
      if (session?.kind === "id" && session.value)
        agent.sessionFile = claudeSessionFile(agent.cwd, session.value);
    }
    return agent;
  }

  /** PID of the agent process in the pane's foreground (e.g. omp). */
  async agentPid(pane: string, kind = "omp"): Promise<number | undefined> {
    const res = (await this.exec(["pane", "process-info", "--pane", pane])) as {
      process_info?: {
        foreground_processes?: Array<{ pid: number; name?: string; argv?: string[] }>;
      };
    };
    const procs = res.process_info?.foreground_processes ?? [];
    return (procs.find((p) => p.name === kind || p.argv?.[0]?.endsWith(kind)) ?? procs[0])?.pid;
  }

  /** Types text into the pane and presses Enter (works for slash commands). */
  async run(pane: string, text: string): Promise<void> {
    await this.exec(["pane", "run", pane, text]);
  }

  /** A new shell tab that doesn't take the focus; `workspace` "" = herdr's choice. */
  async openTab(workspace: string, label: string): Promise<{ tab: string; pane: string }> {
    const args = ["tab", "create", "--no-focus", "--label", label];
    if (workspace) args.push("--workspace", workspace);
    const res = (await this.exec(args)) as {
      tab?: { tab_id?: string };
      root_pane?: { pane_id?: string };
    };
    const tab = res.tab?.tab_id;
    const pane = res.root_pane?.pane_id;
    if (!tab || !pane) throw new HerdrError("create_failed", "herdr hat keinen Tab geliefert");
    return { tab, pane };
  }

  async closeTab(tab: string): Promise<void> {
    await this.exec(["tab", "close", tab]);
  }

  async prompt(pane: string, text: string): Promise<void> {
    if (await this.isAgent(pane)) await this.exec(["agent", "prompt", pane, text]);
    // plain terminal: type the command and press Enter
    else await this.exec(["pane", "run", pane, text]);
  }

  /** Whether herdr detects an agent (omp, claude, …) in the pane – else it's a plain terminal. */
  async isAgent(pane: string): Promise<boolean> {
    return (await this.agents()).some((a) => a.pane === pane);
  }

  /** The visible lines at the bottom of the agent's terminal. */
  async screen(pane: string, lines: number): Promise<string> {
    const screen = await this.exec([
      "agent",
      "read",
      pane,
      "--source",
      "visible",
      "--lines",
      String(lines),
    ]);
    return typeof screen === "string" ? screen : "";
  }

  /** omp shows its live footer ("… · ␣ mute · ⎋ end"), whatever state it is in. */
  async liveActive(pane: string): Promise<boolean> {
    return hasLiveFooter(await this.screen(pane, 6));
  }

  /** omp's live footer state ("listening", "muted", "speaking", "working", …) or undefined. */
  async liveState(pane: string): Promise<string | undefined> {
    return parseLiveState(await this.screen(pane, 6));
  }

  /** Types text as is, without pressing Enter. */
  async typeText(pane: string, text: string): Promise<void> {
    await this.exec(["pane", "send-text", pane, text]);
  }

  async sendKeys(pane: string, keys: string[]): Promise<void> {
    const scope = (await this.isAgent(pane)) ? "agent" : "pane";
    // herdr has no names for these keys: send their terminal sequences as text, in order
    let run: string[] = [];
    const flush = async () => {
      if (run.length) await this.exec([scope, "send-keys", pane, ...run]);
      run = [];
    };
    for (const key of keys) {
      const seq = KEY_SEQUENCES[key];
      if (!seq) {
        run.push(key);
        continue;
      }
      await flush();
      await this.exec(["pane", "send-text", pane, seq]);
    }
    await flush();
  }
}

/** Keys herdr's send-keys doesn't know, as the escape sequences a terminal sends. */
export const KEY_SEQUENCES: Record<string, string> = {
  pageup: "\x1b[5~",
  pagedown: "\x1b[6~",
  home: "\x1bOH",
  end: "\x1bOF",
  delete: "\x1b[3~",
  insert: "\x1b[2~",
};

export function hasLiveFooter(screen: string): boolean {
  return /·\s*\S+\s+mute\s+·\s*\S+\s+end\b/u.test(screen);
}

/** Reads omp's live footer, e.g. "╰─ × muted · 󱁐 mute · 󱊷 end ─". */
export function parseLiveState(screen: string): string | undefined {
  const m = screen.match(/[●×◉○◌•]\s+(listening|muted|speaking|working|thinking|connecting)\s+·/u);
  return m?.[1];
}

export const AGENT_KINDS = ["omp", "claude", "codex"] as const;
export type AgentKind = (typeof AGENT_KINDS)[number] | "shell";

/** Which agent CLIs are installed for this user (looked up like a login shell would). */
export function installedKinds(): AgentKind[] {
  const home = Bun.env.HOME ?? "";
  const dirs = [
    `${home}/.local/bin`,
    `${home}/.bun/bin`,
    `${home}/.npm-global/bin`,
    "/usr/local/bin",
    "/usr/bin",
  ];
  const path = (Bun.env.PATH ?? "").split(":");
  const agents: AgentKind[] = AGENT_KINDS.filter((k) =>
    [...new Set([...dirs, ...path])].some(
      (d) => d && Bun.spawnSync(["test", "-x", `${d}/${k}`]).exitCode === 0,
    ),
  );
  // a plain terminal is always possible
  return [...agents, "shell"];
}

export interface NewChatRequest {
  kind: AgentKind;
  /** existing workspace id – a new tab is created there; omitted = new workspace */
  workspace?: string;
  cwd?: string;
  label?: string;
  /** model id / alias for the agent (omp selector, claude alias, codex slug) */
  model?: string;
  /** thinking (omp) or effort (claude, codex) */
  level?: string;
  /** false: open in the background (a sidechat), the user stays where they are */
  focus?: boolean;
  /** a new workspace Hollr opens for a Sandcastle run or a grill – the apps list it apart (spaceorigins.ts) */
  origin?: SpaceOrigin;
}

/** After creating a pane, bring its workspace and tab to the front in herdr. */
export async function focusCreated(
  exec: Exec,
  pane: string,
  created?: { tab?: { tab_id?: string }; workspace?: { workspace_id?: string } },
): Promise<void> {
  const ws =
    created?.workspace?.workspace_id ??
    (pane.includes(":") ? pane.slice(0, pane.indexOf(":")) : undefined);
  if (ws) await exec(["workspace", "focus", ws]).catch(() => {});
  let tab = created?.tab?.tab_id;
  if (!tab) {
    const res = (await exec(["pane", "list"])) as {
      result?: { panes?: Array<{ pane_id?: string; tab_id?: string }> };
      panes?: Array<{ pane_id?: string; tab_id?: string }>;
    };
    const panes = res.result?.panes ?? res.panes ?? [];
    tab = panes.find((p) => p.pane_id === pane)?.tab_id;
  }
  if (tab) await exec(["tab", "focus", tab]).catch(() => {});
}

/** How often `agent start` is asked again while the new pane's shell is still starting up (≈ 2 s apart with
 *  herdr's own wait); together with the first prompt this stays inside the board's 60 s start budget. */
const PANE_BUSY_ATTEMPTS = 12;

/** `opts.args`: extra agent arguments the gate's own request can't carry (a chat's `--resume=<file>`, chats.ts);
 *  `opts.timeout`: herdr's wait for the agent (a big resumed session takes omp a while to load);
 *  `opts.env`: extra environment of the session (a Sandcastle run's `SANDCASTLE_THINKING`, sandcastle.ts). */
export async function newChat(
  herdr: Herdr,
  exec: Exec,
  req: NewChatRequest,
  opts: { args?: string[]; timeout?: number; env?: Record<string, string> } = {},
): Promise<string> {
  if (req.kind !== "shell" && !AGENT_KINDS.includes(req.kind))
    throw new HerdrError("bad_kind", `Unbekannter Agent ${req.kind}`);
  // `#` stays: grill sessions are labelled `Grill <KEY> · #<n>` (grills.ts); `+` counts the rest of a run's tickets
  const label = (req.label ?? "")
    .replace(/[^\p{L}\p{N} ._·#+-]/gu, "")
    .trim()
    .slice(0, 40);
  let cwd = req.cwd;
  if (req.workspace && !cwd) {
    const ws = (await herdr.tree()).find((w) => w.id === req.workspace);
    cwd = ws?.tabs.flatMap((t) => t.panes).find((p) => p.cwd)?.cwd;
  }
  // no project: start in the user's home, not in whatever herdr has focused
  if (!req.workspace && !cwd) cwd = Bun.env.HOME;
  const args = req.workspace
    ? ["tab", "create", "--workspace", req.workspace, "--no-focus"]
    : ["workspace", "create", "--no-focus"];
  if (cwd) args.push("--cwd", cwd);
  if (label) args.push("--label", label);
  // JIRA access for the skills and tools in the session (Settings › Zugänge, secrets.ts)
  args.push(...sessionEnvArgs());
  for (const [k, v] of Object.entries(opts.env ?? {})) args.push("--env", `${k}=${v}`);
  const created = (await exec(args)) as {
    root_pane?: { pane_id?: string };
    pane?: { pane_id?: string };
    tab?: { tab_id?: string };
    workspace?: { workspace_id?: string };
  };
  const pane = created.root_pane?.pane_id ?? created.pane?.pane_id;
  if (!pane) throw new HerdrError("create_failed", "herdr hat kein Pane geliefert");
  // before anything waits: the apps refresh their space list as soon as herdr reports the new workspace
  const ws = created.workspace?.workspace_id;
  // with the name it got: the tidy pass renames a run's space only while it still has it (spacetidy.ts)
  if (req.origin && ws) recordOrigin(ws, req.origin, label);
  await Bun.sleep(400); // let the shell come up
  if (req.focus !== false) await focusCreated(exec, pane, created);
  if (req.kind === "shell") return pane;
  const startArgv = [
    "agent",
    "start",
    `${req.kind}-${Date.now().toString(36)}`,
    "--kind",
    req.kind,
    "--pane",
    pane,
    ...(opts.timeout ? ["--timeout", String(opts.timeout)] : []),
    ...((): string[] => {
      const extra = [...startArgs(req.kind, req.model, req.level), ...(opts.args ?? [])];
      return extra.length ? ["--", ...extra] : [];
    })(),
  ];
  try {
    // a fresh shell may still run its rc files (nvm, compinit …): herdr refuses with agent_pane_busy until the
    // prompt is up, and gives up after about a second itself – so ask again for a while
    for (let attempt = 1; ; attempt++) {
      try {
        await exec(startArgv);
        break;
      } catch (err) {
        if (
          !(err instanceof HerdrError && err.code === "agent_pane_busy") ||
          attempt >= PANE_BUSY_ATTEMPTS
        )
          throw err;
        await Bun.sleep(1000);
      }
    }
  } catch (err) {
    // e.g. Claude asks "trust this folder?" on first start – the chat exists and waits for the user
    if (!(err instanceof HerdrError && err.code === "agent_not_ready")) {
      // no agent came up: don't leave a bare shell behind that a prompt would type into
      await exec(["pane", "close", pane]).catch(() => {});
      throw err;
    }
  }
  return pane;
}

/** A first prompt for a freshly started agent: it needs a moment after `agent start` before it takes
 *  prompts, so "not ready" / "blocked" refusals are retried once a second. */
export async function promptWhenReady(herdr: Herdr, pane: string, text: string, attempts = 20) {
  for (let attempt = 1; ; attempt++) {
    try {
      await herdr.prompt(pane, text);
      return;
    } catch (err) {
      const waiting =
        err instanceof HerdrError && ["agent_not_ready", "agent_blocked"].includes(err.code);
      if (!waiting || attempt >= attempts) throw err;
      await Bun.sleep(1000);
    }
  }
}

/** The main omp session JSONL a process has open (Linux /proc, macOS lsof). */
export function openSessionFile(pid: number): string | undefined {
  const isSession = (p: string) => /\/\.omp\/agent\/sessions\/[^/]+\/[^/]+\.jsonl$/.test(p);
  try {
    const { readdirSync, readlinkSync } = require("node:fs") as typeof import("node:fs");
    const dir = `/proc/${pid}/fd`;
    for (const fd of readdirSync(dir)) {
      try {
        const target = readlinkSync(`${dir}/${fd}`);
        if (isSession(target)) return target;
      } catch {}
    }
  } catch {
    try {
      const res = Bun.spawnSync(["lsof", "-p", String(pid), "-Fn"], {
        stdout: "pipe",
        stderr: "ignore",
      });
      for (const line of res.stdout.toString().split("\n")) {
        if (line.startsWith("n") && isSession(line.slice(1))) return line.slice(1);
      }
    } catch {}
  }
  return undefined;
}
