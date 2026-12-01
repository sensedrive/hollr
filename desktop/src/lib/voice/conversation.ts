// The local voice conversation (docs/live-local/SPEC.md §1): the states between the user, Hollr and omp, driven by
// the Rust `voice` events (listening, speech, the model's tool calls) and the omp session's follow stream. Plain
// TypeScript with its outside world injected – the Rust commands (`Backend`), the omp session (`Session`) and the
// clock – so conversation.test.ts runs it with fakes; voice.svelte.ts wires the real ones and the UI.
import type { AskPick, Timeline } from "../api";
import { pendingAsk } from "../agent";
import { allFillers, fastIntent, normalize, fillerGroup, pickFiller, type FastIntent, type FillerGroup, type VoiceLang } from "./rules";
import { Narration, type Step } from "./narration";
import {
  askSpeech, brainContext, heardPart, LAST_ANSWER_LIMIT, lastAnswer, lastUserId, matchSession, ompStatus, questionsOf, spoken, statusText,
  stepOf, stepTemplate, turnAnswer, type BrainContext, type Candidate,
} from "./context";

/** SPEC §1; `interrupted` lasts until the cut-off speech is reported */
export type ConvState = "idle" | "listening" | "acknowledging" | "waiting" | "speaking" | "interrupted" | "ending";

/** the Rust `voice` events (session.rs) */
export type VoiceEvent =
  | { t: "speechStarted" }
  | { t: "speechEnded" }
  | { t: "partial"; text: string }
  | { t: "wordsConfirmed"; text: string }
  | { t: "turnEnded"; text: string; lang: VoiceLang }
  | { t: "levels"; input: number; output: number }
  | { t: "spoken"; id: number; phase: "started" | "finished" | "interrupted" | "failed"; spokenChars?: number; totalChars?: number; error?: string }
  | { t: "tool"; call: number; name: string; args: Record<string, unknown> }
  | { t: "brain"; state: "loading" | "ready" | "failed"; error?: string };

export interface BrainTurn {
  user: string;
  /** what Hollr said and the user heard – cut where a barge-in stopped it */
  hollr: string;
}

export interface BrainRequest {
  utterance: string;
  lang: VoiceLang;
  context: BrainContext;
  memory: BrainTurn[];
}

export type SummaryLength = "short" | "medium";

/** The Rust side of one conversation (voice_* commands). */
export interface Backend {
  speak(id: number, text: string, lang: VoiceLang): Promise<void>;
  playFiller(id: number, key: string, text: string, lang: VoiceLang): Promise<void>;
  renderFillers(items: { key: string; text: string; lang: VoiceLang }[]): Promise<number>;
  stopSpeaking(): Promise<unknown>;
  mute(on: boolean): Promise<void>;
  respond(req: BrainRequest): Promise<string>;
  toolResult(call: number, result: string | null, error: string | null): Promise<void>;
  narrate(step: Step, lang: VoiceLang): Promise<string | null>;
  summarize(answer: string, length: SummaryLength, lang: VoiceLang): Promise<string>;
  stop(): Promise<void>;
}

/** A session the conversation is bound to. */
export interface Bound {
  server: string;
  pane: string;
  title: string;
}

