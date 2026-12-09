/**
 * `hollr mcp`: Hollr as an MCP server over stdio, for Claude Code, omp, Cursor, Claude Desktop and other agents –
 * locally, or as `ssh user@host hollr mcp` over the user's own SSH access. Every tool runs one `hollr gate`
 * command as a child process (mcptools.ts): the apps' path, so checks, log and error codes stay the same, and
 * nothing but the SDK writes to this process's stdout. With `machine`, the gate is another machine's of the user,
 * reached over ssh with this machine's own device key (remote.ts).
 */
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { gateChild, gateErrorOf, running } from "./gatechild";
import { type Agent, Herdr } from "./herdr";
import { log } from "./log";
import { GateError, TOOLS, type ToolCtx, type ToolDef } from "./mcptools";
import { linkMachine, listMachines, remoteTarget } from "./remote";
import { cut, wireJson } from "./wire";

export { GateError };

/** One `hollr gate <command>` as a child process; resolves with its JSON reply. */
export async function gateCall(
  cli: string[],
  command: string,
  body?: unknown,
  opts: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<unknown> {
  const { reply, code, stderr } = await gateChild(
    [...cli, "gate"],
    { ...Bun.env, SSH_ORIGINAL_COMMAND: command, HOLLR_GATE_PATH: "1", BUN_BE_BUN: undefined },
    body,
    opts,
  );
  if (reply === undefined)
    throw new GateError("gate_failed", stderr.trim().slice(-500) || `exit ${code}`);
  const error = gateErrorOf(reply);
  if (error) throw new GateError(error);
  return reply;
}

const INSTRUCTIONS = `Hollr controls the herdr sessions (coding agents and terminals) on this machine – and on every other machine of the user.
list_machines names them (probe: true adds online and hollr version); every other tool takes an optional \`machine\` (name, host name or id from list_machines) and then runs there; left out, it runs here. A machine not linked yet: link_machine links it (reading tools never do).
hollr_status tells in one call what is going on: sessions, Sandcastle runs and grills, background jobs, usage limits.
IDs: a pane id like w1:p2 comes from list_sessions, a space id from list_spaces – each of the machine it was read on.
Typical flow: list_sessions → start_session or send_prompt → wait_session → read_session; when the status is blocked, answer_question (or read_screen + send_keys for a dialog).
Cleanup, setup, upkeep and run tools queue background jobs and return at once; list_jobs shows every job with its progress and failures (read_job its output), sandcastle_status the runs.`;

const HINTS: Record<string, string> = {
  not_found: "the pane no longer exists – call list_sessions",
  bad_pane: "invalid pane id",
  agent_blocked:
    "the agent waits on a question or dialog – read_session shows it, answer_question answers it",
  agent_not_ready: "the agent is still starting – try again in a few seconds",
  no_question: "the agent is not asking anything right now",
  stale_question: "another question is open by now – call read_session again",
  no_session: "this pane has no session log",
  timeout: "hollr gate did not answer in time",
  cancelled: "cancelled by the client",
  peer_refused:
    "the other machine lets this machine's key do what tools do, nothing an app alone does",
};

const MAX_TEXT = 200_000;

/** Runs one tool of the catalog through the gate: the one path `hollr mcp` and the CLI (`hollr <tool>`,
 *  toolcli.ts) share, so both do, check and log the same. `cli`: argv that runs this hollr. A `machine` other than
 *  this one sends the tool's gate commands to that machine's gate over ssh (remote.ts). `readOnly`: the server
 *  serves reading tools only – then, like for every reading tool, no machine gets linked by the call. */
export async function runTool(
  def: ToolDef,
  args: Record<string, unknown>,
  opts: { cli: string[]; via: "mcp" | "cli"; signal: AbortSignal; readOnly?: boolean },
): Promise<unknown> {
  // `machine` is runTool's, not the tool's – except for link_machine, whose own parameter names its target
  const machine = def.local ? undefined : args.machine;
  const toolArgs = def.local
    ? args
    : Object.fromEntries(Object.entries(args).filter(([key]) => key !== "machine"));
  // the target only: prompts and commit messages never go into the log
  if (!def.readOnly)
    log(
      opts.via,
      `${def.name} ${args.pane ?? args.ws ?? args.slug ?? args.path ?? args.repo ?? (def.local ? args.machine : undefined) ?? ""}${machine ? ` @${machine}` : ""}`,
    );
  const local = (c: string, b?: unknown, o?: { timeoutMs?: number }) =>
    gateCall(opts.cli, c, b, { ...o, signal: opts.signal });
  const machines = {
    list: (probe: boolean) => listMachines({ probe, gate: local, signal: opts.signal }),
    link: (a: { machine?: string; link?: string }) =>
      linkMachine(a, { gate: local, signal: opts.signal }),
  };
  const remote =
    typeof machine === "string"
      ? await remoteTarget(machine, {
          gate: local,
          mayLink: !opts.readOnly && !def.readOnly,
          signal: opts.signal,
        })
      : undefined;
  if (!remote)
    return def.run(toolArgs, {
      gate: local,
      agents: () => new Herdr().agents(),
      machines,
      signal: opts.signal,
    });
  const gate: ToolCtx["gate"] = (c, b, o) => remote.gate(c, b, { ...o, signal: opts.signal });
  return def.run(toolArgs, {
    gate,
    // herdr there, through its gate (wait_session polls it)
    agents: async (): Promise<Agent[]> => {
      const reply = await gate("agents");
      return reply && typeof reply === "object" && "agents" in reply && Array.isArray(reply.agents)
        ? reply.agents
        : [];
    },
    machines,
    signal: opts.signal,
  });
}

/** A failed tool in one line: the gate's error code with what to do about it, else the message. */
export function toolErrorText(err: unknown): string {
  if (err instanceof GateError && HINTS[err.code]) return `${err.code}: ${HINTS[err.code]}`;
  return err instanceof Error ? err.message : String(err);
}

export interface McpOptions {
  cli: string[];
  version: string;
  readOnly: boolean;
}

function buildServer(opts: McpOptions): McpServer {
  const server = new McpServer(
    { name: "hollr", version: opts.version },
    { instructions: INSTRUCTIONS },
  );
  for (const def of TOOLS) {
    if (opts.readOnly && !def.readOnly) continue;
    server.registerTool(
      def.name,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.input,
        annotations: {
          readOnlyHint: def.readOnly,
          destructiveHint: def.destructive === true,
          openWorldHint: false,
        },
      },
      async (args, ctx) => {
        try {
          const result = await runTool(def, args as Record<string, unknown>, {
            cli: opts.cli,
            via: "mcp",
            signal: ctx.mcpReq.signal,
            readOnly: opts.readOnly,
          });
          const text = wireJson(result);
          return {
            content: [
              {
                type: "text",
                text:
                  text.length > MAX_TEXT
                    ? `${cut(text, MAX_TEXT)}\n… (truncated, ${text.length} chars)`
                    : text,
              },
            ],
          };
        } catch (err) {
          return { isError: true, content: [{ type: "text", text: toolErrorText(err) }] };
        }
      },
    );
  }
  return server;
}

