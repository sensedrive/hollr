import { describe, expect, test } from "bun:test";
import { type CheckContext, type PullDetailNode, PullDetails, pullDetail } from "../src/pulldetail";
import type { PullDetail } from "../src/types";

const run = (name: string, status: string, conclusion: string | null): CheckContext => ({
  __typename: "CheckRun",
  name,
  status,
  conclusion,
  detailsUrl: `https://github.com/o/r/actions/${name}`,
});

const node = (contexts: CheckContext[]): PullDetailNode => ({
  number: 3809,
  title: "TENDR-1106, TENDR-1144: Abweichende Öffnungszeiten",
  url: "https://github.com/o/r/pull/3809",
  state: "OPEN",
  isDraft: false,
  mergedAt: null,
  closedAt: null,
  headRefName: "sandcastle/tendr-1106-oeffnungszeiten",
  headRefOid: "abc",
  baseRefName: "main",
  updatedAt: "2026-12-03T09:48:00Z",
  body: "",
  reviewDecision: "REVIEW_REQUIRED",
  additions: 412,
  deletions: 88,
  changedFiles: 23,
  closingIssuesReferences: { nodes: [] },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "FAILURE", contexts: { totalCount: contexts.length, nodes: contexts } } } }] },
});

describe("pullDetail", () => {
  test("failed checks by name; skipped ones count nowhere; a status context counts like a check run", () => {
    const d = pullDetail(
      node([
        run("lint", "COMPLETED", "SUCCESS"),
        run("e2e · playwright (chromium)", "COMPLETED", "FAILURE"),
        run("deploy-preview", "COMPLETED", "SKIPPED"),
        run("unit", "IN_PROGRESS", null),
        { __typename: "StatusContext", context: "codecov/patch", state: "ERROR", targetUrl: null },
      ]),
    );
    expect(d).toMatchObject({
      n: 3809,
      state: "open",
      checks: "failure",
      review: "review-required",
      keys: ["TENDR-1106", "TENDR-1144"],
      additions: 412,
      deletions: 88,
      files: 23,
      checkCount: { total: 4, passed: 1, pending: 1 },
      failed: [
        { name: "e2e · playwright (chromium)", url: "https://github.com/o/r/actions/e2e · playwright (chromium)" },
        { name: "codecov/patch", url: null },
      ],
    });
  });

  test("a PR without checks has none", () => {
    const n = node([]);
    for (const c of n.commits.nodes) c.commit.statusCheckRollup = null;
    expect(pullDetail(n)).toMatchObject({ checks: null, checkCount: { total: 0, passed: 0, pending: 0 }, failed: [] });
  });
});

describe("PullDetails", () => {
  const detail = (n: number) => ({ n }) as PullDetail;

  test("keeps an answer 30 s and shares a fetch in flight; a failure is asked again", async () => {
    let now = 0;
    const asked: number[] = [];
    let fail = false;
    const cache = new PullDetails(async (_slug, n) => {
      asked.push(n);
      if (fail) throw new Error("gh");
      return detail(n);
    }, () => now);
    await Promise.all([cache.get("o/r", 1), cache.get("o/r", 1)]);
    now = 29_999;
    await cache.get("o/r", 1);
    expect(asked).toEqual([1]);
    now = 30_000;
    fail = true;
    await expect(cache.get("o/r", 1)).rejects.toThrow("gh");
    fail = false;
    expect(await cache.get("o/r", 1)).toEqual(detail(1));
    expect(asked).toEqual([1, 1, 1]);
  });
});
