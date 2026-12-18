import { describe, expect, test } from "bun:test";
import { emptyFlow, type Flow, type FlowAssignment } from "../src/flows";
import type { Grill } from "../src/grills";
import {
  fitList,
  GRILL_GRACE_MS,
  MERGED_GRACE_MS,
  type PrState,
  planTidy,
  runStartLabel,
  runWorktreeLabel,
  type TidyInput,
  type TidySpace,
  ticketTitle,
} from "../src/spacetidy";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const space = (s: Partial<TidySpace> & { id: string; label: string }): TidySpace => ({
  root: `/p/${s.id}`,
  status: "idle",
  focused: false,
  paneCount: 1,
  group: false,
  isWorktree: false,
  ...s,
});

const grill = (g: Partial<Grill> & { n: number; key: string }): Grill => ({
  id: `o/r#${g.n}`,
  slug: "o/r",
  project: "tendr",
  mode: "auto",
  source: "hollr",
  pane: null,
  status: "done",
  steps: null,
  step: 8,
  paused: null,
  flow: null,
  cwd: "/p/tendr",
  startedAt: ago(3_600_000),
  updatedAt: ago(GRILL_GRACE_MS + 1000),
  ...g,
});

const task = (id: number, title: string): FlowAssignment => ({
  id,
  title,
  branch: `sandcastle/issue-${id}`,
  role: null,
  result: "merged",
  by: null,
  reason: null,
  reviewed: true,
  commits: 1,
});

const batch = (f: Partial<Flow> & { pr?: number }): Flow => {
  // one flow per run: its id links the run's spaces
  const flow: Flow = {
    ...emptyFlow("batch-x.ndjson"),
    kind: "batch",
    id: f.worktree ?? "run",
    ...f,
  };
  if (f.pr)
    flow.stages = flow.stages.map((s) =>
      s.stage === "pr"
        ? { ...s, state: "ok", data: { url: `https://github.com/o/r/pull/${f.pr}` } }
        : s,
    );
  return flow;
};

const input = (over: Partial<TidyInput>): TidyInput => ({
  spaces: [],
  flows: [],
  runs: [],
  grills: [],
  labels: new Map(),
  links: new Map(),
  prStates: new Map(),
  now: NOW,
  ...over,
});

describe("finished grills", () => {
  test("a grill's space closes once the grill is done and has been quiet a while", () => {
    const spaces = [
      space({ id: "w1", label: "Auto-Grill TENDR-1110 · #3673", origin: "grill" }),
      space({ id: "w2", label: "Auto-Grill TENDR-1111 · #3674", origin: "grill" }),
      // no record: the name says it is a grill
      space({ id: "w3", label: "Grill TENDR-1112 · #3678" }),
    ];
    const grills = [
      grill({ n: 3673, key: "TENDR-1110" }),
      grill({ n: 3674, key: "TENDR-1111", updatedAt: ago(60_000) }),
      grill({ n: 3678, key: "TENDR-1112" }),
    ];
    expect(planTidy(input({ spaces, grills })).close.map((c) => c.ws)).toEqual(["w1", "w3"]);
  });

  test("stays while it works, waits, is in front, got more tabs or the grill isn't done", () => {
    const label = "Auto-Grill TENDR-1110 · #3673";
    const done = [grill({ n: 3673, key: "TENDR-1110" })];
    for (const sp of [
      space({ id: "w1", label, status: "working" }),
      space({ id: "w1", label, status: "blocked" }),
      space({ id: "w1", label, focused: true }),
      space({ id: "w1", label, paneCount: 2 }),
      space({ id: "w1", label, group: true }),
    ])
      expect(planTidy(input({ spaces: [sp], grills: done })).close).toEqual([]);
    const running = [grill({ n: 3673, key: "TENDR-1110", status: "waiting" })];
    expect(
      planTidy(input({ spaces: [space({ id: "w1", label })], grills: running })).close,
    ).toEqual([]);
  });

  test("never the user's own spaces: a renamed grill space or another ticket", () => {
    const grills = [grill({ n: 3673, key: "TENDR-1110" })];
    const spaces = [
      space({ id: "w1", label: "tendr", origin: "grill" }),
      space({ id: "w2", label: "TENDR-1110-feature" }),
      space({ id: "w3", label: "Auto-Grill TENDR-9999 · #3673" }),
    ];
    expect(planTidy(input({ spaces, grills })).close).toEqual([]);
  });
});

