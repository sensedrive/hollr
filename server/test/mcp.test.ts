import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent } from "../src/herdr";
import { mcpConfigText } from "../src/mcp";
import { compactTimeline, waitSession } from "../src/mcptools";

describe("compactTimeline", () => {
  test("keeps messages and the open question, drops thinking and bulky tool output", () => {
    const long = "x".repeat(5000);
    const s = compactTimeline("w1:p2", {
      status: "blocked",
      title: "Fix",
      items: [
        { k: "user", id: "u", text: "hi", source: "typed", at: 1 },
        { k: "thinking", id: "t", text: "hmm" },
        { k: "text", id: "a", text: "on it", at: 2 },
        {
          k: "tools",
          id: "c",
          calls: [
            {
              id: "1",
              name: "edit",
              label: "edit",
              status: "done",
              diff: [{ lines: ["+a"] }],
              out: ["line"],
              sub: { answer: long },
            },
          ],
        },
        { k: "ask", id: "q", pending: true, question: "Rebase?", options: ["yes", "no"] },
        { k: "end", id: "e", ms: 5, status: "done" },
      ],
    });
    expect(s.messages.length).toBe(5);
    expect(s.messages.some((m) => m.role === "thinking")).toBe(false);
    const call = (s.messages[2]?.calls as Array<Record<string, unknown>>)[0] ?? {};
    expect("diff" in call || "out" in call).toBe(false);
    expect((call.sub as string).length).toBe(2000);
    expect(s.question?.id).toBe("q");
    expect(s.question?.questions[0]?.question).toBe("Rebase?");
  });
});

describe("waitSession", () => {
  /** herdr reports these statuses one per poll, the last one forever; "" = the pane is gone. */
  const fake = (statuses: string[]) => {
    let t = 0;
    let i = 0;
    return {
      agents: async (): Promise<Agent[]> => {
        const status = statuses[Math.min(i++, statuses.length - 1)] ?? "";
        return status
          ? [{ pane: "w1:p1", kind: "omp", status, title: "", cwd: "/", workspace: "w1" }]
          : [];
      },
      sleep: async (ms: number) => {
        t += ms;
      },
      now: () => t,
    };
  };

  test("returns once idle has held", async () => {
    const r = await waitSession("w1:p1", fake(["working", "idle", "idle", "idle", "idle"]), 60_000);
    expect(r.status).toBe("idle");
    expect(r.timedOut).toBe(false);
    expect(r.waitedMs).toBeGreaterThanOrEqual(3500);
  });

  test("returns at once when blocked", async () => {
    const r = await waitSession("w1:p1", fake(["blocked"]), 60_000);
    expect(r).toEqual({ pane: "w1:p1", status: "blocked", waitedMs: 0, timedOut: false });
  });

  test("a vanished pane is gone", async () => {
    expect((await waitSession("w1:p1", fake([""]), 60_000)).status).toBe("gone");
  });

  test("times out while working", async () => {
    const r = await waitSession("w1:p1", fake(["working"]), 3000);
    expect(r.status).toBe("working");
    expect(r.timedOut).toBe(true);
  });
});

describe("mcpConfigText", () => {
  test("local and ssh entries with the binary's absolute path", () => {
    const text = mcpConfigText({
      cli: ["/home/u/.local/bin/hollr"],
      user: "u",
      host: "box.tail1.ts.net",
      readOnly: true,
    });
    expect(text).toContain("claude mcp add hollr -- /home/u/.local/bin/hollr mcp --read-only");
    expect(text).toContain('"hollr-box-tail1-ts-net"');
    expect(text).toContain(
      "ssh -o BatchMode=yes u@box.tail1.ts.net /home/u/.local/bin/hollr mcp --read-only",
    );
  });
});

describe("hollr mcp", () => {
  /** Runs `hollr mcp` against a herdr that knows no pane; sends the messages, returns the replies by id. */
  async function session(args: string[], messages: object[], ids: number[]) {
    const dir = mkdtempSync(join(tmpdir(), "hollr-mcp-"));
    try {
      const herdr = join(dir, "herdr");
      writeFileSync(
        herdr,
        `#!/bin/sh\necho '{"error":{"code":"pane_not_found","message":"no such pane"}}'\nexit 1\n`,
        { mode: 0o755 },
      );
      const proc = Bun.spawn(
        [process.execPath, join(import.meta.dir, "../src/cli.ts"), "mcp", ...args],
        {
          env: {
            PATH: Bun.env.PATH ?? "/usr/bin:/bin",
            HOME: dir,
            HERDR_BIN_PATH: herdr,
            HOLLR_AUTHORIZED_KEYS: join(dir, "authorized_keys"),
            HOLLR_STATE_DIR: dir,
            XDG_STATE_HOME: dir,
            XDG_CONFIG_HOME: dir,
          },
          stdin: "pipe",
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      for (const m of messages) proc.stdin.write(`${JSON.stringify(m)}\n`);
      await proc.stdin.flush();
      const replies = new Map<number, Record<string, unknown>>();
      const decoder = new TextDecoder();
      let buf = "";
      for await (const chunk of proc.stdout) {
        buf += decoder.decode(chunk, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter((l) => l.trim())) {
          const msg = JSON.parse(line) as { id?: number };
          if (typeof msg.id === "number") replies.set(msg.id, msg);
        }
        if (ids.every((id) => replies.has(id))) break;
      }
      // the client goes away: the server ends on its own
      proc.stdin.end();
      expect(await proc.exited).toBe(0);
      return replies;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const opening = [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
  ];
  type Tool = { name: string; annotations?: { destructiveHint?: boolean } };
  const toolsOf = (r: Map<number, Record<string, unknown>>) =>
    (r.get(2)?.result as { tools: Tool[] }).tools;

  test("lists the tools and answers a gate error with its hint", async () => {
    const replies = await session(
      [],
      [
        ...opening,
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "read_session", arguments: { pane: "w1:p9" } },
        },
      ],
      [2, 3],
    );
    const tools = toolsOf(replies);
    const names = tools.map((t) => t.name);
    expect(names).toContain("list_sessions");
    expect(names).toContain("send_prompt");
    expect(tools.find((t) => t.name === "close_space")?.annotations?.destructiveHint).toBe(true);
    const call = replies.get(3)?.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(call.isError).toBe(true);
    expect(call.content[0]?.text.startsWith("not_found:")).toBe(true);
  }, 20_000);

  test("--read-only registers only reading tools", async () => {
    const names = toolsOf(await session(["--read-only"], opening, [2])).map((t) => t.name);
    expect(names).toContain("read_session");
    expect(names).not.toContain("send_prompt");
  }, 20_000);
});
