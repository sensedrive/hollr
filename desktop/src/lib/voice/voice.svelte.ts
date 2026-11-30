// The app's one local voice conversation (docs/live-local/SPEC.md): whether it can run here, starting and ending
// it, and what the live bar, the pill and the chat show of it. The conversation itself is conversation.ts; this
// wires it to the Rust session (`voice_*` commands, `voice` events), to omp (gate calls, the follow stream, the
// session list) and keeps its transcript lines on this computer (SPEC §12). Like omp /live it outlives the session
// view; one call at a time – a running /live ends first, dictation waits.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import * as api from "../api";
import { lang as uiLang, statusLabel, t } from "../i18n";
import { settings } from "../settings.svelte";
import { downloadPhonon, refreshSpeech, speech, speechState, speaker } from "../speech.svelte";
import { diag } from "../diag";
import { dictation, dictator, models as whisperModels } from "../dictation.svelte";
import { promptTerms } from "../dictationText";
import { liveActive, stopLive } from "../live.svelte";
import { allPanes, go, nav, refresh, refreshSpaces, tabName, type PaneRef } from "../store.svelte";
import { followTimeline } from "../follow";
import { folderOf } from "../views/dashboard/util";
import { Conversation, type Backend, type Bound, type ConvState, type Entry, type Session, type VoiceEvent } from "./conversation";
import { pastChatText, statusText, type Candidate } from "./context";
import { append } from "./transcript";
import type { VoiceLang } from "./rules";

type Phase = ConvState | "starting";

export const voice = $state({
  phase: "idle" as Phase,
  server: "",
  pane: "",
  /** the bound session's title */
  label: "",
  muted: false,
  /** what the user is saying right now */
  partial: "",
  levels: { input: 0, output: 0 },
  /** the server's model channel (opens in ~2 s) */
  brain: "" as "" | "loading" | "ready" | "failed",
  error: "",
  /** how it ended, shown until the next call */
  note: "",
  session: null as number | null,
});

export const voiceActive = () => voice.phase !== "idle";
export const voiceOn = (server: string, pane: string) => voiceActive() && voice.server === server && voice.pane === pane;
/** the store is about this pane (running, or its last error / note) */
export const voiceAbout = (server: string, pane: string) => voice.server === server && voice.pane === pane;

/** SPEC §12 Live-Leiste: hört zu · denkt · wartet auf omp · spricht */
export function voiceStateLabel(): string {
  if (voice.muted && voice.phase !== "starting" && voice.phase !== "ending") return t("stumm");
  switch (voice.phase) {
    case "starting":
      return voice.brain === "loading" ? t("Sprachmodell lädt …") : t("startet …");
    case "acknowledging":
      return t("denkt");
    case "waiting":
      return t("wartet auf omp");
    case "speaking":
      return t("spricht");
    case "ending":
      return t("beendet …");
    case "idle":
      return "";
    default:
      return voice.brain === "loading" ? t("hört zu · Sprachmodell lädt …") : t("hört zu");
  }
}

export function voiceColor(): string {
  if (voice.muted) return "var(--orange)";
  if (voice.phase === "acknowledging" || voice.phase === "waiting") return "var(--purple)";
  if (voice.phase === "speaking") return "var(--accent)";
  if (voice.phase === "starting" || voice.phase === "ending") return "var(--accent)";
  return "var(--green)";
}

// ------------------------------------------------------------ can it run here (SPEC §8.1)

/** a server's model (`hollr gate brain`): its name, or why it has none (too old, omp not logged in there …) */
export type BrainCheck = { model: string } | { error: string };

export const voiceSupport = $state({
  checked: false,
  platform: "" as "" | "macos" | "linux" | "other",
  /** microphone with echo cancellation and the speaker (macOS: the bundled helper) */
  audio: false,
  /** per server id; missing = not answered yet */
  brains: {} as Record<string, BrainCheck>,
});

let checking: Promise<void> | null = null;
/** per server: the check that answered with a model or is running – failed ones are asked again next time */
const brainChecks = new Map<string, Promise<void>>();

/** Asks Rust whether this computer holds the audio (once) and, in mode „Lokal“, whether `server` has the model. That
 *  starts the server's model gateway (~2 s), so a server is asked once; `again` when Settings › Live opens. */
