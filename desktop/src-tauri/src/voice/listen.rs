//! Listening during a conversation (SPEC §3, §7): the echo-cancelled 16 kHz microphone frames → voice activity with
//! a threshold that follows the room → the open utterance's audio → Whisper (dictation.rs' model) for partials, the
//! words that confirm a barge-in and the text a turn ends with. Mirrors the iOS Listener (Voice/Listener.swift).
//!
//! `Core` is the logic, clocked by the audio itself (20 ms frames), so tests drive it frame by frame; `Listening`
//! runs it on a thread with Whisper on a second one and the brain's turn check (≤ 400 ms) on short-lived ones.

use std::collections::VecDeque;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde_json::json;
use whisper_rs::WhisperContext;

use super::speak::Speaker;
use super::turn::{self, TurnEnd};
use super::{Emit, Lang};
use crate::dictation::{self, Options};

const RATE: usize = dictation::RATE;
/// 20 ms
pub const FRAME: usize = RATE / 50;
const FRAME_MS: usize = 20;
/// SPEC §2
const TURN_SILENCE_MS: usize = 700;
const TURN_MAX_SILENCE_MS: usize = 2000;
const BARGE_CONFIRM_MS: usize = 350;
/// the transcription for the turn check starts here, so it is ready at TURN_SILENCE_MS
const SPECULATIVE_MS: usize = 240;
/// audio before the onset belongs to the utterance (its first sound was below the threshold)
const PREROLL_FRAMES: usize = 15;
/// partials every 500 ms of an open utterance
const TICK_FRAMES: usize = 25;
const LEVEL_EVERY: usize = 4;
/// speech that begins this soon after Hollr stopped may still be its echo
const ECHO_AFTER: Duration = Duration::from_millis(500);
/// loud speech an utterance needs before its words count: a click or a word of noise has less
const MIN_LOUD_MS: usize = 120;
/// … and one that began while Hollr spoke: its echo leaks in blips of a few frames as the canceller adapts
const MIN_LOUD_MS_OVER_HOLLR: usize = 240;

/// Voice activity per 20 ms frame. The threshold follows the room like dictation's (10th percentile × 3.5 of the
/// last 8 s), updated every 100 ms instead of per recording.
struct Vad {
    history: Vec<f32>,
    next: usize,
    since_update: usize,
    threshold: f32,
    voiced: bool,
    above: usize,
    below: usize,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Change {
    Onset,
    Offset,
}

impl Vad {
    const FLOOR_FRAMES: usize = 400;
    /// a click is one frame; a false start costs only a short duck (SPEC §7.2) – and 40 ms keeps the onset ≤ 100 ms
    const ONSET_FRAMES: usize = 2;
    /// 240 ms below the threshold end a voiced stretch – pauses between words don't
    const HANGOVER_FRAMES: usize = 12;
    /// residual echo of Hollr's own voice must not count as speech – someone talking over it is louder
    const PLAYING_FACTOR: f32 = 2.0;

    fn new() -> Self {
        Self { history: Vec::new(), next: 0, since_update: 0, threshold: 0.01, voiced: false, above: 0, below: 0 }
    }

    fn push(&mut self, rms: f32, playing: bool) -> (bool, Option<Change>) {
        if self.history.len() < Self::FLOOR_FRAMES {
            self.history.push(rms);
        } else {
            self.history[self.next] = rms;
            self.next = (self.next + 1) % Self::FLOOR_FRAMES;
        }
        self.since_update += 1;
        if self.since_update >= 5 || self.history.len() < 25 {
            self.since_update = 0;
            self.threshold = dictation::threshold(&self.history);
        }
        let loud = rms > self.threshold * if playing { Self::PLAYING_FACTOR } else { 1.0 };
        if loud {
            self.above += 1;
            self.below = 0;
        } else {
            self.below += 1;
            self.above = 0;
        }
        if !self.voiced && self.above >= Self::ONSET_FRAMES {
            self.voiced = true;
            return (loud, Some(Change::Onset));
        }
        if self.voiced && self.below >= Self::HANGOVER_FRAMES {
            self.voiced = false;
            return (loud, Some(Change::Offset));
        }
        (loud, None)
    }

