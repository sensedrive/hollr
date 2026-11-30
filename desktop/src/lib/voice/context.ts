// What the local conversation reads from omp's timeline (SPEC §6, §8.2, §8.4): the model's session state, the step
// for progress sentences, the open question as speech, omp's last answer, status sentences for the tools – and the
// sessions the user can switch to by name. Pure functions, tested in context.test.ts.
import type { AskQuestion, Timeline, TimelineItem } from "../api";
import { openPhase, pendingAsk, phaseDone, runningActivity } from "../agent";
import { normalize, type VoiceLang } from "./rules";
import { speakable } from "../speechText";
import type { Step } from "./narration";

/** SPEC §8.2, as Rust's `BrainContext` (camelCase on the wire, SPEC §8.5) */
export interface BrainQuestion {
  question: string;
  options: string[];
  recommended: number | null;
  multi: boolean;
}

export interface BrainContext {
  sessionTitle: string;
  status: OmpStatus;
  phase: string | null;
  todoDone: number;
  todoTotal: number;
  intent: string | null;
  ask: BrainQuestion[];
  lastAnswer: string | null;
  sessions: string[];
  /** omp's interim texts of the running turn, for the model only – never read out (oldest first) */
  progress: string[];
}

export type OmpStatus = "working" | "blocked" | "idle" | "done";
export const LAST_ANSWER_LIMIT = 1500;
export const PROGRESS_LIMIT = 300;
const PROGRESS_COUNT = 3;

type Ask = Extract<TimelineItem, { k: "ask" }>;

export function ompStatus(tl: Timeline): OmpStatus {
  if (pendingAsk(tl) || tl.status === "blocked") return "blocked";
  if (tl.running) return "working";
  if (tl.status === "done" || tl.status === "idle") return tl.status;
  // servers without a status: an answer that is there counts as a result
  return tl.items.some((i) => i.k === "text") ? "done" : "idle";
}

/** the intent of the running tool call – a bare tool name ("bash") says nothing */
function intentOf(tl: Timeline): string | undefined {
  const call = runningActivity(tl)?.call;
  return call && call.label && call.label !== call.name ? call.label : undefined;
}

/** SPEC §6: the running todo phase (with an in_progress task) and the running intent */
export function stepOf(tl: Timeline): Step {
  const phase = tl.todo?.find((p) => p.tasks.some((x) => x.status === "in_progress"))?.name;
  return { phase, intent: intentOf(tl) };
}

export function questionsOf(ask: Ask): AskQuestion[] {
  return ask.questions?.length ? ask.questions : [ask];
}

/** omp's last answer (Markdown as written); undefined before the first one */
export function lastAnswer(tl: Timeline): string | undefined {
  return tl.items.findLast((i): i is Extract<TimelineItem, { k: "text" }> => i.k === "text")?.text;
}

/** the id of the newest user message – a turn's identity (SPEC §8.4); undefined before the first */
export function lastUserId(tl: Timeline): string | undefined {
  return tl.items.findLast((i) => i.k === "user")?.id;
}

/** the answer of the latest turn: omp's last text after the newest user message – undefined when it wrote none */
export function turnAnswer(tl: Timeline): string | undefined {
  for (let i = tl.items.length - 1; i >= 0; i--) {
    const item = tl.items[i];
    if (item.k === "user") return undefined;
    if (item.k === "text" && item.text.trim()) return item.text;
  }
  return undefined;
}

/** omp's texts after the newest user message: the last 3, oldest first, prepared for speech and cut */
export function progressOf(tl: Timeline): string[] {
  const start = tl.items.findLastIndex((i) => i.k === "user") + 1;
  return tl.items
    .slice(start)
    .filter((i): i is Extract<TimelineItem, { k: "text" }> => i.k === "text" && !!i.text.trim())
    .slice(-PROGRESS_COUNT)
    .map((i) => spoken(i.text, PROGRESS_LIMIT));
}

