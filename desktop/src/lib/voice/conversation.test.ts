import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { AskPick, Timeline, TimelineItem } from "../api";
import type { Candidate } from "./context";
import type { Backend, Bound, BrainRequest, Clock, ConvState, Entry, EndReason, Session, SummaryLength, VoiceEvent } from "./conversation";
import type { VoiceLang } from "./rules";
import type { Step } from "./narration";

// agent.ts's gate wrappers pull in the Tauri/i18n runtime – cut that off; the mock must come before the import
mock.module("../api", () => ({ gate: () => Promise.reject(new Error("no gate in tests")) }));
const { AUTO_END_MS, Conversation, NARRATE_LIMIT_MS, askPicks } = await import("./conversation");

/** lets every pending promise chain run (microtasks only – time is the FakeClock's) */
async function settle() {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}

class FakeClock implements Clock {
  t = 1_000_000;
  private timers: { at: number; fn: () => void; id: number }[] = [];
  private next = 1;
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = this.next++;
    this.timers.push({ at: this.t + ms, fn, id });
    return id;
  }
  clearTimeout(id: unknown) {
    this.timers = this.timers.filter((x) => x.id !== id);
  }
  async advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const due = this.timers[0];
      if (!due || due.at > end) break;
      this.timers.shift();
      this.t = due.at;
      due.fn();
      await settle();
    }
    this.t = end;
    await settle();
  }
}

type Call = { what: string; id?: number; text?: string; key?: string; at: number };

class FakeBackend implements Backend {
  calls: Call[] = [];
  requests: BrainRequest[] = [];
  answers: PromiseWithResolvers<string>[] = [];
  tools: { call: number; result: string | null; error: string | null }[] = [];
  narrated: Promise<string | null> = Promise.resolve(null);
  summaries: { answer: string; length: SummaryLength }[] = [];
  constructor(private clock: FakeClock) {}
  private log(c: Omit<Call, "at">) {
    this.calls.push({ ...c, at: performance.now() });
  }
  speak(id: number, text: string) {
    this.log({ what: "speak", id, text });
    return Promise.resolve();
  }
  playFiller(id: number, key: string, text: string) {
    this.log({ what: "filler", id, key, text });
    return Promise.resolve();
  }
  renderFillers(items: { key: string }[]) {
    this.log({ what: "render", text: items[0]?.key });
    return Promise.resolve(items.length);
  }
  stopSpeaking() {
    this.log({ what: "stop" });
    return Promise.resolve([]);
  }
  mute(on: boolean) {
    this.log({ what: on ? "mute" : "unmute" });
    return Promise.resolve();
  }
  respond(req: BrainRequest) {
    this.log({ what: "respond", text: req.utterance });
    this.requests.push(req);
    const d = Promise.withResolvers<string>();
    this.answers.push(d);
    return d.promise;
  }
  toolResult(call: number, result: string | null, error: string | null) {
    this.tools.push({ call, result, error });
    return Promise.resolve();
  }
  narrate(step: Step) {
    this.log({ what: "narrate", text: step.intent });
    return this.narrated;
  }
  summarize(answer: string, length: SummaryLength, lang: VoiceLang) {
    this.summaries.push({ answer, length });
    return Promise.resolve(lang === "de" ? "Er hat die Chatliste gebaut." : "Built it.");
  }
  stop() {
    this.log({ what: "end" });
    return Promise.resolve();
  }
  said(what = "speak") {
    return this.calls.filter((c) => c.what === what);
  }
  get clockNow() {
    return this.clock.now();
  }
}