export function checkVoice(server?: string, again = false): Promise<void> {
  if (!checking || again)
    checking = invoke<{ platform: "macos" | "linux" | "other"; audio: boolean }>("voice_available")
      .then((a) => Object.assign(voiceSupport, { checked: true, platform: a.platform, audio: a.audio }))
      .catch(() => Object.assign(voiceSupport, { checked: true, platform: "other", audio: false }))
      .then(() => {});
  if (!server || settings.liveMode !== "local") return checking;
  let brain = brainChecks.get(server);
  if (!brain || again) {
    brain = invoke<string>("voice_brain_check", { server }).then(
      (model) => void (voiceSupport.brains[server] = { model }),
      (e) => {
        voiceSupport.brains[server] = { error: message(e) };
        brainChecks.delete(server);
      },
    );
    brainChecks.set(server, brain);
  }
  return Promise.all([checking, brain]).then(() => {});
}

/** Why the local conversation can't run here ("" = it can): the audio, Whisper, a voice – and `server`'s model. */
export function voiceMissing(server?: string): string {
  if (!voiceSupport.checked) return t("Wird geprüft …");
  if (voiceSupport.platform === "other") return t("Lokale Gespräche gibt es auf diesem System nicht.");
  if (!voiceSupport.audio) return t("hollr-voice fehlt in dieser Installation.");
  if (!(dictation.whisperModel in whisperModels.local)) return t("Ein Whisper-Modell fehlt – Einstellungen › Diktat.");
  const engines = speechState.status?.engines;
  if (engines && (!engines.de || !engines.en)) return t("Keine Stimme für Deutsch und Englisch – ein Phonon-Modell laden (Einstellungen › Vorlesen).");
  if (!server) return "";
  const brain = voiceSupport.brains[server];
  if (!brain) return t("Wird geprüft …");
  return "error" in brain ? t(brain.error) : "";
}

/** the Live button of a session on `server` starts the local conversation (else omp /live as before) */
export const useLocalLive = (server: string) => settings.liveMode === "local" && !voiceMissing(server);

// ------------------------------------------------------------ transcript (SPEC §12)

const TRANSCRIPT_KEY = "hollr.voice.transcript";

