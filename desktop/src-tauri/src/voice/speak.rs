//! Speaking during a conversation (SPEC §5, §7): sentences become 24 kHz PCM – Phonon streamed while it generates,
//! else the system voice rendered whole (speech.rs' engine choice and the Vorlesen settings) – and go through
//! `VoiceAudio`, whose echo canceller knows them. Fillers are rendered once at the start and played from memory.
//!
//! Every output carries the frontend's id as its audio tag; a monitor reads the played samples per tag for the
//! `spoken` events (started / finished / interrupted with `SpokenProgress`). Barge-in on the audio side lives here
//! too, so it does not wait for the frontend: voice while Hollr speaks ducks at once, words stop the output, and
//! no words within a second bring the volume back (SPEC §7, a false start).

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Result, bail};
use phonon_core::{Loaded, local_models, model_dir};
use serde::Serialize;
use serde_json::json;

use super::{Emit, Lang, VoiceAudio, turn};
use crate::speech::{self, Choice};

pub type Audio = Arc<Mutex<Box<dyn VoiceAudio>>>;

const RATE: usize = phonon_core::OUTPUT_RATE as usize;
/// no words within this long after a duck: it was a cough, the volume comes back (SPEC §7.2)
const RESTORE_AFTER: Duration = Duration::from_millis(1000);
/// how often the played samples are read
const MONITOR: Duration = Duration::from_millis(30);
/// speech rate for the progress of an output that is still being generated (characters per second)
const CHARS_PER_SECOND: usize = 14;
/// 100 ms: the size of the pieces speech goes to the speaker in
const PIECE: usize = RATE / 10;
/// an output whose played count stalls counts as finished this long after its audio should have ended
const STALL_GRACE: Duration = Duration::from_secs(2);

/// Text → 24 kHz PCM, chunk by chunk, until `stop`.
pub trait Synthesizer: Send + Sync {
    fn synthesize(&self, text: &str, lang: Lang, stop: &AtomicBool, on_pcm: &mut dyn FnMut(&[i16])) -> Result<()>;
    /// Looks at the installed models again (one was downloaded mid-call); true when a language's voice changed.
    fn reload(&self) -> bool {
        false
    }
}

/// What the Vorlesen settings say about the voice (speech.svelte.ts → `voice_start`).
#[derive(Clone, Debug, serde::Deserialize)]
pub struct VoiceSettings {
    /// "auto" (Phonon when it can) or "system"
    pub engine: String,
    pub model: Option<String>,
    /// Phonon voice per language ("" = the model's own)
    #[serde(default)]
    pub voices: HashMap<String, String>,
    pub speed: f32,
}

/// Phonon or the system voice, chosen per language at the start and again when a model arrives mid-call (SPEC §10).
pub struct Voices {
    dir: PathBuf,
    loaded: Loaded,
    /// de, en
    choices: Mutex<(Option<Choice>, Option<Choice>)>,
    settings: VoiceSettings,
}

impl Voices {
    pub fn new(dir: PathBuf, loaded: Loaded, settings: VoiceSettings) -> Self {
        let choices = Mutex::new(Self::choose(&dir, &settings));
        Self { dir, loaded, choices, settings }
    }

    fn choose(dir: &std::path::Path, settings: &VoiceSettings) -> (Option<Choice>, Option<Choice>) {
        let models = local_models(dir);
        let choose = |lang: &str| speech::choose(&models, &settings.engine, settings.model.as_deref(), lang, speech::SYSTEM_VOICE);
        (choose("de"), choose("en"))
    }

    /// something can speak both languages
    pub fn available(&self) -> bool {
        let c = self.choices.lock().unwrap();
        c.0.is_some() && c.1.is_some()
    }

    fn speed(&self) -> f32 {
        if self.settings.speed.is_finite() { self.settings.speed.clamp(0.5, 2.0) } else { 1.0 }
    }

    fn choice(&self, lang: Lang) -> Option<Choice> {
        let c = self.choices.lock().unwrap();
        match lang {
            Lang::De => c.0.clone(),
            Lang::En => c.1.clone(),
        }
    }