class FakeSession implements Session {
  prompts: string[] = [];
  answers: { ask: string; picks: AskPick[] }[] = [];
  keysSent: string[][] = [];
  follows: { server: string; pane: string; on: (tl: Timeline) => void; stopped: boolean }[] = [];
  list: Candidate[] = [];
  prompt(_s: string, pane: string, text: string) {
    this.prompts.push(`${pane}: ${text}`);
    return Promise.resolve();
  }
  answer(_s: string, _p: string, ask: string, picks: AskPick[]) {
    this.answers.push({ ask, picks });
    return Promise.resolve();
  }
  keys(_s: string, _p: string, keys: string[]) {
    this.keysSent.push(keys);
    return Promise.resolve();
  }
  follow(server: string, pane: string, on: (tl: Timeline) => void) {
    const f = { server, pane, on, stopped: false };
    this.follows.push(f);
    return () => (f.stopped = true);
  }
  candidates() {
    return Promise.resolve(this.list);
  }
  open(c: Candidate): Promise<Bound> {
    return Promise.resolve({ server: c.server, pane: c.pane ?? "chats:9", title: c.title });
  }
  newChat(server: string, prompt: string | undefined): Promise<Bound> {
    if (prompt) this.prompts.push(`chats:7: ${prompt}`);
    return Promise.resolve({ server, pane: "chats:7", title: "Neuer Chat" });
  }
  status(c: Candidate) {
    return Promise.resolve(`„${c.title}“ arbeitet.`);
  }
  /** the bound pane's stream delivers a timeline */
  push(tl: Timeline) {
    this.follows.at(-1)!.on(tl);
  }
}

const tl = (over: Partial<Timeline>): Timeline => ({ items: [], jobs: [], running: false, waiting: false, ...over });
const tool = (label: string): TimelineItem => ({ k: "tools", id: `t-${label}`, calls: [{ id: "c", name: "read", label, status: "running" }] });

let clock: FakeClock;
let backend: FakeBackend;
let session: FakeSession;
let conv: InstanceType<typeof Conversation>;
let entries: Entry[];
let ended: EndReason[];

function start(options: Partial<{ narration: boolean; summary: SummaryLength; fillers: boolean }> = {}) {
  clock = new FakeClock();
  backend = new FakeBackend(clock);
  session = new FakeSession();
  entries = [];
  ended = [];
  conv = new Conversation(backend, session, clock, { narration: true, summary: "short", fillers: true, lang: "de", ...options }, {
    change: () => {},
    entry: (_s, _p, e) => entries.push(e),
    ended: (r) => ended.push(r),
    log: () => {},
  });
  conv.start({ server: "srv", pane: "1:1", title: "Chatliste" });
}

const send = (ev: VoiceEvent) => conv.handle(ev);
const say = (text: string, lang: VoiceLang = "de") => send({ t: "turnEnded", text, lang });
const states: () => ConvState = () => conv.state;

/** Rust reports what the speaker did with output `id` */
function spoken(id: number, phase: "started" | "finished" | "interrupted", spokenChars?: number) {
  send({ t: "spoken", id, phase, spokenChars, totalChars: 100 });
}

beforeEach(() => start());

describe("a turn (SPEC §1, §5)", () => {
  test("the filler goes out at once, before the model is asked", async () => {
    session.push(tl({ items: [{ k: "text", id: "a", text: "Fertig." }] }));
    const before = performance.now();
    say("Bau die Chatliste mit Archiv.");
    const filler = backend.said("filler")[0];
    const latency = filler.at - before;
    console.info(`filler: turnEnded → voice_play_filler ${latency.toFixed(3)} ms`);
    expect(latency < 5).toBe(true);
    expect(filler.key!.startsWith("ack_task:de:")).toBe(true);
    expect(backend.calls.findIndex((c) => c.what === "filler") < backend.calls.findIndex((c) => c.what === "respond")).toBe(true);
    expect(states()).toBe("acknowledging");
    expect(backend.requests[0].context.sessionTitle).toBe("Chatliste");
    expect(backend.requests[0].context.lastAnswer).toBe("Fertig.");
  });

  test("the model's answer is spoken; what was heard goes into the memory", async () => {
    say("Wie weit bist du?");
    expect(backend.said("filler")[0].key!.startsWith("ack_question:de:")).toBe(true);
    backend.answers[0].resolve("Er baut gerade die Liste.");
    await settle();
    const answer = backend.said("speak")[0];
    expect(answer.text).toBe("Er baut gerade die Liste.");
    spoken(answer.id!, "started");
    expect(states()).toBe("speaking");
    spoken(answer.id!, "finished");
    expect(states()).toBe("listening");
    say("Und dann?");
    expect(backend.requests[1].memory).toEqual([{ user: "Wie weit bist du?", hollr: "Er baut gerade die Liste." }]);
    expect(entries.map((e) => `${e.who}: ${e.text}`)).toEqual(["user: Wie weit bist du?", "hollr: Er baut gerade die Liste.", "user: Und dann?"]);
  });

  test("fillers off: no acknowledgement, the rest stays", async () => {
    start({ fillers: false });
    say("Bau die Chatliste.");
    expect(backend.said("filler")).toEqual([]);
    expect(backend.said("respond").length).toBe(1);
  });

  test("a model error says it didn't catch that", async () => {
    say("Mach was.");
    backend.answers[0].reject(new Error("model down"));
    await settle();
    expect(backend.said("filler").at(-1)!.key!.startsWith("didnt_catch:de:")).toBe(true);
    expect(conv.error).toBe("model down");
  });

  test("mic muted by tapping: Rust drops the microphone", () => {
    conv.setMuted(true);
    expect(conv.muted).toBe(true);
    expect(backend.said("mute").length).toBe(1);
  });
});

