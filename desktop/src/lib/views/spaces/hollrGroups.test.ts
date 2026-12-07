import { describe, expect, test } from "bun:test";
import { byKind, bySection, cleanTitle, entryTitle, hollrEntries, type LiveGrill, type LiveRun, showsProject, splitTitle } from "./hollrGroups";
import type { FullSpace } from "./spaces";

const sp = (s: Partial<FullSpace> & { id: string; label: string }): FullSpace => ({
  root: `/p/${s.id}`,
  isWorktree: false,
  status: "idle",
  number: Number(s.id.slice(1)),
  ...s,
});
const run = (id: string, kind: "session" | "worktree", project = "tendr") => ({ id, project, kind });
const pr = (n: number, state?: "open" | "merged" | "closed", title?: string) => ({ n, url: `https://x/pull/${n}`, ...(state ? { state } : {}), ...(title ? { title } : {}) });
const names = (list: { name: string }[]) => list.map((e) => e.name);
const status = (s: FullSpace) => s.status ?? "unknown";
const liveRun = (over: Partial<LiveRun>): LiveRun => ({
  slug: "o/tendr", pane: null, cwd: "/elsewhere", branch: "main", status: "ended", progress: { total: 5, merged: 3 }, issues: [], pr: null, flow: null, ...over,
});
const liveGrill = (over: Partial<LiveGrill>): LiveGrill => ({
  slug: "o/tendr", n: 3278, key: "TENDR-979", pane: null, status: "running", step: 2, steps: null, ...over,
});

describe("Sandcastle entries", () => {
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
  const by = bySection(hollrEntries("wk", spaces, status));

  test("a run's session and worktree are one entry, opened at the session, named like the worktree", () => {
    expect(by.review.length).toBe(1);
    const e = by.review[0]!;
    expect([e.primary.id, e.worktree?.id, e.name, e.pr?.n, e.server]).toEqual(["w1", "w2", "PR 3772 · TENDR-1128 TENDR-1110", 3772, "wk"]);
  });

  test("sorted by where they stand; leftover sessions and own spaces apart", () => {
    // newest first (herdr's number) where no PR orders them
    expect(names(by.active)).toEqual(["TENDR-1145 · #3776", "TENDR-1113 TENDR-1130"]);
    expect(names(by.done)).toEqual(["PR 3653 · TENDR-1099 TENDR-1100"]);
    expect(names(by.older)).toEqual(["Touren Patrick 26.11.", "tendr"]);
    expect(Object.values(by).flat().some((e) => e.primary.id === "w8")).toBe(false);
  });

  test("waiting for you wins over working and the PR; the project shows once there are several", () => {
    const two = bySection(hollrEntries("wk", [
      sp({ id: "w1", label: "PR 3 · A-1", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(3, "open") }),
      sp({ id: "w2", label: "Sandcastle ilims", origin: "sandcastle", status: "working" }),
      sp({ id: "w3", label: "Grill B-2 · #9", origin: "grill", status: "blocked" }),
    ], status));
    expect(names(two.waiting)).toEqual(["B-2 · #9"]);
    expect(names(two.active)).toEqual(["ilims"]);
    expect(two.review.map((e) => e.project)).toEqual(["tendr"]);
    expect(showsProject(two)).toBe(true);
    expect(showsProject(by)).toBe(false);
  });

  test("machines merge into one list, each entry keeps its machine", () => {
    const all = bySection([
      ...hollrEntries("wk", [sp({ id: "w1", label: "PR 10 · A-1", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(10, "open") })], status),
      ...hollrEntries("mm", [sp({ id: "w1", label: "PR 12 · A-2", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(12, "open") })], status),
    ]);
    expect(all.review.map((e) => e.key)).toEqual(["mm|w1", "wk|w1"]);
  });

  test("a run whose flow ended is through: a session still spinning keeps it out of Läuft, no PR means done", () => {
    const ended = (id: string, kind: "session" | "worktree", outcome: "ok" | "aborted") => ({ ...run(id, kind), outcome });
    const by = bySection(hollrEntries("wk", [
      // the flow ended ok and the PR is merged, but the session still waits on a watcher it never stopped
      sp({ id: "w1", label: "Sandcastle tendr · PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", status: "working", run: ended("r1", "session", "ok"), pr: pr(3772, "merged") }),
      sp({ id: "w2", label: "PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", isWorktree: true, run: ended("r1", "worktree", "ok"), pr: pr(3772, "merged") }),
      // aborted before it had a PR
      sp({ id: "w3", label: "TENDR-1113 TENDR-1130", origin: "sandcastle", isWorktree: true, run: ended("r2", "worktree", "aborted") }),
      // still going
      sp({ id: "w4", label: "Sandcastle tendr · TENDR-1150", origin: "sandcastle", status: "working", run: run("r3", "session") }),
      // through, but its session asks you something
      sp({ id: "w5", label: "Sandcastle tendr · PR 3900", origin: "sandcastle", status: "blocked", run: ended("r4", "session", "ok"), pr: pr(3900, "open") }),
    ], status));
    expect(names(by.done)).toEqual(["PR 3772 · TENDR-1128 TENDR-1110", "TENDR-1113 TENDR-1130"]);
    expect(by.done.map((e) => e.outcome)).toEqual(["ok", "aborted"]);
    expect(names(by.active)).toEqual(["TENDR-1150"]);
    expect(names(by.waiting)).toEqual(["PR 3900"]);
  });

  test("a finished run opens at its worktree (the PR's branch), not at the session in the repo's main folder", () => {
    const ended = (kind: "session" | "worktree") => ({ ...run("r1", kind), outcome: "ok" as const });
    const session = sp({ id: "w1", label: "Sandcastle tendr · PR 3990 · TENDR-1153", origin: "sandcastle", run: ended("session"), pr: pr(3990, "open"), root: "/p/tendr" });
    const tree = sp({ id: "w2", label: "PR 3990 · TENDR-1153 Schnellerfassung", origin: "sandcastle", isWorktree: true, run: ended("worktree"), pr: pr(3990, "open"), root: "/wt/tendr-1153" });
    expect(hollrEntries("wk", [session, tree], status)[0]!.opens.id).toBe("w2");
    // still going: the session, where it works; through but asking you something: the session too
    expect(hollrEntries("wk", [{ ...session, run: run("r1", "session") }, { ...tree, run: run("r1", "worktree") }], status)[0]!.opens.id).toBe("w1");
    expect(hollrEntries("wk", [{ ...session, status: "blocked" }, tree], status)[0]!.opens.id).toBe("w1");
  });
});

