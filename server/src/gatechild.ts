// One `hollr gate` command as a child process – this hollr's own gate, or another machine's through ssh (remote.ts).
// Both send the body as one JSON line on stdin and read the reply as the first line of stdout, with the same timeout
// and cancellation; what a missing reply means differs (a local gate that crashed, an ssh that could not connect), so
// the callers decide that.
import type { Subprocess } from "bun";
import { GateError } from "./mcptools";
import { wireJson } from "./wire";

/** gate children still running: killed when the client goes away (mcp.ts) */
export const running = new Set<Subprocess>();

export interface GateChildResult {
  /** the first stdout line as JSON; undefined when there was none or it was no JSON */
  reply: unknown;
  code: number;
  stderr: string;
}

/** Runs `argv` with `body` on stdin; throws GateError timeout / cancelled when it was stopped. */
export async function gateChild(
  argv: string[],
  env: Record<string, string | undefined>,
  body: unknown,
  opts: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<GateChildResult> {
  if (opts.signal?.aborted) throw new GateError("cancelled");
  const proc = Bun.spawn(argv, {
    env,
    stdin: body === undefined ? "ignore" : new Blob([`${wireJson(body)}\n`]),
    stdout: "pipe",
    stderr: "pipe",
  });
  running.add(proc);
  let stopped: "timeout" | "cancelled" | undefined;
  const stop = (why: "timeout" | "cancelled") => {
    stopped ??= why;
    proc.kill();
  };
  const timer = setTimeout(() => stop("timeout"), opts.timeoutMs ?? 120_000);
  const onAbort = () => stop("cancelled");
  opts.signal?.addEventListener("abort", onAbort);
  try {
    const [out, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const code = await proc.exited;
    if (stopped) throw new GateError(stopped);
    const line = out.split("\n").find((l) => l.trim());
    let reply: unknown;
    try {
      reply = line === undefined ? undefined : JSON.parse(line);
    } catch {}
    return { reply, code, stderr };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
    running.delete(proc);
  }
}

/** The gate's own error reply (`{"error": "…"}`), if it is one. */
export const gateErrorOf = (reply: unknown): string | undefined =>
  reply && typeof reply === "object" && "error" in reply && typeof reply.error === "string"
    ? reply.error
    : undefined;
