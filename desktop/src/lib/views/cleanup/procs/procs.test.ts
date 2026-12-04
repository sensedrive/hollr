import { describe, expect, test } from "bun:test";
import { leftoverLabel } from "./labels";
import { filterCounts, groupsOf, leftoverRss, memoryParts, type ProcEntry, type ProcsScan } from "./procs";

const GB = 1024 ** 3;
const entry = (pid: number, group: ProcEntry["group"], rss: number, extra: Partial<ProcEntry> = {}): ProcEntry => ({
  pid, started: 0, group, name: String(pid), command: "", rss, cpu: 0, uptime: 0, count: 1, members: [], ports: [], ...extra,
});
const groups = (agents: number, dev: number, browser: number, containers: number, other: number): ProcsScan["groups"] => ({
  agents: { rss: agents, count: 1 }, dev: { rss: dev, count: 1 }, browser: { rss: browser, count: 1 },
  containers: { rss: containers, count: 1 }, other: { rss: other, count: 1 },
});
const mem = (used: number, total = 24 * GB) => ({ total, used, available: total - used, swapTotal: 0, swapUsed: 0, pressure: "normal" as const });

describe("memoryParts", () => {
  test("the groups, then what the system holds beyond them, then what is available", () => {
    const parts = memoryParts(mem(20 * GB), groups(2 * GB, 2 * GB, 1 * GB, 1 * GB, 3 * GB));
    expect(parts.map((p) => [p.id, p.bytes / GB])).toEqual([
      ["agents", 2], ["dev", 2], ["browser", 1], ["containers", 1], ["other", 3], ["system", 11], ["available", 4],
    ]);
  });

  test("RSS counting shared pages twice never makes the bar longer than what is in use", () => {
    const parts = memoryParts(mem(10 * GB), groups(8 * GB, 8 * GB, 0, 0, 4 * GB));
    const used = parts.filter((p) => p.id !== "available").reduce((n, p) => n + p.bytes, 0);
    expect(Math.round(used)).toBe(10 * GB);
    expect(parts.find((p) => p.id === "system")?.bytes).toBe(0);
    expect(Math.round(parts.find((p) => p.id === "agents")?.bytes ?? 0)).toBe(4 * GB);
  });
});

describe("filters", () => {
  const entries = [
    entry(1, "agents", 3 * GB),
    entry(2, "dev", 1 * GB, { leftover: "cwd-gone" }),
    entry(3, "dev", 2 * GB),
    entry(4, "browser", 1.5 * GB, { leftover: "orphan" }),
  ];
  const scan = { entries, groups: groups(3 * GB, 3 * GB, 1.5 * GB, 0, 0) };

  test("Verwaist keeps only the leftovers, each in its group, the biggest first", () => {
    const gs = groupsOf(scan, "leftover");
    expect(gs.find((g) => g.id === "dev")?.rows.map((e) => e.pid)).toEqual([2]);
    expect(gs.find((g) => g.id === "browser")?.rows.map((e) => e.pid)).toEqual([4]);
    expect(gs.find((g) => g.id === "agents")?.rows).toEqual([]);
    // the group's numbers stay the machine's
    expect(gs.find((g) => g.id === "dev")?.rss).toBe(3 * GB);
  });

  test("groups by what they take, containers first on a machine full of PR stacks, Sonstige last", () => {
    const order = groupsOf({ entries: [], groups: groups(3 * GB, 1 * GB, 2 * GB, 38 * GB, 40 * GB) }, "all").map((g) => g.id);
    expect(order).toEqual(["containers", "agents", "browser", "dev", "other"]);
  });

  test("one group; counts for the chips; what the leftovers free", () => {
    expect(groupsOf(scan, "dev").find((g) => g.id === "dev")?.rows.map((e) => e.pid)).toEqual([3, 2]);
    expect(filterCounts(entries)).toMatchObject({ all: 4, leftover: 2, agents: 1, dev: 2, browser: 1, containers: 0, other: 0 });
    expect(leftoverRss(entries)).toBe(2.5 * GB);
  });

  test("a deleted folder of a tool's worktree reads as a deleted worktree", () => {
    expect(leftoverLabel("cwd-gone", { cwd: "/Users/m/.herdr/worktrees/tendr/3601" })).toBe("Worktree gelöscht");
    expect(leftoverLabel("cwd-gone", { cwd: "/tmp/x" })).toBe("Ordner gelöscht");
    expect(leftoverLabel("orphan", {})).toBe("Elternprozess beendet");
  });
});
