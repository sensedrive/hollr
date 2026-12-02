import { describe, expect, test } from "bun:test";
import { hollrEntries } from "./hollrGroups";
import type { FullSpace } from "./spaces";

const sp = (s: Partial<FullSpace> & { id: string; label: string }): FullSpace => ({
  root: `/p/${s.id}`,
  isWorktree: false,
  status: "idle",
  number: Number(s.id.slice(1)),
  ...s,
});
const run = (id: string, kind: "session" | "worktree", project = "tendr") => ({ id, project, kind });
const pr = (n: number, state?: "open" | "merged" | "closed") => ({ n, url: `https://x/pull/${n}`, ...(state ? { state } : {}) });
const names = (list: { name: string }[]) => list.map((e) => e.name);

describe("Sandcastle & Grills", () => {
  const spaces = [
    sp({ id: "w1", label: "Sandcastle tendr · PR 3772 · TENDR-1128", origin: "sandcastle", run: run("r1", "session"), pr: pr(3772, "open") }),
    sp({ id: "w2", label: "PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(3772, "open") }),
    sp({ id: "w3", label: "PR 3653 · TENDR-1099 TENDR-1100", origin: "sandcastle", isWorktree: true, run: run("r2", "worktree"), pr: pr(3653, "merged") }),
    sp({ id: "w4", label: "TENDR-1113 TENDR-1130", origin: "sandcastle", isWorktree: true, run: run("r3", "worktree") }),
    sp({ id: "w5", label: "Auto-Grill TENDR-1145 · #3776", origin: "grill", status: "working" }),
    sp({ id: "w6", label: "Sandcastle tendr", origin: "sandcastle" }),
    sp({ id: "w7", label: "Sandcastle tendr · Touren Patrick 26.11.", origin: "sandcastle" }),
    sp({ id: "w8", label: "hollr" }),
  ];
  const by = hollrEntries(spaces, (s) => s.status ?? "unknown");

  test("a run's session and worktree are one entry, opened at the session, named like the worktree", () => {
    expect(by.review.length).toBe(1);
    const e = by.review[0]!;
    expect([e.primary.id, e.worktree?.id, e.name, e.pr?.n]).toEqual(["w1", "w2", "PR 3772 · TENDR-1128 TENDR-1110", 3772]);
  });

  test("sorted by where they stand; leftover sessions and own spaces apart", () => {
    // newest first (herdr's number) where no PR orders them
    expect(names(by.active)).toEqual(["TENDR-1145 · #3776", "TENDR-1113 TENDR-1130"]);
    expect(names(by.done)).toEqual(["PR 3653 · TENDR-1099 TENDR-1100"]);
    expect(names(by.older)).toEqual(["Touren Patrick 26.11.", "tendr"]);
    expect(Object.values(by).flat().some((e) => e.primary.id === "w8")).toBe(false);
  });

  test("working wins over the PR; the project shows once there are several", () => {
    const two = hollrEntries(
      [
        sp({ id: "w1", label: "PR 3 · A-1", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(3, "open") }),
        sp({ id: "w2", label: "Sandcastle ilims", origin: "sandcastle", status: "working" }),
      ],
      (s) => s.status ?? "unknown",
    );
    expect(names(two.active)).toEqual(["ilims"]);
    expect(names(two.review)).toEqual(["tendr · PR 3 · A-1"]);
  });
});
