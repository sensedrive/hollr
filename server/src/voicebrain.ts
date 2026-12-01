/**
 * `hollr gate brain`: the model of the voice conversation (docs/live-local/SPEC.md §8.5), one channel per
 * conversation, JSON lines both ways. The model runs through `omp auth-gateway stdio` with omp's own logins; the
 * device runs the tools (they change its conversation: binding, interrupts, …) and answers each `{"ev":"tool"}`
 * with a `toolResult`.
 *
 * - Every model reply is a tool call (`tool_choice: required`): the model otherwise says "I'll pass it on"
 *   without doing it. `say` is the tool for speaking without acting; it never reaches the device.
 * - Actions (`send_to_agent`, `answer_question`, `interrupt_agent`) end the turn with a fixed sentence or nothing –
 *   the device's filler already acknowledged them, a second model round would only cost time.
 * - Look-ups go back to the model, which puts them into words (at most `ROUNDS` model calls per utterance).
 * - Answers to two or more questions are held and read back; they go out after a plain yes (SPEC §8.4).
 */
import { type ChatMessage, Gateway, type ToolCall } from "./gateway";
import { log } from "./log";
import { bin } from "./models";
import { capText } from "./summarize";
import {
  type BrainPick,
  type BrainQuestion,
  type BrainRequest,
  type BrainStep,
  confirmation,
  failed,
  isAffirmative,
  isBackchannel,
  type Lang,
  narratePrompt,
  optionFor,
  PHRASES,
  rules,
  spoken,
  stepTemplate,
  summarizePrompt,
  toLang,
  userPrompt,
} from "./voicetext";
import { wireJson } from "./wire";

export const DEFAULT_MODEL = "anthropic/claude-haiku-4-5";

/** SPEC §8.5 */
export interface Limits {
  respondMs: number;
  narrateMs: number;
  summarizeMs: number;
}
export const LIMITS: Limits = { respondMs: 8000, narrateMs: 1000, summarizeMs: 6000 };

/** model calls per utterance (call → result → answer); more means the model is going in circles */
const ROUNDS = 3;
/** a tool call carries the user's words, which can be long */
const REPLY_TOKENS = 400;
/** what summarize reads of an answer: its head and its end */
const SUMMARY_INPUT = 12_000;

const fn = (name: string, description: string, properties: object = {}, required: string[] = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

/** SPEC §8.3 (the same names and arguments on every platform) plus `say` and `stay_silent`, which stay on the server. */
export const TOOLS = [
  fn(
    "stay_silent",
    "Say nothing and do nothing: for reactions and thanks (\"okay\", \"great, thanks\", \"perfect\"), single words, cut-off sentence starts, word salad or your own echo. The right choice whenever nobody asked anything – never fill the silence with \"What's next?\".",
  ),
  fn(
    "say",
    "Say something to the user without changing anything: progress questions answered from the session state, a greeting, a short question back only when a sentence clearly wants something but it is unclear what. Never for questions about code, files, the server or facts: those go to omp. Nothing to say: stay_silent.",
    {
      text: {
        type: "string",
        description:
          'at most two short spoken sentences, in the conversation\'s language (the one of the system prompt). You and omp are one assistant: speak of the work in the first person ("ich"/"I", e.g. "Ich baue gerade die Liste um."), never of omp or an agent as someone else.',
      },
    },
    ["text"],
  ),
  fn(
    "send_to_agent",
    'Get work done by omp: tasks, corrections, and every question or look-up that needs the code, files, the server or knowledge (e.g. "Bau …", "Schreib Tests", "Nimm lieber …", "Was steht in der README?", "Liste die Dateien auf", "Add …", "What\'s in …?"). While omp works it steers the running work. Saying that you do it does nothing; only this tool reaches omp.',
    {
      text: {
        type: "string",
        description:
          "the complete request in plain words, in the user's language: their words, plus what it refers to from the conversation when they only say \"das\"/\"it\"",
      },
    },
    ["text"],
  ),
  fn(
    "answer_question",
    'Answer omp\'s open question (e.g. "die zweite", "wie empfohlen", "the third one"). Questions and options count from 1, as listed under the open question. Per question either the chosen option or, if the user answers in their own words, text.',
    {
      picks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            question: { type: "integer", description: "number of the question, from 1" },
            option: {
              type: "integer",
              description: 'number of the chosen option, from 1 (2 for "die zweite" or "the second")',
            },
            text: { type: "string", description: "the user's own answer, only when no option fits" },
          },
          required: ["question"],
        },
      },
    },
    ["picks"],
  ),
  fn(
    "interrupt_agent",
    'Stop omp\'s running work when the user tells omp to stop or cancel (e.g. "Brich ab", "Tell it to stop"). Never for a new chat or another session.',
  ),
  fn("get_status", "The current session's state as text, when the state below is not enough."),
  fn(
    "read_answer",
    "omp's last answer, for questions about what omp said or found.",
    { full: { type: "boolean", description: "true when the user wants all of it read out, false for a short answer" } },
    ["full"],
  ),
  fn(
    "switch_session",
    'Switch to another session by its name, only when the user asks to switch (e.g. "Wechsel zu …", "Geh zum …", "Switch to …"). A task that only mentions the topic of another session stays in this session (send_to_agent).',
    { name: { type: "string", description: "the session's name as the user said it" } },
    ["name"],
  ),
  fn(
    "new_chat",
    'Start a new chat with omp, optionally with a first task (e.g. "Neuer Chat: …"). The work in the current session goes on.',
    { prompt: { type: "string", description: "the first task in the user's words, if they gave one" } },
  ),
  fn(
    "session_status",
    'Look up how another session is doing, without switching (e.g. "Wie steht\'s beim Login-Fix?"). Call it whenever the user asks about another session: the session list only has title and status.',
    { name: { type: "string", description: "the session's name as the user said it" } },
    ["name"],
  ),
];

