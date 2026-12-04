import { describe, expect, mock, test } from "bun:test";
import type { Worktree } from "../src/lib/views/worktrees/worktrees";

// worktrees.ts's gate wrappers pull in the Tauri runtime – cut that off; the import below must come after the mock
mock.module("$lib/api", () => ({ gate: () => Promise.reject(new Error("no gate in tests")) }));
const { quietWorktrees, QUIET_MS } = await import("../src/lib/views/worktrees/worktrees");

const NOW = Date.parse("2026-12-04T12:00:00Z");
const MB = 1e6;
const wt = (o: Partial<Worktree>): Worktree => ({
  path: "/w/tendr/3561", repo: "/p/tendr", branch: "feature/queue-1", head: "abc", tool: "sandcastle",
  lastCommit: NOW - 20 * 86_400_000, lastChange: NOW - 20 * 86_400_000, dirty: 1, unpushed: 0, merged: false, missing: false, tidy: false,
  size: 2000 * MB,
  dirs: [
    { name: "node_modules", path: "node_modules", size: 1800 * MB },
    { name: ".next", path: "apps/web/.next", size: 120 * MB },
  ],
  ...o,
});

describe("quietWorktrees („Build-Ordner ruhiger Worktrees“)", () => {
  test("untouched for 14 days, in no space, not aufräumbar: its build folders, split by kind", () => {
    const [q] = quietWorktrees([wt({})], NOW);
    expect(q?.dirs.map((d) => d.path)).toEqual(["node_modules", "apps/web/.next"]);
    expect(q).toMatchObject({ deps: 1800 * MB, build: 120 * MB, size: 1920 * MB });
  });

  test("never one in use, recent, aufräumbar (it goes whole), gone, forgotten or with a job", () => {
    const out = quietWorktrees([
      wt({ path: "a", space: { id: "w1", label: "x" } }),
      wt({ path: "b", lastChange: NOW - QUIET_MS + 3600_000 }),
      wt({ path: "c", tidy: true }),
      wt({ path: "d", missing: true }),
      wt({ path: "e", orphan: true }),
      wt({ path: "f", job: { phase: "queued", startedAt: NOW } }),
      wt({ path: "g", artifacts: { phase: "failed", startedAt: NOW, error: "x" } }),
      wt({ path: "h", lastChange: null }),
      wt({ path: "i", dirs: [] }),
    ], NOW);
    expect(out).toEqual([]);
  });

  test("only the known names; the biggest first", () => {
    const out = quietWorktrees([
      wt({ path: "small", dirs: [{ name: "dist", path: "dist", size: 5 * MB }, { name: "src", path: "src", size: 900 * MB }] }),
      wt({ path: "big" }),
    ], NOW);
    expect(out.map((q) => q.w.path)).toEqual(["big", "small"]);
    expect(out[1]?.dirs.map((d) => d.name)).toEqual(["dist"]);
  });
});
