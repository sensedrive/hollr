import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent } from "../src/herdr";
import { mcpConfigText } from "../src/mcp";
import type { Grill } from "../src/grills";
import { compactTimeline, grillSummary, type ToolCtx, TOOLS, waitSession } from "../src/mcptools";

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

describe("grill and JIRA tools", () => {
  /** Runs a tool like the server does (input parsed with its defaults) against a fake gate; returns its calls. */
  async function call(name: string, args: Record<string, unknown>, reply: unknown = {}) {
    const def = TOOLS.find((t) => t.name === name);
    if (!def) throw new Error(`no tool ${name}`);
    const calls: { command: string; body: unknown; opts?: { timeoutMs?: number } }[] = [];
    const ctx: ToolCtx = {
      gate: async (command, body, opts) => {
        calls.push({ command, body, opts });
        return reply;
      },
      agents: async () => [],
      signal: new AbortController().signal,
    };
    const result = await def.run(def.input.parse(args), ctx);
    return { def, calls, result };
  }

  test("grill_start: n, key or both, mode defaults to interactive, model and effort pass through", async () => {
    const { def, calls } = await call("grill_start", {
      slug: "acme/shop",
      key: "SHOP-50",
      model: "anthropic/claude-opus-5-5",
      effort: "high",
    });
    expect(def.readOnly).toBe(false);
    expect(def.group).toBe("sandcastle");
    expect(calls).toEqual([
      {
        command: "sandcastle",
        body: {
          op: "grill-start",
          slug: "acme/shop",
          key: "SHOP-50",
          mode: "interactive",
          model: "anthropic/claude-opus-5-5",
          effort: "high",
        },
        opts: { timeoutMs: 180_000 },
      },
    ]);
    const auto = await call("grill_start", {
      slug: "acme/shop",
      n: 41,
      key: "SHOP-41",
      mode: "auto",
      advisor: "gpt-5.5",
    });
    expect(auto.calls[0]?.body).toEqual({
      op: "grill-start",
      slug: "acme/shop",
      n: 41,
      key: "SHOP-41",
      mode: "auto",
      advisor: "gpt-5.5",
    });
    // neither n nor key: refused before the gate
    await expect(call("grill_start", { slug: "acme/shop" })).rejects.toThrow(
      "n (GitHub issue) or key",
    );
    // checked by the schema: a JIRA key, omp's thinking levels
    expect(() => def.input.parse({ slug: "s", key: "shop-1" })).toThrow();
    expect(() => def.input.parse({ slug: "s", n: 1, effort: "huge" })).toThrow();
    expect(def.input.parse({ slug: "s", n: 1, effort: "xhigh" })).toMatchObject({
      effort: "xhigh",
    });
  });

  test("jira_ticket_create: the description, model and effort to the ticket-create op", async () => {
    const { def, calls } = await call(
      "jira_ticket_create",
      { slug: "acme/shop", description: "Reset-Mail fehlt", effort: "medium" },
      { pane: "w6:p1" },
    );
    expect(def.readOnly).toBe(false);
    expect(calls).toEqual([
      {
        command: "sandcastle",
        body: {
          op: "ticket-create",
          slug: "acme/shop",
          description: "Reset-Mail fehlt",
          effort: "medium",
        },
        opts: { timeoutMs: 180_000 },
      },
    ]);
    expect(() => def.input.parse({ slug: "s", description: "" })).toThrow();
  });

  test("get_settings / set_settings: the settings gate; a run starts without a config of its own", async () => {
    const get = await call("get_settings", {});
    expect(get.def.readOnly).toBe(true);
    expect(get.calls[0]).toMatchObject({ command: "settings", body: { op: "get", omp: false } });
    const set = await call("set_settings", {
      models: { grill: { model: "claude-opus-5-5", level: "high" }, ticket: null },
      advisor: null,
    });
    expect(set.def.readOnly).toBe(false);
    expect(set.calls[0]).toMatchObject({
      command: "settings",
      body: {
        op: "set",
        models: { grill: { model: "claude-opus-5-5", level: "high" }, ticket: null },
        advisor: null,
      },
    });
    // checked by the schema: omp's thinking levels
    expect(() => set.def.input.parse({ models: { grill: { level: "huge" } } })).toThrow();

    const start = await call("sandcastle_start", { slug: "acme/shop", effort: "low" });
    expect(start.calls).toEqual([
      {
        command: "sandcastle",
        body: { op: "start", slug: "acme/shop", config: {}, effort: "low" },
        opts: { timeoutMs: 180_000 },
      },
    ]);
  });

  test("grill_status: the grills op, each grill with its progress", async () => {
    const steps = [
      "Ticket gelesen",
      "Grill",
      "JIRA-Kommentar",
      "Spec/ADR-PR",
      "Entwürfe",
      "Story & Kinder",
      "Bericht",
    ].map((label, i) => ({
      n: i + 1,
      stage: `s${i}`,
      label,
      state: i < 3 ? "ok" : i === 3 ? "running" : "pending",
      done: i < 3,
      reason: null,
    })) as Grill["steps"];
    const grill = (over: Partial<Grill>): Grill => ({
      id: "acme/shop#41",
      slug: "acme/shop",
      project: "shop",
      n: 41,
      key: "SHOP-41",
      mode: "auto",
      source: "hollr",
      pane: "w6:p1",
      status: "running",
      steps,
      step: 4,
      paused: null,
      flow: "f",
      cwd: null,
      startedAt: "2026-12-08T10:00:00.000Z",
      updatedAt: null,
      ...over,
    });
    const { def, calls, result } = await call(
      "grill_status",
      { slug: "acme/shop" },
      {
        grills: [
          grill({}),
          grill({
            id: "|SHOP-50",
            n: null,
            key: "SHOP-50",
            steps: null,
            step: null,
            pane: null,
            status: "ended",
          }),
        ],
      },
    );
    expect(def.readOnly).toBe(true);
    expect(calls[0]).toMatchObject({
      command: "sandcastle",
      body: { op: "grills", slug: "acme/shop" },
    });
    const [running, keyOnly] = (result as { grills: Record<string, unknown>[] }).grills;
    expect(running).toMatchObject({
      n: 41,
      key: "SHOP-41",
      status: "running",
      progress: "3/7 – 4. Spec/ADR-PR",
    });
    expect((running?.steps as unknown[]).length).toBe(7);
    expect(keyOnly).toEqual({
      id: "|SHOP-50",
      slug: "acme/shop",
      project: "shop",
      key: "SHOP-50",
      mode: "auto",
      status: "ended",
      progress: "unknown",
      startedAt: "2026-12-08T10:00:00.000Z",
    });
    const all = steps?.map((s) => ({ ...s, done: true, state: "ok" as const })) ?? null;
    expect(grillSummary(grill({ steps: all, step: 8, status: "done" })).progress).toBe(
      "7/7 – fertig",
    );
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
    for (const n of ["grill_start", "grill_status", "jira_ticket_create"])
      expect(names).toContain(n);
    expect(tools.find((t) => t.name === "close_space")?.annotations?.destructiveHint).toBe(true);
    const call = replies.get(3)?.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(call.isError).toBe(true);
    expect(call.content[0]?.text.startsWith("not_found:")).toBe(true);
  }, 20_000);

  test("--read-only registers only reading tools", async () => {
    const names = toolsOf(await session(["--read-only"], opening, [2])).map((t) => t.name);
    expect(names).toContain("read_session");
    expect(names).not.toContain("send_prompt");
    expect(names).toContain("grill_status");
    expect(names).not.toContain("grill_start");
    expect(names).not.toContain("jira_ticket_create");
  }, 20_000);
});
