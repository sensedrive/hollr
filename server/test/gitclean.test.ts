import { describe, expect, test } from "bun:test";
import {
  artifactTidy,
  cacheTidy,
  DAY,
  isProtected,
  localVerdict,
  type PrInfo,
  parseCountObjects,
  parsePrs,
  parseRefs,
  parseStashes,
  refusal,
  remoteVerdict,
  type ScanDeps,
  scanRepo,
} from "../src/gitclean";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const sec = (ms: number) => String(Math.round(ms / 1000));
const ref = (...f: string[]) => f.join("\x00");

describe("parsers", () => {
  test("for-each-ref: fields, subjects with separators kept whole, origin/HEAD left out", () => {
    const out = [
      ref("refs/remotes/origin/HEAD", "aaa", "1", "", "", "", "x"),
      ref("refs/remotes/origin/feature/a", "abc", "1796385600", "Martin Fink", "", "", "fix: a"),
      ref("refs/heads/old", "def", "1796000000", "M", "origin/old", "[gone]", "wip"),
    ].join("\n");
    expect(parseRefs(out)).toEqual([
      {
        ref: "refs/remotes/origin/feature/a",
        sha: "abc",
        date: 1796385600000,
        author: "Martin Fink",
        upstream: "",
        track: "",
        subject: "fix: a",
      },
      {
        ref: "refs/heads/old",
        sha: "def",
        date: 1796000000000,
        author: "M",
        upstream: "origin/old",
        track: "[gone]",
        subject: "wip",
      },
    ]);
  });

  test("count-objects -v: KiB to bytes, loose + packs + garbage", () => {
    const o = parseCountObjects(
      "count: 473\nsize: 4680\nin-pack: 7855\npacks: 2\nsize-pack: 12073\nprune-packable: 0\ngarbage: 1\nsize-garbage: 10\n",
    );
    expect(o).toEqual({
      size: (4680 + 12073 + 10) * 1024,
      loose: 473,
      looseSize: 4680 * 1024,
      packs: 2,
      packSize: 12073 * 1024,
      garbageSize: 10 * 1024,
      prunable: 0,
    });
  });

  test("stash list: branch from the reflog subject, old ones aufräumbar", () => {
    const out = [
      ref("s1", sec(NOW - 2 * DAY), "stash@{0}", "WIP on main: 72c61c8 fix: x"),
      ref("s2", sec(NOW - 40 * DAY), "stash@{1}", "On feature/a: vor dem Rebase"),
      ref("s3", sec(NOW - DAY), "stash@{2}", "autostash"),
    ].join("\n");
    expect(parseStashes(out, NOW)).toEqual([
      {
        sha: "s1",
        ref: "stash@{0}",
        date: NOW - 2 * DAY,
        message: "72c61c8 fix: x",
        branch: "main",
        tidy: false,
      },
      {
        sha: "s2",
        ref: "stash@{1}",
        date: NOW - 40 * DAY,
        message: "vor dem Rebase",
        branch: "feature/a",
        tidy: true,
      },
      { sha: "s3", ref: "stash@{2}", date: NOW - DAY, message: "autostash", tidy: false },
    ]);
  });

  test("gh pr list: states lowercased, merge/close time, unknown rows dropped", () => {
    const prs = parsePrs(
      JSON.stringify([
        {
          number: 7,
          state: "MERGED",
          headRefName: "a",
          headRefOid: "h7",
          mergedAt: "2026-12-01T00:00:00Z",
          closedAt: "2026-12-01T00:00:00Z",
          isDraft: false,
          author: { login: "m" },
        },
        {
          number: 6,
          state: "OPEN",
          headRefName: "b",
          updatedAt: "2026-11-01T00:00:00Z",
          isDraft: true,
        },
        { number: 5, state: "WEIRD", headRefName: "c" },
        { state: "OPEN", headRefName: "d" },
      ]),
    );
    expect(prs).toEqual([
      {
        n: 7,
        state: "merged",
        branch: "a",
        head: "h7",
        author: "m",
        draft: false,
        doneAt: Date.parse("2026-12-01T00:00:00Z"),
      },
      {
        n: 6,
        state: "open",
        branch: "b",
        draft: true,
        updated: Date.parse("2026-11-01T00:00:00Z"),
      },
    ]);
    expect(parsePrs("not json")).toEqual([]);
  });
});

