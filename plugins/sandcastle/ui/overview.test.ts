import { describe, expect, test } from "bun:test";
import type { ChildInfo, ChildStatus } from "./dock";
import { agentsAtWork, agentsText, durationText, endedRunOf, headChips, kidText, runStages, runState, sessionText, shownStories, storiesOfRun, storyRows } from "./overview";
import type { Flow, Phase, Run } from "./types";

// local times: the clock reads them as the board's user sees them
const at = (h: number, m: number, s = 0) => new Date(2026, 11, 10, h, m, s).toISOString();
const NOW = Date.parse(at(23, 45));

const run = (status: Run["status"], more: Partial<Run> = {}): Run => ({
  id: "r",
  slug: "a/shop",
  project: "shop",
  cwd: "/w",
  branch: "feature/x",
  alive: true,
  pid: 1,
  startedAt: at(19, 50),
  endedAt: null,
  source: "hollr",
  pane: "w1:p2",
  status,
  config: { agent: "opus-5", agentLabel: "Claude · Opus 5", model: null, parallel: 3, scope: null, test: "instructions" },
  issues: [],
  progress: { total: 0, merged: 0, failed: 0, active: 0, queued: 0, percent: 0 },
  pr: null,
  logs: [],
  flow: null,
  ...more,
});

type StageState = Flow["stages"][number]["state"];
const flow = (stages: Record<string, [StageState, string | null, string | null]>, more: Partial<Flow> = {}): Flow => ({
  kind: "batch",
  id: "f",
  project: null,
  ticket: null,
  branch: null,
  worktree: null,
  startedAt: at(19, 57),
  updatedAt: at(23, 40),
  endedAt: null,
  outcome: null,
  stages: ["worktree", "sandcastle", "checks", "pr", "deploy", "testplan"].map((stage) => {
    const [state, startedAt, endedAt] = stages[stage] ?? ["pending", null, null];
    return { stage, state, startedAt, endedAt, reason: null, data: {} };
  }),
  current: null,
  pass: null,
  iteration: null,
  active: [],
  assignments: [],
  paused: null,
  ...more,
});

const kid = (n: number, status: ChildStatus, since: string | null = null): ChildInfo => ({ n, status, blockedBy: null, note: null, reason: null, since });

describe("durationText", () => {
  test("seconds, minutes, hours and minutes, days", () => {
    expect(durationText(12_400)).toBe("12 s");
    expect(durationText(24 * 60_000 + 59_000)).toBe("24 Min.");
    expect(durationText((3 * 60 + 48) * 60_000)).toBe("3 Std. 48 Min.");
    expect(durationText(50 * 3_600_000)).toBe("2 T.");
  });
});

describe("runStages", () => {
  test("the flow's stages with their time and duration; the running one counts on, Bau with its round", () => {
    const f = flow(
      { worktree: ["ok", at(19, 57), at(19, 57, 12)], sandcastle: ["running", at(19, 57, 12), null], deploy: ["skipped", null, null] },
      { iteration: { n: 2, max: 3 } },
    );
    const { since, rows } = runStages(run("running", { flow: f }), false, NOW);
    expect(since).toBe(at(19, 57));
    expect(rows.map((r) => [r.label, r.state, r.text])).toEqual([
      ["Arbeitsordner", "done", "19:57 · 12 s"],
      ["Bau", "running", "Runde 2 · 3 Std. 48 Min."],
      ["Prüfungen", "todo", "—"],
      ["Pull Request", "todo", "—"],
      ["Testserver", "skipped", "übersprungen"],
      ["Testnotiz", "todo", "—"],
    ]);
  });

  test("a waiting run waits at its running stage; an ended run's unfinished stage was cut off", () => {
    const f = flow({ worktree: ["ok", at(19, 57), at(19, 58)], sandcastle: ["running", at(19, 58), null] });
    expect(runStages(run("waiting", { flow: f }), false, NOW).rows[1]).toMatchObject({ label: "Bau", state: "waiting" });
    expect(runStages(run("ended", { flow: f }), false, NOW).rows[1]).toEqual({ id: "sandcastle", label: "Bau", state: "failed", text: "unterbrochen" });
  });

  test("without a flow: what the status knows, the loop timed from the run's start", () => {
    const issue = (n: number, phase: Phase) => ({ n, title: null, phase, reason: null, logs: [], flags: null });
    const { since, rows } = runStages(run("running", { issues: [issue(1, "merged"), issue(2, "building")] }), false, NOW);
    expect(since).toBe(at(19, 50));
    expect(rows.map((r) => r.state)).toEqual(["done", "running", "todo", "todo", "todo", "todo"]);
    expect(rows[0]?.text).toBe("19:50");
    expect(rows[1]?.text).toBe("3 Std. 55 Min.");
    // ended: the status takes the loop for done – unless the track says the run was cut off
    const ended = run("ended", { issues: [issue(1, "merged"), issue(2, "building")], endedAt: at(22, 0) });
    expect(runStages(ended, false, NOW).rows[1]?.state).toBe("done");
    expect(runStages(ended, true, NOW).rows.map((r) => [r.state, r.text])).toEqual([
      ["done", "19:50"],
      ["failed", "unterbrochen"],
      ["todo", "—"],
      ["todo", "—"],
      ["todo", "—"],
      ["todo", "—"],
    ]);
  });
});

