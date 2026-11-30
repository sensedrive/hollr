//! Read aloud (Settings › Vorlesen): text selected in the chat or the terminal is spoken on this
//! computer. Phonon (Gradium's on-device TTS, crate `ptts`) speaks when a downloaded model knows the
//! text's language; otherwise the macOS system voice (`/usr/bin/say`) does, so the feature works
//! before any model is there. Markdown cleanup and language detection happen in the frontend
//! (speechText.ts); this gets plain text plus a language code.
//!
//! Models, their download from Ollama's registry, the voice catalog and the synthesis itself live in the
//! crate `phonon-core` (desktop/phonon-core, shared with the iOS app); the files are in `<app data>/speech`
//! as described there. This adds the speaker, the system voice and the Tauri commands.
//!
//! Events: `speech` {session, t: "playing" | "end" | "error", error?, warning?} and
//! `speech-download` {id, progress} / {id, done} / {id, cancelled} / {id, error}.

use std::collections::{HashMap, VecDeque};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{SampleFormat, StreamConfig};
use phonon_core::{CatalogVoice, Loaded, LocalModel, Resampler, catalog, catalog_entries, default_voice, download_model, local_models, model_dir, stream};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

/// Plays PCM chunks at `rate` on the default output while they are generated. `stop` silences the
/// speaker at once (checked in the audio callback) and ends generation with the next chunk.
fn play<E: std::fmt::Display>(chunks: impl Iterator<Item = Result<Vec<f32>, E>>, rate: u32, stop: &Arc<AtomicBool>, mut playing: impl FnMut()) -> Result<()> {
    let host = cpal::default_host();
    let device = host.default_output_device().context("Kein Lautsprecher gefunden")?;
    let cfg = device.default_output_config().context("Lautsprecher-Format")?;
    let channels = cfg.channels() as usize;
    let device_rate = cfg.sample_rate();
    let config: StreamConfig = cfg.config();
    let queue: Arc<Mutex<VecDeque<f32>>> = Default::default();
    let broken = Arc::new(AtomicBool::new(false));
    let fill = {
        let (queue, stop) = (queue.clone(), stop.clone());
        move |data: &mut [f32]| {
            let mut q = queue.lock().unwrap();
            if stop.load(Ordering::Relaxed) {
                q.clear();
            }
            for frame in data.chunks_mut(channels) {
                frame.fill(q.pop_front().unwrap_or(0.0));
            }
        }
    };
    let on_error = {
        let broken = broken.clone();
        move |_| broken.store(true, Ordering::Relaxed)
    };
    let output = match cfg.sample_format() {
        SampleFormat::F32 => device.build_output_stream::<f32, _, _>(config, move |d, _| fill(d), on_error, None)?,
        SampleFormat::I16 => {
            let fill = fill;
            let mut scratch = Vec::new();
            device.build_output_stream::<i16, _, _>(
                config,
                move |d: &mut [i16], _| {
                    scratch.resize(d.len(), 0.0);
                    fill(&mut scratch);
                    for (o, s) in d.iter_mut().zip(&scratch) {
                        *o = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
                    }
                },
                on_error,
                None,
            )?
        }
        f => bail!("Lautsprecher-Format {f:?} nicht unterstützt"),
    };
    output.play().context("Lautsprecher starten")?;
    let mut resampler = Resampler::new(rate as f64, device_rate as f64);
    let mut out = Vec::new();
    // generation runs ~20× realtime: two seconds ahead is plenty and keeps memory flat for long texts
    let ahead = device_rate as usize * 2;
    let queued = || queue.lock().unwrap().len();
    let mut first = true;
    for chunk in chunks {
        if stop.load(Ordering::Relaxed) {
            return Ok(());
        }
        let chunk = chunk.map_err(|e| anyhow!("Phonon: {e}"))?;
        out.clear();
        resampler.push(&chunk, &mut out);
        queue.lock().unwrap().extend(out.iter().copied());
        if first {
            first = false;
            playing();
        }
        while queued() > ahead && !stop.load(Ordering::Relaxed) && !broken.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(20));
        }
        if broken.load(Ordering::Relaxed) {
            bail!("Lautsprecher getrennt");
        }
    }
    while queued() > 0 && !stop.load(Ordering::Relaxed) && !broken.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_millis(20));
    }
    // the device still holds its last buffer
    if !stop.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_millis(150));
    }
    Ok(())
}

