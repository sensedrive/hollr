import { describe, expect, test } from "bun:test";
import { OLDER_MS, quietGroups, sectionOf, type SectionInput } from "./sections";

const s = (over: Partial<SectionInput>): SectionInput => ({ status: "idle", agent: "omp", castle: false, mine: false, ...over });

describe("sectionOf", () => {
  test("an entry decides first: questions and waiting agents need you, results are fresh", () => {
    expect(sectionOf(s({ status: "blocked", entry: "ask" }))).toBe("needs");
    expect(sectionOf(s({ status: "blocked", entry: "waiting", castle: true }))).toBe("needs");
    expect(sectionOf(s({ status: "done", entry: "error" }))).toBe("fresh");
    expect(sectionOf(s({ status: "done", entry: "done", castle: true }))).toBe("fresh");
  });

  test("working sessions show, Sandcastle ones too", () => {
    expect(sectionOf(s({ status: "working" }))).toBe("working");
    expect(sectionOf(s({ status: "working", castle: true }))).toBe("working");
  });

  test("a run's session that outlived its run is quiet, not working – unless it asks something", () => {
    expect(sectionOf(s({ status: "working", castle: true, lingering: true }))).toBe("quiet");
    expect(sectionOf(s({ status: "working", castle: true, lingering: true, entry: "ask" }))).toBe("needs");
  });

  test("quiet: agents and shells opened in Hollr, never a quiet Sandcastle session", () => {
    expect(sectionOf(s({ status: "idle" }))).toBe("quiet");
    // a seen result or a dismissed question is quiet again
    expect(sectionOf(s({ status: "done" }))).toBe("quiet");
    expect(sectionOf(s({ status: "blocked" }))).toBe("quiet");
    expect(sectionOf(s({ status: "idle", castle: true }))).toBe(null);
    expect(sectionOf(s({ status: "unknown", agent: null }))).toBe(null);
    expect(sectionOf(s({ status: "unknown", agent: null, mine: true }))).toBe("quiet");
  });
});

describe("quietGroups", () => {
  const now = 1_000 * OLDER_MS;
  const h = (n: number) => now - n * 3_600_000;
  const rows = [
    { id: "a", space: "tendr", at: h(5) },
    { id: "b", space: "bpg", at: h(2) },
    { id: "c", space: "tendr", at: h(1) },
    { id: "d", space: "tendr", at: h(30) },
    { id: "e", space: "haccp", at: h(48) },
  ];
  const groups = quietGroups(rows, (r) => r.space, (r) => r.at, now);

  test("recent groups by space, newest group and newest session first", () => {
    expect(groups.recent.map((g) => [g.key, g.items.map((r) => r.id)])).toEqual([["tendr", ["c", "a"]], ["bpg", ["b"]]]);
    expect(groups.recent[0]!.at).toBe(h(1));
  });

  test("a session still for more than a day goes under Ältere, its space may show in both parts", () => {
    expect(groups.older.map((g) => [g.key, g.items.map((r) => r.id)])).toEqual([["tendr", ["d"]], ["haccp", ["e"]]]);
  });
});