    /// Loads Phonon ahead of the first sentence.
    pub fn prewarm(&self) {
        for lang in [Lang::De, Lang::En] {
            if let Some(Choice::Phonon(id)) = self.choice(lang)
                && let Ok(path) = model_dir(&self.dir, &id)
            {
                let _ = self.loaded.get(&path, self.speed());
            }
        }
    }
}

impl Synthesizer for Voices {
    fn synthesize(&self, text: &str, lang: Lang, stop: &AtomicBool, on_pcm: &mut dyn FnMut(&[i16])) -> Result<()> {
        let code = lang_code(lang);
        match self.choice(lang) {
            Some(Choice::Phonon(id)) => {
                let synth = self.loaded.get(&model_dir(&self.dir, &id)?, self.speed())?;
                let voice = self.settings.voices.get(code).map(String::as_str);
                phonon_core::synthesize(&synth, &self.dir, text, code, voice, || stop.load(Ordering::Relaxed), |pcm| on_pcm(pcm))?;
                Ok(())
            }
            Some(Choice::System) => {
                let pcm = speech::render_system(text, code, self.speed())?;
                if !stop.load(Ordering::Relaxed) {
                    on_pcm(&pcm);
                }
                Ok(())
            }
            None => bail!("Kein Phonon-Modell für diese Sprache und keine Systemstimme – Einstellungen › Vorlesen."),
        }
    }

    /// The new model is loaded before it takes over, so the sentences meanwhile keep the old voice.
    fn reload(&self) -> bool {
        let fresh = Self::choose(&self.dir, &self.settings);
        if *self.choices.lock().unwrap() == fresh {
            return false;
        }
        for choice in [&fresh.0, &fresh.1].into_iter().flatten() {
            if let Choice::Phonon(id) = choice
                && let Ok(path) = model_dir(&self.dir, id)
            {
                let _ = self.loaded.get(&path, self.speed());
            }
        }
        *self.choices.lock().unwrap() = fresh;
        true
    }
}

pub fn lang_code(lang: Lang) -> &'static str {
    match lang {
        Lang::De => "de",
        Lang::En => "en",
    }
}

/// SPEC §7.3: which output, and how much of it was heard.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpokenProgress {
    pub id: u64,
    pub spoken_chars: usize,
    pub total_chars: usize,
}

struct Output {
    id: u64,
    chars: usize,
    enqueued: usize,
    generating: bool,
    started: bool,
    stop: Arc<AtomicBool>,
    /// generation ended: from here the audio plays out
    done_at: Option<Instant>,
}

impl Output {
    fn progress(&self, played: usize) -> SpokenProgress {
        // still generating: the total is not known yet, estimated from the text
        let total = if self.generating { self.enqueued.max(self.chars * RATE / CHARS_PER_SECOND) } else { self.enqueued };
        let spoken = if total == 0 { 0 } else { (self.chars * played.min(total)) / total };
        SpokenProgress { id: self.id, spoken_chars: spoken, total_chars: self.chars }
    }
}

enum Job {
    Speak { id: u64, text: String, lang: Lang },
    Pcm { id: u64, pcm: Arc<Vec<i16>> },
}

/// A sentence Hollr said (or is saying) – for the self-echo guard.
struct Said {
    id: u64,
    text: String,
    /// when it stopped being audible; None while queued or playing
    ended: Option<Instant>,
}

/// how long a sentence can still come back as echo in a transcript (the turn end comes ≥ 700 ms after the speech)
const ECHO_MEMORY: Duration = Duration::from_secs(10);

struct Inner {
    audio: Audio,
    synth: Box<dyn Synthesizer>,
    /// one synthesis at a time (fillers rendering at the start, sentences)
    synthesizing: Mutex<()>,
    emit: Emit,
    outputs: Mutex<Vec<Output>>,
    fillers: Mutex<HashMap<String, Arc<Vec<i16>>>>,
    ducked: Mutex<Option<Instant>>,
    playing: AtomicBool,
    level: AtomicU32,
    closing: AtomicBool,
    said: Mutex<Vec<Said>>,
}

pub struct Speaker {
    inner: Arc<Inner>,
    jobs: Mutex<Option<Sender<Job>>>,
}

