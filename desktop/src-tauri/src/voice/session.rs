//! One voice conversation on this computer (SPEC §10.2, package G): the platform's audio (macOS: the `hollr-voice`
//! helper; Linux: WebRTC audio), the model on the server of the bound session (brain.rs), listening (listen.rs) and
//! speaking (speak.rs), as Tauri commands. The conversation's rules – states, fast intents, fillers, progress, the
//! session it talks to – live in the frontend (desktop/src/lib/voice/), which gets everything as `voice` events
//! {session, t, …}: speechStarted · speechEnded · partial · wordsConfirmed · turnEnded {text, lang} · levels ·
//! spoken {id, phase} · tool {call, name, args} (answered with `voice_tool_result`) · brain {state} (the server's
//! model channel: loading · ready · failed).

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use super::brain::{self, Brains};
use super::listen::{Hooks, ListenOptions, Listening};
use super::speak::{Audio, SpokenProgress, Speaker, VoiceSettings, Voices};
use super::{BrainRequest, BrainStep, BrainToolCaller, Emit, Lang, SummaryLength, VoiceAudio, VoiceBrain};
use crate::dictation::Dictation;
use crate::speech::Speech;

/// a tool call the frontend does not answer within this is an error for the model (new chats take a while)
const TOOL_TIMEOUT: Duration = Duration::from_secs(60);

// ------------------------------------------------------------ tool calls through the frontend

#[derive(Default)]
struct ToolCalls {
    next: AtomicU64,
    waiting: Mutex<HashMap<u64, mpsc::Sender<Result<String, String>>>>,
}

/// SPEC §8.3: the model's tool calls go to the frontend as `tool` events (arguments 0-based, the server converted
/// them); it runs them against the session and answers with `voice_tool_result`.
struct FrontendTools {
    emit: Emit,
    calls: Arc<ToolCalls>,
}

impl BrainToolCaller for FrontendTools {
    fn call(&self, name: &str, args: Value) -> Result<String> {
        let id = self.calls.next.fetch_add(1, Ordering::Relaxed) + 1;
        let (tx, rx) = mpsc::channel();
        self.calls.waiting.lock().unwrap().insert(id, tx);
        (self.emit)(json!({ "t": "tool", "call": id, "name": name, "args": args }));
        let answer = rx.recv_timeout(TOOL_TIMEOUT);
        self.calls.waiting.lock().unwrap().remove(&id);
        match answer {
            Ok(Ok(result)) => Ok(result),
            Ok(Err(e)) => Err(anyhow!(e)),
            Err(mpsc::RecvTimeoutError::Timeout) => Err(anyhow!("{name}: keine Antwort")),
            Err(mpsc::RecvTimeoutError::Disconnected) => Err(anyhow!("Gespräch beendet")),
        }
    }
}

// ------------------------------------------------------------ the session

struct Session {
    audio: Audio,
    speaker: Arc<Speaker>,
    listening: Arc<Listening>,
    /// the model on the bound session's server
    brains: Brains,
    emit: Emit,
}

impl Session {
    /// in this order: no frames, no speech, then the devices (the macOS helper exits with its last handle); the
    /// model's channel closes with the session
    fn close(self) {
        self.listening.stop();
        self.speaker.close();
        self.audio.lock().unwrap().stop();
    }
}

#[derive(Default)]
pub struct Voice {
    current: tokio::sync::Mutex<Option<Session>>,
    sessions: AtomicU64,
    tools: Arc<ToolCalls>,
}

impl Voice {
    /// Ends the running conversation (the webview reloaded, `voice_stop`).
    pub async fn stop(&self) {
        let Some(session) = self.current.lock().await.take() else { return };
        // pending tool calls fail at once instead of after their timeout
        self.tools.waiting.lock().unwrap().clear();
        let _ = tokio::task::spawn_blocking(move || session.close()).await;
    }

    async fn with<T>(&self, f: impl FnOnce(&Session) -> T) -> Result<T, String> {
        let current = self.current.lock().await;
        current.as_ref().map(f).ok_or_else(|| "Kein Gespräch".to_string())
    }
}