    /// the room stays known, the current stretch is forgotten (muted)
    fn interrupt(&mut self) {
        self.voiced = false;
        self.above = 0;
        self.below = 0;
    }
}

/// What the core asks for or reports.
#[derive(Debug, PartialEq)]
pub enum Out {
    /// voice began: a new utterance or speech again in the open one (SPEC `speechStarted`)
    Onset,
    /// the voiced stretch ended (the turn may still be open)
    Offset,
    Level(f32),
    Partial(String),
    /// the first words of an utterance: a barge-in is real (SPEC §7.3)
    Words(String),
    Turn { text: String, lang: Lang },
    /// transcribe the utterance's audio so far (`upto` samples)
    Transcribe { utt: u64, upto: usize, samples: Vec<f32> },
    /// SPEC §3.2: the brain decides whether an uncertain end is one
    Judge { utt: u64, round: u64, text: String, lang: Lang },
}

struct Utterance {
    id: u64,
    samples: Vec<f32>,
    /// samples up to the end of the last loud frame
    loud_end: usize,
    /// frames since that frame
    quiet: usize,
    voiced_run: usize,
    /// loud frames so far: a click or Hollr's echo has few
    loud: usize,
    frames: usize,
    text: String,
    lang: Lang,
    /// samples the text covers
    upto: usize,
    in_flight: bool,
    words: bool,
    /// turnSilenceMs passed: check as soon as the text covers the speech
    check: bool,
    /// turnMaxSilenceMs passed: any text ends the turn
    forced: bool,
    /// bumped when speech resumes: a judgement asked for before is void
    round: u64,
    judging: bool,
}

pub struct Core {
    vad: Vad,
    preroll: VecDeque<Vec<f32>>,
    open: Option<Utterance>,
    last_id: u64,
    frames: usize,
    lang: Lang,
    /// loud frames of the utterance closed last (its turn is handled after the close)
    closed_loud: usize,
}

fn rms(frame: &[f32]) -> f32 {
    (frame.iter().map(|s| s * s).sum::<f32>() / frame.len().max(1) as f32).sqrt()
}

impl Core {
    pub fn new(lang: Lang) -> Self {
        Self { vad: Vad::new(), preroll: VecDeque::new(), open: None, last_id: 0, frames: 0, lang, closed_loud: 0 }
    }

    /// One 20 ms frame; `playing` = Hollr is speaking (the threshold rises against residual echo).
    pub fn frame(&mut self, frame: &[f32], playing: bool) -> Vec<Out> {
        let level = rms(frame);
        let mut out = Vec::new();
        self.frames += 1;
        let (loud, change) = self.vad.push(level, playing);
        if let Some(u) = &mut self.open {
            u.samples.extend_from_slice(frame);
            u.frames += 1;
            if change == Some(Change::Onset) {
                u.voiced_run = 0;
                u.round += 1;
                u.check = false;
                u.forced = false;
                u.judging = false;
                out.push(Out::Onset);
            }
        } else if change == Some(Change::Onset) {
            self.last_id += 1;
            let mut samples: Vec<f32> = self.preroll.iter().flatten().copied().collect();
            samples.extend_from_slice(frame);
            self.open = Some(Utterance {
                id: self.last_id,
                loud_end: samples.len(),
                samples,
                quiet: 0,
                voiced_run: 0,
                loud: 0,
                frames: 1,
                text: String::new(),
                lang: self.lang,
                upto: 0,
                in_flight: false,
                words: false,
                check: false,
                forced: false,
                round: 0,
                judging: false,
            });
            out.push(Out::Onset);
        }
        if change == Some(Change::Offset) {
            out.push(Out::Offset);
        }
        self.preroll.push_back(frame.to_vec());
        if self.preroll.len() > PREROLL_FRAMES {
            self.preroll.pop_front();
        }
        if let Some(u) = &mut self.open {
            if self.vad.voiced && loud {
                u.loud += 1;
                u.loud_end = u.samples.len();
                u.quiet = 0;
            } else {
                u.quiet += 1;
            }
            if self.vad.voiced {
                u.voiced_run += 1;
                // first words for a barge-in (SPEC §7.3), then a partial every 500 ms
                if u.voiced_run == BARGE_CONFIRM_MS / FRAME_MS || u.frames % TICK_FRAMES == 0 {
                    Self::request(u, &mut out);
                }
            }
            match u.quiet * FRAME_MS {
                SPECULATIVE_MS => Self::request(u, &mut out),
                TURN_SILENCE_MS => {
                    u.check = true;
                    self.check(&mut out);
                }
                TURN_MAX_SILENCE_MS => {
                    u.forced = true;
                    self.check(&mut out);
                }
                _ => {}
            }
        }
        if self.frames % LEVEL_EVERY == 0 {
            out.push(Out::Level(level));
        }
        out
    }