function loadTranscripts(): Record<string, Entry[]> {
  try {
    return JSON.parse(localStorage.getItem(TRANSCRIPT_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** "server|pane" → the conversation's lines with that session */
export const transcripts = $state<{ all: Record<string, Entry[]> }>({ all: loadTranscripts() });

function remember(server: string, pane: string, entry: Entry) {
  transcripts.all = append(transcripts.all, `${server}|${pane}`, entry);
  try {
    localStorage.setItem(TRANSCRIPT_KEY, JSON.stringify(transcripts.all));
  } catch {}
}

// ------------------------------------------------------------ the call

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** the bound session's server: the model runs there and follows the conversation to another server */
const bound = () => conv?.server ?? voice.server;

const backend: Backend = {
  speak: (id, text, lang) => invoke("voice_speak", { id, text, lang }),
  playFiller: (id, key, text, lang) => invoke("voice_play_filler", { id, key, text, lang }),
  renderFillers: (items) => invoke<number>("voice_render_fillers", { items }),
  stopSpeaking: () => invoke("voice_stop_speaking"),
  mute: (on) => invoke("voice_mute", { on }),
  respond: (req) => invoke<string>("voice_respond", { server: bound(), req }),
  toolResult: (call, result, error) => invoke("voice_tool_result", { call, result, error }),
  narrate: (step, lang) =>
    invoke<string | null>("voice_narrate", { server: bound(), step: { phase: step.phase ?? null, intent: step.intent ?? null }, lang }),
  summarize: (answer, length, lang) => invoke<string>("voice_summarize", { server: bound(), answer, length, lang }),
  stop: () => invoke("voice_stop"),
};

/** a pane's shown name: its space, its tab, omp's title – the user may say any of them */
function paneTitle(r: PaneRef, chatTitle?: string): string {
  const own = r.pane.title && r.pane.title !== folderOf(r.pane.cwd) ? r.pane.title : undefined;
  const names = [r.workspace.label, tabName(r.tab.label, r.workspace.label), chatTitle ?? own].filter((n): n is string => !!n);
  return [...new Set(names)].join(" · ");
}

/** a fresh omp takes a moment before it takes prompts */
async function promptWhenReady(server: string, pane: string, text: string) {
  let last: unknown;
  for (let i = 0; i < 15; i++) {
    try {
      return await api.prompt(server, pane, text, true);
    } catch (e) {
      last = e;
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, 1000);
      await promise;
    }
  }
  throw last;
}

/** the omp side of the conversation – also what the Chats sidebar's „Sprechen“ opens a chat with */
export const voiceSession: Session = {
  prompt: (s, p, text) => api.prompt(s, p, text, true),
  answer: (s, p, ask, picks) => api.answer(s, p, ask, picks),
  keys: (s, p, k) => api.keys(s, p, k),
  follow(server, pane, onTimeline) {
    let poll: number | undefined;
    const stop = followTimeline(server, pane, {
      timeline: onTimeline,
      error: () => {},
      // older servers without the stream: their timeline every two seconds
      unsupported: () => {
        poll = window.setInterval(() => void api.timeline(server, pane).then((tl) => tl && onTimeline(tl), () => {}), 2000);
      },
    });
    return () => {
      stop();
      clearInterval(poll);
    };
  },
  async candidates(server) {
    const list = await api.chats(server).then((r) => r.chats, () => []);
    const chatTitle = new Map(list.filter((c) => c.pane).map((c) => [c.pane!, c.title]));
    const open: Candidate[] = allPanes(server)
      .filter((r) => r.pane.agent === "omp")
      .map((r) => ({ server, pane: r.pane.pane, title: paneTitle(r, chatTitle.get(r.pane.pane)), status: statusLabel(r.pane.status) }));
    const past: Candidate[] = list.filter((c) => !c.pane).map((c) => ({ server, chatId: c.id, title: c.title }));
    return [...open, ...past];
  },
  async open(c): Promise<Bound> {
    if (c.pane) return { server: c.server, pane: c.pane, title: c.title };
    const pane = await api.resumeChat(c.server, c.chatId!);
    await refresh(c.server);
    return { server: c.server, pane, title: c.title };
  },
  async newChat(server, prompt, lang) {
    const pane = await api.newChatInChats(server);
    await Promise.all([refresh(server), refreshSpaces(server)]);
    if (prompt) await promptWhenReady(server, pane, prompt);
    return { server, pane, title: lang === "de" ? "Neuer Chat" : "New chat" };
  },
  async status(c, lang) {
    if (!c.pane) return pastChatText(c.title, lang);
    return statusText(await api.timeline(c.server, c.pane), c.title, lang);
  },
};

const clock = {
  now: () => Date.now(),
  setTimeout: (fn: () => void, ms: number) => window.setTimeout(fn, ms),
  // the handles are window.setTimeout's numbers
  clearTimeout: (h: unknown) => window.clearTimeout(h as number),
};

let conv: Conversation | null = null;
let listening: Promise<unknown> | undefined;
/** events that arrived before voice_start returned the id */
let early: (VoiceEvent & { session: number })[] = [];
let starts = 0;
let cancelled = false;

function sync() {
  if (!conv) return;
  // switch_session / new_chat: the screen follows if it showed the session the conversation leaves
  const moved = voice.server !== conv.server || voice.pane !== conv.pane;
  const viewing = nav.route.view === "agent" && nav.route.server === voice.server && nav.route.pane === voice.pane;
  Object.assign(voice, {
    phase: conv.state,
    server: conv.server,
    pane: conv.pane,
    label: conv.title,
    muted: conv.muted,
    partial: conv.partial,
    levels: conv.levels,
    brain: conv.brain,
    // Rust's and the server's messages are German keys of the i18n dictionaries
    error: conv.error && t(conv.error),
  });
  if (moved && viewing) go({ view: "agent", server: conv.server, pane: conv.pane });
}

function listenOnce() {
  listening ??= listen<VoiceEvent & { session: number }>("voice", ({ payload }) => {
    if (voice.session === null) {
      if (voice.phase === "starting") early.push(payload);
    } else if (payload.session === voice.session) conv?.handle(payload);
    // the server's model channel opens before the session id is known: show it while starting
    if (payload.t === "brain" && voice.phase === "starting") voice.brain = payload.state;
  });
  return listening;
}

const appLang = (): VoiceLang => (uiLang() === "en" ? "en" : "de");

/** SPEC §10: the recommended model, downloaded on demand */
const PHONON = "phonon-40m-multilingual";

/** SPEC §10: no Phonon model speaks the conversation's languages – download the recommended one in the background (once
 *  per conversation) while the system voice speaks; once it is there, Rust switches over and the fillers are rendered
 *  again. Not when Settings › Vorlesen chose the system voice. */
async function phononOnDemand(c: Conversation) {
  if (speech.engine === "system") return;
  await refreshSpeech();
  const engines = speechState.status?.engines;
  if (conv !== c || !engines || (["de", "en"] as const).every((l) => engines[l]?.engine === "phonon")) return;
  remember(c.server, c.pane, { who: "hollr", text: t("Lade die Phonon-Stimme (148 MB) – bis dahin spricht die Systemstimme."), at: Date.now() });
  diag(`conversation: phonon ${PHONON} download started`);
  let quarter = 0;
  const unlisten = await listen<{ id: string; progress?: number; done?: boolean; cancelled?: boolean; error?: string }>("speech-download", ({ payload: e }) => {
    if (e.id !== PHONON) return;
    if (e.progress !== undefined) {
      if (Math.floor(e.progress * 4) > quarter) diag(`conversation: phonon ${PHONON} ${(quarter = Math.floor(e.progress * 4)) * 25} %`);
      return;
    }
    unlisten();
    if (!e.done) return diag(`conversation: phonon ${PHONON} download ${e.cancelled ? "cancelled" : `failed: ${e.error}`}`);
    diag(`conversation: phonon ${PHONON} downloaded`);
    if (conv !== c) return;
    invoke<boolean>("voice_reload_voices").then(
      (changed) => {
        diag(`conversation: phonon ${changed ? "speaks now" : "downloaded, voice unchanged"}`);
        if (changed && conv === c) c.voicesChanged();
      },
      (e) => diag(`conversation: phonon switch failed: ${message(e)}`),
    );
  });
  await downloadPhonon(PHONON);
  const failed = speechState.errors[PHONON];
  if (failed) {
    unlisten();
    diag(`conversation: phonon ${PHONON} download failed: ${failed}`);
  }
}

/** Starts the local conversation with a session; a running /live or conversation ends first (one microphone). */
export async function startVoice(server: string, pane: string, label: string) {
  if (voiceActive()) await stopVoice();
  if (liveActive()) await stopLive();
  dictator.cancel();
  speaker.stop();
  Object.assign(voice, {
    phase: "starting", server, pane, label, muted: false, partial: "", levels: { input: 0, output: 0 }, brain: "", error: "", note: "", session: null,
  });
  early = [];
  cancelled = false;
  const mine = ++starts;
  await listenOnce();
  const lang = appLang();
  try {
    const id = await invoke<number>("voice_start", {
      settings: {
        server,
        whisperModel: dictation.whisperModel,
        // SPEC §9: each utterance in its own language
        language: "auto",
        vocabulary: promptTerms(dictation, [label]),
        voice: { engine: speech.engine, model: speech.model, voices: speech.voices, speed: speech.speed },
        lang,
      },
    });
    if (mine !== starts) return;
    if (cancelled) {
      await invoke("voice_stop").catch(() => {});
      voice.phase = "idle";
      return;
    }
    voice.session = id;
    conv = new Conversation(backend, voiceSession, clock, { narration: settings.liveNarration, summary: settings.liveSummary, fillers: settings.liveFillers, lang }, {
      change: sync,
      entry: remember,
      ended: (reason) => {
        conv = null;
        voice.session = null;
        voice.phase = "idle";
        voice.levels = { input: 0, output: 0 };
        voice.partial = "";
        if (reason === "auto") voice.note = t("Gespräch beendet – es war eine Weile ruhig.");
      },
      log: diag,
    });
    conv.start({ server, pane, title: label });
    void phononOnDemand(conv);
    for (const e of early.splice(0)) if (e.session === id) conv.handle(e);
  } catch (e) {
    if (mine !== starts) return;
    voice.phase = "idle";
    voice.error = t(message(e));
  }
}

/** Hangs up now (the bar's ✕, the pane closing). */
export async function stopVoice() {
  if (conv) return conv.end("user");
  if (voice.phase === "starting") cancelled = true;
}

/** Hangs up if the conversation is with this pane (the pane is being closed). */
export async function stopVoiceOn(server: string, pane: string) {
  if (voiceOn(server, pane)) await stopVoice();
}

/** Forgets a finished call's error / note. */
export function dismissVoice() {
  if (voiceActive()) return;
  Object.assign(voice, { server: "", pane: "", label: "", error: "", note: "" });
}

/** SPEC §1 `muted`: tapping switches it */
export function toggleVoiceMute() {
  conv?.setMuted(!conv.muted);
}