/** The omp side (gate calls, the follow stream, the session list). */
export interface Session {
  prompt(server: string, pane: string, text: string): Promise<unknown>;
  answer(server: string, pane: string, ask: string, picks: AskPick[]): Promise<unknown>;
  keys(server: string, pane: string, keys: string[]): Promise<unknown>;
  /** the pane's timeline as it changes, until the returned stop */
  follow(server: string, pane: string, onTimeline: (tl: Timeline) => void): () => void;
  /** open sessions and chats of `server` a name can mean (switch_session, session_status) */
  candidates(server: string): Promise<Candidate[]>;
  /** an open one as is, a past chat resumed */
  open(candidate: Candidate): Promise<Bound>;
  /** a new chat, its first prompt sent once omp is up */
  newChat(server: string, prompt: string | undefined, lang: VoiceLang): Promise<Bound>;
  /** another session's state as a sentence (session_status) */
  status(candidate: Candidate, lang: VoiceLang): Promise<string>;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Options {
  /** Settings › Live › Zwischenstände */
  narration: boolean;
  /** Settings › Live › Zusammenfassung */
  summary: SummaryLength;
  /** Settings › Live › Füllsätze (only the ack_* groups go, SPEC §5) */
  fillers: boolean;
  /** the language to expect until the first utterance says (the app's) */
  lang: VoiceLang;
}

/** SPEC §12: a line of the conversation in the chat, kept on this computer only */
export interface Entry {
  who: "user" | "hollr";
  text: string;
  at: number;
  /** a barge-in cut it here */
  cut?: boolean;
}

export type EndReason = "user" | "goodbye" | "auto";

export interface Hooks {
  /** something shown changed */
  change(): void;
  entry(server: string, pane: string, entry: Entry): void;
  ended(reason: EndReason): void;
  /** a line for the app's diagnostics log (SPEC §8.4: what was heard, the model's tools, the summaries) */
  log(line: string): void;
}

/** SPEC §8.2 */
export const MEMORY_TURNS = 8;
/** SPEC §6.1: the model's progress sentence or the template */
export const NARRATE_LIMIT_MS = 1000;
/** SPEC §2 autoEndIdleMs */
export const AUTO_END_MS = 300_000;
const TICK_MS = 1000;
/** the goodbye is said, then the call ends – at the latest after this */
const GOODBYE_LIMIT_MS = 6000;
/** after send_to_agent omp counts as working until its stream says so (or this passes) */
const EXPECT_WORK_MS = 10_000;
/** SPEC §8.4: an answer up to this long is read as it is, a longer one summarised */
export const SAY_AS_IS = 600;
/** the longest tool argument text in the log */
const LOG_ARGS = 120;

type Kind = "filler" | "answer" | "narration" | "summary" | "ask" | "details" | "notice" | "goodbye";

interface Output {
  text: string;
  kind: Kind;
  /** the round whose answer this is: it gets what was heard */
  turn?: BrainTurn;
  started: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const SAY: Record<VoiceLang, Record<"cancelled" | "noAnswer" | "sent" | "answered" | "noQuestion" | "noText" | "noPick" | "ended" | "ompDone", string>> = {
  de: {
    noText: "Kein Text.",
    noPick: "Keine Antwort gewählt.",
    ended: "Das Gespräch ist beendet.",
    cancelled: "Okay, abgebrochen.",
    noAnswer: "Ich habe noch keine Antwort.",
    sent: "Gesendet.",
    answered: "Beantwortet.",
    noQuestion: "Ich frage gerade nichts.",
    ompDone: "Fertig.",
  },
  en: {
    noText: "No text.",
    noPick: "No answer chosen.",
    ended: "The conversation has ended.",
    cancelled: "Okay, cancelled.",
    noAnswer: "I don't have an answer yet.",
    sent: "Sent.",
    answered: "Answered.",
    noQuestion: "I'm not asking anything right now.",
    ompDone: "Done.",
  },
};

/** answer_question's picks (0-based, Rust converts) → one AskPick per question of the open ask */
export function askPicks(raw: unknown, questions: number, lang: VoiceLang): AskPick[] {
  const picks: AskPick[] = Array.from({ length: questions }, () => ({}));
  for (const p of Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []) {
    const q = Number(p?.question ?? 0);
    if (!Number.isInteger(q) || q < 0 || q >= questions)
      throw new Error(lang === "de" ? `Frage ${q + 1} gibt es nicht.` : `There is no question ${q + 1}.`);
    if (typeof p.option === "number") (picks[q].options ??= []).push(p.option);
    if (typeof p.text === "string" && p.text.trim()) picks[q].text = p.text.trim();
  }
  if (picks.every((p) => !p.options && !p.text)) throw new Error(SAY[lang].noPick);
  return picks;
}

/** speech this soon after Hollr fell silent may still be its echo (as Rust's ECHO_AFTER, iOS EchoGuard.window) */
export const ECHO_WINDOW_MS = 500;

const wordCount = (text: string) => normalize(text).split(" ").filter(Boolean).length;

export class Conversation {
  state: ConvState = "idle";
  muted = false;
  server = "";
  pane = "";
  title = "";
  /** the utterance so far (partial transcription) */
  partial = "";
  levels = { input: 0, output: 0 };
  /** the server's model channel: opens in ~2 s with the conversation, again after it was lost */
  brain: "" | "loading" | "ready" | "failed" = "";
  error = "";

