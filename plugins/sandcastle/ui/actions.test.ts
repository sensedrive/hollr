import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { AdvanceResult, BoardData, Issue, JiraBoardData, JiraTicket, Project, QueuePatch, QueueState } from "./types";

// the board's modules touch the page on load and the toast draws into it: a stand-in that does nothing
const g = globalThis as unknown as Record<string, unknown>;
const el = () => ({ textContent: "", className: "", classList: { add() {}, remove() {} }, append() {}, addEventListener() {}, setAttribute() {} });
const realFetch = globalThis.fetch;
/** the toast's box: what it says last */
const toastBox = el();
g.window = { addEventListener() {} };
g.document = { addEventListener() {}, getElementById: (id: string) => (id === "toast" ? toastBox : el()), createElement: el, body: { append() {} } };
// loaded after the stand-in: a static import would run the modules before it exists
const { sc } = await import("./api");
const { queueOf, state } = await import("./state");
const { planOnFree, resume, setAuto } = await import("./actions");
const { applyPatch } = await import("./plan");

/** what reached the machine and GitHub, in order */
let calls: string[] = [];
/** the machine's queue file */
let file: QueueState;
let started: AdvanceResult;

const autos = (p: QueuePatch) => (p.tracks ?? []).map((t) => `${t.id}:${t.auto ? "on" : "off"}`).join(" ");
// the gate's rule: a write based on another rev than the file's is refused and writes nothing; a file with a rev
// counts every write
const bump = (q: QueueState): QueueState => (q.rev === undefined ? q : { ...q, rev: q.rev + 1 });
sc.queueSet = async (_server, _slug, patch, rev) => {
  calls.push(`queue-set ${autos(patch)}${rev === undefined ? "" : ` @${rev}`}`);
  if (rev !== undefined && rev !== file.rev) throw new Error("stale: Der Laufplan hat sich inzwischen geändert.");
  file = bump(applyPatch(file, patch));
  return file;
};
sc.queue = async () => {
  calls.push("queue");
  return file;
};
sc.advance = async (_server, _slug, track, force) => {
  calls.push(`advance ${track}${force ? " force" : ""}`);
  // a start records its run in the track
  if (started.started) file = bump(file);
  return started;
};
const issue = (n: number) => ({ number: n, title: `Issue ${n}`, state: "open", labels: [], parent: null, jira: "T-1", blockedBy: [], closedAt: null }) as unknown as Issue;
g.fetch = async (_path: string, init: { body: string }) => {
  const { n, to } = JSON.parse(init.body) as { n: number; to: string };
  calls.push(`move ${n} ${to}`);
  return new Response(JSON.stringify({ issue: { ...issue(n), labels: [to] } }));
};
afterAll(() => {
  globalThis.fetch = realFetch;
  delete g.window;
  delete g.document;
});

const queueOn = (tracks: NonNullable<QueueState["tracks"]>): QueueState => ({ order: [], tickets: {}, config: null, tracks });

beforeEach(() => {
  calls = [];
  toastBox.textContent = "";
  started = { started: true, pane: "w1:p1" };
  state.servers = [{ id: "w", label: "workr", self: true, online: true }];
  state.machineProjects.set("w", [{ slug: "o/r", name: "tendr", labels: { queue: "queue", story: "story", grill: null } } as unknown as Project]);
  state.fresh.projects.add("w");
  state.boards.set("o/r", { issues: [issue(11), issue(12)], stories: [] } as unknown as BoardData);
  const ticket = { key: "T-1", summary: "Story", status: "Selected", category: "new", labels: [], family: { children: [11, 12].map((n) => ({ n, title: "", state: "open", labels: [] })) } };
  state.jiras.set("o/r", { tickets: [ticket as unknown as JiraTicket] } as unknown as JiraBoardData);
});

