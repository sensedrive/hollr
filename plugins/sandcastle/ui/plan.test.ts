import { describe, expect, test } from "bun:test";
import {
  applyPatch,
  cleanupNote,
  cleanupRequest,
  dropIndex,
  fileSegments,
  findStory,
  freeSlot,
  insertStory,
  interruptedOpen,
  isCompact,
  laterStories,
  linkNext,
  machineBlocks,
  machineSummary,
  moveBetween,
  moveStory,
  nextKey,
  nextTrackId,
  type PlanInput,
  type PlanMachine,
  planLayout,
  planMachines,
  plannedIssues,
  readyLists,
  removeStory,
  settleCleanups,
  storyPlaces,
  tableRows,
  takesStories,
  trackName,
  tracksPatch,
  tracksWrite,
  unlink,
} from "./plan";
import type { CleanupStep, CleanupStepId, Issue, JiraTicket, QueueState, Run, Server, Status, Track, TrackCleanup } from "./types";

const server = (id: string, online = true): Server => ({ id, label: id, self: id === "workr", online });
const issue = (n: number, state: "open" | "closed" = "open", parent: number | null = null): Pick<Issue, "number" | "state" | "title" | "parent" | "jira"> => ({
  number: n,
  state,
  title: `Issue ${n}`,
  parent,
  jira: null,
});
const ticket = (key: string, children: number[], extra: Partial<JiraTicket> = {}) =>
  ({
    key,
    summary: `Story ${key}`,
    status: "Selected",
    category: "new",
    family: { children: children.map((n) => ({ n, title: "", state: n === 411 ? "closed" : "open", labels: [] })) },
    ...extra,
  }) as JiraTicket;

const tickets = [ticket("T-412", [411, 421, 422]), ticket("T-413", [431, 432]), ticket("T-414", [441]), ticket("T-419", [451]), ticket("T-421", [461, 462])];
const issues = new Map([411, 421, 422, 431, 432, 441, 451, 461, 462, 999].map((n) => [n, issue(n, n === 411 ? "closed" : "open", n === 999 ? 900 : null)]));
issues.set(900, { ...issue(900), title: "Story ohne Ticket" });

const ri = (n: number, phase: Run["issues"][number]["phase"]) => ({ n, title: null, phase, reason: null, logs: [], flags: null });
const run = (list: Run["issues"], track: string | null, status: Run["status"] = "running"): Run =>
  ({ id: `r${track}`, slug: "o/r", project: "tendr", status, startedAt: "2026-12-02T10:00:00Z", endedAt: null, source: "hollr", issues: list, ...(track ? { track: { slug: "o/r", id: track } } : {}) }) as Run;
const statusOf = (runs: Run[]): Status => ({ machine: { host: "h" }, runs, lock: null, tracks: [] });
const track = (id: string, segments: number[][], extra: Partial<Track> = {}): Track => ({ id, segments, auto: true, halt: null, ran: null, ...extra });
const q = (tracks: Track[], extra: Partial<QueueState> = {}): QueueState => ({ order: [], tickets: {}, config: null, tracks, ...extra });

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    slug: "o/r",
    servers: [server("workr"), server("mac"), server("build", false), server("new")],
    checkout: (id) => id !== "new",
    known: () => true,
    statuses: new Map(),
    queues: new Map(),
    issues,
    tickets,
    ...over,
  };
}

const keys = (m: PlanMachine | undefined, i = 0) => m?.tracks[i]?.segments.map((s) => s.stories.map((x) => x.key));