  private tl: Timeline | null = null;
  private memory: BrainTurn[] = [];
  private lang: VoiceLang;
  private nextId = 1;
  private outputs = new Map<number, Output>();
  /** bumped by each utterance (and stop): an older answer still on its way is void */
  private round = 0;
  /** the model works on an utterance */
  private thinking = false;
  private narration: Narration;
  private lastFiller = new Map<string, number>();
  private rendered = new Set<VoiceLang>();
  /** the question read out last */
  private askId: string | undefined;
  private working = false;
  private expectUntil = 0;
  /** the bound session's first timeline came */
  private seen = false;
  private userSpeaking = false;
  /** when Hollr's voice last fell silent (0: not yet) – a single word right after may be its own echo */
  private voiceEndedAt = 0;
  /** the utterance has confirmed words: Rust confirms once, later partials are checked for a barge-in too */
  private confirmed = false;
  /** last sign of life: speech, omp working */
  private activeAt = 0;
  private sessions: Candidate[] = [];
  private unfollow: (() => void) | undefined;
  private ticker: unknown;
  private goodbyeTimer: unknown;
  private endReason: EndReason = "user";
  /** the user stopped omp ("brich ab", interrupt_agent): the work's end brings no summary */
  private stoppedAgent = false;
  /** SPEC §8.4: a prompt went to omp from here – the id of the last user item before it (undefined: none yet), and
   *  whether the timeline ran since: a turn without text is over only then */
  private awaiting: { after: string | undefined; ran: boolean } | null = null;
  /** the turn (its user item id) whose answer was said – each is said once */
  private summarizedTurn: string | undefined;
  private narrateTimer: unknown;

  constructor(
    private backend: Backend,
    private session: Session,
    private clock: Clock,
    private options: Options,
    private hooks: Hooks,
  ) {
    this.lang = options.lang;
    this.narration = new Narration(options.narration);
  }

  /** The Rust session runs: bind the omp session, render the fillers, start the clock. */
  start(bound: Bound) {
    this.state = "listening";
    this.activeAt = this.clock.now();
    this.ensureFillers(this.lang);
    this.bind(bound);
    this.tick();
    this.hooks.change();
  }

  get active() {
    return this.state !== "idle";
  }

  // ------------------------------------------------------------ events

  handle(ev: VoiceEvent) {
    if (this.state === "idle") return;
    if (this.state === "ending" && ev.t !== "spoken") return;
    switch (ev.t) {
      case "speechStarted":
        this.userSpeaking = this.narration.userSpeaking = true;
        this.activeAt = this.clock.now();
        break;
      case "speechEnded":
        this.userSpeaking = this.narration.userSpeaking = false;
        break;
      case "partial":
        this.partial = ev.text;
        if (this.confirmed) this.bargeIn(ev.text);
        break;
      case "wordsConfirmed":
        this.partial = ev.text;
        this.confirmed = true;
        this.bargeIn(ev.text);
        break;
      case "turnEnded":
        this.turn(ev.text, ev.lang);
        break;
      case "levels":
        this.levels = { input: ev.input, output: ev.output };
        break;
      case "spoken":
        this.spoken(ev);
        break;
      case "tool":
        void this.tool(ev.call, ev.name, ev.args ?? {});
        break;
      case "brain":
        this.brain = ev.state;
        if (ev.state === "failed") this.error = ev.error ?? "";
        break;
    }
    this.settle();
    this.hooks.change();
  }

  /** SPEC §7: words while Hollr speaks or thinks – it stops, the new utterance is handled as usual. Only a fast
   *  intent other than a backchannel ("Stopp") or 2+ words do that: a single word may be Hollr's own echo, "alles
   *  klar" is no interruption. */
  private bargeIn(text: string) {
    if (this.state !== "speaking" && this.state !== "acknowledging") return;
    const intent = fastIntent(text, this.lang);
    if (intent === "backchannel" || (intent === "none" && wordCount(text) < 2)) return;
    this.state = "interrupted";
    this.round++;
    this.thinking = false;
    // Rust only ducks: whether words are a barge-in is decided here
    if (this.outputs.size) void this.silence();
  }

