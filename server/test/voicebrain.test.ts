import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Gateway } from "../src/gateway";
import { BrainChannel, LIMITS, type Limits, picksFor, redundant } from "../src/voicebrain";
import {
  askForPrompt,
  type BrainContext,
  type BrainQuestion,
  confirmation,
  fill,
  isAffirmative,
  optionFor,
  rules,
  sentences,
  spoken,
  stepTemplate,
  userPrompt,
} from "../src/voicetext";

const FAKE = join(import.meta.dir, "fixtures", "fake-gateway.ts");

const ask: BrainQuestion[] = [
  { question: "Wo soll das Archiv hin?", options: ["Eigener Tab", "Im Menü", "Wischgeste"], recommended: 0 },
  { question: "Tests gleich mitschreiben", options: ["Ja", "Nein"], recommended: 0, multi: false },
];

const context = (over: Partial<BrainContext> = {}): BrainContext => ({
  sessionTitle: "Chatliste",
  status: "working",
  phase: "Build",
  todoDone: 2,
  todoTotal: 5,
  intent: "Editing ChatList",
  ask: [],
  lastAnswer: "Ich habe die Chatliste umgebaut.",
  sessions: ["Login-Fix (idle)"],
  ...over,
});

describe("voice texts", () => {
  test("the prompt's rules come from brain-prompt.md without the session lines", () => {
    const markdown = readFileSync(join(import.meta.dir, "../../docs/live-local/fixtures/brain-prompt.md"), "utf8");
    for (const lang of ["de", "en"] as const) {
      expect(rules(lang)).not.toContain("{");
      expect(markdown).toContain(rules(lang));
    }
    expect(rules("de").startsWith("Du bist Hollr")).toBe(true);
    expect(rules("de").endsWith("was abgeschnitten wurde, hat er nicht gehört.")).toBe(true);
    expect(rules("en").startsWith("You are Hollr")).toBe(true);
  });

  test("the user prompt: state filled, questions from 1, the last eight rounds, the utterance", () => {
    const memory = Array.from({ length: 10 }, (_, i) => ({ user: `u${i + 1}`, hollr: i === 9 ? "" : `h${i + 1}` }));
    const prompt = userPrompt({
      utterance: "Wie weit bist du?",
      lang: "de",
      context: context({ ask, lastAnswer: "a".repeat(2000) }),
      memory,
    });
    expect(prompt.startsWith("Sitzung: Chatliste · Status: working\nPhase: Build (2/5) · Gerade: Editing ChatList\n")).toBe(true);
    expect(prompt).toContain(
      "Offene Rückfrage: Frage 1: Wo soll das Archiv hin? Optionen: 1 = Eigener Tab, 2 = Im Menü, 3 = Wischgeste (empfohlen: 1)\nFrage 2:",
    );
    expect(prompt).toContain(`Letzte Antwort von omp: ${"a".repeat(1500)}…\n`);
    expect(prompt).toContain("Andere Sitzungen (nur auf ausdrücklichen Wunsch wechseln): Login-Fix (idle)");
    expect(prompt).not.toContain("Nutzer: u2\n");
    expect(prompt).toContain("Verlauf (älteste Runde zuerst):\nNutzer: u3\nHollr: h3\n");
    expect(prompt.endsWith("Nutzer: u9\nHollr: h9\nNutzer: u10\n\nDer Nutzer sagt: Wie weit bist du?")).toBe(true);
  });

  test("empty context, a placeholder inside a value, the read-back note", () => {
    const prompt = userPrompt(
      { utterance: "Hi", lang: "en", context: { sessionTitle: "{status}", status: "idle" } },
      "So: 1 – A. Okay?",
    );
    expect(
      prompt.startsWith(
        "Session: {status} · Status: idle\nPhase: – (0/0) · Now: –\nOpen question: none\nomp's last answer: –\nProgress (silent – for understanding only, never read out): none\nOther sessions (switch only when asked to): none",
      ),
    ).toBe(true);
    expect(prompt).not.toContain("History");
    expect(prompt).toContain('You last asked: "So: 1 – A. Okay?"');
    expect(fill("{unknown} {status}", { status: "done" }, "de")).toBe("{unknown} done");
    expect(askForPrompt([{ question: "Welche?", options: ["A", "B"], multi: true }], "en")).toBe(
      "Question 1: Welche? Options: 1 = A, 2 = B (several allowed)",
    );
  });

  test("read-back of several answers", () => {
    expect(confirmation([{ question: 1, option: 0 }, { question: 0, option: 1 }], ask, "de")).toBe(
      "Also: 1 – Im Menü, 2 – wie empfohlen. Passt?",
    );
    expect(
      confirmation([{ question: 0, option: 1 }, { question: 0, option: 2 }, { question: 1, text: "erst später" }], ask, "en"),
    ).toBe("So: 1 – Im Menü and Wischgeste, 2 – erst später. Okay?");
  });

  test("an answer in words means its option", () => {
    const cases: [string, number | undefined][] = [
      ["Die zweite.", 1],
      ["wie empfohlen", 0],
      ["Go with the recommendation", 0],
      ["Im Menü.", 1],
      ["the third one", 2],
      ["2", 1],
      ["Nimm die Wischgeste", 2],
      ["erst später", undefined],
      ["die fünfte", undefined],
    ];
    for (const [text, option] of cases) expect([text, optionFor(text, ask[0] as BrainQuestion)]).toEqual([text, option]);
  });

  test("a plain yes", () => {
    for (const yes of ["Ja.", "Ja, passt!", "genau", "Yes", "That's right.", "okay", "Okay, schick's ab", "Das passt."]) {
      expect([yes, isAffirmative(yes)]).toEqual([yes, true]);
    }
    for (const other of ["Ja, aber bei 2 lieber A", "Nein", "Die zweite", "", "Ja ja ja ja ja ja"]) {
      expect([other, isAffirmative(other)]).toEqual([other, false]);
    }
  });

  test("model picks count from 1, the device's from 0", () => {
    expect(picksFor({ picks: [{ question: 1, option: 2 }, { question: 2, text: "Grün" }] }, ask, "de")).toEqual([
      { question: 0, option: 1 },
      { question: 1, text: "Grün" },
    ]);
    // one question: its number may be missing; the option said in words
    expect(picksFor({ picks: [{ text: "die dritte" }] }, ask.slice(0, 1), "de")).toEqual([{ question: 0, option: 2 }]);
    // next to an option, text is only the model restating it
    expect(picksFor({ picks: [{ question: 1, option: 1, text: "Eigener Tab bitte" }] }, ask, "de")).toEqual([
      { question: 0, option: 0 },
    ]);
    expect(picksFor({ picks: [{ question: 3, option: 1 }] }, ask, "de")).toBe("Frage 3 gibt es nicht (1 bis 2).");
    expect(picksFor({ picks: [{ question: 0, option: 1 }] }, ask, "de")).toBe("Frage 0 gibt es nicht (1 bis 2).");
    expect(picksFor({ picks: [{ question: 1, option: 4 }] }, ask, "de")).toBe("Frage 1 hat keine Option 4 (1 bis 3).");
    expect(picksFor({ picks: [{ question: 1 }] }, ask, "en")).toBe("Question 1: option or text is missing.");
    expect(picksFor({ picks: [{ option: 1 }] }, ask, "de")).toBe("Welche Frage? question fehlt.");
    expect(picksFor({}, ask, "de")).toBe("picks fehlt.");
  });

  test("a task beside a new chat with that task reaches omp once", () => {
    const call = (name: string, args: object) => ({ id: name, type: "function" as const, function: { name, arguments: JSON.stringify(args) } });
    const send = call("send_to_agent", { text: "Prüf die Push-Benachrichtigungen." });
    const newChat = call("new_chat", { prompt: "Prüf die Push-Benachrichtigungen." });
    const withTask = [newChat, send];
    expect(redundant(send, withTask)).toBe(true);
    expect(redundant(newChat, withTask)).toBe(false);
    // a new chat without a task: the task goes to it by send_to_agent
    expect(redundant(send, [call("new_chat", {}), send])).toBe(false);
    const status = call("session_status", { name: "Login-Fix" });
    expect(redundant(status, [call("switch_session", { name: "Login-Fix" }), status])).toBe(true);
    expect(redundant(status, [status])).toBe(false);
  });

  test("spoken text", () => {
    expect(spoken("Hollr: **Er** baut gerade z. B. die `ChatList`. Danach die Tests! Dann noch der Build.", 2)).toBe(
      "Er baut gerade z. B. die ChatList. Danach die Tests!",
    );
    expect(spoken("- Erstens\n- Zweitens", 2)).toBe("Erstens Zweitens");
    expect(spoken("<think>\nhm\n</think>\n„Fertig.“", 2)).toBe("Fertig.");
    expect(spoken("  ", 2)).toBe("");
    expect(sentences("Fertig... Wirklich? 3 Tests laufen.")).toEqual(["Fertig...", "Wirklich?", "3 Tests laufen."]);
  });

  test("narration template", () => {
    expect(stepTemplate({ phase: "Build", intent: "Editing ChatList" }, "de")).toBe("Er Editing ChatList.");
    expect(stepTemplate({ phase: "Build", intent: "Editing ChatList" }, "en")).toBe("It's editing ChatList.");
    expect(stepTemplate({ phase: "Build", intent: " " }, "de")).toBe("Jetzt: Build.");
    expect(stepTemplate({}, "en")).toBeUndefined();
  });
});