// ------------------------------------------------------------ system voice

/// `say -v ?` → (name, locale), e.g. ("Anna (Deutsch (Deutschland))", "de_DE").
pub fn parse_system_voices(listing: &str) -> Vec<(String, String)> {
    listing
        .lines()
        .filter_map(|line| {
            let line = line.split(" # ").next()?.trim_end();
            let (name, locale) = line.rsplit_once(' ')?;
            let ok = locale.len() >= 5 && locale.as_bytes()[2] == b'_' && locale[..2].chars().all(|c| c.is_ascii_lowercase());
            ok.then(|| (name.trim().to_string(), locale.to_string()))
        })
        .collect()
}

/// The well-sounding standard voices first (not the novelty ones like "Bad News" that share the locale).
pub fn pick_system_voice(voices: &[(String, String)], lang: &str) -> Option<String> {
    let preferred: &[&str] = match lang {
        "de" => &["Anna", "Petra", "Markus", "Yannick", "Helena", "Martin"],
        "en" => &["Samantha", "Daniel", "Karen", "Moira", "Alex"],
        "fr" => &["Thomas", "Amélie", "Audrey"],
        "es" => &["Mónica", "Paulina", "Jorge"],
        "pt" => &["Luciana", "Joana"],
        _ => &[],
    };
    let base = |name: &str| name.split(" (").next().unwrap_or(name).to_string();
    let of_lang = |l: &&(String, String)| l.1.starts_with(&format!("{lang}_"));
    preferred
        .iter()
        .find_map(|p| voices.iter().filter(of_lang).find(|v| base(&v.0) == *p))
        .or_else(|| voices.iter().filter(of_lang).next())
        .map(|v| v.0.clone())
}