    fn request(u: &mut Utterance, out: &mut Vec<Out>) {
        if u.in_flight || u.upto == u.samples.len() {
            return;
        }
        u.in_flight = true;
        out.push(Out::Transcribe { utt: u.id, upto: u.samples.len(), samples: u.samples.clone() });
    }

    /// A transcription of utterance `utt` up to `upto` samples is back.
    pub fn transcribed(&mut self, utt: u64, upto: usize, text: String, lang: Lang) -> Vec<Out> {
        let mut out = Vec::new();
        let Some(u) = self.open.as_mut().filter(|u| u.id == utt) else { return out };
        u.in_flight = false;
        if upto >= u.upto {
            u.upto = upto;
            u.lang = lang;
            if !text.is_empty() && text != u.text {
                out.push(Out::Partial(text.clone()));
            }
            u.text = text;
        }
        if !u.words && !u.text.is_empty() {
            u.words = true;
            out.push(Out::Words(u.text.clone()));
        }
        if u.check || u.forced {
            self.check(&mut out);
        } else if self.vad.voiced && u.samples.len() - u.upto >= TICK_FRAMES * FRAME {
            // speech went on while this one ran: catch up at once
            Self::request(u, &mut out);
        }
        out
    }

    /// SPEC §3 once the text covers everything said: empty → listen on, sure → turn, uncertain → the brain.
    fn check(&mut self, out: &mut Vec<Out>) {
        let Some(u) = self.open.as_mut() else { return };
        if u.judging {
            return;
        }
        if u.upto < u.loud_end {
            Self::request(u, out);
            return;
        }
        match turn::classify(&u.text, u.lang) {
            TurnEnd::Empty => {
                // noise, a cough: forgotten once it is clear nothing follows
                if u.forced {
                    self.open = None;
                }
            }
            TurnEnd::Uncertain if !u.forced => {
                u.judging = true;
                out.push(Out::Judge { utt: u.id, round: u.round, text: u.text.clone(), lang: u.lang });
            }
            _ => self.close(out),
        }
    }

    /// The brain's answer for an uncertain end; void if the user spoke on since.
    pub fn judged(&mut self, utt: u64, round: u64, complete: bool) -> Vec<Out> {
        let mut out = Vec::new();
        let Some(u) = self.open.as_mut().filter(|u| u.id == utt && u.round == round && u.judging) else { return out };
        u.judging = false;
        // "fertig" → closeTurn(); not finished stays open until the user goes on or turnMaxSilenceMs
        if complete || u.forced {
            self.close(&mut out);
        }
        out
    }

    fn close(&mut self, out: &mut Vec<Out>) {
        if let Some(u) = self.open.take() {
            self.closed_loud = u.loud;
            self.lang = u.lang;
            out.push(Out::Turn { text: u.text, lang: u.lang });
        }
    }

    /// muted: the open utterance and the stretch in progress are dropped
    pub fn mute(&mut self) {
        self.open = None;
        self.preroll.clear();
        self.vad.interrupt();
    }

    /// the open utterance's id (0 = none)
    pub fn open_id(&self) -> u64 {
        self.open.as_ref().map_or(0, |u| u.id)
    }