describe("planMachines", () => {
  const machines = planMachines(
    input({
      statuses: new Map([["workr", statusOf([run([ri(421, "building"), ri(422, "queued")], "1"), run([ri(451, "building")], "2")])]]),
      queues: new Map([["workr", q([track("1", [[421, 422], [431, 432, 441]]), track("2", [[451], [461, 462]])])]]),
    }),
  );
  const w = machines[0];

  test("two tracks on one machine, each with its own running segment, then the waiting ones", () => {
    expect(w?.tracks.map((t) => [t.id, t.state])).toEqual([
      ["1", "running"],
      ["2", "running"],
    ]);
    expect(keys(w, 0)).toEqual([["T-412"], ["T-413", "T-414"]]);
    expect(keys(w, 1)).toEqual([["T-419"], ["T-421"]]);
    expect(w?.tracks[0]?.segments.map((s) => s.started)).toEqual([true, false]);
    expect(w?.tracks[0]?.segments[0]?.stories[0]).toMatchObject({ children: [411, 421, 422], merged: 1, locked: true, phase: "building" });
    expect(trackName(w as PlanMachine, w?.tracks[1] as PlanMachine["tracks"][number])).toBe("workr · Spur 2");
  });

  test("states of the other machines: an implicit free track, offline, setup", () => {
    expect(machines.map((m) => [m.server.id, m.state, m.tracks.map((t) => [t.id, t.state, t.stored])])).toEqual([
      ["workr", "ok", [["1", "running", true], ["2", "running", true]]],
      ["mac", "ok", [["1", "free", false]]],
      ["build", "offline", [["1", "offline", false]]],
      ["new", "setup", [["1", "setup", false]]],
    ]);
  });

  test("paused and halted tracks with waiting stories; an older gate is old", () => {
    const [m] = planMachines(input({ queues: new Map([["workr", q([track("1", [[451]], { auto: false }), track("2", [[441]], { halt: { reason: "abgebrochen", at: "x" } })])]]) }));
    expect(m?.tracks.map((t) => t.state)).toEqual(["paused", "halted"]);
    const [o] = planMachines(input({ queues: new Map([["workr", { order: [451], tickets: {} }]]) }));
    expect([o?.old, o?.tracks[0]?.state, keys(o)]).toEqual([true, "old", [["T-419"]]]);
  });

  test("a track lock keeps the track busy only until its run ended", () => {
    const lock = (endedAt?: string) => ({ ...statusOf([]), tracks: [{ slug: "o/r", id: "1", lock: { project: "tendr", ...(endedAt ? { endedAt } : {}) } }] });
    const stateWith = (endedAt?: string) => planMachines(input({ statuses: new Map([["workr", lock(endedAt)]]) }))[0]?.tracks[0]?.state;
    expect([stateWith(), stateWith("2026-12-04T13:00:00Z")]).toEqual(["running", "free"]);
  });

  test("a legacy order shows as track 1 with one segment per story; it is written once something changes", () => {
    const [m] = planMachines(input({ queues: new Map([["workr", q([], { order: [431, 441, 432, 451] })]]) }));
    expect(keys(m)).toEqual([["T-413"], ["T-414"], ["T-419"]]);
    expect(m?.tracks[0]?.stored).toBe(false);
    expect(tracksPatch(m as PlanMachine, {})).toEqual([{ id: "1", segments: [[431, 432], [441], [451]], auto: false }]);
  });

  test("a queue-labelled issue named in no file is on no track: its story stays in Bereit", () => {
    const ms = planMachines(input({ queues: new Map([["workr", q([track("1", [[451]])])]]) }));
    const planned = plannedIssues(ms);
    expect([...planned]).toEqual([451]);
    // 461/462 carry the queue label on GitHub, but no queue file names them
    expect(readyLists(tickets, (n) => planned.has(n), "Selected").ready.map((s) => s.key)).toEqual(["T-412", "T-413", "T-414", "T-421"]);
  });

  test("issues without ticket group under their story issue; closed numbers in the file drop out; a number shows once", () => {
    const [m, mac] = planMachines(input({ queues: new Map([["workr", q([track("1", [[999, 411]])])], ["mac", q([track("1", [[999]])])]]) }));
    expect(m?.tracks[0]?.segments[0]?.stories.map((s) => [s.key, s.title, s.ns])).toEqual([["#900", "Story ohne Ticket", [999]]]);
    expect(mac?.tracks[0]?.segments).toEqual([]);
  });

  test("a run without track (hand-started, older hollr) shows on the first track as its own started segment", () => {
    const [m] = planMachines(input({ statuses: new Map([["workr", statusOf([run([ri(451, "building")], null)])]]), queues: new Map([["workr", q([track("1", [[441]])])]]) }));
    expect(m?.tracks[0]?.segments.map((s) => [s.source, s.started, s.stories.map((x) => x.key)])).toEqual([
      ["run", true, ["T-419"]],
      ["file", false, ["T-414"]],
    ]);
    expect(fileSegments(m?.tracks[0]?.segments ?? [])).toEqual([[441]]);
  });

  test("a ticket's grill issue carries its key but is no child: a run that merged nothing shows no merged child", () => {
    const withGrill = new Map(issues);
    withGrill.set(3282, { ...issue(3282, "closed"), jira: "T-413" });
    const [m] = planMachines(input({ issues: withGrill, statuses: new Map([["workr", statusOf([run([ri(431, "building"), ri(432, "queued")], "1")])]]), queues: new Map([["workr", q([track("1", [[431, 432]])])]]) }));
    const story = m?.tracks[0]?.segments[0]?.stories[0];
    expect([story?.key, story?.children, story?.merged]).toEqual(["T-413", [431, 432], 0]);
  });
});

