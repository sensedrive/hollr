import { describe, expect, mock, test } from "bun:test";
import type { GitRepo, LocalBranch, RemoteBranch } from "../src/lib/views/cleanup/git/gitclean";

// the gate wrappers pull in the Tauri runtime – cut that off; the import below must come after the mock
mock.module("$lib/api", () => ({ gate: () => Promise.reject(new Error("no gate in tests")) }));
const { gitCounts, keepCounts, repoSections, repoTidy, sortRepos, whyOf } = await import("../src/lib/views/cleanup/git/gitclean");

const remote = (o: Partial<RemoteBranch>): RemoteBranch => ({
  name: "feature/a", sha: "a", date: 0, author: "M", subject: "s", merged: false, protected: false, tidy: true, why: null, ...o,
});
const local = (o: Partial<LocalBranch>): LocalBranch => ({
  name: "x", sha: "a", date: 0, subject: "s", gone: false, merged: true, protected: false, tidy: true, why: null, ...o,
});
const repo = (o: Partial<GitRepo>): GitRepo => ({ root: "/r", name: "r", at: 0, remote: [], local: [], stashes: [], stalePrs: [], ...o });

describe("repoTidy", () => {
  test("counts what can go and is not already going; a failed job may go again", () => {
    const r = repo({
      remote: [
        remote({ name: "a" }),
        remote({ name: "b", job: { phase: "running", startedAt: 0 } }),
        remote({ name: "c", job: { phase: "failed", startedAt: 0, error: "x" } }),
        remote({ name: "main", protected: true, tidy: false, why: "Geschützter Branch" }),
      ],
      local: [local({ name: "m" }), local({ name: "squashed", merged: false, gone: true })],
      actions: {
        caches: [], expired: 0, jobs: {},
        artifacts: [
          { id: 1, name: "a", size: 100, created: 0, expires: 0, tidy: true },
          { id: 2, name: "b", size: 50, created: 0, expires: 0, tidy: false },
        ],
      },
    });
    const t = repoTidy(r);
    expect(t.remote.map((b) => b.name)).toEqual(["a", "c"]);
    // the squash-merged one is aufräumbar but needs -D
    expect(t.unmerged.map((b) => b.name)).toEqual(["squashed"]);
    expect(t.artifactBytes).toBe(100);
    expect(t.total).toBe(2 + 2 + 1);
  });

  test("an Actions job running hides its kind from the count", () => {
    const r = repo({
      actions: {
        caches: [], expired: 0, jobs: { artifacts: { phase: "running", startedAt: 0, done: 3, total: 9 } },
        artifacts: [{ id: 1, name: "a", size: 100, created: 0, expires: 0, tidy: true }],
      },
    });
    expect(repoTidy(r).total).toBe(0);
  });
});

describe("repoSections", () => {
  const r = repo({
    remote: [remote({ name: "done" }), remote({ name: "wip", tidy: false, why: "Nicht gemergt, kein PR" }),
      remote({ name: "failing", tidy: false, why: "PR #4 ist offen", job: { phase: "failed", startedAt: 0, error: "x" } })],
    local: [local({ name: "keep", tidy: false, merged: false, why: "Nicht gemergt" })],
    stalePrs: [{ n: 1, title: "t", branch: "b", draft: false, updated: 0 }],
  });

  test("Aufräumbar keeps aufräumbare rows and rows with a job, nothing informational", () => {
    const s = repoSections(r, "tidy");
    expect(s.remote.map((b) => b.name)).toEqual(["done", "failing"]);
    expect(s.local).toEqual([]);
    expect(s.stalePrs).toEqual([]);
  });

  test("a kind chip shows that section whole and nothing else", () => {
    const s = repoSections(r, "remote");
    expect(s.remoteTidy.map((b) => b.name)).toEqual(["done", "failing"]);
    expect(s.remoteKeep.map((b) => b.name)).toEqual(["wip"]);
    expect(s.local).toEqual([]);
    expect(repoSections(r, "prs").stalePrs.length).toBe(1);
  });
});

test("keepCounts says why the rest stays, in a fixed order", () => {
  expect(keepCounts([
    remote({ tidy: false, why: "Nicht gemergt, kein PR" }),
    remote({ tidy: false, why: "Neue Commits nach PR #3" }),
    remote({ tidy: false, why: "Nicht gemergt, kein PR" }),
    remote({ tidy: false, protected: true, why: "Geschützter Branch" }),
    remote({ tidy: false, why: "PR #9 ist offen" }),
    remote({ tidy: false, why: "Ausgecheckt in ~/w", checkedOut: "/Users/m/w" }),
  ])).toEqual([["protected", 1], ["open", 1], ["checkedOut", 1], ["unmerged", 2], ["newCommits", 1]]);
});

test("whyOf keeps the PR number for the translated reason", () => {
  expect(whyOf(remote({ tidy: false, why: "Neue Commits nach PR #3771" }))).toEqual(["Neue Commits nach PR #{n}", { n: "3771" }]);
  expect(whyOf(remote({ tidy: false, why: "Letzter Commit vor weniger als einem Tag" }))[0]).toBe("Letzter Commit vor weniger als einem Tag");
});

test("repos with jobs, then the most to tidy, then by name", () => {
  const a = repo({ root: "/a", name: "a" });
  const b = repo({ root: "/b", name: "b", remote: [remote({})] });
  const c = repo({ root: "/c", name: "c", local: [local({ job: { phase: "queued", startedAt: 0 } })] });
  expect(sortRepos([a, b, c]).map((r) => r.name)).toEqual(["c", "b", "a"]);
  expect(gitCounts([a, b, c])).toMatchObject({ tidy: 1, remote: 1, local: 1 });
});