describe("fast intents (SPEC §4)", () => {
  test("stop: silence, nothing to omp, no filler; an answer still on its way is dropped", async () => {
    say("Erzähl mir was über die Tests.");
    say("Stopp!");
    expect(backend.said("stop").length).toBe(1);
    expect(backend.said("filler").length).toBe(1);
    expect(backend.said("respond").length).toBe(1);
    backend.answers[0].resolve("Die Tests sind …");
    await settle();
    expect(backend.said("speak")).toEqual([]);
    expect(session.prompts).toEqual([]);
  });

  test("stop the agent: esc to omp, then a short confirmation", async () => {
    say("Brich ab, das ist falsch.");
    await settle();
    expect(session.keysSent).toEqual([["esc"]]);
    expect(backend.said("speak")[0].text).toBe("Okay, abgebrochen.");
  });

  test("details: omp's last answer in full", async () => {
    session.push(tl({ items: [{ k: "text", id: "a", text: "## Ergebnis\n\n- Erstens **das**\n- Zweitens `jenes`" }] }));
    say("Lies vor");
    await settle();
    expect(backend.said("speak")[0].text).toBe("Ergebnis. Erstens das. Zweitens jenes.");
  });

  test("end word: goodbye, then the call ends", async () => {
    say("Danke, das war's.");
    expect(states()).toBe("ending");
    await settle();
    const bye = backend.said("filler")[0];
    expect(bye.key!.startsWith("goodbye:de:")).toBe(true);
    spoken(bye.id!, "started");
    spoken(bye.id!, "finished");
    expect(states()).toBe("idle");
    expect(ended).toEqual(["goodbye"]);
    expect(backend.said("end").length).toBe(1);
    expect(session.follows[0].stopped).toBe(true);
  });
});

describe("barge-in (SPEC §7)", () => {
  test("words while Hollr speaks: stop, cut where it was, the next request knows what was heard", async () => {
    say("Was hat er gemacht?");
    backend.answers[0].resolve("Er hat die Chatliste gebaut und alle Tests laufen lassen.");
    await settle();
    const id = backend.said("speak")[0].id!;
    spoken(id, "started");
    send({ t: "speechStarted" });
    expect(states()).toBe("speaking");
    send({ t: "wordsConfirmed", text: "Moment mal" });
    expect(states()).toBe("interrupted");
    expect(backend.said("stop").length).toBe(1);
    spoken(id, "interrupted", 30);
    expect(states()).toBe("listening");
    say("Welche Tests?");
    expect(backend.requests[1].memory).toEqual([{ user: "Was hat er gemacht?", hollr: "Er hat die Chatliste gebaut …" }]);
    expect(entries.find((e) => e.who === "hollr")).toMatchObject({ text: "Er hat die Chatliste gebaut …", cut: true });
  });

  test("words while the model still thinks: its late answer is not spoken", async () => {
    say("Bau das Archiv.");
    send({ t: "speechStarted" });
    send({ t: "wordsConfirmed", text: "ach nein" });
    backend.answers[0].resolve("Mach ich.");
    await settle();
    expect(backend.said("speak")).toEqual([]);
    say("ach nein, lieber nicht.");
    expect(backend.said("respond").length).toBe(2);
  });

  test("a noise without words changes nothing (the volume comes back in Rust)", async () => {
    say("Was gibt's?");
    backend.answers[0].resolve("Nichts Neues.");
    await settle();
    const id = backend.said("speak")[0].id!;
    spoken(id, "started");
    send({ t: "speechStarted" });
    send({ t: "speechEnded" });
    expect(states()).toBe("speaking");
    expect(backend.said("stop")).toEqual([]);
  });
});