describe("edits", () => {
  const machines = planMachines(
    input({
      statuses: new Map([["workr", statusOf([run([ri(421, "building"), ri(422, "queued")], "1")])]]),
      queues: new Map([
        ["workr", q([track("1", [[421, 422, 777], [431, 432, 441], [451]]), track("2", [])], { tickets: { "441": { deploy: true, testnote: false, video: false } } })],
        ["mac", q([])],
      ]),
    }),
  );
  const w = machines[0] as PlanMachine;
  const mac = machines[1] as PlanMachine;
  const segs = w.tracks[0]?.segments ?? [];

  test("a started segment is written back as stored; nothing goes above it", () => {
    expect(fileSegments(segs)).toEqual([[421, 422, 777], [431, 432, 441], [451]]);
    expect(dropIndex(segs, "T-412")).toBe(1);
    expect(moveStory(segs, "T-412", null)).toBeNull();
  });

  test("moving a story out of a linked group makes it its own segment at the drop place", () => {
    const moved = moveStory(segs, "T-419", "T-413");
    expect(moved && fileSegments(moved)).toEqual([[421, 422, 777], [451], [431, 432, 441]]);
    const out = moveStory(segs, "T-414", null);
    expect(out && fileSegments(out)).toEqual([[421, 422, 777], [431, 432], [451], [441]]);
    expect(moveStory(segs, "T-419", null)).toBeNull();
  });

  test("link with the next and split again", () => {
    expect(nextKey(segs, "T-414")).toBe("T-419");
    expect(nextKey(segs, "T-413")).toBeNull();
    const linked = linkNext(segs, "T-414");
    expect(linked && fileSegments(linked)).toEqual([[421, 422, 777], [431, 432, 441, 451]]);
    const split = unlink(segs, 1);
    expect(split && fileSegments(split)).toEqual([[421, 422, 777], [431, 432], [441], [451]]);
    expect(unlink(segs, 0)).toBeNull();
  });

  test("taking a story out drops its segment when it was alone", () => {
    expect(fileSegments(removeStory(segs, "T-419"))).toEqual([[421, 422, 777], [431, 432, 441]]);
  });

  test("to another track of the same machine: one write with both tracks", () => {
    expect(moveBetween({ machine: w, track: "1" }, { machine: w, track: "2" }, "T-419", null)).toEqual([
      {
        server: "workr",
        patch: {
          tracks: [
            { id: "1", segments: [[421, 422, 777], [431, 432, 441]], auto: true },
            { id: "2", segments: [[451]], auto: true },
          ],
        },
      },
    ]);
  });

  test("within one track given two copies of the machine (each derive() makes its own): a reorder, nothing lost", () => {
    const copy = { ...w, tracks: w.tracks.map((t) => ({ ...t })) };
    expect(moveBetween({ machine: w, track: "1" }, { machine: copy, track: "1" }, "T-419", "T-413")).toEqual([
      { server: "workr", patch: { tracks: [{ id: "1", segments: [[421, 422, 777], [451], [431, 432, 441]], auto: true }, { id: "2", segments: [], auto: true }] } },
    ]);
  });

  test("to another machine: target first with the story's flags, then the source without them", () => {
    expect(moveBetween({ machine: w, track: "1" }, { machine: mac, track: "1" }, "T-414", null)).toEqual([
      { server: "mac", patch: { tracks: [{ id: "1", segments: [[441]], auto: true }], tickets: { "441": { deploy: true, testnote: false, video: false } } } },
      {
        server: "workr",
        patch: {
          tracks: [
            { id: "1", segments: [[421, 422, 777], [431, 432], [451]], auto: true },
            { id: "2", segments: [], auto: true },
          ],
          tickets: { "441": null },
        },
      },
    ]);
  });

  test("a new track gets the next id; dropping one leaves the others", () => {
    expect(nextTrackId(w)).toBe("3");
    expect(tracksPatch(w, {}, { add: "3" }).map((t) => t.id)).toEqual(["1", "2", "3"]);
    expect(tracksPatch(w, {}, { drop: "2" }).map((t) => t.id)).toEqual(["1"]);
    expect(tracksPatch(w, { "1": { auto: false, halt: null } })[0]).toEqual({ id: "1", segments: [[421, 422, 777], [431, 432, 441], [451]], auto: false, halt: null });
  });

  test("places: the number of the story's segment on its track", () => {
    expect([...storyPlaces(machines)].map(([k, p]) => [k, p.track.server.id, p.track.id, p.pos, p.started])).toEqual([
      ["T-412", "workr", "1", 1, true],
      ["T-413", "workr", "1", 2, false],
      ["T-414", "workr", "1", 2, false],
      ["T-419", "workr", "1", 3, false],
    ]);
  });
});

