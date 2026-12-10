import { describe, expect, test } from "bun:test";
import { tokenize } from "./filter";
import { compileTerms, parse } from "./query";
import {
  assigneeLogin,
  buildLine,
  compileTickets,
  driftText,
  dropStatus,
  guardItemText,
  guardSummary,
  initials,
  liveState,
  openChildren,
  prText,
  statusColumn,
  ticketColumns,
  unifiedColumn,
  workflowDropStatus,
} from "./tickets";
import type { JiraStatus, JiraTicket, PullRequest, PullState } from "./types";

const statuses: JiraStatus[] = [
  { name: "Backlog", category: "new" },
  { name: "Selected", category: "new" },
  { name: "In Progress", category: "indeterminate" },
  { name: "Testing", category: "indeterminate" },
  { name: "Done", category: "done" },
];

const ticket = (key: string, extra: Partial<JiraTicket> = {}): JiraTicket => ({
  key,
  summary: `Ticket ${key}`,
  status: "Backlog",
  category: "new",
  labels: [],
  assignee: null,
  type: "Story",
  subtask: false,
  epic: null,
  parent: null,
  priority: null,
  created: "",
  updated: "",
  url: null,
  family: { children: [] },
  derived: null,
  drift: [],
  prs: [],
  inMain: null,
  released: null,
  ...extra,
});

const member = (n: number, state: "open" | "closed" = "open", labels: string[] = []) => ({ n, title: `#${n}`, state, labels });

describe("columns", () => {
  test("Zu grillen before Selected, no Sandcastle column (the dock has the runs)", () => {
    expect(ticketColumns(statuses, "Selected").map((c) => c.key)).toEqual(["s:Backlog", "grill", "s:Selected", "s:In Progress", "s:Testing", "s:Done"]);
  });
  test("without Selected: no grill column", () => {
    expect(ticketColumns(statuses, null).map((c) => c.key)).toEqual(["s:Backlog", "s:Selected", "s:In Progress", "s:Testing", "s:Done"]);
    expect(ticketColumns(statuses, "Gibt es nicht").map((c) => c.kind)).not.toContain("grill");
  });
  test("Selected without a story is still to grill", () => {
    expect(statusColumn(ticket("A-1", { status: "Selected" }), "Selected")).toBe("grill");
    expect(statusColumn(ticket("A-1", { status: "Selected", family: { story: member(5), children: [] } }), "Selected")).toBe("s:Selected");
    expect(statusColumn(ticket("A-1", { status: "In Progress" }), "Selected")).toBe("s:In Progress");
  });
  test("drop target → status", () => {
    const t = ticket("A-1", { status: "Backlog" });
    expect(workflowDropStatus("grill", t, "Selected")).toBe("Selected");
    expect(workflowDropStatus("s:Testing", t, "Selected")).toBe("Testing");
    expect(workflowDropStatus("s:Backlog", t, "Selected")).toBeNull();
    expect(workflowDropStatus("lane@m1", t, "Selected")).toBeNull();
  });
});

describe("unified columns (every project at once)", () => {
  const states = { selected: "Selected", inProgress: "In Progress", testing: "Testing", done: "Done" };
  const project = { states, statuses };
  const story = { story: member(5), children: [] };

  test("each ticket lands in one of the six by its project's states", () => {
    const col = (extra: Partial<JiraTicket>) => unifiedColumn(ticket("A-1", extra), states);
    expect(col({ status: "Backlog" })).toBe("backlog");
    expect(col({ status: "Selected" })).toBe("grill");
    expect(col({ status: "Selected", family: story })).toBe("selected");
    expect(col({ status: "In Progress", category: "indeterminate" })).toBe("progress");
    // a status of its own in the middle of the workflow is work in progress
    expect(col({ status: "Review", category: "indeterminate" })).toBe("progress");
    expect(col({ status: "Testing", category: "indeterminate" })).toBe("testing");
    expect(col({ status: "Won't do", category: "done" })).toBe("done");
    // without a testing state the project's testing status is just work in progress
    expect(unifiedColumn(ticket("A-1", { status: "Testing", category: "indeterminate" }), { ...states, testing: null })).toBe("progress");
  });

  test("a drop asks for the project's own status; none when it has none or the ticket is there", () => {
    const working = ticket("A-1", { status: "In Progress", category: "indeterminate" });
    expect(dropStatus("backlog", working, project)).toBe("Backlog");
    expect(dropStatus("grill", working, project)).toBe("Selected");
    expect(dropStatus("selected", working, project)).toBe("Selected");
    expect(dropStatus("testing", working, project)).toBe("Testing");
    expect(dropStatus("done", working, project)).toBe("Done");
    expect(dropStatus("progress", working, project)).toBeNull();
    // in „In Arbeit“ by its category: a drop there changes nothing
    expect(dropStatus("progress", ticket("A-2", { status: "Review", category: "indeterminate" }), project)).toBeNull();
    // Selected without a story sits in „Zu grillen“; „Ausgewählt“ is the same status
    expect(dropStatus("selected", ticket("A-3", { status: "Selected" }), project)).toBeNull();
    expect(dropStatus("testing", working, { states: { ...states, testing: null }, statuses })).toBeNull();
    // Backlog: the first „new“ status that is not Selected
    const own: JiraStatus[] = [{ name: "Selected", category: "new" }, { name: "To Do", category: "new" }, ...statuses.slice(2)];
    expect(dropStatus("backlog", working, { states, statuses: own })).toBe("To Do");
  });
});

