import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Exec } from "../src/herdr";
import { loadHidden } from "../src/hiddenspaces";
import {
  type BranchCheckout,
  type CheckoutResult,
  labelOf,
  sandcastleCheckout,
} from "../src/sandcastlecheckout";

// one machine (own HOME and state dir) with the project `acme/shop`, its origin a bare repo next to it; herdr is a
// fake that answers from the real git worktrees, so what herdr would see is what git has
const base = realpathSync(mkdtempSync(join(tmpdir(), "hollr-checkout-")));
const home = join(base, "home");
const shop = join(home, "code", "shop");
const origin = join(base, "origin.git");
const other = join(base, "other");
const SLUG = "acme/shop";
const saved = { HOME: Bun.env.HOME, HOLLR_STATE_DIR: Bun.env.HOLLR_STATE_DIR };

function git(cwd: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
}

/** A branch on origin only (made in another clone), with one commit of its own. */
function remoteBranch(branch: string): string {
  const file = branch.replace(/\W/g, "_");
  git(other, "checkout", "-q", "-B", branch, "origin/main");
  writeFileSync(join(other, file), branch);
  git(other, "add", file);
  git(other, "commit", "-q", "-m", branch);
  git(other, "push", "-q", "origin", branch);
  return git(other, "rev-parse", "HEAD");
}

interface Fake {
  exec: Exec;
  calls: string[][];
  /** path → open workspace */
  open: Map<string, string>;
}

function fakeHerdr(): Fake {
  const calls: string[][] = [];
  const open = new Map<string, string>();
  let next = 10;
  const space = (path: string) => {
    const ws = `w${next++}`;
    open.set(path, ws);
    // herdr opens a worktree together with its repo's main space
    if (!open.has(shop)) open.set(shop, `w${next++}`);
    return {
      workspace: { workspace_id: ws },
      root_pane: { pane_id: `${ws}:p1` },
      worktree: { path },
    };
  };
  const exec: Exec = async (args) => {
    calls.push(args);
    const arg = (name: string) => args[args.indexOf(name) + 1] ?? "";
    switch (args.slice(0, 2).join(" ")) {
      case "worktree list": {
        const blocks = git(arg("--cwd"), "worktree", "list", "--porcelain").split("\n\n");
        return {
          worktrees: blocks.map((b, i) => {
            const path = b.match(/^worktree (.+)$/m)?.[1] ?? "";
            return {
              path,
              branch: b.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? "",
              is_linked_worktree: i > 0,
              ...(open.has(path) ? { open_workspace_id: open.get(path) } : {}),
            };
          }),
        };
      }
      case "worktree open":
        return space(arg("--path"));
      case "worktree create": {
        // herdr checks an existing local branch out as it is
        const path = join(base, "wt", arg("--label"));
        git(arg("--cwd"), "worktree", "add", "-q", path, arg("--branch"));
        return space(path);
      }
      case "pane list":
        return {
          panes: [
            { pane_id: `${arg("--workspace")}:p1`, focused: false },
            { pane_id: `${arg("--workspace")}:p2`, focused: true },
          ],
        };
      default:
        return {};
    }
  };
  return { exec, calls, open };
}

// the install is typed with the package manager's full path, quoted for the shell
const call = (fake: Fake, op: string, branch: unknown) =>
  sandcastleCheckout(
    { op, slug: SLUG, branch },
    { exec: fake.exec, lulWorkr: null, bin: (n) => `/opt/my tools/${n}` },
  );
const checkout = (fake: Fake, branch: unknown) =>
  call(fake, "branch-checkout", branch) as Promise<CheckoutResult>;
const creates = (fake: Fake) => fake.calls.filter((c) => c[0] === "worktree" && c[1] === "create");

beforeAll(() => {
  Bun.env.HOME = home;
  Bun.env.HOLLR_STATE_DIR = join(home, "state");
  git(base, "init", "-q", "--bare", "-b", "main", origin);
  mkdirSync(shop, { recursive: true });
  git(shop, "init", "-q", "-b", "main");
  writeFileSync(join(shop, "package.json"), '{"name":"shop"}');
  writeFileSync(join(shop, "bun.lock"), "{}");
  writeFileSync(join(shop, ".gitignore"), ".env\n.lul-workr.json\n");
  git(shop, "add", ".");
  git(shop, "commit", "-q", "-m", "init");
  git(shop, "remote", "add", "origin", origin);
  git(shop, "push", "-q", "-u", "origin", "main");
  // the untracked setup files a new checkout gets
  writeFileSync(
    join(shop, ".lul-workr.json"),
    JSON.stringify({ project: "shop", repo: { slug: SLUG } }),
  );
  writeFileSync(join(shop, ".env"), "PORT=3000\n", { mode: 0o600 });
  git(base, "clone", "-q", origin, other);
});

afterAll(() => {
  Bun.env.HOME = saved.HOME;
  if (saved.HOLLR_STATE_DIR === undefined) delete Bun.env.HOLLR_STATE_DIR;
  else Bun.env.HOLLR_STATE_DIR = saved.HOLLR_STATE_DIR;
  rmSync(base, { recursive: true, force: true });
});