  private turn(text: string, lang: VoiceLang) {
    this.userSpeaking = this.narration.userSpeaking = false;
    this.partial = "";
    this.confirmed = false;
    this.activeAt = this.clock.now();
    if (!text.trim()) return;
    let intent = fastIntent(text, lang);
    // one word near Hollr's own voice is most likely its echo or a fragment – no answer, no chat line
    if (intent === "none" && wordCount(text) === 1 && this.nearVoice()) {
      this.hooks.log(`conversation: one-word noise dropped: ${text}`);
      return;
    }
    this.hooks.log(`conversation: heard "${text}" (${lang})`);
    this.lang = lang;
    this.ensureFillers(lang);
    this.entry("user", text);
    // "ja"/"okay" may answer omp's question – then it goes to the model as usual
    if (intent === "backchannel" && this.tl && pendingAsk(this.tl)) intent = "none";
    if (intent === "backchannel") {
      this.hooks.log(`conversation: backchannel ignored: ${text}`);
      return;
    }
    if (intent !== "none") return this.fast(intent);
    const round = ++this.round;
    const turn: BrainTurn = { user: text, hollr: "" };
    // the filler first, before anything else can take time (SPEC §2 ackDeadlineMs)
    if (this.options.fillers) this.playFiller(fillerGroup(text, lang, !!(this.tl && pendingAsk(this.tl))));
    const req: BrainRequest = { utterance: text, lang, context: this.context(), memory: this.memory.slice(-MEMORY_TURNS) };
    this.memory = [...this.memory, turn].slice(-MEMORY_TURNS);
    this.thinking = true;
    this.state = "acknowledging";
    this.backend.respond(req).then(
      (answer) => {
        if (round !== this.round || !this.active) return;
        this.thinking = false;
        const said = answer.trim();
        if (said) this.say(said, "answer", turn);
        this.settle();
        this.hooks.change();
      },
      (e) => {
        if (round !== this.round || !this.active) return;
        this.thinking = false;
        this.error = message(e);
        this.playFiller("didnt_catch");
        this.settle();
        this.hooks.change();
      },
    );
  }

  /** Hollr speaks, or stopped less than ECHO_WINDOW_MS ago */
  private nearVoice() {
    if ([...this.outputs.values()].some((o) => o.started)) return true;
    return this.voiceEndedAt > 0 && this.clock.now() - this.voiceEndedAt < ECHO_WINDOW_MS;
  }

  /** SPEC §4: fixed actions without the model and without a filler */
  private fast(intent: Exclude<FastIntent, "none" | "backchannel">) {
    this.round++;
    this.thinking = false;
    // what follows a stop is said only once the stop went through – else the stop could take it along
    switch (intent) {
      case "stop":
        void this.silence();
        break;
      case "stop_agent":
        this.silence()
          .then(() => this.session.keys(this.server, this.pane, ["esc"]))
          .then(
            () => {
              this.stoppedAgent = true;
              this.awaiting = null;
              this.say(SAY[this.lang].cancelled, "notice");
            },
            (e) => {
              this.error = message(e);
              this.hooks.change();
            },
          );
        break;
      case "end_call":
        this.end("goodbye");
        break;
      case "mute":
        this.setMuted(true);
        break;
      case "details": {
        const answer = this.tl && lastAnswer(this.tl);
        const text = answer ? spoken(answer) : SAY[this.lang].noAnswer;
        void this.silence().then(() => this.say(text, "details"));
        break;
      }
    }
  }

  private spoken(ev: Extract<VoiceEvent, { t: "spoken" }>) {
    const o = this.outputs.get(ev.id);
    if (!o) return;
    if (ev.phase === "started") {
      o.started = true;
      this.narration.hollrSpeaking = true;
      return;
    }
    this.outputs.delete(ev.id);
    if (o.started) this.voiceEndedAt = this.clock.now();
    const cut = ev.phase === "interrupted";
    if (ev.phase === "failed") this.error = ev.error ?? "";
    const heard = ev.phase === "finished" ? o.text : cut ? heardPart(o.text, ev.spokenChars ?? 0) : "";
    if (o.turn) o.turn.hollr = heard;
    // the acknowledgements are the call's rhythm, not its content (SPEC §12): everything else goes into the chat
    if (o.kind !== "filler" && heard) this.entry("hollr", heard, cut);
    if (!this.outputs.size) {
      this.narration.hollrSpeaking = false;
      this.narration.spoke(this.clock.now());
    }
    if (o.kind === "goodbye") this.finish();
  }

  /** The state from what is going on (SPEC §1): Hollr's voice, the model, the user's voice, omp. */
  private settle() {
    if (this.state === "idle" || this.state === "ending") return;
    const outputs = [...this.outputs.values()];
    if (this.state === "interrupted" && outputs.some((o) => o.started)) return;
    if (outputs.some((o) => o.started && o.kind !== "filler")) this.state = "speaking";
    else if (this.thinking) this.state = "acknowledging";
    else if (this.userSpeaking) this.state = "listening";
    else if (outputs.some((o) => o.started)) this.state = "speaking";
    else this.state = this.ompWorking() ? "waiting" : "listening";
  }