test("applyPatch: tracks replace (halt/ran kept unless given), ticket flags merge, null removes", () => {
  const before = q([track("1", [[1]], { halt: { reason: "x", at: "t" }, ran: { at: "t", order: [1], pane: null } })], { tickets: { "1": { deploy: true, testnote: true, video: false } } });
  expect(applyPatch(before, { tracks: [{ id: "1", segments: [[], [3]], auto: false }], tickets: { "1": null, "3": { deploy: true, testnote: false, video: false } } })).toEqual({
    order: [],
    config: null,
    tickets: { "3": { deploy: true, testnote: false, video: false } },
    tracks: [{ id: "1", segments: [[3]], auto: false, halt: { reason: "x", at: "t" }, ran: { at: "t", order: [1], pane: null } }],
  });
  expect(applyPatch(before, { tracks: [{ id: "1", segments: [[1]], auto: true, halt: null }] }).tracks?.[0]?.halt).toBeNull();
});

test("readyLists: grilled tickets on no track; grill-only and empty selected ones folded apart", () => {
  const all = [
    ticket("T-1", [1, 2]),
    ticket("T-2", [3]),
    ticket("T-3", [], { family: { grill: { n: 9, title: "", state: "open", labels: [] }, children: [] } }),
    ticket("T-4", []),
    ticket("T-5", [], { status: "Backlog" }),
    ticket("T-6", [5], { category: "done" }),
  ];
  const r = readyLists(all, (n) => n === 3, "Selected");
  expect([r.ready.map((s) => [s.key, s.ns]), r.grill.map((s) => s.key), r.noStory.map((s) => s.key)]).toEqual([[["T-1", [1, 2]]], ["T-3"], ["T-4"]]);
});