impl Speaker {
    pub fn new(audio: Audio, synth: Box<dyn Synthesizer>, emit: Emit) -> Arc<Self> {
        let inner = Arc::new(Inner {
            audio,
            synth,
            synthesizing: Mutex::new(()),
            emit,
            outputs: Mutex::new(Vec::new()),
            fillers: Mutex::new(HashMap::new()),
            ducked: Mutex::new(None),
            playing: AtomicBool::new(false),
            level: AtomicU32::new(0),
            closing: AtomicBool::new(false),
            said: Mutex::new(Vec::new()),
        });
        let (tx, rx) = mpsc::channel();
        let worker = inner.clone();
        std::thread::Builder::new().name("voice-speak".into()).spawn(move || worker.work(rx)).expect("speaker thread");
        let monitor = inner.clone();
        std::thread::Builder::new().name("voice-played".into()).spawn(move || monitor.monitor()).expect("monitor thread");
        Arc::new(Self { inner, jobs: Mutex::new(Some(tx)) })
    }

    fn submit(&self, id: u64, text: &str, job: Job) {
        {
            let mut said = self.inner.said.lock().unwrap();
            said.retain(|s| s.ended.is_none_or(|at| at.elapsed() < ECHO_MEMORY));
            said.push(Said { id, text: text.to_string(), ended: None });
        }
        let chars = text.chars().count();
        self.inner.outputs.lock().unwrap().push(Output { id, chars, enqueued: 0, generating: true, started: false, stop: Arc::new(AtomicBool::new(false)), done_at: None });
        if let Some(jobs) = self.jobs.lock().unwrap().as_ref() {
            let _ = jobs.send(job);
        }
    }

    /// Speaks `text` after what is already queued.
    pub fn speak(&self, id: u64, text: &str, lang: Lang) {
        self.submit(id, text, Job::Speak { id, text: text.to_string(), lang });
    }

    /// A pre-rendered filler; spoken like any sentence if it isn't rendered (yet).
    pub fn play_filler(&self, id: u64, key: &str, text: &str, lang: Lang) {
        let pcm = self.inner.fillers.lock().unwrap().get(key).cloned();
        match pcm {
            Some(pcm) => self.submit(id, text, Job::Pcm { id, pcm }),
            None => self.speak(id, text, lang),
        }
    }

    /// Hollr is speaking or stopped at most `within` ago: speech beginning now may be its echo.
    pub fn spoke_within(&self, within: Duration) -> bool {
        self.playing() || self.inner.said.lock().unwrap().iter().any(|s| s.ended.is_none_or(|at| at.elapsed() <= within))
    }

    /// `heard` is what Hollr says or said lately (turn::is_echo).
    pub fn echoes(&self, heard: &str) -> bool {
        self.inner.said.lock().unwrap().iter().any(|s| s.ended.is_none_or(|at| at.elapsed() < ECHO_MEMORY) && turn::is_echo(heard, &s.text))
    }

    /// SPEC §5: every filler of the conversation's language, rendered once; returns how many are ready.
    pub fn render_fillers(&self, items: &[(String, String, Lang)]) -> usize {
        let mut done = 0;
        for (key, text, lang) in items {
            if self.inner.closing.load(Ordering::Relaxed) {
                break;
            }
            if self.inner.fillers.lock().unwrap().contains_key(key) {
                done += 1;
                continue;
            }
            let mut pcm = Vec::new();
            let stop = AtomicBool::new(false);
            let rendered = {
                let _one = self.inner.synthesizing.lock().unwrap();
                self.inner.synth.synthesize(text, *lang, &stop, &mut |chunk| pcm.extend_from_slice(chunk))
            };
            match rendered {
                Ok(()) => {
                    self.inner.fillers.lock().unwrap().insert(key.clone(), Arc::new(pcm));
                    done += 1;
                }
                Err(e) => crate::diag::write(&format!("voice filler {key}: {e:#}")),
            }
        }
        done
    }

    /// SPEC §10: a Phonon model arrived mid-call – the voice switches and the fillers are rendered again
    /// (`render_fillers`); true when a voice changed.
    pub fn reload_voices(&self) -> bool {
        let changed = self.inner.synth.reload();
        if changed {
            self.inner.fillers.lock().unwrap().clear();
        }
        changed
    }

    /// Hollr's voice is audible (or about to be)
    pub fn playing(&self) -> bool {
        self.inner.playing.load(Ordering::Relaxed)
    }