  private ompWorking() {
    return this.working || this.clock.now() < this.expectUntil;
  }

  // ------------------------------------------------------------ omp

  private bind(bound: Bound) {
    this.unfollow?.();
    Object.assign(this, { server: bound.server, pane: bound.pane, title: bound.title });
    this.tl = null;
    this.seen = false;
    this.askId = undefined;
    this.working = false;
    this.expectUntil = 0;
    this.awaiting = null;
    this.summarizedTurn = undefined;
    this.narration.reset();
    this.unfollow = this.session.follow(bound.server, bound.pane, (tl) => this.onTimeline(tl));
    void this.loadSessions();
  }

  private async loadSessions(): Promise<Candidate[]> {
    try {
      this.sessions = await this.session.candidates(this.server);
    } catch {
      // the list only feeds the model's context and name lookups – it stays as it was
    }
    return this.sessions;
  }

  private onTimeline(tl: Timeline) {
    if (!this.active || this.state === "ending") return;
    const first = !this.seen;
    this.seen = true;
    this.tl = tl;
    const now = this.clock.now();
    const status = ompStatus(tl);
    const working = status === "working";
    if (working) {
      this.activeAt = now;
      this.expectUntil = 0;
      const say = this.narration.step(now, stepOf(tl));
      if (say?.say === "step") void this.narrate(say.step);
    }
    const ask = pendingAsk(tl);
    if (ask && ask.id !== this.askId) {
      this.askId = ask.id;
      this.say(askSpeech(questionsOf(ask), this.lang), "ask");
    }
    // omp finished while we talked (done, or idle on servers that say so): what it did, in a few sentences – not
    // after the user stopped it, its last answer is the old one then
    if (!first && this.working && (status === "done" || status === "idle")) {
      if (this.stoppedAgent) {
        this.stoppedAgent = false;
        this.awaiting = null;
      } else this.finishTurn(tl, "work ended");
    }
    // SPEC §8.4: the answer to a prompt sent from here – also a turn too short to ever be seen running; a new user
    // item without text and without having run is a turn that hasn't started yet
    if (this.awaiting && tl.running) this.awaiting.ran = true;
    if (this.awaiting && !tl.running && !ask) {
      const user = lastUserId(tl);
      const over = this.awaiting.ran || !!turnAnswer(tl)?.trim();
      if (user !== undefined && user !== this.awaiting.after && over) this.finishTurn(tl, "prompt answered");
    }
    if (this.working && !working) this.narration.reset();
    this.working = working;
    this.settle();
    this.hooks.change();
  }

  private async narrate(step: Step) {
    const lang = this.lang;
    const limit = Promise.withResolvers<null>();
    this.narrateTimer = this.clock.setTimeout(() => limit.resolve(null), NARRATE_LIMIT_MS);
    const made = await Promise.race([this.backend.narrate(step, lang).catch(() => null), limit.promise]);
    this.clock.clearTimeout(this.narrateTimer);
    const text = made?.trim() || stepTemplate(step, lang);
    // SPEC §6.3 at the moment it would be said, too
    if (!text || !this.active || this.userSpeaking || this.outputs.size) return;
    this.say(text, "narration");
    this.hooks.change();
  }

  /** The turn's answer is final: said once per turn (the two ways of noticing it may both fire). */
  private finishTurn(tl: Timeline, path: string) {
    const turn = lastUserId(tl);
    if (this.awaiting && turn !== this.awaiting.after) this.awaiting = null;
    if (turn !== undefined && turn === this.summarizedTurn) return;
    this.summarizedTurn = turn;
    void this.summarize(turnAnswer(tl), path);
  }

  /** SPEC §8.4: a short answer as it is, a long one summarised, none at all as „omp is done“ */
  private async summarize(answer: string | undefined, path: string) {
    const plain = answer ? spoken(answer) : "";
    const lang = this.lang;
    const how = !plain ? "empty" : plain.length <= SAY_AS_IS ? "as is" : "summarised";
    this.hooks.log(`conversation: summary (${path}), answer ${plain.length} chars, ${how}`);
    if (how !== "summarised") {
      this.say(plain || SAY[lang].ompDone, "summary");
      this.hooks.change();
      return;
    }
    let text: string;
    try {
      text = (await this.backend.summarize(plain, this.options.summary, lang)).trim();
    } catch (e) {
      this.error = message(e);
      text = "";
    }
    if (!this.active || this.state === "ending") return;
    this.say(text || spoken(plain, 300), "summary");
    this.hooks.change();
  }