/** Serves MCP on stdin/stdout until the client closes stdin (or SIGTERM/SIGINT). */
export async function runMcp(opts: McpOptions): Promise<number> {
  log("mcp", `start${opts.readOnly ? " (read-only)" : ""}`);
  const handle = serveStdio(() => buildServer(opts), {
    onerror: (e) => log("mcp", `error ${e.message}`),
  });
  const shutdown = async () => {
    await handle.close().catch(() => {});
    for (const p of running) p.kill();
    log("mcp", "end");
  };
  for (const sig of ["SIGTERM", "SIGINT"] as const)
    process.once(sig, () => {
      void shutdown().then(() => process.exit(0));
    });
  const stdinDone = Promise.withResolvers<void>();
  process.stdin.once("end", stdinDone.resolve);
  process.stdin.once("close", stdinDone.resolve);
  await stdinDone.promise;
  await shutdown();
  return 0;
}

/** argv as a shell reads it back (the client's shell, or the remote one behind ssh). */
const shellArg = (a: string) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`);

/** `hollr mcp config`: ready-made entries for the user's tools, local and over SSH. */
export function mcpConfigText(o: {
  cli: string[];
  user: string;
  host: string;
  readOnly: boolean;
}): string {
  const cmd = o.cli[0] ?? "hollr";
  const args = [...o.cli.slice(1), "mcp", ...(o.readOnly ? ["--read-only"] : [])];
  const local = [cmd, ...args].map(shellArg);
  const name = `hollr-${o.host.replace(/[^A-Za-z0-9-]/g, "-")}`;
  const sshArgs = ["-o", "BatchMode=yes", `${o.user}@${o.host}`, ...local];
  return `Hollr als MCP-Server – Einträge für deine Tools

Auf diesem Rechner
  Claude Code:  claude mcp add hollr -- ${local.join(" ")}
  JSON (Cursor, Claude Desktop, omp, .mcp.json):
  ${JSON.stringify({ mcpServers: { hollr: { command: cmd, args } } })}

Von einem anderen Rechner (über deinen SSH-Zugang, Schlüssel ohne Passwortabfrage)
  Claude Code:  claude mcp add ${name} -- ssh ${sshArgs.map(shellArg).join(" ")}
  JSON:
  ${JSON.stringify({ mcpServers: { [name]: { command: "ssh", args: sshArgs } } })}

Nur lesen: hollr mcp config --read-only`;
}

/** `hollr doctor`: starts `hollr mcp --read-only`, asks for its tools like a client does. */
export async function probeMcp(
  cli: string[],
  timeoutMs = 8000,
): Promise<{ tools: number } | { error: string }> {
  const proc = Bun.spawn([...cli, "mcp", "--read-only"], {
    env: { ...Bun.env, BUN_BE_BUN: undefined },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
  });
  const send = (msg: unknown) => proc.stdin.write(`${JSON.stringify(msg)}\n`);
  const timeout = Promise.withResolvers<{ error: string }>();
  const timer = setTimeout(
    () => timeout.resolve({ error: `keine Antwort nach ${timeoutMs / 1000} s` }),
    timeoutMs,
  );
  try {
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "hollr-doctor", version: "1.0.0" },
      },
    });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    await proc.stdin.flush();
    const read = async (): Promise<{ tools: number } | { error: string }> => {
      const decoder = new TextDecoder();
      let buf = "";
      for await (const chunk of proc.stdout) {
        buf += decoder.decode(chunk, { stream: true });
        for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let msg: { id?: unknown; result?: { tools?: unknown[] }; error?: { message?: string } };
          try {
            msg = JSON.parse(line);
          } catch {
            return { error: `keine JSON-Antwort: ${cut(line, 200)}` };
          }
          if (msg.id !== 2) continue;
          if (msg.error) return { error: msg.error.message ?? "Fehler" };
          return { tools: msg.result?.tools?.length ?? 0 };
        }
      }
      return { error: "hollr mcp hat sich ohne Antwort beendet" };
    };
    return await Promise.race([read(), timeout.promise]);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
    proc.kill();
  }
}