describe("a start by the board comes before the autopilot can see the track", () => {
  test("a story dropped on a free track: written with the autopilot off, started, autopilot on, then the labels", async () => {
    file = queueOn([{ id: "1", segments: [], auto: true, halt: null, ran: null }]);
    state.queues.set("o/r", new Map([["w", file]]));
    expect(await planOnFree("o/r", "T-1", "w")).toBe(true);
    expect(calls).toEqual(["queue-set 1:off", "advance 1", "queue", "queue-set 1:on", "move 11 queue", "move 12 queue"]);
    expect(file.tracks?.[0]).toMatchObject({ segments: [[11, 12]], auto: true });
  });

  test("„Fortsetzen“: the forced start first, the autopilot on only once it started", async () => {
    file = queueOn([{ id: "1", segments: [[11, 12]], auto: false, halt: { reason: "#11 fehlgeschlagen", at: "t" }, ran: { at: "t", order: [11, 12], pane: null } }]);
    state.queues.set("o/r", new Map([["w", file]]));
    await resume("o/r", "w", "1");
    expect(calls).toEqual(["advance 1 force", "queue", "queue-set 1:on"]);
  });

  test("„Fortsetzen“ that did not start leaves the autopilot off", async () => {
    started = { started: false, reason: "busy" };
    file = queueOn([{ id: "1", segments: [[11, 12]], auto: false, halt: { reason: "#11 fehlgeschlagen", at: "t" }, ran: null }]);
    state.queues.set("o/r", new Map([["w", file]]));
    await resume("o/r", "w", "1");
    expect(calls).toEqual(["advance 1 force"]);
    expect(file.tracks?.[0]?.auto).toBe(false);
  });
});

describe("the Laufplan's rev: a write based on an older plan is refused, never applied", () => {
  test("each write sends the rev the board last saw, the one of its own last answer", async () => {
    file = { ...queueOn([{ id: "1", segments: [[11, 12]], auto: true, halt: null, ran: null }]), rev: 5 };
    state.queues.set("o/r", new Map([["w", file]]));
    expect(await setAuto("o/r", "w", "1", false)).toBe(true);
    expect(await setAuto("o/r", "w", "1", true)).toBe(true);
    expect(calls).toEqual(["queue-set 1:off @5", "queue-set 1:on @6"]);
    expect(queueOf("o/r", "w")?.rev).toBe(7);
  });

  test("a stale refusal: the machine's plan read again, nothing of the change applied, a toast says so", async () => {
    // the machine dropped the done segment meanwhile; the board still shows it
    const shown = { ...queueOn([{ id: "1", segments: [[11, 12]], auto: true, halt: null, ran: null }]), rev: 5 };
    file = { ...queueOn([{ id: "1", segments: [], auto: true, halt: null, ran: null }]), rev: 7 };
    state.queues.set("o/r", new Map([["w", shown]]));
    expect(await setAuto("o/r", "w", "1", false)).toBe(false);
    expect(calls).toEqual(["queue-set 1:off @5", "queue"]);
    expect(file.rev).toBe(7);
    expect(queueOf("o/r", "w")).toEqual(file);
    expect(toastBox.textContent).toBe("Der Laufplan auf workr hat sich gerade geändert – bitte noch einmal.");
  });

  test("a start on a free track does not refuse itself: each step carries the rev the step before left", async () => {
    file = { ...queueOn([{ id: "1", segments: [], auto: true, halt: null, ran: null }]), rev: 3 };
    state.queues.set("o/r", new Map([["w", file]]));
    expect(await planOnFree("o/r", "T-1", "w")).toBe(true);
    expect(calls).toEqual(["queue-set 1:off @3", "advance 1", "queue", "queue-set 1:on @5", "move 11 queue", "move 12 queue"]);
    expect(queueOf("o/r", "w")).toMatchObject({ rev: 6, tracks: [{ segments: [[11, 12]], auto: true }] });
    expect(toastBox.textContent).not.toContain("geändert");
  });

  test("„Fortsetzen“ of an implicit track: stored, started, autopilot on – without a refusal", async () => {
    // a legacy order is track „1“ until a write stores it
    file = { order: [11, 12], tickets: {}, config: null, tracks: [], rev: 2 };
    state.queues.set("o/r", new Map([["w", file]]));
    await resume("o/r", "w", "1");
    expect(calls).toEqual(["queue-set 1:off @2", "advance 1 force", "queue", "queue-set 1:on @4"]);
    expect(file).toMatchObject({ rev: 5, tracks: [{ id: "1", segments: [[11, 12]], auto: true }] });
  });

  test("a hollr whose answers carry no rev gets none", async () => {
    file = queueOn([{ id: "1", segments: [[11, 12]], auto: true, halt: null, ran: null }]);
    state.queues.set("o/r", new Map([["w", file]]));
    expect(await setAuto("o/r", "w", "1", false)).toBe(true);
    expect(calls).toEqual(["queue-set 1:off"]);
  });
});
