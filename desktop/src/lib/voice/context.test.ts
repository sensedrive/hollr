import { describe, expect, mock, test } from "bun:test";
import type { Timeline, TimelineItem } from "../api";

// agent.ts's gate wrappers pull in the Tauri/i18n runtime – cut that off; the mock must come before the import
mock.module("../api", () => ({ gate: () => Promise.reject(new Error("no gate in tests")) }));
const { askSpeech, brainContext, heardPart, matchSession, ompStatus, spoken, statusText, stepOf, stepTemplate } = await import("./context");

const tl = (over: Partial<Timeline>): Timeline => ({ items: [], jobs: [], running: false, waiting: false, ...over });
const running = (label: string): TimelineItem => ({ k: "tools", id: "t1", calls: [{ id: "c", name: "read", label, status: "running" }] });

describe("timeline → model context (SPEC §8.2)", () => {
  test("working with phase, intent, and the last answer prepared for speech", () => {
    const long = `## Ergebnis\n\n${"Das ist **wichtig**. ".repeat(120)}`;
    const t = tl({
      running: true,
      items: [{ k: "text", id: "a", text: long }, running("Reading sidebar")],
      todo: [{ name: "Build", tasks: [{ content: "x", status: "completed" }, { content: "y", status: "in_progress" }, { content: "z", status: "pending" }] }],
    });
    const ctx = brainContext(t, "Chatliste", ["Server (idle)"]);
    expect(ctx).toMatchObject({ sessionTitle: "Chatliste", status: "working", phase: "Build", todoDone: 1, todoTotal: 3, intent: "Reading sidebar", ask: [], sessions: ["Server (idle)"] });
    expect(ctx.lastAnswer!.length <= 1500).toBe(true);
    expect(ctx.lastAnswer!.startsWith("Ergebnis. Das ist wichtig.")).toBe(true);
    expect(stepOf(t)).toEqual({ phase: "Build", intent: "Reading sidebar" });
  });

  test("an open question is structured, 0-based, and makes it blocked", () => {
    const t = tl({
      items: [{ k: "ask", id: "q1", pending: true, question: "Welche Variante?", options: ["Tab", "Seitenleiste"], recommended: 1 }],
    });
    expect(ompStatus(t)).toBe("blocked");
    expect(brainContext(t, "x", []).ask).toEqual([{ question: "Welche Variante?", options: ["Tab", "Seitenleiste"], recommended: 1, multi: false }]);
  });

  test("progress: omp's texts after the last user item only, the last 3, cut to 300", () => {
    const text = (id: string, t: string): TimelineItem => ({ k: "text", id, text: t });
    const t = tl({
      running: true,
      items: [text("old", "Vorher."), { k: "user", id: "u", text: "Bau das." }, text("a", "Eins."), text("b", "**Zwei**."), text("c", "Drei."), text("d", "Vier. ".repeat(100))],
    });
    const progress = brainContext(t, "x", []).progress;
    expect(progress.slice(0, 2)).toEqual(["Zwei.", "Drei."]);
    expect(progress.length).toBe(3);
    expect(progress[2].length <= 300).toBe(true);
    expect(brainContext(tl({ items: [text("a", "Fertig."), { k: "user", id: "u", text: "Und?" }] }), "x", []).progress).toEqual([]);
  });

  test("a bare tool name is no intent; done vs idle", () => {
    const t = tl({ running: true, items: [{ k: "tools", id: "t", calls: [{ id: "c", name: "bash", label: "bash", status: "running" }] }] });
    expect(stepOf(t)).toEqual({ phase: undefined, intent: undefined });
    expect(ompStatus(tl({ status: "done" }))).toBe("done");
    expect(ompStatus(tl({ items: [{ k: "text", id: "a", text: "fertig" }] }))).toBe("done");
    expect(ompStatus(tl({}))).toBe("idle");
  });
});

describe("speech texts", () => {
  test("a question with options and the recommendation (SPEC §8.4)", () => {
    expect(askSpeech([{ question: "Welche Variante?", options: ["Tab", "Seitenleiste"], recommended: 1 }], "de")).toBe(
      "omp fragt: Welche Variante? Möglichkeiten: 1: Tab, 2: Seitenleiste – empfohlen.",
    );
    expect(askSpeech([{ question: "A?", options: [] }, { question: "B?", options: ["ja"] }], "en")).toBe("omp has 2 questions. First: A? Second: B? Options: 1: ja.");
  });

  test("progress templates (SPEC §6.1)", () => {
    expect(stepTemplate({ intent: "liest die Tests" }, "de")).toBe("Er liest die Tests.");
    expect(stepTemplate({ intent: "Reading tests" }, "en")).toBe("It's reading tests.");
    expect(stepTemplate({ phase: "Build" }, "de")).toBe("Jetzt: Build.");
    expect(stepTemplate({}, "de")).toBeUndefined();
  });

  test("what was heard of a cut-off sentence ends at a word (SPEC §7.3)", () => {
    expect(heardPart("Ich habe die Tests gestartet.", 14)).toBe("Ich habe die …");
    expect(heardPart("Kurz.", 99)).toBe("Kurz.");
    expect(heardPart("Hallo", 2)).toBe("");
  });

  test("long text is cut at a sentence end", () => {
    expect(spoken("Eins ist gut. Zwei ist besser. Drei ist am besten.", 33)).toBe("Eins ist gut. Zwei ist besser.");
  });

  test("status sentence for get_status", () => {
    const t = tl({ running: true, items: [running("Editing ChatList")] });
    expect(statusText(t, "Chatliste", "de")).toBe("„Chatliste“ arbeitet – gerade: Editing ChatList.");
    expect(statusText(null, "Chatliste", "en")).toBe('"Chatliste": no state yet.');
  });
});

describe("sessions by name (switch_session)", () => {
  const list = [
    { server: "s", pane: "1:1", title: "Chatliste mit Archiv", status: "arbeitet" },
    { server: "s", pane: "1:2", title: "Server Update" },
    { server: "s", pane: "2:1", title: "Desktop Live Modus" },
    { server: "s", pane: "2:2", title: "iOS Live Modus" },
    { server: "s", chatId: "c9", title: "Rezept für Brot" },
  ];

  test("one clear match, fuzzy and with umlauts", () => {
    expect(matchSession("Chatliste", list)).toEqual({ kind: "one", candidate: list[0] });
    expect(matchSession("server", list)).toEqual({ kind: "one", candidate: list[1] });
    expect(matchSession("Brot Rezept", list)).toEqual({ kind: "one", candidate: list[4] });
    expect(matchSession("chat liste", list)).toEqual({ kind: "one", candidate: list[0] });
  });

  test("ambiguous names are reported, unknown ones too", () => {
    const m = matchSession("Live Modus", list);
    expect(m.kind).toBe("ambiguous");
    expect(m.kind === "ambiguous" && m.options.map((o) => o.title)).toEqual(["Desktop Live Modus", "iOS Live Modus"]);
    expect(matchSession("Raumschiff", list)).toEqual({ kind: "none" });
  });
});
