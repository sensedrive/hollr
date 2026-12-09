import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CleanJob, JobQueue } from "../src/cleanupjobs";
import { jobBase } from "../src/sandcastlesetup";
import { type JobsRequest, type ServerJob, serverJobs } from "../src/serverjobs";

// one machine whose stores hold a job of every kind; nothing runs: no worker is started (no cli)
const root = mkdtempSync(join(tmpdir(), "hollr-jobs-"));
const state = join(root, "state");
const saved = { HOME: Bun.env.HOME, HOLLR_STATE_DIR: Bun.env.HOLLR_STATE_DIR };
const NOW = Date.now();
const STARTED = new Date(NOW - 60_000).toISOString();
const SLUG = "acme/shop";
const REPO = join(root, "code", "shop");
const GIT_KEY = `local|${REPO}|feature/a|b`;
const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");

function put(file: string, data: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
}

const queue = (kind: string) => new JobQueue(kind, async () => {});
const cleanJob = (over: Pick<CleanJob, "key" | "label"> & Partial<CleanJob>): CleanJob => ({
  phase: "failed",
  startedAt: NOW - 60_000,
  at: NOW - 30_000,
  ...over,
});

const deps = {
  cli: [] as string[],
  now: NOW,
  spawn: () => {
    throw new Error("no worker in tests");
  },
};
const call = <T>(req: JobsRequest) => serverJobs(req, deps) as Promise<T>;
const list = async () => (await call<{ jobs: ServerJob[] }>({ op: "list", slugs: [SLUG] })).jobs;
const pick = (jobs: ServerJob[], kind: string, id: string) =>
  jobs.find((j) => j.kind === kind && j.id === id);

beforeAll(async () => {
  Bun.env.HOME = root;
  Bun.env.HOLLR_STATE_DIR = state;
  // the project scan is cached: listing never searches the disk here
  put(join(state, "sandcastle", "projects.json"), {
    version: 4,
    at: NOW,
    projects: [],
    checkouts: [],
  });
  const gone = Bun.spawn(["true"]);
  await gone.exited;
  queue("docker").write(
    cleanJob({ key: "image:sha256:abc", label: "Image shop:old", error: lines(12) }),
  );
  // its worker died: the apps see it as failed
  queue("caches").write(
    cleanJob({ key: "cache:bun", label: "bun: bun pm cache rm", phase: "running", pid: gone.pid }),
  );
  queue("gitclean").write(
    cleanJob({
      key: GIT_KEY,
      label: "shop: Branch feature/a|b",
      phase: "running",
      pid: process.pid,
      at: NOW,
    }),
  );
  put(
    join(
      state,
      "worktrees",
      "jobs",
      `${createHash("sha1").update(`prune\n${REPO}`).digest("hex").slice(0, 16)}.json`,
    ),
    {
      op: "prune",
      path: REPO,
      repo: REPO,
      branch: null,
      phase: "failed",
      startedAt: NOW - 60_000,
      at: NOW - 30_000,
      deleteBranch: false,
      force: false,
      error: "fatal: not a git repository",
    },
  );
  put(join(state, "procs", "jobs", "4242.json"), {
    pid: 4242,
    started: 1,
    name: "node",
    signal: "TERM",
    phase: "failed",
    startedAt: NOW - 60_000,
    at: NOW - 30_000,
    rss: 1,
    targets: [{ pid: 4242, started: 1 }],
    left: [4242],
    error: "Läuft nach 10 s noch: 1 von 1 Prozessen (PID 4242).",
  });
  const clone = jobBase(SLUG, "clone");
  put(`${clone}.json`, { pid: gone.pid, startedAt: STARTED });
  put(`${clone}.exit`, "128\n");
  put(`${clone}.log`, `${lines(30)}\n`);
  const install = jobBase(SLUG, "install");
  put(`${install}.json`, { pid: gone.pid, startedAt: STARTED });
  put(`${install}.exit`, "0\n");
  put(`${install}.log`, "Done in 4s\n");
  // where tools.ts keeps an update's pid, exit code and log
  const omp = join(root, ".local", "state", "hollr", "tools", "omp");
  put(`${omp}.pid`, String(gone.pid));
  put(`${omp}.exit`, "1\n");
  put(`${omp}.log`, "downloading\nerror: no space left on device\n");
});

afterAll(() => {
  Bun.env.HOME = saved.HOME;
  Bun.env.HOLLR_STATE_DIR = saved.HOLLR_STATE_DIR;
  rmSync(root, { recursive: true, force: true });
});