describe("rules", () => {
  test("protected: long-lived names, the default branch, what GitHub protects", () => {
    for (const n of [
      "main",
      "master",
      "develop",
      "production",
      "staging",
      "gh-pages",
      "release/1.2",
      "release",
      "hotfix/x",
    ])
      expect(isProtected(n)).toBe(true);
    expect(isProtected("trunk", "trunk")).toBe(true);
    expect(isProtected("deploy", undefined, new Set(["deploy"]))).toBe(true);
    expect(isProtected("feature/release/notes")).toBe(false);
    expect(isProtected("mainline")).toBe(false);
  });

  const ctx = { defaultBranch: "main", protected: new Set<string>(), now: NOW };
  const branch = { name: "feature/a", sha: "h1", date: NOW - 3 * DAY, merged: false };
  const pr = (p: Partial<PrInfo>): PrInfo => ({
    n: 1,
    state: "merged",
    branch: "feature/a",
    head: "h1",
    ...p,
  });

  test("remote: aufräumbar when its PR is merged or closed at the branch's head", () => {
    expect(remoteVerdict(branch, [pr({})], ctx)).toEqual({
      tidy: true,
      why: null,
      protected: false,
    });
    expect(remoteVerdict(branch, [pr({ state: "closed" })], ctx).tidy).toBe(true);
  });

  test("remote: merged by ancestry without a PR", () => {
    expect(remoteVerdict({ ...branch, merged: true }, [], ctx).tidy).toBe(true);
    expect(remoteVerdict(branch, [], ctx)).toMatchObject({
      tidy: false,
      why: "Nicht gemergt, kein PR",
    });
  });

  test("remote: commits after the merged PR keep it", () => {
    expect(remoteVerdict({ ...branch, sha: "h2" }, [pr({})], ctx)).toMatchObject({
      tidy: false,
      why: "Neue Commits nach PR #1",
    });
  });

  test("remote: an open PR, a worktree here, a commit from today, protection each keep it", () => {
    expect(remoteVerdict(branch, [pr({ n: 9, state: "open" }), pr({})], ctx).why).toBe(
      "PR #9 ist offen",
    );
    expect(remoteVerdict({ ...branch, checkedOut: "/w/a" }, [pr({})], ctx).why).toBe(
      "Ausgecheckt in /w/a",
    );
    expect(remoteVerdict({ ...branch, date: NOW - 3600_000 }, [pr({})], ctx).why).toBe(
      "Letzter Commit vor weniger als einem Tag",
    );
    expect(remoteVerdict({ ...branch, name: "main", merged: true }, [], ctx)).toEqual({
      tidy: false,
      why: "Geschützter Branch",
      protected: true,
    });
  });

  test("local: merged or upstream gone, not checked out, not protected", () => {
    const l = { name: "x", gone: false, merged: false };
    expect(localVerdict({ ...l, merged: true }, ctx).tidy).toBe(true);
    expect(localVerdict({ ...l, gone: true }, ctx).tidy).toBe(true);
    expect(localVerdict(l, ctx)).toMatchObject({ tidy: false, why: "Nicht gemergt" });
    expect(localVerdict({ ...l, merged: true, checkedOut: "/w" }, ctx).tidy).toBe(false);
    expect(localVerdict({ ...l, name: "main", merged: true }, ctx).protected).toBe(true);
  });

  test("refusal: protected never, not aufräumbar only forced, unmerged local only with -D", () => {
    const remote = { tidy: false, why: "PR #9 ist offen" };
    expect(refusal("remote", remote, false)).toEqual({
      why: "PR #9 ist offen – nur nach zweiter Bestätigung.",
      hard: false,
    });
    expect(refusal("remote", remote, true)).toBeNull();
    expect(refusal("remote", { tidy: false, why: "x", protected: true }, true)?.hard).toBe(true);
    // gone upstream (a squash merge) is aufräumbar but its commits aren't in main: -D needs the second confirmation
    const gone = { tidy: true, why: null, merged: false };
    expect(refusal("local", gone, false)?.hard).toBe(false);
    expect(refusal("local", gone, true)).toBeNull();
    expect(
      refusal(
        "local",
        { tidy: false, why: "Ausgecheckt in /w", checkedOut: "/w", merged: true },
        true,
      )?.hard,
    ).toBe(true);
    expect(refusal("stash", undefined, false)?.why).toContain("neu prüfen");
  });

  test("Actions: caches of closed PRs or unused for days, artifacts old or of done branches", () => {
    const prs = new Map<number, PrInfo>([
      [5, pr({ n: 5, state: "merged" })],
      [6, pr({ n: 6, state: "open" })],
    ]);
    expect(cacheTidy({ ref: "refs/pull/5/merge", used: NOW }, prs, NOW)).toBe(true);
    expect(cacheTidy({ ref: "refs/pull/6/merge", used: NOW }, prs, NOW)).toBe(false);
    expect(cacheTidy({ ref: "refs/heads/main", used: NOW - 4 * DAY }, prs, NOW)).toBe(true);
    const done = (b: string) => b === "feature/a";
    expect(artifactTidy({ created: NOW - 8 * DAY, branch: "main" }, { done, now: NOW })).toBe(true);
    expect(artifactTidy({ created: NOW - DAY, branch: "feature/a" }, { done, now: NOW })).toBe(
      true,
    );
    expect(artifactTidy({ created: NOW - DAY, branch: "main" }, { done, now: NOW })).toBe(false);
  });
});

