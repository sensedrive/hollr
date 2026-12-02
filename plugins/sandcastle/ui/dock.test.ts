import { describe, expect, test } from "bun:test";
import { type ChildInfo, childLabel, childProgress, childStatus, roundLine, ticketPhase, withoutKey } from "./dock";
import type { Flow, Phase } from "./types";

test("ticket phase: busiest child, merged only when all are", () => {
  expect(ticketPhase(["merged", "queued"])).toBe("queued");
  expect(ticketPhase(["queued", "building", "failed"])).toBe("building");
  expect(ticketPhase(["merged", "merged"])).toBe("merged");
});

const stage = (s: string, state: Flow["stages"][number]["state"]) => ({ stage: s, state, startedAt: null, endedAt: null, reason: null, data: {} });
const assignment = (id: number, more: Partial<Flow["assignments"][number]> = {}): Flow["assignments"][number] => ({
  id,
  title: null,
  branch: null,
  role: null,
  result: "running",
  by: null,
  reason: null,
  reviewed: false,
  commits: 0,
  ...more,
});
const flow = (more: Partial<Flow>): Flow => ({
  kind: "batch",
  id: "f",
  project: null,
  ticket: null,
  branch: null,
  worktree: null,
  startedAt: "",
  updatedAt: "",
  endedAt: null,
  outcome: null,
  stages: [stage("worktree", "ok"), stage("sandcastle", "running"), stage("checks", "pending"), stage("pr", "pending"), stage("deploy", "pending"), stage("testplan", "pending")],
  current: "sandcastle",
  pass: null,
  iteration: { n: 3, max: 60 },
  active: [],
  assignments: [],
  paused: null,
  ...more,
});
const kid = (n: number, status: ChildInfo["status"], more: Partial<ChildInfo> = {}): ChildInfo => ({ n, status, blockedBy: null, note: null, reason: null, since: null, ...more });


describe("title without key", () => {
  test("drops the key a chip or story already shows, keeps everything else", () => {
    expect(withoutKey("Tabelle invoice_sequences anlegen (TENDR-1091)", "TENDR-1091")).toBe("Tabelle invoice_sequences anlegen");
    expect(withoutKey("shop_id wird NOT NULL (Folgerelease) (TENDR-817)", "TENDR-817")).toBe("shop_id wird NOT NULL (Folgerelease)");
    expect(withoutKey("TENDR-1091: Nummernkreis je Mandant", "TENDR-1091")).toBe("Nummernkreis je Mandant");
    expect(withoutKey("Export [TENDR-1091] als CSV", "TENDR-1091")).toBe("Export als CSV");
    // another ticket's key, a longer key with the same prefix, issues without ticket and no key stay
    expect(withoutKey("Folgt auf (TENDR-1075)", "TENDR-1091")).toBe("Folgt auf (TENDR-1075)");
    expect(withoutKey("Rest (TENDR-10910)", "TENDR-1091")).toBe("Rest (TENDR-10910)");
    expect(withoutKey("Nur (#12)", "#12")).toBe("Nur (#12)");
    expect(withoutKey("Titel (TENDR-1)", null)).toBe("Titel (TENDR-1)");
    expect(withoutKey("(TENDR-1091)", "TENDR-1091")).toBe("(TENDR-1091)");
  });
});