describe("hollr gate jobs", () => {
  test("list: every store's jobs with kind, id, label, state, progress and a failure's output tail", async () => {
    const jobs = await list();
    expect(pick(jobs, "docker", "image:sha256:abc")).toEqual({
      kind: "docker",
      id: "image:sha256:abc",
      label: "Image shop:old",
      state: "failed",
      startedAt: STARTED,
      error: lines(12).split("\n").slice(-8).join("\n"),
    });
    // running in its file, but the worker is gone: failed, as the apps show it – and stored so
    const cache = pick(jobs, "caches", "cache:bun");
    expect(cache?.state).toBe("failed");
    expect(cache?.error).toContain("Hintergrundprozess endete");
    expect(queue("caches").get("cache:bun")?.phase).toBe("failed");
    expect(pick(jobs, "gitclean", GIT_KEY)).toEqual({
      kind: "gitclean",
      id: GIT_KEY,
      label: "shop: Branch feature/a|b",
      state: "running",
      progress: "running",
      startedAt: STARTED,
    });
    expect(pick(jobs, "worktrees", REPO)).toMatchObject({
      label: `Verwaiste Worktree-Einträge entfernen: ${REPO}`,
      state: "failed",
      error: "fatal: not a git repository",
    });
    expect(pick(jobs, "procs", "4242")).toMatchObject({
      label: "Prozess beenden: node (PID 4242, TERM)",
      state: "failed",
    });
    expect(pick(jobs, "setup", "acme/shop:clone")).toEqual({
      kind: "setup",
      id: "acme/shop:clone",
      label: "acme/shop: Repo klonen",
      state: "failed",
      startedAt: STARTED,
      exit: 128,
      error: lines(30).split("\n").slice(-8).join("\n"),
    });
    expect(pick(jobs, "setup", "acme/shop:install")).toMatchObject({ state: "done", exit: 0 });
    expect(pick(jobs, "tools", "omp")).toMatchObject({
      label: "Werkzeug installieren / aktualisieren: omp",
      state: "failed",
      exit: 1,
      error: "downloading\nerror: no space left on device",
    });
    // steps that never ran have no job
    expect(jobs.filter((j) => j.kind === "upkeep")).toEqual([]);
    await expect(call({ op: "list", slugs: "acme/shop" })).rejects.toThrow("slugs");
  });

  test("output: the whole log of a step or update, what a cleanup failure left", async () => {
    const clone = await call<{ job: ServerJob; output: string; truncated?: boolean }>({
      op: "output",
      kind: "setup",
      id: "acme/shop:clone",
    });
    expect(clone.job.state).toBe("failed");
    expect(clone.output).toBe(lines(30));
    expect(clone.truncated).toBeUndefined();
    const docker = await call<{ output: string }>({
      op: "output",
      kind: "docker",
      id: "image:sha256:abc",
    });
    expect(docker.output).toBe(lines(12));
    const tool = await call<{ output: string }>({ op: "output", kind: "tools", id: "omp" });
    expect(tool.output).toBe("downloading\nerror: no space left on device");
    // a longer log keeps its end
    put(`${jobBase(SLUG, "install")}.log`, `start\n${"x".repeat(160_000)}\nend\n`);
    const long = await call<{ output: string; truncated?: boolean }>({
      op: "output",
      kind: "setup",
      id: "acme/shop:install",
    });
    expect(long.truncated).toBe(true);
    expect(long.output.length).toBe(150_000);
    expect(long.output.endsWith("x\nend")).toBe(true);

    await expect(call({ op: "output", kind: "docker", id: "image:none" })).rejects.toThrow(
      "gibt es nicht",
    );
    // a step's id names its kind: clone is setup, not upkeep
    await expect(call({ op: "output", kind: "upkeep", id: "acme/shop:clone" })).rejects.toThrow(
      "gibt es nicht",
    );
    await expect(call({ op: "output", kind: "builds", id: "x" })).rejects.toThrow(
      "Unbekannte Auftragsart",
    );
  });

  test("retry: the store's own retry for a failed cleanup job, nothing else", async () => {
    const r = await call<{ ok: boolean; job: { phase: string } }>({
      op: "retry",
      kind: "worktrees",
      id: REPO,
    });
    expect(r).toMatchObject({ ok: true, job: { op: "prune", path: REPO, phase: "queued" } });
    expect(pick(await list(), "worktrees", REPO)).toMatchObject({
      state: "running",
      progress: "queued",
    });
    await expect(call({ op: "retry", kind: "gitclean", id: GIT_KEY })).rejects.toThrow(
      "Kein fehlgeschlagener Auftrag",
    );
    // steps and updates are started again by their own request
    await expect(call({ op: "retry", kind: "setup", id: "acme/shop:clone" })).rejects.toThrow(
      "kein eigenes",
    );
    await expect(call({ op: "retry", kind: "tools", id: "omp" })).rejects.toThrow("kein eigenes");
    expect(existsSync(`${jobBase(SLUG, "clone")}.exit`)).toBe(true);
  });

  test("dismiss: drops a failed job from its store, never one that runs", async () => {
    const dismiss = (kind: string, id: string) =>
      call<{ ok: boolean }>({ op: "dismiss", kind, id });
    expect(await dismiss("caches", "cache:bun")).toEqual({ ok: true });
    expect(await dismiss("procs", "4242")).toEqual({ ok: true });
    const jobs = await list();
    expect(pick(jobs, "caches", "cache:bun")).toBeUndefined();
    expect(pick(jobs, "procs", "4242")).toBeUndefined();
    await expect(call({ op: "dismiss", kind: "gitclean", id: GIT_KEY })).rejects.toThrow(
      "läuft noch",
    );
    expect(pick(await list(), "gitclean", GIT_KEY)?.state).toBe("running");
    await expect(call({ op: "dismiss", kind: "tools", id: "omp" })).rejects.toThrow(
      "nicht verwerfen",
    );
  });
});
