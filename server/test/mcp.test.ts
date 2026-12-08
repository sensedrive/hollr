import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent } from "../src/herdr";
import { mcpConfigText } from "../src/mcp";
import type { Grill } from "../src/grills";
import {
  compactTimeline,
  GateError,
  grillSummary,
  type ToolCtx,
  TOOLS,
  waitSession,
} from "../src/mcptools";

type GateCall = { command: string; body: unknown; opts?: { timeoutMs?: number } };

/**
 * Runs a tool like the server does (input parsed with its defaults) against a fake gate; returns its calls. `reply`
 * is the gate's answer to every command, or a function that answers (or throws) per command.
 */
async function call(name: string, args: Record<string, unknown>, reply: unknown = {}) {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) throw new Error(`no tool ${name}`);
  const calls: GateCall[] = [];
  const ctx: ToolCtx = {
    gate: async (command, body, opts) => {
      calls.push({ command, body, opts });
      return typeof reply === "function" ? reply(command, body) : reply;
    },
    agents: async () => [],
    signal: new AbortController().signal,
  };
  const result = await def.run(def.input.parse(args), ctx);
  return { def, calls, result };
}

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

  test("model, effort and advisor: null reaches the gate as null, a field left out stays out", async () => {
    const slug = "acme/shop";
    const cases: [string, Record<string, unknown>][] = [
      ["grill_start", { slug, n: 41, mode: "auto" }],
      ["jira_ticket_create", { slug, description: "Reset-Mail fehlt" }],
      ["sandcastle_preview", { slug }],
      ["sandcastle_start", { slug }],
      ["sandcastle_advance", { slug, track: "1" }],
    ];
    for (const [name, args] of cases) {
      // null: omp's default although this machine has a setting
      const nulls = await call(name, { ...args, model: null, effort: null });
      expect(nulls.calls[0]?.body, name).toMatchObject({ model: null, effort: null });
      // left out: the gate decides by the setting
      const body = (await call(name, args)).calls[0]?.body as Record<string, unknown>;
      expect("model" in body || "effort" in body || "advisor" in body, name).toBe(false);
    }
    const [, grill = {}] = cases[0] ?? [];
    const none = await call("grill_start", { ...grill, advisor: null });
    expect(none.calls[0]?.body).toMatchObject({ mode: "auto", advisor: null });
    expect(() => none.def.input.parse({ ...grill, advisor: "gpt 5" })).toThrow();
    expect(() => none.def.input.parse({ ...grill, effort: "" })).toThrow();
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

describe("hollr_status", () => {
  const run = (over: Record<string, unknown>) => ({
    id: "r1",
    slug: "acme/shop",
    project: "shop",
    cwd: "/code/shop",
    branch: "sandcastle/run-1",
    alive: true,
    pid: 1,
    startedAt: "2026-12-08T10:00:00.000Z",
    endedAt: null,
    source: "hollr",
    pane: "w6:p1",
    status: "running",
    config: { agent: "opus-5.5" },
    issues: [
      { n: 41, title: "A", phase: "merged", reason: null, logs: [{ path: "/l/41.log" }] },
      { n: 42, title: "B", phase: "failed", reason: "Tests rot", logs: [] },
      { n: 43, title: "C", phase: "queued", reason: null, logs: [] },
    ],
    progress: { total: 3, merged: 1, failed: 1, active: 0, queued: 1, percent: 33 },
    pr: 7,
    logs: [{ path: "/l/run.log" }],
    flow: { id: "f" },
    agent: { say: "long answer", doing: "Running tests", at: null },
    track: { slug: "acme/shop", id: "1" },
    ...over,
  });
  const ended = (n: number) =>
    run({ id: `e${n}`, status: "ended", alive: false, endedAt: `2026-12-0${n}T12:00:00.000Z` });
  const replies: Record<string, unknown> = {
    tree: {
      workspaces: [
        {
          id: "w1",
          label: "shop",
          tabs: [
            {
              id: "w1:t1",
              label: "main",
              panes: [
                { pane: "w1:p1", agent: "omp", status: "working", title: "Fix login", cwd: "/a" },
              ],
            },
            {
              id: "w1:t2",
              label: "logs",
              panes: [{ pane: "w1:p2", status: "unknown", title: "a", cwd: "/a" }],
            },
          ],
        },
      ],
    },
    sandcastle: {
      machine: { host: "box" },
      lock: null,
      runs: [ended(1), ended(4), run({}), ended(2), ended(3)],
      tracks: [
        {
          slug: "acme/shop",
          id: "1",
          lock: {
            pane: "w6:p1",
            order: [41, 42, 43],
            startedAt: "2026-12-08T10:00:00.000Z",
            endedAt: null,
            endReason: null,
            config: { agent: "opus-5.5" },
          },
        },
      ],
      grills: [
        {
          id: "acme/shop#50",
          slug: "acme/shop",
          project: "shop",
          n: 50,
          key: null,
          mode: "auto",
          pane: "w7:p1",
          status: "waiting",
          steps: [
            { n: 1, label: "Ticket gelesen", state: "ok", done: true, reason: null },
            { n: 2, label: "Grill", state: "running", done: false, reason: null },
          ],
          step: 2,
          paused: null,
          startedAt: null,
          updatedAt: null,
        },
        { id: "acme/shop#49", status: "done", steps: null, step: null },
      ],
    },
    usage: {
      limits: [{ provider: "anthropic", account: "a", label: "Max", window: "5h", used: 0.4 }],
      capacity: [{ provider: "anthropic", window: "5h", accounts: 2, used: 0.5 }],
      fetchedAt: 5,
    },
  };

  test("sessions, sandcastle, jobs and usage in one compact answer; a failing part is {error} in its place", async () => {
    const { def, calls, result } = await call("hollr_status", {}, (command: string) => {
      // the jobs part fails: the others still answer
      if (command === "jobs") throw new GateError("gate_failed", "exit 1");
      return replies[command];
    });
    expect(def.readOnly).toBe(true);
    expect(def.group).toBe("server");
    expect(calls.map((c) => [c.command, c.body, c.opts?.timeoutMs])).toEqual([
      ["tree", undefined, 30_000],
      ["sandcastle", { op: "status" }, 30_000],
      ["jobs", { op: "list" }, 30_000],
      ["usage", undefined, 30_000],
    ]);
    const r = result as Record<string, unknown>;
    expect(r.jobs).toEqual({ error: "exit 1" });
    expect(r.sessions).toEqual([
      {
        pane: "w1:p1",
        kind: "omp",
        status: "working",
        cwd: "/a",
        label: "shop › main",
        title: "Fix login",
      },
      { pane: "w1:p2", kind: "shell", status: "unknown", cwd: "/a", label: "shop › logs" },
    ]);
    expect(r.usage).toEqual({
      limits: [{ provider: "anthropic", account: "a", label: "Max", window: "5h", used: 0.4 }],
      fetchedAt: 5,
    });
    const s = r.sandcastle as {
      runs: Record<string, unknown>[];
      grills: Record<string, unknown>[];
    } & Record<string, unknown>;
    expect(s.host).toBe("box");
    expect(s.lock).toBeNull();
    // the live run, then the three that ended last; the older one is only counted
    expect(s.runs.map((x) => x.id)).toEqual(["r1", "e4", "e3", "e2"]);
    expect(s.endedRunsOmitted).toBe(1);
    expect(s.runs[0]).toEqual({
      id: "r1",
      slug: "acme/shop",
      project: "shop",
      status: "running",
      source: "hollr",
      pane: "w6:p1",
      track: "1",
      branch: "sandcastle/run-1",
      startedAt: "2026-12-08T10:00:00.000Z",
      progress: { total: 3, merged: 1, failed: 1, active: 0, queued: 1, percent: 33 },
      pr: 7,
      issues: [{ n: 42, phase: "failed", reason: "Tests rot" }],
      doing: "Running tests",
    });
    expect(s.tracks).toEqual([
      {
        slug: "acme/shop",
        id: "1",
        pane: "w6:p1",
        issues: [41, 42, 43],
        startedAt: "2026-12-08T10:00:00.000Z",
      },
    ]);
    // the live grill with its progress, without the step list; the finished one is only counted
    expect(s.grills).toEqual([
      {
        id: "acme/shop#50",
        slug: "acme/shop",
        project: "shop",
        n: 50,
        mode: "auto",
        status: "waiting",
        pane: "w7:p1",
        progress: "1/2 – 2. Grill",
      },
    ]);
    expect(s.grillsFinished).toBe(1);
  });

  test("lists only jobs that run or failed", async () => {
    const jobs = [
      { kind: "docker", id: "image:a", label: "Image a", state: "failed", error: "in use" },
      { kind: "setup", id: "acme/shop:install", label: "x", state: "done", exit: 0 },
      { kind: "tools", id: "omp", label: "y", state: "running", progress: "downloading" },
    ];
    const { result } = await call("hollr_status", {}, (command: string) =>
      command === "jobs" ? { host: "box", jobs } : {},
    );
    expect((result as { jobs: unknown }).jobs).toEqual([jobs[0], jobs[2]]);
  });
});

describe("job tools", () => {
  const jobs = [
    { kind: "worktrees", id: "/code/shop-wt", label: "Worktree entfernen", state: "failed" },
    { kind: "upkeep", id: "acme/shop:pull", label: "git pull", state: "done", exit: 0 },
  ];

  test("list_jobs: the jobs gate; finished ones only on request", async () => {
    const open = await call("list_jobs", {}, { host: "box", jobs });
    expect(open.def.readOnly).toBe(true);
    expect(open.calls).toEqual([
      { command: "jobs", body: { op: "list", slugs: undefined }, opts: undefined },
    ]);
    expect(open.result).toEqual({ host: "box", jobs: [jobs[0]] });
    const all = await call(
      "list_jobs",
      { finished: true, slugs: ["acme/new"] },
      { host: "box", jobs },
    );
    expect(all.calls[0]?.body).toEqual({ op: "list", slugs: ["acme/new"] });
    expect(all.result).toEqual({ host: "box", jobs });
    expect(() => open.def.input.parse({ slugs: ["no-owner"] })).toThrow();
  });

  test("read_job, retry_job, dismiss_job: kind and id to the jobs gate", async () => {
    const read = await call("read_job", { kind: "setup", id: "acme/shop:clone" });
    expect(read.def.readOnly).toBe(true);
    expect(read.calls[0]).toMatchObject({
      command: "jobs",
      body: { op: "output", kind: "setup", id: "acme/shop:clone" },
    });
    expect(() => read.def.input.parse({ kind: "builds", id: "x" })).toThrow();

    const retry = await call("retry_job", { kind: "docker", id: "image:sha256:abc" });
    expect(retry.def.readOnly).toBe(false);
    // it runs a removal again
    expect(retry.def.destructive).toBe(true);
    expect(retry.calls[0]).toMatchObject({
      command: "jobs",
      body: { op: "retry", kind: "docker", id: "image:sha256:abc" },
    });
    // no retry of their own: the step or update is started again
    for (const kind of ["setup", "upkeep", "tools", "procs"])
      expect(() => retry.def.input.parse({ kind, id: "x" })).toThrow();

    const dismiss = await call("dismiss_job", { kind: "procs", id: "4242" });
    expect(dismiss.def.readOnly).toBe(false);
    expect(dismiss.calls[0]).toMatchObject({
      command: "jobs",
      body: { op: "dismiss", kind: "procs", id: "4242" },
    });
    expect(() => dismiss.def.input.parse({ kind: "tools", id: "omp" })).toThrow();
  });
});

describe("sandcastle_queue_set", () => {
  test("tracks, tickets, order and config to the queue-set op", async () => {
    const { def, calls } = await call("sandcastle_queue_set", {
      slug: "acme/shop",
      tracks: [
        { id: "1", segments: [[41, 42], [43]], auto: true, halt: null },
        { id: "hotfix", segments: [[50]] },
      ],
      tickets: { "41": { deploy: true }, "43": null },
      config: { agent: "custom", provider: "omp", model: "anthropic/claude-opus-5-5", parallel: 2 },
    });
    expect(def.readOnly).toBe(false);
    expect(calls).toEqual([
      {
        command: "sandcastle",
        body: {
          op: "queue-set",
          slug: "acme/shop",
          tracks: [
            { id: "1", segments: [[41, 42], [43]], auto: true, halt: null },
            // auto left out is off, as the gate reads it
            { id: "hotfix", segments: [[50]], auto: false },
          ],
          tickets: { "41": { deploy: true }, "43": null },
          config: {
            agent: "custom",
            provider: "omp",
            model: "anthropic/claude-opus-5-5",
            parallel: 2,
          },
        },
        opts: undefined,
      },
    ]);
    // fields left out stay as stored: they are not sent
    const order = await call("sandcastle_queue_set", { slug: "acme/shop", order: [7, 8] });
    expect(order.calls[0]?.body).toEqual({ op: "queue-set", slug: "acme/shop", order: [7, 8] });
    const reset = await call("sandcastle_queue_set", { slug: "acme/shop", config: null });
    expect(reset.calls[0]?.body).toEqual({ op: "queue-set", slug: "acme/shop", config: null });
  });

  test("what sandcastle_queue returns goes back as it is: a halt keeps its time, an unpinned config its nulls", async () => {
    const track = {
      id: "1",
      segments: [[41], [42]],
      auto: false,
      halt: { reason: "Lauf fehlgeschlagen", at: "2026-12-08T10:00:00.000Z" },
    };
    const stored = {
      order: [],
      tickets: { "41": { deploy: true, testnote: false, video: false } },
      // no agent: every start follows this machine's build-agent model
      config: {
        agent: null,
        provider: null,
        model: null,
        parallel: 2,
        test: "none",
        split: "batch",
        branch: null,
      },
      tracks: [{ ...track, ran: { at: "2026-12-08T09:00:00.000Z", order: [41], pane: "w6:p1" } }],
    };
    const { calls } = await call("sandcastle_queue_set", { slug: "acme/shop", ...stored });
    expect(calls[0]?.body).toEqual({
      op: "queue-set",
      slug: "acme/shop",
      order: [],
      tickets: stored.tickets,
      config: stored.config,
      // `ran` is the gate's own record: not sent, so it stays as stored
      tracks: [track],
    });
    // a config names only what it sets: no agent, no parallelism
    const unpinned = await call("sandcastle_queue_set", {
      slug: "acme/shop",
      config: { test: "note" },
    });
    expect(unpinned.calls[0]?.body).toEqual({
      op: "queue-set",
      slug: "acme/shop",
      config: { test: "note" },
    });
  });

  test("refuses what the gate could not store", () => {
    const def = TOOLS.find((t) => t.name === "sandcastle_queue_set");
    const bad = (over: Record<string, unknown>) => () =>
      def?.input.parse({ slug: "acme/shop", ...over });
    // a track id names its lock file
    expect(bad({ tracks: [{ id: "a b", segments: [[1]] }] })).toThrow();
    // segments are lists of issue numbers
    expect(bad({ tracks: [{ id: "1", segments: [41, 42] }] })).toThrow();
    expect(bad({ tracks: [{ id: "1", segments: [[0]] }] })).toThrow();
    expect(bad({ tracks: [{ id: "1" }] })).toThrow();
    expect(bad({ tracks: [{ id: "1", segments: [[1]], auto: "yes" }] })).toThrow();
    expect(bad({ tickets: { "#41": { deploy: true } } })).toThrow();
    expect(bad({ tracks: [{ id: "1", segments: [[1]], halt: { at: "2026-12-08" } }] })).toThrow();
    expect(bad({ config: { agent: "opus-5.5", parallel: 0 } })).toThrow();
    expect(bad({ config: { agent: "opus-5.5", parallel: 2, test: "all" } })).toThrow();
    expect(bad({ config: { agent: "custom", provider: "openai", model: "gpt-5.5" } })).toThrow();
    expect(bad({ config: { agent: "custom", provider: "omp", model: "gpt 5.5" } })).toThrow();
  });
});

describe("setup, checkout and upkeep tools", () => {
  const SLUG = "acme/shop";
  const START = { timeoutMs: 180_000 };
  const cases: {
    name: string;
    args?: Record<string, unknown>;
    body: Record<string, unknown>;
    readOnly: boolean;
    opts?: { timeoutMs: number };
  }[] = [
    {
      name: "setup_check",
      args: { expect: [".env"] },
      body: { op: "setup-check", slug: SLUG, expect: [".env"] },
      readOnly: true,
    },
    { name: "setup_clone", body: { op: "setup-clone", slug: SLUG }, readOnly: false },
    { name: "setup_files", body: { op: "setup-files", slug: SLUG }, readOnly: true },
    {
      name: "setup_files_read",
      args: { paths: [".env", ".sandcastle/.env"] },
      body: { op: "setup-files-read", slug: SLUG, paths: [".env", ".sandcastle/.env"] },
      // its answer carries env secrets
      readOnly: false,
    },
    {
      name: "setup_files_write",
      args: { files: [{ path: ".env", content: "A=1\n" }] },
      body: {
        op: "setup-files-write",
        slug: SLUG,
        files: [{ path: ".env", content: "A=1\n" }],
        overwrite: false,
      },
      readOnly: false,
    },
    { name: "setup_install", body: { op: "setup-install", slug: SLUG }, readOnly: false },
    {
      name: "branch_checkouts",
      args: { branch: "feature/SHOP-1-x" },
      body: { op: "branch-checkouts", slug: SLUG, branch: "feature/SHOP-1-x" },
      readOnly: true,
    },
    {
      name: "branch_checkout",
      args: { branch: "feature/SHOP-1-x" },
      body: { op: "branch-checkout", slug: SLUG, branch: "feature/SHOP-1-x" },
      readOnly: false,
      opts: START,
    },
    {
      name: "upkeep_preview",
      body: { op: "upkeep-preview", slug: SLUG },
      readOnly: true,
      opts: START,
    },
    { name: "upkeep_migrate", body: { op: "upkeep-migrate", slug: SLUG }, readOnly: false },
    { name: "upkeep_pull", body: { op: "upkeep-pull", slug: SLUG }, readOnly: false },
    { name: "upkeep_image", body: { op: "upkeep-image", slug: SLUG }, readOnly: false },
  ];

  test.each(cases)("$name: its op of the sandcastle gate", async (c) => {
    const { def, calls } = await call(c.name, { slug: SLUG, ...c.args });
    expect(def.group).toBe("sandcastle");
    expect(def.readOnly).toBe(c.readOnly);
    expect(def.destructive === true).toBe(c.name === "setup_files_write");
    expect(calls).toEqual([{ command: "sandcastle", body: c.body, opts: c.opts }]);
  });

  test("upkeep_state: all projects, or with repos this machine may lack", async () => {
    const all = await call("upkeep_state", {});
    expect(all.def.readOnly).toBe(true);
    expect(all.calls[0]?.body).toEqual({ op: "upkeep-state", slugs: undefined });
    const more = await call("upkeep_state", { slugs: ["acme/new"] });
    expect(more.calls[0]?.body).toEqual({ op: "upkeep-state", slugs: ["acme/new"] });
  });

  test("refuses other files, repos that are no owner/repo and option-like branches", () => {
    const input = (name: string) => TOOLS.find((t) => t.name === name)?.input;
    // only the three setup files travel
    expect(() =>
      input("setup_files_read")?.parse({ slug: SLUG, paths: [".ssh/id_ed25519"] }),
    ).toThrow();
    expect(() => input("setup_files_read")?.parse({ slug: SLUG, paths: [] })).toThrow();
    expect(() =>
      input("setup_files_write")?.parse({ slug: SLUG, files: [{ path: "../x", content: "" }] }),
    ).toThrow();
    expect(() =>
      input("setup_files_write")?.parse({
        slug: SLUG,
        files: [{ path: ".env", content: "x".repeat(64 * 1024 + 1) }],
      }),
    ).toThrow();
    expect(() => input("setup_check")?.parse({ slug: SLUG, expect: ["package.json"] })).toThrow();
    for (const name of ["setup_clone", "setup_install", "upkeep_pull"])
      expect(() => input(name)?.parse({ slug: "shop" })).toThrow();
    expect(() => input("branch_checkout")?.parse({ slug: SLUG, branch: "--force" })).toThrow();
    expect(() => input("branch_checkout")?.parse({ slug: SLUG })).toThrow();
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

  test("lists the tools, answers a gate error with its hint and reaches the jobs gate", async () => {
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
        { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_jobs" } },
      ],
      [2, 3, 4],
    );
    const tools = toolsOf(replies);
    const names = tools.map((t) => t.name);
    expect(names).toContain("list_sessions");
    expect(names).toContain("send_prompt");
    for (const n of ["grill_start", "grill_status", "jira_ticket_create"])
      expect(names).toContain(n);
    // every tool of the catalog, each once
    expect([...names].sort()).toEqual(TOOLS.map((t) => t.name).sort());
    expect(new Set(names).size).toBe(names.length);
    expect(tools.find((t) => t.name === "close_space")?.annotations?.destructiveHint).toBe(true);
    expect(tools.find((t) => t.name === "setup_files_write")?.annotations?.destructiveHint).toBe(
      true,
    );
    type Result = { isError?: boolean; content: Array<{ text: string }> };
    const call = replies.get(3)?.result as Result;
    expect(call.isError).toBe(true);
    expect(call.content[0]?.text.startsWith("not_found:")).toBe(true);
    // a machine without jobs: the real `hollr gate jobs` answers
    const jobs = replies.get(4)?.result as Result;
    expect(jobs.isError).toBeUndefined();
    expect(JSON.parse(jobs.content[0]?.text ?? "").jobs).toEqual([]);
  }, 20_000);

  test("--read-only registers only reading tools", async () => {
    const names = toolsOf(await session(["--read-only"], opening, [2])).map((t) => t.name);
    expect(names).toContain("read_session");
    expect(names).not.toContain("send_prompt");
    expect(names).toContain("grill_status");
    expect(names).not.toContain("grill_start");
    expect(names).not.toContain("jira_ticket_create");
    for (const n of [
      "hollr_status",
      "list_jobs",
      "read_job",
      "setup_check",
      "setup_files",
      "branch_checkouts",
      "upkeep_state",
      "upkeep_preview",
    ])
      expect(names).toContain(n);
    for (const n of [
      // its answer is the setup files' contents, env secrets included
      "setup_files_read",
      "setup_files_write",
      "setup_clone",
      "setup_install",
      "branch_checkout",
      "upkeep_migrate",
      "upkeep_pull",
      "upkeep_image",
      "sandcastle_queue_set",
      "retry_job",
      "dismiss_job",
    ])
      expect(names).not.toContain(n);
  }, 20_000);
});