  // ------------------------------------------------------------ the model's tools (SPEC §8.3)

  private async tool(call: number, name: string, args: Record<string, unknown>) {
    this.hooks.log(`conversation: tool ${name} ${JSON.stringify(args).slice(0, LOG_ARGS)}`);
    try {
      await this.backend.toolResult(call, await this.runTool(name, args), null);
    } catch (e) {
      await this.backend.toolResult(call, null, message(e)).catch(() => {});
    }
    this.hooks.change();
  }

  private async runTool(name: string, args: Record<string, unknown>): Promise<string> {
    const say = SAY[this.lang];
    switch (name) {
      case "send_to_agent": {
        const text = String(args.text ?? "").trim();
        if (!text) throw new Error(say.noText);
        const after = this.tl ? lastUserId(this.tl) : undefined;
        // set before the prompt: its turn may be in the stream before the gate call returns
        this.awaiting = { after, ran: false };
        try {
          await this.session.prompt(this.server, this.pane, text);
        } catch (e) {
          this.awaiting = null;
          throw e;
        }
        this.stoppedAgent = false;
        this.expectUntil = this.clock.now() + EXPECT_WORK_MS;
        return say.sent;
      }
      case "answer_question": {
        const ask = this.tl && pendingAsk(this.tl);
        if (!ask) return say.noQuestion;
        await this.session.answer(this.server, this.pane, ask.id, askPicks(args.picks, questionsOf(ask).length, this.lang));
        this.expectUntil = this.clock.now() + EXPECT_WORK_MS;
        return say.answered;
      }
      case "interrupt_agent":
        await this.session.keys(this.server, this.pane, ["esc"]);
        this.stoppedAgent = true;
        this.awaiting = null;
        return say.cancelled;
      case "get_status":
        return statusText(this.tl, this.title, this.lang);
      case "read_answer": {
        const answer = this.tl && lastAnswer(this.tl);
        if (!answer) return say.noAnswer;
        return args.full ? spoken(answer) : spoken(answer, LAST_ANSWER_LIMIT);
      }
      case "switch_session":
      case "session_status": {
        const name_ = String(args.name ?? "").trim();
        const match = matchSession(name_, await this.loadSessions());
        const de = this.lang === "de";
        if (match.kind === "none") return de ? `Keine Sitzung „${name_}“ gefunden.` : `No session "${name_}" found.`;
        if (match.kind === "ambiguous") {
          const titles = match.options.map((c) => c.title).join(de ? " oder " : " or ");
          return de ? `Mehrere passen: ${titles}. Welche?` : `Several fit: ${titles}. Which one?`;
        }
        const c = match.candidate;
        const current = c.server === this.server && c.pane === this.pane;
        if (name === "session_status") return current ? statusText(this.tl, this.title, this.lang) : this.session.status(c, this.lang);
        if (current) return de ? `Wir sind schon bei „${c.title}“.` : `We're already on "${c.title}".`;
        const bound = await this.session.open(c);
        // hung up meanwhile: no stream for a call that is over
        if (!this.active || this.state === "ending") throw new Error(say.ended);
        this.bind(bound);
        return de ? `Gewechselt zu „${bound.title}“.` : `Switched to "${bound.title}".`;
      }
      case "new_chat": {
        const prompt = typeof args.prompt === "string" && args.prompt.trim() ? args.prompt.trim() : undefined;
        const bound = await this.session.newChat(this.server, prompt, this.lang);
        if (!this.active || this.state === "ending") throw new Error(say.ended);
        this.bind(bound);
        if (prompt) {
          this.expectUntil = this.clock.now() + EXPECT_WORK_MS;
          this.awaiting = { after: undefined, ran: false };
        }
        const de = this.lang === "de";
        return de ? `Neuer Chat gestartet${prompt ? ", ich bin dran" : ""}.` : `New chat started${prompt ? ", I'm on it" : ""}.`;
      }
      default:
        throw new Error(this.lang === "de" ? `Unbekanntes Werkzeug ${name}` : `Unknown tool ${name}`);
    }
  }

