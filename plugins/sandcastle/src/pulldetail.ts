/**
 * One pull request in full for Hollr's session context (GET /api/pull): state, review, size and the checks of its
 * last commit by name – what the board's PR list leaves out. The mapping is pure; `PullDetails` keeps each answer
 * 30 s so a panel polling every 30 s costs one GitHub query per PR and window, and shares one query in flight.
 */
import { type PullNode, toPull } from "./pulls";
import type { PullDetail } from "./types";

/** One check of the status rollup: a GitHub Actions run (CheckRun) or a commit status (StatusContext). */
export type CheckContext =
  | { __typename: "CheckRun"; name: string; status: string; conclusion: string | null; detailsUrl: string | null }
  | { __typename: "StatusContext"; context: string; state: string; targetUrl: string | null };

/** The node the detail query selects: the board's fields plus size and the rollup's contexts. */
export type PullDetailNode = Omit<PullNode, "commits"> & {
  additions: number;
  deletions: number;
  changedFiles: number;
  commits: {
    nodes: {
      commit: { statusCheckRollup: { state: string; contexts: { totalCount: number; nodes: CheckContext[] } } | null };
    }[];
  };
};

type Outcome = "passed" | "failed" | "pending" | "skipped";

const FAILED: Record<string, true> = { FAILURE: true, ERROR: true, TIMED_OUT: true, CANCELLED: true, ACTION_REQUIRED: true, STARTUP_FAILURE: true };
const SKIPPED: Record<string, true> = { SKIPPED: true, NEUTRAL: true, STALE: true };

function outcome(c: CheckContext): Outcome {
  if (c.__typename === "StatusContext") {
    if (c.state === "SUCCESS") return "passed";
    return FAILED[c.state] ? "failed" : "pending";
  }
  if (c.status !== "COMPLETED") return "pending";
  if (c.conclusion === "SUCCESS") return "passed";
  if (c.conclusion && SKIPPED[c.conclusion]) return "skipped";
  return "failed";
}

export function pullDetail(n: PullDetailNode): PullDetail {
  const pull = toPull(n);
  const rollup = n.commits.nodes[0]?.commit.statusCheckRollup ?? null;
  const contexts = rollup?.contexts.nodes ?? [];
  const failed: PullDetail["failed"] = [];
  let passed = 0;
  let pending = 0;
  for (const c of contexts) {
    const o = outcome(c);
    if (o === "passed") passed++;
    else if (o === "pending") pending++;
    else if (o === "failed")
      failed.push(
        c.__typename === "CheckRun" ? { name: c.name, url: c.detailsUrl } : { name: c.context, url: c.targetUrl },
      );
  }
  return {
    n: pull.n,
    title: pull.title,
    url: pull.url,
    state: pull.state,
    checks: pull.checks,
    review: pull.review,
    branch: pull.branch,
    base: pull.base,
    mergedAt: pull.mergedAt,
    keys: pull.keys,
    additions: n.additions,
    deletions: n.deletions,
    files: n.changedFiles,
    // skipped checks count nowhere: „11/12 grün“ means what ran
    checkCount: { total: passed + pending + failed.length, passed, pending },
    failed,
  };
}

const TTL = 30_000;

export class PullDetails {
  private readonly cache = new Map<string, { at: number; value: Promise<PullDetail> }>();

  constructor(
    private readonly fetch: (slug: string, n: number) => Promise<PullDetail>,
    private readonly now: () => number = Date.now,
  ) {}

  /** The PR, at most 30 s old; a failed fetch is not kept. */
  get(slug: string, n: number): Promise<PullDetail> {
    const key = `${slug}#${n}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < TTL) return hit.value;
    for (const [k, v] of this.cache) if (this.now() - v.at >= TTL) this.cache.delete(k);
    const value = this.fetch(slug, n);
    this.cache.set(key, { at: this.now(), value });
    value.catch(() => {
      if (this.cache.get(key)?.value === value) this.cache.delete(key);
    });
    return value;
  }
}