describe("lanes", () => {
  const t = ticket("A-1", {
    status: "In Progress",
    category: "indeterminate",
    family: { story: member(10), grill: member(9), children: [member(11, "closed"), member(12), member(13)] },
  });
  test("open children only, story and grill excluded", () => {
    expect(openChildren(t)).toEqual([12, 13]);
  });
});

describe("card facts", () => {
  test("initials and logins", () => {
    expect(initials("Martin Fink")).toBe("MF");
    expect(initials("Jonas")).toBe("JO");
    expect(initials("Anna Maria von Berg")).toBe("AB");
    expect(assigneeLogin("Martin Fink")).toBe("martin");
  });
  test("live > in main > partly > not in main: hint, tooltip and „Stand“ line as in the design (doc PRs ignored)", () => {
    const p = (n: number, state: PullState, extra: Partial<PullRequest> = {}): PullRequest => ({
      n,
      title: "",
      url: "",
      state,
      checks: null,
      review: null,
      branch: `feature/R-${n}`,
      base: "main",
      mergedAt: state === "merged" ? "2026-11-20T10:00:00Z" : null,
      docs: false,
      ...extra,
    });
    const released = { version: "v1.4.0", at: "2026-10-19T10:00:00Z", later: [{ version: "v1.8.0", at: "2026-10-30T10:00:00Z" }] };
    expect(liveState({ inMain: "yes", prs: [], released })).toEqual({
      kind: "live",
      label: "live v1.4.0",
      tip: "live seit 19.10.2026, ergänzt in v1.8.0",
      stand: "live seit v1.4.0 (19.10.2026), ergänzt in v1.8.0",
    });
    expect(liveState({ inMain: "yes", prs: [], released: { ...released, later: [] } })?.stand).toBe("live seit v1.4.0 (19.10.2026)");
    expect(liveState({ inMain: "yes", prs: [p(50, "merged")], released: null })).toEqual({
      kind: "main",
      label: "in main",
      tip: "in main seit 20.11.2026",
      stand: "in main seit 20.11.2026",
    });
    expect(liveState({ inMain: "partly", prs: [p(50, "merged"), p(51, "open")], released: null })).toEqual({
      kind: "partial",
      label: "teilweise in main",
      tip: "Gemergt, aber #51 offen",
      stand: "teilweise in main – #51 offen",
    });
    const notMain = liveState({ inMain: "no", prs: [p(3550, "draft", { checks: "failure" }), p(3535, "merged", { branch: "docs/R-1", docs: true })], released: null });
    expect(notMain).toEqual({ kind: "not-main", label: "nicht in main", tip: "#3550 Entwurf, CI ✗", stand: "nicht in main – #3550 Entwurf, CI ✗" });
    expect(liveState({ inMain: "no", prs: [], released: null })?.tip).toBe("Kein gemergter PR");
    expect(liveState({ inMain: null, prs: [], released: null })).toBeNull();
    // in a release but the rest still in a (batch) PR: teilweise live, as drawn for HACCP-142
    const batch = p(3531, "draft", { title: "✨ 2026-11-21: 26 Stories" });
    expect(liveState({ inMain: "partly", prs: [batch], released: { ...released, at: "2026-10-09T10:00:00Z", later: [] } })).toEqual({
      kind: "partlive",
      label: "teilweise live v1.4.0",
      tip: "live seit 09.10.2026 – Rest in PR #3531 (Entwurf)",
      stand: "teilweise live seit v1.4.0 (09.10.2026) – #3531 Entwurf",
    });
  });
  test("live but JIRA not done: the info names the status without its emoji", () => {
    const released = { version: "v1.4.0", at: "2026-10-19T10:00:00Z", later: [] };
    expect(driftText({ kind: "done-candidate", expected: "✅ Done", actual: "🏗 In Progress" }, null, released)).toBe(
      "Live seit v1.4.0 – JIRA steht noch auf In Progress",
    );
  });
  test("build line: text, segments and the main PR as a link", () => {
    const pr = { n: 3550, title: "Kalender", url: "https://github.com/o/r/pull/3550", state: "merged" as const, checks: null, review: null, branch: "feature/R-1", base: "main", mergedAt: "2026-11-23T10:00:00Z", docs: false };
    const line = buildLine({
      story: 3540,
      children: [
        { n: 1, seg: "queued" },
        { n: 2, seg: "merged" },
        { n: 3, seg: "building" },
      ],
      run: { machine: "workr", percent: 43 },
      grill: null,
      pr,
    });
    expect(line.text).toBe("Story #3540 · Kinder 1/3 gemergt · Lauf auf workr 43 %");
    expect(line.pr).toEqual({ text: "PR #3550 gemergt", url: pr.url, state: "merged" });
    expect(line.segs).toEqual(["merged", "building", "queued"]);
    expect(buildLine({ story: null, children: [], grill: "Grill 2/7" })).toEqual({ text: "Grill 2/7", segs: [], pr: null });
    expect(buildLine({ story: null, children: [] }).text).toBe("");
  });
  test("PR texts: state, CI only while open", () => {
    expect(prText({ n: 1, state: "merged", checks: "failure" })).toBe("PR #1 gemergt");
    expect(prText({ n: 2, state: "open", checks: "failure" })).toBe("PR #2 offen · CI ✗");
    expect(prText({ n: 3, state: "open", checks: "success" })).toBe("PR #3 offen · CI ✓");
    expect(prText({ n: 4, state: "draft", checks: null })).toBe("PR #4 Entwurf");
    expect(prText({ n: 5, state: "draft", checks: "pending" })).toBe("PR #5 Entwurf · CI …");
    expect(prText({ n: 6, state: "closed", checks: null })).toBe("PR #6 geschlossen");
  });
  test("drift texts", () => {
    expect(driftText({ kind: "label-on-gh", issue: 3540, label: "kundenfeedback", inJira: true })).toBe(
      "Fach-Label kundenfeedback steht auf GitHub #3540 – gehört nur ins Ticket",
    );
    expect(driftText({ kind: "label-on-gh", issue: 3540, label: "x", inJira: false })).toContain("fehlt dort noch");
    expect(driftText({ kind: "state-behind", expected: "Testing", actual: "In Progress" }, "testing")).toBe(
      "JIRA hinkt: alle Kinder gemergt, noch In Progress",
    );
    expect(driftText({ kind: "state-behind", expected: "In Progress", actual: "Selected" }, "inProgress")).toBe(
      "JIRA hinkt: auf GitHub wird gebaut, noch Selected",
    );
    expect(driftText({ kind: "done-not-in-main", pr: { n: 3550, state: "draft", checks: "failure" } })).toBe(
      "In JIRA Done, aber nicht in main – PR #3550 ist Entwurf",
    );
    expect(driftText({ kind: "done-not-in-main" })).toBe("In JIRA Done, aber nicht in main – kein gemergter PR");
    expect(driftText({ kind: "no-key", issue: 3170 })).toBe("GitHub #3170 ohne JIRA-Schlüssel");
  });
});