describe("backchannel and one-word noise (issue #3)", () => {
  /** Hollr says an answer to the end */
  async function hollrSays(text: string) {
    say("Was gibt's?");
    backend.answers.at(-1)!.resolve(text);
    await settle();
    const id = backend.said("speak").at(-1)!.id!;
    spoken(id, "started");
    return id;
  }

  test("„Okay.“ without an ask: nothing said, no model call, still in the chat", () => {
    say("Okay.");
    expect(backend.said("filler")).toEqual([]);
    expect(backend.said("respond")).toEqual([]);
    expect(backend.said("speak")).toEqual([]);
    expect(session.prompts).toEqual([]);
    expect(entries.map((e) => `${e.who}: ${e.text}`)).toEqual(["user: Okay."]);
  });

  test("„Okay.“ while omp asks: goes to the model", () => {
    session.push(tl({ items: [{ k: "ask", id: "q1", pending: true, question: "Weiter?", options: ["Ja", "Nein"] }] }));
    say("Okay.");
    expect(backend.said("respond").map((c) => c.text)).toEqual(["Okay."]);
    expect(backend.said("filler")[0].key!.startsWith("ack_answer:de:")).toBe(true);
  });

  test("a single word right after Hollr spoke is dropped; 10 s later it goes to the model", async () => {
    const id = await hollrSays("Alles erledigt.");
    spoken(id, "finished");
    await clock.advance(200);
    say("Greek");
    expect(backend.said("respond").length).toBe(1);
    expect(entries.some((e) => e.text === "Greek")).toBe(false);
    await clock.advance(10_000);
    say("Greek");
    expect(backend.said("respond").map((c) => c.text)).toEqual(["Was gibt's?", "Greek"]);
  });

  test("a single word while Hollr speaks neither stops it nor is answered", async () => {
    await hollrSays("Er baut gerade die Liste und testet sie.");
    send({ t: "speechStarted" });
    send({ t: "wordsConfirmed", text: "Mais" });
    expect(states()).toBe("speaking");
    expect(backend.said("stop")).toEqual([]);
    say("Mais?");
    expect(backend.said("respond").length).toBe(1);
    expect(backend.said("filler").length).toBe(1);
  });

  test("a backchannel while Hollr speaks does not stop it; a later partial with more words does", async () => {
    await hollrSays("Er baut gerade die Liste und testet sie.");
    send({ t: "speechStarted" });
    send({ t: "wordsConfirmed", text: "alles klar" });
    expect(states()).toBe("speaking");
    send({ t: "partial", text: "Nein" });
    expect(backend.said("stop")).toEqual([]);
    send({ t: "partial", text: "Nein, nimm" });
    expect(states()).toBe("interrupted");
    expect(backend.said("stop").length).toBe(1);
  });

  test("„Stopp“ while Hollr speaks still stops it", async () => {
    await hollrSays("Er baut gerade die Liste und testet sie.");
    send({ t: "speechStarted" });
    send({ t: "wordsConfirmed", text: "Stopp" });
    expect(states()).toBe("interrupted");
    expect(backend.said("stop").length).toBe(1);
    say("Stopp.");
    expect(backend.said("respond").length).toBe(1);
  });
});