describe("what the gate adds", () => {

  test("a run is found by its flow, a grill by its pane or issue number", () => {
    const [r, g] = hollrEntries("wk", [
      sp({ id: "w1", label: "TENDR-1113", origin: "sandcastle", isWorktree: true, run: run("flow-7", "worktree") }),
      sp({ id: "w2", label: "Grill TENDR-979 · #3278", origin: "grill" }),
    ], status, { runs: [liveRun({ flow: { id: "flow-7", file: "f", iteration: { n: 2 }, current: "sandcastle", stages: [] } })], grills: [liveGrill({ status: "waiting" })] });
    expect(r!.run?.flow?.iteration?.n).toBe(2);
    expect([g!.grill?.n, g!.section]).toEqual([3278, "waiting"]);
  });

  test("a session in the repo's own folder does not take another run of that repo", () => {
    const [own, leftover] = hollrEntries("wk", [
      sp({ id: "w1", label: "Sandcastle tendr · PR 3809", origin: "sandcastle", run: run("flow-3809", "session"), root: "/p/tendr", pr: pr(3809, "open") }),
      sp({ id: "w2", label: "Sandcastle tendr · Touren", origin: "sandcastle", root: "/p/tendr" }),
    ], status, { runs: [liveRun({ cwd: "/p/tendr", status: "running", flow: { id: "flow-412", file: "f", iteration: null, current: null, stages: [] } }), liveRun({ cwd: "/p/tendr", flow: { id: "flow-3809", file: "g", iteration: null, current: null, stages: [] } })], grills: [] });
    expect([own!.run?.flow?.id, own!.section]).toEqual(["flow-3809", "review"]);
    expect([leftover!.run, leftover!.section]).toEqual([undefined, "older"]);
  });

  test("a grill the gate reports done is done even while its session is idle", () => {
    const [g] = hollrEntries("wk", [sp({ id: "w2", label: "Grill TENDR-979 · #3278", origin: "grill" })], status,
      { runs: [], grills: [liveGrill({ status: "done" })] });
    expect(g!.section).toBe("done");
  });

  test("a grill session the gate no longer reports is over, not running – while it sits idle", () => {
    const renamed = sp({ id: "w2", label: "Auto-Grill TENDR-1122 + TENDR-1123 · #3688 #3689", origin: "grill" });
    expect(hollrEntries("wk", [renamed], status, { runs: [], grills: [] })[0]!.section).toBe("done");
    // still working, or the gate not loaded yet: it goes on
    expect(hollrEntries("wk", [{ ...renamed, status: "working" }], status, { runs: [], grills: [] })[0]!.section).toBe("active");
    expect(hollrEntries("wk", [renamed], status)[0]!.section).toBe("active");
    // a label with several issues finds the grill of any of them
    const [g] = hollrEntries("wk", [renamed], status, { runs: [], grills: [liveGrill({ n: 3689, status: "waiting" })] });
    expect([g!.grill?.n, g!.section]).toEqual([3689, "waiting"]);
  });

  test("a grill that ended before its last step is aborted, one through all steps finished", () => {
    const one = (step: number | null) =>
      hollrEntries("wk", [sp({ id: "w2", label: "Grill TENDR-979 · #3278", origin: "grill" })], status, { runs: [], grills: [liveGrill({ status: "ended", step })] })[0]!;
    expect([one(1).section, one(1).outcome]).toEqual(["done", "aborted"]);
    expect(one(8).outcome).toBeUndefined();
    expect(one(null).outcome).toBeUndefined();
  });
});