/** what a voice says of a text: plain sentences, cut at a sentence end within `limit` */
export function spoken(text: string, limit = Number.POSITIVE_INFINITY): string {
  const plain = speakable(text).replace(/\n+/g, " ");
  if (plain.length <= limit) return plain;
  const cut = plain.slice(0, limit);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > limit / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))} …`;
}

export function brainContext(tl: Timeline | null, title: string, sessions: string[]): BrainContext {
  const phase = tl ? openPhase(tl) : undefined;
  const ask = tl ? pendingAsk(tl) : undefined;
  const answer = tl ? lastAnswer(tl) : undefined;
  return {
    sessionTitle: title,
    status: tl ? ompStatus(tl) : "idle",
    phase: phase?.name ?? null,
    todoDone: phase ? phaseDone(phase) : 0,
    todoTotal: phase?.tasks.length ?? 0,
    intent: (tl && intentOf(tl)) ?? null,
    ask: ask ? questionsOf(ask).map((q) => ({ question: q.question, options: q.options, recommended: q.recommended ?? null, multi: !!q.multi })) : [],
    lastAnswer: answer ? spoken(answer, LAST_ANSWER_LIMIT) : null,
    sessions,
    progress: tl ? progressOf(tl) : [],
  };
}

const ORDINAL: Record<VoiceLang, string[]> = {
  de: ["Erstens", "Zweitens", "Drittens", "Viertens", "Fünftens"],
  en: ["First", "Second", "Third", "Fourth", "Fifth"],
};

/** SPEC §8.4: the open question(s) read out with options and recommendation */
export function askSpeech(questions: AskQuestion[], lang: VoiceLang): string {
  const de = lang === "de";
  const one = (q: AskQuestion) => {
    const options = q.options.map((o, i) => `${i + 1}: ${spoken(o)}${i === q.recommended ? (de ? " – empfohlen" : " – recommended") : ""}`);
    const list = options.length ? ` ${de ? "Möglichkeiten" : "Options"}: ${options.join(", ")}.` : "";
    return `${spoken(q.question)}${list}`;
  };
  if (questions.length === 1) return `${de ? "omp fragt" : "omp asks"}: ${one(questions[0])}`;
  const each = questions.map((q, i) => `${ORDINAL[lang][i] ?? `${i + 1}.`}: ${one(q)}`);
  return `${de ? `omp hat ${questions.length} Fragen` : `omp has ${questions.length} questions`}. ${each.join(" ")}`;
}

/** SPEC §6.1: the sentence when there is no model or it takes longer than a second (as the iOS brain's) */
export function stepTemplate(step: Step, lang: VoiceLang): string | undefined {
  const intent = step.intent?.trim();
  if (intent) return lang === "de" ? `Er ${intent}.` : `It's ${intent.charAt(0).toLowerCase()}${intent.slice(1)}.`;
  const phase = step.phase?.trim();
  if (phase) return lang === "de" ? `Jetzt: ${phase}.` : `Now: ${phase}.`;
  return undefined;
}

/** The text a cut-off sentence got to: what the user really heard (SPEC §7.3), at a word end. */
export function heardPart(text: string, spokenChars: number): string {
  if (spokenChars >= text.length) return text;
  const cut = text.slice(0, spokenChars);
  const word = cut.lastIndexOf(" ");
  return word > 0 ? `${cut.slice(0, word)} …` : "";
}

const STATUS_WORDS: Record<VoiceLang, Record<OmpStatus, string>> = {
  de: { working: "arbeitet", blocked: "wartet auf eine Antwort", idle: "ist bereit", done: "ist fertig" },
  en: { working: "is working", blocked: "waits for an answer", idle: "is ready", done: "is done" },
};

/** session_status of a past chat: it isn't open, so there is no state to read */
export function pastChatText(title: string, lang: VoiceLang): string {
  return lang === "de" ? `„${title}“ ist ein früherer Chat, gerade nicht offen.` : `"${title}" is a past chat, not open now.`;
}

