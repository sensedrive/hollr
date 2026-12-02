import { expect, test } from "bun:test";
import { normaliseFlags, ticketRuns } from "./model";
import type { Run, RunIssue, Status } from "./types";


const ri = (n: number, phase: RunIssue["phase"]): RunIssue => ({ n, title: null, phase, reason: null, logs: [], flags: null });
const mkRun = (over: Partial<Run>): Run => ({
  id: "r",
  slug: "o/r",
  project: "p",
  cwd: "/x",
  branch: "feature/queue-2026-11-23-1402",
  alive: true,
  pid: 1,
  startedAt: "2026-11-23T10:00:00Z",
  endedAt: null,
  source: "hollr",
  pane: null,
  status: "running",
  config: { agent: null, agentLabel: null, model: null, parallel: 1, scope: null, test: null },
  issues: [],
  progress: { total: 0, merged: 0, failed: 0, active: 0, queued: 0, percent: 0 },
  pr: null,
  logs: [],
  ...over,
});

test("ticketRuns: live run beats a newer ended one; other repos ignored", () => {
  const st = (runs: Run[]): Status => ({ machine: { host: "h" }, runs, lock: null });
  const map = ticketRuns(
    new Map([
      ["a", st([mkRun({ id: "old", status: "ended", startedAt: "2026-11-23T12:00:00Z", issues: [ri(5, "failed")] })])],
      ["b", st([mkRun({ id: "live", issues: [ri(5, "building")] }), mkRun({ slug: "x/y", issues: [ri(6, "merged")] })])],
    ]),
    "o/r",
  );
  expect(map.get(5)?.run.id).toBe("live");
  expect(map.get(5)?.server).toBe("b");
  expect(map.has(6)).toBe(false);
});

test("flags imply each other", () => {
  const none = { deploy: false, testnote: false, video: false };
  expect(normaliseFlags({ ...none, video: true }, "video")).toEqual({ deploy: true, testnote: true, video: true });
  expect(normaliseFlags({ deploy: false, testnote: true, video: true }, "deploy")).toEqual(none);
  expect(normaliseFlags({ deploy: true, testnote: false, video: true }, "testnote")).toEqual({ deploy: true, testnote: false, video: false });
});