/// `say -v ?` once per run (it takes ~100 ms).
static SYSTEM_VOICES: LazyLock<Vec<(String, String)>> = LazyLock::new(|| {
    Command::new("/usr/bin/say")
        .args(["-v", "?"])
        .output()
        .map(|o| parse_system_voices(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or_default()
});

fn system_voice(lang: &str) -> Option<String> {
    pick_system_voice(&SYSTEM_VOICES, lang)
}

pub const SYSTEM_VOICE: bool = cfg!(target_os = "macos");

/// Speaks through `/usr/bin/say` (words per minute from `speed`); `stop` kills it within 30 ms.
fn speak_system(text: &str, lang: &str, speed: f32, stop: &AtomicBool, mut playing: impl FnMut(Option<&str>)) -> Result<()> {
    if !SYSTEM_VOICE {
        bail!("Keine Systemstimme – ein Phonon-Modell laden (Einstellungen › Vorlesen).");
    }
    let voice = system_voice(lang);
    let mut cmd = Command::new("/usr/bin/say");
    if let Some(v) = &voice {
        cmd.arg("-v").arg(v);
    }
    let rate = (180.0 * speed).round().clamp(90.0, 400.0) as u32;
    cmd.arg("-r").arg(rate.to_string()).arg("-f").arg("-");
    let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().context("Systemstimme startet nicht")?;
    // a long text would block on the pipe while `say` is still reading
    let mut stdin = child.stdin.take().context("Systemstimme")?;
    let text = text.to_string();
    std::thread::spawn(move || {
        let _ = stdin.write_all(text.as_bytes());
    });
    playing(voice.as_deref());
    loop {
        if stop.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            return Ok(());
        }
        if let Some(status) = child.try_wait()? {
            if status.success() {
                return Ok(());
            }
            let mut err = String::new();
            if let Some(mut e) = child.stderr.take() {
                let _ = e.read_to_string(&mut err);
            }
            bail!("Systemstimme: {}", err.trim());
        }
        std::thread::sleep(Duration::from_millis(30));
    }
}

/// The system voice as 24 kHz mono PCM instead of to the speaker – the voice conversation (voice/speak.rs) plays it
/// through its echo-cancelled output. `say` writes a WAV file; it renders much faster than it speaks.
pub fn render_system(text: &str, lang: &str, speed: f32) -> Result<Vec<i16>> {
    if !SYSTEM_VOICE {
        bail!("Keine Systemstimme – ein Phonon-Modell laden (Einstellungen › Vorlesen).");
    }
    let file = std::env::temp_dir().join(format!("hollr-say-{}-{}.wav", std::process::id(), RENDERS.fetch_add(1, Ordering::Relaxed)));
    let mut cmd = Command::new("/usr/bin/say");
    if let Some(v) = system_voice(lang) {
        cmd.arg("-v").arg(v);
    }
    let rate = (180.0 * speed).round().clamp(90.0, 400.0) as u32;
    cmd.arg("-r").arg(rate.to_string()).args(["--file-format=WAVE", "--data-format=LEI16@24000", "-o"]).arg(&file).arg("-f").arg("-");
    let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().context("Systemstimme startet nicht")?;
    child.stdin.take().context("Systemstimme")?.write_all(text.as_bytes())?;
    let out = child.wait_with_output()?;
    let bytes = std::fs::read(&file);
    let _ = std::fs::remove_file(&file);
    if !out.status.success() {
        bail!("Systemstimme: {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    wav_pcm(&bytes.context("Systemstimme: keine Ausgabe")?)
}

static RENDERS: AtomicU64 = AtomicU64::new(0);

/// The samples of a 16-bit PCM WAV file (its `data` chunk).
fn wav_pcm(bytes: &[u8]) -> Result<Vec<i16>> {
    if bytes.len() < 12 || &bytes[..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        bail!("Systemstimme: kein WAV");
    }
    let mut at = 12;
    while at + 8 <= bytes.len() {
        let size = u32::from_le_bytes([bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]]) as usize;
        let body = at + 8;
        if &bytes[at..at + 4] == b"data" {
            let end = (body + size).min(bytes.len());
            return Ok(bytes[body..end].chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect());
        }
        // chunks are padded to an even size
        at = body + size + (size & 1);
    }
    bail!("Systemstimme: WAV ohne Daten")
}

// ------------------------------------------------------------ engine choice

#[derive(Debug, Clone, PartialEq)]
pub enum Choice {
    Phonon(String),
    System,
}

/// Phonon with the first model that speaks `lang` (the chosen one, then multilingual, then the rest),
/// otherwise the system voice; `engine` "system" turns that order around.
pub fn choose(models: &[LocalModel], engine: &str, preferred: Option<&str>, lang: &str, system: bool) -> Option<Choice> {
    let mut candidates: Vec<&LocalModel> = models.iter().filter(|m| m.languages.is_empty() || m.languages.iter().any(|l| l == lang)).collect();
    candidates.sort_by_key(|m| (Some(m.id.as_str()) != preferred, !m.id.contains("multilingual"), !m.id.contains("40m")));
    let phonon = candidates.first().map(|m| Choice::Phonon(m.id.clone()));
    let system = system.then_some(Choice::System);
    if engine == "system" { system.or(phonon) } else { phonon.or(system) }
}

// ------------------------------------------------------------ app state

pub struct Speech {
    dir: PathBuf,
    loaded: Loaded,
    /// stop flag of what is speaking now
    current: Mutex<Option<Arc<AtomicBool>>>,
    sessions: AtomicU64,
    downloads: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl Speech {
    /// `dir`: `<app data>/speech`.
    pub fn new(dir: PathBuf) -> Self {
        Self { dir, loaded: Loaded::default(), current: Default::default(), sessions: AtomicU64::new(0), downloads: Default::default() }
    }

    /// Silences whatever speaks (a reloaded webview, the stop button, Esc, a deleted model).
    pub fn stop(&self) {
        if let Some(stop) = self.current.lock().unwrap().take() {
            stop.store(true, Ordering::Relaxed);
        }
    }

    /// A request is over (done, failed, stopped): forget its flag unless a newer one took its place.
    fn release(&self, stop: &Arc<AtomicBool>) {
        let mut current = self.current.lock().unwrap();
        if current.as_ref().is_some_and(|c| Arc::ptr_eq(c, stop)) {
            *current = None;
        }
    }

    /// The Phonon models' folder and the loaded checkpoint, shared with the voice conversation (voice/speak.rs).
    pub fn phonon(&self) -> (PathBuf, Loaded) {
        (self.dir.clone(), self.loaded.clone())
    }
}

fn err(e: anyhow::Error) -> String {
    format!("{e:#}")
}

/// Which engine speaks a language: "phonon" (label = model id) or "system" (label = the `say` voice).
#[derive(Serialize, Debug)]
pub struct EngineInfo {
    pub engine: &'static str,
    pub label: Option<String>,
}

fn describe(choice: &Choice, lang: &str) -> EngineInfo {
    match choice {
        Choice::Phonon(id) => EngineInfo { engine: "phonon", label: Some(id.clone()) },
        Choice::System => EngineInfo { engine: "system", label: system_voice(lang) },
    }
}

/// The languages speechText.ts tells apart (Phonon 40m multilingual speaks all of them).
const LANGUAGES: [&str; 5] = ["de", "en", "fr", "es", "pt"];

#[derive(Serialize)]
pub struct Status {
    /// the system voice (`say`) is there
    pub system: bool,
    pub models: Vec<LocalModel>,
    /// what would speak each language with these settings (None = nothing can)
    pub engines: HashMap<&'static str, Option<EngineInfo>>,
}

/// async: off the main thread (the first look at the system voices runs `say -v ?`)
#[tauri::command]
pub async fn speech_status(state: tauri::State<'_, Speech>, engine: String, model: Option<String>) -> Result<Status, String> {
    let models = local_models(&state.dir);
    let engines = LANGUAGES
        .iter()
        .map(|lang| (*lang, choose(&models, &engine, model.as_deref(), lang, SYSTEM_VOICE).map(|c| describe(&c, lang))))
        .collect();
    Ok(Status { system: SYSTEM_VOICE, models, engines })
}

/// Starts a model download in the background; progress comes as `speech-download` events.
#[tauri::command]
pub fn speech_download(app: AppHandle, state: tauri::State<'_, Speech>, id: String) -> Result<(), String> {
    model_dir(&state.dir, &id).map_err(err)?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut downloads = state.downloads.lock().unwrap();
        if downloads.contains_key(&id) {
            return Ok(());
        }
        downloads.insert(id.clone(), cancel.clone());
    }
    let dir = state.dir.clone();
    std::thread::spawn(move || {
        let result = download_model(&dir, &id, &cancel, |p| {
            let _ = app.emit("speech-download", json!({ "id": id, "progress": p }));
        });
        let state = app.state::<Speech>();
        state.downloads.lock().unwrap().remove(&id);
        let msg = match result {
            Ok(_) => json!({ "id": id, "done": true }),
            Err(_) if cancel.load(Ordering::Relaxed) => json!({ "id": id, "cancelled": true }),
            Err(e) => json!({ "id": id, "error": err(e) }),
        };
        let _ = app.emit("speech-download", msg);
    });
    Ok(())
}

#[tauri::command]
pub fn speech_download_cancel(state: tauri::State<'_, Speech>, id: String) {
    if let Some(flag) = state.downloads.lock().unwrap().get(&id) {
        flag.store(true, Ordering::Relaxed);
    }
}

/// Removes a model, and what an unfinished download of it left behind.
#[tauri::command]
pub fn speech_delete(state: tauri::State<'_, Speech>, id: String) -> Result<(), String> {
    let path = model_dir(&state.dir, &id).map_err(err)?;
    state.stop();
    state.loaded.forget();
    for p in [path.with_extension("part"), path] {
        match std::fs::remove_dir_all(&p) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

/// The chosen model's voices with what the catalog says about them (language, gender …; only the
/// name when the catalog isn't there), and the voice each language reads with when none is chosen.
#[tauri::command]
pub async fn speech_voices(state: tauri::State<'_, Speech>, model: String) -> Result<serde_json::Value, String> {
    let dir = state.dir.clone();
    let names = local_models(&dir).into_iter().find(|m| m.id == model).map(|m| m.voices).unwrap_or_default();
    let catalog = tokio::task::spawn_blocking(move || catalog(&dir).unwrap_or_else(|_| catalog_entries(&dir)))
        .await
        .map_err(|e| e.to_string())?;
    let defaults: HashMap<&str, &str> = LANGUAGES.iter().filter_map(|l| Some((*l, default_voice(&catalog, &names, l)?.name.as_str()))).collect();
    let voices: Vec<CatalogVoice> = names
        .iter()
        .filter(|n| *n != "default")
        .map(|n| {
            catalog.iter().find(|v| &v.name == n).cloned().unwrap_or(CatalogVoice {
                name: n.clone(),
                language: None,
                locale: None,
                gender: None,
                description: None,
            })
        })
        .collect();
    Ok(json!({ "voices": voices, "defaults": defaults }))
}

#[derive(Deserialize)]
pub struct SpeakRequest {
    pub text: String,
    /// "de", "en", "fr", "es", "pt" (speechText.ts detects it)
    pub lang: String,
    /// "auto" (Phonon when it can) or "system"
    pub engine: String,
    /// the Phonon model chosen in the settings
    pub model: Option<String>,
    /// Phonon voice for this language ("" / "default" = the model's own)
    pub voice: Option<String>,
    /// 1 = normal
    pub speed: f32,
}

#[derive(Serialize)]
pub struct Started {
    pub session: u64,
    #[serde(flatten)]
    pub engine: EngineInfo,
}

fn choice_for(state: &Speech, r: &SpeakRequest) -> Result<Choice> {
    choose(&local_models(&state.dir), &r.engine, r.model.as_deref(), &r.lang, SYSTEM_VOICE)
        .ok_or_else(|| anyhow!("Kein Phonon-Modell für diese Sprache und keine Systemstimme – Einstellungen › Vorlesen."))
}

/// Speaks `text` (stopping what speaks now); returns at once, `speech` events follow.
#[tauri::command]
pub async fn speech_speak(app: AppHandle, state: tauri::State<'_, Speech>, request: SpeakRequest) -> Result<Started, String> {
    // swapped in one step: two quick requests must not both keep speaking
    let stop = Arc::new(AtomicBool::new(false));
    if let Some(old) = state.current.lock().unwrap().replace(stop.clone()) {
        old.store(true, Ordering::Relaxed);
    }
    let choice = choice_for(&state, &request).inspect_err(|_| state.release(&stop)).map_err(err)?;
    let session = state.sessions.fetch_add(1, Ordering::Relaxed) + 1;
    let started = Started { session, engine: describe(&choice, &request.lang) };
    let (dir, loaded) = (state.dir.clone(), state.loaded.clone());
    std::thread::spawn(move || {
        let emit = |v: serde_json::Value| {
            let _ = app.emit("speech", v);
        };
        let speed = if request.speed.is_finite() { request.speed.clamp(0.5, 2.0) } else { 1.0 };
        let result = match choice {
            Choice::Phonon(id) => model_dir(&dir, &id).and_then(|path| {
                let synth = loaded.get(&path, speed)?;
                // stopped while the model was loading
                if stop.load(Ordering::Relaxed) {
                    return Ok(());
                }
                let (chunks, warning) = stream(&synth, &dir, &request.text, &request.lang, request.voice.as_deref())?;
                let rate = chunks.sample_rate();
                play(chunks, rate, &stop, || emit(json!({ "session": session, "t": "playing", "warning": warning })))
            }),
            Choice::System => speak_system(&request.text, &request.lang, speed, &stop, |_| emit(json!({ "session": session, "t": "playing" }))),
        };
        app.state::<Speech>().release(&stop);
        match result {
            Ok(()) => emit(json!({ "session": session, "t": "end" })),
            Err(e) => emit(json!({ "session": session, "t": "error", "error": err(e) })),
        }
    });
    Ok(started)
}

#[tauri::command]
pub fn speech_stop(state: tauri::State<'_, Speech>) {
    state.stop();
}

/// Loads the Phonon model the next request would use (text got selected), so speaking starts at once.
#[tauri::command]
pub fn speech_prewarm(state: tauri::State<'_, Speech>, request: SpeakRequest) {
    let Ok(Choice::Phonon(id)) = choice_for(&state, &request) else { return };
    let Ok(path) = model_dir(&state.dir, &id) else { return };
    let loaded = state.loaded.clone();
    std::thread::spawn(move || {
        let _ = loaded.get(&path, request.speed);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn system_voices() {
        let listing = "Bad News            en_US    # Hello! My name is Bad News.\n\
                       Anna (Deutsch (Deutschland)) de_DE    # Hallo! Ich heiße Anna.\n\
                       Eddy (Deutsch (Deutschland)) de_DE    # Hallo! Ich heiße Eddy.\n\
                       Samantha            en_US    # Hello! My name is Samantha.\n\
                       Amélie              fr_CA    # Bonjour, je m’appelle Amélie.\n";
        let voices = parse_system_voices(listing);
        assert_eq!(voices[1], ("Anna (Deutsch (Deutschland))".to_string(), "de_DE".to_string()));
        assert_eq!(pick_system_voice(&voices, "de").as_deref(), Some("Anna (Deutsch (Deutschland))"));
        assert_eq!(pick_system_voice(&voices, "en").as_deref(), Some("Samantha"));
        assert_eq!(pick_system_voice(&voices, "fr").as_deref(), Some("Amélie"));
        assert_eq!(pick_system_voice(&voices, "es"), None);
    }

    fn model(id: &str, languages: &[&str]) -> LocalModel {
        LocalModel { id: id.into(), bytes: 0, languages: languages.iter().map(|l| l.to_string()).collect(), speed: true, voices: vec![], attribution: None }
    }

    #[test]
    fn chooses_engine_by_language() {
        let en = model("phonon-31m-en", &["en"]);
        let multi = model("phonon-40m-multilingual", &["en", "fr", "de", "es", "pt"]);
        let p = |id: &str| Some(Choice::Phonon(id.into()));
        assert_eq!(choose(&[], "auto", None, "de", true), Some(Choice::System));
        assert_eq!(choose(&[], "auto", None, "de", false), None);
        assert_eq!(choose(&[en.clone()], "auto", None, "de", true), Some(Choice::System));
        assert_eq!(choose(&[en.clone()], "auto", None, "en", true), p("phonon-31m-en"));
        assert_eq!(choose(&[en.clone(), multi.clone()], "auto", None, "en", true), p("phonon-40m-multilingual"));
        assert_eq!(choose(&[en.clone(), multi.clone()], "auto", Some("phonon-31m-en"), "en", true), p("phonon-31m-en"));
        assert_eq!(choose(&[en.clone(), multi.clone()], "auto", Some("phonon-31m-en"), "de", true), p("phonon-40m-multilingual"));
        assert_eq!(choose(&[multi.clone()], "system", None, "de", true), Some(Choice::System));
        assert_eq!(choose(&[multi], "system", None, "de", false), p("phonon-40m-multilingual"));
    }
}
