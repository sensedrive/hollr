import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  artifactOf,
  artifacts,
  type FolderFacts,
  folderRefusal,
  groupProcs,
  manifestFor,
  openSummary,
  processesIn,
  procRole,
  RECENT_MS,
  rootRefusal,
} from "../src/artifacts";

const NOW = Date.parse("2026-12-04T12:00:00Z");

describe("artifactOf", () => {
  test("only the known names, as a clean relative path, not inside another such folder", () => {
    expect(artifactOf("node_modules")?.kind).toBe("deps");
    expect(artifactOf("apps/web/.next")?.kind).toBe("build");
    expect(artifactOf("desktop/src-tauri/target")).toMatchObject({ name: "target", kind: "build" });
    expect(artifactOf("ios/Pods")?.kind).toBe("deps");
    expect(artifactOf("src")).toBeNull();
    expect(artifactOf("node_modules/foo/dist")).toBeNull();
    expect(artifactOf("../node_modules")).toBeNull();
    expect(artifactOf("/abs/node_modules")).toBeNull();
    expect(artifactOf("a//node_modules")).toBeNull();
    expect(artifactOf("constructor")).toBeNull();
  });
});

describe("manifestFor", () => {
  test("the file beside it that recreates it", () => {
    expect(manifestFor("node_modules", ["README.md", "package.json"])).toBe("package.json");
    expect(manifestFor("target", ["Cargo.toml", "src"])).toBe("Cargo.toml");
    expect(manifestFor(".venv", ["requirements-dev.txt"])).toBe("requirements-dev.txt");
    expect(manifestFor("vendor", ["go.mod"])).toBe("go.mod");
    expect(manifestFor("Pods", ["Podfile", "Podfile.lock"])).toBe("Podfile");
    expect(manifestFor("DerivedData", ["App.xcodeproj"])).toBe("App.xcodeproj");
    // a target folder beside a package.json is no Rust build output
    expect(manifestFor("target", ["package.json"])).toBeNull();
    expect(manifestFor("vendor", ["notes.txt"])).toBeNull();
  });
});

describe("processes in the checkout", () => {
  const procs = [
    { pid: 1, name: "node", cwd: "/w/tendr/3653" },
    { pid: 2, name: "node", cwd: "/w/tendr/3653/apps/web" },
    { pid: 3, name: "zsh", cwd: "/w/tendr/36530" },
    { pid: 4, name: "omp", cwd: "/w/tendr" },
  ];

  test("the root itself and below, not a sibling with the same prefix nor the parent", () => {
    expect(processesIn("/w/tendr/3653/", procs).map((p) => p.pid)).toEqual([1, 2]);
  });

  test("procRole: shells, multiplexers and agent CLIs only sit there; everything else may be building", () => {
    for (const n of ["zsh", "-zsh", "/bin/bash", "fish", "sh", "herdr", "tmux"])
      expect(procRole(n)).toBe("shell");
    for (const n of ["omp", "claude", "codex", "cursor-agent", "gemini"])
      expect(procRole(n)).toBe("agent");
    // an agent CLI through its runtime
    expect(
      procRole(
        "node",
        "node /opt/homebrew/lib/node_modules/@anthropic-ai/claude-code/cli.js --resume",
      ),
    ).toBe("agent");
    expect(procRole("bun", "bun /Users/m/.bun/bin/omp")).toBe("agent");
    expect(procRole("node", "node --max-old-space-size=4096 /Users/m/.npm-global/bin/codex")).toBe(
      "agent",
    );
    // builds, installs, dev servers, tests
    for (const [n, a] of [
      ["node", "node node_modules/.bin/vite --port 5173"],
      ["node", "node /w/tendr/node_modules/turbo/bin/turbo run dev"],
      ["bun", "bun install"],
      ["bun", "bun test --watch"],
      ["esbuild", ""],
      ["turbo", ""],
      ["cargo", ""],
      ["rustc", ""],
      ["Python", "Python -m uvicorn app:app"],
      ["java", ""],
      ["docker", "docker compose up"],
      ["deno", "deno task dev"],
    ])
      expect(procRole(n ?? "", a)).toBe("blocking");
    // a dev server's script merely named like an agent folder does not pass: only the script itself counts
    expect(procRole("node", "node /w/claude-notes/server.js")).toBe("blocking");
  });

  test("open, not blocking: shells counted, the rest named", () => {
    const open = [
      { pid: 1, name: "-zsh" },
      { pid: 2, name: "zsh" },
      { pid: 3, name: "omp" },
      { pid: 4, name: "omp" },
      {
        pid: 5,
        name: "node",
        args: "node /opt/homebrew/lib/node_modules/@anthropic-ai/claude-code/cli.js",
      },
      { pid: 6, name: "herdr" },
    ];
    expect(openSummary(open)).toBe("2 Shells, omp ×2, claude, herdr");
    expect(rootRefusal(open)).toBeNull();
    expect(openSummary([{ pid: 1, name: "node", args: "node vite" }])).toBeNull();
  });

  test("block the whole checkout, named by kind", () => {
    expect(rootRefusal([])).toBeNull();
    expect(groupProcs(processesIn("/w/tendr/3653", procs))).toEqual([{ name: "node", count: 2 }]);
    expect(rootRefusal(processesIn("/w/tendr/3653", procs))).toBe(
      "2 Prozesse arbeiten darin (node ×2) – erst beenden.",
    );
  });
});

