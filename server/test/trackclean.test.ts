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
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, Exec } from "../src/herdr";
import { OMP_LEVELS } from "../src/models";
import { CLEANING, type Deps, readQueue, run, sandcastle } from "../src/sandcastle";
import { recordOrigin, recordTidy } from "../src/spaceorigins";
import { type CleanupCheck, type TrackCleanup, trackClean, trackCleanups } from "../src/trackclean";

const root = realpathSync(mkdtempSync(join(tmpdir(), "hollr-trackclean-")));
const saved = { HOME: Bun.env.HOME, HOLLR_STATE_DIR: Bun.env.HOLLR_STATE_DIR };
const shop = join(root, "code", "shop");
const origin = join(root, "origin.git");
const wt = join(root, ".herdr", "worktrees", "shop", "s30");
const BRANCH = "sandcastle/s30";
const SLUG = "acme/shop";
const tracksDir = join(root, "state", "sandcastle", "tracks");
const queueFile = join(shop, ".git", "hollr-sandcastle", "queue.json");
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function git(cwd: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
}

function lock(
  track: string,
  pane: string,
  order: number[],
  o: { cwd?: string | null; endedMin?: number | null } = {},
) {
  mkdirSync(tracksDir, { recursive: true });
  const ended = o.endedMin === undefined ? 60 : o.endedMin;
  writeFileSync(
    join(tracksDir, `acme__shop__${track}.json`),
    JSON.stringify({
      id: `run-${track}`,
      slug: SLUG,
      project: "shop",
      root: shop,
      pane,
      startedAt: ago((ended ?? 0) + 120),
      config: {
        agent: "opus-5",
        provider: null,
        model: null,
        parallel: 1,
        test: "note",
        split: "batch",
        branch: null,
      },
      cwd: o.cwd ?? null,
      endedAt: ended === null ? null : ago(ended),
      endReason: ended === null ? null : "gestoppt",
      track,
      order,
      scope: order,
    }),
  );
}

// ── fakes: herdr, gh and the workr teardown; git runs for real on the temp repos ──

const calls: string[] = [];
let spaces: {
  workspace_id: string;
  label: string;
  cwd: string;
  worktree?: { checkout_path: string; is_linked_worktree: boolean };
}[] = [];
let panes: { pane_id: string; workspace_id: string; cwd: string }[] = [];
let prOpen = true;
let draft = true;
let paneCloseFails = false;

const herdr: Exec = async (args) => {
  const [a, b, c] = args;
  if (a === "workspace" && b === "list")
    return { workspaces: spaces.map((s, i) => ({ ...s, number: i + 1 })) };
  if (a === "pane" && b === "list") return { panes };
  if (a === "workspace" && b === "close") {
    calls.push(`herdr workspace close ${c}`);
    spaces = spaces.filter((s) => s.workspace_id !== c);
    panes = panes.filter((p) => p.workspace_id !== c);
    return {};
  }
  throw new Error(`unexpected herdr ${args.join(" ")}`);
};

const ok = { ok: true, out: "", err: "" };
const runCmd: typeof run = async (cmd, opts) => {
  if (cmd[0] === "gh" && cmd[2] === "view")
    return {
      ok: true,
      out: JSON.stringify({ state: prOpen ? "OPEN" : "CLOSED", isDraft: draft, title: "Story 30" }),
      err: "",
    };
  if (cmd[0] === "gh" && cmd[1] === "issue" && cmd[2] === "edit") {
    calls.push(`gh issue edit ${cmd[3]} ${cmd.slice(6).join(" ")}`);
    return ok;
  }
  if (cmd[0] === "gh" && cmd[2] === "close") {
    calls.push(`gh pr close ${cmd[3]}`);
    prOpen = false;
    return ok;
  }
  if (cmd[0] === "sh") {
    calls.push(`teardown ${cmd[2]}`);
    return ok;
  }
  if (cmd[0] === "git" && ["worktree", "branch", "push"].includes(cmd[3] ?? ""))
    calls.push(`git ${cmd[3]}`);
  return run(cmd, opts);
};

const agent = (pane: string, status: string): Agent => ({
  pane,
  kind: "omp",
  status,
  title: "t",
  cwd: shop,
  workspace: "w",
});