describe("titles", () => {
  test("PR, ticket keys, issue and summary come apart", () => {
    expect(splitTitle("PR 3809 · TENDR-1106 TENDR-1144 Lieferscheine drucken")).toEqual({ pr: 3809, keys: ["TENDR-1106", "TENDR-1144"], issues: [], summary: "Lieferscheine drucken" });
    expect(splitTitle("TENDR-1145 · #3776")).toEqual({ keys: ["TENDR-1145"], issues: [3776], summary: "" });
    expect(splitTitle("TENDR-1104: Abweichende Öffnungszeiten")).toEqual({ keys: ["TENDR-1104"], issues: [], summary: "Abweichende Öffnungszeiten" });
    expect(splitTitle("Touren Patrick 26.11.")).toEqual({ keys: [], issues: [], summary: "Touren Patrick 26.11." });
    // „+2“ counts the keys left out of the name – never a summary of its own
    expect(splitTitle("PR 3809 · TENDR-1106 TENDR-1144 TENDR-1130 TENDR-1112 +2")).toEqual({ pr: 3809, keys: ["TENDR-1106", "TENDR-1144", "TENDR-1130", "TENDR-1112"], more: 2, issues: [], summary: "" });
    expect(splitTitle("Plan +2 Tage")).toEqual({ keys: [], issues: [], summary: "Plan +2 Tage" });
    // a run without ticket keys is named after its children
    expect(splitTitle("#421 #422 #425")).toEqual({ keys: [], issues: [421, 422, 425], summary: "" });
    // an agent's name for a grill of several tickets
    expect(splitTitle("TENDR-1122 + TENDR-1123 · #3688 #3689")).toEqual({ keys: ["TENDR-1122", "TENDR-1123"], issues: [3688, 3689], summary: "" });
  });

  test("a name without words takes the PR's title, else the run's issue, else the grill's issue title", () => {
    const [withPr, withIssue, grill] = hollrEntries("wk", [
      sp({ id: "w1", label: "PR 3772 · TENDR-1128", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(3772, "open", "TENDR-1128: Allergene im Bestellformular") }),
      sp({ id: "w2", label: "#4 #5", origin: "sandcastle", isWorktree: true, run: run("r2", "worktree"), root: "/wt/r2" }),
      sp({ id: "w3", label: "Grill TENDR-979 · #3278", origin: "grill" }),
    ], status, { runs: [liveRun({ cwd: "/wt/r2", status: "running", issues: [{ n: 4, title: "Touren-Übersicht für Fahrer" }] })], grills: [] });
    expect(entryTitle(withPr!).summary).toBe("Allergene im Bestellformular");
    expect(entryTitle(withIssue!).summary).toBe("Touren-Übersicht für Fahrer");
    expect(entryTitle(grill!, { issue: "TENDR-979 Abholzeiten je Standort" })).toEqual({ keys: ["TENDR-979"], issues: [3278], summary: "Abholzeiten je Standort" });
  });

  test("a run named by its tickets takes its first ticket's summary, never the title of the issue it works on", () => {
    const [e] = hollrEntries("wk", [
      sp({ id: "w1", label: "TENDR-1000 TENDR-995 +7", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), root: "/wt/r1" }),
    ], status, { runs: [liveRun({ cwd: "/wt/r1", status: "running", issues: [{ n: 4055, title: "Einrichtung: Schalter „Listen an der Ausgabe anzeigen“ (TENDR-996)" }] })], grills: [] });
    expect(entryTitle(e!).summary).toBe("");
    expect(entryTitle(e!, { ticket: "Nachbuchung an der Essenausgabe erlauben" }).summary).toBe("Nachbuchung an der Essenausgabe erlauben");
  });

  test("a name cut with „…“ takes the PR's whole title when that is how it goes on", () => {
    const [e] = hollrEntries("wk", [
      sp({ id: "w1", label: "PR 3990 · TENDR-1153 Schnellerfassung – Bestellungen …", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"),
        pr: pr(3990, "open", "✨ TENDR-1153: Schnellerfassung – Bestellungen mehrerer Kunden per Tastatur") }),
    ], status);
    expect(entryTitle(e!).summary).toBe("Schnellerfassung – Bestellungen mehrerer Kunden per Tastatur");
  });
});