    /// ms of loud speech in the open utterance, else in the one closed last
    pub fn loud_ms(&self) -> usize {
        self.open.as_ref().map_or(self.closed_loud, |u| u.loud) * FRAME_MS
    }
}

// ------------------------------------------------------------ the running listener

enum Msg {
    Frame(Vec<f32>),
    Heard { utt: u64, upto: usize, text: String, lang: Lang },
    Judged { utt: u64, round: u64, complete: bool },
    Mute(bool),
    Stop,
}

/// What the listener needs from the session.
pub struct Hooks {
    pub emit: Emit,
    pub speaker: Arc<Speaker>,
    /// SPEC §3.2 within 400 ms (false on timeout, or while the brain is still loading)
    pub judge: Arc<dyn Fn(&str, Lang) -> bool + Send + Sync>,
}

pub struct ListenOptions {
    /// Whisper's language: "de", "en" or "auto" (then each utterance's own, SPEC §9)
    pub language: String,
    pub vocabulary: Vec<String>,
    /// the language until the first utterance says otherwise
    pub lang: Lang,
}

/// The listener: its inbox exists from the start, so the microphone can run (and its frames wait) while Whisper loads.
pub struct Listening {
    tx: Sender<Msg>,
    rx: Mutex<Option<Receiver<Msg>>>,
    /// the listener, then Whisper: stopped in this order, Whisper's state is freed before `stop` returns (Metal
    /// aborts the process at exit when a state is still alive)
    threads: Mutex<Vec<JoinHandle<()>>>,
}

impl Listening {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel();
        Self { tx, rx: Mutex::new(Some(rx)), threads: Mutex::new(Vec::new()) }
    }

    /// For `VoiceAudio::start`: 16 kHz frames in whatever size the backend delivers.
    pub fn sink(&self) -> Box<dyn Fn(&[i16]) + Send> {
        let tx = self.tx.clone();
        Box::new(move |pcm: &[i16]| {
            let _ = tx.send(Msg::Frame(pcm.iter().map(|s| *s as f32 / 32768.0).collect()));
        })
    }

    /// Starts listening (once) with the loaded Whisper model.
    pub fn run(&self, ctx: &WhisperContext, options: ListenOptions, hooks: Hooks) -> anyhow::Result<()> {
        let rx = self.rx.lock().unwrap().take().ok_or_else(|| anyhow::anyhow!("listening already runs"))?;
        let (work_tx, work_rx) = mpsc::channel::<(u64, usize, Vec<f32>)>();
        let state = ctx.create_state().map_err(|e| anyhow::anyhow!("Whisper: {e}"))?;
        let heard = self.tx.clone();
        let lang = options.lang;
        // SPEC §9: Whisper asks with it, turns set it
        let lock = Arc::new(Mutex::new(turn::LangLock::new(&options.language, lang)));
        let locked = lock.clone();
        let whisper = std::thread::Builder::new().name("voice-whisper".into()).spawn(move || whisper(state, options, work_rx, heard, locked))?;
        let judged = self.tx.clone();
        let listen = std::thread::Builder::new().name("voice-listen".into()).spawn(move || run(Core::new(lang), rx, judged, work_tx, hooks, lock))?;
        *self.threads.lock().unwrap() = vec![listen, whisper];
        Ok(())
    }

    pub fn set_muted(&self, on: bool) {
        let _ = self.tx.send(Msg::Mute(on));
    }

    pub fn stop(&self) {
        let _ = self.tx.send(Msg::Stop);
        // the listener's end drops Whisper's inbox, which ends Whisper after the piece it works on
        for t in self.threads.lock().unwrap().drain(..) {
            let _ = t.join();
        }
    }
}

