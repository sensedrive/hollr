import { afterAll, beforeAll, describe, expect, test } from "bun:test";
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
import { jobState, type SetupDeps, type SetupJob } from "../src/sandcastlesetup";
import {
  diffStat,
  imageSpec,
  lockfileArgv,
  MIGRATE_BRANCH,
  parseCheck,
  prOfLog,
  sandcastleUpkeep,
  type UpkeepProject,
} from "../src/sandcastleupkeep";

// one machine with one forked project whose origin is a local bare repo; lul-workr and gh are fakes
const root = realpathSync(mkdtempSync(join(tmpdir(), "hollr-upkeep-")));
const machine = join(root, "home");
const fakes = join(root, "bin");
const origin = join(root, "origin.git");
const shop = join(machine, "code", "shop");
const SLUG = "acme/shop";
const saved = { HOME: Bun.env.HOME, HOLLR_STATE_DIR: Bun.env.HOLLR_STATE_DIR };

function git(cwd: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
}

function fake(name: string, body: string) {
  writeFileSync(join(fakes, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

const deps: SetupDeps & { lulWorkr: string } = {
  bin: (n) => (["gh", "lul-workr", "docker"].includes(n) ? join(fakes, n) : undefined),
  lulWorkr: "1.1.6",
};
const call = <T>(req: Record<string, unknown>) => sandcastleUpkeep(req, deps) as Promise<T>;

// the job is a real detached process (setsid + sh) that only reports through its exit file: poll for that file
async function settle(kind: SetupJob["kind"]): Promise<SetupJob> {
  for (let i = 0; i < 150; i++) {
    const s = jobState(SLUG, kind);
    if (s && !s.running) return s;
    await Bun.sleep(100);
  }
  throw new Error(`${kind} läuft noch`);
}

const config = (extra: Record<string, unknown> = {}) =>
  JSON.stringify(
    {
      project: "shop",
      repo: { slug: SLUG, defaultBranch: "main" },
      engine: { kind: "sandcastle" },
      ...extra,
    },
    null,
    "\t",
  );

beforeAll(() => {
  mkdirSync(fakes, { recursive: true });
  Bun.env.HOME = machine;
  Bun.env.HOLLR_STATE_DIR = join(machine, "state");
  // a machine has a git identity; the CI runner's hostname yields no email git would guess (commit: exit 128)
  mkdirSync(machine, { recursive: true });
  writeFileSync(join(machine, ".gitconfig"), "[user]\n\tname = t\n\temail = t@t\n");
  // lul-workr: `project check` reports the mode from the folder; `project migrate --out X --dir X` converts in place
  fake(
    "lul-workr",
    `case "$1 $2" in
  "project check") if [ -f "$5/.sandcastle/main.mts" ]; then m=forked; else m=bundle; fi
    printf '{"mode":"%s","ok":true,"lulWorkr":{"required":null,"installed":"1.1.6","satisfied":null},"problems":[],"warnings":["w"]}' "$m" ;;
  "project migrate") out=$4; dir=$6
    if [ "$out" = "$dir" ]; then rm "$dir/.sandcastle/main.mts"; else mkdir -p "$out/.sandcastle/prompts"; echo '{"remove":[".sandcastle/main.mts"],"mapped":["m"],"unmapped":["u"]}' > "$out/lul-workr-migration.json"; fi
    printf '{\\n  "project": "shop",\\n  "lulWorkr": "^1.1"\\n}\\n' > "$out/.lul-workr.json"
    echo "# implement" > "$out/.sandcastle/prompts/implement.md"
    echo "Vorschlag in $out" ;;
  *) exit 2 ;;
esac`,
  );
  // gh: no PR until one was created (a marker file), then `pr view` answers it
  fake(
    "gh",
    `case "$1 $2" in
  "pr view") [ -f "${root}/pr" ] && cat "${root}/pr" || exit 1 ;;
  "pr create") echo "https://github.com/${SLUG}/pull/42" > "${root}/pr"; cat "${root}/pr" ;;
  *) exit 1 ;;
esac`,
  );
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  mkdirSync(join(shop, ".sandcastle"), { recursive: true });
  writeFileSync(join(shop, ".lul-workr.json"), config());
  writeFileSync(join(shop, ".sandcastle", "main.mts"), "// forked loop\n");
  git(shop, "init", "-q", "-b", "main");
  git(shop, "add", "-A");
  git(shop, "commit", "-q", "-m", "init");
  git(shop, "remote", "add", "origin", origin);
  git(shop, "push", "-q", "-u", "origin", "main");
});

afterAll(() => {
  Bun.env.HOME = saved.HOME;
  if (saved.HOLLR_STATE_DIR === undefined) delete Bun.env.HOLLR_STATE_DIR;
  else Bun.env.HOLLR_STATE_DIR = saved.HOLLR_STATE_DIR;
  rmSync(root, { recursive: true, force: true });
});

describe("pure parts", () => {
  test("parseCheck keeps mode, range and findings; anything else is no report", () => {
    const r = parseCheck(
      JSON.stringify({
        mode: "bundle",
        ok: false,
        lulWorkr: { required: "^1.1", installed: "1.1.5", satisfied: true },
        problems: ["Dockerfile: FROM x"],
        warnings: [],
      }),
    );
    expect(r).toEqual({
      mode: "bundle",
      ok: false,
      required: "^1.1",
      installed: "1.1.5",
      satisfied: true,
      problems: ["Dockerfile: FROM x"],
      warnings: [],
    });
    expect(parseCheck("Projekt shop · Modus bundle")).toBeNull();
    expect(parseCheck(JSON.stringify({ mode: "other" }))).toBeNull();
  });

  test("prOfLog takes the last PR link of the log", () => {
    expect(
      prOfLog("x\nPR: https://github.com/a/b/pull/7\nPR: https://github.com/a/b/pull/9"),
    ).toEqual({ number: 9, url: "https://github.com/a/b/pull/9" });
    expect(prOfLog("fatal: push rejected")).toBeNull();
  });

  test("diffStat counts changed lines without the file headers", () => {
    expect(diffStat("--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n-a\n+b\n+c\n d")).toEqual({
      added: 2,
      removed: 1,
    });
  });

  test("lockfileArgv: only-the-lockfile per package manager, none for yarn classic or without a lockfile", () => {
    const bin = (n: string) => `/bin/${n}`;
    expect(
      lockfileArgv({ name: "yarn", lockfile: "yarn.lock", version: "4.1.0", berry: true }, bin),
    ).toEqual(["/bin/yarn", "install", "--mode=update-lockfile"]);
    expect(
      lockfileArgv(
        { name: "npm", lockfile: "package-lock.json", version: null, berry: false },
        bin,
      ),
    ).toEqual(["/bin/npm", "install", "--package-lock-only", "--ignore-scripts"]);
    expect(
      lockfileArgv({ name: "yarn", lockfile: "yarn.lock", version: "1.22.0", berry: false }, bin),
    ).toBeNull();
    expect(
      lockfileArgv({ name: "pnpm", lockfile: null, version: null, berry: false }, bin),
    ).toBeNull();
    expect(
      lockfileArgv(
        { name: "pnpm", lockfile: "pnpm-lock.yaml", version: null, berry: false },
        (n) => (n === "corepack" ? "/c" : undefined),
      ),
    ).toEqual(["/c", "pnpm", "install", "--lockfile-only", "--ignore-scripts"]);
  });

  test("imageSpec follows lul-workr's naming (object, old string form, default)", () => {
    expect(
      imageSpec(
        { project: "shop", engine: { sandcastle: { image: { node: 26, extras: ["git"] } } } },
        "1.1.6",
      ),
    ).toEqual({
      base: "lul-workr-sandbox:1.1.6-node26",
      name: "sandcastle:shop",
      extras: ["git"],
    });
    expect(
      imageSpec({ project: "shop", engine: { sandcastle: { image: "own:tag" } } }, "1.1.6")?.name,
    ).toBe("own:tag");
    expect(imageSpec({ project: "shop" }, "1.1.6")?.base).toBe("lul-workr-sandbox:1.1.6-node24");
  });
});

describe("gate ops", () => {
  test("upkeep-state: the forked checkout with its check, and where a missing repo would be cloned", async () => {
    const r = await call<{ projects: UpkeepProject[] }>({
      op: "upkeep-state",
      slugs: ["acme/other"],
    });
    const own = r.projects.find((p) => p.slug === SLUG);
    expect(own?.cloned).toBe(true);
    expect(own?.check?.mode).toBe("forked");
    expect(own?.git).toEqual({ branch: "main", clean: true, defaultBranch: "main" });
    const other = r.projects.find((p) => p.slug === "acme/other");
    expect(other).toMatchObject({
      cloned: false,
      check: null,
      path: join(machine, "code", "other"),
    });
    await expect(call({ op: "upkeep-state", slugs: ["../etc"] })).rejects.toThrow(
      "Ungültiger Repo-Name",
    );
  });

  test("upkeep-preview: proposed files as diffs against the checkout, removals listed, nothing written", async () => {
    const r = await call<{
      files: { path: string; kind: string; diff: string | null; whitespace: boolean }[];
      unmapped: string[];
    }>({
      op: "upkeep-preview",
      slug: SLUG,
    });
    const byPath = Object.fromEntries(r.files.map((f) => [f.path, f]));
    expect(byPath[".lul-workr.json"]?.kind).toBe("change");
    expect(byPath[".lul-workr.json"]?.diff).toContain('+  "lulWorkr": "^1.1"');
    expect(byPath[".lul-workr.json"]?.whitespace).toBe(true);
    expect(byPath[".sandcastle/prompts/implement.md"]?.kind).toBe("add");
    expect(byPath[".sandcastle/main.mts"]?.kind).toBe("remove");
    expect(r.unmapped).toEqual(["u"]);
    expect(git(shop, "status", "--porcelain")).toBe("");
    expect(existsSync(join(shop, ".sandcastle", "main.mts"))).toBe(true);
  });

  test("upkeep-migrate: worktree on its own branch, commit, push, PR – main stays as it was", async () => {
    const mainBefore = git(origin, "rev-parse", "main");
    const started = await call<{ worktree: string; branch: string }>({
      op: "upkeep-migrate",
      slug: SLUG,
    });
    expect(started.branch).toBe(MIGRATE_BRANCH);
    const job = await settle("migrate");
    expect(job.exit).toBe(0);
    expect(prOfLog(job.log)).toEqual({ number: 42, url: `https://github.com/${SLUG}/pull/42` });
    expect(git(origin, "rev-parse", "main")).toBe(mainBefore);
    expect(git(origin, "show", `${MIGRATE_BRANCH}:.lul-workr.json`)).toContain(
      '"lulWorkr": "^1.1"',
    );
    expect(git(origin, "ls-tree", "--name-only", "-r", MIGRATE_BRANCH)).not.toContain(
      ".sandcastle/main.mts",
    );
    expect(git(origin, "log", "-1", "--format=%s", MIGRATE_BRANCH)).toBe(
      "chore(lul-workr): Schleife aufs Bundle umstellen",
    );
    // the main checkout is untouched – it gets the change by „Pull“ after the merge
    expect(git(shop, "branch", "--show-current")).toBe("main");
    expect(existsSync(join(shop, ".sandcastle", "main.mts"))).toBe(true);
    const state = await call<{ projects: UpkeepProject[] }>({ op: "upkeep-state" });
    expect(state.projects.find((p) => p.slug === SLUG)?.pr?.number).toBe(42);
  });

  test("upkeep-migrate again goes on where it is: no second commit, the open PR is found", async () => {
    const head = git(origin, "rev-parse", MIGRATE_BRANCH);
    await call({ op: "upkeep-migrate", slug: SLUG });
    const job = await settle("migrate");
    expect(job.exit).toBe(0);
    expect(git(origin, "rev-parse", MIGRATE_BRANCH)).toBe(head);
    expect(job.log).not.toContain("gh pr create");
    expect(prOfLog(job.log)?.number).toBe(42);
  });

  test("upkeep-pull: refuses a dirty checkout or another branch, fast-forwards a clean main", async () => {
    // still forked: no image to build
    await expect(call({ op: "upkeep-image", slug: SLUG })).rejects.toThrow("nicht auf dem Bundle");
    // the PR „merged“: origin/main gets the branch
    git(origin, "update-ref", "refs/heads/main", MIGRATE_BRANCH);
    writeFileSync(join(shop, ".lul-workr.json"), config({ note: "local" }));
    await expect(call({ op: "upkeep-pull", slug: SLUG })).rejects.toThrow("lokale Änderungen");
    git(shop, "checkout", "-q", "--", ".lul-workr.json");
    git(shop, "checkout", "-q", "-b", "feature/x");
    await expect(call({ op: "upkeep-pull", slug: SLUG })).rejects.toThrow("steht auf feature/x");
    git(shop, "checkout", "-q", "main");
    await call({ op: "upkeep-pull", slug: SLUG });
    expect((await settle("pull")).exit).toBe(0);
    expect(readFileSync(join(shop, ".lul-workr.json"), "utf8")).toContain("lulWorkr");
    // the pulled bundle counts at once, without a rescan of the projects: the image can be built now
    expect(await call({ op: "upkeep-image", slug: SLUG })).toMatchObject({ job: expect.anything() });
    await settle("image");
  });

  test("steps only run on a checkout this machine knows", async () => {
    await expect(call({ op: "upkeep-migrate", slug: "acme/other" })).rejects.toThrow(
      "nicht ausgecheckt",
    );
  });
});
