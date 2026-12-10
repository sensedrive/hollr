import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BATCH_STAGES, type Flow, flowPr, foldFlow } from "../src/flows";
import type { Grill } from "../src/grills";
import { type Agent, type Exec, HerdrError } from "../src/herdr";
import { autopilotTracks, testChoice, trackFlow } from "../src/laufplan";
import { OMP_LEVELS } from "../src/models";
import {
  autopilot,
  commitHooksAt,
  type Deps,
  effectiveOrder,
  hooksPathIn,
  testServerOf,
  type LoopProc,
  flowPhase,
  lastErrorLine,
  mergedIssues,
  parseProgress,
  parsePs,
  plannedIssues,
  progressOf,
  type Run,
  type RunIssue,
  readLogText,
  type QueueState,
  readQueue,
  releaseTrackStory,
  STALE_QUEUE,
  sandcastle,
  type SandcastleRequest,
  sandcastleEnv,
  sectionsSince,
  skillPrompt,
  fastForward,
  heardSession,
  fixedScope,
  parentOf,
  validateConfig,
  type Project,
} from "../src/sandcastle";
import { settings } from "../src/settings";
import { recordOrigin } from "../src/spaceorigins";

const root = realpathSync(mkdtempSync(join(tmpdir(), "hollr-sandcastle-")));
const saved = { HOME: Bun.env.HOME, HOLLR_STATE_DIR: Bun.env.HOLLR_STATE_DIR };
const shop = join(root, "code", "shop");
const wt = join(root, ".herdr", "worktrees", "shop", "run1");
const now = Date.now();
const at = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();
const SLUG = "acme/shop";

function git(cwd: string, ...args: string[]) {
  const r = Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
}

// excerpts of the real formats (tendr worktree logs)
const planner = (minAgo: number, issues: { id: string; title: string }[]) =>
  `\n--- Run started: ${at(minAgo)} ---\nSandcastle Run\n  Agent: planner\n  Branch: feature/x\nAgent started\n<plan>\n${JSON.stringify({ issues: issues.map((i) => ({ ...i, branch: `sandcastle/issue-${i.id}` })) })}\n</plan>\nAgent stopped\nRun complete: reached 1 iteration(s) without completion signal.\n`;
const merger = `--- Run started: ${at(20)} ---\nSandcastle Run\n  Agent: merger\nAgent started\nBash(git rev-parse HEAD && git log --oneline HEAD..sandcastle/issue-11 && git merge --squash sandcastle/issue-11 2>&1 | tail -5)\nBash(git commit -q -m "🐛 fix: twelve" -m "Closes #12")\n<promise>COMPLETE</promise>\nAgent stopped\n`;
const impl = (minAgo: number, commits: boolean, tail = "") =>
  `\n--- Run started: ${at(minAgo)} ---\nIteration 1/100\nAgent started\nBash(gh issue view 1 --comments)\n${tail}Agent stopped\nCollecting commits\n${commits ? "Syncing 1 commit to host\n" : ""}Collecting commits done (0.0s)\nRun complete: agent finished after 1 iteration(s).\n`;

function logs(dir: string, files: Record<string, string>) {
  const d = join(dir, ".sandcastle", "logs");
  mkdirSync(d, { recursive: true });
  // written ten minutes ago: not "active", the loop is not running unless a test says so
  const then = new Date(now - 10 * 60_000);
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(d, name), text);
    utimesSync(join(d, name), then, then);
  }
  return d;
}

const agent = (pane: string, cwd: string, status = "working"): Agent => ({
  pane,
  kind: "omp",
  status,
  title: "t",
  cwd,
  workspace: "w",
});

// labels: herdr's tab/workspace labels – never ask the real herdr; lulWorkr: never run the machine's lul-workr
// no quota used up and no omp config of the machine: a session without a model gets the list's first usable one
const base: Deps = {
  prLookup: false,
  procs: [],
  agents: [],
  labels: new Map(),
  lulWorkr: "1.1.0",
  ompModels: () => ({
    kind: "omp",
    models: [],
    levels: [...OMP_LEVELS],
    levelName: "Thinking",
    canSwitch: true,
  }),
  usage: async () => [],
  ompConfig: () => ({ defaultModel: null, ownChain: true }),
};
const status = async (deps: Deps = {}) =>
  (await sandcastle({ op: "status" }, { ...base, ...deps })) as {
    runs: Run[];
    lock: { slug: string; pane: string; cwd: string | null } | null;
    grills: Grill[];
  };

beforeAll(async () => {
  Bun.env.HOME = root;
  Bun.env.HOLLR_STATE_DIR = join(root, "state");
  // project with the flat `github.*` label shape and a loop that knows the queue
  mkdirSync(join(shop, ".sandcastle"), { recursive: true });
  writeFileSync(
    join(shop, ".lul-workr.json"),
    JSON.stringify({
      project: "shop",
      repo: { slug: SLUG },
      jira: {
        baseUrl: "https://j.example/",
        projectKey: "SHOP",
        boardId: 7,
        cloudId: "c-1",
        states: {
          selected: "Selected",
          inProgress: "In Arbeit",
          testing: "Testing",
          done: "Fertig",
        },
      },
      github: { queue: "Warteschlange", story: "epic", grillTicket: "grill", nogo: "nogo" },
      workr: {
        host: "workr.example",
        sshUser: "ubuntu",
        scriptsPath: ".",
        deploy: "yarn workr:deploy --pr {pr}",
        list: "yarn workr:list",
      },
      engine: {
        kind: "sandcastle",
        sandcastle: {
          defaults: { agent: "opus-5", parallel: 2 },
          agents: [
            {
              key: "opus-5",
              harness: "claudeCode",
              model: "claude-opus-5",
              label: "Claude · Opus 5",
            },
          ],
        },
      },
    }),
  );
  writeFileSync(join(shop, ".sandcastle", "queue.mts"), "// hollr-sandcastle\n");
  mkdirSync(join(shop, "scripts"), { recursive: true });
  writeFileSync(join(shop, "scripts", "workr-deploy.mjs"), "\n");
  mkdirSync(join(shop, ".githooks"), { recursive: true });
  writeFileSync(join(shop, ".githooks", "pre-commit"), "#!/bin/sh\n");
  git(shop, "init", "-q", "-b", "main");
  git(shop, "add", "-A");
  git(shop, "commit", "-q", "-m", "init");
  git(shop, "update-ref", "refs/remotes/origin/main", "HEAD");
  // second project with `github.labels.*`, a third with broken JSON
  const other = join(root, "code", "other");
  mkdirSync(other, { recursive: true });
  writeFileSync(
    join(other, ".lul-workr.json"),
    JSON.stringify({
      repo: { slug: "acme/other" },
      github: {
        labels: {
          queue: "Q",
          grillTicket: "to-grill",
          ready: "ready-for-agent",
          ciFailed: "ci-failed",
          workflow: ["release", 7, ""],
        },
      },
    }),
  );
  git(other, "init", "-q");
  // a loop of its own: forked
  mkdirSync(join(other, ".sandcastle"), { recursive: true });
  writeFileSync(join(other, ".sandcastle", "main.mts"), "// own loop\n");
  // migrated to the bundle: a range, no loop of its own
  const bund = join(root, "code", "bund");
  mkdirSync(join(bund, ".sandcastle"), { recursive: true });
  writeFileSync(
    join(bund, ".lul-workr.json"),
    JSON.stringify({
      lulWorkr: "^1.1",
      configVersion: 1,
      repo: { slug: "acme/bund" },
      engine: { kind: "sandcastle" },
    }),
  );
  writeFileSync(join(bund, ".sandcastle", "Dockerfile"), "FROM lul-workr-sandbox:1.1.0-node24\n");
  git(bund, "init", "-q");
  const broken = join(root, "code", "broken");
  mkdirSync(broken, { recursive: true });
  writeFileSync(join(broken, ".lul-workr.json"), "{nope");
  git(broken, "init", "-q");

  git(shop, "worktree", "add", "-q", "-b", "feature/x", wt);
  logs(wt, {
    "feature-x-planner.log":
      planner(60 * 30, [{ id: "99", title: "yesterday" }]) +
      planner(50, [
        { id: "11", title: "Elf" },
        { id: "12", title: "Zwölf" },
      ]) +
      planner(30, [
        { id: "13", title: "Dreizehn" },
        { id: "14", title: "Vierzehn" },
      ]),
    "feature-x-merger.log": merger,
    "sandcastle-issue-11-implementer.log": impl(45, true),
    "sandcastle-issue-12-implementer.log": impl(45, true),
    "sandcastle-issue-13-implementer.log": impl(28, true),
    "sandcastle-issue-13-reviewer.log": impl(25, true, "Error: vitest failed (3 tests)\n"),
    "sandcastle-issue-14-implementer.log": impl(26, false),
  });
});

afterAll(() => {
  Bun.env.HOME = saved.HOME;
  if (saved.HOLLR_STATE_DIR === undefined) delete Bun.env.HOLLR_STATE_DIR;
  else Bun.env.HOLLR_STATE_DIR = saved.HOLLR_STATE_DIR;
  rmSync(root, { recursive: true, force: true });
});