describe("while omp works (SPEC §6)", () => {
  test("a new step is narrated; the model's sentence or after 1 s the template", async () => {
    let resolveNarrate!: (s: string | null) => void;
    backend.narrated = new Promise((r) => (resolveNarrate = r));
    session.push(tl({ running: true, items: [tool("liest die Seitenleiste")] }));
    expect(states()).toBe("waiting");
    expect(backend.said("narrate").length).toBe(1);
    await clock.advance(NARRATE_LIMIT_MS);
    expect(backend.said("speak")[0].text).toBe("Er liest die Seitenleiste.");
    resolveNarrate("zu spät");
    // a quick next step is swallowed (narrationMinGapMs)
    spoken(backend.said("speak")[0].id!, "started");
    spoken(backend.said("speak")[0].id!, "finished");
    session.push(tl({ running: true, items: [tool("sucht Chats")] }));
    expect(backend.said("narrate").length).toBe(1);
    // narrated by the model when it answers in time
    await clock.advance(20_000);
    backend.narrated = Promise.resolve("Er baut jetzt die Liste.");
    session.push(tl({ running: true, items: [tool("baut die Liste")] }));
    await settle();
    expect(backend.said("speak").at(-1)!.text).toBe("Er baut jetzt die Liste.");
  });

  test("still working after 30 s without a new step", async () => {
    start({ narration: false });
    session.push(tl({ running: true, items: [tool("läuft")] }));
    expect(backend.said("narrate")).toEqual([]);
    await clock.advance(31_000);
    const still = backend.said("filler").filter((f) => f.key!.startsWith("still_working:de:"));
    expect(still.length).toBe(1);
  });

  test("done: a long answer becomes a spoken summary of the chosen length", async () => {
    start({ summary: "medium" });
    const long = `Ich habe **die Chatliste** gebaut. ${"Sie zeigt jeden Chat mit Titel und Datum. ".repeat(16)}`;
    session.push(tl({ running: true, items: [tool("baut")] }));
    session.push(tl({ status: "done", items: [{ k: "text", id: "a", text: long }] }));
    await settle();
    expect(backend.summaries.length).toBe(1);
    expect(backend.summaries[0].answer.startsWith("Ich habe die Chatliste gebaut.")).toBe(true);
    expect(backend.summaries[0].length).toBe("medium");
    expect(backend.said("speak").at(-1)!.text).toBe("Er hat die Chatliste gebaut.");
  });

  test("idle after working counts as done, a short answer is read as is; after „brich ab“ the old answer is not read", async () => {
    session.push(tl({ running: true, items: [tool("baut")] }));
    session.push(tl({ status: "idle", items: [{ k: "text", id: "a", text: "Fertig gebaut." }] }));
    await settle();
    expect(backend.summaries).toEqual([]);
    expect(backend.said("speak").map((s) => s.text)).toEqual(["Fertig gebaut."]);
    session.push(tl({ running: true, items: [tool("baut weiter")] }));
    say("Brich ab, das ist falsch.");
    await settle();
    session.push(tl({ status: "idle", items: [{ k: "text", id: "a", text: "Fertig gebaut." }] }));
    await settle();
    expect(backend.said("speak").filter((s) => s.text === "Fertig gebaut.").length).toBe(1);
  });

  test("a prompt's answer is read once, even when the turn was never seen running", async () => {
    const before: TimelineItem[] = [{ k: "user", id: "u1", text: "Alt" }, { k: "text", id: "a1", text: "Alte Antwort." }];
    session.push(tl({ status: "idle", items: before }));
    send({ t: "tool", call: 1, name: "send_to_agent", args: { text: "Dateien auflisten" } });
    await settle();
    // the old turn alone is no answer
    session.push(tl({ status: "idle", items: before }));
    await settle();
    expect(backend.said("speak")).toEqual([]);
    const after: TimelineItem[] = [...before, { k: "user", id: "u2", text: "Dateien auflisten" }, { k: "text", id: "a2", text: "Drei Dateien: a, b, c." }];
    session.push(tl({ status: "done", items: after }));
    session.push(tl({ status: "done", items: after }));
    await settle();
    expect(backend.said("speak").map((s) => s.text)).toEqual(["Drei Dateien: a, b, c."]);
  });

  test("a prompt seen working and then done is summarised once, not by both ways", async () => {
    send({ t: "tool", call: 1, name: "send_to_agent", args: { text: "Dateien auflisten" } });
    await settle();
    const user: TimelineItem = { k: "user", id: "u2", text: "Dateien auflisten" };
    session.push(tl({ running: true, items: [user, tool("ls")] }));
    session.push(tl({ status: "done", items: [user, { k: "text", id: "a2", text: "Drei Dateien." }] }));
    session.push(tl({ status: "done", items: [user, { k: "text", id: "a2", text: "Drei Dateien." }] }));
    await settle();
    expect(backend.said("speak").map((s) => s.text)).toEqual(["Drei Dateien."]);
  });

  test("a prompt that ran and ended without text says omp is done", async () => {
    send({ t: "tool", call: 1, name: "send_to_agent", args: { text: "Mach weiter" } });
    await settle();
    const user: TimelineItem = { k: "user", id: "u1", text: "Mach weiter" };
    session.push(tl({ running: true, items: [user] }));
    session.push(tl({ status: "idle", items: [user] }));
    await settle();
    expect(backend.said("speak").map((s) => s.text)).toEqual(["Fertig."]);
  });

  test("the prompt's user item before omp starts is no end: nothing said until it ran and answered, then once", async () => {
    send({ t: "tool", call: 1, name: "send_to_agent", args: { text: "Dateien auflisten" } });
    await settle();
    const user: TimelineItem = { k: "user", id: "u1", text: "Dateien auflisten" };
    session.push(tl({ status: "idle", items: [user] }));
    await settle();
    expect(backend.said("speak")).toEqual([]);
    session.push(tl({ running: true, items: [user, tool("ls")] }));
    session.push(tl({ status: "idle", items: [user, { k: "text", id: "a1", text: "Drei Dateien." }] }));
    session.push(tl({ status: "idle", items: [user, { k: "text", id: "a1", text: "Drei Dateien." }] }));
    await settle();
    expect(backend.said("speak").map((s) => s.text)).toEqual(["Drei Dateien."]);
  });

  test("still-working and other non-acknowledgement fillers appear in the chat", async () => {
    start({ narration: false });
    session.push(tl({ running: true, items: [tool("läuft")] }));
    await clock.advance(31_000);
    const still = backend.said("filler").find((f) => f.key!.startsWith("still_working:de:"))!;
    spoken(still.id!, "finished");
    expect(entries.map((e) => e.text)).toEqual([still.text]);
  });

  test("no summary for a result that was there before the call", async () => {
    session.push(tl({ status: "done", items: [{ k: "text", id: "a", text: "Alt." }] }));
    await settle();
    expect(backend.summaries).toEqual([]);
  });
});