describe("scanRepo with fake git and gh", () => {
  const old = sec(NOW - 5 * DAY);
  const remote = [
    ref("refs/remotes/origin/HEAD", "m", old, "", "", "", ""),
    ref("refs/remotes/origin/main", "m", old, "M", "", "", "main"),
    ref("refs/remotes/origin/squashed", "s1", old, "M", "", "", "squash me"),
    ref("refs/remotes/origin/ancestor", "a1", old, "M", "", "", "merged"),
    ref("refs/remotes/origin/open", "o1", old, "M", "", "", "wip"),
    ref("refs/remotes/origin/here", "h1", old, "M", "", "", "worktree"),
    ref("refs/remotes/origin/fresh", "f1", sec(NOW - 3600_000), "M", "", "", "today"),
    ref("refs/remotes/origin/deploy", "d1", old, "M", "", "", "protected on GitHub"),
  ].join("\n");
  const local = [
    ref("refs/heads/main", "m", old, "M", "origin/main", "", "main"),
    ref("refs/heads/squashed", "s1", old, "M", "origin/squashed", "[gone]", "squash me"),
    ref("refs/heads/ancestor", "a1", old, "M", "origin/ancestor", "", "merged"),
    ref("refs/heads/work", "h1", old, "M", "origin/here", "", "worktree"),
    ref("refs/heads/scratch", "x1", old, "M", "", "", "never pushed"),
  ].join("\n");
  const calls: string[] = [];
  const git: ScanDeps["git"] = async (_cwd, ...args) => {
    calls.push(`git ${args.join(" ")}`);
    const ok = (out: string) => ({ ok: true, out, err: "" });
    if (args[0] === "fetch") return ok("");
    if (args[0] === "worktree")
      return ok(
        "worktree /r\nHEAD m\nbranch refs/heads/main\n\nworktree /w/work\nHEAD h1\nbranch refs/heads/work\n",
      );
    if (args[0] === "for-each-ref" && args[1] === "--merged=origin/main")
      return ok(
        "refs/remotes/origin/main\nrefs/remotes/origin/ancestor\nrefs/remotes/origin/fresh\nrefs/heads/main\nrefs/heads/ancestor\n",
      );
    if (args[0] === "for-each-ref") return ok(args.at(-1) === "refs/heads" ? local : remote);
    if (args[0] === "stash")
      return ok(ref("st", sec(NOW - 60 * DAY), "stash@{0}", "On scratch: try"));
    if (args[0] === "count-objects")
      return ok(
        "count: 10\nsize: 100\nin-pack: 5\npacks: 1\nsize-pack: 1000\nprune-packable: 0\ngarbage: 0\nsize-garbage: 0\n",
      );
    return { ok: false, out: "", err: `unexpected ${args.join(" ")}` };
  };
  const gh: ScanDeps["gh"] = async (...args) => {
    const ok = (out: string) => ({ ok: true, out, err: "" });
    if (args[0] === "pr")
      return ok(
        JSON.stringify([
          {
            number: 4,
            state: "OPEN",
            headRefName: "open",
            headRefOid: "o1",
            updatedAt: "2026-11-01T00:00:00Z",
            title: "Alt",
            url: "u4",
            isDraft: true,
          },
          {
            number: 3,
            state: "MERGED",
            headRefName: "squashed",
            headRefOid: "s1",
            mergedAt: "2026-11-28T00:00:00Z",
          },
          { number: 2, state: "MERGED", headRefName: "here", headRefOid: "h1" },
          { number: 1, state: "MERGED", headRefName: "gone-branch", headRefOid: "g1" },
        ]),
      );
    if (args[1] === "--paginate" && args[2]?.includes("branches")) return ok("main\ndeploy\n");
    if (args[2]?.includes("caches"))
      return ok(
        [
          {
            id: 1,
            key: "k",
            ref: "refs/pull/3/merge",
            size: 1000,
            created: "2026-12-03T00:00:00Z",
            used: "2026-12-04T00:00:00Z",
          },
          {
            id: 2,
            key: "k2",
            ref: "refs/heads/main",
            size: 2000,
            created: "2026-12-03T00:00:00Z",
            used: "2026-12-04T00:00:00Z",
          },
        ]
          .map((x) => JSON.stringify(x))
          .join("\n"),
      );
    if (args[2]?.includes("artifacts"))
      return ok(
        [
          {
            id: 10,
            name: "a",
            size: 500,
            expired: false,
            created: "2026-12-03T00:00:00Z",
            expires: "2026-12-17T00:00:00Z",
            branch: "gone-branch",
          },
          {
            id: 11,
            name: "b",
            size: 700,
            expired: false,
            created: "2026-12-04T00:00:00Z",
            expires: "2026-12-18T00:00:00Z",
            branch: "main",
          },
          {
            id: 12,
            name: "c",
            size: 900,
            expired: true,
            created: "2026-10-01T00:00:00Z",
            expires: "2026-10-15T00:00:00Z",
            branch: "main",
          },
        ]
          .map((x) => JSON.stringify(x))
          .join("\n"),
      );
    return { ok: false, out: "", err: "HTTP 404" };
  };

  test("remote and local branches, stashes, .git, Actions, stale PRs", async () => {
    const r = await scanRepo(
      { root: "/r", name: "r", slug: "o/r", defaultRef: "origin/main", hasOrigin: true },
      { git, gh, now: NOW },
    );
    expect(calls[0]).toBe("git fetch --prune --quiet origin");
    const remote = Object.fromEntries(r.remote.map((b) => [b.name, b.tidy ? "tidy" : b.why]));
    expect(remote).toEqual({
      main: "Geschützter Branch",
      squashed: "tidy",
      ancestor: "tidy",
      open: "PR #4 ist offen",
      here: "Ausgecheckt in /w/work",
      fresh: "Letzter Commit vor weniger als einem Tag",
      deploy: "Geschützter Branch",
    });
    const localV = Object.fromEntries(
      r.local.map((b) => [b.name, b.tidy ? `tidy${b.merged ? "" : " -D"}` : b.why]),
    );
    expect(localV).toEqual({
      main: "Geschützter Branch",
      squashed: "tidy -D",
      ancestor: "tidy",
      work: "Ausgecheckt in /w/work",
      scratch: "Nicht gemergt",
    });
    expect(r.stashes).toMatchObject([{ sha: "st", branch: "scratch", tidy: true }]);
    expect(r.objects).toMatchObject({ size: 1100 * 1024, tidy: false });
    expect(r.actions?.caches.map((c) => [c.id, c.tidy])).toEqual([
      [1, true],
      [2, false],
    ]);
    // the expired one is only counted; a branch whose PR is merged and that origin no longer has is done
    expect(r.actions?.artifacts.map((a) => [a.id, a.tidy])).toEqual([
      [10, true],
      [11, false],
    ]);
    expect(r.actions?.expired).toBe(1);
    expect(r.stalePrs).toEqual([
      {
        n: 4,
        title: "Alt",
        url: "u4",
        branch: "open",
        draft: true,
        updated: Date.parse("2026-11-01T00:00:00Z"),
      },
    ]);
    expect(r.ghError).toBeUndefined();
  });

  test("without gh: branches by ancestry only, with why", async () => {
    const r = await scanRepo(
      { root: "/r", name: "r", slug: "o/r", defaultRef: "origin/main", hasOrigin: true },
      { git, gh: null, now: NOW, fetch: false },
    );
    expect(r.ghError).toContain("gh ist nicht installiert");
    expect(r.remote.filter((b) => b.tidy).map((b) => b.name)).toEqual(["ancestor"]);
    expect(r.actions).toBeUndefined();
  });

  test("a failed fetch is kept, the rest still scanned", async () => {
    const failing: ScanDeps["git"] = async (cwd, ...args) =>
      args[0] === "fetch"
        ? { ok: false, out: "", err: "fatal: Could not read from remote repository." }
        : git(cwd, ...args);
    const r = await scanRepo(
      { root: "/r", name: "r", defaultRef: "origin/main", hasOrigin: true },
      { git: failing, gh: null, now: NOW },
    );
    expect(r.fetchError).toContain("Could not read");
    expect(r.remote.length).toBe(7);
  });
});