describe("machine blocks (every project at once)", () => {
  const servers = [server("workr"), server("mac"), server("build", false), server("new")];
  // tendr: workr runs track 1 and has an empty stored track 2; mac and build only the implicit track „1“
  const tendr = planMachines(
    input({
      statuses: new Map([["workr", statusOf([run([ri(421, "building")], "1")])]]),
      queues: new Map([["workr", q([track("1", [[421, 422]]), track("2", [])])]]),
    }),
  );
  // alpha: only on workr, one paused track with a story waiting; mac answered without it
  const alpha = planMachines(
    input({ slug: "o/alpha", servers: servers.slice(0, 2), checkout: (id) => id === "workr", queues: new Map([["workr", q([track("1", [[451]], { auto: false })])]]) }),
  );
  const blocks = machineBlocks(servers, [
    { slug: "o/r", name: "tendr", plan: tendr },
    { slug: "o/alpha", name: "alpha", plan: alpha },
  ]);
  const block = (id: string) => blocks.find((b) => b.server.id === id);

  test("only real tracks, by project name then track; an implicit empty track is none", () => {
    expect(blocks.map((b) => [b.server.id, b.state])).toEqual([
      ["workr", "ok"],
      ["mac", "ok"],
      ["build", "offline"],
      ["new", "ok"],
    ]);
    expect(block("workr")?.tracks.map((t) => [t.project, t.track.id, t.track.state])).toEqual([
      ["alpha", "1", "paused"],
      ["tendr", "1", "running"],
      ["tendr", "2", "free"],
    ]);
    expect(block("mac")?.tracks).toEqual([]);
    expect(block("build")?.tracks).toEqual([]);
  });

  test("„Frei“ per project: its free track (stored or implicit), else the next id; missing without a checkout", () => {
    const free = (id: string) => block(id)?.free.map((f) => [f.project, f.target, f.missing]);
    expect(free("workr")).toEqual([
      ["alpha", { track: "2", exists: false }, false],
      ["tendr", { track: "2", exists: true }, false],
    ]);
    expect(free("mac")).toEqual([
      ["alpha", null, true],
      ["tendr", { track: "1", exists: false }, false],
    ]);
    // „new“ answered without tendr (setup); alpha's plan has no such machine at all
    expect(free("new")).toEqual([
      ["alpha", null, true],
      ["tendr", null, true],
    ]);
  });

  test("an older gate takes no drop: no target, not missing", () => {
    const [old] = planMachines(input({ servers: [server("workr")], queues: new Map([["workr", { order: [], tickets: {} }]]) }));
    expect(freeSlot(old, "o/r", "tendr")).toEqual({ slug: "o/r", project: "tendr", target: null, missing: false, pending: false });
  });

  test("a machine whose project list has not answered: pending, not missing", () => {
    // the plan leaves out a machine without the checkout whose list is not known (planMachines `known`)
    const known = (id: string) => id !== "mac";
    const plan = planMachines(input({ slug: "o/alpha", servers, checkout: (id) => id === "workr", known }));
    const waiting = machineBlocks(servers, [{ slug: "o/alpha", name: "alpha", plan }], known);
    expect(waiting.find((b) => b.server.id === "mac")?.free).toEqual([{ slug: "o/alpha", project: "alpha", target: null, missing: false, pending: true }]);
    // a machine that answered without the project stays missing
    expect(waiting.find((b) => b.server.id === "new")?.free.map((f) => [f.missing, f.pending])).toEqual([[true, false]]);
  });

  test("an interrupted halt names what it left open; other halts are none", () => {
    expect(interruptedOpen({ reason: "Unterbrochen – offen: #3871 #3944 #3947", at: "" })).toEqual([3871, 3944, 3947]);
    expect(interruptedOpen({ reason: "#5 fehlgeschlagen: tests rot", at: "" })).toBeNull();
    expect(interruptedOpen(null)).toBeNull();
  });

  test("a „Frei“ drop onto a new track is one write: the machine's tracks plus the new one holding the story", () => {
    const w = tendr[0] as PlanMachine;
    const segs = insertStory([], { key: "T-419", ns: [451] }, 0);
    expect(tracksPatch(w, { "3": { segments: segs } }, { add: "3" }).map((t) => [t.id, t.segments])).toEqual([
      ["1", [[421, 422]]],
      ["2", []],
      ["3", [[451]]],
    ]);
  });

  test("Karten: only a track with nothing on it and nothing going on is a chip", () => {
    expect(block("workr")?.tracks.map((t) => [t.project, t.track.id, isCompact(t.track)])).toEqual([
      ["alpha", "1", false],
      ["tendr", "1", false],
      ["tendr", "2", true],
    ]);
    // a run's lock without a run in the status keeps the track busy even with nothing on it
    const [w] = planMachines(input({ servers: [server("workr")], statuses: new Map([["workr", { ...statusOf([]), tracks: [{ slug: "o/r", id: "1", lock: { id: "x" } }] }]]), queues: new Map([["workr", q([track("1", [])])]]) }));
    expect(w?.tracks[0]?.state).toBe("running");
    expect(isCompact(w?.tracks[0] as PlanMachine["tracks"][number])).toBe(false);
  });

  test("the machine's summary counts its tracks by state; none is „keine Spur“", () => {
    expect(machineSummary(block("workr") as (typeof blocks)[number])).toBe("dieser Mac · 1 angehalten · 1 läuft · 1 frei");
    expect(machineSummary(block("mac") as (typeof blocks)[number])).toBe("keine Spur");
    expect(machineSummary(block("build") as (typeof blocks)[number])).toBe("offline");
    // an interrupted halt is its own word, not „gestoppt“; two of a kind count as one plural
    const halt = { reason: "Unterbrochen – offen: #421", at: "2026-12-02T10:00:00Z" };
    const cut = planMachines(input({ servers: [server("mac")], queues: new Map([["mac", q([track("1", [[421]], { halt }), track("2", [[431]], { halt: { reason: "#431 fehlgeschlagen", at: "" } }), track("3", [[441]], { halt: { reason: "#441 fehlgeschlagen", at: "" } })])]]) }));
    const [b] = machineBlocks([server("mac")], [{ slug: "o/r", name: "tendr", plan: cut }]);
    expect(machineSummary(b as (typeof blocks)[number])).toBe("1 unterbrochen · 2 gestoppt");
  });

  test("Tabelle: a row per track, the first names the machine for all of them; a machine without tracks is one row", () => {
    expect(tableRows(blocks).map((r) => [r.block.server.id, r.track ? `${r.track.project} ${r.track.track.id}` : null, r.first, r.span])).toEqual([
      ["workr", "alpha 1", true, 3],
      ["workr", "tendr 1", false, 3],
      ["workr", "tendr 2", false, 3],
      ["mac", null, true, 1],
      ["build", null, true, 1],
      ["new", null, true, 1],
    ]);
  });

  test("„Danach“ counts the stories after the first segment, a linked group by its stories", () => {
    const [w] = planMachines(input({ servers: [server("workr")], queues: new Map([["workr", q([track("1", [[421], [431, 441], [451]])])]]) }));
    expect(laterStories(w?.tracks[0] as PlanMachine["tracks"][number])).toBe(3);
    expect(laterStories({ segments: [] })).toBe(0);
  });

  test("the stored layout: „table“ is the table, anything else (nothing stored, an old value) the cards", () => {
    expect(planLayout("table")).toBe("table");
    expect(planLayout("cards")).toBe("cards");
    expect(planLayout(null)).toBe("cards");
    expect(planLayout("columns")).toBe("cards");
  });
});