describe("projects", () => {
  test("main checkouts with both label shapes, jira and agents; broken JSON names the error", async () => {
    const { projects } = (await sandcastle({ op: "projects" }, base)) as { projects: Project[] };
    const p = projects.find((x) => x.slug === SLUG);
    expect(p).toMatchObject({
      name: "shop",
      root: shop,
      engine: "sandcastle",
      labels: {
        queue: "Warteschlange",
        story: "epic",
        grill: "grill",
        ready: null,
        ciFailed: null,
        nogo: "nogo",
        workflow: [],
      },
      jira: {
        baseUrl: "https://j.example",
        projectKey: "SHOP",
        boardId: "7",
        cloudId: "c-1",
        states: {
          selected: "Selected",
          inProgress: "In Arbeit",
          testing: "Testing",
          done: "Fertig",
        },
      },
      agents: [
        { key: "opus-5", label: "Claude · Opus 5", harness: "claudeCode", model: "claude-opus-5" },
      ],
      defaults: { agent: "opus-5", parallel: 2 },
      queueSupported: true,
    });
    expect(projects.find((x) => x.slug === "acme/other")).toMatchObject({
      labels: {
        queue: "Q",
        story: "story",
        grill: "to-grill",
        ready: "ready-for-agent",
        ciFailed: "ci-failed",
        nogo: null,
        workflow: ["release"],
      },
      jira: {
        cloudId: null,
        states: { selected: null, inProgress: null, testing: null, done: null },
      },
    });
    expect(projects.find((x) => x.root.endsWith("broken"))?.error).toContain("kein gültiges JSON");
    // the worktree is no project of its own
    expect(projects.filter((x) => x.slug === SLUG)).toHaveLength(1);
  });

  test("lul-workr mode and range per project, against the version installed now", async () => {
    const facts = async (lulWorkr: string | null) => {
      const { projects } = (await sandcastle({ op: "projects" }, { ...base, lulWorkr })) as {
        projects: Project[];
      };
      return Object.fromEntries(
        projects
          .filter((p) => p.slug)
          .map((p) => [p.slug, { ...p.lulWorkr, queueSupported: p.queueSupported }]),
      );
    };
    expect(await facts("1.1.0")).toEqual({
      "acme/bund": {
        required: "^1.1",
        configVersion: 1,
        mode: "bundle",
        satisfied: true,
        queueSupported: true,
      },
      "acme/other": {
        required: null,
        configVersion: null,
        mode: "forked",
        satisfied: null,
        queueSupported: false,
      },
      // no loop of its own and no range: the queue is measured on the default branch as before
      [SLUG]: {
        required: null,
        configVersion: null,
        mode: "none",
        satisfied: null,
        queueSupported: true,
      },
    });
    // the cache stays, the installed version is applied on every read
    expect((await facts("1.0.9"))["acme/bund"]).toMatchObject({
      satisfied: false,
      queueSupported: false,
    });
    expect((await facts("2.0.0"))["acme/bund"]).toMatchObject({
      satisfied: false,
      queueSupported: false,
    });
    expect((await facts(null))["acme/bund"]).toMatchObject({
      satisfied: false,
      queueSupported: false,
    });
    expect((await status()) as unknown).toMatchObject({ machine: { lulWorkr: "1.1.0" } });
    // a merged migration arrives with a pull, not with a rescan: the next read already sees the bundle
    const other = join(root, "code", "other");
    const cfg = readFileSync(join(other, ".lul-workr.json"), "utf8");
    rmSync(join(other, ".sandcastle", "main.mts"));
    writeFileSync(
      join(other, ".lul-workr.json"),
      JSON.stringify({ ...JSON.parse(cfg), lulWorkr: "^1.1", configVersion: 1 }),
    );
    try {
      expect((await facts("1.1.0"))["acme/other"]).toEqual({
        required: "^1.1",
        configVersion: 1,
        mode: "bundle",
        satisfied: true,
        queueSupported: true,
      });
    } finally {
      writeFileSync(join(other, ".lul-workr.json"), cfg);
      writeFileSync(join(other, ".sandcastle", "main.mts"), "// own loop\n");
    }
    expect((await facts("1.1.0"))["acme/other"]).toMatchObject({ mode: "forked", required: null });
  });

  test("a bundle project starts with the same skill line, but only within its range", async () => {
    const deps: Deps = { ...base, queuedIssues: async () => [4] };
    const req = { op: "preview", slug: "acme/bund", config: { agent: "opus-5.5", parallel: 1 } };
    expect(await sandcastle(req, deps)).toMatchObject({
      // bund has no hooks: the skill line settles the skill's question
      prompt:
        "/skill:lul-workr-run-sandcastle bund opus-5.5 1 warteschlange --kein-testserver --ohne-haken",
      queueMode: true,
      scope: null,
    });
    await expect(sandcastle(req, { ...deps, lulWorkr: "1.0.0" })).rejects.toThrow(
      "lul-workr 1.0.0 erfüllt den Bereich „^1.1“ von bund nicht",
    );
  });

  test("test server and commit hooks per project, measured from the files", async () => {
    const { projects } = (await sandcastle({ op: "projects" }, base)) as { projects: Project[] };
    const by = (slug: string) => projects.find((p) => p.slug === slug);
    expect(by(SLUG)).toMatchObject({ testServer: { ok: true, reason: null }, commitHooks: true });
    expect(by("acme/bund")).toMatchObject({
      testServer: {
        ok: false,
        reason:
          "bund hat keinen workr-Abschnitt mit Deploy-Skripten – /lul-workr-setup richtet ihn ein.",
      },
      commitHooks: false,
    });
    // the start refuses a test server the project can't put up, with the same reason
    const deps: Deps = { ...base, queuedIssues: async () => [4] };
    const config = { agent: "opus-5.5", parallel: 1, test: "instructions" };
    await expect(sandcastle({ op: "preview", slug: "acme/bund", config }, deps)).rejects.toThrow(
      "bund hat keinen workr-Abschnitt mit Deploy-Skripten",
    );
    // queue.json asking for a stack doesn't drop „no test server“ then
    const bund = projects.find((p) => p.slug === "acme/bund") as Project;
    mkdirSync(join(bund.gitCommonDir, "hollr-sandcastle"), { recursive: true });
    writeFileSync(
      join(bund.gitCommonDir, "hollr-sandcastle", "queue.json"),
      JSON.stringify({ version: 1, order: [4], tickets: { "4": { deploy: true } } }),
    );
    expect(
      await sandcastle(
        { op: "preview", slug: "acme/bund", config: { ...config, test: "none" } },
        deps,
      ),
    ).toMatchObject({ prompt: expect.stringContaining(" --kein-testserver --ohne-haken") });
    rmSync(join(bund.gitCommonDir, "hollr-sandcastle"), { recursive: true, force: true });
  });

  test("testServerOf: the workr keys of /lul-deploy-workr and its deploy script", () => {
    const dir = join(root, "code", "ts");
    mkdirSync(dir, { recursive: true });
    // ilims: only host and sshUser
    expect(testServerOf({ project: "ilims", workr: { host: "h", sshUser: "u" } }, dir)).toEqual({
      ok: false,
      reason:
        "ilims hat keinen workr-Abschnitt mit Deploy-Skripten (es fehlt workr.scriptsPath, workr.deploy, workr.list) – /lul-workr-setup richtet ihn ein.",
    });
    const workr = { host: "h", sshUser: "u", scriptsPath: "../elsewhere", deploy: "d", list: "l" };
    expect(testServerOf({ workr }, dir).reason).toBe(
      `workr.scriptsPath von ts zeigt ins Leere: ${join(root, "code", "elsewhere", "scripts", "workr-deploy.mjs")} fehlt – /lul-workr-setup richtet ihn ein.`,
    );
    mkdirSync(join(root, "code", "elsewhere", "scripts"), { recursive: true });
    writeFileSync(join(root, "code", "elsewhere", "scripts", "workr-deploy.mjs"), "\n");
    expect(testServerOf({ workr }, dir)).toEqual({ ok: true, reason: null });
  });

  test("commitHooksAt: active hooks at core.hooksPath, or what the skill's repair sets up", () => {
    expect(hooksPathIn('[core]\n\tbare = false\n[remote "origin"]\n\thooksPath = x\n')).toBeNull();
    expect(hooksPathIn("[core]\n\thooksPath = .husky/_ # husky\n")).toBe(".husky/_");
    expect(hooksPathIn('[Core]\n  HooksPath = "/abs/hooks"\n')).toBe("/abs/hooks");
    const dir = join(root, "code", "hooks");
    const gitDir = join(dir, ".git");
    mkdirSync(gitDir, { recursive: true });
    writeFileSync(join(gitDir, "config"), "[core]\n\tbare = false\n");
    expect(commitHooksAt(dir, gitDir)).toBe(false);
    // husky checked in, hooks not installed yet: `yarn husky` sets them up
    mkdirSync(join(dir, ".husky"));
    expect(commitHooksAt(dir, gitDir)).toBe(true);
    rmSync(join(dir, ".husky"), { recursive: true });
    // hooks of their own, absolute in the shared config (tendr's worktrees)
    const shared = join(root, "code", "shared-hooks");
    mkdirSync(shared, { recursive: true });
    writeFileSync(join(shared, "commit-msg"), "#!/bin/sh\n");
    writeFileSync(join(gitDir, "config"), `[core]\n\thooksPath = ${shared}\n`);
    expect(commitHooksAt(dir, gitDir)).toBe(true);
  });

  test("the search reaches five levels below home, but not into Library or node_modules", async () => {
    const plant = (...parts: string[]) => {
      const dir = join(root, ...parts);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, ".lul-workr.json"),
        JSON.stringify({ repo: { slug: `deep/${parts.at(-1)}` } }),
      );
      git(dir, "init", "-q");
    };
    plant("a", "b", "c", "five");
    plant("a", "b", "c", "d", "six");
    plant("Library", "cloud");
    plant("code", "app", "node_modules", "dep");
    plant("code", "Library", "lib");
    try {
      const { projects } = (await sandcastle({ op: "projects", refresh: true }, base)) as {
        projects: Project[];
      };
      expect(projects.map((p) => p.slug).filter((s) => s.startsWith("deep/"))).toEqual([
        "deep/five",
      ]);
    } finally {
      rmSync(join(root, "a"), { recursive: true, force: true });
      rmSync(join(root, "Library"), { recursive: true, force: true });
      rmSync(join(root, "code", "app"), { recursive: true, force: true });
      rmSync(join(root, "code", "Library"), { recursive: true, force: true });
      await sandcastle({ op: "projects", refresh: true }, base);
    }
  });
});

describe("status from logs", () => {
  test("an ended manual run: plan, merges, a failure with its reason, one without commits", async () => {
    const { runs, lock } = await status();
    expect(lock).toBeNull();
    const run = runs.find((r) => r.cwd === wt) as Run;
    expect(run).toMatchObject({
      slug: SLUG,
      project: "shop",
      branch: "feature/x",
      alive: false,
      status: "ended",
      source: "manual",
      pid: null,
    });
    const phase = Object.fromEntries(run.issues.map((i) => [i.n, i.phase]));
    // #99 was planned yesterday: outside the day window
    expect(phase).toEqual({ 11: "merged", 12: "merged", 13: "failed", 14: "no-commits" });
    expect(run.issues.find((i) => i.n === 13)?.reason).toBe("Error: vitest failed (3 tests)");
    expect(run.issues.find((i) => i.n === 11)?.title).toBe("Elf");
    expect(run.issues.find((i) => i.n === 13)?.logs.map((l) => l.role)).toEqual([
      "implementer",
      "reviewer",
    ]);
    expect(run.logs.map((l) => l.role).sort()).toEqual(["merger", "planner"]);
    expect(run.progress).toEqual({
      total: 4,
      merged: 2,
      failed: 2,
      active: 0,
      queued: 0,
      percent: 100,
    });
    expect(run.startedAt).toBe(at(50));
  });

  test("a running loop: process env gives the config, unmerged issues build or review", async () => {
    const proc: LoopProc = {
      pid: 4242,
      start: now - 55 * 60_000,
      args: "node tsx .sandcastle/main.mts",
      cwd: wt,
      env: { SANDCASTLE_AGENT: "opus-5", SANDCASTLE_MAX_PARALLEL: "2", SANDCASTLE_STORY_IDS: "7" },
    };
    const { runs } = await status({ procs: [proc], agents: [agent("w3:p1", wt, "blocked")] });
    const run = runs[0] as Run;
    expect(run).toMatchObject({
      cwd: wt,
      alive: true,
      pid: 4242,
      status: "waiting",
      pane: "w3:p1",
    });
    expect(run.config).toEqual({
      agent: "opus-5",
      agentLabel: "Claude · Opus 5",
      model: "claude-opus-5",
      parallel: 2,
      scope: "7",
      test: null,
      // started by hand: no lock says what its session runs on
      session: null,
    });
    const phase = Object.fromEntries(run.issues.map((i) => [i.n, i.phase]));
    expect(phase).toEqual({ 11: "merged", 12: "merged", 13: "reviewing", 14: "building" });
    expect(run.progress.percent).toBe(50);
  });

  test("a session still working in the folder after the loop: loop-ended", async () => {
    const { runs } = await status({ agents: [agent("w3:p1", wt)] });
    expect(runs.find((r) => r.cwd === wt)?.status).toBe("loop-ended");
  });
});

describe("log", () => {
  test("only logs the status lists", async () => {
    const path = join(wt, ".sandcastle", "logs", "sandcastle-issue-13-reviewer.log");
    const r = (await sandcastle({ op: "log", path }, base)) as { text: string; size: number };
    expect(r.text).toContain("vitest failed");
    const stray = join(
      logs(join(root, "elsewhere"), { "x-planner.log": "secret\n" }),
      "x-planner.log",
    );
    for (const p of [stray, "/etc/hosts", `${wt}/.sandcastle/logs/../../.git`])
      await expect(sandcastle({ op: "log", path: p }, base)).rejects.toThrow("keinem Lauf");
  });

  test("tail from a line start, follow from an offset, ANSI stripped, unfinished line held back", () => {
    const f = join(root, "t.log");
    writeFileSync(f, `${"a".repeat(1500)}\nzwei\n\u001b[31mdrei\u001b[0m\nvie`);
    const tail = readLogText(f, undefined, 1024);
    expect(tail.text).toBe("zwei\ndrei\n");
    expect(tail.offset).toBe(1501 + 5 + 14);
    appendFileSync(f, "r\nfünf\n");
    const more = readLogText(f, tail.offset);
    expect(more.text).toBe("vier\nfünf\n");
    expect(more.offset).toBe(more.size);
    expect(readLogText(f, more.offset).text).toBe("");
    // the file was rewritten: offset beyond its size reads the tail again
    writeFileSync(f, "neu\n");
    expect(readLogText(f, 9999)).toEqual({ text: "neu\n", offset: 4, size: 4 });
  });
});