interface Rule {
  match: string;
  delayMs?: number;
  tools?: { name: string; args?: unknown }[];
  content?: string;
}

type Line = Record<string, unknown>;

/** A channel against the fake gateway, with a device that answers tools from `results` (an Error = failure). */
async function channel(rules: Rule[], results: Record<string, string | Error> = {}, limits: Partial<Limits> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hollr-brain-"));
  const logFile = join(dir, "requests.jsonl");
  const gateway = await Gateway.start([process.execPath, FAKE], {
    ...Bun.env,
    FAKE_GATEWAY_RULES: JSON.stringify(rules),
    FAKE_GATEWAY_LOG: logFile,
  });
  const lines: Line[] = [];
  const waiting: { id: number; resolve: (l: Line) => void }[] = [];
  const brain: BrainChannel = new BrainChannel(
    gateway,
    "anthropic/claude-haiku-4-5",
    (line) => {
      const l = line as Line;
      lines.push(l);
      if (l.ev === "tool") {
        const r = results[l.name as string] ?? "ok";
        queueMicrotask(() =>
          brain.handle(
            JSON.stringify(
              r instanceof Error ? { op: "toolResult", call: l.call, error: r.message } : { op: "toolResult", call: l.call, result: r },
            ),
          ),
        );
        return;
      }
      for (const w of waiting.filter((w) => w.id === l.id)) w.resolve(l);
    },
    { ...LIMITS, ...limits },
  );
  open.push({ gateway, dir });
  const request = (line: Line) => {
    const { promise, resolve } = Promise.withResolvers<Line>();
    waiting.push({ id: line.id as number, resolve });
    brain.handle(JSON.stringify(line));
    return promise;
  };
  const requests = (): Line[] => {
    try {
      return readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
    } catch {
      return [];
    }
  };
  const tools = () => lines.filter((l) => l.ev === "tool").map((l) => ({ name: l.name, args: l.args }));
  return { brain, request, requests, tools, lines };
}