const deps: Deps = {
  prLookup: false,
  procs: [],
  agents: [agent("w9:p1", "idle")],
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
  herdr,
  runCmd,
  closeSession: async (pane) => {
    if (paneCloseFails) throw new Error("pane busy: still answering");
    calls.push(`close pane ${pane}`);
    panes = panes.filter((p) => p.pane_id !== pane);
  },
  closeSpace: async (req) => {
    calls.push(`close space ${req.ws}`);
    spaces = spaces.filter((s) => s.workspace_id !== req.ws);
  },
};

const check = (track: string, d: Deps = deps) =>
  trackClean({ op: "track-cleanup-check", slug: SLUG, track }, d) as Promise<CleanupCheck>;
const cleanup = (track: string, steps: string[], force: string[] = []) =>
  trackClean({ op: "track-cleanup", slug: SLUG, track, steps, force }, deps) as Promise<{
    cleanup: TrackCleanup;
  }>;
const work = () => trackClean({ op: "work" }, deps);
const tracks = async () =>
  (
    (await sandcastle({ op: "status" }, { ...deps, cleanups: () => trackCleanups(deps) })) as {
      tracks: { id: string; cleanup: TrackCleanup | null }[];
    }
  ).tracks;
const queue = (tracks: unknown[], tickets: Record<string, unknown> = {}) =>
  writeFileSync(queueFile, JSON.stringify({ version: 1, tickets, tracks }));

beforeAll(() => {
  Bun.env.HOME = root;
  Bun.env.HOLLR_STATE_DIR = join(root, "state");
  mkdirSync(join(shop, ".sandcastle"), { recursive: true });
  writeFileSync(
    join(shop, ".lul-workr.json"),
    JSON.stringify({
      project: "shop",
      // not main: the cleanup must know it from the project, origin/HEAD is not set here
      repo: { slug: SLUG, defaultBranch: "dev" },
      github: { queue: "Warteschlange", story: "epic" },
      workr: {
        prefix: "shop",
        host: "workr.example",
        sshUser: "ubuntu",
        scriptsPath: ".",
        deploy: "yarn workr:deploy --pr {pr}",
        destroy: "yarn workr:destroy --pr {pr} --yes",
        list: "yarn workr:list",
      },
      engine: {
        kind: "sandcastle",
        sandcastle: {
          defaults: { agent: "opus-5", parallel: 1 },
          agents: [
            { key: "opus-5", harness: "claudeCode", model: "claude-opus-5", label: "Opus 5" },
          ],
        },
      },
    }),
  );
  writeFileSync(join(shop, ".sandcastle", "queue.mts"), "// hollr-sandcastle\n");
  git(root, "init", "-q", "--bare", origin);
  git(shop, "init", "-q", "-b", "main");
  git(shop, "add", "-A");
  git(shop, "commit", "-q", "-m", "init");
  git(shop, "remote", "add", "origin", origin);
  git(shop, "push", "-q", "-u", "origin", "main");
  // the run's worktree, its branch pushed
  git(shop, "worktree", "add", "-q", "-b", BRANCH, wt);
  writeFileSync(join(wt, "feature.txt"), "x\n");
  git(wt, "add", "-A");
  git(wt, "commit", "-q", "-m", "feature");
  git(wt, "push", "-q", "-u", "origin", BRANCH);
  // the run's flow: worktree, PR #412, a deploy that ran
  const flows = join(shop, ".git", "lul-workr", "flows");
  mkdirSync(flows, { recursive: true });
  let seq = 0;
  const ev = (type: string, data: Record<string, unknown>) =>
    appendFileSync(
      join(flows, "batch-s30.ndjson"),
      // the run's flow: started while its lock ran
      `${JSON.stringify({ v: 1, seq: ++seq, ts: ago(150), project: "shop", flow: { kind: "batch", id: "s30" }, type, data })}\n`,
    );
  ev("flow.started", { kind: "batch", branch: BRANCH, worktree: wt });
  ev("plan.ready", {
    assignments: [
      { id: 3, title: "Drei" },
      { id: 5, title: "Fünf" },
    ],
  });
  ev("stage.ended", { stage: "pr", outcome: "ok", url: "https://github.com/acme/shop/pull/412" });
  ev("stage.ended", { stage: "deploy", outcome: "ok" });
  mkdirSync(join(shop, ".git", "hollr-sandcastle"), { recursive: true });
  queue(
    [
      {
        id: "1",
        segments: [[3, 5], [9]],
        auto: true,
        halt: { reason: "Gestoppt – offen: #3 #5", at: ago(60) },
        ran: { at: ago(180), order: [3, 5], pane: "w9:p1" },
      },
      { id: "2", segments: [[8]], auto: false },
      { id: "3", segments: [[10]], auto: false },
      { id: "4", segments: [[12]], auto: false },
    ],
    { "3": { deploy: true }, "9": { deploy: true } },
  );
  lock("1", "w9:p1", [3, 5], { cwd: wt });
  // the run's own session space, and a space on its worktree
  recordOrigin("w9", "sandcastle");
  spaces = [
    { workspace_id: "w9", label: "Sandcastle shop · #30", cwd: shop },
    {
      workspace_id: "w10",
      label: "s30",
      cwd: wt,
      worktree: { checkout_path: wt, is_linked_worktree: true },
    },
  ];
  panes = [
    { pane_id: "w9:p1", workspace_id: "w9", cwd: shop },
    { pane_id: "w10:p1", workspace_id: "w10", cwd: wt },
  ];
});