describe("omp asks (SPEC §8.4)", () => {
  const ask = (id: string): TimelineItem => ({ k: "ask", id, pending: true, question: "Welche Variante?", options: ["Tab", "Seitenleiste"], recommended: 1 });

  test("the question is read out once; the answer goes through answer_question", async () => {
    session.push(tl({ items: [ask("q1")] }));
    session.push(tl({ items: [ask("q1")] }));
    expect(backend.said("speak").map((c) => c.text)).toEqual(["omp fragt: Welche Variante? Möglichkeiten: 1: Tab, 2: Seitenleiste – empfohlen."]);
    say("Die zweite, wie empfohlen.");
    expect(backend.said("filler")[0].key!.startsWith("ack_answer:de:")).toBe(true);
    expect(backend.requests[0].context.ask).toEqual([{ question: "Welche Variante?", options: ["Tab", "Seitenleiste"], recommended: 1, multi: false }]);
    send({ t: "tool", call: 5, name: "answer_question", args: { picks: [{ question: 0, option: 1 }] } });
    await settle();
    expect(session.answers).toEqual([{ ask: "q1", picks: [{ options: [1] }] }]);
    expect(backend.tools).toEqual([{ call: 5, result: "Beantwortet.", error: null }]);
  });

  test("picks: per question, own text, wrong numbers refused", () => {
    expect(askPicks([{ question: 1, text: "lieber B" }, { question: 0, option: 2 }], 2, "de")).toEqual([{ options: [2] }, { text: "lieber B" }]);
    expect(() => askPicks([{ question: 3, option: 0 }], 2, "en")).toThrow();
    expect(() => askPicks([], 1, "de")).toThrow();
  });
});