describe("run spaces", () => {
  const queueFlow = batch({
    worktree: "/wt/feature-queue-2026-12-01-2126",
    branch: "feature/queue-2026-12-01-2126",
    pr: 3772,
    assignments: [
      task(3734, "Tour bearbeiten öffnet mit Tagesart (TENDR-1113)"),
      task(3750, "Kundenakte: Bestellungen dieser Woche (TENDR-1130)"),
      task(3736, "Einrichtung ohne Positionsfeld (TENDR-1113)"),
    ],
  });
  const ticketFlow = batch({
    worktree: "/wt/feature-tendr-1111-tour-stopps-oben",
    branch: "feature/TENDR-1111-tour-stopps-oben",
    ticket: "TENDR-1111",
    pr: 3717,
  });
  const flows = [queueFlow, ticketFlow].map((flow) => ({ project: "tendr", slug: "o/r", flow }));

  test("a run's worktree lists under Sandcastle with its PR, named after tickets and PR", () => {
    const spaces = [
      space({
        id: "w1",
        label: "queue-2026-12-01-2126",
        root: "/wt/feature-queue-2026-12-01-2126",
      }),
      space({
        id: "w2",
        label: "TENDR-1111-tour-stopps-oben",
        root: "/wt/feature-tendr-1111-tour-stopps-oben",
      }),
    ];
    const plan = planTidy(input({ spaces, flows }));
    expect(plan.origins).toEqual([
      { ws: "w1", origin: "sandcastle" },
      { ws: "w2", origin: "sandcastle" },
    ]);
    expect(plan.prs).toEqual([
      { ws: "w1", pr: { n: 3772, url: "https://github.com/o/r/pull/3772" } },
      { ws: "w2", pr: { n: 3717, url: "https://github.com/o/r/pull/3717" } },
    ]);
    expect(plan.rename).toEqual([
      { ws: "w1", label: "PR 3772 · TENDR-1113 TENDR-1130" },
      { ws: "w2", label: "PR 3717 · TENDR-1111-tour-stopps-oben" },
    ]);
  });

  test("a name the user gave stays; one Hollr gave is updated", () => {
    const root = "/wt/feature-queue-2026-12-01-2126";
    const mine = space({ id: "w1", label: "Touren Patrick", root, origin: "sandcastle" });
    expect(planTidy(input({ spaces: [mine], flows })).rename).toEqual([]);
    const ours = space({ id: "w1", label: "TENDR-1113 TENDR-1130", root, origin: "sandcastle" });
    const labels = new Map([["w1", "TENDR-1113 TENDR-1130"]]);
    expect(planTidy(input({ spaces: [ours], flows, labels })).rename).toEqual([
      { ws: "w1", label: "PR 3772 · TENDR-1113 TENDR-1130" },
    ]);
  });

  test("the run's session space gets project, PR and tickets; a grill or chat space is left alone", () => {
    const spaces = [
      space({ id: "w7", label: "Sandcastle tendr", root: "/p/tendr", origin: "sandcastle" }),
      space({
        id: "w8",
        label: "Sandcastle tendr · Touren",
        root: "/p/tendr",
        origin: "sandcastle",
      }),
      space({ id: "w9", label: "Chats", root: "/p/tendr", origin: "chat" }),
    ];
    const runs = ["w7:p1", "w8:p1", "w9:p1"].map((pane) => ({
      project: "tendr",
      slug: "o/r",
      pane,
      pr: null,
      flow: queueFlow,
    }));
    const plan = planTidy(input({ spaces, runs }));
    expect(plan.rename).toEqual([
      { ws: "w7", label: "Sandcastle tendr · PR 3772 · TENDR-1113 TENDR-1130" },
    ]);
    expect(plan.prs.map((p) => p.ws)).toEqual(["w7", "w8"]);
  });

  test("a run's session and worktree are linked by the run; the session keeps it once its agent ended", () => {
    const spaces = [
      space({ id: "w3", label: "Sandcastle tendr", root: "/p/tendr", origin: "sandcastle" }),
      space({
        id: "w4",
        label: "queue-2026-12-01-2126",
        root: "/wt/feature-queue-2026-12-01-2126",
        isWorktree: true,
      }),
    ];
    const runs = [{ project: "tendr", slug: "o/r", pane: "w3:p1", pr: null, flow: queueFlow }];
    const run = (kind: "session" | "worktree") => ({ id: queueFlow.id, project: "tendr", kind });
    expect(planTidy(input({ spaces, flows, runs })).runs).toEqual([
      { ws: "w4", run: run("worktree") },
      { ws: "w3", run: run("session") },
    ]);
    // agent gone: the stored link still finds the run's PR
    const later = planTidy(input({ spaces, flows, links: new Map([["w3", run("session")]]) }));
    expect(later.prs.map((p) => [p.ws, p.pr.n])).toEqual([
      ["w4", 3772],
      ["w3", 3772],
    ]);
  });

  test("the link carries the flow's outcome; a stored session link learns it once the flow ended", () => {
    const spaces = [
      space({ id: "w3", label: "Sandcastle tendr", root: "/p/tendr", origin: "sandcastle" }),
      space({
        id: "w4",
        label: "queue-2026-12-01-2126",
        root: "/wt/feature-queue-2026-12-01-2126",
        isWorktree: true,
      }),
    ];
    const flows = [
      { project: "tendr", slug: "o/r", flow: { ...queueFlow, outcome: "aborted" as const } },
    ];
    const link = (kind: "session" | "worktree") => ({ id: queueFlow.id, project: "tendr", kind });
    const ended = (kind: "session" | "worktree") => ({
      ...link(kind),
      outcome: "aborted" as const,
    });
    // the session's agent is gone: only the stored link knows the run
    const links = new Map([["w3", link("session")]]);
    expect(planTidy(input({ spaces, flows, links })).runs).toEqual([
      { ws: "w4", run: ended("worktree") },
      { ws: "w3", run: ended("session") },
    ]);
    // already learned: nothing to write for the session
    const known = new Map([["w3", ended("session")]]);
    expect(planTidy(input({ spaces, flows, links: known })).runs).toEqual([
      { ws: "w4", run: ended("worktree") },
    ]);
  });

  test("the link carries when the flow ended; a stored link that lacks it learns it", () => {
    const spaces = [
      space({ id: "w3", label: "Sandcastle tendr", root: "/p/tendr", origin: "sandcastle" }),
    ];
    const flow = { ...queueFlow, outcome: "ok" as const, endedAt: "2026-12-15T17:27:34.984Z" };
    const link = {
      id: queueFlow.id,
      project: "tendr",
      kind: "session" as const,
      outcome: "ok" as const,
    };
    const plan = planTidy(
      input({
        spaces,
        flows: [{ project: "tendr", slug: "o/r", flow }],
        links: new Map([["w3", link]]),
      }),
    );
    expect(plan.runs).toEqual([{ ws: "w3", run: { ...link, endedAt: flow.endedAt } }]);
  });

  test("a session whose run ended without a PR closes a day later; a busy one, an ok run or one with a PR stays", () => {
    const session = space({
      id: "w3",
      label: "Sandcastle tendr",
      root: "/p/tendr",
      origin: "sandcastle",
    });
    const failed = batch({
      worktree: "/wt/x",
      outcome: "aborted",
      updatedAt: ago(MERGED_GRACE_MS + 60_000),
    });
    const flowsOf = (flow: Flow) => [{ project: "tendr", slug: "o/r", flow }];
    const runs = (flow: Flow) => [{ project: "tendr", slug: "o/r", pane: "w3:p1", pr: null, flow }];
    const closes = (flow: Flow, sp = session) =>
      planTidy(input({ spaces: [sp], flows: flowsOf(flow), runs: runs(flow) })).close;
    expect(closes(failed)).toEqual([{ ws: "w3", label: "Sandcastle tendr" }]);
    expect(closes({ ...failed, updatedAt: ago(60_000) })).toEqual([]);
    expect(closes({ ...failed, outcome: "ok" })).toEqual([]);
    expect(closes(failed, { ...session, status: "blocked" })).toEqual([]);
    expect(closes({ ...failed, stages: batch({ pr: 9 }).stages })).toEqual([]);
    // its flow is gone (older than the flows kept): the stored link's outcome is enough
    const link = {
      id: failed.id,
      project: "tendr",
      kind: "session" as const,
      outcome: "failed" as const,
    };
    expect(planTidy(input({ spaces: [session], links: new Map([["w3", link]]) })).close).toEqual([
      { ws: "w3", label: "Sandcastle tendr" },
    ]);
  });
});