describe("queue", () => {
  // what a queue file without Laufplan fields answers with
  const lane = { config: null, tracks: [] };
  test("order and ticket flags round-trip; video implies test note and deploy; other fields stay", async () => {
    const q = join(shop, ".git", "hollr-sandcastle", "queue.json");
    mkdirSync(join(shop, ".git", "hollr-sandcastle"), { recursive: true });
    writeFileSync(q, JSON.stringify({ version: 1, order: [3], future: "bleibt" }));
    const set = await sandcastle(
      {
        op: "queue-set",
        slug: SLUG,
        order: [5, 3, 5, -1, 2.5],
        tickets: { "5": { video: true }, "3": { deploy: true } },
      },
      base,
    );
    // a file from before revisions counts as 0: this write is the first
    expect(set).toEqual({
      rev: 1,
      order: [5, 3],
      tickets: {
        "5": { deploy: true, testnote: true, video: true },
        "3": { deploy: true, testnote: false, video: false },
      },
      ...lane,
    });
    await sandcastle({ op: "queue-set", slug: SLUG, tickets: { "3": null } }, base);
    expect(await sandcastle({ op: "queue", slug: SLUG }, base)).toEqual({
      rev: 2,
      order: [5, 3],
      tickets: { "5": { deploy: true, testnote: true, video: true } },
      ...lane,
    });
    expect(JSON.parse(readFileSync(q, "utf8")).future).toBe("bleibt");
    await expect(sandcastle({ op: "queue", slug: "acme/nope" }, base)).rejects.toThrow(
      "nicht ausgecheckt",
    );
    await expect(sandcastle({ op: "queue-set", slug: SLUG, order: "5" }, base)).rejects.toThrow(
      "order",
    );
  });

  test("queues: every checked-out project's queue in one answer, each as `queue` reads it; a broken project is left out", async () => {
    const { queues } = (await sandcastle({ op: "queues" }, base)) as {
      queues: Record<string, unknown>;
    };
    expect(queues[SLUG]).toEqual(await sandcastle({ op: "queue", slug: SLUG }, base));
    expect(queues["acme/other"]).toEqual({ rev: 0, order: [], tickets: {}, ...lane });
    expect(Object.keys(queues).sort()).toEqual(["acme/bund", "acme/other", SLUG].sort());
  });

  test("queue-add / queue-remove change only what they name; concurrent changes merge; a stale lock is broken", async () => {
    const dir = join(shop, ".git", "hollr-sandcastle");
    const q = join(dir, "queue.json");
    mkdirSync(dir, { recursive: true });
    const prior = existsSync(q) ? readFileSync(q, "utf8") : "{}";
    writeFileSync(
      q,
      JSON.stringify({
        version: 1,
        order: [5, 3],
        tickets: { "5": { deploy: true } },
        future: "bleibt",
      }),
    );
    const first = await sandcastle({ op: "queue-add", slug: SLUG, add: [3, 9, 7] }, base);
    expect(first).toEqual({
      rev: 1,
      order: [5, 3, 9, 7],
      tickets: { "5": { deploy: true, testnote: false, video: false } },
      ...lane,
    });
    // idempotent: nothing new, file untouched
    const before = readFileSync(q, "utf8");
    expect(await sandcastle({ op: "queue-add", slug: SLUG, add: [9, 5] }, base)).toEqual(first);
    expect(readFileSync(q, "utf8")).toBe(before);
    // boards changing the file at once go through separate gate processes: no change may be lost
    const src = join(import.meta.dir, "..", "src", "sandcastle.ts");
    const gitDir = JSON.stringify(join(shop, ".git"));
    const scripts = [
      ...[100, 200, 300].map(
        (start) =>
          `for (let i = 0; i < 15; i++) editQueueOrder(${gitDir}, { add: [${start} + i] });`,
      ),
      `editQueueOrder(${gitDir}, { remove: [3] }); editQueueOrder(${gitDir}, { remove: [9] });`,
    ];
    const procs = scripts.map((body) =>
      Bun.spawn(
        [
          process.execPath,
          "-e",
          // a separate process on purpose: the lock must hold across processes, so the module loads there
          `const { editQueueOrder } = await import(${JSON.stringify(src)}); ${body}`,
        ],
        { stdout: "ignore", stderr: "inherit" },
      ),
    );
    for (const p of procs) expect(await p.exited).toBe(0);
    const { order } = readQueue(join(shop, ".git"));
    expect(order.slice(0, 2)).toEqual([5, 7]);
    expect(order.length).toBe(2 + 45);
    expect(JSON.parse(readFileSync(q, "utf8")).future).toBe("bleibt");
    // remove ignores what isn't there; the flags of a removed ticket stay, as with queue-set
    expect(await sandcastle({ op: "queue-remove", slug: SLUG, remove: [5, 999] }, base)).toEqual({
      // every change of the 45 adds and 2 removes counted under the lock, across processes
      rev: 49,
      order: order.slice(1),
      tickets: { "5": { deploy: true, testnote: false, video: false } },
      ...lane,
    });
    // a lock left by a killed process (older than 10 s) does not block forever
    const lock = join(dir, "queue.lock");
    mkdirSync(lock);
    utimesSync(lock, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
    await sandcastle({ op: "queue-add", slug: SLUG, add: [13] }, base);
    expect(readQueue(join(shop, ".git")).order).toContain(13);
    expect(existsSync(lock)).toBe(false);
    await expect(sandcastle({ op: "queue-add", slug: SLUG, add: [1, -2] }, base)).rejects.toThrow(
      "add",
    );
    await expect(sandcastle({ op: "queue-add", slug: SLUG, add: "4" }, base)).rejects.toThrow(
      "add",
    );
    await expect(sandcastle({ op: "queue-remove", slug: SLUG }, base)).rejects.toThrow("remove");
    // later tests start from the queue the round-trip test left
    writeFileSync(q, prior);
  });

  test("tracks round-trip: numbers unique across the file, halt/ran kept unless given, v1 fields go; validation", async () => {
    const q = join(shop, ".git", "hollr-sandcastle", "queue.json");
    const prior = existsSync(q) ? readFileSync(q, "utf8") : "{}";
    mkdirSync(join(shop, ".git", "hollr-sandcastle"), { recursive: true });
    const ran = { at: "2026-01-01T00:00:00.000Z", order: [7], pane: "w1:p1" };
    const halt = { reason: "#7 fehlgeschlagen", at: "2026-01-01T00:00:00.000Z" };
    writeFileSync(
      q,
      JSON.stringify({
        version: 1,
        order: [5, 3],
        future: "bleibt",
        next: [[1]],
        auto: true,
        tracks: [{ id: "1", segments: [[7]], auto: true, halt, ran }],
      }),
    );
    const set = await sandcastle(
      {
        op: "queue-set",
        slug: SLUG,
        tracks: [
          { id: "1", segments: [[7, 7, -1], [], [8]], auto: true },
          { id: "2", segments: [[8, 9]], auto: false, halt: { reason: "Gestoppt" } },
        ],
        config: { agent: "opus-5", parallel: 3 },
      },
      base,
    );
    expect(set).toEqual({
      rev: 1,
      // legacy order: the Laufplan never touches it
      order: [5, 3],
      tickets: {},
      config: {
        agent: "opus-5",
        provider: null,
        model: null,
        parallel: 3,
        test: "none",
        split: "batch",
        branch: null,
      },
      tracks: [
        { id: "1", segments: [[7], [8]], auto: true, halt, ran },
        {
          id: "2",
          segments: [[9]],
          auto: false,
          halt: { reason: "Gestoppt", at: expect.any(String) },
          ran: null,
        },
      ],
    });
    const file = JSON.parse(readFileSync(q, "utf8"));
    expect(file.future).toBe("bleibt");
    expect([file.next, file.auto]).toEqual([undefined, undefined]);
    // the list is replaced: track 1 goes, halt: null clears
    const moved = await sandcastle(
      { op: "queue-set", slug: SLUG, tracks: [{ id: "2", segments: [[9]], halt: null }] },
      base,
    );
    expect(moved).toMatchObject({
      tracks: [{ id: "2", segments: [[9]], auto: false, halt: null, ran: null }],
    });
    expect(await sandcastle({ op: "queue", slug: SLUG }, base)).toEqual(moved);
    const refused: [Record<string, unknown>, string][] = [
      [{ tracks: "1" }, "tracks"],
      [{ tracks: [{ id: "", segments: [] }] }, "Spur-Kennung"],
      [{ tracks: [{ id: "a/b", segments: [] }] }, "Spur-Kennung"],
      [
        {
          tracks: [
            { id: "1", segments: [] },
            { id: "1", segments: [] },
          ],
        },
        "doppelt",
      ],
      [{ tracks: [{ id: "1", segments: [1, 2] }] }, "segments"],
      [{ tracks: [{ id: "1", segments: [], auto: "ja" }] }, "auto"],
      [{ tracks: [{ id: "1", segments: [], halt: {} }] }, "halt"],
      [{ config: "opus-5" }, "config"],
      [{ config: { agent: "nope", parallel: 1 } }, "Unbekannter Agent"],
    ];
    for (const [patch, message] of refused)
      await expect(
        sandcastle({ op: "queue-set", slug: SLUG, ...patch } as SandcastleRequest, base),
      ).rejects.toThrow(message);
    // nothing of a refused write landed
    expect(await sandcastle({ op: "queue", slug: SLUG }, base)).toEqual(moved);
    writeFileSync(q, prior);
  });

  test("rev: every kind of write bumps it, a write that changes nothing does not; a queue-set from an older rev is refused and writes nothing, one without rev writes", async () => {
    const git = join(shop, ".git");
    const q = join(git, "hollr-sandcastle", "queue.json");
    const prior = existsSync(q) ? readFileSync(q, "utf8") : "{}";
    mkdirSync(join(git, "hollr-sandcastle"), { recursive: true });
    writeFileSync(
      q,
      JSON.stringify({ version: 1, tracks: [{ id: "1", segments: [[4]], auto: false }] }),
    );
    const set = (patch: Partial<SandcastleRequest>) =>
      sandcastle({ op: "queue-set", slug: SLUG, ...patch }, base) as Promise<QueueState>;
    const edit = (patch: Partial<SandcastleRequest>) =>
      sandcastle({ slug: SLUG, ...patch }, base) as Promise<QueueState>;
    expect(readQueue(git).rev).toBe(0);
    expect(
      (await set({ tracks: [{ id: "1", segments: [[4], [6]], auto: false }], rev: 0 })).rev,
    ).toBe(1);
    // a board that still shows rev 0
    const file = readFileSync(q, "utf8");
    await expect(
      set({ tracks: [{ id: "1", segments: [[6]], auto: true }], rev: 0 }),
    ).rejects.toThrow(STALE_QUEUE);
    expect(readFileSync(q, "utf8")).toBe(file);
    // an older board sends none: written as it is
    expect((await set({ tickets: { "6": { deploy: true } } })).rev).toBe(2);
    expect((await edit({ op: "queue-add", add: [7] })).rev).toBe(3);
    expect((await edit({ op: "queue-add", add: [7] })).rev).toBe(3);
    expect((await edit({ op: "queue-remove", remove: [7] })).rev).toBe(4);
    // the cleanup's story step: the track and the flags, one write each
    releaseTrackStory(git, SLUG, "1", "none", [6]);
    expect(readQueue(git)).toMatchObject({ rev: 6, tickets: {}, tracks: [{ segments: [[4]] }] });
    expect(JSON.parse(readFileSync(q, "utf8")).rev).toBe(6);
    await expect(set({ config: null, rev: -1 })).rejects.toThrow("rev");
    await expect(set({ config: null, rev: "6" })).rejects.toThrow("rev");
    writeFileSync(q, prior);
  });

  test("autopilot candidates: tracks with auto and a segment, in file order", () => {
    expect(
      autopilotTracks([
        {
          slug: "a/x",
          queue: {
            tracks: [
              { id: "1", segments: [[1]], auto: false },
              { id: "2", segments: [[], [-1]], auto: true },
              { id: "3", segments: [[4]], auto: true },
              { id: "4", segments: [[5]], auto: "true" },
            ],
          },
        },
        { slug: "a/y", queue: { order: [6], auto: true } },
        { slug: "a/z", queue: { tracks: [{ id: "1", segments: [[7]], auto: true }] } },
      ]),
    ).toEqual([
      { slug: "a/x", id: "3" },
      { slug: "a/z", id: "1" },
    ]);
  });

  test("test choice: the stronger of the machine's and the tickets' flags", () => {
    const f = (deploy: boolean, testnote: boolean, video: boolean) => ({ deploy, testnote, video });
    expect(testChoice("none", [undefined, f(true, false, false)])).toBe("note");
    expect(testChoice("note", [f(true, true, false)])).toBe("instructions");
    expect(testChoice("instructions", [f(true, false, false)])).toBe("instructions");
    expect(testChoice("note", [f(true, true, true)])).toBe("video");
    expect(testChoice("video", [f(true, false, false)])).toBe("video");
    expect(testChoice("none", [])).toBe("none");
  });

  test("effective order: stored order of queued issues, then new ones ascending", () => {
    expect(effectiveOrder([5, 9, 1], [8, 1, 3, 5])).toEqual([5, 1, 3, 8]);
    expect(effectiveOrder([5, 3], [3, 5, 7])).toEqual([5, 3, 7]);
  });
});

describe("start / release (queue mode via events)", () => {
  const pane = "w9:p1";
  const events = join(shop, ".git", "hollr-sandcastle", "events.jsonl");
  const deps: Deps = {
    ...base,
    agents: [agent(pane, shop)],
    queuedIssues: async () => [3, 5, 8],
    startSession: async () => pane,
  };

  test("starts once per machine, then tracks the loop through events.jsonl, release frees the lock", async () => {
    await expect(
      sandcastle({ op: "start", slug: SLUG, config: { agent: "opus-5.5", parallel: 1 } }, deps),
    ).rejects.toThrow("Unbekannter Agent");
    // the preview answers with exactly the line the start sends, without starting or writing anything
    const queueBefore = await sandcastle({ op: "queue", slug: SLUG }, deps);
    const preview = (await sandcastle(
      { op: "preview", slug: SLUG, config: { agent: "opus-5", parallel: 2, test: "none" } },
      { ...deps, startSession: async () => Promise.reject(new Error("must not start")) },
    )) as {
      prompt: string;
      queueMode: boolean;
      order: number[];
      scope: number[] | null;
      session: unknown;
      agents: unknown;
    };
    expect(preview).toEqual({
      // ticket 5 asks for the test stack: no --kein-testserver in queue mode
      prompt: "/skill:lul-workr-run-sandcastle shop opus-5 2 warteschlange",
      queueMode: true,
      order: [5, 3, 8],
      scope: null,
      // nothing chosen and nothing set on this machine: omp's defaults
      session: {},
      agents: { agent: "opus-5", provider: null, model: null, thinking: null },
    });
    const front = (await sandcastle(
      { op: "preview", slug: SLUG, config: { agent: "opus-5", parallel: 1 }, tickets: [8] },
      deps,
    )) as { order: number[] };
    expect(front.order).toEqual([8, 5, 3]);
    expect(await sandcastle({ op: "queue", slug: SLUG }, deps)).toEqual(queueBefore);
    expect((await status({ agents: deps.agents })).lock).toBeNull();
    let prompt = "";
    const started = (await sandcastle(
      { op: "start", slug: SLUG, config: { agent: "opus-5", parallel: 2, test: "none" } },
      {
        ...deps,
        startSession: async (cwd, label, text) => {
          // named after the queue's tickets in run order
          expect([cwd, label]).toEqual([shop, "Sandcastle shop · #5 #3 #8"]);
          prompt = text;
          return pane;
        },
      },
    )) as { lock: { slug: string; config: { test: string; split: string } }; pane: string };
    expect(started.pane).toBe(pane);
    expect(started.lock.config).toMatchObject({ test: "none", split: "batch" });
    expect(prompt).toBe(preview.prompt);
    await expect(
      sandcastle({ op: "start", slug: SLUG, config: { agent: "opus-5", parallel: 1 } }, deps),
    ).rejects.toThrow("läuft schon ein Lauf (shop)");

    // before the loop starts: the run sits in the project root, the board's queue waiting
    let st = await status({ agents: deps.agents });
    expect(st.lock?.pane).toBe(pane);
    let run = st.runs.find((r) => r.source === "hollr") as Run;
    expect(run).toMatchObject({ cwd: shop, status: "running", pane });
    expect(run.issues.map((i) => [i.n, i.phase])).toEqual([
      [5, "queued"],
      [3, "queued"],
    ]);

    const t = new Date(Date.now() + 1000).toISOString();
    const ev = (e: Record<string, unknown>) =>
      appendFileSync(events, `${JSON.stringify({ at: t, ...e })}\n`);
    ev({ t: "loop-start", cwd: wt, branch: "feature/x", agent: "x", parallel: 2 });
    ev({ t: "picked", iteration: 1, issues: [{ id: 5, title: "Fünf" }] });
    ev({ t: "merged", issues: [5] });
    ev({ t: "loop-end", reason: "empty" });
    st = await status({ agents: deps.agents });
    expect(st.lock?.cwd).toBe(wt);
    run = st.runs.find((r) => r.source === "hollr") as Run;
    expect(run).toMatchObject({ cwd: wt, status: "loop-ended", pane });
    expect(run.issues.map((i) => [i.n, i.phase, i.title])).toEqual([
      [3, "queued", null],
      [5, "merged", "Fünf"],
    ]);
    expect(run.issues.find((i) => i.n === 5)?.flags).toEqual({
      deploy: true,
      testnote: true,
      video: true,
    });

    expect(await sandcastle({ op: "release" }, deps)).toEqual({ lock: null });
    expect((await status({ agents: deps.agents })).lock).toBeNull();
  });

  test("a closed session ends the lock", async () => {
    await sandcastle({ op: "start", slug: SLUG, config: { agent: "opus-5", parallel: 1 } }, deps);
    expect((await status({ agents: [] })).lock).toBeNull();
  });

  test("checks: empty queue", async () => {
    await expect(
      sandcastle(
        { op: "start", slug: SLUG, config: { agent: "opus-5", parallel: 1 } },
        { ...deps, queuedIssues: async () => [] },
      ),
    ).rejects.toThrow("Warteschlange ist leer");
  });

  test("preview for a loop without queue mode: the queued tickets as stories, batch or single", async () => {
    // origin/main without .sandcastle/queue.mts: the loop doesn't know the queue
    const empty = Bun.spawnSync(
      [
        "git",
        "-c",
        "user.email=t@t",
        "-c",
        "user.name=t",
        "commit-tree",
        "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
        "-m",
        "old",
      ],
      { cwd: shop },
    );
    git(shop, "update-ref", "refs/remotes/origin/main", empty.stdout.toString().trim());
    try {
      const parents = new Map<number, number | null>([
        [3, 30],
        [5, null],
        [8, 30],
      ]);
      const fixed: Deps = { ...deps, issueParents: async () => parents };
      const preview = async (config: Record<string, unknown>, tickets?: number[]) =>
        (await sandcastle({ op: "preview", slug: SLUG, config, tickets }, fixed)) as {
          prompt: string;
          queueMode: boolean;
          order: number[];
          scope: number[] | null;
        };
      // never the issue number where the story goes: #3 and #8 are children of story 30
      expect(await preview({ agent: "opus-5", parallel: 1, test: "note" }, [8])).toMatchObject({
        prompt: "/skill:lul-workr-run-sandcastle shop opus-5 1 30,5 --batch --no-testnote",
        queueMode: false,
        order: [8, 5, 3],
        scope: [30, 5],
      });
      expect((await preview({ agent: "opus-5", parallel: 1, split: "single" })).prompt).toBe(
        "/skill:lul-workr-run-sandcastle shop opus-5 1 5,30 --einzeln --kein-testserver",
      );
    } finally {
      git(shop, "update-ref", "refs/remotes/origin/main", "HEAD");
    }
  });

  test("explicit tickets go to the front of the queue; stop sends Ctrl-C and frees the lock", async () => {
    const sent: [string, string[]][] = [];
    await sandcastle(
      { op: "start", slug: SLUG, config: { agent: "opus-5", parallel: 1 }, tickets: [8, 3] },
      deps,
    );
    expect(
      (await sandcastle({ op: "queue", slug: SLUG }, deps)) as { order: number[] },
    ).toMatchObject({
      order: [8, 3, 5],
    });
    expect(
      await sandcastle(
        { op: "stop" },
        { ...deps, sendKeys: async (p, k) => void sent.push([p, k]) },
      ),
    ).toEqual({ lock: null });
    expect(sent).toEqual([[pane, ["ctrl+c"]]]);
    expect((await status({ agents: deps.agents })).lock).toBeNull();
    await expect(sandcastle({ op: "stop" }, deps)).rejects.toThrow("kein Lauf");
    await expect(
      sandcastle(
        { op: "start", slug: SLUG, config: { agent: "opus-5", parallel: 1 }, tickets: [1, "x"] },
        deps,
      ),
    ).rejects.toThrow("tickets muss");
  });
});

describe("tracks (Spuren)", () => {
  const dir = join(shop, ".git", "hollr-sandcastle");
  const q = join(dir, "queue.json");
  const flowDir = join(shop, ".git", "lul-workr", "flows");
  const wtA = join(root, ".herdr", "worktrees", "shop", "spur-a");
  const wtB = join(root, ".herdr", "worktrees", "shop", "spur-b");
  const panes = ["w8:p1", "w8:p2", "w8:p3", "w8:p4", "w8:p5", "w8:p6"];
  const started: { label: string; prompt: string; pane: string }[] = [];
  const asked: number[][] = [];
  const sent: [string, string[]][] = [];
  const closed: string[] = [];
  let prior = "";
  const deps: Deps = {
    ...base,
    agents: panes.map((p) => agent(p, shop)),
    // a track never looks at the queue label: whatever carries it stays where it is
    queuedIssues: async () => Promise.reject(new Error("must not ask for the queue label")),
    closedIssues: async () => new Set(),
    issueParents: async (_p, numbers) => {
      asked.push(numbers);
      return new Map(numbers.map((n) => [n, n === 3 || n === 5 ? 30 : null]));
    },
    startSession: async (_cwd, label, prompt) => {
      const pane = panes[started.length] ?? "w8:p9";
      started.push({ label, prompt, pane });
      return pane;
    },
    sendKeys: async (p, k) => void sent.push([p, k]),
    closeSession: async (p) => void closed.push(p),
  };
  const advance = async (track: string, extra: Partial<SandcastleRequest> = {}) =>
    (await sandcastle({ op: "advance", slug: SLUG, track, ...extra }, deps)) as {
      started: boolean;
      pane?: string;
      reason?: string;
    };
  const tracks = () => readQueue(join(shop, ".git")).tracks;
  const trackStatus = async () =>
    (
      (await sandcastle({ op: "status" }, deps)) as {
        tracks: { id: string; lock: { order: number[]; endReason: string | null } }[];
      }
    ).tracks;
  let seq = 0;
  const flow = (name: string, type: string, data: Record<string, unknown>) =>
    appendFileSync(
      join(flowDir, `batch-${name}.ndjson`),
      `${JSON.stringify({ v: 1, seq: ++seq, ts: new Date().toISOString(), project: "shop", flow: { kind: "batch", id: name }, type, data })}\n`,
    );

  beforeAll(() => {
    mkdirSync(dir, { recursive: true });
    mkdirSync(flowDir, { recursive: true });
    // the runs' sessions sit in spaces Hollr opened for them (herdr.ts newChat records it)
    recordOrigin("w8", "sandcastle");
    prior = existsSync(q) ? readFileSync(q, "utf8") : "";
    git(shop, "worktree", "add", "-q", "-b", "spur-a", wtA);
    git(shop, "worktree", "add", "-q", "-b", "spur-b", wtB);
    writeFileSync(
      q,
      JSON.stringify({
        version: 1,
        // the legacy queue and a ticket flag: #77 is in no track
        order: [77],
        tickets: { "5": { deploy: true } },
        tracks: [
          { id: "1", segments: [[3, 5], [8]], auto: true },
          { id: "2", segments: [[11]], auto: false },
        ],
      }),
    );
  });
  afterAll(() => {
    writeFileSync(q, prior);
    rmSync(flowDir, { recursive: true, force: true });
    rmSync(join(root, "state", "sandcastle", "tracks"), { recursive: true, force: true });
    git(shop, "worktree", "remove", "--force", wtA);
    git(shop, "worktree", "remove", "--force", wtB);
  });

  test("two tracks of one project run at once, each with a fixed scope of its segment only", async () => {
    expect(await advance("1")).toEqual({ started: true, pane: "w8:p1" });
    // #3 and #5 are children of story 30; #5 asks for the test server (deploy), so the run puts one up, without a test note
    expect(started[0]).toEqual({
      label: "Sandcastle shop · #30",
      prompt: "/skill:lul-workr-run-sandcastle shop opus-5 2 30 --no-testnote",
      pane: "w8:p1",
    });
    expect(asked).toEqual([[3, 5]]);
    expect(await advance("1")).toEqual({ started: false, reason: "busy" });
    // the other track of the same project is not held up by it
    expect(await advance("2")).toEqual({ started: true, pane: "w8:p2" });
    expect(started[1]?.label).toBe("Sandcastle shop · #11");
    expect(started[1]?.prompt).toBe(
      "/skill:lul-workr-run-sandcastle shop opus-5 2 11 --kein-testserver",
    );
    expect((await trackStatus()).map((t) => [t.id, t.lock.order, t.lock.endReason]).sort()).toEqual(
      [
        ["1", [3, 5], null],
        ["2", [11], null],
      ],
    );
    // a track's session sits idle once its turn ended (an interrupt, a cancelled question): after its first
    // minute the run waits for you instead of running. Both tracks run in the main checkout, which shows one of
    // them (whichever lock the folder lists first): both sessions are in the same state here.
    const sessions = new Set(["w8:p1", "w8:p2"]);
    const runOf = async (state: string, after: number) =>
      (
        (await sandcastle(
          { op: "status" },
          {
            ...deps,
            now: Date.now() + after,
            agents: panes.map((p) => agent(p, shop, sessions.has(p) ? state : "working")),
          },
        )) as { runs: { pane: string | null; status: string }[] }
      ).runs.find((r) => !!r.pane && sessions.has(r.pane))?.status;
    expect(await runOf("done", 120_000)).toBe("waiting");
    expect(await runOf("idle", 120_000)).toBe("waiting");
    expect(await runOf("done", 10_000)).toBe("running");
    expect(await runOf("working", 120_000)).toBe("running");
    // the legacy machine lock is not taken; #77 (queue label, in no track) reached nothing
    expect((await status({ agents: deps.agents })).lock).toBeNull();
    const queue = readQueue(join(shop, ".git"));
    expect(queue.order).toEqual([77]);
    expect(queue.tracks.map((t) => [t.id, t.segments, t.ran?.order, t.ran?.pane])).toEqual([
      ["1", [[3, 5], [8]], [3, 5], "w8:p1"],
      ["2", [[11]], [11], "w8:p2"],
    ]);
    expect(JSON.stringify(started)).not.toContain("77");
  });

  test("each track ends with the flow of its own segment, not with an overlapping one", async () => {
    flow("spur-a", "flow.started", { kind: "batch", branch: "spur-a", worktree: wtA });
    flow("spur-a", "plan.ready", {
      assignments: [
        { id: 3, title: "Drei" },
        { id: 5, title: "Fünf" },
      ],
    });
    // track 2's run started later and is through first
    flow("spur-b", "flow.started", { kind: "batch", branch: "spur-b", worktree: wtB });
    flow("spur-b", "plan.ready", { assignments: [{ id: 11, title: "Elf" }] });
    flow("spur-b", "assignment.merged", { assignment: 11 });
    flow("spur-b", "flow.ended", { outcome: "ok" });
    const st = (await sandcastle({ op: "status" }, deps)) as {
      runs: Run[];
      tracks: { id: string; lock: { endReason: string | null; cwd: string | null } }[];
    };
    expect(st.tracks.map((t) => [t.id, t.lock.endReason, t.lock.cwd]).sort()).toEqual([
      ["1", null, wtA],
      ["2", "fertig", wtB],
    ]);
    expect(st.runs.find((r) => r.cwd === wtA)).toMatchObject({
      track: { slug: SLUG, id: "1" },
      status: "running",
    });
    expect(st.runs.find((r) => r.cwd === wtB)?.track).toEqual({ slug: SLUG, id: "2" });
    // the session's model comes from the track's lock (no model listed here: omp's own default)
    expect(st.runs.find((r) => r.cwd === wtA)?.config.session).toEqual({
      model: null,
      level: null,
    });
    // the loop process starts minutes after the board's lock (the session sets up the worktree first): the run
    // still belongs to the track's session
    const loop: LoopProc = {
      pid: 4343,
      start: Date.now() + 4 * 60_000,
      args: "node tsx .sandcastle/main.mts",
      cwd: wtA,
      env: { SANDCASTLE_AGENT: "opus-5" },
    };
    const live = (await sandcastle({ op: "status" }, { ...deps, procs: [loop] })) as {
      runs: Run[];
    };
    expect(live.runs.find((r) => r.cwd === wtA)).toMatchObject({
      pane: "w8:p1",
      track: { slug: SLUG, id: "1" },
    });
    flow("spur-a", "assignment.merged", { assignment: 3 });
    flow("spur-a", "assignment.failed", {
      assignment: 5,
      kind: "checks_red",
      message: "tests rot\nmehr",
    });
    flow("spur-a", "flow.ended", { outcome: "aborted" });
    expect((await trackStatus()).find((t) => t.id === "1")?.lock.endReason).toBe("abgebrochen");
  });

  test("a failed run halts the track; force starts the undone issues again", async () => {
    expect(await advance("1")).toEqual({
      started: false,
      reason: "#5 fehlgeschlagen: tests rot",
    });
    expect(tracks()[0]).toMatchObject({
      auto: false,
      halt: { reason: "#5 fehlgeschlagen: tests rot" },
    });
    expect(started.length).toBe(2);
    expect(await advance("1", { force: true })).toEqual({ started: true, pane: "w8:p3" });
    expect(asked.at(-1)).toEqual([5]);
    // #3 is merged: it left the segment
    expect(tracks()[0]).toMatchObject({ segments: [[5], [8]], halt: null, ran: { order: [5] } });
  });

  test("a merged segment leaves the track and the next one starts; a done track is empty", async () => {
    flow("spur-a2", "flow.started", { kind: "batch", branch: "spur-a", worktree: wtA });
    flow("spur-a2", "plan.ready", { assignments: [{ id: 5, title: "Fünf" }] });
    flow("spur-a2", "assignment.merged", { assignment: 5 });
    flow("spur-a2", "flow.ended", { outcome: "ok" });
    expect(await advance("1")).toEqual({ started: true, pane: "w8:p4" });
    expect(started.at(-1)?.label).toBe("Sandcastle shop · #8");
    expect(tracks()[0]?.segments).toEqual([[8]]);
    // track 2's run merged #11: nothing left
    expect(await advance("2")).toEqual({ started: false, reason: "leer" });
    expect(tracks()[1]?.segments).toEqual([]);
    await expect(advance("9")).rejects.toThrow("Spur 9");
  });

  test("track-stop: Ctrl-C into the track's session, its lock ends", async () => {
    expect(await sandcastle({ op: "track-stop", slug: SLUG, track: "1" }, deps)).toMatchObject({
      lock: { endReason: "gestoppt", order: [8] },
    });
    expect(sent).toEqual([["w8:p4", ["ctrl+c"]]]);
    await expect(sandcastle({ op: "track-stop", slug: SLUG, track: "1" }, deps)).rejects.toThrow(
      "kein Lauf",
    );
  });

  test("a restart closes the previous run's session once it sits idle or blocked, never a working one", async () => {
    // the stopped run's session still waits on an error (a used-up model): the new start takes its place
    const blocked: Deps = {
      ...deps,
      agents: panes.map((p) => agent(p, shop, p === "w8:p4" ? "blocked" : "working")),
    };
    const restart = await sandcastle(
      { op: "advance", slug: SLUG, track: "1", force: true },
      blocked,
    );
    expect(restart).toEqual({ started: true, pane: "w8:p5" });
    expect(closed).toEqual(["w8:p4"]);
    // a session that still works is left alone
    await sandcastle({ op: "track-stop", slug: SLUG, track: "1" }, deps);
    expect(await advance("1", { force: true })).toEqual({ started: true, pane: "w8:p6" });
    expect(closed).toEqual(["w8:p4"]);
    await sandcastle({ op: "track-stop", slug: SLUG, track: "1" }, deps);
    // the panes are the later tests' again
    started.length -= 2;
  });

  test("autopilot: at most one start per step, only tracks with auto", async () => {
    writeFileSync(
      q,
      JSON.stringify({
        version: 1,
        tracks: [
          { id: "4", segments: [[20]], auto: true },
          { id: "5", segments: [[21]], auto: true },
          { id: "6", segments: [[22]], auto: false },
        ],
      }),
    );
    expect(await autopilot(deps)).toEqual([
      { slug: SLUG, track: "4", result: { started: true, pane: "w8:p5" } },
    ]);
    const second = await autopilot(deps);
    expect(second.map((x) => [x.track, x.result])).toEqual([
      ["4", { started: false, reason: "busy" }],
      ["5", { started: true, pane: "w8:p6" }],
    ]);
    expect(started.slice(-2).map((s) => s.label)).toEqual([
      "Sandcastle shop · #20",
      "Sandcastle shop · #21",
    ]);
  });

  test("a run the machine's restart cut off ends as „unterbrochen“ once its flow is quiet and its session idle", async () => {
    writeFileSync(
      q,
      JSON.stringify({ version: 1, tracks: [{ id: "7", segments: [[40, 41]], auto: false }] }),
    );
    const pane = "w8:p7";
    const busy = { ...deps, agents: [agent(pane, shop)], startSession: async () => pane };
    const run = (d: Deps) =>
      sandcastle({ op: "advance", slug: SLUG, track: "7" }, d) as Promise<{
        started: boolean;
        reason?: string;
      }>;
    expect(await run(busy)).toMatchObject({ started: true });
    flow("spur-stall", "flow.started", { kind: "batch", branch: "spur-a", worktree: wtA });
    flow("spur-stall", "plan.ready", { assignments: [{ id: 40, title: "Vierzig" }] });
    flow("spur-stall", "pass.started", { pid: 999_999_999, host: "elsewhere" });
    flow("spur-stall", "pass.ended", { reason: "aborted" });
    // herdr brought the session back after the restart: it is there, idle
    const idle = { ...busy, agents: [agent(pane, shop, "idle")] };
    const lockOf = async (d: Deps) =>
      (
        (await sandcastle({ op: "status" }, d)) as {
          tracks: { id: string; lock: { endReason: string | null } }[];
        }
      ).tracks.find((t) => t.id === "7")?.lock.endReason;
    // within two hours of its last event a quiet flow still counts as going
    expect(await lockOf(idle)).toBeNull();
    const later = Date.now() + 3 * 3600_000;
    // a session still working, or a loop process in the run's folder, keeps it
    expect(await lockOf({ ...busy, now: later })).toBeNull();
    expect(
      await lockOf({
        ...idle,
        now: later,
        procs: [{ pid: 1, start: 0, args: "main.mts", cwd: wtA, env: {} }],
      }),
    ).toBeNull();
    expect(await lockOf({ ...idle, now: later })).toBe("unterbrochen");
    // the track halts with why; „Fortsetzen“ (force) starts the undone issues again
    expect(await run(idle)).toEqual({ started: false, reason: "Unterbrochen – offen: #40 #41" });
    expect(
      await sandcastle(
        { op: "advance", slug: SLUG, track: "7", force: true },
        { ...idle, startSession: async () => "w8:p8" },
      ),
    ).toEqual({ started: true, pane: "w8:p8" });
  });

  test("a pane herdr gave to another space is not the run's any more: stop and restart leave it alone", async () => {
    writeFileSync(
      q,
      JSON.stringify({ version: 1, tracks: [{ id: "9", segments: [[50]], auto: false }] }),
    );
    // w7 carries no sandcastle mark: the run's space went and herdr gave its id to someone's own space
    const reused: Deps = {
      ...deps,
      agents: [agent("w7:p1", shop, "idle")],
      startSession: async () => "w7:p1",
    };
    const before = { sent: sent.length, closed: closed.length };
    expect(await sandcastle({ op: "advance", slug: SLUG, track: "9" }, reused)).toEqual({
      started: true,
      pane: "w7:p1",
    });
    expect(await sandcastle({ op: "track-stop", slug: SLUG, track: "9" }, reused)).toMatchObject({
      lock: { endReason: "gestoppt" },
    });
    expect(sent.length).toBe(before.sent);
    expect(
      await sandcastle(
        { op: "advance", slug: SLUG, track: "9", force: true },
        { ...reused, startSession: async () => "w8:p9" },
      ),
    ).toEqual({ started: true, pane: "w8:p9" });
    expect(closed.length).toBe(before.closed);
  });

  test("rev: an advance that drops a done segment bumps it, and the board's write from before is refused", async () => {
    writeFileSync(
      q,
      JSON.stringify({ version: 1, tracks: [{ id: "10", segments: [[60]], auto: false }] }),
    );
    const board = (await sandcastle(
      {
        op: "queue-set",
        slug: SLUG,
        tracks: [{ id: "10", segments: [[60], [61]], auto: false }],
        rev: 0,
      },
      deps,
    )) as QueueState;
    expect(board.rev).toBe(1);
    // #60 is done: it leaves the track, #61 starts
    const done: Deps = {
      ...deps,
      closedIssues: async () => new Set([60]),
      startSession: async () => "w8:p10",
    };
    expect(await sandcastle({ op: "advance", slug: SLUG, track: "10" }, done)).toEqual({
      started: true,
      pane: "w8:p10",
    });
    const after = readQueue(join(shop, ".git"));
    expect(after.rev).toBe(3);
    expect(after.tracks[0]?.segments).toEqual([[61]]);
    // the board still showing #60 would put it back for a second run
    await expect(
      sandcastle(
        {
          op: "queue-set",
          slug: SLUG,
          tracks: [{ id: "10", segments: [[60], [61]], auto: true }],
          rev: 1,
        },
        deps,
      ),
    ).rejects.toThrow(STALE_QUEUE);
    expect(readQueue(join(shop, ".git"))).toEqual(after);
    await sandcastle({ op: "track-stop", slug: SLUG, track: "10" }, deps);
  });
});

describe("batch flows (Ablauf-Log v1)", () => {
  // examples of skippr's contract (protocol/examples), copied unchanged
  const fixture = (name: string) =>
    readFileSync(join(import.meta.dir, "fixtures", "flows", `${name}.ndjson`), "utf8")
      .split("\n")
      .filter(Boolean);
  const ready = fixture("batch-ready-for-acceptance");
  const waiting = fixture("batch-waiting-for-skipper");

  test("a batch ready for acceptance: every stage ok, both assignments merged, PR from the pr stage", () => {
    const f = foldFlow(ready.join("\n"));
    expect(f).toMatchObject({
      kind: "batch",
      id: "skip-12-2026-11-03",
      ticket: "SKIP-12",
      branch: "skip-12",
      worktree: "/Users/skipper/code/sportpark/.lul-workr/worktrees/skip-12",
      startedAt: "2026-11-03T08:00:05.120Z",
      outcome: "ok",
      endedAt: "2026-11-03T08:35:04.250Z",
      current: null,
      pass: { n: 1, state: "ended", reason: "finished", pid: 47541 },
      iteration: { n: 2, max: 10 },
      active: [],
    });
    expect(f.stages.map((s) => [s.stage, s.state])).toEqual(BATCH_STAGES.map((s) => [s, "ok"]));
    expect(f.stages.find((s) => s.stage === "worktree")?.data).toEqual({
      path: "/Users/skipper/code/sportpark/.lul-workr/worktrees/skip-12",
      branch: "skip-12",
      base: "main",
    });
    expect(flowPr(f)).toBe(570);
    expect(f.assignments.map((a) => [a.id, a.result, a.commits])).toEqual([
      [571, "merged", 3],
      [572, "merged", 2],
    ]);
  });

  test("roles move through the assignments as events come in", () => {
    const upTo = (seq: number) => foldFlow(waiting.slice(0, seq).join("\n"));
    let f = upTo(7); // planner running
    // each running role carries when it started (the board's „seit 12 Min.“)
    expect(f.active).toEqual([
      { role: "planner", assignment: null, since: "2026-11-03T09:30:11.841Z" },
    ]);
    expect(f.current).toBe("sandcastle");
    expect(f.pass).toMatchObject({ state: "running" });
    f = upTo(10); // plan ready, implementer on 581
    expect(f.assignments.map((a) => [a.id, a.role, flowPhase(a).phase])).toEqual([
      [581, "implementer", "building"],
      [582, null, "planned"],
    ]);
    f = upTo(14); // reviewer on 581, implementer done on 582
    expect(f.assignments.map((a) => [a.id, a.role, flowPhase(a).phase])).toEqual([
      [581, "reviewer", "reviewing"],
      [582, null, "planned"],
    ]);
    expect(f.active).toEqual([
      { role: "reviewer", assignment: 581, since: "2026-11-03T09:48:52.166Z" },
    ]);
    f = upTo(19); // 582 rejected, merger running: only the reviewed one is the merger's
    expect(f.assignments.map((a) => [a.id, a.role, a.result])).toEqual([
      [581, "merger", "running"],
      [582, null, "rejected"],
    ]);
    expect(flowPhase(f.assignments[1] as Flow["assignments"][number])).toEqual({
      phase: "failed",
      reason:
        "Spec verfehlt: Die Mail geht an alle auf der Warteliste statt nur an die erste Person.",
    });
    f = upTo(waiting.length);
    expect(f).toMatchObject({
      outcome: null,
      current: "sandcastle",
      pass: { state: "ended", reason: "waiting_for_skipper" },
      iteration: { n: 2, max: 10 },
    });
    expect(f.assignments.map((a) => [a.id, a.result])).toEqual([
      [581, "merged"],
      [582, "rejected"],
    ]);
    expect(f.stages.map((s) => s.state)).toEqual([
      "ok",
      "running",
      "pending",
      "pending",
      "pending",
      "pending",
    ]);
  });

  test("broken lines, unknown types, other versions and repeated seq change nothing", () => {
    const f = foldFlow(waiting.slice(0, 10).join("\n"));
    const g = foldFlow(
      [
        ...waiting.slice(0, 10),
        "{nope",
        JSON.stringify({ ...JSON.parse(waiting[10] ?? "{}"), type: "something.new", seq: 11 }),
        JSON.stringify({ ...JSON.parse(waiting[10] ?? "{}"), v: 2, seq: 12 }),
        waiting[9],
      ].join("\n"),
    );
    expect({ ...g, seq: 0, updatedAt: "" }).toEqual({ ...f, seq: 0, updatedAt: "" });
    // implementer without commits: rejected by itself → no commits; a failed stage fails the flow
    const h = foldFlow(
      [
        ...waiting.slice(0, 10),
        JSON.stringify({
          ...JSON.parse(waiting[17] ?? "{}"),
          seq: 30,
          data: { assignment: 581, by: "implementer", reason: "keine Commits" },
        }),
        JSON.stringify({
          ...JSON.parse(waiting[3] ?? "{}"),
          seq: 31,
          type: "stage.ended",
          data: { stage: "sandcastle", outcome: "failed", reason: "quota" },
        }),
      ].join("\n"),
    );
    expect(flowPhase(h.assignments[0] as Flow["assignments"][number]).phase).toBe("no-commits");
    expect(h).toMatchObject({ outcome: "failed", current: "sandcastle" });
  });

  test("status: the flow's worktree is a run; phases, stages and waiting come from the flow", async () => {
    const run2 = join(root, ".herdr", "worktrees", "shop", "run2");
    git(shop, "worktree", "add", "-q", "-b", "skip-14", run2);
    const dir = join(shop, ".git", "lul-workr", "flows");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "batch-skip-14-2026-11-03.ndjson");
    // the example, moved to this repo and to the last half hour
    const t0 = Date.parse(JSON.parse(waiting[0] ?? "{}").ts);
    const base = now - 30 * 60_000;
    const moved = (line: string | undefined) => {
      const e = JSON.parse(
        (line ?? "").replaceAll("/Users/skipper/code/sportpark/.lul-workr/worktrees/skip-14", run2),
      );
      return `${JSON.stringify({ ...e, ts: new Date(base + Date.parse(e.ts) - t0).toISOString() })}\n`;
    };
    writeFileSync(file, waiting.slice(0, 10).map(moved).join(""));
    let run = (await status()).runs.find((r) => r.cwd === run2) as Run;
    expect(run).toMatchObject({ branch: "skip-14", status: "running", source: "manual" });
    expect(run.flow?.current).toBe("sandcastle");
    expect(run.issues.map((i) => [i.n, i.phase, i.title])).toEqual([
      [581, "building", "Warteliste anzeigen"],
      [582, "planned", "Nachrücken per Mail"],
    ]);

    // herdr says the session in the worktree waits for an answer
    run = (await status({ agents: [agent("w4:p1", run2, "blocked")] })).runs.find(
      (r) => r.cwd === run2,
    ) as Run;
    expect(run).toMatchObject({ status: "waiting", pane: "w4:p1" });

    // the rest arrives (plus half a line still being written): read from the last offset on
    appendFileSync(file, `${waiting.slice(10).map(moved).join("")}{"v":1,"id":"x`);
    run = (await status()).runs.find((r) => r.cwd === run2) as Run;
    expect(run.issues.map((i) => [i.n, i.phase])).toEqual([
      [581, "merged"],
      [582, "failed"],
    ]);
    expect(run.flow?.pass).toMatchObject({ state: "ended", reason: "waiting_for_skipper" });
    const cache = JSON.parse(readFileSync(join(root, "state", "sandcastle", "flows.json"), "utf8"));
    expect(cache.files[file].offset).toBe(readFileSync(file).length - '{"v":1,"id":"x'.length);

    // the loop is done, the skill runs the checks
    const last = JSON.parse(moved(waiting.at(-1)));
    const next = (seq: number, type: string, data: Record<string, unknown>) =>
      JSON.stringify({ ...last, seq, pass: undefined, source: "cmd:batch", type, data });
    writeFileSync(
      file,
      `${readFileSync(file, "utf8").replace(/\{"v":1,"id":"x$/, "")}${next(27, "stage.ended", { stage: "sandcastle", outcome: "ok" })}\n${next(28, "stage.started", { stage: "checks" })}\n`,
    );
    run = (await status()).runs.find((r) => r.cwd === run2) as Run;
    expect(run).toMatchObject({ status: "loop-ended" });
    expect(run.flow?.current).toBe("checks");
    expect(run.flow?.stages.map((s) => s.state)).toEqual([
      "ok",
      "ok",
      "running",
      "pending",
      "pending",
      "pending",
    ]);

    // the skill is through, its session keeps working (waits for another PR): the run has ended all the same,
    // and its session stays reachable
    appendFileSync(file, `${next(29, "flow.ended", { outcome: "ok" })}\n`);
    run = (await status({ agents: [agent("w4:p1", run2)] })).runs.find(
      (r) => r.cwd === run2,
    ) as Run;
    expect(run).toMatchObject({ status: "ended", pane: "w4:p1" });

    rmSync(dir, { recursive: true, force: true });
    git(shop, "worktree", "remove", "--force", run2);
    expect((await status()).runs.some((r) => r.cwd === run2)).toBe(false);
  });
});