describe("Aufräumen", () => {
  const ended = (endReason: string, cleanup: TrackCleanup | null = null) => ({ slug: "o/r", id: "1", lock: { id: "l", endedAt: "2026-12-10T10:00:00Z", endReason }, cleanup });
  const job = (phase: TrackCleanup["phase"], step: number, extra: Partial<TrackCleanup> = {}): TrackCleanup => ({
    phase,
    step,
    of: 5,
    label: "Pull Request #412 schließen …",
    error: null,
    log: null,
    at: "2026-12-10T10:05:00Z",
    ...extra,
  });
  const machineWith = (entry: NonNullable<Status["tracks"]>[number], t: Track) =>
    planMachines(input({ statuses: new Map([["workr", { ...statusOf([]), tracks: [entry] }]]), queues: new Map([["workr", q([t])]]) }))[0]?.tracks[0];

  test("offered on a halted track and on one paused after a run that did not finish", () => {
    expect(machineWith(ended("unterbrochen"), track("1", [[451]], { halt: { reason: "Unterbrochen – offen: #451", at: "x" } }))?.cleanable).toBe(true);
    expect(machineWith(ended("gestoppt"), track("1", [[451]], { auto: false }))?.cleanable).toBe(true);
    // a finished run left nothing to clean up behind a paused track
    expect(machineWith(ended("fertig"), track("1", [[451]], { auto: false }))?.cleanable).toBe(false);
  });

  test("not offered by an older hollr, without an ended lock, or while a job runs (the lane shows the job)", () => {
    const halted = track("1", [[451]], { halt: { reason: "abgebrochen", at: "x" } });
    // an older hollr's entry has no `cleanup` at all
    expect(machineWith({ slug: "o/r", id: "1", lock: { endedAt: "2026-12-10T10:00:00Z", endReason: "abgebrochen" } }, halted)?.cleanable).toBe(false);
    expect(machineWith({ slug: "o/r", id: "1", lock: null, cleanup: null }, halted)?.cleanable).toBe(false);
    const busy = machineWith(ended("abgebrochen", job("running", 2)), halted);
    expect([busy?.cleanable, busy?.cleanup?.phase]).toEqual([false, "running"]);
  });

  test("the confirm sends the ticked steps; a step with a loss only when „Trotzdem verwerfen“ is ticked, then forced", () => {
    const steps: CleanupStep[] = [
      { id: "session", title: "Lauf-Sitzung schließen", detail: "", loss: null },
      { id: "pr", title: "Pull Request schließen", detail: "", loss: "#412 ist kein Entwurf mehr – wird ohne Merge geschlossen." },
      { id: "worktree", title: "Arbeitsordner und Branch entfernen", detail: "", loss: "2 Dateien geändert – geht verloren." },
      { id: "story", title: "Story zurück nach „Bereit“", detail: "", loss: null },
    ];
    const all = new Set<CleanupStepId>(["session", "pr", "worktree", "story"]);
    expect(cleanupRequest(steps, all, new Set())).toEqual({ steps: ["session", "story"], force: [] });
    expect(cleanupRequest(steps, all, new Set(["worktree"]))).toEqual({ steps: ["session", "worktree", "story"], force: ["worktree"] });
    // an unticked step stays out even when its loss is accepted
    expect(cleanupRequest(steps, new Set(["story"]), new Set(["pr"]))).toEqual({ steps: ["story"], force: [] });
    expect(cleanupRequest(steps, new Set(), new Set()).steps).toEqual([]);
  });

  test("the lane says what the job does: queued and running count the steps done, a failure keeps its error", () => {
    expect(cleanupNote(job("running", 3))).toEqual({ tone: "working", state: "räumt auf", head: "Räumt auf · 3 von 5", text: "Pull Request #412 schließen …", done: 2, of: 5 });
    expect(cleanupNote(job("queued", 1, { label: "" }))).toMatchObject({ state: "räumt auf", head: "Räumt auf · 1 von 5", text: "wartet auf den Start …", done: 0 });
    expect(cleanupNote(job("failed", 2, { error: "Testserver abbauen: yarn workr:destroy endete mit 1" }))).toEqual({
      tone: "failed",
      state: "Fehler",
      head: "Aufräumen hängt bei 2 von 5",
      text: "Testserver abbauen: yarn workr:destroy endete mit 1",
      done: 1,
      of: 5,
    });
  });

  test("a job that was running and is gone finished; a failed one that is gone was dismissed", () => {
    const st = (cleanup: TrackCleanup | null) => ({ ...statusOf([]), tracks: [ended("abgebrochen", cleanup)] });
    expect(settleCleanups(st(job("running", 4)), st(null), 0, new Map()).finished).toEqual(["o/r#1"]);
    expect(settleCleanups(st(job("running", 4)), st(job("running", 5)), 0, new Map()).finished).toEqual([]);
    expect(settleCleanups(st(job("failed", 2)), st(null), 0, new Map()).finished).toEqual([]);
  });

  test("a job this board queued: a status asked before shows it queued, one asked after answers for it", () => {
    const queued = new Map([["o/r#1", { job: job("queued", 1), at: 100 }]]);
    const before = settleCleanups(undefined, { ...statusOf([]), tracks: [ended("abgebrochen")] }, 50, queued);
    expect([before.finished, before.settled, before.status.tracks?.[0]?.cleanup?.phase]).toEqual([[], [], "queued"]);
    // done before any status saw it
    expect(settleCleanups(undefined, { ...statusOf([]), tracks: [ended("abgebrochen")] }, 150, queued)).toMatchObject({ finished: ["o/r#1"], settled: ["o/r#1"] });
    // seen running: the next statuses take over
    expect(settleCleanups(undefined, { ...statusOf([]), tracks: [ended("abgebrochen", job("running", 1))] }, 150, queued)).toMatchObject({ finished: [], settled: ["o/r#1"] });
  });
});