describe("pull requests on GitHub", () => {
  const flow = batch({
    worktree: "/wt/feature-tendr-1111-tour-stopps-oben",
    branch: "feature/TENDR-1111-tour-stopps-oben",
    ticket: "TENDR-1111",
    pr: 3717,
  });
  const flows = [{ project: "tendr", slug: "o/r", flow }];
  const wt = space({
    id: "w2",
    label: "TENDR-1111-tour-stopps-oben",
    root: "/wt/feature-tendr-1111-tour-stopps-oben",
    isWorktree: true,
  });
  const session = space({
    id: "w5",
    label: "Sandcastle tendr · PR 3717",
    root: "/p/tendr",
    origin: "sandcastle",
  });
  const links = new Map([["w5", { id: flow.id, project: "tendr", kind: "session" as const }]]);
  const pr = (over: Partial<PrState>): Map<string, PrState> =>
    new Map([
      [
        "o/r#3717",
        {
          state: "open",
          title: "✨ TENDR-1111: Stopps als erster Abschnitt",
          mergedAt: null,
          head: "abc",
          ...over,
        },
      ],
    ]);

  test("a one-ticket PR names the worktree by its title; the PR carries its state", () => {
    const plan = planTidy(input({ spaces: [wt], flows, prStates: pr({}) }));
    expect(plan.rename).toEqual([
      { ws: "w2", label: "PR 3717 · TENDR-1111 Stopps als erster Abschnitt" },
    ]);
    expect(plan.prs[0]?.pr).toMatchObject({ n: 3717, state: "open" });
    expect(ticketTitle("✨ feat(backoffice): warteschlange 2026-12-01, TENDR-1106")).toBeNull();
  });

  test("a day after the merge the worktree goes (with the PR's commit) and the session closes", () => {
    const merged = pr({ state: "merged", mergedAt: ago(MERGED_GRACE_MS + 60_000) });
    const plan = planTidy(input({ spaces: [wt, session], flows, links, prStates: merged }));
    expect(plan.remove).toEqual([{ ws: "w2", label: wt.label, root: wt.root, head: "abc" }]);
    expect(plan.close).toEqual([{ ws: "w5", label: session.label }]);
  });

  test("stays: merged less than a day ago, still open, closed unmerged, or the space is busy", () => {
    for (const prStates of [
      pr({ state: "merged", mergedAt: ago(3_600_000) }),
      pr({}),
      pr({ state: "closed" }),
    ]) {
      const plan = planTidy(input({ spaces: [wt, session], flows, links, prStates }));
      expect([plan.remove, plan.close]).toEqual([[], []]);
    }
    const merged = pr({ state: "merged", mergedAt: ago(MERGED_GRACE_MS + 60_000) });
    const busy = [
      { ...wt, status: "working" },
      { ...session, focused: true },
    ];
    const plan = planTidy(input({ spaces: busy, flows, links, prStates: merged }));
    expect([plan.remove, plan.close]).toEqual([[], []]);
    // GitHub didn't say which commit the PR ended on: nothing to check against, so it stays
    const noHead = planTidy(
      input({
        spaces: [wt],
        flows,
        prStates: pr({ state: "merged", mergedAt: ago(MERGED_GRACE_MS + 60_000), head: null }),
      }),
    );
    expect(noHead.remove).toEqual([]);
  });
});

