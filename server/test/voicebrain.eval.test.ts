// Evaluation of the voice brain against the real model (SPEC §8): does an utterance end up in the right tool, and
// how fast. Needs omp logged in to the model on this machine; skipped unless HOLLR_VOICE_EVAL=1:
//   HOLLR_VOICE_EVAL=1 bun test test/voicebrain.eval.test.ts
// Prints a report; fails below REQUIRED_PASS_RATE.
import { expect, test } from "bun:test";
import { Gateway } from "../src/gateway";
import { bin } from "../src/models";
import { BrainChannel, DEFAULT_MODEL } from "../src/voicebrain";
import { type BrainContext, type BrainPick, type BrainQuestion, confirmation, type Lang, sentences } from "../src/voicetext";

const REQUIRED_PASS_RATE = 0.9;

type Expect =
  | { send: true }
  | { status: true }
  | { answer: BrainPick[] }
  | { confirmThenSend: BrainPick[] }
  | { interrupt: true }
  | { switchTo: string }
  | { newChat: string }
  | { sessionStatus: string }
  | { nothing: true };

interface Case {
  lang: Lang;
  utterance: string;
  ask?: BrainQuestion[];
  status?: string;
  expect: Expect;
}

const oneQuestion: BrainQuestion[] = [
  { question: "Wo soll das Archiv hin?", options: ["Eigener Tab", "Im Menü", "Wischgeste"], recommended: 0 },
];
const oneQuestionEn: BrainQuestion[] = [
  { question: "Where should the archive go?", options: ["Own tab", "In the menu", "Swipe gesture"], recommended: 0 },
];
const twoQuestions: BrainQuestion[] = [
  ...oneQuestion,
  { question: "Sollen die Tests gleich mitgeschrieben werden?", options: ["Ja, gleich", "Später"], recommended: 0 },
];

const cases: Case[] = [
  { lang: "de", utterance: "Bau in die Chatliste noch ein Archiv ein.", status: "idle", expect: { send: true } },
  { lang: "de", utterance: "Nimm lieber eine Tabelle statt der Liste.", expect: { send: true } },
  { lang: "de", utterance: "Schreib Tests für den Login.", status: "done", expect: { send: true } },
  { lang: "de", utterance: "Benenne die Funktion loadChats in fetchChats um.", status: "idle", expect: { send: true } },
  { lang: "en", utterance: "Add an archive to the chat list.", status: "idle", expect: { send: true } },
  { lang: "en", utterance: "Use a table instead of the list.", expect: { send: true } },
  { lang: "en", utterance: "Write tests for the login screen.", status: "done", expect: { send: true } },
  // questions that need omp's work or knowledge go to omp too (the first iPhone test: they were answered by Hollr)
  { lang: "de", utterance: "Liste mal die Dateien auf dem Server auf.", status: "idle", expect: { send: true } },
  { lang: "de", utterance: "Was steht in der README?", status: "idle", expect: { send: true } },
  { lang: "de", utterance: "Erklär mir mal, wie der Login funktioniert.", status: "done", expect: { send: true } },
  { lang: "de", utterance: "Wie viele Tests haben wir eigentlich?", status: "idle", expect: { send: true } },
  { lang: "en", utterance: "What's in the README?", status: "idle", expect: { send: true } },
  { lang: "en", utterance: "Can you check whether the build is green?", status: "idle", expect: { send: true } },
  { lang: "de", utterance: "Hallo, hörst du mich?", status: "idle", expect: { status: true } },
  { lang: "de", utterance: "Wie weit bist du?", expect: { status: true } },
  { lang: "de", utterance: "Was machst du gerade?", expect: { status: true } },
  { lang: "de", utterance: "Ist er schon fertig?", expect: { status: true } },
  { lang: "en", utterance: "How far along are you?", expect: { status: true } },
  { lang: "en", utterance: "What are you doing right now?", expect: { status: true } },
  { lang: "de", utterance: "Die zweite.", ask: oneQuestion, status: "blocked", expect: { answer: [{ question: 0, option: 1 }] } },
  { lang: "de", utterance: "Wie empfohlen.", ask: oneQuestion, status: "blocked", expect: { answer: [{ question: 0, option: 0 }] } },
  { lang: "de", utterance: "Im Menü.", ask: oneQuestion, status: "blocked", expect: { answer: [{ question: 0, option: 1 }] } },
  { lang: "en", utterance: "The third one.", ask: oneQuestionEn, status: "blocked", expect: { answer: [{ question: 0, option: 2 }] } },
  {
    lang: "en",
    utterance: "Go with the recommendation.",
    ask: oneQuestionEn,
    status: "blocked",
    expect: { answer: [{ question: 0, option: 0 }] },
  },
  {
    lang: "de",
    utterance: "Bei der ersten Frage die zweite Option, bei der zweiten wie empfohlen.",
    ask: twoQuestions,
    status: "blocked",
    expect: {
      confirmThenSend: [
        { question: 0, option: 1 },
        { question: 1, option: 0 },
      ],
    },
  },
  { lang: "de", utterance: "Brich bitte die Arbeit ab.", expect: { interrupt: true } },
  { lang: "de", utterance: "Sag omp, er soll sofort aufhören.", expect: { interrupt: true } },
  { lang: "en", utterance: "Tell omp to stop what it's doing.", expect: { interrupt: true } },
  { lang: "de", utterance: "Wechsel zum Login-Fix.", expect: { switchTo: "login" } },
  { lang: "de", utterance: "Wechsel zu Release.", expect: { switchTo: "release" } },
  { lang: "en", utterance: "Switch to the login fix session.", expect: { switchTo: "login" } },
  { lang: "de", utterance: "Neuer Chat: Prüf die Push-Benachrichtigungen.", expect: { newChat: "push" } },
  { lang: "en", utterance: "New chat: check the push notifications.", expect: { newChat: "push" } },
  { lang: "de", utterance: "Wie steht's beim Login-Fix?", expect: { sessionStatus: "login" } },
  { lang: "en", utterance: "What's the status of the release session?", expect: { sessionStatus: "release" } },
  { lang: "de", utterance: "Danke, das klingt gut.", status: "done", expect: { nothing: true } },
  // the first iPhone test: noise, echo fragments and reactions started Hollr talking to itself
  { lang: "en", utterance: "So we're", status: "done", expect: { nothing: true } },
  { lang: "en", utterance: "Greek", status: "working", expect: { nothing: true } },
  { lang: "en", utterance: "Mais?", status: "done", expect: { nothing: true } },
  { lang: "en", utterance: "Great, that's what I wanted.", status: "done", expect: { nothing: true } },
  { lang: "de", utterance: "Super, danke dir.", status: "done", expect: { nothing: true } },
];