describe("a track's run before the machine lists it", () => {
  // track 2's lock is open and names its segment; the server lists one run per folder, so its run is not there yet
  const lockOf = (lock: Record<string, unknown>) => ({ ...statusOf([]), tracks: [{ slug: "o/r", id: "2", lock: { project: "tendr", track: "2", ...lock } }] });
  const planWith = (lock: Record<string, unknown>) =>
    planMachines(input({ statuses: new Map([["workr", lockOf(lock)]]), queues: new Map([["workr", q([track("1", [[431, 432]]), track("2", [[451], [461, 462]])])]]) }))[0] as PlanMachine;

  test("the segment its lock names is started: it stays first, cannot be moved, taken out or started again", () => {
    const m = planWith({ order: [451] });
    const t = m.tracks[1];
    expect([t?.state, t?.segments.map((s) => s.started)]).toEqual(["running", [true, false]]);
    expect(findStory(t?.segments ?? [], "T-419")).toBeNull();
    expect(moveBetween({ machine: m, track: "2" }, { machine: m, track: "1" }, "T-419", null)).toBeNull();
    expect(removeStory(t?.segments ?? [], "T-419")).toEqual(t?.segments ?? []);
    expect(dropIndex(t?.segments ?? [], "T-419")).toBe(1);
    expect(storyPlaces([m]).get("T-419")).toMatchObject({ pos: 1, started: true });
  });

  test("a lock without an order (older hollr) or for other issues marks nothing", () => {
    expect(planWith({}).tracks[1]?.segments.map((s) => s.started)).toEqual([false, false]);
    expect(planWith({ order: [999] }).tracks[1]?.segments.map((s) => s.started)).toEqual([false, false]);
  });
});