fn err(e: anyhow::Error) -> String {
    format!("{e:#}")
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tokio::task::spawn_blocking(f).await.map_err(|e| e.to_string())
}

// ------------------------------------------------------------ platform

#[derive(Serialize)]
pub struct Availability {
    /// "macos" | "linux" | "other"
    pub platform: &'static str,
    /// microphone with echo cancellation and the speaker: macOS needs the bundled helper
    pub audio: bool,
}

/// Whether this computer can hold the conversation's audio (SPEC §10.2). The model is the server's
/// (`voice_brain_check`); speech recognition and a voice are checked by the frontend (Whisper model, Vorlesen).
#[tauri::command]
pub fn voice_available() -> Availability {
    #[cfg(target_os = "macos")]
    let (platform, audio) = ("macos", super::mac::bundled_path().is_ok_and(|p| p.exists()));
    #[cfg(target_os = "linux")]
    let (platform, audio) = ("linux", true);
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    let (platform, audio) = ("other", false);
    Availability { platform, audio }
}

/// SPEC §8.1: whether `server` runs the model for the conversation – its name, or why not (older servers: too old,
/// omp not logged in there). Starts the server's model gateway once (~2 s).
#[tauri::command]
pub async fn voice_brain_check(app: AppHandle, server: String) -> Result<String, String> {
    blocking(move || brain::check(&brain::ssh(app, server))).await?.map_err(err)
}

/// The platform's audio, started on `sink`.
#[cfg(target_os = "macos")]
fn backend(sink: Box<dyn Fn(&[i16]) + Send>) -> Result<Box<dyn VoiceAudio>> {
    use super::mac::{Helper, MacAudio};
    let mut audio = MacAudio::new(Helper::bundled()?);
    audio.start(sink)?;
    Ok(Box::new(audio))
}