fn run(mut core: Core, rx: Receiver<Msg>, back: Sender<Msg>, work: Sender<(u64, usize, Vec<f32>)>, hooks: Hooks, lock: Arc<Mutex<turn::LangLock>>) {
    let mut pending: Vec<f32> = Vec::new();
    let mut muted = false;
    // the utterance that began while Hollr spoke (or just after): its words may be Hollr's own echo
    let mut utt = 0;
    let mut suspect = false;
    // SPEC §7 self-echo guard: an utterance that began while Hollr spoke and says Hollr's own words neither stops
    // the output nor becomes a turn
    let own = |suspect: bool, loud_ms: usize, text: &str| {
        let weak = loud_ms < if suspect { MIN_LOUD_MS_OVER_HOLLR } else { MIN_LOUD_MS };
        let own = weak || (suspect && hooks.speaker.echoes(text));
        if own {
            crate::diag::write(&format!("voice: dropped as echo or noise ({loud_ms} ms loud): {text}"));
        }
        own
    };
    for msg in rx {
        let outs = match msg {
            Msg::Stop => break,
            Msg::Mute(on) => {
                muted = on;
                pending.clear();
                if on {
                    core.mute();
                }
                continue;
            }
            Msg::Frame(_) if muted => continue,
            Msg::Frame(pcm) => {
                pending.extend_from_slice(&pcm);
                let mut outs = Vec::new();
                let mut at = 0;
                while pending.len() - at >= FRAME {
                    outs.extend(core.frame(&pending[at..at + FRAME], hooks.speaker.playing()));
                    at += FRAME;
                }
                pending.drain(..at);
                outs
            }
            Msg::Heard { utt, upto, text, lang } => core.transcribed(utt, upto, text, lang),
            Msg::Judged { utt, round, complete } => core.judged(utt, round, complete),
        };
        for out in outs {
            match out {
                Out::Onset => {
                    if core.open_id() != utt {
                        utt = core.open_id();
                        suspect = hooks.speaker.spoke_within(ECHO_AFTER);
                    }
                    // duck first (SPEC §7.1 ≤ 200 ms), then tell the frontend
                    hooks.speaker.on_onset();
                    (hooks.emit)(json!({ "t": "speechStarted" }));
                }
                Out::Offset => (hooks.emit)(json!({ "t": "speechEnded" })),
                Out::Level(input) => (hooks.emit)(json!({ "t": "levels", "input": input, "output": hooks.speaker.output_level() })),
                Out::Partial(text) if own(suspect, core.loud_ms(), &text) => {}
                Out::Partial(text) => (hooks.emit)(json!({ "t": "partial", "text": text })),
                Out::Words(text) if own(suspect, core.loud_ms(), &text) => {}
                Out::Words(text) => {
                    hooks.speaker.on_words();
                    (hooks.emit)(json!({ "t": "wordsConfirmed", "text": text }));
                }
                Out::Turn { text, .. } if own(suspect, core.loud_ms(), &text) => {}
                Out::Turn { text, lang } => {
                    lock.lock().unwrap().heard(lang);
                    (hooks.emit)(json!({ "t": "turnEnded", "text": text, "lang": lang }));
                }
                Out::Transcribe { utt, upto, samples } => {
                    let _ = work.send((utt, upto, samples));
                }
                Out::Judge { utt, round, text, lang } => {
                    let (judge, back) = (hooks.judge.clone(), back.clone());
                    std::thread::spawn(move || {
                        let complete = judge(&text, lang);
                        let _ = back.send(Msg::Judged { utt, round, complete });
                    });
                }
            }
        }
    }
}

/// Whisper's well-known inventions on noise and silence (subtitle credits from its training data).
fn invented(text: &str) -> bool {
    let lower = text.to_lowercase();
    ["untertitel", "amara.org", "vielen dank fürs zuschauen", "thanks for watching", "thank you for watching", "copyright"]
        .iter()
        .any(|w| lower.contains(w))
}