describe("grills", () => {
  // the grill skill's Ablauf-Log: steps 1–4 done, step 5 started; a second, auto grill only knows its key
  const ts = (m: number) => new Date(Date.now() - (60 - m) * 60_000).toISOString();
  const line = (id: string, ticket: string, seq: number, type: string, data: object) =>
    JSON.stringify({
      v: 1,
      id: `e${seq}`,
      seq,
      ts: ts(seq),
      project: "shop",
      flow: { kind: "skill", id },
      ticket,
      source: "skill:lul-workr-grill-jira-ticket",
      type,
      data,
    });
  const grillLog = [
    line("tendr-1070-grill", "TENDR-1070", 1, "flow.started", {
      kind: "skill",
      skill: "grill",
      issue: 3533,
    }),
    ...["read", "grill", "jira-comment", "spec"].map((stage, i) =>
      line("tendr-1070-grill", "TENDR-1070", i + 2, "stage.ended", { stage, outcome: "ok" }),
    ),
    line("tendr-1070-grill", "TENDR-1070", 6, "stage.started", { stage: "design" }),
  ];
  const autoLog = [
    line("shop-9-grill", "SHOP-9", 1, "flow.started", {
      kind: "skill",
      skill: "auto-grill",
      issue: null,
    }),
    line("shop-9-grill", "SHOP-9", 2, "stage.ended", { stage: "read", outcome: "ok" }),
    line("shop-9-grill", "SHOP-9", 3, "flow.paused", { reason: "wartet auf Antworten an #9" }),
  ];
  const sessions: {
    cwd: string;
    label: string;
    prompt: string;
    origin?: string;
    agent?: { model?: string; level?: string };
  }[] = [];
  const deps: Deps = {
    ...base,
    agents: [agent("w5:p1", shop, "blocked")],
    labels: new Map([["w5:p1", ["1", "Grill TENDR-1070 · #3533"]]]),
    startSession: async (cwd, label, prompt, origin, chosen) => {
      sessions.push({
        cwd,
        label,
        prompt,
        ...(origin !== "grill" ? { origin } : {}),
        ...(chosen && Object.keys(chosen).length ? { agent: chosen } : {}),
      });
      return `w6:p${sessions.length}`;
    },
    fastForward: async () => null,
    ompModels: () => {
      return {
        kind: "omp",
        models: [
          { id: "anthropic/claude-opus-5-5", name: "Claude Opus 5.5", group: "anthropic" },
          { id: "openai-codex/gpt-5.5", name: "GPT-5.5", group: "openai-codex" },
        ],
        levels: [...OMP_LEVELS],
        levelName: "Thinking",
        canSwitch: true,
      };
    },
  };

  test("status folds the grill flows of the Ablauf-Log and joins the labelled pane", async () => {
    const dir = join(shop, ".git", "lul-workr", "flows");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "skill-tendr-1070-grill-2026-11-25-0900.ndjson"),
      `${grillLog.join("\n")}\n`,
    );
    writeFileSync(
      join(dir, "skill-shop-9-grill-2026-11-25-0910.ndjson"),
      `${autoLog.join("\n")}\n`,
    );
    const { grills, runs } = await status(deps);
    // skill flows are no runs
    expect(runs.some((r) => r.flow?.kind === "skill")).toBe(false);
    expect(grills.map((g) => [g.id, g.status, g.step, g.pane, g.mode, g.paused])).toEqual([
      ["acme/shop#3533", "waiting", 5, "w5:p1", "interactive", null],
      [`${shop}|SHOP-9`, "waiting", 2, null, "auto", "wartet auf Antworten an #9"],
    ]);
    expect(grills[0]).toMatchObject({
      slug: SLUG,
      project: "shop",
      key: "TENDR-1070",
      source: "manual",
      cwd: shop,
      flow: "tendr-1070-grill",
    });
    expect(grills[0]?.steps?.map((s) => s.state)).toEqual([
      "ok",
      "ok",
      "ok",
      "ok",
      "running",
      "pending",
      "pending",
    ]);
    rmSync(join(dir, "skill-shop-9-grill-2026-11-25-0910.ndjson"));
  });

  test("grill-start: checks, refuses a live grill, opens the session and records it", async () => {
    const start = (req: Record<string, unknown>, d: Deps = deps) =>
      sandcastle({ op: "grill-start", slug: SLUG, ...req }, d) as Promise<{ grill: Grill }>;
    await expect(start({ slug: "acme/none", n: 1, mode: "auto" })).rejects.toThrow(
      "nicht ausgecheckt",
    );
    await expect(start({ n: -1, mode: "auto" })).rejects.toThrow("ganze Zahl ab 1");
    await expect(start({ n: 1, key: "x-1", mode: "auto" })).rejects.toThrow("kein JIRA-Schlüssel");
    await expect(start({ n: 1, mode: "interactive", advisor: "m" })).rejects.toThrow(
      "nur beim Auto-Grillen",
    );
    await expect(start({ n: 3533, key: "TENDR-1070", mode: "auto" })).rejects.toThrow(
      /Für #3533 läuft schon ein Grill \(.+\)\./,
    );
    expect(sessions).toHaveLength(0);

    const { grill } = await start({ n: 41, key: "SHOP-41", mode: "auto", advisor: "gpt-5.5" });
    // no model chosen: not omp's own pick, the first model omp lists whose quota lasts
    expect(sessions[0]).toEqual({
      cwd: shop,
      label: "Auto-Grill SHOP-41 · #41",
      prompt: "/skill:lul-workr-auto-grill-jira-ticket SHOP-41 --advisor=gpt-5.5",
      agent: { model: "anthropic/claude-opus-5-5" },
    });
    expect(grill).toMatchObject({
      id: "acme/shop#41",
      slug: SLUG,
      project: "shop",
      n: 41,
      key: "SHOP-41",
      mode: "auto",
      source: "hollr",
      pane: "w6:p1",
      status: "running",
      steps: null,
      step: null,
      cwd: null,
    });
    const second = await start({ n: 42, key: null, mode: "interactive" });
    expect(sessions[1]).toMatchObject({
      label: "Grill #42",
      prompt: "/skill:lul-workr-grill-jira-ticket #42",
    });
    expect(second.grill).toMatchObject({ id: "acme/shop#42", mode: "interactive", pane: "w6:p2" });

    const records = JSON.parse(
      readFileSync(join(root, "state", "sandcastle", "grills.json"), "utf8"),
    );
    expect(
      records.map((r: { n: number; advisor: string | null; pane: string }) => [
        r.n,
        r.advisor,
        r.pane,
      ]),
    ).toEqual([
      [41, "gpt-5.5", "w6:p1"],
      [42, null, "w6:p2"],
    ]);

    // the session idles: listed as idle; refused again; once it is closed: ended, a new start goes through
    const idle: Deps = { ...deps, agents: [agent("w6:p1", shop, "idle")] };
    const st = await status(idle);
    expect(st.grills.find((g) => g.n === 41)).toMatchObject({ status: "idle", source: "hollr" });
    await expect(start({ n: 41, mode: "auto" }, idle)).rejects.toThrow("läuft schon ein Grill");
    expect((await status({ ...deps, agents: [] })).grills.find((g) => g.n === 41)?.status).toBe(
      "ended",
    );
    await start({ n: 41, mode: "auto" }, { ...deps, agents: [] });
    expect(sessions).toHaveLength(3);
  });

  test("grill-start: a JIRA key alone, with the chosen model and effort for the session", async () => {
    sessions.length = 0;
    const start = (req: Record<string, unknown>, d: Deps = deps) =>
      sandcastle({ op: "grill-start", slug: SLUG, ...req }, d) as Promise<{ grill: Grill }>;
    await expect(start({ mode: "auto" })).rejects.toThrow("Issue-Nummer oder ein JIRA-Schlüssel");
    await expect(start({ key: "SHOP-50", mode: "interactive", model: "nope-1" })).rejects.toThrow(
      "Modell „nope-1“ gibt es für omp",
    );
    await expect(start({ key: "SHOP-50", mode: "interactive", effort: "huge" })).rejects.toThrow(
      "Unbekannte Stufe „huge“",
    );
    expect(sessions).toHaveLength(0);

    // the model by its name: started with omp's id
    const { grill } = await start({
      key: "SHOP-50",
      mode: "interactive",
      model: "claude-opus-5-5",
      effort: "high",
    });
    expect(sessions[0]).toEqual({
      cwd: shop,
      label: "Grill SHOP-50",
      prompt: "/skill:lul-workr-grill-jira-ticket SHOP-50",
      agent: { model: "anthropic/claude-opus-5-5", level: "high" },
    });
    expect(grill).toMatchObject({
      slug: SLUG,
      n: null,
      key: "SHOP-50",
      mode: "interactive",
      source: "hollr",
      pane: "w6:p1",
      status: "running",
    });
    const records = JSON.parse(
      readFileSync(join(root, "state", "sandcastle", "grills.json"), "utf8"),
    ) as { n: number | null; key: string | null }[];
    expect(records.at(-1)).toMatchObject({ n: null, key: "SHOP-50" });

    // the same key while its session lives: refused
    const live: Deps = {
      ...deps,
      agents: [agent("w6:p1", shop, "idle")],
      labels: new Map([["w6:p1", ["Grill SHOP-50"]]]),
    };
    await expect(start({ key: "SHOP-50", mode: "auto" }, live)).rejects.toThrow(
      "Für SHOP-50 läuft schon ein Grill",
    );

    // auto with an advisor and an effort only
    await start({ key: "SHOP-51", mode: "auto", advisor: "gpt-5.5", effort: "xhigh" });
    expect(sessions[1]).toEqual({
      cwd: shop,
      label: "Auto-Grill SHOP-51",
      prompt: "/skill:lul-workr-auto-grill-jira-ticket SHOP-51 --advisor=gpt-5.5",
      agent: { model: "anthropic/claude-opus-5-5", level: "xhigh" },
    });
  });

  test("grills: one project's or all, an unknown project is an error", async () => {
    const one = (await sandcastle({ op: "grills", slug: SLUG }, deps)) as { grills: Grill[] };
    expect(one.grills.length).toBeGreaterThan(0);
    expect(one.grills.every((g) => g.slug === SLUG)).toBe(true);
    expect(one.grills.find((g) => g.key === "SHOP-50")).toMatchObject({ n: null, source: "hollr" });
    const all = (await sandcastle({ op: "grills" }, deps)) as { grills: Grill[] };
    expect(all.grills.length).toBeGreaterThanOrEqual(one.grills.length);
    await expect(sandcastle({ op: "grills", slug: "acme/none" }, deps)).rejects.toThrow(
      "nicht ausgecheckt",
    );
  });

  test("ticket-create: a session running the JIRA ticket skill on the description", async () => {
    sessions.length = 0;
    const create = (req: Record<string, unknown>) =>
      sandcastle({ op: "ticket-create", slug: SLUG, ...req }, deps) as Promise<{
        pane: string;
        label: string;
        prompt: string;
      }>;
    await expect(create({ description: "  " })).rejects.toThrow("Beschreibung ist nötig");
    await expect(create({ description: "x".repeat(20_001) })).rejects.toThrow("zu lang");
    await expect(create({ description: "a", model: "nope-1" })).rejects.toThrow("gibt es für omp");
    await expect(create({ slug: "acme/none", description: "a" })).rejects.toThrow(
      "nicht ausgecheckt",
    );
    expect(sessions).toHaveLength(0);

    const r = await create({
      description: "Login: Passwort-Reset schickt keine Mail an Gmail-Adressen",
      model: "openai-codex/gpt-5.5",
      effort: "medium",
    });
    expect(r).toEqual({
      pane: "w6:p1",
      label: "Ticket · Login Passwort-Reset schickt",
      prompt:
        "/skill:lul-workr-jira-ticket Login: Passwort-Reset schickt keine Mail an Gmail-Adressen",
    });
    expect(sessions[0]).toEqual({
      cwd: shop,
      label: r.label,
      prompt: r.prompt,
      agent: { model: "openai-codex/gpt-5.5", level: "medium" },
    });
  });

  test("this machine's models: used where a call names none, the call's own value wins", async () => {
    sessions.length = 0;
    const opus = "anthropic/claude-opus-5-5";
    const gpt = "openai-codex/gpt-5.5";
    const roles = ["grill", "autoGrill", "ticket", "sandcastleSession", "sandcastleAgents"];
    settings(
      {
        op: "set",
        models: {
          grill: { model: opus, level: "high" },
          autoGrill: { level: "xhigh" },
          ticket: { model: gpt },
          sandcastleSession: { model: gpt, level: "low" },
          sandcastleAgents: { model: opus, level: "medium" },
        },
        advisor: "gpt-5.5",
      },
      deps.ompModels,
    );
    try {
      const grill = (req: Record<string, unknown>) =>
        sandcastle({ op: "grill-start", slug: SLUG, ...req }, deps);
      await grill({ key: "SHOP-60", mode: "interactive" });
      expect(sessions[0]?.agent).toEqual({ model: opus, level: "high" });
      // the call's effort wins, the model stays the machine's
      await grill({ key: "SHOP-61", mode: "interactive", effort: "low" });
      expect(sessions[1]?.agent).toEqual({ model: opus, level: "low" });
      // an auto-grill: its own role, and the machine's advisor unless the call names one
      await grill({ key: "SHOP-62", mode: "auto" });
      expect(sessions[2]).toMatchObject({
        prompt: "/skill:lul-workr-auto-grill-jira-ticket SHOP-62 --advisor=gpt-5.5",
        agent: { level: "xhigh" },
      });
      await grill({ key: "SHOP-63", mode: "auto", advisor: "opus-5", model: gpt });
      expect(sessions[3]).toMatchObject({
        prompt: "/skill:lul-workr-auto-grill-jira-ticket SHOP-63 --advisor=opus-5",
        agent: { model: gpt, level: "xhigh" },
      });
      await sandcastle({ op: "ticket-create", slug: SLUG, description: "Reset-Mail" }, deps);
      expect(sessions[4]?.agent).toEqual({ model: gpt });

      // a run without an agent of its own: custom omp with the machine's build-agent model, the project's
      // parallelism, and the session's model
      const run: Deps = { ...deps, queuedIssues: async () => [3] };
      const preview = (await sandcastle({ op: "preview", slug: SLUG }, run)) as {
        prompt: string;
        session: unknown;
        agents: unknown;
      };
      expect(preview.prompt).toStartWith(
        `/skill:lul-workr-run-sandcastle shop custom:omp:${opus} 2 `,
      );
      expect(preview.session).toEqual({ model: gpt, level: "low" });
      expect(preview.agents).toEqual({
        agent: "custom",
        provider: "omp",
        model: opus,
        thinking: "medium",
      });
      // the config's own agent wins: no build-agent level from the machine either
      const own = (await sandcastle(
        { op: "preview", slug: SLUG, config: { agent: "opus-5", parallel: 1 }, model: opus },
        run,
      )) as { prompt: string; session: unknown; agents: unknown };
      expect(own.prompt).toStartWith("/skill:lul-workr-run-sandcastle shop opus-5 1 ");
      expect(own.session).toEqual({ model: opus, level: "low" });
      expect(own.agents).toEqual({ agent: "opus-5", provider: null, model: null, thinking: null });
      // a config that builds with the machine's model keeps the machine's level (the board changed only the
      // parallelism); another omp model does not get it
      const agentsOf = async (model: string) =>
        (
          (await sandcastle(
            {
              op: "preview",
              slug: SLUG,
              config: { agent: "custom", provider: "omp", model, parallel: 1 },
            },
            run,
          )) as { agents: { thinking: string | null } }
        ).agents.thinking;
      expect(await agentsOf(opus)).toBe("medium");
      expect(await agentsOf(gpt)).toBeNull();
      // null asks for omp's default although the machine has a setting – resolved to a usable model; an empty
      // string counts as absent
      const sessionOf = async (extra: Record<string, unknown>) =>
        ((await sandcastle({ op: "preview", slug: SLUG, ...extra }, run)) as { session: unknown })
          .session;
      expect(await sessionOf({ model: null, effort: null })).toEqual({ model: opus });
      expect(await sessionOf({ model: null })).toEqual({ model: opus, level: "low" });
      expect(await sessionOf({ model: "", effort: "" })).toEqual({ model: gpt, level: "low" });

      // a stored run config without an agent stays unpinned: it follows the machine's model, level included
      const stored = (await sandcastle(
        { op: "queue-set", slug: SLUG, config: { parallel: 3, test: "none" } },
        run,
      )) as { config: unknown };
      expect(stored.config).toMatchObject({
        agent: null,
        provider: null,
        model: null,
        parallel: 3,
      });
      settings(
        { op: "set", models: { sandcastleAgents: { model: gpt, level: "max" } } },
        deps.ompModels,
      );
      const pinned = (await sandcastle(
        { op: "queue-set", slug: SLUG, config: { agent: "opus-5", parallel: 1 } },
        run,
      )) as { config: unknown };
      expect(pinned.config).toMatchObject({ agent: "opus-5", parallel: 1 });
      await sandcastle({ op: "queue-set", slug: SLUG, config: null }, run);
      settings(
        { op: "set", models: { sandcastleAgents: { model: opus, level: "medium" } } },
        deps.ompModels,
      );

      // the start hands the session its model and the loop the build agents' level
      const started = (await sandcastle({ op: "start", slug: SLUG }, run)) as {
        lock: {
          config: { agent: string; provider: string; model: string; parallel: number };
          session: unknown;
        };
      };
      await sandcastle({ op: "release" }, run);
      expect(started.lock.config).toMatchObject({
        agent: "custom",
        provider: "omp",
        model: opus,
        parallel: 2,
      });
      // the lock keeps what the session started with: the Lauf-Übersicht names it
      expect(started.lock.session).toEqual({ model: gpt, level: "low" });
      expect(sessions[5]).toMatchObject({
        prompt: preview.prompt,
        origin: "sandcastle",
        agent: { model: gpt, level: "low", env: { SANDCASTLE_THINKING: "medium" } },
      });
      // an auto-grill that asks for no advisor and omp's defaults gets neither from the machine
      await grill({ key: "SHOP-65", mode: "auto", advisor: null, model: null, effort: null });
      expect(sessions[6]).toEqual({
        cwd: shop,
        label: "Auto-Grill SHOP-65",
        prompt: "/skill:lul-workr-auto-grill-jira-ticket SHOP-65",
        agent: { model: opus },
      });

      // a model omp no longer offers is refused before any session opens
      writeFileSync(
        join(root, "state", "settings.json"),
        JSON.stringify({ models: { grill: { model: "gone/model", level: null } } }),
      );
      await expect(grill({ key: "SHOP-64", mode: "interactive" })).rejects.toThrow(
        "Modell „gone/model“ gibt es für omp",
      );
      expect(sessions).toHaveLength(7);
    } finally {
      settings({
        op: "set",
        models: Object.fromEntries(roles.map((r) => [r, null])),
        advisor: null,
      });
    }
  });
});