    pub fn output_level(&self) -> f32 {
        if self.playing() { f32::from_bits(self.inner.level.load(Ordering::Relaxed)) } else { 0.0 }
    }

    /// SPEC §7.1: voice while Hollr speaks → quieter at once.
    pub fn on_onset(&self) {
        if !self.playing() {
            return;
        }
        let mut ducked = self.inner.ducked.lock().unwrap();
        if ducked.is_none() {
            self.inner.audio.lock().unwrap().set_ducked(true);
        }
        *ducked = Some(Instant::now());
    }

    /// SPEC §7.3: words during a duck → stop, queue emptied, what was heard reported.
    pub fn on_words(&self) {
        if self.inner.ducked.lock().unwrap().is_some() {
            self.stop();
        }
    }

    /// Stops all output now; every output that was not finished is reported as `interrupted` and returned.
    pub fn stop(&self) -> Vec<SpokenProgress> {
        self.inner.stop()
    }

    pub fn close(&self) {
        self.inner.closing.store(true, Ordering::Relaxed);
        self.stop();
        self.jobs.lock().unwrap().take();
    }
}

impl Inner {
    fn work(self: Arc<Self>, jobs: Receiver<Job>) {
        for job in jobs {
            let (id, stop) = {
                let id = match &job {
                    Job::Speak { id, .. } | Job::Pcm { id, .. } => *id,
                };
                let outputs = self.outputs.lock().unwrap();
                // stopped before its turn came
                let Some(o) = outputs.iter().find(|o| o.id == id) else { continue };
                (id, o.stop.clone())
            };
            let result = match job {
                Job::Pcm { pcm, .. } => {
                    self.enqueue(id, &pcm);
                    Ok(())
                }
                Job::Speak { text, lang, .. } => {
                    let _one = self.synthesizing.lock().unwrap();
                    self.synth.synthesize(&text, lang, &stop, &mut |pcm| {
                        if !stop.load(Ordering::Relaxed) {
                            self.enqueue(id, pcm)
                        }
                    })
                }
            };
            let mut outputs = self.outputs.lock().unwrap();
            match result {
                Ok(()) => {
                    if let Some(o) = outputs.iter_mut().find(|o| o.id == id) {
                        o.generating = false;
                        o.done_at = Some(Instant::now());
                    }
                }
                Err(e) => {
                    outputs.retain(|o| o.id != id);
                    self.ended(&[id]);
                    (self.emit)(json!({ "t": "spoken", "id": id, "phase": "failed", "error": format!("{e:#}") }));
                }
            }
        }
    }

    fn enqueue(&self, id: u64, pcm: &[i16]) {
        if pcm.is_empty() {
            return;
        }
        let level = (pcm.iter().map(|s| (*s as f32 / 32768.0).powi(2)).sum::<f32>() / pcm.len() as f32).sqrt();
        self.level.store(level.to_bits(), Ordering::Relaxed);
        // counted before it plays: the monitor must never see more played than queued
        if let Some(o) = self.outputs.lock().unwrap().iter_mut().find(|o| o.id == id) {
            o.enqueued += pcm.len();
        }
        self.playing.store(true, Ordering::Relaxed);
        // the macOS helper counts a buffer as played when it is through: pieces keep `started` and the progress of a
        // barge-in (SPEC §7.3) within 100 ms also for a filler or the system voice, which come as one block
        let mut audio = self.audio.lock().unwrap();
        for piece in pcm.chunks(PIECE) {
            audio.enqueue(piece, id);
        }
    }