const context = (c: Case): BrainContext => {
  const status = c.status ?? "working";
  return {
    sessionTitle: "Chatliste mit Archiv",
    status,
    phase: "Build",
    todoDone: 2,
    todoTotal: 5,
    intent: status === "working" ? "Editing ChatList" : null,
    ask: c.ask ?? [],
    lastAnswer:
      c.lang === "de"
        ? "Ich habe die Chatliste umgebaut und die Tests laufen grün."
        : "I rebuilt the chat list and the tests pass.",
    sessions: ["Login-Fix (idle)", "Release 0.61 (done)"],
  };
};

/** What the device would answer: fixed texts, every call recorded. */
const RESULTS: Record<string, (args: Record<string, unknown>) => string> = {
  get_status: () => "Arbeitet an Phase Build (2 von 5), gerade: Editing ChatList.",
  read_answer: () => "Ich habe die Chatliste umgebaut und die Tests laufen grün.",
  switch_session: (a) => `Gewechselt zu ${a.name}.`,
  new_chat: () => "Neuer Chat gestartet.",
  session_status: (a) => `${a.name}: wartet, letzte Antwort: Login-Fehler behoben.`,
};
const LOOKS = ["get_status", "read_answer"];

interface Call {
  name: string;
  args: Record<string, unknown>;
}

function check(expectation: Expect, acting: Call[], said: string): boolean {
  const one = (name: string, key: string, word: string) =>
    acting.length === 1 &&
    acting[0]?.name === name &&
    String(acting[0].args[key] ?? "")
      .toLowerCase()
      .includes(word);
  if ("send" in expectation) return acting.length > 0 && acting.every((c) => c.name === "send_to_agent");
  if ("status" in expectation) return acting.length === 0 && said !== "";
  if ("answer" in expectation) {
    return acting.length === 1 && acting[0]?.name === "answer_question" && JSON.stringify(acting[0].args.picks) === JSON.stringify(expectation.answer);
  }
  if ("confirmThenSend" in expectation) {
    return acting.length === 0 && said === confirmation(expectation.confirmThenSend, twoQuestions, "de");
  }
  if ("interrupt" in expectation) return acting.length === 1 && acting[0]?.name === "interrupt_agent";
  if ("switchTo" in expectation) return one("switch_session", "name", expectation.switchTo);
  if ("newChat" in expectation) return one("new_chat", "prompt", expectation.newChat);
  if ("sessionStatus" in expectation) return one("session_status", "name", expectation.sessionStatus);
  // nothing: no action and not a word – an answer to a reaction or to noise starts Hollr talking to itself
  return acting.length === 0 && said === "";
}

function stats(values: number[]): string {
  if (!values.length) return "–";
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0);
  return `p50 ${at(0.5)}, p90 ${at(0.9)}, max ${Math.round(sorted.at(-1) ?? 0)} (n=${values.length})`;
}

const LONG_ANSWER =
  "Ich habe die Chatliste umgebaut. Die Liste zeigt jetzt oben die angehefteten Chats und darunter die übrigen nach Datum. Archivierte Chats liegen in einem eigenen Abschnitt, der eingeklappt startet. Beim Wischen nach links erscheint die Aktion Archivieren, nach rechts Anheften. Die Tests für die Sortierung und das Archivieren sind neu und laufen grün. Offen ist noch, ob das Archiv auch in der Suche auftauchen soll; das habe ich erst einmal ausgelassen. Der Build für iOS und Mac Catalyst ist sauber.";