const open: { gateway: Gateway; dir: string }[] = [];
afterEach(() => {
  for (const { gateway, dir } of open.splice(0)) {
    gateway.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

const respond = (id: number, utterance: string, ctx: BrainContext = context(), lang = "de") => ({
  id,
  op: "respond",
  req: { utterance, lang, context: ctx, memory: [] },
});

describe("brain channel", () => {
  test("an action goes to the device and ends the turn without a second model call", async () => {
    const c = await channel([{ match: "Archiv", tools: [{ name: "send_to_agent", args: { text: "Bau ein Archiv ein." } }] }]);
    expect(await c.request(respond(1, "Bau ein Archiv ein."))).toEqual({ id: 1, result: "" });
    expect(c.tools()).toEqual([{ name: "send_to_agent", args: { text: "Bau ein Archiv ein." } }]);
    const [req] = c.requests();
    expect(req?.model).toBe("anthropic/claude-haiku-4-5");
    expect(req?.tool_choice).toBe("required");
    expect((req?.tools as { function: { name: string } }[]).map((t) => t.function.name)).toEqual([
      "stay_silent", "say", "send_to_agent", "answer_question", "interrupt_agent", "get_status", "read_answer", "switch_session",
      "new_chat", "session_status",
    ]);
    const messages = req?.messages as { role: string; content: string }[];
    expect(messages[0]).toEqual({ role: "system", content: rules("de") });
    expect(messages[1]?.content.endsWith("Der Nutzer sagt: Bau ein Archiv ein.")).toBe(true);
    expect(c.requests()).toHaveLength(1);
  });

  test("interrupt says the fixed sentence; a failed tool says what went wrong", async () => {
    const c = await channel(
      [
        { match: "Brich", tools: [{ name: "interrupt_agent" }] },
        { match: "Schreib", tools: [{ name: "send_to_agent", args: { text: "Schreib Tests." } }] },
      ],
      { send_to_agent: new Error("Sitzung ist weg") },
    );
    expect(await c.request(respond(1, "Brich ab."))).toEqual({ id: 1, result: "Okay, ich höre auf." });
    expect(await c.request(respond(2, "Schreib Tests."))).toEqual({ id: 2, result: "Das hat nicht geklappt: Sitzung ist weg" });
    expect(c.tools()).toEqual([
      { name: "interrupt_agent", args: {} },
      { name: "send_to_agent", args: { text: "Schreib Tests." } },
    ]);
  });

  test("a look-up goes back to the model, which says it in at most two sentences", async () => {
    const c = await channel(
      [
        // the first rule that matches the last message answers: the tool's result comes second
        { match: "wartet", tools: [{ name: "say", args: { text: "Der Login-Fix wartet. Alles grün. Noch was." } }] },
        { match: "Login-Fix", tools: [{ name: "session_status", args: { name: "Login-Fix" } }] },
      ],
      { session_status: "Login-Fix: wartet, Tests grün." },
    );
    expect(await c.request(respond(1, "Wie steht's beim Login-Fix?"))).toEqual({
      id: 1,
      result: "Der Login-Fix wartet. Alles grün.",
    });
    const second = c.requests()[1]?.messages as { role: string; content: string | null; tool_call_id?: string }[];
    expect(second.at(-2)?.role).toBe("assistant");
    expect(second.at(-1)).toEqual({ role: "tool", tool_call_id: "call_1", content: "Login-Fix: wartet, Tests grün." });
  });

  test("the whole answer is read as it is", async () => {
    const full = "Erstens das. Zweitens jenes. Drittens noch was.";
    const c = await channel([{ match: "ganz", tools: [{ name: "read_answer", args: { full: true } }] }], { read_answer: full });
    expect(await c.request(respond(1, "Lies die Antwort ganz vor."))).toEqual({ id: 1, result: full });
    expect(c.tools()).toEqual([{ name: "read_answer", args: { full: true } }]);
  });

  test("the model goes in circles: three rounds at most", async () => {
    const c = await channel([{ match: "", tools: [{ name: "get_status" }] }]);
    expect(await c.request(respond(1, "Wie weit?"))).toEqual({ id: 1, result: "" });
    expect(c.requests()).toHaveLength(3);
  });

  test("one question: the answer goes out 0-based", async () => {
    const c = await channel([
      { match: "zweite", tools: [{ name: "answer_question", args: { picks: [{ question: 1, option: 2 }] } }] },
      { match: "Tab", tools: [{ name: "answer_question", args: { picks: [{ question: 1, text: "Eigener Tab bitte" }] } }] },
    ]);
    const one = context({ status: "blocked", ask: ask.slice(0, 1) });
    expect(await c.request(respond(1, "Die zweite.", one))).toEqual({ id: 1, result: "" });
    expect(await c.request(respond(2, "Eigener Tab bitte.", one))).toEqual({ id: 2, result: "" });
    expect(c.tools()).toEqual([
      { name: "answer_question", args: { picks: [{ question: 0, option: 1 }] } },
      { name: "answer_question", args: { picks: [{ question: 0, option: 0 }] } },
    ]);
  });

  test("a wrong number goes back to the model; no open question is said", async () => {
    const c = await channel([
      { match: "fünfte", tools: [{ name: "answer_question", args: { picks: [{ question: 1, option: 5 }] } }] },
      { match: "keine Option 5", tools: [{ name: "say", args: { text: "Welche Option meinst du?" } }] },
    ]);
    const one = context({ status: "blocked", ask: ask.slice(0, 1) });
    expect(await c.request(respond(1, "Die fünfte.", one))).toEqual({ id: 1, result: "Welche Option meinst du?" });
    expect(await c.request(respond(2, "Die fünfte.", context()))).toEqual({
      id: 2,
      result: "Es gibt gerade keine offene Rückfrage.",
    });
    expect(c.tools()).toEqual([]);
  });

  test("several questions: held, read back, sent after a plain yes", async () => {
    const picks = [
      { question: 1, option: 2 },
      { question: 2, text: "wie empfohlen" },
    ];
    const c = await channel([{ match: "Bei der ersten", tools: [{ name: "answer_question", args: { picks } }] }]);
    const two = context({ status: "blocked", ask });
    expect(await c.request(respond(1, "Bei der ersten die zweite, bei der zweiten wie empfohlen.", two))).toEqual({
      id: 1,
      result: "Also: 1 – Im Menü, 2 – wie empfohlen. Passt?",
    });
    expect(c.tools()).toEqual([]);
    expect(await c.request(respond(2, "Ja, passt.", two))).toEqual({ id: 2, result: "" });
    expect(c.tools()).toEqual([
      { name: "answer_question", args: { picks: [{ question: 0, option: 1 }, { question: 1, option: 0 }] } },
    ]);
    // the yes needs no model
    expect(c.requests()).toHaveLength(1);
  });

  test("several questions: a correction is read back again, the same picks repeated are the yes", async () => {
    const first = [
      { question: 1, option: 1 },
      { question: 2, option: 1 },
    ];
    const corrected = [
      { question: 1, option: 3 },
      { question: 2, option: 1 },
    ];
    const c = await channel([
      { match: "Tab und Ja", tools: [{ name: "answer_question", args: { picks: first } }] },
      { match: "lieber", tools: [{ name: "answer_question", args: { picks: corrected } }] },
      { match: "so machen", tools: [{ name: "answer_question", args: { picks: corrected } }] },
    ]);
    const two = context({ status: "blocked", ask });
    expect((await c.request(respond(1, "Tab und Ja.", two))).result).toBe("Also: 1 – wie empfohlen, 2 – wie empfohlen. Passt?");
    expect((await c.request(respond(2, "Nein, bei eins lieber die Wischgeste.", two))).result).toBe(
      "Also: 1 – Wischgeste, 2 – wie empfohlen. Passt?",
    );
    const third = await c.request(respond(3, "Lass uns das so machen.", two));
    expect(third).toEqual({ id: 3, result: "" });
    expect(c.tools()).toEqual([
      { name: "answer_question", args: { picks: [{ question: 0, option: 2 }, { question: 1, option: 0 }] } },
    ]);
    const note = (c.requests()[2]?.messages as { content: string }[])[1]?.content;
    expect(note).toContain("Du hast zuletzt gefragt: „Also: 1 – Wischgeste, 2 – wie empfohlen. Passt?“");
  });

  test("narrate: the model's sentence, the template when it takes too long", async () => {
    const c = await channel(
      [
        { match: "Gerade: Editing ChatList", content: "Er baut gerade die Chatliste um." },
        { match: "Gerade: Running tests", delayMs: 500, content: "zu spät" },
      ],
      {},
      { narrateMs: 150 },
    );
    expect(await c.request({ id: 1, op: "narrate", step: { phase: "Build", intent: "Editing ChatList" }, lang: "de" })).toEqual({
      id: 1,
      result: "Er baut gerade die Chatliste um.",
    });
    const started = performance.now();
    expect(await c.request({ id: 2, op: "narrate", step: { intent: "Running tests" }, lang: "de" })).toEqual({
      id: 2,
      result: "Er Running tests.",
    });
    expect(performance.now() - started).toBeLessThan(450);
    expect(await c.request({ id: 3, op: "narrate", step: {}, lang: "en" })).toEqual({ id: 3, result: "" });
  });

  test("summarize: short is at most three sentences", async () => {
    const c = await channel([{ match: "Chatliste", content: "Eins. Zwei. Drei. Vier." }]);
    expect(await c.request({ id: 1, op: "summarize", answer: "Ich habe die Chatliste umgebaut.", length: "short", lang: "de" })).toEqual({
      id: 1,
      result: "Eins. Zwei. Drei.",
    });
    expect((c.requests()[0]?.messages as { content: string }[])[0]?.content).toContain("ein bis drei");
    expect(await c.request({ id: 2, op: "summarize", answer: " ", lang: "de" })).toEqual({ id: 2, error: "empty_text" });
  });

  test("cancel: nothing more for that id; a slow respond times out", async () => {
    const c = await channel([{ match: "langsam", delayMs: 400, tools: [{ name: "send_to_agent", args: { text: "x" } }] }], {}, {
      respondMs: 150,
    });
    c.brain.handle(JSON.stringify(respond(1, "langsam bitte")));
    c.brain.handle(JSON.stringify({ op: "cancel", id: 1 }));
    expect(await c.request(respond(2, "langsam"))).toEqual({ id: 2, error: "timeout" });
    // the fake gateway is a child process on the real clock: wait until its late answer for id 1 has come
    await Bun.sleep(400);
    expect(c.lines.filter((l) => l.id === 1)).toEqual([]);
    // the late model answer starts no tool
    expect(c.tools()).toEqual([]);
  });
});

describe("hollr gate brain", () => {
  /** The gate with a fake omp (the fake gateway) in a home of its own. */
  function gate(env: Record<string, string>) {
    const home = mkdtempSync(join(tmpdir(), "hollr-gate-"));
    mkdirSync(join(home, ".local", "bin"), { recursive: true });
    const omp = join(home, ".local", "bin", "omp");
    writeFileSync(omp, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}"\n`);
    chmodSync(omp, 0o755);
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "gate"], {
      env: { ...Bun.env, HOME: home, XDG_STATE_HOME: join(home, "state"), HOLLR_GATE_PATH: "1", SSH_ORIGINAL_COMMAND: "brain", ...env },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
    });
    const reader = child.stdout.getReader();
    let buffer = "";
    const next = async (): Promise<Line> => {
      for (;;) {
        const nl = buffer.indexOf("\n");
        if (nl >= 0) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          return JSON.parse(line);
        }
        const { value, done } = await reader.read();
        if (done) throw new Error("closed");
        buffer += new TextDecoder().decode(value);
      }
    };
    const send = (line: Line) => {
      child.stdin.write(`${JSON.stringify(line)}\n`);
      child.stdin.flush();
    };
    return { child, next, send, home };
  }

  test("ready, a tool round trip over stdin/stdout, exit when stdin closes", async () => {
    const rules: Rule[] = [{ match: "Archiv", tools: [{ name: "send_to_agent", args: { text: "Bau ein Archiv." } }] }];
    const g = gate({ FAKE_GATEWAY_RULES: JSON.stringify(rules) });
    try {
      expect(await g.next()).toEqual({ ready: true, model: "anthropic/claude-haiku-4-5" });
      g.send(respond(7, "Bau ein Archiv."));
      const tool = await g.next();
      expect(tool).toEqual({ ev: "tool", id: 7, call: 1, name: "send_to_agent", args: { text: "Bau ein Archiv." } });
      g.send({ op: "toolResult", call: 1, result: "ok" });
      expect(await g.next()).toEqual({ id: 7, result: "" });
      g.child.stdin.end();
      expect(await g.child.exited).toBe(0);
      const logged = readFileSync(join(g.home, "state", "hollr", "hollr.log"), "utf8");
      expect(logged).toContain("brain open anthropic/claude-haiku-4-5");
      expect(logged).toContain("brain close");
      // never what is said
      expect(logged).not.toContain("Archiv");
    } finally {
      rmSync(g.home, { recursive: true, force: true });
    }
  });

  test("a model omp is not logged in to: an error line, then exit", async () => {
    const g = gate({ FAKE_GATEWAY_MODELS: "openai/gpt-5-mini", HOLLR_VOICE_MODEL: "anthropic/claude-haiku-4-5" });
    try {
      expect(await g.next()).toEqual({ error: "no_model", model: "anthropic/claude-haiku-4-5" });
      expect(await g.child.exited).toBe(1);
    } finally {
      rmSync(g.home, { recursive: true, force: true });
    }
  });
});
