import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TreePane, TreeWorkspace } from "../src/herdr";
import { lingeringOf, markLingering } from "../src/lingering";
import type { RunRecord } from "../src/sandcastle";
import type { SpaceRun } from "../src/spaceorigins";

const ENDED = "2026-12-15T17:27:34.984Z";
const END = Date.parse(ENDED);
const MIN = 60_000;
/** three days after the run ended */
const NOW = END + 3 * 24 * 60 * MIN;
const ended: SpaceRun = {
  id: "batch-1",
  project: "haccp",
  kind: "session",
  outcome: "ok",
  endedAt: ENDED,
};
const lock = (over: Partial<RunRecord>): RunRecord => ({
  id: "1",
  slug: "o/haccp",
  project: "haccp",
  root: "/p/haccp",
  pane: "wE3:p1",
  startedAt: "2026-12-15T16:12:53.739Z",
  config: {
    agent: "opus",
    provider: null,
    model: null,
    parallel: 1,
    test: "none",
    split: "batch",
    branch: null,
  },
  cwd: null,
  endedAt: null,
  endReason: null,
  ...over,
});
/** working without a break since before the run ended */
const busy = (over: Partial<TreePane> = {}) => ({
  pane: "wE3:p1",
  status: "working",
  since: END - 10 * MIN,
  ...over,
});

describe("lingeringOf", () => {
  test("a run session still working long after its run ended lingers, since the run's end", () => {
    expect(lingeringOf(busy(), ended, [], NOW)).toEqual({ runEnded: END });
    // the end's time unknown (a link from an older Hollr): it still lingers
    expect(lingeringOf(busy(), { ...ended, endedAt: undefined }, [], NOW)).toEqual({});
    // only a lock of this pane knows the run ended
    expect(
      lingeringOf(busy(), undefined, [lock({ endedAt: ENDED, endReason: "fertig" })], NOW),
    ).toEqual({
      runEnded: END,
    });
  });

  test("prompted by hand after the run ended: its answer is work, not lingering – until it runs half an hour", () => {
    expect(lingeringOf(busy({ since: NOW - 5 * MIN }), ended, [], NOW)).toBeUndefined();
    expect(lingeringOf(busy({ since: NOW - 31 * MIN }), ended, [], NOW)).toEqual({ runEnded: END });
    // since when it works is unknown: not lingering
    expect(lingeringOf(busy({ since: undefined }), ended, [], NOW)).toBeUndefined();
  });

  test("a live run in that pane, a run still going or a session not working does not", () => {
    // a new run started in the session after the old one ended
    expect(
      lingeringOf(busy(), ended, [lock({ startedAt: "2026-12-16T08:00:00.000Z" })], NOW),
    ).toBeUndefined();
    // the ended run's own lock, not yet marked by a board scan: no live run
    expect(lingeringOf(busy(), ended, [lock({})], NOW)).toEqual({ runEnded: END });
    // the run goes on: its link has no outcome, its lock no end
    expect(
      lingeringOf(
        busy({ pane: "wER:p1" }),
        { id: "t", project: "tendr", kind: "session" },
        [lock({ pane: "wER:p1" })],
        NOW,
      ),
    ).toBeUndefined();
    expect(lingeringOf(busy({ status: "idle" }), ended, [], NOW)).toBeUndefined();
    // a run's worktree space is not its session
    expect(lingeringOf(busy(), { ...ended, kind: "worktree" }, [], NOW)).toBeUndefined();
  });
});

describe("markLingering", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hollr-lingering-"));
    Bun.env.HOLLR_STATE_DIR = dir;
  });
  afterEach(() => {
    delete Bun.env.HOLLR_STATE_DIR;
    rmSync(dir, { recursive: true, force: true });
  });

  const pane = (id: string, status: string): TreePane => ({
    pane: id,
    agent: "omp",
    status,
    title: "",
    cwd: "/p",
    focused: false,
    live: true,
    since: END - 10 * MIN,
  });
  const ws = (id: string, label: string, ...panes: TreePane[]): TreeWorkspace => ({
    id,
    label,
    number: 1,
    focused: false,
    status: panes[0]?.status ?? "idle",
    tabs: [{ id: `${id}:t1`, label: "1", number: 1, focused: false, panes }],
  });

  test("marks ended runs' working sessions, not a live run's nor the user's own working session", () => {
    writeFileSync(
      join(dir, "space-origins.json"),
      JSON.stringify({
        origins: { wE3: "sandcastle", wER: "sandcastle" },
        runs: { wE3: ended, wER: { id: "tendr-1049", project: "tendr", kind: "session" } },
      }),
    );
    mkdirSync(join(dir, "sandcastle", "tracks"), { recursive: true });
    writeFileSync(
      join(dir, "sandcastle", "run.json"),
      JSON.stringify(lock({ endedAt: ENDED, endReason: "fertig" })),
    );
    writeFileSync(
      join(dir, "sandcastle", "tracks", "o__tendr__1.json"),
      JSON.stringify({
        ...lock({ pane: "wER:p1", startedAt: "2026-12-18T02:40:26.201Z" }),
        track: "1",
        order: [],
        scope: [],
      }),
    );
    const tree = [
      ws("wE3", "Sandcastle haccp · PR 12", pane("wE3:p1", "working")),
      ws("wER", "Sandcastle tendr · TENDR-1049", pane("wER:p1", "working")),
      // named like a run but no record: only a lock could tell, and none has this pane
      ws("wX", "Sandcastle watchr", pane("wX:p1", "working")),
      ws("w1", "hollr", pane("w1:p1", "working")),
    ];
    markLingering(tree, NOW);
    const marks = Object.fromEntries(
      tree.flatMap((w) => w.tabs.flatMap((t) => t.panes).map((p) => [p.pane, p.lingering])),
    );
    expect(marks).toEqual({
      "wE3:p1": { runEnded: END },
      "wER:p1": undefined,
      "wX:p1": undefined,
      "w1:p1": undefined,
    });
  });
});