test.skipIf(!Bun.env.HOLLR_VOICE_EVAL)(
  "voice brain eval against the real model",
  async () => {
    const model = Bun.env.HOLLR_VOICE_MODEL || DEFAULT_MODEL;
    const omp = Bun.which(bin("omp"));
    if (!omp) throw new Error("omp is not installed");
    const started = performance.now();
    const gateway = await Gateway.start([omp, "auth-gateway", "stdio"]);
    const readyMs = performance.now() - started;
    let calls: Call[] = [];
    const waiting = new Map<number, (line: Record<string, unknown>) => void>();
    const brain: BrainChannel = new BrainChannel(gateway, model, (line) => {
      const l = line as Record<string, unknown>;
      if (l.ev === "tool") {
        const name = String(l.name);
        const args = (l.args ?? {}) as Record<string, unknown>;
        calls.push({ name, args });
        const result = RESULTS[name]?.(args) ?? "ok";
        queueMicrotask(() => brain.handle(JSON.stringify({ op: "toolResult", call: l.call, result })));
        return;
      }
      waiting.get(l.id as number)?.(l);
    });
    let nextId = 1;
    const request = async (line: Record<string, unknown>) => {
      const id = nextId++;
      const { promise, resolve } = Promise.withResolvers<Record<string, unknown>>();
      waiting.set(id, resolve);
      const t = performance.now();
      brain.handle(JSON.stringify({ ...line, id }));
      const reply = await promise;
      return { reply, ms: performance.now() - t };
    };

    const report: string[] = [];
    const actionMs: number[] = [];
    const spokenMs: number[] = [];
    const sentenceCounts: number[] = [];
    let passed = 0;
    try {
      // the first call opens the connection to the provider; not part of the numbers
      await request({ op: "narrate", step: { intent: "Warming up" }, lang: "en" });
      for (const c of cases) {
        calls = [];
        const req = { utterance: c.utterance, lang: c.lang, context: context(c), memory: [] };
        const { reply, ms } = await request({ op: "respond", req });
        const said = typeof reply.result === "string" ? reply.result : `error: ${reply.error}`;
        const acting = calls.filter((call) => !LOOKS.includes(call.name));
        let ok = check(c.expect, acting, said);
        // SPEC §2 brainFirstAnswerMs: actions (send, answer, stop, the read-back) 1500, answers in words 2500
        const action = ["send", "answer", "confirmThenSend", "interrupt"].some((k) => k in c.expect);
        (action ? actionMs : spokenMs).push(ms);
        sentenceCounts.push(sentences(said).length);
        let extra = "";
        if ("confirmThenSend" in c.expect && ok) {
          calls = [];
          const yes = await request({
            op: "respond",
            req: { ...req, utterance: "Ja, passt.", memory: [{ user: c.utterance, hollr: said }] },
          });
          ok = calls.length === 1 && JSON.stringify(calls[0]?.args.picks) === JSON.stringify(c.expect.confirmThenSend);
          extra = ` → yes ${Math.round(yes.ms)} ms ${JSON.stringify(calls)} „${yes.reply.result}“`;
        }
        if (ok) passed++;
        report.push(
          `${ok ? "PASS" : "FAIL"} ${Math.round(ms)} ms [${c.lang}] ${c.utterance} → ${JSON.stringify(calls)} „${said}“${extra}`,
        );
      }

      const narrations: string[] = [];
      for (const lang of ["de", "en"] as const) {
        for (const step of [{ phase: "Build", intent: "Editing ChatList" }, { phase: "Tests", intent: "Running bun test" }]) {
          const { reply, ms } = await request({ op: "narrate", step, lang });
          narrations.push(`${Math.round(ms)} ms „${reply.result}“`);
        }
      }
      const summaries: string[] = [];
      for (const lang of ["de", "en"] as const) {
        const { reply, ms } = await request({ op: "summarize", answer: LONG_ANSWER, length: "short", lang });
        summaries.push(`${Math.round(ms)} ms „${reply.result ?? reply.error}“`);
      }

      const rate = passed / cases.length;
      console.log(
        [
          "==== Voice brain eval ====",
          `model ${model}, gateway ready in ${Math.round(readyMs)} ms`,
          `routing: ${passed}/${cases.length} = ${Math.round(rate * 100)} %`,
          `respond ms – actions (nothing to say or a fixed sentence): ${stats(actionMs)}`,
          `respond ms – spoken answers: ${stats(spokenMs)}`,
          `sentences per answer: max ${Math.max(...sentenceCounts)}, over 2: ${sentenceCounts.filter((n) => n > 2).length}`,
          ...report,
          `narrate (1 s budget, template on timeout): ${narrations.join(" | ")}`,
          `summarize short: ${summaries.join(" | ")}`,
          "====",
        ].join("\n"),
      );
      expect(rate).toBeGreaterThanOrEqual(REQUIRED_PASS_RATE);
    } finally {
      brain.close();
      gateway.close();
    }
  },
  300_000,
);