#[cfg(target_os = "linux")]
fn backend(sink: Box<dyn Fn(&[i16]) + Send>) -> Result<Box<dyn VoiceAudio>> {
    let mut audio = super::linux::LinuxAudio::new()?;
    audio.start(sink)?;
    Ok(Box::new(audio))
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn backend(_sink: Box<dyn Fn(&[i16]) + Send>) -> Result<Box<dyn VoiceAudio>> {
    bail!("Lokale Sprachgespräche gibt es auf diesem System nicht")
}

// ------------------------------------------------------------ commands

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartSettings {
    /// the bound session's server: its model channel opens with the conversation
    pub server: String,
    /// the dictation's Whisper model (Settings › Diktat)
    pub whisper_model: String,
    /// "de", "en" or "auto"
    pub language: String,
    #[serde(default)]
    pub vocabulary: Vec<String>,
    /// Settings › Vorlesen
    pub voice: VoiceSettings,
    /// the language to expect first (the app's)
    pub lang: Lang,
}

/// Starts the conversation (ending one that runs); returns the id its `voice` events carry. Microphone, Whisper and
/// the voice come up side by side – the helper's voice processing alone takes ~2 s on a Mac – and the server's model
/// channel opens in the background meanwhile (~2 s, the fillers cover it).
#[tauri::command]
pub async fn voice_start(app: AppHandle, state: tauri::State<'_, Voice>, settings: StartSettings) -> Result<u64, String> {
    state.stop().await;
    let mut current = state.current.lock().await;
    let id = state.sessions.fetch_add(1, Ordering::Relaxed) + 1;
    let emit: Emit = {
        let app = app.clone();
        Arc::new(move |mut v: Value| {
            v["session"] = json!(id);
            let _ = app.emit("voice", v);
        })
    };
    // read aloud and the conversation share the speaker
    app.state::<Speech>().stop();
    let listening = Arc::new(Listening::new());
    let StartSettings { server, whisper_model, language, vocabulary, voice, lang } = settings;
    let brains = {
        let app = app.clone();
        Brains::new(Box::new(move |server| brain::ssh(app.clone(), server.to_string())), emit.clone())
    };
    brains.on(&server);
    let whisper = {
        let app = app.clone();
        blocking(move || app.state::<Dictation>().model(&whisper_model))
    };
    let voices = {
        let (dir, loaded) = app.state::<Speech>().phonon();
        blocking(move || {
            let voices = Voices::new(dir, loaded, voice);
            if !voices.available() {
                bail!("Keine Stimme für Deutsch und Englisch – Einstellungen › Vorlesen.");
            }
            voices.prewarm();
            Ok(voices)
        })
    };
    let devices = {
        let sink = listening.sink();
        blocking(move || backend(sink))
    };
    let (whisper, voices, devices) = tokio::join!(whisper, voices, devices);
    let audio: Audio = Arc::new(Mutex::new(devices?.map_err(err)?));
    let ready = (|| -> Result<_> { Ok((whisper.map_err(|e| anyhow!(e))??, voices.map_err(|e| anyhow!(e))??)) })();
    let (ctx, voices) = match ready {
        Ok(r) => r,
        Err(e) => {
            audio.lock().unwrap().stop();
            return Err(err(e));
        }
    };
    let speaker = Speaker::new(audio.clone(), Box::new(voices), emit.clone());
    let options = ListenOptions { language, vocabulary, lang };
    if let Err(e) = listening.run(&ctx, options, Hooks { emit: emit.clone(), speaker: speaker.clone() }) {
        speaker.close();
        audio.lock().unwrap().stop();
        return Err(err(e));
    }
    *current = Some(Session { audio, speaker, listening, brains, emit });
    Ok(id)
}

#[tauri::command]
pub async fn voice_stop(state: tauri::State<'_, Voice>) -> Result<(), String> {
    state.stop().await;
    Ok(())
}

/// SPEC §1 `muted`: microphone events are dropped, everything else goes on.
#[tauri::command]
pub async fn voice_mute(state: tauri::State<'_, Voice>, on: bool) -> Result<(), String> {
    state.with(|s| s.listening.set_muted(on)).await
}

/// Speaks `text` after what is queued; `spoken` events with `id` follow.
#[tauri::command]
pub async fn voice_speak(state: tauri::State<'_, Voice>, id: u64, text: String, lang: Lang) -> Result<(), String> {
    state.with(|s| s.speaker.speak(id, &text, lang)).await
}

/// A pre-rendered filler (`key` from `voice_render_fillers`; `text` speaks it if it isn't rendered).
#[tauri::command]
pub async fn voice_play_filler(state: tauri::State<'_, Voice>, id: u64, key: String, text: String, lang: Lang) -> Result<(), String> {
    state.with(|s| s.speaker.play_filler(id, &key, &text, lang)).await
}

#[derive(Deserialize)]
pub struct Filler {
    pub key: String,
    pub text: String,
    pub lang: Lang,
}

/// SPEC §5: renders the fillers once and keeps them in memory; returns how many are ready.
#[tauri::command]
pub async fn voice_render_fillers(state: tauri::State<'_, Voice>, items: Vec<Filler>) -> Result<usize, String> {
    let speaker = state.with(|s| s.speaker.clone()).await?;
    let items: Vec<(String, String, Lang)> = items.into_iter().map(|f| (f.key, f.text, f.lang)).collect();
    blocking(move || speaker.render_fillers(&items)).await
}

/// SPEC §10: a Phonon model was downloaded mid-call – speak with it from now on. True when the voice changed (the
/// fillers are then rendered again with `voice_render_fillers`).
#[tauri::command]
pub async fn voice_reload_voices(state: tauri::State<'_, Voice>) -> Result<bool, String> {
    let speaker = state.with(|s| s.speaker.clone()).await?;
    blocking(move || speaker.reload_voices()).await
}

/// Silence now (fast intent `stop`, the end): what each unfinished output got to say.
#[tauri::command]
pub async fn voice_stop_speaking(state: tauri::State<'_, Voice>) -> Result<Vec<SpokenProgress>, String> {
    let speaker = state.with(|s| s.speaker.clone()).await?;
    blocking(move || speaker.stop()).await
}

/// SPEC §8.3: what Hollr says to an utterance; the model's tool calls arrive meanwhile as `tool` events. `server`:
/// the bound session's – the model follows it there.
#[tauri::command]
pub async fn voice_respond(state: tauri::State<'_, Voice>, server: String, req: BrainRequest) -> Result<String, String> {
    let (brain, emit) = state.with(|s| (s.brains.on(&server), s.emit.clone())).await?;
    let tools = FrontendTools { emit, calls: state.tools.clone() };
    blocking(move || brain.respond(req, &tools)).await?.map_err(err)
}

/// The frontend's answer to a `tool` event.
#[tauri::command]
pub fn voice_tool_result(state: tauri::State<'_, Voice>, call: u64, result: Option<String>, error: Option<String>) {
    if let Some(tx) = state.tools.waiting.lock().unwrap().remove(&call) {
        let _ = tx.send(match error {
            Some(e) => Err(e),
            None => Ok(result.unwrap_or_default()),
        });
    }
}

/// SPEC §6: a progress sentence; None when the model has none within a second (or its channel isn't open) – the
/// frontend says its template then.
#[tauri::command]
pub async fn voice_narrate(state: tauri::State<'_, Voice>, server: String, step: BrainStep, lang: Lang) -> Result<Option<String>, String> {
    let brain = state.with(|s| s.brains.on(&server)).await?;
    blocking(move || brain.narrate(&step, lang)).await
}

/// SPEC §8.4: omp's answer as 1–3 (short) or 4–6 (medium) spoken sentences.
#[tauri::command]
pub async fn voice_summarize(state: tauri::State<'_, Voice>, server: String, answer: String, length: SummaryLength, lang: Lang) -> Result<String, String> {
    let brain = state.with(|s| s.brains.on(&server)).await?;
    blocking(move || brain.summarize(&answer, length, lang)).await?.map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tool_calls_wait_for_the_frontend() {
        let calls = Arc::new(ToolCalls::default());
        let seen: Arc<Mutex<Vec<Value>>> = Default::default();
        let sink = seen.clone();
        let tools = FrontendTools { emit: Arc::new(move |v| sink.lock().unwrap().push(v)), calls: calls.clone() };
        let answering = {
            let (calls, seen) = (calls.clone(), seen.clone());
            std::thread::spawn(move || {
                while seen.lock().unwrap().is_empty() {
                    std::thread::sleep(Duration::from_millis(2));
                }
                let call = seen.lock().unwrap()[0]["call"].as_u64().unwrap();
                calls.waiting.lock().unwrap().remove(&call).unwrap().send(Ok("omp arbeitet".into())).unwrap();
            })
        };
        assert_eq!(tools.call("get_status", json!({})).unwrap(), "omp arbeitet");
        answering.join().unwrap();
        assert_eq!(seen.lock().unwrap()[0]["name"], "get_status");
        assert!(calls.waiting.lock().unwrap().is_empty());
    }

    /// The real audio pipeline on this Mac: helper (voice processing), Whisper, Phonon. Hollr speaks through the real
    /// speaker and the real microphone listens for its echo; the "user" is `say` fed into the listener in real time
    /// (voice processing cancels anything the speakers play, so a played user would never be heard). Needs the bundled
    /// helper (cargo build), the dictation's Whisper model and the Phonon model in the app's data folder (the model is
    /// measured in brain.rs `real_gate`):
    /// `cargo test --lib voice::session::tests::real_device -- --ignored --nocapture`
    #[cfg(target_os = "macos")]
    #[test]
    #[ignore]
    fn real_device() {
        use super::super::mac::{Helper, MacAudio};
        use phonon_core::Loaded;
        use std::path::PathBuf;
        use std::process::Command;
        use std::sync::atomic::AtomicBool;
        use std::time::Instant;

        let data = dirs::data_dir().unwrap().join("app.hollr.desktop");
        let helper = Helper::new(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries/hollr-voice-aarch64-apple-darwin"));

        let events: Arc<Mutex<Vec<(Instant, Value)>>> = Default::default();
        let sink = events.clone();
        let emit: Emit = Arc::new(move |v| sink.lock().unwrap().push((Instant::now(), v)));
        let listening = Arc::new(Listening::new());
        // the real microphone until the fed "user" takes over
        let mic_on = Arc::new(AtomicBool::new(true));
        let mic = {
            let (real, on) = (listening.sink(), mic_on.clone());
            Box::new(move |f: &[i16]| if on.load(Ordering::Relaxed) { real(f) })
        };
        let mut audio = MacAudio::new(helper.clone());
        let t = Instant::now();
        audio.start(mic).unwrap();
        eprintln!("microphone (voice processing) up: {:?}", t.elapsed());
        let audio: Audio = Arc::new(Mutex::new(Box::new(audio)));
        let t = Instant::now();
        let ctx = crate::dictation::load_model(&data.join("whisper/ggml-large-v3-turbo-q5_0.bin")).unwrap();
        eprintln!("whisper loaded: {:?}", t.elapsed());
        let settings = VoiceSettings { engine: "auto".into(), model: Some("phonon-40m-multilingual".into()), voices: HashMap::new(), speed: 1.0 };
        let voices = Voices::new(data.join("speech"), Loaded::default(), settings);
        let t = Instant::now();
        voices.prewarm();
        eprintln!("phonon loaded: {:?}", t.elapsed());
        let speaker = Speaker::new(audio.clone(), Box::new(voices), emit.clone());
        let options = ListenOptions { language: "auto".into(), vocabulary: vec![], lang: Lang::De };
        listening.run(&ctx, options, Hooks { emit: emit.clone(), speaker: speaker.clone() }).unwrap();

        let wait_for = |what: &str, since: Instant, limit: Duration, f: &dyn Fn(&Value) -> bool| -> Option<(Instant, Value)> {
            let deadline = Instant::now() + limit;
            while Instant::now() < deadline {
                if let Some(hit) = events.lock().unwrap().iter().find(|(at, v)| *at >= since && f(v)).cloned() {
                    return Some(hit);
                }
                std::thread::sleep(Duration::from_millis(2));
            }
            eprintln!("  (no {what} within {limit:?})");
            None
        };
        let onsets = |from: Instant, to: Instant| events.lock().unwrap().iter().filter(|(at, v)| *at >= from && *at <= to && v["t"] == "speechStarted").count();
        // `say` at 16 kHz into the listener at the pace of real audio, between stretches of a quiet room, on its own
        // thread like a microphone; it tells when the voice started and ended
        let feed = |text: &str, after_ms: usize| -> std::thread::JoinHandle<(Instant, Instant)> {
            let file = std::env::temp_dir().join("hollr-voice-user.wav");
            Command::new("say").args(["-v", "Anna", "--file-format=WAVE", "--data-format=LEI16@16000", "-o"]).arg(&file).arg(text).status().unwrap();
            let voice: Vec<i16> = hound::WavReader::open(&file).unwrap().samples::<i16>().map(Result::unwrap).collect();
            let send = listening.sink();
            std::thread::spawn(move || {
                let room = |n: usize| -> Vec<i16> { (0..n).map(|i| ((i as f32 * 1.7).sin() * 8.0) as i16).collect() };
                let mut at = Instant::now();
                let mut play = |pcm: &[i16]| {
                    for frame in pcm.chunks(320) {
                        send(frame);
                        at += Duration::from_millis(20);
                        std::thread::sleep(at.saturating_duration_since(Instant::now()));
                    }
                };
                play(&room(16_000));
                let start = Instant::now();
                play(&voice);
                let end = Instant::now();
                play(&room(16 * after_ms));
                (start, end)
            })
        };
        std::thread::sleep(Duration::from_secs(1));

        // A: Hollr speaks – does its own voice count as the user's (echo through the real microphone)?
        let t = Instant::now();
        speaker.speak(1, "Hallo, ich bin Hollr. Ich lese dir gleich die Antwort von omp vor, damit du hörst, wie das klingt.", Lang::De);
        let started = wait_for("started", t, Duration::from_secs(5), &|v| v["id"] == 1 && v["phase"] == "started");
        let finished = wait_for("finished", t, Duration::from_secs(20), &|v| v["id"] == 1 && v["phase"] != "started");
        if let (Some(s), Some(f)) = (started, finished) {
            eprintln!("A speak → first sound {:?}, own voice heard as user: {} onsets, ended: {}", s.0 - t, onsets(s.0, f.0), f.1["phase"]);
        }
        std::thread::sleep(Duration::from_secs(3));
        let echo: Vec<String> = events.lock().unwrap().iter()
            .filter(|(at, v)| *at >= t && !matches!(v["t"].as_str(), Some("levels" | "spoken")))
            .map(|(at, v)| format!("+{:?} {v}", *at - t))
            .collect();
        eprintln!("A heard while speaking: {echo:#?}");
        mic_on.store(false, Ordering::Relaxed);

        // B: fillers from memory
        let t = Instant::now();
        let ready = speaker.render_fillers(&[
            ("ack_task:de:0".into(), "Okay, gebe ich weiter.".into(), Lang::De),
            ("ack_question:de:0".into(), "Moment, ich schau mal nach.".into(), Lang::De),
        ]);
        eprintln!("B {ready} fillers rendered in {:?}", t.elapsed());

        // C: the user asks; the turn ends after the silence and the filler answers (as the frontend does at once)
        let t = Instant::now();
        let user = feed("Wie weit ist die Chatliste?", 2500);
        if let Some(turn) = wait_for("turn", t, Duration::from_secs(10), &|v| v["t"] == "turnEnded") {
            let asked = Instant::now();
            speaker.play_filler(2, "ack_question:de:0", "Moment, ich schau mal nach.", Lang::De);
            if let Some(s) = wait_for("filler", asked, Duration::from_secs(2), &|v| v["id"] == 2 && v["phase"] == "started") {
                // the helper counts a 100 ms piece once it has played: the sound began ~100 ms before this
                eprintln!("C turnEnded → filler's first 100 ms played back {:?} (turnEnded seen after {:?})", s.0 - turn.0, asked - turn.0);
            }
        }
        let (start, end) = user.join().unwrap();
        if let Some(on) = wait_for("onset", start, Duration::from_millis(1), &|v| v["t"] == "speechStarted") {
            eprintln!("C voice start → speechStarted {:?}", on.0 - start);
        }
        if let Some(turn) = wait_for("turn", start, Duration::from_millis(1), &|v| v["t"] == "turnEnded") {
            eprintln!("C turnEnded {:?} after the voice ended: {}", turn.0 - end, turn.1);
        }
        // what came when, relative to the end of the voice (negative: before)
        let since_end = |at: Instant| if at >= end { format!("+{:?}", at - end) } else { format!("-{:?}", end - at) };
        let heard: Vec<String> = events.lock().unwrap().iter()
            .filter(|(at, v)| *at >= start && matches!(v["t"].as_str(), Some("partial" | "speechEnded" | "wordsConfirmed")))
            .map(|(at, v)| format!("{} {} {}", since_end(*at), v["t"], v["text"]))
            .collect();
        eprintln!("C heard: {heard:#?}");

        // D: barge-in – the user talks over Hollr: duck at the onset, stop at the first words
        let t = Instant::now();
        speaker.speak(3, "Er hat die Chatliste gebaut, das Archiv angelegt, alle Tests laufen lassen und ist jetzt dabei, die Seitenleiste umzubauen, damit die Chats nach Tagen gruppiert erscheinen.", Lang::De);
        wait_for("started", t, Duration::from_secs(5), &|v| v["id"] == 3 && v["phase"] == "started");
        let (start, end) = feed("Stopp, warte mal.", 2500).join().unwrap();
        let on = wait_for("onset", start, Duration::from_millis(1), &|v| v["t"] == "speechStarted");
        let words = wait_for("words", start, Duration::from_millis(1), &|v| v["t"] == "wordsConfirmed");
        let cut = wait_for("interrupted", start, Duration::from_millis(1), &|v| v["id"] == 3 && v["phase"] != "started");
        if let (Some(on), Some(words), Some(cut)) = (on, words, cut) {
            eprintln!(
                "D voice start → onset/duck {:?}; words {:?} after onset ({}); output {} {:?} after the words: {}",
                on.0 - start, words.0 - on.0, words.1["text"], cut.1["phase"], cut.0 - words.0, cut.1
            );
        }
        if let Some(turn) = wait_for("turn", start, Duration::from_millis(1), &|v| v["t"] == "turnEnded") {
            eprintln!("D turn {:?} after the voice ended (language locked): {}", turn.0 - end, turn.1);
        }

        listening.stop();
        speaker.close();
        audio.lock().unwrap().stop();
    }
}