/** A device tool that failed: Hollr says so, the turn ends. */
class ToolFailed extends Error {}

/** Answers to several questions, read back and waiting for a yes. */
interface Held {
  ask: BrainQuestion[];
  picks: BrainPick[];
  sentence: string;
}

/** What came of one tool call. */
type Outcome =
  /** the turn ends with this sentence ("" = nothing to say) */
  | { end: string }
  /** the model gets this and goes on */
  | { result: string }
  /** `say`: the sentence unless another call of the same reply needs a further round */
  | { say: string };

type DeviceLine =
  | { op: "respond"; id: number; req: BrainRequest }
  | { op: "narrate"; id: number; step: BrainStep; lang?: string }
  | { op: "summarize"; id: number; answer: string; length?: string; lang?: string }
  | { op: "cancel"; id: number }
  | { op: "toolResult"; call: number; result?: string; error?: string }
  | { op?: undefined; id?: unknown };

/** abort reasons of a request: a cancelled one sends nothing more, a timed-out one its error */
const CANCELLED = new Error("cancelled");
const TIMEOUT = new Error("timeout");

/** The 1-based picks of the model checked against the open questions, 0-based for the device; an error string goes
 *  back to the model, which can try again. */
export function picksFor(args: Record<string, unknown>, ask: BrainQuestion[], lang: Lang): BrainPick[] | string {
  const de = lang === "de";
  const list = args.picks;
  if (!Array.isArray(list) || !list.length) return de ? "picks fehlt." : "picks is missing.";
  const out: BrainPick[] = [];
  for (const item of list) {
    const raw: Record<string, unknown> = item && typeof item === "object" ? item : {};
    // with a single question the number may be left out
    const n = typeof raw.question === "number" ? raw.question : ask.length === 1 ? 1 : undefined;
    if (n === undefined) return de ? "Welche Frage? question fehlt." : "Which question? question is missing.";
    const q = ask[n - 1];
    if (!q || n < 1) {
      return de
        ? `Frage ${n} gibt es nicht (1 bis ${ask.length}).`
        : `There is no question ${n} (1 to ${ask.length}).`;
    }
    const count = q.options?.length ?? 0;
    const text = typeof raw.text === "string" ? raw.text.trim() : "";
    // the model often says the option in words, as text instead of the number
    let option = typeof raw.option === "number" ? raw.option - 1 : text ? optionFor(text, q) : undefined;
    if (option !== undefined && (option < 0 || option >= count)) {
      if (typeof raw.option !== "number") option = undefined;
      else {
        return de
          ? `Frage ${n} hat keine Option ${raw.option} (1 bis ${count}).`
          : `Question ${n} has no option ${raw.option} (1 to ${count}).`;
      }
    }
    // next to an option, text is only the model restating it
    if (option !== undefined) out.push({ question: n - 1, option });
    else if (text) out.push({ question: n - 1, text });
    else return de ? `Frage ${n}: option oder text fehlt.` : `Question ${n}: option or text is missing.`;
  }
  return out;
}