describe("folderRefusal", () => {
  const ok: FolderFacts = {
    rel: "node_modules",
    dir: true,
    symlink: false,
    inside: true,
    ignored: true,
    tracked: false,
    manifest: "package.json",
    changedAt: NOW - 3 * 86_400_000,
  };

  test("a git-ignored folder with its manifest, untouched for a day, can go", () => {
    expect(folderRefusal(ok, NOW, false)).toBeNull();
  });

  test("hard: unknown name, symlink, gone, outside, not ignored, tracked files, no manifest – force changes nothing", () => {
    for (const f of [
      { rel: "src" },
      { symlink: true },
      { dir: false },
      { inside: false },
      { ignored: false },
      { tracked: true },
      { manifest: null },
    ] as Partial<FolderFacts>[]) {
      const r = folderRefusal({ ...ok, ...f }, NOW, true);
      expect(r?.soft).toBe(false);
    }
    expect(folderRefusal({ ...ok, manifest: null }, NOW, false)?.why).toContain("package.json");
    expect(folderRefusal({ ...ok, ignored: false }, NOW, false)?.why).toContain(
      "git ignoriert ihn nicht",
    );
  });

  test("soft: changed in the last 24 h – only with the second confirmation", () => {
    const recent = { ...ok, changedAt: NOW - RECENT_MS + 60_000 };
    expect(folderRefusal(recent, NOW, false)).toMatchObject({ soft: true });
    expect(folderRefusal(recent, NOW, true)).toBeNull();
  });
});

describe("the gate, on a real repo", () => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "hollr-artifacts-")));
  const repo = join(tmp, "app");
  const prevState = Bun.env.HOLLR_STATE_DIR;
  Bun.env.HOLLR_STATE_DIR = join(tmp, "state");
  afterAll(() => {
    if (prevState === undefined) delete Bun.env.HOLLR_STATE_DIR;
    else Bun.env.HOLLR_STATE_DIR = prevState;
    rmSync(tmp, { recursive: true, force: true });
  });

  const old = (p: string) =>
    utimesSync(p, new Date(NOW - 3 * 86_400_000), new Date(NOW - 3 * 86_400_000));
  mkdirSync(join(repo, "node_modules", "left-pad"), { recursive: true });
  mkdirSync(join(repo, "dist"), { recursive: true });
  mkdirSync(join(repo, "target"), { recursive: true });
  writeFileSync(join(repo, "package.json"), "{}\n");
  writeFileSync(join(repo, ".gitignore"), "node_modules/\ntarget/\n");
  writeFileSync(join(repo, "node_modules", "left-pad", "index.js"), "module.exports = 1;\n");
  writeFileSync(join(repo, "dist", "app.js"), "// built by hand, kept in git\n");
  Bun.spawnSync(["git", "init", "-q", repo]);
  Bun.spawnSync(["git", "-C", repo, "add", "."]);
  for (const p of [
    "node_modules/left-pad/index.js",
    "node_modules/left-pad",
    "node_modules",
    "dist/app.js",
    "dist",
    "target",
  ])
    old(join(repo, p));
  // the Worktrees scan knows the repo and measured its folders
  mkdirSync(join(tmp, "state", "worktrees"), { recursive: true });
  writeFileSync(
    join(tmp, "state", "worktrees", "scan.json"),
    JSON.stringify({
      version: 1,
      host: "test",
      at: NOW,
      worktrees: [],
      repos: [
        {
          root: repo,
          name: "app",
          dirs: [
            { name: "node_modules", path: "node_modules", size: 4096 },
            { name: "dist", path: "dist", size: 4096 },
            { name: "target", path: "target", size: 0 },
          ],
        },
      ],
    }),
  );
  const deps = { cli: [] as string[], now: NOW, spawn: () => {} };

  test("check: node_modules can go; dist is not ignored; target has no Cargo.toml beside it", async () => {
    const r = (await artifacts({ op: "check", root: repo }, deps)) as {
      folders: { path: string; refusal: string | null; kind: string; manifest: string | null }[];
      blocked: string | null;
    };
    expect(r.blocked).toBeNull();
    const by = new Map(r.folders.map((f) => [f.path, f]));
    expect(by.get("node_modules")).toMatchObject({
      refusal: null,
      kind: "deps",
      manifest: "package.json",
    });
    expect(by.get("dist")?.refusal).toContain("git ignoriert ihn nicht");
    expect(by.get("target")?.refusal).toContain("Cargo.toml");
  });

  test("refusals answer at once: an unknown checkout, a folder not measured, a refused one", async () => {
    await expect(
      artifacts({ op: "remove", root: tmp, dirs: ["node_modules"] }, deps),
    ).rejects.toThrow("kennt diesen Ordner nicht");
    await expect(
      artifacts({ op: "remove", root: repo, dirs: ["packages/x/node_modules"] }, deps),
    ).rejects.toThrow("nicht unter den gemessenen");
    await expect(artifacts({ op: "remove", root: repo, dirs: ["dist"] }, deps)).rejects.toThrow(
      "git ignoriert ihn nicht",
    );
    expect(existsSync(join(repo, "dist", "app.js"))).toBe(true);
  });

  test("remove queues a job; the worker removes exactly that folder and keeps the rest", async () => {
    const r = (await artifacts({ op: "remove", root: repo, dirs: ["node_modules"] }, deps)) as {
      job: { phase: string };
    };
    expect(r.job.phase).toBe("queued");
    await artifacts({ op: "work" }, deps);
    expect(existsSync(join(repo, "node_modules"))).toBe(false);
    expect(existsSync(join(repo, "dist", "app.js"))).toBe(true);
    expect(existsSync(join(repo, "package.json"))).toBe(true);
  });
});