fn whisper(mut state: whisper_rs::WhisperState, options: ListenOptions, work: Receiver<(u64, usize, Vec<f32>)>, back: Sender<Msg>, lock: Arc<Mutex<turn::LangLock>>) {
    for (utt, upto, samples) in work {
        let started = Instant::now();
        let language = lock.lock().unwrap().whisper();
        // greedy without fallbacks: a partial that is late is worth less than one that is a little off
        let o = Options { language, vocabulary: &options.vocabulary, context: "", fallbacks: 0 };
        let text = match dictation::transcribe(&mut state, &samples, &o, None) {
            Ok(text) if !invented(&text) => text,
            Ok(_) => String::new(),
            Err(e) => {
                crate::diag::write(&format!("voice whisper: {e:#}"));
                String::new()
            }
        };
        let named = (language == "auto")
            .then(|| whisper_rs::get_lang_str(state.full_lang_id_from_state()))
            .flatten()
            .and_then(|l| match l {
                "de" => Some(Lang::De),
                "en" => Some(Lang::En),
                _ => None,
            });
        let lang = lock.lock().unwrap().lang_of(&text, named);
        if started.elapsed().as_millis() > 800 {
            crate::diag::write(&format!("voice whisper: {} ms for {:.1} s", started.elapsed().as_millis(), samples.len() as f32 / RATE as f32));
        }
        if back.send(Msg::Heard { utt, upto, text, lang }).is_err() {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn noise(frames: usize, amp: f32) -> Vec<Vec<f32>> {
        // a room is never silent; a deterministic hiss keeps the threshold where real rooms put it
        (0..frames).map(|f| (0..FRAME).map(|i| amp * (((f * FRAME + i) as f32) * 1.3).sin()).collect()).collect()
    }

    fn voice(frames: usize) -> Vec<Vec<f32>> {
        (0..frames).map(|f| (0..FRAME).map(|i| 0.3 * (((f * FRAME + i) as f32) * 0.07).sin()).collect()).collect()
    }

    /// Feeds frames, answering transcriptions with `text` at once; returns (frame index, out) pairs.
    fn drive(core: &mut Core, frames: Vec<Vec<f32>>, start: usize, text: &str) -> Vec<(usize, Out)> {
        let mut log = Vec::new();
        for (i, f) in frames.iter().enumerate() {
            let mut queue: VecDeque<Out> = core.frame(f, false).into();
            while let Some(o) = queue.pop_front() {
                match o {
                    Out::Transcribe { utt, upto, .. } => queue.extend(core.transcribed(utt, upto, text.to_string(), Lang::De)),
                    Out::Level(_) => {}
                    o => log.push((start + i, o)),
                }
            }
        }
        log
    }

    fn settle(core: &mut Core) {
        drive(core, noise(100, 0.002), 0, "");
    }

    #[test]
    fn onset_within_100_ms() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        let log = drive(&mut core, voice(10), 0, "");
        let onset = log.iter().find(|(_, o)| *o == Out::Onset).map(|(i, _)| *i).unwrap();
        // frame i ends at (i + 1) × 20 ms
        assert!((onset + 1) * FRAME_MS <= 100, "onset after {} ms", (onset + 1) * FRAME_MS);
    }

    #[test]
    fn complete_sentence_ends_after_700_ms() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        let mut frames = voice(50);
        frames.extend(noise(60, 0.002));
        let log = drive(&mut core, frames, 0, "Bau die Chatliste mit Archiv.");
        assert!(log.iter().any(|(_, o)| matches!(o, Out::Words(_))));
        let (at, turn) = log.iter().find(|(_, o)| matches!(o, Out::Turn { .. })).unwrap();
        assert_eq!(*turn, Out::Turn { text: "Bau die Chatliste mit Archiv.".into(), lang: Lang::De });
        // speech ends with frame 49; the last loud frame is a little later (the sine fades into the hiss)
        let silence_ms = (at - 49) * FRAME_MS;
        assert!((TURN_SILENCE_MS..TURN_SILENCE_MS + 100).contains(&silence_ms), "turn after {silence_ms} ms of silence");
    }

    #[test]
    fn uncertain_end_asks_the_brain_and_closes_on_yes() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        let mut frames = voice(30);
        frames.extend(noise(40, 0.002));
        let log = drive(&mut core, frames, 0, "Bau die Chatliste und");
        let judge = log.iter().find_map(|(_, o)| match o {
            Out::Judge { utt, round, text, .. } => Some((*utt, *round, text.clone())),
            _ => None,
        });
        let (utt, round, text) = judge.expect("uncertain → brain");
        assert_eq!(text, "Bau die Chatliste und");
        assert!(!log.iter().any(|(_, o)| matches!(o, Out::Turn { .. })));
        assert_eq!(core.judged(utt, round, true), vec![Out::Turn { text, lang: Lang::De }]);
    }

    #[test]
    fn not_finished_waits_for_more_and_the_next_end_carries_all() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        let mut frames = voice(30);
        frames.extend(noise(40, 0.002));
        let log = drive(&mut core, frames, 0, "Bau die Chatliste und");
        let (utt, round) = log.iter().find_map(|(_, o)| if let Out::Judge { utt, round, .. } = o { Some((*utt, *round)) } else { None }).unwrap();
        assert!(core.judged(utt, round, false).is_empty());
        let mut more = voice(30);
        more.extend(noise(50, 0.002));
        let log = drive(&mut core, more, 0, "Bau die Chatliste und das Archiv.");
        let turns: Vec<_> = log.iter().filter(|(_, o)| matches!(o, Out::Turn { .. })).collect();
        assert_eq!(turns.len(), 1);
        assert_eq!(turns[0].1, Out::Turn { text: "Bau die Chatliste und das Archiv.".into(), lang: Lang::De });
    }

    #[test]
    fn late_judgement_after_more_speech_is_void_and_max_silence_ends_anyway() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        let mut frames = voice(30);
        frames.extend(noise(40, 0.002));
        let log = drive(&mut core, frames, 0, "Nimm die zweite Option, äh,");
        let (utt, round) = log.iter().find_map(|(_, o)| if let Out::Judge { utt, round, .. } = o { Some((*utt, *round)) } else { None }).unwrap();
        // the user goes on before the brain answers: its "yes" no longer counts
        drive(&mut core, voice(10), 0, "Nimm die zweite Option, äh,");
        assert!(core.judged(utt, round, true).is_empty());
        // still ending on "äh": the brain says no, and after 2 s of silence it ends regardless
        let log = drive(&mut core, noise(50, 0.002), 0, "Nimm die zweite Option, äh,");
        let (utt, round) = log.iter().find_map(|(_, o)| if let Out::Judge { utt, round, .. } = o { Some((*utt, *round)) } else { None }).unwrap();
        assert!(core.judged(utt, round, false).is_empty());
        let log = drive(&mut core, noise(70, 0.002), 0, "Nimm die zweite Option, äh,");
        assert!(log.iter().any(|(_, o)| matches!(o, Out::Turn { .. })), "turnMaxSilenceMs ends it: {log:?}");
        // a judgement still out when turnMaxSilenceMs passes: its "no" ends the turn too
        let mut frames = voice(30);
        frames.extend(noise(110, 0.002));
        let log = drive(&mut core, frames, 0, "Bau das und");
        let (utt, round) = log.iter().find_map(|(_, o)| if let Out::Judge { utt, round, .. } = o { Some((*utt, *round)) } else { None }).unwrap();
        assert_eq!(core.judged(utt, round, false), vec![Out::Turn { text: "Bau das und".into(), lang: Lang::De }]);
    }

    #[test]
    fn noise_without_words_is_no_turn() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        let mut frames = voice(8);
        frames.extend(noise(120, 0.002));
        let log = drive(&mut core, frames, 0, "");
        assert!(log.iter().any(|(_, o)| *o == Out::Onset));
        assert!(!log.iter().any(|(_, o)| matches!(o, Out::Turn { .. } | Out::Words(_) | Out::Judge { .. })));
        assert!(core.open.is_none(), "forgotten after turnMaxSilenceMs");
    }

    #[test]
    fn muted_forgets_the_utterance() {
        let mut core = Core::new(Lang::De);
        settle(&mut core);
        drive(&mut core, voice(10), 0, "");
        core.mute();
        let log = drive(&mut core, noise(60, 0.002), 0, "Hallo.");
        assert!(log.is_empty());
    }

    #[test]
    fn invented_credits_are_dropped() {
        assert!(invented("Untertitel im Auftrag des ZDF, 2021"));
        assert!(!invented("Lies die Antwort vor"));
    }
}