/** A call another call of the same respond already does: `send_to_agent` beside `new_chat` with a task (the task
 *  would reach omp twice), `session_status` beside `switch_session` (switching says how it stands). */
export function redundant(call: ToolCall, calls: ToolCall[]): boolean {
  const has = (name: string, test: (args: Record<string, unknown>) => boolean = () => true) =>
    calls.some((other) => {
      if (other === call || other.function.name !== name) return false;
      try {
        return test(JSON.parse(other.function.arguments || "{}") ?? {});
      } catch {
        return false;
      }
    });
  switch (call.function.name) {
    case "send_to_agent":
      return has("new_chat", (args) => typeof args.prompt === "string" && args.prompt.trim() !== "");
    case "session_status":
      return has("switch_session");
    default:
      return false;
  }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export class BrainChannel {
  private held?: Held;
  private nextCall = 1;
  private calls = new Map<number, { resolve: (r: string) => void; reject: (e: Error) => void }>();
  private running = new Map<number, AbortController>();

  constructor(
    private gateway: Gateway,
    readonly model: string,
    private send: (line: object) => void,
    private limits: Limits = LIMITS,
  ) {}

  /** One line from the device. */
  handle(text: string) {
    let line: DeviceLine;
    try {
      line = JSON.parse(text);
    } catch {
      log("brain", "unreadable line");
      return;
    }
    switch (line.op) {
      case "toolResult": {
        const call = this.calls.get(line.call);
        this.calls.delete(line.call);
        if (line.error !== undefined) call?.reject(new ToolFailed(line.error));
        else call?.resolve(line.result ?? "");
        return;
      }
      case "cancel":
        this.running.get(line.id)?.abort(CANCELLED);
        return;
      case "respond":
        return this.run(line.id, this.limits.respondMs, (signal) => this.respond(line.id, line.req, signal));
      case "narrate":
        return this.run(line.id, this.limits.narrateMs, (signal) => this.narrate(line.step, toLang(line.lang), signal));
      case "summarize":
        return this.run(line.id, this.limits.summarizeMs, (signal) =>
          this.summarize(line.answer, line.length === "medium" ? "medium" : "short", toLang(line.lang), signal),
        );
      default: {
        const id = line.id;
        if (typeof id === "number") this.send({ id, error: "unknown_op" });
      }
    }
  }

  /** Ends everything in flight (the device is gone). */
  close() {
    for (const c of this.running.values()) c.abort(CANCELLED);
  }

  /** Runs one request under its time limit; a cancelled request sends nothing more. */
  private run(id: number, limitMs: number, work: (signal: AbortSignal) => Promise<string>) {
    const control = new AbortController();
    this.running.set(id, control);
    const timer = setTimeout(() => control.abort(TIMEOUT), limitMs);
    work(control.signal)
      .then(
        (result) => ({ id, result }),
        (err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          if (err !== TIMEOUT && err !== CANCELLED) log("brain", `request failed: ${message}`);
          return { id, error: message };
        },
      )
      .then((line) => {
        clearTimeout(timer);
        this.running.delete(id);
        if (control.signal.reason !== CANCELLED) this.send(line);
      });
  }

  /** A tool on the device; resolves with its result, rejects with ToolFailed. */
  private tool(id: number, name: string, args: object, signal: AbortSignal): Promise<string> {
    if (signal.aborted) return Promise.reject(signal.reason);
    const call = this.nextCall++;
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    this.calls.set(call, { resolve, reject });
    const abort = () => {
      this.calls.delete(call);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    this.send({ ev: "tool", id, call, name, args });
    return promise.finally(() => signal.removeEventListener("abort", abort));
  }

  private async respond(id: number, req: BrainRequest, signal: AbortSignal): Promise<string> {
    const lang = toLang(req.lang);
    const ask = req.context?.ask ?? [];
    const held = this.held && sameJson(this.held.ask, ask) ? this.held : undefined;
    this.held = undefined;
    if (held && isAffirmative(req.utterance)) {
      // the "ack_answer" filler already said okay
      return this.act(id, "answer_question", { picks: held.picks }, "", lang, signal);
    }
    // a reaction without an open question: an answer to it would only start Hollr talking to itself
    if (!ask.length && isBackchannel(req.utterance, lang)) return "";
    const messages: ChatMessage[] = [
      { role: "system", content: rules(lang) },
      { role: "user", content: userPrompt(req, held?.sentence) },
    ];
    const done: ToolCall[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      const reply = await this.gateway.chat(
        {
          model: this.model,
          messages,
          tools: TOOLS,
          tool_choice: "required",
          max_tokens: REPLY_TOKENS,
          temperature: 0,
        },
        signal,
      );
      const message = reply.choices[0]?.message;
      const calls = message?.tool_calls ?? [];
      if (!calls.length) return spoken(message?.content ?? "", 2);
      messages.push({ role: "assistant", content: message?.content ?? null, tool_calls: calls });
      let said: string | undefined;
      let further = false;
      const ends: string[] = [];
      for (const call of calls) {
        // also against earlier rounds: a send_to_agent after new_chat's result is the same task again
        if (redundant(call, [...done, ...calls])) {
          messages.push({ role: "tool", tool_call_id: call.id, content: "skipped: covered by another call" });
          continue;
        }
        done.push(call);
        const outcome = await this.route(id, call, req, held, lang, signal);
        if ("end" in outcome) ends.push(outcome.end);
        else if ("say" in outcome) said = outcome.say;
        else further = true;
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: "result" in outcome ? outcome.result : "ok",
        });
      }
      if (ends.length) return ends.filter(Boolean).join(" ");
      if (!further) return spoken(said ?? "", 2);
    }
    return "";
  }

  /** Runs one of the model's tool calls. */
  private async route(
    id: number,
    call: ToolCall,
    req: BrainRequest,
    held: Held | undefined,
    lang: Lang,
    signal: AbortSignal,
  ): Promise<Outcome> {
    const name = call.function.name;
    // what the model decided, for `hollr logs` (the words stay on the device's log)
    log("brain", `respond ${id}: ${name}`);
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(call.function.arguments || "{}") ?? {};
    } catch {}
    const str = (key: string) => (typeof args[key] === "string" ? (args[key] as string).trim() : "");
    switch (name) {
      case "stay_silent":
        return { end: "" };
      case "say":
        return { say: str("text") };
      case "send_to_agent":
        // the "ack_task" filler already said it goes to omp
        if (!str("text")) return { result: "text is missing." };
        return { end: await this.act(id, name, { text: str("text") }, "", lang, signal) };
      case "interrupt_agent":
        return { end: await this.act(id, name, {}, PHRASES.stoppedOmp[lang], lang, signal) };
      case "answer_question": {
        const ask = req.context?.ask ?? [];
        if (!ask.length) return { end: PHRASES.noOpenQuestion[lang] };
        const picks = picksFor(args, ask, lang);
        if (typeof picks === "string") return { result: picks };
        if (ask.length > 1 && !sameJson(picks, held?.picks)) {
          const sentence = confirmation(picks, ask, lang);
          this.held = { ask, picks, sentence };
          return { end: sentence };
        }
        // the "ack_answer" filler already said okay
        return { end: await this.act(id, name, { picks }, "", lang, signal) };
      }
      case "read_answer": {
        const full = args.full === true;
        const text = await this.lookUp(id, name, { full }, lang, signal);
        // the whole answer was asked for: read as it is, not put into two sentences
        return full || text.failed ? { end: text.result } : { result: text.result };
      }
      case "get_status":
      case "switch_session":
      case "session_status":
      case "new_chat": {
        const toolArgs =
          name === "get_status" ? {} : name === "new_chat" ? (str("prompt") ? { prompt: str("prompt") } : {}) : { name: str("name") };
        const text = await this.lookUp(id, name, toolArgs, lang, signal);
        return text.failed ? { end: text.result } : { result: text.result };
      }
      default:
        return { result: lang === "de" ? `Unbekanntes Werkzeug ${name}.` : `Unknown tool ${name}.` };
    }
  }

  /** An action on the device; Hollr then says `closing`, or what went wrong. */
  private async act(id: number, name: string, args: object, closing: string, lang: Lang, signal: AbortSignal) {
    try {
      await this.tool(id, name, args, signal);
      return closing;
    } catch (err) {
      if (!(err instanceof ToolFailed)) throw err;
      return failed(lang, err.message);
    }
  }

  /** A look-up on the device; its text goes back to the model, a failure is said as it is. */
  private async lookUp(id: number, name: string, args: object, lang: Lang, signal: AbortSignal) {
    try {
      return { result: await this.tool(id, name, args, signal), failed: false };
    } catch (err) {
      if (!(err instanceof ToolFailed)) throw err;
      return { result: failed(lang, err.message), failed: true };
    }
  }

  /** One sentence for a new step; the template when the model is too slow or fails: the caller's time limit aborts
   *  the model call, so the template goes out as the result, not as a timeout error. */
  private async narrate(step: BrainStep, lang: Lang, signal: AbortSignal): Promise<string> {
    const template = stepTemplate(step ?? {}, lang);
    if (!template) return "";
    const prompt = narratePrompt(step, lang);
    try {
      const reply = await this.gateway.chat(
        {
          model: this.model,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          max_tokens: 60,
          temperature: 0,
        },
        signal,
      );
      return spoken(reply.choices[0]?.message.content ?? "", 1) || template;
    } catch {
      return template;
    }
  }

  private async summarize(answer: string, length: "short" | "medium", lang: Lang, signal: AbortSignal) {
    const text = (answer ?? "").trim();
    if (!text) throw new Error("empty_text");
    const reply = await this.gateway.chat(
      {
        model: this.model,
        messages: [
          { role: "system", content: summarizePrompt(length, lang) },
          { role: "user", content: capText(text, SUMMARY_INPUT) },
        ],
        max_tokens: length === "short" ? 300 : 600,
        temperature: 0,
      },
      signal,
    );
    return spoken(reply.choices[0]?.message.content ?? "", length === "short" ? 3 : 6);
  }
}