describe("tracks are named by their id, as the server and the Läufe view name them", () => {
  const plan = (tracks: Track[]) => planMachines(input({ servers: [server("workr")], queues: new Map([["workr", q(tracks)]]) }))[0] as PlanMachine;

  test("after Spur 1 went, Spur 2 stays „Spur 2“ – also as the machine's only track", () => {
    const m = plan([track("2", [[451]]), track("3", [])]);
    expect(m.tracks.map((t) => trackName(m, t))).toEqual(["workr · Spur 2", "workr · Spur 3"]);
    const only = plan([track("2", [[451]])]);
    expect(trackName(only, only.tracks[0] as PlanMachine["tracks"][number])).toBe("workr · Spur 2");
    const first = plan([track("1", [[451]])]);
    expect(trackName(first, first.tracks[0] as PlanMachine["tracks"][number])).toBe("workr");
  });

  test("with Spur 1 and 3 busy the drop chip's „Spur 4“ is the track the story lands on", () => {
    const m = plan([track("1", [[431]]), track("3", [[451]])]);
    const target = freeSlot(m, "o/r", "tendr").target;
    expect(target).toEqual({ track: "4", exists: false });
    const after = plan(tracksPatch(m, { "4": { segments: insertStory([], { key: "T-414", ns: [441] }, 0) } }, { add: "4" }).map((t) => track(t.id, t.segments)));
    expect(trackName(after, after.tracks[2] as PlanMachine["tracks"][number])).toBe("workr · Spur 4");
  });
});

describe("the legacy order", () => {
  const planOf = (file: QueueState) => planMachines(input({ servers: [server("workr")], queues: new Map([["workr", file]]) }))[0] as PlanMachine;

  test("the first tracks write clears it: the stored track „1“ holds it now", () => {
    const m = planOf(q([], { order: [431, 441] }));
    expect(tracksWrite(m, tracksPatch(m, {}))).toEqual({ tracks: [{ id: "1", segments: [[431], [441]], auto: false }], order: [] });
  });

  test("dropping the last stored track clears it: what was listed there does not come back as a track", () => {
    const file = q([track("1", [])], { order: [451] });
    const patch = tracksWrite(planOf(file), tracksPatch(planOf(file), {}, { drop: "1" }));
    expect(patch).toEqual({ tracks: [], order: [] });
    const after = planOf(applyPatch(file, patch));
    expect(after.tracks.map((t) => [t.id, t.state, t.segments.length])).toEqual([["1", "free", 0]]);
  });

  test("any other write leaves it: a queue-mode list next to stored tracks stays", () => {
    const m = planOf(q([track("1", []), track("2", [])], { order: [451] }));
    expect(tracksWrite(m, tracksPatch(m, {}, { drop: "2" }))).toEqual({ tracks: [{ id: "1", segments: [], auto: true }] });
  });
});

test("Story-Details find the story by key: moved, on its new track; done, on none", () => {
  const file = q([track("1", [[431, 432], [441]]), track("2", [])]);
  const m = planMachines(input({ servers: [server("workr")], queues: new Map([["workr", file]]) }))[0] as PlanMachine;
  expect(storyPlaces([m]).get("T-414")).toMatchObject({ pos: 2, track: { id: "1" } });
  const [w] = moveBetween({ machine: m, track: "1" }, { machine: m, track: "2" }, "T-414", null) ?? [];
  const moved = planMachines(input({ servers: [server("workr")], queues: new Map([["workr", applyPatch(file, w?.patch ?? {})]]) }));
  const p = storyPlaces(moved).get("T-414");
  expect([p?.track.id, p?.pos, p?.seg.stories.map((x) => x.key)]).toEqual(["2", 1, ["T-414"]]);
  const closed = new Map(issues);
  closed.set(441, issue(441, "closed"));
  expect(storyPlaces(planMachines(input({ servers: [server("workr")], issues: closed, queues: new Map([["workr", file]]) }))).get("T-414")).toBeUndefined();
});

test("a story goes only onto tracks of a machine that answers and knows tracks", () => {
  const machines = planMachines(input());
  expect(machines.map((m) => [m.server.id, takesStories(m)])).toEqual([
    ["workr", true],
    ["mac", true],
    ["build", false],
    ["new", false],
  ]);
  expect(takesStories(planMachines(input({ queues: new Map([["workr", { order: [], tickets: {} }]]) }))[0])).toBe(false);
});