    fn monitor(self: Arc<Self>) {
        while !self.closing.load(Ordering::Relaxed) {
            std::thread::sleep(MONITOR);
            let ids: Vec<u64> = self.outputs.lock().unwrap().iter().filter(|o| o.enqueued > 0 || !o.generating).map(|o| o.id).collect();
            // one round trip per lock: a duck (SPEC §7.1, ≤ 200 ms) must not wait behind all of them
            let played: Vec<(u64, usize)> = ids.iter().map(|id| (*id, self.audio.lock().unwrap().played_samples(*id))).collect();
            let mut events = Vec::new();
            {
                let mut outputs = self.outputs.lock().unwrap();
                for (id, played) in played {
                    let Some(o) = outputs.iter_mut().find(|o| o.id == id) else { continue };
                    if !o.started && played > 0 {
                        o.started = true;
                        events.push(json!({ "t": "spoken", "id": id, "phase": "started" }));
                    }
                    // the count can stall (the helper restarted, an enqueue went nowhere): once the audio's own length
                    // has passed it is over anyway – never stuck on „spricht“
                    let overdue = o.done_at.is_some_and(|at| at.elapsed() > Duration::from_secs_f64(o.enqueued as f64 / RATE as f64) + STALL_GRACE);
                    if !o.generating && (played >= o.enqueued || overdue) {
                        events.push(json!({ "t": "spoken", "id": id, "phase": "finished", "spokenChars": o.chars, "totalChars": o.chars }));
                        o.stop.store(true, Ordering::Relaxed);
                    }
                }
                let gone: Vec<u64> = outputs.iter().filter(|o| o.stop.load(Ordering::Relaxed)).map(|o| o.id).collect();
                self.ended(&gone);
                outputs.retain(|o| !o.stop.load(Ordering::Relaxed));
                self.playing.store(!outputs.is_empty(), Ordering::Relaxed);
            }
            let restore = {
                let mut ducked = self.ducked.lock().unwrap();
                let stale = ducked.is_some_and(|at| at.elapsed() >= RESTORE_AFTER) || (ducked.is_some() && !self.playing.load(Ordering::Relaxed));
                if stale {
                    *ducked = None;
                }
                stale
            };
            if restore {
                self.audio.lock().unwrap().set_ducked(false);
            }
            for e in events {
                (self.emit)(e);
            }
        }
    }

    fn stop(&self) -> Vec<SpokenProgress> {
        let outputs: Vec<Output> = std::mem::take(&mut *self.outputs.lock().unwrap());
        for o in &outputs {
            o.stop.store(true, Ordering::Relaxed);
        }
        self.ended(&outputs.iter().map(|o| o.id).collect::<Vec<_>>());
        let progress: Vec<SpokenProgress> = {
            let mut audio = self.audio.lock().unwrap();
            let progress = outputs.iter().map(|o| o.progress(if o.enqueued > 0 { audio.played_samples(o.id) } else { 0 })).collect();
            audio.flush();
            audio.set_ducked(false);
            progress
        };
        *self.ducked.lock().unwrap() = None;
        self.playing.store(false, Ordering::Relaxed);
        for p in &progress {
            (self.emit)(json!({ "t": "spoken", "id": p.id, "phase": "interrupted", "spokenChars": p.spoken_chars, "totalChars": p.total_chars }));
        }
        progress
    }

    /// these outputs are no longer audible
    fn ended(&self, ids: &[u64]) {
        let now = Instant::now();
        for s in self.said.lock().unwrap().iter_mut().filter(|s| ids.contains(&s.id)) {
            s.ended.get_or_insert(now);
        }
    }
}

/// Test doubles: a speaker that plays in wall time and a synthesizer without a model (also used by the session tests).
#[cfg(test)]
pub mod fake {
    use super::*;
    use anyhow::anyhow;
    use std::collections::VecDeque;

    /// Audio whose speaker plays `rate` samples per second of wall time, logging what happened to it.
    pub struct FakeAudio {
        pub log: Arc<Mutex<Vec<String>>>,
        queue: Arc<Mutex<VecDeque<(u64, usize)>>>,
        played: Arc<Mutex<HashMap<u64, usize>>>,
        pub enqueued_at: Arc<Mutex<Vec<(u64, Instant)>>>,
    }

    impl FakeAudio {
        pub fn new(rate: usize) -> Self {
            let queue: Arc<Mutex<VecDeque<(u64, usize)>>> = Default::default();
            let played: Arc<Mutex<HashMap<u64, usize>>> = Default::default();
            let (q, p) = (queue.clone(), played.clone());
            std::thread::spawn(move || {
                let step = rate / 100;
                loop {
                    std::thread::sleep(Duration::from_millis(10));
                    let mut q = q.lock().unwrap();
                    let mut left = step;
                    while left > 0 {
                        let Some((tag, n)) = q.front_mut() else { break };
                        let take = left.min(*n);
                        *n -= take;
                        left -= take;
                        *p.lock().unwrap().entry(*tag).or_default() += take;
                        if *n == 0 {
                            q.pop_front();
                        }
                    }
                }
            });
            Self { log: Default::default(), queue, played, enqueued_at: Default::default() }
        }
    }