afterAll(() => {
  Bun.env.HOME = saved.HOME;
  if (saved.HOLLR_STATE_DIR === undefined) delete Bun.env.HOLLR_STATE_DIR;
  else Bun.env.HOLLR_STATE_DIR = saved.HOLLR_STATE_DIR;
  rmSync(root, { recursive: true, force: true });
});

describe("track-cleanup", () => {
  test("check: only the steps with something to do, in order, with what each would lose", async () => {
    expect(await check("1")).toEqual({
      endReason: "gestoppt",
      steps: [
        {
          id: "session",
          title: "Lauf-Sitzung schließen",
          detail: "die omp-Sitzung „Sandcastle shop · #30“ samt ihrem Space",
          loss: null,
        },
        { id: "stack", title: "Testserver abbauen", detail: "Stack pr-412 auf workr", loss: null },
        {
          id: "pr",
          title: "Pull Request schließen",
          detail: "#412 „Story 30“ · Entwurf · ohne Merge",
          loss: null,
        },
        {
          id: "worktree",
          title: "Arbeitsordner und Branch entfernen",
          detail: `${BRANCH} · lokal und auf GitHub`,
          loss: null,
        },
        {
          id: "story",
          title: "Story zurück nach „Bereit“",
          detail: "#3, #5 verlassen Spur 1 samt Queue-Label – zurück nach „Bereit“",
          loss: null,
        },
      ],
    });
    // a changed file, a commit only here, a PR out of draft; the session is gone already
    writeFileSync(join(wt, "notes.txt"), "draft\n");
    writeFileSync(join(wt, "feature.txt"), "y\n");
    git(wt, "commit", "-q", "-am", "more");
    draft = false;
    const gone = { ...deps, herdr: async (a: string[]) => (a[1] === "list" ? {} : herdr(a)) };
    const later = await check("1", gone);
    expect(later.steps.map((s) => [s.id, s.loss])).toEqual([
      ["stack", null],
      ["pr", "#412 ist kein Entwurf mehr – wird ohne Merge geschlossen."],
      ["worktree", "1 Datei geändert und 1 Commit nicht gepusht – geht verloren."],
      ["story", null],
    ]);
  });

  test("refused: a run still going, and a chosen step with a loss that was not confirmed", async () => {
    lock("3", "w9:p3", [10], { endedMin: null });
    await expect(check("3", { ...deps, agents: [agent("w9:p3", "working")] })).rejects.toThrow(
      "läuft noch",
    );
    await expect(cleanup("1", ["pr", "story"], ["story"])).rejects.toThrow(
      "Pull Request schließen: erst „Trotzdem verwerfen“ ankreuzen",
    );
    expect((await tracks()).find((t) => t.id === "1")?.cleanup).toBeNull();
  });

  test("the job runs the chosen steps in order; the story is back in „Bereit“ and the track forgets the run", async () => {
    const { cleanup: queued } = await cleanup(
      "1",
      ["session", "stack", "pr", "worktree", "story"],
      ["pr", "worktree"],
    );
    expect(queued).toMatchObject({
      phase: "queued",
      step: 1,
      of: 5,
      label: "Lauf-Sitzung schließen – die omp-Sitzung „Sandcastle shop · #30“ samt ihrem Space …",
      error: null,
      log: null,
    });
    expect((await tracks()).find((t) => t.id === "1")?.cleanup).toMatchObject({ phase: "queued" });
    await work();
    expect(calls).toEqual([
      "herdr workspace close w9",
      "teardown yarn workr:destroy --pr 412 --yes",
      "gh pr close 412",
      "close space w10",
      "git worktree",
      "git branch",
      "git push",
      "gh issue edit 3 --remove-label Warteschlange",
      "gh issue edit 5 --remove-label Warteschlange",
    ]);
    expect(existsSync(wt)).toBe(false);
    expect(git(shop, "branch", "--list", BRANCH)).toBe("");
    expect(git(origin, "branch", "--list", BRANCH)).toBe("");
    const q = readQueue(join(shop, ".git"));
    expect(q.tracks[0]).toEqual({ id: "1", segments: [[9]], auto: false, halt: null, ran: null });
    expect(Object.keys(q.tickets)).toEqual(["9"]);
    expect(existsSync(join(tracksDir, "acme__shop__1.json"))).toBe(false);
    expect((await tracks()).some((t) => t.id === "1")).toBe(false);
  });

  test("a failing step leaves the job failed at that step with its log; retry goes on from there", async () => {
    lock("2", "w9:p2", [8]);
    panes.push({ pane_id: "w9:p2", workspace_id: "w8", cwd: shop });
    paneCloseFails = true;
    expect((await check("2")).steps.map((s) => s.id)).toEqual(["session", "story"]);
    await cleanup("2", ["session", "story"]);
    await work();
    const failed = (await tracks()).find((t) => t.id === "2")?.cleanup;
    expect(failed).toMatchObject({
      phase: "failed",
      step: 1,
      of: 2,
      label: "Lauf-Sitzung schließen – die omp-Sitzung w9:p2",
    });
    expect(failed?.error).toContain("pane busy: still answering");
    const log = (await sandcastle(
      { op: "log", path: failed?.log ?? "" },
      { ...deps, cleanups: () => trackCleanups(deps) },
    )) as { text: string };
    expect(log.text).toContain("Fehler: pane busy");
    // the story is still on the track
    expect(readQueue(join(shop, ".git")).tracks[1]?.segments).toEqual([[8]]);

    paneCloseFails = false;
    const retried = (await trackClean(
      { op: "track-cleanup-retry", slug: SLUG, track: "2" },
      deps,
    )) as { cleanup: TrackCleanup };
    expect(retried.cleanup).toMatchObject({ phase: "queued", step: 1, error: null });
    await work();
    expect(calls.slice(-2)).toEqual([
      "close pane w9:p2",
      "gh issue edit 8 --remove-label Warteschlange",
    ]);
    expect(readQueue(join(shop, ".git")).tracks[1]?.segments).toEqual([]);
    expect((await tracks()).some((t) => t.id === "2")).toBe(false);
  });

  test("dismiss drops a failed job; the track stays as it was", async () => {
    lock("4", "w9:p4", [12]);
    panes.push({ pane_id: "w9:p4", workspace_id: "w8", cwd: shop });
    paneCloseFails = true;
    await cleanup("4", ["session", "story"]);
    await work();
    const failed = (await tracks()).find((t) => t.id === "4")?.cleanup;
    expect(failed?.phase).toBe("failed");
    expect(await trackClean({ op: "track-cleanup-dismiss", slug: SLUG, track: "4" }, deps)).toEqual(
      { cleanup: null },
    );
    expect((await tracks()).find((t) => t.id === "4")?.cleanup).toBeNull();
    expect(existsSync(failed?.log ?? "")).toBe(false);
    expect(readQueue(join(shop, ".git")).tracks[3]?.segments).toEqual([[12]]);
    paneCloseFails = false;
  });

  test("status lists a run ended days ago while its story is on the track, the track halted on it, or its cleanup lasts", async () => {
    const q = JSON.parse(readFileSync(queueFile, "utf8")) as { tracks: unknown[] };
    const others = q.tracks;
    lock("5", "w9:p5", [20], { endedMin: 3 * 24 * 60 });
    queue([...others, { id: "5", segments: [], auto: false }]);
    expect((await tracks()).some((t) => t.id === "5")).toBe(false);
    queue([...others, { id: "5", segments: [[20]], auto: false }]);
    expect((await tracks()).find((t) => t.id === "5")).toMatchObject({ cleanup: null });
    queue([
      ...others,
      { id: "5", segments: [], auto: false, halt: { reason: "x", at: ago(5000) } },
    ]);
    expect((await tracks()).find((t) => t.id === "5")).toMatchObject({ cleanup: null });
    await cleanup("5", ["story"]);
    queue([...others, { id: "5", segments: [], auto: false }]);
    expect((await tracks()).find((t) => t.id === "5")?.cleanup).toMatchObject({
      phase: "queued",
      step: 1,
      of: 1,
    });
    await work();
    expect((await tracks()).some((t) => t.id === "5")).toBe(false);
  });

  test("a pane herdr gave to another space is left alone: no session step, and a job's step skips it", async () => {
    // w7 is someone's own space now: no sandcastle mark
    lock("6", "w7:p1", [30]);
    spaces.push({ workspace_id: "w7", label: "mein Space", cwd: shop });
    panes.push({ pane_id: "w7:p1", workspace_id: "w7", cwd: shop });
    expect((await check("6")).steps.map((s) => s.id)).toEqual(["story"]);
    // the run's own space when checked, gone and its id given to someone else by the time the job runs
    lock("7", "w11:p1", [31]);
    recordOrigin("w11", "sandcastle");
    spaces.push({ workspace_id: "w11", label: "Sandcastle shop · #31", cwd: shop });
    panes.push({ pane_id: "w11:p1", workspace_id: "w11", cwd: shop });
    expect((await check("7")).steps.map((s) => s.id)).toEqual(["session", "story"]);
    await cleanup("7", ["session"]);
    recordTidy({ origins: [], prs: [], labels: [], runs: [], gone: ["w11"] });
    const before = calls.length;
    await work();
    expect(calls.slice(before)).toEqual([]);
    expect(trackCleanups(deps).has(`${SLUG}#7`)).toBe(false);
  });

  test("a new run on the track: advance waits for its cleanup, and a cleanup meeting a newer lock touches nothing", async () => {
    lock("8", "w9:p8", [40]);
    const { tracks: others } = JSON.parse(readFileSync(queueFile, "utf8")) as { tracks: unknown[] };
    queue([...others, { id: "8", segments: [[40]], auto: true }]);
    await cleanup("8", ["story"]);
    expect(await sandcastle({ op: "advance", slug: SLUG, track: "8" }, deps)).toEqual({
      started: false,
      reason: CLEANING,
    });
    // a start won the race anyway (or a failed cleanup is retried after one): the lock is the newer run's
    const file = join(tracksDir, "acme__shop__8.json");
    writeFileSync(
      file,
      JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), id: "run-8-new" }),
    );
    const before = calls.length;
    await work();
    const failed = trackCleanups(deps).get(`${SLUG}#8`);
    expect(failed?.phase).toBe("failed");
    expect(failed?.error).toBe(
      "Story zurück nach „Bereit“: Auf Spur 8 läuft inzwischen ein neuer Lauf – dieses Aufräumen galt dem vorigen und hält an. Verwerfen.",
    );
    expect(calls.slice(before)).toEqual([]);
    expect(readQueue(join(shop, ".git")).tracks.find((t) => t.id === "8")).toMatchObject({
      segments: [[40]],
      auto: true,
    });
    expect(existsSync(file)).toBe(true);
  });

  test("the project's own default branch is never the run's to delete", async () => {
    const wtDev = join(root, ".herdr", "worktrees", "shop", "dev");
    git(shop, "worktree", "add", "-q", "-b", "dev", wtDev);
    git(wtDev, "push", "-q", "-u", "origin", "dev");
    lock("9", "w9:p9", [42], { cwd: wtDev });
    expect((await check("9")).steps.find((s) => s.id === "worktree")?.detail).toBe(
      `${wtDev} · lokal`,
    );
  });
});