describe("names", () => {
  test("tickets fit the room, the rest is counted", () => {
    expect(fitList(["TENDR-1", "TENDR-2", "TENDR-3"], 100)).toBe("TENDR-1 TENDR-2 TENDR-3");
    expect(fitList(["TENDR-1", "TENDR-2", "TENDR-3"], 18)).toBe("TENDR-1 TENDR-2 +1");
    expect(fitList(["TENDR-1", "TENDR-2", "TENDR-3"], 17)).toBe("TENDR-1 +2");
  });

  test("a run starts named after its queue, within herdr's 40 characters", () => {
    expect(runStartLabel("tendr", [3765, 3766])).toBe("Sandcastle tendr · #3765 #3766");
    const long = runStartLabel("tendr", [3765, 3766, 3759, 3760, 3761, 3762]);
    expect(long).toBe("Sandcastle tendr · #3765 #3766 #3759 +3");
    expect(long.length).toBeLessThanOrEqual(40);
    expect(runStartLabel("tendr", [])).toBe("Sandcastle tendr");
  });

  test("a long PR title ends at a word with „…“, never mid-word", () => {
    const label = runWorktreeLabel(
      "feature-tendr-1153-schnellerfassung",
      ["TENDR-1153"],
      3990,
      "✨ TENDR-1153: Schnellerfassung – Bestellungen mehrerer Kunden per Tastatur",
    );
    expect(label).toBe("PR 3990 · TENDR-1153 Schnellerfassung – Bestellungen …");
    expect(label.length).toBeLessThanOrEqual(56);
  });
});
