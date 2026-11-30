/**
 * One `omp auth-gateway stdio` child: the models omp is logged in to, as OpenAI-compatible routes over JSON lines.
 *   → {"id":n,"path":"/v1/chat/completions","body":{…}}       ← {"id":n,"status":200,"body":{…chat.completion…}}
 * The first line is {"ready":true,"version":…}. Requests may overlap; answers come by id. Non-streamed only.
 */
import { tmpdir } from "node:os";

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ChatCompletion {
  choices: { message: { content?: string | null; tool_calls?: ToolCall[] } }[];
}

type Waiting = { resolve: (body: unknown) => void; reject: (err: Error) => void };

/** how long the child may take to say ready (measured ~0.2–2 s) */
const READY_MS = 20_000;

export class Gateway {
  private next = 1;
  private waiting = new Map<number, Waiting>();
  private stderr = "";
  /** resolves when the child is gone, with its last error line */
  readonly exited: Promise<string>;

  private constructor(private child: Bun.Subprocess<"pipe", "pipe", "pipe">) {
    this.exited = child.exited.then((code) => {
      const last = this.stderr.trim().split("\n").filter(Boolean).pop() ?? `exit ${code}`;
      for (const w of this.waiting.values()) w.reject(new Error("gateway_exited"));
      this.waiting.clear();
      return last.slice(0, 300);
    });
  }

  /** Spawns `cmd` and waits for its ready line. */
  static async start(cmd: string[], env?: Record<string, string | undefined>): Promise<Gateway> {
    const child = Bun.spawn(cmd, {
      cwd: tmpdir(),
      env: env ?? Bun.env,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    const gw = new Gateway(child);
    void gw.drainStderr();
    const ready = Promise.withResolvers<void>();
    void gw.read(ready);
    const timer = setTimeout(() => ready.reject(new Error("gateway_timeout")), READY_MS);
    try {
      await Promise.race([
        ready.promise,
        gw.exited.then((last) => {
          throw new Error(last);
        }),
      ]);
    } catch (err) {
      gw.close();
      throw err;
    } finally {
      clearTimeout(timer);
    }
    return gw;
  }

  private async drainStderr() {
    const decoder = new TextDecoder();
    for await (const chunk of this.child.stderr) {
      // only the tail is ever shown (the last line of a failure)
      this.stderr = (this.stderr + decoder.decode(chunk, { stream: true })).slice(-4000);
    }
  }

  private async read(ready: PromiseWithResolvers<void>) {
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of this.child.stdout) {
      buffer += decoder.decode(chunk, { stream: true });
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        let msg: { ready?: boolean; id?: number; status?: number; body?: unknown };
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.ready) {
          ready.resolve();
          continue;
        }
        const w = msg.id === undefined ? undefined : this.waiting.get(msg.id);
        if (!w || msg.id === undefined) continue;
        this.waiting.delete(msg.id);
        if (msg.status === 200) w.resolve(msg.body);
        else w.reject(new Error(errorText(msg.status, msg.body)));
      }
    }
  }

  /** One request; `signal` drops it (the child can't cancel, its late answer is ignored). */
  request(path: string, body?: unknown, signal?: AbortSignal, method?: "GET"): Promise<unknown> {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const id = this.next++;
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    this.waiting.set(id, { resolve, reject });
    const abort = () => {
      this.waiting.delete(id);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      this.child.stdin.write(`${JSON.stringify({ id, path, ...(method ? { method } : {}), body })}\n`);
      this.child.stdin.flush();
    } catch {
      this.waiting.delete(id);
      reject(new Error("gateway_exited"));
    }
    return promise.finally(() => signal?.removeEventListener("abort", abort));
  }

  chat(body: Record<string, unknown>, signal?: AbortSignal): Promise<ChatCompletion> {
    return this.request("/v1/chat/completions", body, signal) as Promise<ChatCompletion>;
  }

  /** the model ids omp can use (only providers it is logged in to) */
  async models(): Promise<string[]> {
    const list = (await this.request("/v1/models", undefined, undefined, "GET")) as {
      data?: { id?: string }[];
    };
    return (list.data ?? []).flatMap((m) => (m.id ? [m.id] : []));
  }

  close() {
    try {
      this.child.stdin.end();
    } catch {}
    this.child.kill();
  }
}

/** The gateway's error message (never the request's text). */
function errorText(status: number | undefined, body: unknown): string {
  const error = (body as { error?: unknown } | undefined)?.error;
  const message =
    typeof error === "string" ? error : (error as { message?: string } | undefined)?.message;
  return `${status ?? "?"}: ${message ?? "error"}`.slice(0, 300);
}