/** The gate command: opens the gateway, checks the model, then serves the device until stdin closes. */
export async function runBrain(): Promise<number> {
  const out = (line: object) => {
    try {
      process.stdout.write(`${wireJson(line)}\n`);
    } catch {
      process.exit(0);
    }
  };
  const model = Bun.env.HOLLR_VOICE_MODEL || DEFAULT_MODEL;
  // installed CLIs (the gate has already put the installers' folders on PATH)
  const omp = Bun.which(bin("omp"));
  if (!omp) {
    log("brain", "no omp");
    out({ error: "no_omp" });
    return 1;
  }
  const started = performance.now();
  let gateway: Gateway;
  try {
    gateway = await Gateway.start([omp, "auth-gateway", "stdio"]);
    const models = await gateway.models();
    if (!models.includes(model)) {
      gateway.close();
      const error = models.length ? "no_model" : "not_logged_in";
      log("brain", `${error} ${model}`);
      out({ error, model });
      return 1;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("brain", `gateway failed: ${message}`);
    out({ error: message });
    return 1;
  }
  log("brain", `open ${model} ready in ${Math.round(performance.now() - started)} ms`);
  const channel = new BrainChannel(gateway, model, out);
  out({ ready: true, model });

  const input = (async () => {
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of Bun.stdin.stream()) {
      buffer += decoder.decode(chunk, { stream: true });
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) channel.handle(line);
      }
    }
    return undefined;
  })();
  const gone = await Promise.race([input, gateway.exited]);
  channel.close();
  gateway.close();
  if (gone !== undefined) {
    log("brain", `gateway exited: ${gone}`);
    out({ error: "gateway_exited" });
    return 1;
  }
  log("brain", "close");
  return 0;
}