    impl VoiceAudio for FakeAudio {
        fn start(&mut self, _on_frame: Box<dyn Fn(&[i16]) + Send>) -> Result<()> {
            Ok(())
        }
        fn enqueue(&mut self, pcm24k: &[i16], tag: u64) {
            self.enqueued_at.lock().unwrap().push((tag, Instant::now()));
            self.queue.lock().unwrap().push_back((tag, pcm24k.len()));
        }
        fn flush(&mut self) {
            self.queue.lock().unwrap().clear();
            self.log.lock().unwrap().push("flush".into());
        }
        fn set_ducked(&mut self, ducked: bool) {
            self.log.lock().unwrap().push(format!("duck {ducked}"));
        }
        fn played_samples(&self, tag: u64) -> usize {
            self.played.lock().unwrap().get(&tag).copied().unwrap_or(0)
        }
        fn stop(&mut self) {}
    }

    /// 100 samples per character, in chunks of 10 characters; "fail" fails.
    pub struct FakeSynth;

    impl Synthesizer for FakeSynth {
        fn synthesize(&self, text: &str, _lang: Lang, stop: &AtomicBool, on_pcm: &mut dyn FnMut(&[i16])) -> Result<()> {
            if text == "fail" {
                return Err(anyhow!("kaputt"));
            }
            for chunk in text.chars().collect::<Vec<_>>().chunks(10) {
                if stop.load(Ordering::Relaxed) {
                    return Ok(());
                }
                on_pcm(&vec![1000; chunk.len() * 100]);
            }
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::fake::*;
    use super::*;

    fn setup(rate: usize) -> (Arc<Speaker>, Arc<Mutex<Vec<String>>>, Arc<Mutex<Vec<serde_json::Value>>>, Arc<Mutex<Vec<(u64, Instant)>>>) {
        let audio = FakeAudio::new(rate);
        let (log, enqueued) = (audio.log.clone(), audio.enqueued_at.clone());
        let events: Arc<Mutex<Vec<serde_json::Value>>> = Default::default();
        let sink = events.clone();
        let emit: Emit = Arc::new(move |v| sink.lock().unwrap().push(v));
        (Speaker::new(Arc::new(Mutex::new(Box::new(audio))), Box::new(FakeSynth), emit), log, events, enqueued)
    }

    fn until(what: &str, mut f: impl FnMut() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !f() {
            assert!(Instant::now() < deadline, "timed out waiting for {what}");
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    fn phases(events: &Arc<Mutex<Vec<serde_json::Value>>>, id: u64) -> Vec<String> {
        events.lock().unwrap().iter().filter(|e| e["id"] == id).map(|e| e["phase"].as_str().unwrap().to_string()).collect()
    }

    #[test]
    fn speaks_in_order_and_reports() {
        let (speaker, _, events, _) = setup(240_000);
        speaker.speak(1, "Okay, gebe ich weiter.", Lang::De);
        speaker.speak(2, "Er liest die Tests.", Lang::De);
        until("both finished", || phases(&events, 2).contains(&"finished".to_string()));
        assert_eq!(phases(&events, 1), ["started", "finished"]);
        assert_eq!(phases(&events, 2), ["started", "finished"]);
        assert!(!speaker.playing());
        let first = events.lock().unwrap().iter().position(|e| e["id"] == 1 && e["phase"] == "finished").unwrap();
        let second = events.lock().unwrap().iter().position(|e| e["id"] == 2 && e["phase"] == "started").unwrap();
        assert!(first <= second + 1);
    }

    #[test]
    fn filler_from_memory_starts_at_once() {
        let (speaker, _, events, enqueued) = setup(24_000);
        let ready = speaker.render_fillers(&[("ack_task:de:0".into(), "Okay, gebe ich weiter.".into(), Lang::De), ("x".into(), "fail".into(), Lang::De)]);
        assert_eq!(ready, 1);
        let asked = Instant::now();
        speaker.play_filler(7, "ack_task:de:0", "Okay, gebe ich weiter.", Lang::De);
        until("enqueued", || !enqueued.lock().unwrap().is_empty());
        let latency = enqueued.lock().unwrap()[0].1.duration_since(asked);
        eprintln!("filler: play_filler → audio enqueue {latency:?}");
        assert!(latency < Duration::from_millis(20), "{latency:?}");
        until("started", || phases(&events, 7).contains(&"started".to_string()));
    }

    #[test]
    fn barge_in_ducks_then_words_stop_with_progress() {
        let (speaker, log, events, _) = setup(24_000);
        let text = "Ich lese dir jetzt die ganze Antwort von omp vor, das dauert eine Weile.";
        speaker.speak(3, text, Lang::De);
        until("playing", || phases(&events, 3).contains(&"started".to_string()));
        std::thread::sleep(Duration::from_millis(100));
        let t = Instant::now();
        speaker.on_onset();
        let duck = t.elapsed();
        eprintln!("duck: onset → set_ducked {duck:?}");
        assert!(duck < Duration::from_millis(200));
        assert_eq!(log.lock().unwrap().last().unwrap(), "duck true");
        std::thread::sleep(Duration::from_millis(200));
        let t = Instant::now();
        speaker.on_words();
        eprintln!("stop: words → flushed {:?}", t.elapsed());
        assert!(log.lock().unwrap().ends_with(&["flush".to_string(), "duck false".to_string()]));
        let interrupted = events.lock().unwrap().iter().find(|e| e["phase"] == "interrupted").cloned().unwrap();
        let spoken = interrupted["spokenChars"].as_u64().unwrap() as usize;
        // ~300 ms at 100 samples per character and 24 000 per second: about 72 characters were heard, of ~72
        assert!(spoken > 40 && spoken <= text.chars().count(), "{spoken}");
        assert!(!speaker.playing());
    }

    #[test]
    fn false_start_restores_the_volume_after_a_second() {
        let (speaker, log, events, _) = setup(2_400);
        speaker.speak(4, &"x".repeat(100), Lang::De);
        until("playing", || phases(&events, 4).contains(&"started".to_string()));
        speaker.on_onset();
        std::thread::sleep(Duration::from_millis(900));
        assert_eq!(log.lock().unwrap().as_slice(), ["duck true"]);
        until("restored", || log.lock().unwrap().last().map(String::as_str) == Some("duck false"));
        assert!(phases(&events, 4) == ["started"], "still speaking");
        // words after the restore are a new utterance, not a barge-in on this duck
        speaker.on_words();
        assert!(!log.lock().unwrap().contains(&"flush".to_string()));
        speaker.close();
    }

    #[test]
    fn remembers_what_it_said_for_the_echo_guard() {
        let (speaker, _, events, _) = setup(240_000);
        let soon = Duration::from_millis(500);
        assert!(!speaker.spoke_within(soon));
        speaker.speak(9, "Hallo, ich bin Hollr.", Lang::De);
        assert!(speaker.spoke_within(soon));
        assert!(speaker.echoes("Hallo."));
        assert!(!speaker.echoes("Stopp, warte mal."));
        until("finished", || phases(&events, 9).contains(&"finished".to_string()));
        assert!(speaker.spoke_within(soon));
        std::thread::sleep(Duration::from_millis(600));
        assert!(!speaker.spoke_within(soon));
        // a turn end comes later than that: the sentence is still known
        assert!(speaker.echoes("ich bin Hollr"));
    }

    #[test]
    fn a_stalled_played_count_still_finishes() {
        // a speaker that never reports anything played (the helper restarted under it)
        let (speaker, _, events, _) = setup(0);
        let t = Instant::now();
        speaker.speak(6, "Kurzer Satz", Lang::De);
        until("finished anyway", || phases(&events, 6).contains(&"finished".to_string()));
        assert!(t.elapsed() >= STALL_GRACE && !speaker.playing());
    }

    #[test]
    fn no_duck_while_silent_and_failures_are_reported() {
        let (speaker, log, events, _) = setup(24_000);
        speaker.on_onset();
        assert!(log.lock().unwrap().is_empty());
        speaker.speak(5, "fail", Lang::De);
        until("failed", || phases(&events, 5) == ["failed"]);
    }
}