describe("noise in titles", () => {
  test("escapes decoded, emoji, commit type and batch date taken off", () => {
    expect(cleanTitle("ADR 0052 doppelt vergeben \\u2014 eine Entscheidung")).toBe("ADR 0052 doppelt vergeben — eine Entscheidung");
    expect(cleanTitle("✨ feat(backoffice-app): batch 2026-12-01, TENDR-1128 TENDR-1110")).toBe("TENDR-1128 TENDR-1110");
    expect(cleanTitle("Hinweis: bleibt")).toBe("Hinweis: bleibt");
  });

  test("a run named only by its keys takes its ticket's summary over the PR's batch title", () => {
    const [e] = hollrEntries("wk", [
      sp({ id: "w1", label: "PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"),
        pr: pr(3772, "open", "✨ feat(backoffice-app): batch 2026-12-01, TENDR-1128 TENDR-1110") }),
    ], status);
    expect(entryTitle(e!).summary).toBe("");
    expect(entryTitle(e!, { ticket: "Allergene im Bestellformular" }).summary).toBe("Allergene im Bestellformular");
  });
});

describe("by kind", () => {
  test("what waits on top for both kinds, then runs and grills each with their finished ones apart", () => {
    const k = byKind(bySection(hollrEntries("wk", [
      sp({ id: "w1", label: "PR 3 · A-1", origin: "sandcastle", isWorktree: true, run: run("r1", "worktree"), pr: pr(3, "open") }),
      sp({ id: "w2", label: "PR 2 · A-2", origin: "sandcastle", isWorktree: true, run: run("r2", "worktree"), pr: pr(2, "merged") }),
      sp({ id: "w3", label: "Grill B-2 · #9", origin: "grill", status: "blocked" }),
      sp({ id: "w4", label: "Grill B-3 · #10", origin: "grill", status: "working" }),
      sp({ id: "w5", label: "Grill B-4 · #11", origin: "grill", status: "done" }),
    ], status)));
    expect([k.waiting, k.runs, k.runsDone, k.grills, k.grillsDone].map(names)).toEqual([
      ["B-2 · #9"], ["PR 3 · A-1"], ["PR 2 · A-2"], ["B-3 · #10"], ["B-4 · #11"],
    ]);
  });

  test("a run is found by its PR when its flow and pane are unknown", () => {
    const [e] = hollrEntries("wk", [sp({ id: "w1", label: "PR 3772 · A-1", origin: "sandcastle", pr: pr(3772, "open") })], status,
      { runs: [liveRun({ pr: 3772, status: "running" })], grills: [] });
    expect(e!.section).toBe("active");
  });
});