  private context(): BrainContext {
    const others = this.sessions
      .filter((c) => c.pane && !(c.server === this.server && c.pane === this.pane))
      .slice(0, 8)
      .map((c) => (c.status ? `${c.title} (${c.status})` : c.title));
    return brainContext(this.tl, this.title, others);
  }

  // ------------------------------------------------------------ speaking

  private say(text: string, kind: Kind, turn?: BrainTurn) {
    const id = this.nextId++;
    this.outputs.set(id, { text, kind, turn, started: false });
    this.backend.speak(id, text, this.lang).catch((e) => this.spoken({ t: "spoken", id, phase: "failed", error: message(e) }));
  }

  /** `kind` "filler" only for the ack_* groups: the others ("Dauert noch etwas.", the goodbye) are said content */
  private playFiller(group: FillerGroup, kind: Kind = group.startsWith("ack_") ? "filler" : "notice") {
    const filler = pickFiller(group, this.lang, this.lastFiller);
    const id = this.nextId++;
    this.outputs.set(id, { text: filler.text, kind, started: false });
    this.backend
      .playFiller(id, filler.key, filler.text, filler.lang)
      .catch((e) => this.spoken({ t: "spoken", id, phase: "failed", error: message(e) }));
  }

  /** all output stops; the cut-off parts come back as `spoken` interrupted events */
  private silence(): Promise<void> {
    return this.backend.stopSpeaking().then(
      () => {},
      () => {},
    );
  }

  /** SPEC §5: a language's fillers are rendered the first time it is spoken */
  private ensureFillers(lang: VoiceLang) {
    if (this.rendered.has(lang)) return;
    this.rendered.add(lang);
    this.backend.renderFillers(allFillers(lang)).catch(() => this.rendered.delete(lang));
  }

  /** SPEC §10: Rust speaks with a newly downloaded Phonon model – the fillers are rendered again with it. */
  voicesChanged() {
    const langs = [...this.rendered];
    this.rendered.clear();
    for (const lang of langs) this.ensureFillers(lang);
  }

  private entry(who: Entry["who"], text: string, cut = false) {
    this.hooks.entry(this.server, this.pane, { who, text, at: this.clock.now(), ...(cut ? { cut } : {}) });
  }

  // ------------------------------------------------------------ mute, clock, end

  /** SPEC §1 `muted`: tapping switches it back */
  setMuted(on: boolean) {
    this.muted = on;
    if (on) this.userSpeaking = this.narration.userSpeaking = false;
    void this.backend.mute(on).catch(() => {});
    this.hooks.change();
  }

  private tick() {
    this.ticker = this.clock.setTimeout(() => {
      if (!this.active || this.state === "ending") return;
      const now = this.clock.now();
      if (this.working) {
        this.activeAt = now;
        if (this.narration.tick(now)) this.playFiller("still_working");
      }
      // SPEC §2 autoEndIdleMs: nobody spoke and omp did nothing
      const quiet = !this.ompWorking() && !this.userSpeaking && !this.thinking && !this.outputs.size;
      if (quiet && now - this.activeAt >= AUTO_END_MS) this.end("auto");
      else this.tick();
      this.hooks.change();
    }, TICK_MS);
  }

  /** Ends the call: at once ("user") or after a goodbye ("goodbye": end word; "auto": quiet too long). */
  end(reason: EndReason) {
    if (!this.active || this.state === "ending") return;
    this.round++;
    this.thinking = false;
    if (reason === "user") return this.finish(reason);
    this.state = "ending";
    this.endReason = reason;
    void this.backend.mute(true).catch(() => {});
    const group = reason === "auto" ? "auto_end" : "goodbye";
    void this.silence().then(() => {
      if (this.state === "ending") this.playFiller(group, "goodbye");
    });
    this.goodbyeTimer = this.clock.setTimeout(() => this.finish(), GOODBYE_LIMIT_MS);
    this.hooks.change();
  }

  private finish(reason: EndReason = this.endReason) {
    if (this.state === "idle") return;
    this.clock.clearTimeout(this.ticker);
    this.clock.clearTimeout(this.goodbyeTimer);
    this.clock.clearTimeout(this.narrateTimer);
    this.unfollow?.();
    this.unfollow = undefined;
    this.outputs.clear();
    this.state = "idle";
    void this.backend.stop().catch(() => {});
    this.hooks.ended(reason);
    this.hooks.change();
  }
}