describe("ticket filter", () => {
  const tickets = [
    ticket("HACCP-1", { labels: ["kundenfeedback"], assignee: { accountId: "a", name: "Martin Schulz", avatarUrl: null }, epic: { key: "HACCP-9", summary: "Kühlkette" } }),
    ticket("HACCP-2", {
      summary: "Lieferschein fotografieren",
      family: { story: member(600), children: [member(612)] },
      drift: [{ kind: "label-on-gh", issue: 612, label: "x", inJira: true }],
    }),
    ticket("HACCP-3", { drift: [{ kind: "done-candidate", expected: "Done", actual: "Testing" }] }),
    ticket("HACCP-4", {
      status: "Done",
      category: "done",
      inMain: "no",
      drift: [{ kind: "done-not-in-main" }],
      prs: [{ n: 1, title: "", url: "", state: "merged", checks: null, review: null, branch: "docs/HACCP-4", base: "main", mergedAt: "2026-11-20T10:00:00Z", docs: true }],
    }),
    ticket("HACCP-5", {
      inMain: "yes",
      prs: [{ n: 2, title: "", url: "", state: "merged", checks: null, review: null, branch: "feature/HACCP-5", base: "main", mergedAt: "2026-11-20T10:00:00Z", docs: false }],
    }),
    ticket("HACCP-6", { inMain: "partly" }),
    ticket("HACCP-7", { inMain: "yes", released: { version: "v2.0.0", at: "2026-11-13T10:00:00Z", later: [{ version: "v2.1.0", at: "2026-11-20T10:00:00Z" }] } }),
  ];
  const run = (q: string, partialLast = false) => {
    const tokens = tokenize(q);
    const last = tokens[tokens.length - 1];
    if (partialLast && last) tokens[tokens.length - 1] = { ...last, partial: true };
    return tickets.filter(compileTickets(tokens)).map((t) => t.key);
  };
  test("labels, assignees, epic, numbers, text", () => {
    expect(run("l:kundenfeedback")).toEqual(["HACCP-1"]);
    expect(run("l:kunden", true)).toEqual(["HACCP-1"]);
    expect(run("-l:kundenfeedback")).toEqual(["HACCP-2", "HACCP-3", "HACCP-4", "HACCP-5", "HACCP-6", "HACCP-7"]);
    expect(run("@martin")).toEqual(["HACCP-1"]);
    expect(run("@schulz")).toEqual(["HACCP-1"]);
    expect(run("@ich")).toEqual([]);
    expect(run("s:HACCP-9")).toEqual(["HACCP-1"]);
    expect(run("s:kühl")).toEqual(["HACCP-1"]);
    expect(run("s:600")).toEqual(["HACCP-2"]);
    expect(run("#612")).toEqual(["HACCP-2"]);
    expect(run("haccp-3")).toEqual(["HACCP-3"]);
    expect(run("lieferschein")).toEqual(["HACCP-2"]);
  });
  test("drift: only tickets with drift to apply", () => {
    expect(run("drift:")).toEqual(["HACCP-2"]);
    expect(tokenize("drift:")[0]?.kind).toBe("drift");
  });
  test("live: released (live:v2.0* by version), main: in main incl. released, negations, drift:done, pr:gemergt only build PRs", () => {
    const pick = (q: string) => tickets.filter(compileTerms(parse(q), (tok) => compileTickets(tok))).map((t) => t.key);
    expect(pick("live:")).toEqual(["HACCP-7"]);
    expect(pick("live:v2.0*")).toEqual(["HACCP-7"]);
    expect(pick("live:v2.1*")).toEqual(["HACCP-7"]);
    expect(pick("live:v1*")).toEqual([]);
    expect(pick("-live: haccp-")).toEqual(["HACCP-1", "HACCP-2", "HACCP-3", "HACCP-4", "HACCP-5", "HACCP-6"]);
    expect(pick("main:")).toEqual(["HACCP-5", "HACCP-7"]);
    expect(pick("main:teilweise")).toEqual(["HACCP-6"]);
    expect(pick("-main: haccp-")).toEqual(["HACCP-1", "HACCP-2", "HACCP-3", "HACCP-4", "HACCP-6"]);
    expect(pick("drift:done")).toEqual(["HACCP-4"]);
    expect(pick("pr:gemergt")).toEqual(["HACCP-5"]);
    expect(tokenize("main:teilweise")[0]).toEqual({ kind: "main", value: "teilweise" });
    expect(tokenize("drift:done")[0]).toEqual({ kind: "drift", value: "done" });
  });
  test("t: types widen each other (OR) and narrow the rest (AND); Sub-Task with a dash stays one token", () => {
    const typed = [ticket("A-1", { type: "Epic" }), ticket("A-2", { type: "Story", labels: ["shop"] }), ticket("A-3", { type: "Task" }), ticket("A-4", { type: "Sub-Task" })];
    const pick = (q: string) => typed.filter(compileTickets(tokenize(q))).map((t) => t.key);
    expect(pick("t:story t:task")).toEqual(["A-2", "A-3"]);
    expect(pick("t:Story l:shop")).toEqual(["A-2"]);
    expect(pick("t:sub-task")).toEqual(["A-4"]);
    expect(pick('t:"Sub-Task" t:epic')).toEqual(["A-1", "A-4"]);
    expect(pick("-t:Epic")).toEqual(["A-2", "A-3", "A-4"]);
    expect(pick("-t:epic t:story")).toEqual(["A-2"]);
  });
  test("wildcards: l:patrick* matches every patrick-… label, ? one character, -l: and text too", () => {
    const w = [
      ticket("W-1", { labels: ["patrick-2026-10-15"] }),
      ticket("W-2", { labels: ["patrick-2026-11-12", "shop"], summary: "Rechnungskalender bauen" }),
      ticket("W-3", { labels: ["kundenfeedback"] }),
    ];
    const pick = (q: string) => w.filter(compileTickets(tokenize(q))).map((t) => t.key);
    expect(pick("l:patrick*")).toEqual(["W-1", "W-2"]);
    expect(pick("l:patrick-2026-1?-15")).toEqual(["W-1"]);
    expect(pick("-l:patrick*")).toEqual(["W-3"]);
    expect(pick("l:*feedback")).toEqual(["W-3"]);
    expect(pick("rechnung*kalender")).toEqual(["W-2"]);
    expect(pick("l:patrick")).toEqual([]);
  });
  test("z: status (emoji ignored, categories), sc: live work, pr: state – combined like the user's question", () => {
    const s = [
      ticket("S-1", { status: "✅ Done", category: "done", labels: ["shop"] }),
      ticket("S-2", { status: "✅ Done", category: "done", labels: ["patrick-2026-11-12"] }),
      ticket("S-3", { status: "👀 Testing / Review", category: "indeterminate", family: { children: [member(7)] } }),
      ticket("S-4", { status: "✅ Done", category: "done", family: { children: [member(9)] } }),
    ];
    const live = (n: number) => (n === 9 ? "building" : n === 7 ? "queued" : undefined);
    const pick = (q: string) => s.filter(compileTerms(parse(q), (tok) => compileTickets(tok, live))).map((t) => t.key);
    expect(pick("z:Done")).toEqual(["S-1", "S-2", "S-4"]);
    expect(pick("z:testing*")).toEqual(["S-3"]);
    expect(pick("z:arbeit")).toEqual(["S-3"]);
    expect(pick("sc:")).toEqual(["S-4"]);
    expect(pick("sc:eingereiht")).toEqual(["S-3", "S-4"]);
    expect(pick("z:Done -sc: -(l:patrick-*)")).toEqual(["S-1"]);
    expect(pick("pr:keiner")).toEqual(["S-1", "S-2", "S-3", "S-4"]);
  });
});

test("guard texts", () => {
  const now = Date.parse("2026-11-23T12:00:00Z");
  expect(guardSummary({ running: false, lastRun: null, lastResult: null }, now)).toBe("noch nie geprüft");
  expect(guardSummary({ running: true, lastRun: null, lastResult: null }, now)).toBe("prüft gerade …");
  const lastResult = { at: "", finishedAt: "", manual: false, projects: 2, tickets: 4, applied: 6, errors: 1, deferred: 0 };
  expect(guardSummary({ running: false, lastRun: "2026-11-23T11:57:00Z", lastResult }, now)).toBe("vor 3 Min. · 4 angeglichen · 1 Fehler");
  expect(guardItemText({ key: "T-5", kind: "label-on-gh", issue: 3540, label: "kunde" })).toBe("T-5: Label kunde von #3540 ins Ticket");
  expect(guardItemText({ key: "T-5", kind: "state-behind", to: "In Progress" })).toBe("T-5 → In Progress");
});