describe("tools against the session (SPEC §8.3)", () => {
  test("send_to_agent prompts the bound pane and waits for omp", async () => {
    say("Bau das Archiv.");
    send({ t: "tool", call: 1, name: "send_to_agent", args: { text: "Bau das Archiv." } });
    await settle();
    expect(session.prompts).toEqual(["1:1: Bau das Archiv."]);
    backend.answers[0].resolve("");
    await settle();
    expect(states()).toBe("waiting");
  });

  test("switch_session: ambiguous asks back, a clear name rebinds the follow stream", async () => {
    session.list = [
      { server: "srv", pane: "1:1", title: "Chatliste" },
      { server: "srv", pane: "2:1", title: "Desktop Live Modus" },
      { server: "srv", pane: "3:1", title: "iOS Live Modus" },
    ];
    send({ t: "tool", call: 1, name: "switch_session", args: { name: "Live Modus" } });
    await settle();
    expect(backend.tools[0].result).toBe("Mehrere passen: Desktop Live Modus oder iOS Live Modus. Welche?");
    send({ t: "tool", call: 2, name: "switch_session", args: { name: "iOS Live" } });
    await settle();
    expect(backend.tools[1].result).toBe("Gewechselt zu „iOS Live Modus“.");
    expect(conv.pane).toBe("3:1");
    expect(session.follows[0].stopped).toBe(true);
    expect(session.follows.at(-1)!.pane).toBe("3:1");
    send({ t: "tool", call: 3, name: "session_status", args: { name: "Chatliste" } });
    await settle();
    expect(backend.tools[2].result).toBe("„Chatliste“ arbeitet.");
  });

  test("new_chat binds the new chat, interrupt_agent sends esc, get_status reads the state", async () => {
    send({ t: "tool", call: 1, name: "new_chat", args: { prompt: "Rezept für Brot" } });
    await settle();
    expect(conv.pane).toBe("chats:7");
    expect(session.prompts).toEqual(["chats:7: Rezept für Brot"]);
    send({ t: "tool", call: 2, name: "interrupt_agent", args: {} });
    session.push(tl({ running: true, items: [tool("knetet")] }));
    send({ t: "tool", call: 3, name: "get_status", args: {} });
    send({ t: "tool", call: 4, name: "launch_rocket", args: {} });
    await settle();
    expect(session.keysSent).toEqual([["esc"]]);
    expect(backend.tools.find((x) => x.call === 3)!.result).toBe("„Neuer Chat“ arbeitet – gerade: knetet.");
    expect(backend.tools.find((x) => x.call === 4)!.error).toBe("Unbekanntes Werkzeug launch_rocket");
  });
});

describe("auto end (SPEC §2 autoEndIdleMs)", () => {
  test("five quiet minutes end the call with an announcement", async () => {
    await clock.advance(AUTO_END_MS - 2000);
    expect(states()).toBe("listening");
    await clock.advance(3000);
    expect(states()).toBe("ending");
    const bye = backend.said("filler").at(-1)!;
    expect(bye.key!.startsWith("auto_end:de:")).toBe(true);
    spoken(bye.id!, "finished");
    expect(ended).toEqual(["auto"]);
  });

  test("omp working or the user speaking keeps it alive", async () => {
    await clock.advance(AUTO_END_MS - 10_000);
    send({ t: "speechStarted" });
    send({ t: "speechEnded" });
    await clock.advance(AUTO_END_MS - 10_000);
    expect(states()).toBe("listening");
    session.push(tl({ running: true, items: [tool("baut")] }));
    await clock.advance(AUTO_END_MS + 10_000);
    expect(states()).toBe("waiting");
  });

  test("the goodbye going missing still ends the call", async () => {
    say("Tschüss");
    await clock.advance(7000);
    expect(ended).toEqual(["goodbye"]);
  });
});