describe("child pill", () => {
  const f = flow({
    active: [
      { role: "implementer", assignment: 1, since: "2026-11-24T20:00:00Z" },
      { role: "reviewer", assignment: 2, since: "2026-11-24T19:52:00Z" },
    ],
    assignments: [
      assignment(1, { role: "implementer" }),
      assignment(2, { role: "reviewer", commits: 2 }),
      assignment(3, { reviewed: true, commits: 1 }),
      assignment(4, { result: "merged" }),
      assignment(5, { result: "rejected", by: "reviewer", reason: "Tests fehlen" }),
      assignment(6, { commits: 2 }),
    ],
  });
  const pill = (n: number, phase?: Phase, more: { blocker?: number; note?: string; blind?: boolean; reason?: string } = {}) =>
    childLabel(childStatus(n, { phase, flow: f, blind: more.blind ?? false, blocker: more.blocker ?? null, note: more.note ?? null, reason: more.reason ?? null }));

  test("from the flow: role at work, built and reviewed waits for the round's merge", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => pill(n, "building"))).toEqual(["Implementer", "Code-Review", "wartet auf Merge", "gemergt", "fehlgeschlagen", "Code-Review"]);
    expect(childStatus(5, { phase: "building", flow: f, blind: false }).reason).toBe("Tests fehlen");
    // a role at work says since when; nothing else does
    expect([1, 2, 3, 6].map((n) => childStatus(n, { phase: "building", flow: f, blind: false }).since)).toEqual(["2026-11-24T20:00:00Z", "2026-11-24T19:52:00Z", null, null]);
    // the merger at work: its children wait for (are in) the merge
    const merging = flow({ active: [{ role: "merger", assignment: null }], assignments: [assignment(7, { role: "merger", reviewed: true })] });
    expect(childLabel(childStatus(7, { phase: "reviewing", flow: merging, blind: false }))).toBe("wartet auf Merge");
  });

  test("without an assignment: the phase, a waiting child names its open blocker", () => {
    expect(pill(20, undefined)).toBe("wartet");
    expect(pill(20, "queued", { blocker: 3605 })).toBe("wartet auf #3605");
    // „Blockiert von“ text without #N blocks too; an open #N wins the pill
    expect(pill(20, "queued", { note: "Release v2.3.0" })).toBe("blockiert");
    expect(childStatus(20, { phase: "queued", flow: null, blind: false, note: "Release v2.3.0" })).toMatchObject({ status: "blocked", blockedBy: null, note: "Release v2.3.0" });
    expect(childStatus(20, { phase: "queued", flow: null, blind: false, blocker: 7, note: "Release v2.3.0" })).toMatchObject({ blockedBy: 7, note: null });
    // a child the loop works on anyway is shown as what it is
    expect(pill(1, "building", { note: "Release v2.3.0" })).toBe("Implementer");
    expect(pill(21, "no-commits")).toBe("ohne Commits");
    expect(pill(22, "failed", { reason: "kaputt" })).toBe("fehlgeschlagen");
    expect(childStatus(22, { phase: "failed", flow: null, blind: false, reason: "kaputt" }).reason).toBe("kaputt");
    expect(pill(23, "merged")).toBe("gemergt");
    expect(childLabel(childStatus(24, { phase: "building", flow: null, blind: false }))).toBe("Implementer");
    expect(childLabel(childStatus(25, { phase: "reviewing", flow: null, blind: false }))).toBe("Code-Review");
  });

  test("blind run: every child is „ohne Angabe“, never a guess", () => {
    expect(pill(1, "building", { blind: true })).toBe("ohne Angabe");
    expect(pill(4, "merged", { blind: true })).toBe("ohne Angabe");
  });
});

describe("run progress", () => {
  test("in children; blind says so", () => {
    const blind = Array.from({ length: 9 }, (_, i) => kid(i, "unknown"));
    expect(childProgress(blind, true)).toEqual({ text: "9 Kinder, Stand unbekannt", short: "9 Kinder · ?" });
    const all = [...Array.from({ length: 6 }, (_, i) => kid(i, "merged")), ...Array.from({ length: 12 }, (_, i) => kid(100 + i, "waiting"))];
    expect(childProgress(all, false)).toEqual({ text: "6 von 18 Kindern gemergt", short: "6/18 gemergt" });
    expect(childProgress([kid(1, "waiting")], false).text).toBe("0 von 1 Kind gemergt");
  });
});

describe("round line", () => {
  const at = (pairs: [number, ChildInfo["status"]][]) => pairs.map(([n, s]) => kid(n, s));
  test("planner, the roles at work, merge with its children – with the round and its maximum", () => {
    expect(roundLine(flow({ active: [{ role: "planner", assignment: null }] }), false, [])).toEqual({ text: "Runde 3 von max. 60 · jetzt: Planer wählt", step: "planner", steps: true });
    const working = at([
      [3605, "implementer"],
      [3604, "review"],
      [3601, "merged"],
    ]);
    expect(roundLine(flow({ active: [{ role: "implementer", assignment: 3605 }] }), false, working)).toEqual({
      text: "Runde 3 von max. 60 · jetzt: Implementer an #3605 · Code-Review an #3604",
      step: "building",
      steps: true,
    });
    const several = at([
      [3607, "implementer"],
      [3605, "implementer"],
      [3604, "review"],
    ]);
    expect(roundLine(flow({}), false, several).text).toBe("Runde 3 von max. 60 · jetzt: Implementer an #3605, #3607 · Code-Review an #3604");
    const merging = at([
      [3605, "ready"],
      [3603, "ready"],
      [3602, "waiting"],
    ]);
    expect(roundLine(flow({ active: [{ role: "merger", assignment: null }] }), false, merging)).toEqual({ text: "Runde 3 von max. 60 · jetzt: Merge (#3603, #3605)", step: "merge", steps: true });
    expect(roundLine(flow({ active: [{ role: "merger", assignment: null }] }), false, []).text).toBe("Runde 3 von max. 60 · jetzt: Merge");
    expect(roundLine(flow({ iteration: { n: 1, max: null } }), false, []).text).toBe("Runde 1");
  });

  test("after the loop: the stage the run is at, no round strip", () => {
    const done = flow({ stages: [stage("worktree", "ok"), stage("sandcastle", "ok"), stage("checks", "running")], current: "checks" });
    expect(roundLine(done, false, [])).toEqual({ text: "Schleife fertig · jetzt: Prüfungen", step: null, steps: false });
  });

  test("blind and without a flow", () => {
    expect(roundLine(null, true, [])).toEqual({ text: "Stand unbekannt – dieser Lauf schreibt kein Ablauf-Log", step: null, steps: false });
    expect(roundLine(null, false, at([[12, "implementer"]]))).toEqual({ text: "jetzt: Implementer an #12", step: "building", steps: false });
    expect(roundLine(null, false, []).text).toBe("Runde unbekannt");
  });
});