/** get_status / session_status: the session in a sentence or two for the model to put into words */
export function statusText(tl: Timeline | null, title: string, lang: VoiceLang): string {
  const de = lang === "de";
  if (!tl) return de ? `„${title}“: noch kein Stand.` : `"${title}": no state yet.`;
  const ctx = brainContext(tl, title, []);
  const parts = [de ? `„${title}“ ${STATUS_WORDS.de[ctx.status]}` : `"${title}" ${STATUS_WORDS.en[ctx.status]}`];
  if (ctx.phase) parts.push(de ? `Phase ${ctx.phase} (${ctx.todoDone} von ${ctx.todoTotal})` : `phase ${ctx.phase} (${ctx.todoDone} of ${ctx.todoTotal})`);
  if (ctx.intent) parts.push(de ? `gerade: ${ctx.intent}` : `now: ${ctx.intent}`);
  if (ctx.ask.length) parts.push(`${de ? "Frage" : "question"}: ${ctx.ask.map((q) => q.question).join(" / ")}`);
  else if (ctx.status === "done" && ctx.lastAnswer) parts.push(`${de ? "letzte Antwort" : "last answer"}: ${spoken(ctx.lastAnswer, 300)}`);
  return `${parts.join(" – ")}.`;
}

// ------------------------------------------------------------ sessions by name (switch_session, session_status)

/** a session the user can mean: an open pane (chat or project session) or a past chat */
export interface Candidate {
  server: string;
  /** open: its pane */
  pane?: string;
  /** a chat (open or past): its id for resuming */
  chatId?: string;
  title: string;
  /** open panes: their status (pane status words) */
  status?: string;
}

export type Match = { kind: "one"; candidate: Candidate } | { kind: "ambiguous"; options: Candidate[] } | { kind: "none" };

const fold = (s: string) => normalize(s).replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");

function bigrams(s: string): string[] {
  const t = s.replace(/ /g, "");
  return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
}

/** 0 … 1: how well a spoken name fits a title (whole title, contained, words, letters) */
export function nameScore(name: string, title: string): number {
  const n = fold(name);
  const t = fold(title);
  if (!n || !t) return 0;
  if (n === t) return 1;
  if (t.includes(n) || n.includes(t)) return 0.9;
  const words = n.split(" ").filter((w) => w.length > 2);
  const titleWords = t.split(" ");
  const hits = words.filter((w) => titleWords.some((tw) => tw.startsWith(w) || w.startsWith(tw) && tw.length > 2)).length;
  const wordScore = words.length ? (0.85 * hits) / words.length : 0;
  const a = bigrams(n);
  const b = bigrams(t);
  const pool = [...b];
  let common = 0;
  for (const g of a) {
    const i = pool.indexOf(g);
    if (i >= 0) {
      common++;
      pool.splice(i, 1);
    }
  }
  const dice = a.length + b.length ? (2 * common) / (a.length + b.length) : 0;
  return Math.max(wordScore, dice * 0.8);
}

/** The session meant by `name`: one, several close ones (the model asks back), or none. Open panes win a tie
 *  against past chats of the same title. */
export function matchSession(name: string, candidates: Candidate[]): Match {
  const scored = candidates
    .map((candidate) => ({ candidate, score: nameScore(name, candidate.title) + (candidate.pane ? 0.01 : 0) }))
    .filter((s) => s.score >= 0.5)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return { kind: "none" };
  const best = scored[0].score;
  const close = scored.filter((s) => s.score >= best - 0.06);
  const titles = new Set(close.map((s) => fold(s.candidate.title)));
  if (close.length === 1 || titles.size === 1) return { kind: "one", candidate: close[0].candidate };
  return { kind: "ambiguous", options: close.slice(0, 4).map((s) => s.candidate) };
}
