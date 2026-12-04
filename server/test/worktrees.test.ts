import { afterAll, describe, expect, test } from "bun:test";
import {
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
import {
  classifyTool,
  githubSlug,
  isTidy,
  parseDu,
  parsePorcelain,
  removeRefusal,
  worktrees,
} from "../src/worktrees";

const NOW = Date.parse("2026-12-03T12:00:00Z");
const DAY = 24 * 3600_000;

describe("parsePorcelain", () => {
  test("main, linked, detached, locked and prunable entries", () => {
    const out = [
      "worktree /Users/m/projects/tendr",
      "HEAD 2ed55222cf99d6613b45de02002edb683e95164d",
      "branch refs/heads/main",
      "",
      "worktree /Users/m/.herdr/worktrees/tendr/3653",
      "HEAD 44c2ed0472123a25d73cc12809c3febfe3113495",
      "branch refs/heads/feature/queue-2026-11-30-1318",
      "",
      "worktree /Users/m/orca/workspaces/tendr/probe",
      "HEAD 1111111111111111111111111111111111111111",
      "detached",
      "locked agent is running",
      "",
      "worktree /tmp/gone",
      "HEAD 2222222222222222222222222222222222222222",
      "branch refs/heads/old",
      "prunable gitdir file points to non-existent location",
      "",
    ].join("\n");
    expect(parsePorcelain(out)).toEqual([
      {
        path: "/Users/m/projects/tendr",
        head: "2ed55222cf99d6613b45de02002edb683e95164d",
        branch: "main",
        bare: false,
      },
      {
        path: "/Users/m/.herdr/worktrees/tendr/3653",
        head: "44c2ed0472123a25d73cc12809c3febfe3113495",
        branch: "feature/queue-2026-11-30-1318",
        bare: false,
      },
      {
        path: "/Users/m/orca/workspaces/tendr/probe",
        head: "1111111111111111111111111111111111111111",
        branch: null,
        bare: false,
        locked: "agent is running",
      },
      {
        path: "/tmp/gone",
        head: "2222222222222222222222222222222222222222",
        branch: "old",
        bare: false,
        prunable: "gitdir file points to non-existent location",
      },
    ]);
  });

  test("a bare main repo and a lock without reason", () => {
    const out =
      "worktree /srv/repo.git\nbare\n\nworktree /srv/wt\nHEAD abc\nbranch refs/heads/x\nlocked\n";
    const [main, wt] = parsePorcelain(out);
    expect(main?.bare).toBe(true);
    expect(wt?.locked).toBe("");
  });
});

describe("classifyTool", () => {
  const home = "/Users/m";
  test.each([
    ["/Users/m/.herdr/worktrees/tendr/3653", "herdr"],
    ["/Users/m/projects/tendr/.herdr/worktrees/x", "herdr"],
    ["/Users/m/projects/tendr/.sandcastle/worktrees/tendr-1128", "sandcastle"],
    ["/Users/m/orca/workspaces/tendr/bestellschluss", "orca"],
    ["/Users/m/.orca/worktrees/tendr/x", "orca"],
    ["/Users/m/.buzz/worktrees/magicfink/task-41", "buzz"],
    ["/Users/m/buzz-workspaces/magicfink/task-41", "buzz"],
    ["/Users/m/conductor/workspaces/hollr/lisbon", "conductor"],
    ["/Users/m/.codex/worktrees/a1f3/hollr", "codex"],
    ["/Users/m/projects/hollr/.claude/worktrees/fix", "claude"],
    ["/Users/m/.cursor/worktrees/hollr/abc", "cursor"],
    ["/Users/m/projects/tendr-hotfix", "manual"],
    // a project merely named like a tool is the user's own
    ["/Users/m/projects/orca/feature-x", "manual"],
  ] as const)("%s → %s", (path, tool) => {
    expect(classifyTool(path, home)).toBe(tool);
  });

  test("a space Hollr opened for a Sandcastle run makes it Sandcastle's", () => {
    expect(classifyTool("/Users/m/.herdr/worktrees/tendr/3653", home, "sandcastle")).toBe(
      "sandcastle",
    );
  });
});

describe("isTidy (aufräumbar)", () => {
  const base = {
    dirty: 0,
    unpushed: 0,
    merged: false,
    missing: false,
    lastChange: NOW - 3 * DAY,
  };
  test("merged into the default branch and untouched for a day", () => {
    expect(isTidy({ ...base, merged: true }, NOW)).toBe(true);
    expect(isTidy({ ...base, merged: true, lastChange: NOW - 3600_000 }, NOW)).toBe(false);
  });
  test("its PR merged or closed – an open PR keeps it", () => {
    expect(isTidy({ ...base, pr: { n: 1, state: "merged" } }, NOW)).toBe(true);
    expect(isTidy({ ...base, pr: { n: 1, state: "closed" } }, NOW)).toBe(true);
    expect(isTidy({ ...base, merged: true, pr: { n: 1, state: "open" } }, NOW)).toBe(false);
  });
  test("never with unsaved work, own commits, a space in it, a lock", () => {
    const done = { ...base, pr: { n: 1, state: "merged" as const } };
    expect(isTidy({ ...done, dirty: 2 }, NOW)).toBe(false);
    expect(isTidy({ ...done, unpushed: 1 }, NOW)).toBe(false);
    expect(isTidy({ ...done, space: { id: "w1" } }, NOW)).toBe(false);
    expect(isTidy({ ...done, locked: "" }, NOW)).toBe(false);
  });
  test("a folder that is gone is (git only forgets it); a folder git forgot never is", () => {
    expect(isTidy({ ...base, missing: true }, NOW)).toBe(true);
    expect(isTidy({ ...base, merged: true, orphan: true }, NOW)).toBe(false);
  });
  test("neither merged nor a PR: stays", () => {
    expect(isTidy(base, NOW)).toBe(false);
  });
});

describe("removeRefusal", () => {
  const clean = { main: false, missing: false, loss: { dirty: 0, unpushed: 0 } };
  test("a clean worktree may go", () => {
    expect(removeRefusal(clean, false)).toBeNull();
  });
  test("losses need force", () => {
    const lossy = { ...clean, loss: { dirty: 3, unpushed: 2 } };
    expect(removeRefusal(lossy, false)).toBe(
      "3 ungespeicherte Änderungen und 2 Commits nicht gepusht – gingen verloren, erst bestätigen",
    );
    expect(removeRefusal(lossy, true)).toBeNull();
  });
  test("main checkout, missing folder, lock and a working space refuse even with force", () => {
    expect(removeRefusal({ ...clean, main: true }, true)).toContain("Hauptordner");
    expect(removeRefusal({ ...clean, missing: true }, true)).toContain("fehlt");
    expect(removeRefusal({ ...clean, locked: "agent" }, true)).toContain("gesperrt (agent)");
    expect(removeRefusal({ ...clean, space: { label: "PR 3809" } }, true)).toContain("„PR 3809“");
  });
});

describe("parseDu", () => {
  test("total and heavy folders by name, nested ones counted once", () => {
    const out = [
      "2400000\t/w/node_modules",
      "100\t/w/node_modules/.bin",
      "50000\t/w/node_modules/x/node_modules",
      "300000\t/w/apps/web/node_modules",
      "20000\t/w/apps/web/.next",
      "4000\t/w/src",
      "3000000\t/w",
    ].join("\n");
    expect(parseDu(out, "/w/")).toEqual({
      size: 3000000 * 1024,
      heavy: [
        { name: "node_modules", size: 2700000 * 1024 },
        { name: ".next", size: 20000 * 1024 },
      ],
      dirs: [
        { name: "node_modules", path: "node_modules", size: 2400000 * 1024 },
        { name: "node_modules", path: "apps/web/node_modules", size: 300000 * 1024 },
        { name: ".next", path: "apps/web/.next", size: 20000 * 1024 },
      ],
    });
  });

  test("a main checkout's build folders one by one, deep ones included (depth 3)", () => {
    const out = [
      "12582912\t/r/desktop/src-tauri/target",
      "8000\t/r/desktop/src-tauri/target/debug",
      "524288\t/r/desktop/node_modules",
      "307200\t/r/ios/build",
      "13631488\t/r",
    ].join("\n");
    expect(parseDu(out, "/r").dirs.map((d) => `${d.path} ${d.size / 1024 ** 2} MB`)).toEqual([
      "desktop/src-tauri/target 12288 MB",
      "desktop/node_modules 512 MB",
      "ios/build 300 MB",
    ]);
  });
});

test("githubSlug", () => {
  expect(githubSlug("git@github.com:sensedrive/tendr.git\n")).toBe("sensedrive/tendr");
  expect(githubSlug("https://github.com/sensedrive/hollr")).toBe("sensedrive/hollr");
  expect(githubSlug("https://gitlab.com/a/b.git")).toBeUndefined();
});

// ── against real git ─────────────────────────────────────────────────────────────────────────────

describe("check / remove with git", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "hollr-wt-")));
  const prevState = Bun.env.HOLLR_STATE_DIR;
  Bun.env.HOLLR_STATE_DIR = join(tmp, "state");
  afterAll(() => {
    if (prevState === undefined) delete Bun.env.HOLLR_STATE_DIR;
    else Bun.env.HOLLR_STATE_DIR = prevState;
    rmSync(tmp, { recursive: true, force: true });
  });
  const env = {
    ...Bun.env,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@t",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@t",
  };
  const sh = (cwd: string, ...args: string[]) => {
    const r = Bun.spawnSync(["git", ...args], { cwd, env, stdout: "pipe", stderr: "pipe" });
    if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.toString();
  };
  const origin = join(tmp, "origin.git");
  const main = join(tmp, "repo");
  sh(tmp, "init", "--bare", "-b", "main", origin);
  sh(tmp, "clone", origin, main);
  sh(main, "commit", "--allow-empty", "-m", "start");
  sh(main, "push", "origin", "HEAD:main");
  sh(main, "fetch");
  sh(main, "remote", "set-head", "origin", "main");

  /** herdr with one space working in `busy` */
  const herdr = (busy?: string) => async (args: string[]) =>
    args[0] === "workspace"
      ? {
          workspaces: busy
            ? [
                {
                  workspace_id: "w7",
                  label: "PR 3809",
                  number: 1,
                  worktree: { checkout_path: busy },
                },
              ]
            : [],
        }
      : { panes: [] };
  /** what the gate started in the background: the request each detached `hollr gate` got (refresh / work) */
  let started: string[] = [];
  const spawn = (_cmd: string[], opts: { stdin?: string }) => {
    started.push(JSON.parse(readFileSync(opts.stdin ?? "", "utf8")).op);
  };
  const deps = (busy?: string) => ({ cli: ["hollr"], exec: herdr(busy), now: NOW, spawn });
  type Job = {
    op: string;
    path: string;
    phase: string;
    force: boolean;
    deleteBranch: boolean;
    error?: string;
  };
  const jobs = async () => {
    const view = (await worktrees({ op: "scan" }, deps())) as { jobs: Job[] };
    return view.jobs;
  };
  const jobsDir = join(tmp, "state", "worktrees", "jobs");

  test("unsaved files and own commits are listed, and refused until forced", async () => {
    const wt = join(tmp, "wt-lossy");
    sh(main, "worktree", "add", "-b", "feature/lossy", wt);
    sh(wt, "commit", "--allow-empty", "-m", "nur hier");
    writeFileSync(join(wt, "notes.md"), "x\n");

    const info = (await worktrees({ op: "check", path: wt }, deps())) as {
      dirty: number;
      files: string[];
      unpushed: number;
      commits: { subject: string }[];
      blocked: string | null;
      branchDeletable: boolean;
    };
    expect(info.dirty).toBe(1);
    expect(info.files).toEqual(["?? notes.md"]);
    expect(info.unpushed).toBe(1);
    expect(info.commits.map((c) => c.subject)).toEqual(["nur hier"]);
    expect(info.blocked).toBeNull();
    expect(info.branchDeletable).toBe(true);

    await expect(worktrees({ op: "remove", path: wt }, deps())).rejects.toThrow(
      "1 ungespeicherte Änderung und 1 Commit nicht gepusht",
    );
    expect(existsSync(wt)).toBe(true);

    const queued = (await worktrees(
      { op: "remove", path: wt, force: true, deleteBranch: true },
      deps(),
    )) as { job: Job };
    // answered before anything is removed: the worker does that
    expect(queued.job).toMatchObject({ phase: "queued", force: true, deleteBranch: true });
    expect(existsSync(wt)).toBe(true);
    await worktrees({ op: "work" }, deps());
    expect(existsSync(wt)).toBe(false);
    expect(sh(main, "branch", "--list", "feature/lossy").trim()).toBe("");
    expect(await jobs()).toEqual([]);
  });

  test("a clean merged worktree goes without force; a space working in one blocks it", async () => {
    const wt = join(tmp, "wt-done");
    sh(main, "worktree", "add", "-b", "feature/done", wt);
    await expect(worktrees({ op: "remove", path: wt }, deps(wt))).rejects.toThrow(
      "Der Space „PR 3809“ arbeitet darin",
    );
    await worktrees({ op: "remove", path: wt, deleteBranch: true }, deps());
    await worktrees({ op: "work" }, deps());
    expect(existsSync(wt)).toBe(false);
    expect(sh(main, "branch", "--list", "feature/done").trim()).toBe("");
  });

  test("a removal is a background job: queued, the worker started, shown by scan, gone when done", async () => {
    started = [];
    const wt = join(tmp, "wt-job");
    sh(main, "worktree", "add", "-b", "feature/job", wt);
    await worktrees({ op: "remove", path: wt }, deps());
    expect(started).toContain("work");
    expect((await jobs()).map((j) => [j.path, j.phase])).toEqual([[wt, "queued"]]);
    // asked again while it waits: no second removal
    await expect(worktrees({ op: "remove", path: wt }, deps())).rejects.toThrow(
      "Wird schon entfernt",
    );
    await worktrees({ op: "work" }, deps());
    expect(existsSync(wt)).toBe(false);
    expect(await jobs()).toEqual([]);
  });

  test("a removal the worker can't do fails on its row; retry checks again, dismiss drops it", async () => {
    const wt = join(tmp, "wt-locked");
    sh(main, "worktree", "add", "-b", "feature/locked", wt);
    await worktrees({ op: "remove", path: wt }, deps());
    // locked after the confirmation: the worker checks once more
    sh(main, "worktree", "lock", "--reason", "agent runs", wt);
    await worktrees({ op: "work" }, deps());
    const [failed] = await jobs();
    expect(failed).toMatchObject({ path: wt, phase: "failed" });
    expect(failed?.error).toContain("gesperrt (agent runs)");
    expect(existsSync(wt)).toBe(true);

    await expect(worktrees({ op: "retry", path: wt }, deps())).rejects.toThrow("gesperrt");
    expect((await jobs())[0]?.phase).toBe("failed");
    sh(main, "worktree", "unlock", wt);
    await worktrees({ op: "retry", path: wt }, deps());
    expect((await jobs())[0]?.phase).toBe("queued");
    await worktrees({ op: "work" }, deps());
    expect(existsSync(wt)).toBe(false);

    // a refused one from „Aufräumbare entfernen“ becomes a failed job; dismiss takes it away
    const busy = join(tmp, "wt-busy");
    sh(main, "worktree", "add", "-b", "feature/busy", busy);
    writeFileSync(join(busy, "draft.md"), "x\n");
    const cacheDir = join(tmp, "state", "worktrees");
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      join(cacheDir, "scan.json"),
      JSON.stringify({
        version: 1,
        host: "h",
        at: NOW,
        repos: [{ root: main, name: "repo" }],
        worktrees: [{ path: busy, repo: main, branch: "feature/busy", head: "", tool: "manual" }],
      }),
    );
    expect(await worktrees({ op: "bulk", paths: [busy], deleteBranch: true }, deps())).toEqual({
      ok: true,
      queued: 0,
      failed: 1,
    });
    expect((await jobs())[0]?.error).toContain("1 ungespeicherte Änderung");
    await worktrees({ op: "dismiss", path: busy }, deps());
    expect(await jobs()).toEqual([]);
    expect(existsSync(busy)).toBe(true);
  });

  test("a removal whose worker died turns into a failure that says so", async () => {
    mkdirSync(jobsDir, { recursive: true });
    writeFileSync(
      join(jobsDir, "dead.json"),
      JSON.stringify({
        op: "remove",
        path: join(tmp, "wt-orphaned-job"),
        repo: main,
        branch: "x",
        phase: "removing",
        startedAt: NOW - 60_000,
        at: NOW - 60_000,
        deleteBranch: false,
        force: false,
        // no such process
        pid: 2 ** 22 + 12345,
      }),
    );
    const [job] = await jobs();
    expect(job).toMatchObject({ phase: "failed" });
    expect(job?.error).toContain("Hintergrundprozess endete");
    rmSync(join(jobsDir, "dead.json"));
  });

  test("the main checkout is never removed", async () => {
    await expect(worktrees({ op: "remove", path: main, force: true }, deps())).rejects.toThrow(
      "Hauptordner",
    );
    expect(existsSync(main)).toBe(true);
  });

  test("a list older than git: removed meanwhile, or forgotten while the folder stays – said so, cache updated", async () => {
    const scanFile = join(tmp, "state", "worktrees", "scan.json");
    const cache = (...paths: string[]) => {
      mkdirSync(join(tmp, "state", "worktrees"), { recursive: true });
      const row = (path: string) => ({
        path,
        repo: main,
        branch: "feature/x",
        head: "abc",
        tool: "manual",
      });
      // the cache's own format version (worktrees.ts VERSION)
      const scan = {
        version: 1,
        host: "h",
        at: NOW,
        repos: [{ root: main, name: "repo" }],
        worktrees: paths.map(row),
      };
      writeFileSync(scanFile, JSON.stringify(scan));
    };
    const cached = () =>
      (
        JSON.parse(readFileSync(scanFile, "utf8")) as {
          worktrees: { path: string; orphan?: boolean }[];
        }
      ).worktrees;

    const gone = join(tmp, "wt-gone");
    sh(main, "worktree", "add", "-b", "feature/gone", gone);
    const forgotten = join(tmp, "wt-forgotten");
    sh(main, "worktree", "add", "-b", "feature/forgotten", forgotten);
    cache(gone, forgotten);
    // a ticket closed in a terminal; git's own entry of the other one pruned away
    sh(main, "worktree", "remove", gone);
    rmSync(join(main, ".git", "worktrees", "wt-forgotten"), { recursive: true, force: true });

    await expect(worktrees({ op: "check", path: gone }, deps())).rejects.toThrow("schon entfernt");
    await expect(worktrees({ op: "remove", path: forgotten, force: true }, deps())).rejects.toThrow(
      "git hat diesen Worktree vergessen",
    );
    expect(existsSync(forgotten)).toBe(true);
    expect(cached()).toEqual([expect.objectContaining({ path: forgotten, orphan: true })]);
  });
});