describe("branch-checkout", () => {
  test("invalid branches are rejected before herdr or git is asked", async () => {
    const fake = fakeHerdr();
    for (const bad of ["../x", "-x", "a..b", "a b", "x/", "x.lock", "", 7])
      await expect(checkout(fake, bad)).rejects.toThrow("Ungültiger Branch-Name");
    expect(fake.calls).toEqual([]);
  });

  test("label: the branch without its type prefix", () => {
    expect(labelOf("feature/TENDR-1153-schnellerfassung")).toBe("TENDR-1153-schnellerfassung");
    expect(labelOf("main")).toBe("main");
  });

  test("an open checkout of the branch is returned with its focused pane, nothing created", async () => {
    remoteBranch("feature/open");
    git(shop, "fetch", "-q", "origin");
    const path = join(base, "wt", "manual-open");
    git(shop, "worktree", "add", "-q", "-b", "feature/open", path, "origin/feature/open");
    const fake = fakeHerdr();
    fake.open.set(path, "w5");
    expect(await checkout(fake, "feature/open")).toEqual({
      ws: "w5",
      pane: "w5:p2",
      path,
      existed: true,
    });
    expect(creates(fake)).toEqual([]);
    const listed = (await call(fake, "branch-checkouts", "feature/open")) as {
      checkouts: BranchCheckout[];
    };
    expect(listed.checkouts).toEqual([{ path, ws: "w5", main: false }]);
  });

  test("a closed checkout is opened as a space with setup files and install, the main space it pulled in hidden", async () => {
    const path = join(base, "wt", "manual-closed");
    git(shop, "worktree", "add", "-q", "-b", "feature/closed", path, "main");
    const fake = fakeHerdr();
    const res = await checkout(fake, "feature/closed");
    expect(res).toMatchObject({ pane: `${res.ws}:p1`, path, existed: true });
    expect(res.note).toBeUndefined();
    expect(fake.calls).toContainEqual([
      "worktree",
      "open",
      "--cwd",
      shop,
      "--path",
      path,
      "--label",
      "closed",
      "--no-focus",
    ]);
    expect(creates(fake)).toEqual([]);
    expect(readFileSync(join(path, ".env"), "utf8")).toBe("PORT=3000\n");
    expect(fake.calls).toContainEqual(["pane", "send-keys", res.pane, "enter"]);
    expect(loadHidden().has(fake.open.get(shop) ?? "")).toBe(true);
  });

  test("a main space that was open already stays in the lists", async () => {
    remoteBranch("feature/main-open");
    const fake = fakeHerdr();
    fake.open.set(shop, "w1");
    const res = await checkout(fake, "feature/main-open");
    expect(res.existed).toBe(false);
    expect(loadHidden().has("w1")).toBe(false);
  });

  test("a branch only on origin gets a tracking branch, a worktree, the setup files and the install", async () => {
    const sha = remoteBranch("feature/TENDR-1-remote");
    const fake = fakeHerdr();
    const res = await checkout(fake, "feature/TENDR-1-remote");
    expect(res.existed).toBe(false);
    expect(res.note).toBeUndefined();
    expect(git(shop, "rev-parse", "feature/TENDR-1-remote")).toBe(sha);
    expect(git(shop, "rev-parse", "--abbrev-ref", "feature/TENDR-1-remote@{upstream}")).toBe(
      "origin/feature/TENDR-1-remote",
    );
    expect(creates(fake)).toEqual([
      [
        "worktree",
        "create",
        "--cwd",
        shop,
        "--branch",
        "feature/TENDR-1-remote",
        "--label",
        "TENDR-1-remote",
        "--no-focus",
      ],
    ]);
    expect(git(res.path, "rev-parse", "HEAD")).toBe(sha);
    expect(readFileSync(join(res.path, ".env"), "utf8")).toBe("PORT=3000\n");
    expect(statSync(join(res.path, ".env")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(res.path, ".lul-workr.json"), "utf8")).toContain(SLUG);
    expect(fake.calls).toContainEqual([
      "pane",
      "send-text",
      res.pane,
      "'/opt/my tools/bun' install --frozen-lockfile",
    ]);
    expect(fake.calls).toContainEqual(["pane", "send-keys", res.pane, "enter"]);
  });

  test("a local branch behind origin is fast-forwarded", async () => {
    remoteBranch("feature/behind");
    git(shop, "fetch", "-q", "origin");
    git(shop, "branch", "-q", "feature/behind", "origin/feature/behind");
    git(other, "commit", "-q", "--allow-empty", "-m", "later");
    git(other, "push", "-q", "origin", "feature/behind");
    const sha = git(other, "rev-parse", "HEAD");
    const res = await checkout(fakeHerdr(), "feature/behind");
    expect(res.note).toBeUndefined();
    expect(git(shop, "rev-parse", "feature/behind")).toBe(sha);
  });

  test("a diverged local branch is checked out as it is, with a note", async () => {
    remoteBranch("feature/diverged");
    git(shop, "branch", "-q", "feature/diverged", "main");
    const tmp = join(base, "wt", "diverge-tmp");
    git(shop, "worktree", "add", "-q", tmp, "feature/diverged");
    writeFileSync(join(tmp, "mine"), "local");
    git(tmp, "add", "mine");
    git(tmp, "commit", "-q", "-m", "local");
    const local = git(tmp, "rev-parse", "HEAD");
    git(shop, "worktree", "remove", tmp);
    const res = await checkout(fakeHerdr(), "feature/diverged");
    expect(res.note).toContain("weicht von origin ab");
    expect(git(shop, "rev-parse", "feature/diverged")).toBe(local);
    expect(git(res.path, "rev-parse", "HEAD")).toBe(local);
  });

  test("a branch neither local nor on origin fails clearly", async () => {
    const fake = fakeHerdr();
    await expect(checkout(fake, "feature/nowhere")).rejects.toThrow(
      "Branch feature/nowhere gibt es auf origin nicht.",
    );
    expect(creates(fake)).toEqual([]);
  });
});