describe("pure parts", () => {
  test("percent = merged + failed of all, rounded", () => {
    const issues = (...phases: RunIssue["phase"][]) =>
      phases.map((phase, n) => ({ n, title: null, phase, reason: null, logs: [], flags: null }));
    expect(progressOf([]).percent).toBe(0);
    expect(progressOf(issues("merged", "failed", "building")).percent).toBe(67);
    expect(
      progressOf(issues("merged", "no-commits", "queued", "planned", "reviewing", "building")),
    ).toEqual({
      total: 6,
      merged: 1,
      failed: 1,
      active: 2,
      queued: 2,
      percent: 33,
    });
  });

  test("planner plans, merger merges, error lines, sections since", () => {
    const text =
      planner(5, [{ id: "3537", title: "A" }]) + planner(90, [{ id: "1", title: "alt" }]);
    expect([...plannedIssues(sectionsSince(text, now - 10 * 60_000)).entries()]).toEqual([
      [3537, "A"],
    ]);
    expect([...mergedIssues(merger)].sort()).toEqual([11, 12]);
    expect(lastErrorLine("ok\nBash(grep error x)\nfatal: no merge base\nfertig\n")).toBe(
      "fatal: no merge base",
    );
    expect(sectionsSince("no markers", now)).toBe("no markers");
  });

  test("trackFlow: an ended lock keeps its own run's flow, never a later run's on the same issues", () => {
    const flowAt = (id: string, minAgo: number) =>
      foldFlow(
        [
          { type: "flow.started", data: { kind: "batch", branch: id, worktree: `/wt/${id}` } },
          { type: "plan.ready", data: { assignments: [{ id: 3, title: "Drei" }] } },
        ]
          .map((e, i) =>
            JSON.stringify({
              v: 1,
              seq: i + 1,
              ts: at(minAgo),
              project: "shop",
              flow: { kind: "batch", id },
              ...e,
            }),
          )
          .join("\n"),
      );
    // newest first, as readFlows lists them
    const flows = [flowAt("later", 10), flowAt("own", 100)];
    const lock = { startedAt: at(110), endedAt: at(60), order: [3], cwd: null };
    expect(trackFlow(lock, flows, null)?.id).toBe("own");
    // still running: the newest flow on its issues
    expect(trackFlow({ ...lock, endedAt: null }, flows, null)?.id).toBe("later");
    // ended before either started
    expect(trackFlow({ ...lock, startedAt: at(50), endedAt: at(40) }, flows, null)).toBeUndefined();
  });

  test("heardSession: a fresh session whose prompt fails is closed, the error goes on", async () => {
    const calls: string[][] = [];
    const exec: Exec = async (args) => {
      calls.push(args);
      if (args[0] === "workspace")
        return { root_pane: { pane_id: "w5:p1" }, workspace: { workspace_id: "w5" } };
      if (args[0] === "agent" && args[1] === "list")
        return { agents: [{ pane_id: "w5:p1", agent: "omp", agent_status: "idle" }] };
      if (args[0] === "agent" && args[1] === "prompt")
        throw new HerdrError("pane_gone", "pane w5:p1 is gone");
      return {};
    };
    await expect(
      heardSession(shop, "Sandcastle shop · #30", "/skill:x", "sandcastle", {}, exec),
    ).rejects.toThrow("pane w5:p1 is gone");
    expect(calls.at(-1)).toEqual(["pane", "close", "w5:p1"]);
  });

  test("ps lines and environments", () => {
    const ps = [
      "  101 Mon Nov 23 10:00:42 2026 node /x/tsx/dist/cli.mjs .sandcastle/main.mts",
      "  102 Mon Nov  3 09:00:00 2026 node /p/.yarn/releases/yarn-4.18.1.cjs sandcastle",
      "  103 Mon Nov 23 10:00:42 2026 /Users/m/.local/bin/hollr /hollr/plugins/sandcastle/server.ts",
      "  104 Mon Nov 23 10:00:42 2026 node yarn.cjs sandcastle:build-image",
      "  105 Mon Nov 23 10:00:42 2026 node /home/u/.local/share/lul-workr/current/bin/lul-workr.mjs sandcastle run",
      "  106 Mon Nov 23 10:00:42 2026 node /x/lul-workr.mjs sandcastle run --dry-run",
      "  107 Mon Nov 23 10:00:42 2026 node /x/lul-workr.mjs project check",
    ].join("\n");
    expect(parsePs(ps, 0).map((p) => p.pid)).toEqual([101, 102, 105]);
    expect(parsePs(ps, 0)[0]?.start).toBe(Date.parse("Mon Nov 23 10:00:42 2026"));
    expect(
      sandcastleEnv("101 node x PATH=/bin SANDCASTLE_AGENT=opus-5 SANDCASTLE_MAX_PARALLEL=3"),
    ).toEqual({
      SANDCASTLE_AGENT: "opus-5",
      SANDCASTLE_MAX_PARALLEL: "3",
    });
    expect(sandcastleEnv("A=1\0SANDCASTLE_STORY_IDS=queue\0")).toEqual({
      SANDCASTLE_STORY_IDS: "queue",
    });
  });

  test("events: since filter, later merge wins over failure, broken line skipped", () => {
    const line = (e: Record<string, unknown>) => JSON.stringify(e);
    const p = parseProgress(
      [
        line({ t: "picked", at: "2026-01-01T09:00:00Z", issues: [{ id: 1, title: "alt" }] }),
        line({ t: "loop-start", at: "2026-01-01T10:00:00Z", cwd: "/w", branch: "b" }),
        line({ t: "picked", at: "2026-01-01T10:01:00Z", issues: [{ id: "612", title: "A" }] }),
        "{kaputt",
        line({ t: "failed", at: "2026-01-01T10:05:00Z", issue: 612, reason: "rot" }),
        line({ t: "merged", at: "2026-01-01T10:09:00Z", issues: [612] }),
        line({ t: "run-end", at: "2026-01-01T11:00:00Z", result: "ok", pr: 123 }),
      ].join("\n"),
      Date.parse("2026-01-01T10:00:00Z"),
    );
    expect([...p.picked]).toEqual([612]);
    expect([...p.merged]).toEqual([612]);
    expect(p.failed.size).toBe(0);
    expect(p.runEnd).toEqual({ result: "ok", pr: 123 });
  });

  test("config and skill prompt", () => {
    const p = { agents: [] } as unknown as Project;
    expect(() => validateConfig({ agent: "opus-5.5", parallel: 0 }, p)).toThrow("Parallelität");
    expect(() =>
      validateConfig({ agent: "custom", provider: "omp", model: "a b", parallel: 1 }, p),
    ).toThrow("Modell");
    const custom = validateConfig(
      { agent: "custom", provider: "cursor", model: "composer-2", parallel: 3, test: "video" },
      p,
    );
    expect(skillPrompt("tendr", custom, false)).toBe(
      "/skill:lul-workr-run-sandcastle tendr custom:cursor:composer-2 3 warteschlange --screencast",
    );
    // every test-server choice maps to the skill's flag; none is the default
    const flag = (test?: string) =>
      skillPrompt("tendr", validateConfig({ agent: "opus-5.5", parallel: 1, test }, p), false);
    expect([flag(), flag("none"), flag("note"), flag("instructions"), flag("video")]).toEqual(
      ["--kein-testserver", "--kein-testserver", "--no-testnote", "--testnote", "--screencast"].map(
        (f) => `/skill:lul-workr-run-sandcastle tendr opus-5.5 1 warteschlange ${f}`,
      ),
    );
    expect(() => validateConfig({ agent: "opus-5.5", parallel: 1, test: "yes" }, p)).toThrow(
      "Testserver-Wahl",
    );
    expect(() => validateConfig({ agent: "opus-5.5", parallel: 1, split: "two" }, p)).toThrow(
      "Aufteilung",
    );
    // in queue mode a ticket's own test-stack flag wins over „no test server“; other choices still pass
    const note = validateConfig({ agent: "opus-5.5", parallel: 1, test: "note" }, p);
    expect(skillPrompt("tendr", note, true)).toBe(
      "/skill:lul-workr-run-sandcastle tendr opus-5.5 1 warteschlange --no-testnote",
    );
    const p2 = { agents: [], defaultBranch: "main" } as unknown as Project;
    expect(() => validateConfig({ agent: "opus-5.5", parallel: 1, branch: "-x" }, p2)).toThrow(
      "Ziel-Branch",
    );
    expect(() => validateConfig({ agent: "opus-5.5", parallel: 1, branch: "a..b" }, p2)).toThrow(
      "Ziel-Branch",
    );
    expect(
      validateConfig({ agent: "opus-5.5", parallel: 1, branch: "main" }, p2).branch,
    ).toBeNull();
    const onBranch = validateConfig(
      { agent: "opus-5.5", parallel: 1, branch: " feature/batch-1 " },
      p2,
    );
    expect(skillPrompt("tendr", onBranch, true)).toBe(
      "/skill:lul-workr-run-sandcastle tendr opus-5.5 1 warteschlange --ziel-branch feature/batch-1",
    );
  });

  test("a loop without queue mode gets the queued tickets as stories and stand-alone issues", () => {
    const parents = new Map<number, number | null>([
      [3601, 3600],
      [3602, 3600],
      [2356, null],
      [3701, 3700],
    ]);
    expect(fixedScope([3601, 2356, 3602, 3701], parents)).toEqual([3600, 2356, 3700]);
    expect(parentOf("## Parent\n\n- #3600 Story\n\n## Was zu tun ist\n- #12")).toBe(3600);
    expect(parentOf("## Was zu tun ist\n- #12")).toBeNull();
    const cfg = validateConfig({ agent: "opus-5.5", parallel: 1, test: "none" }, {
      agents: [],
    } as unknown as Project);
    // a fixed list: ticket flags in queue.json don't apply, the test choice is passed as is
    expect(skillPrompt("tendr", cfg, true, [3600, 2356])).toBe(
      "/skill:lul-workr-run-sandcastle tendr opus-5.5 1 3600,2356 --batch --kein-testserver",
    );
    const single = validateConfig(
      { agent: "opus-5.5", parallel: 1, test: "instructions", split: "single" },
      { agents: [] } as unknown as Project,
    );
    expect(skillPrompt("tendr", single, false, [3600, 2356])).toBe(
      "/skill:lul-workr-run-sandcastle tendr opus-5.5 1 3600,2356 --einzeln --testnote",
    );
    // one story is one run: no batch or single
    expect(skillPrompt("tendr", single, false, [2347])).toBe(
      "/skill:lul-workr-run-sandcastle tendr opus-5.5 1 2347 --testnote",
    );
  });
});