describe("runState", () => {
  test("running and waiting say how long; an ended run how it ended", () => {
    expect(runState(run("running"), null, NOW)).toEqual({ text: "läuft · 3 Std. 55 Min.", tone: "running" });
    expect(runState(run("waiting", { agent: { say: "?", doing: null, at: at(23, 41) } }), null, NOW)).toEqual({ text: "wartet auf dich · seit 4 Min.", tone: "waiting" });
    const ended = run("ended", { endedAt: at(22, 45) });
    expect(runState(ended, at(22, 44), NOW)).toEqual({ text: "unterbrochen · vor 1 Std. 1 Min.", tone: "interrupted" });
    expect(runState({ ...ended, flow: flow({}, { outcome: "ok" }) }, null, NOW).text).toBe("fertig · vor 1 Std. 0 Min.");
    expect(runState({ ...ended, flow: flow({}, { outcome: "aborted" }) }, null, NOW).tone).toBe("halted");
  });
});

describe("facts", () => {
  test("build agents by their label, a custom agent by its model's name; the session's model", () => {
    expect(agentsText(run("running").config)).toBe("Claude · Opus 5 · 3 parallel");
    const omp = { kind: "omp", models: [{ id: "anthropic/claude-opus-5-5", name: "Claude Opus 5.5", group: "anthropic" }], levels: [], levelName: "Thinking", canSwitch: true };
    expect(agentsText({ agent: "custom", agentLabel: "omp · anthropic/claude-opus-5-5", model: "anthropic/claude-opus-5-5", parallel: 2 }, omp)).toBe("omp · Claude Opus 5.5 · 2 parallel");
    expect(sessionText({ model: "anthropic/claude-opus-5-5", level: "low" }, omp)).toBe("omp · Claude Opus 5.5 · Thinking low");
    expect(sessionText({ model: null, level: null })).toBe("omp-Standard");
    expect(sessionText(null)).toBe("–");
  });
});