describe("fastForward (main checkout before a grill)", () => {
  const dir = join(root, "ff");
  const upstream = join(dir, "up.git");
  const main = join(dir, "main");
  const other = join(dir, "other");
  const commit = (cwd: string, file: string) => {
    writeFileSync(join(cwd, file), file);
    git(cwd, "add", file);
    git(cwd, "commit", "-qm", file);
  };
  const head = (cwd: string) =>
    Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd }).stdout.toString().trim();

  beforeAll(() => {
    mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q", "--bare", "-b", "main", upstream);
    git(dir, "clone", "-q", upstream, main);
    commit(main, "a.txt");
    git(main, "push", "-q", "-u", "origin", "main");
    git(dir, "clone", "-q", upstream, other);
  });

  test("catches up behind main and keeps local edits", async () => {
    commit(other, "b.txt");
    git(other, "push", "-q");
    writeFileSync(join(main, "a.txt"), "edited");
    expect(await fastForward(main)).toBeNull();
    expect(head(main)).toBe(head(other));
    expect(readFileSync(join(main, "a.txt"), "utf8")).toBe("edited");
  });

  test("a diverged main stays as it is and says why", async () => {
    commit(main, "c.txt");
    commit(other, "d.txt");
    git(other, "push", "-q");
    const before = head(main);
    expect(await fastForward(main)).toContain("1 Commit(s) hinter dem Server");
    expect(head(main)).toBe(before);
  });
});