describe("stories of the run", () => {
  const stories = [
    { key: "T-1", title: "Eins", kids: [kid(1, "merged"), kid(2, "merged")] },
    { key: "T-2", title: "Zwei", kids: [kid(3, "merged"), kid(4, "implementer"), kid(5, "waiting")] },
    { key: "T-3", title: "Drei", kids: [kid(6, "waiting")] },
  ];

  test("counts per story and in all; the story at work is the current one", () => {
    const { rows, children } = storyRows(stories);
    expect(children).toBe(6);
    expect(rows.map((r) => [r.key, r.merged, r.total, r.current])).toEqual([
      ["T-1", 2, 2, false],
      ["T-2", 1, 3, true],
      ["T-3", 0, 1, false],
    ]);
  });

  test("nothing at work: the first story not done is current", () => {
    const idle = stories.map((s) => ({ ...s, kids: s.kids.map((k) => (k.status === "implementer" ? { ...k, status: "waiting" as const } : k)) }));
    expect(storyRows(idle).rows.map((r) => r.current)).toEqual([false, true, false]);
  });

  test("the first four, the current one always among them", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ key: `T-${i}`, current: i === 5 }));
    expect(shownStories(rows, false)).toEqual({ shown: [0, 1, 2, 5].map((i) => ({ key: `T-${i}`, current: i === 5 })), rest: 3 });
    expect(shownStories(rows.map((r, i) => ({ ...r, current: i === 1 })), false).shown.map((r) => r.key)).toEqual(["T-0", "T-1", "T-2", "T-3"]);
    expect(shownStories(rows, true)).toEqual({ shown: rows, rest: 0 });
  });

  test("a run without a segment: its issues grouped by story, a ticket with its whole family", () => {
    const keyOf = (n: number) => (n < 10 ? "T-1" : `#${n}`);
    const tickets = [{ key: "T-1", summary: "Favicon", family: { children: [{ n: 1 }, { n: 2 }, { n: 3 }] } }] as never;
    expect(storiesOfRun([2, 12, 3], keyOf, tickets, (n) => (n === 12 ? "Zwölf" : undefined))).toEqual([
      { key: "T-1", title: "Favicon", children: [1, 2, 3] },
      { key: "#12", title: "Zwölf", children: [12] },
    ]);
  });
});

describe("Gerade", () => {
  test("the agents at work, builders first; their pill with the time", () => {
    const kids = [kid(9, "review", at(23, 42)), kid(4, "implementer", at(23, 21)), kid(2, "merged"), kid(3, "implementer")];
    expect(agentsAtWork(kids).map((k) => k.n)).toEqual([3, 4, 9]);
    expect(kidText(kids[1] as ChildInfo, NOW)).toBe("baut · 24 Min.");
    expect(kidText(kids[0] as ChildInfo, NOW)).toBe("prüft · 3 Min.");
    expect(kidText(kids[3] as ChildInfo, NOW)).toBe("baut");
    expect(kidText(kids[2] as ChildInfo, NOW)).toBe("✓ gemergt");
    expect(kidText({ ...kid(5, "blocked"), blockedBy: 4 }, NOW)).toBe("wartet auf #4");
  });
});

describe("opening it", () => {
  const live = (id: string, status: Run["status"]) => ({ server: "m", run: run(status, { id }) });

  test("one run opens its overview, several a menu, an ended one counts nowhere", () => {
    const chips = headChips([live("a", "running"), live("b", "loop-ended"), live("c", "waiting"), live("d", "ended")]);
    expect(chips.running && "menu" in chips.running ? chips.running.menu.map((x) => x.run.id) : null).toEqual(["a", "b"]);
    expect(chips.waiting && "open" in chips.waiting ? chips.waiting.open.run.id : null).toBe("c");
    expect(headChips([live("d", "ended")])).toEqual({ running: null, waiting: null });
  });

  test("a halted track's story: the track's newest ended run that had its issues", () => {
    const issue = (n: number) => ({ n, title: null, phase: "merged" as const, reason: null, logs: [], flags: null });
    const ended = (id: string, track: string, ns: number[], end: string) => run("ended", { id, track: { slug: "a/shop", id: track }, issues: ns.map(issue), endedAt: end });
    const runs = [ended("old", "1", [5], at(20, 0)), ended("new", "1", [5, 6], at(21, 0)), ended("other", "2", [5], at(22, 0)), run("running", { id: "live", track: { slug: "a/shop", id: "1" }, issues: [issue(5)] })];
    expect(endedRunOf(runs, "a/shop", "1", [5])?.id).toBe("new");
    expect(endedRunOf(runs, "a/shop", "1", [7])).toBeNull();
    expect(endedRunOf(runs, "b/other", "1", [5])).toBeNull();
  });
});
