//! Phonon (Gradium's on-device TTS, crate `ptts`) for Hollr, without any audio device or UI: the models
//! on disk, loading them, and synthesis that streams PCM while it is generated and stops on request.
//! The desktop app's read aloud (src-tauri/src/speech.rs) and the iOS app (C API in `ffi`, built by
//! ios/scripts/build-phonon.sh) use it alike.
//!
//! Models come from Ollama's registry (`library/phonon:<tag>`), which hosts Gradium's checkpoints
//! without Hugging Face's gate (`download`; the iOS app fetches the same files in Swift).
//!
//! Files in the speech folder `<dir>`: `models/<id>/` (config.json, tokenizer.json, model.safetensors,
//! LICENSE*.txt), `models/<id>.part/` while downloading and `voices.jsonl` (Gradium's public voice
//! catalog, only for names → language and gender). Gradium's voices are baked into the weights; each
//! language reads with the catalog's first voice of that language unless another one is chosen.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use anyhow::{Result, anyhow, bail};
use ptts::checkpoint::{Checkpoint, ResolveOptions, read_config};
use ptts::preprocess::{Lang, Normalize};
use ptts::synth::{DeviceKind, Quant, SpeechOptions};
use serde::{Deserialize, Serialize};

pub use ptts::synth::{SpeechStream, Synth};
pub use resample::{Resampler, pcm16};

#[cfg(feature = "download")]
mod download;
#[cfg(feature = "ffi")]
mod ffi;
mod resample;

#[cfg(feature = "download")]
pub use download::{catalog, download_model, merge_safetensors};

/// What a finished model folder holds (`Checkpoint::resolve` finds them by these names).
const MODEL_FILES: [&str; 3] = ["config.json", "tokenizer.json", "model.safetensors"];
/// The model licence (its first lines name the source: "Gradium gradium/<repo>", "Source: <url>").
const LICENSE_FILE: &str = "LICENSE.txt";
/// The conditioner Phonon checkpoints read the speaking rate from (positive = slower).
const DURATION_DELTA: &str = "duration_delta";
/// What [`synthesize`] hands out: 24 kHz mono, the rate of the conversation's audio (SPEC §10).
pub const OUTPUT_RATE: u32 = 24_000;

// ------------------------------------------------------------ files

/// `<dir>/models/<id>`; ids are "phonon-<tag>" ("phonon-40m-multilingual" …).
pub fn model_dir(dir: &Path, id: &str) -> Result<PathBuf> {
    let ok = id.starts_with("phonon-") && id.len() < 64 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    if !ok {
        bail!("Unbekanntes Modell „{id}“");
    }
    Ok(dir.join("models").join(id))
}

fn tag(id: &str) -> &str {
    id.strip_prefix("phonon-").unwrap_or(id)
}

pub fn model_page(id: &str) -> String {
    format!("https://ollama.com/library/phonon:{}", tag(id))
}

#[derive(Serialize, Clone, Debug)]
pub struct LocalModel {
    pub id: String,
    pub bytes: u64,
    /// what the checkpoint says it speaks ("de", "en" …); empty = not said
    pub languages: Vec<String>,
    /// takes a speaking rate
    pub speed: bool,
    /// its voices (baked into the weights), "default" among them
    pub voices: Vec<String>,
    /// the licence file's source lines ("Gradium gradium/phonon-40m-multilingual · Source: …")
    pub attribution: Option<String>,
}

fn has_speed(config: &ptts::tts_model::TTSConfig) -> bool {
    config.conditioners.iter().any(|c| c.name() == DURATION_DELTA)
}

/// Finished downloads in `<dir>/models`.
pub fn local_models(dir: &Path) -> Vec<LocalModel> {
    let Ok(entries) = std::fs::read_dir(dir.join("models")) else { return Vec::new() };
    let mut models: Vec<LocalModel> = entries
        .flatten()
        .filter_map(|e| {
            let id = e.file_name().into_string().ok()?;
            let path = model_dir(dir, &id).ok()?;
            if !MODEL_FILES.iter().all(|f| path.join(f).is_file()) {
                return None;
            }
            let config = read_config(path.join("config.json")).ok()?;
            let bytes = MODEL_FILES.iter().filter_map(|f| path.join(f).metadata().ok()).map(|m| m.len()).sum();
            let attribution = std::fs::read_to_string(path.join(LICENSE_FILE))
                .ok()
                .map(|t| t.lines().take(2).map(str::trim).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" · "))
                .filter(|a| !a.is_empty());
            let voices = config.voices.iter().map(|v| v.name.clone()).collect();
            Some(LocalModel { speed: has_speed(&config), voices, languages: config.languages, bytes, attribution, id })
        })
        .collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    models
}

// ------------------------------------------------------------ voices

/// A voice of Gradium's catalog: what the model only knows by name.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct CatalogVoice {
    pub name: String,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub locale: Option<String>,
    #[serde(default)]
    pub gender: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
}

fn catalog_file(dir: &Path) -> PathBuf {
    dir.join(ptts::voice_catalog::CATALOG_FILE)
}

/// The catalog as it is on this device (no network); empty before the first download.
pub fn catalog_entries(dir: &Path) -> Vec<CatalogVoice> {
    let text = std::fs::read_to_string(catalog_file(dir)).unwrap_or_default();
    text.lines().filter_map(|l| serde_json::from_str(l).ok()).collect()
}

/// The voice a language reads with when none is chosen: the catalog's first one of that language
/// the model has; None = the model's "default".
pub fn default_voice<'a>(catalog: &'a [CatalogVoice], model_voices: &[String], lang: &str) -> Option<&'a CatalogVoice> {
    catalog.iter().find(|v| v.language.as_deref() == Some(lang) && model_voices.contains(&v.name))
}

// ------------------------------------------------------------ Phonon

/// Speaking rate (1 = normal) → Phonon's `duration_delta`. Measured on Phonon 31m: −0.5 speaks
/// ~1.3× as fast, +0.5 ~0.8×; beyond that it barely changes and gets unstable.
pub fn duration_delta(speed: f32) -> f32 {
    ((1.0 - speed) * 1.7).clamp(-0.5, 0.5)
}

/// Loads a checkpoint for the CPU (weights quantized to q8 on load, ~20× realtime on one Apple core)
/// with the voices baked into it. Text is normalized per request (`stream`), so one loaded model
/// serves every language it speaks.
pub fn load(model: &Path, speed: f32) -> Result<Synth> {
    let checkpoint = Checkpoint::resolve(model, ResolveOptions { quant: Quant::Q80, weights: None })
        .map_err(|e| anyhow!("Phonon-Modell lässt sich nicht laden: {e}"))?;
    let mut builder = checkpoint.builder(Normalize::OFF).device(DeviceKind::Cpu);
    if has_speed(&checkpoint.config) {
        builder = builder.condition(DURATION_DELTA, format!("{:.2}", duration_delta(speed)));
    }
    let mut synth = builder.build().map_err(|e| anyhow!("Phonon-Modell lässt sich nicht laden: {e}"))?;
    checkpoint.register_voices(&mut synth);
    Ok(synth)
}

/// Starts generating `text` (normalized as `lang`) in `voice`. Without one – or with one the model
/// doesn't have (warning) – it reads with the catalog's first voice of that language, else "default".
pub fn stream(synth: &Synth, dir: &Path, text: &str, lang: &str, voice: Option<&str>) -> Result<(SpeechStream, Option<String>)> {
    let normalize = lang.parse::<Lang>().map(Normalize::for_lang).unwrap_or(Normalize::OFF);
    let text = normalize.apply(text);
    let known = synth.voices();
    let mut warning = None;
    let mut chosen = voice.filter(|v| !v.is_empty() && *v != "default").map(str::to_string);
    if let Some(v) = chosen.take_if(|v| !known.contains(v)) {
        warning = Some(format!("Stimme „{v}“ passt nicht zu diesem Modell – Standardstimme."));
    }
    if chosen.is_none() {
        chosen = default_voice(&catalog_entries(dir), &known, lang).map(|v| v.name.clone());
    }
    let options = chosen.map_or_else(SpeechOptions::default, |v| SpeechOptions::default().voice(v));
    let stream = synth.stream_with(&text, &options).map_err(|e| anyhow!("Phonon: {e}"))?;
    Ok((stream, warning))
}

/// How a [`synthesize`] ended.
#[derive(Debug, PartialEq)]
pub struct Spoken {
    /// false: `stopped` cut it short
    pub complete: bool,
    /// from [`stream`]: the chosen voice doesn't fit the model
    pub warning: Option<String>,
}

/// Generates `text` like [`stream`] and hands it to `on_pcm` as [`OUTPUT_RATE`] mono s16 while it is
/// generated. `stopped` is asked before every chunk; once it says yes, generation ends there (dropping
/// the stream stops ptts' workers) and nothing more is handed out.
pub fn synthesize(
    synth: &Synth,
    dir: &Path,
    text: &str,
    lang: &str,
    voice: Option<&str>,
    stopped: impl Fn() -> bool,
    mut on_pcm: impl FnMut(&[i16]),
) -> Result<Spoken> {
    let (chunks, warning) = stream(synth, dir, text, lang, voice)?;
    let rate = chunks.sample_rate();
    // Phonon's Mimi decoder speaks 24 kHz already; other checkpoints would not need to
    let mut resampler = (rate != OUTPUT_RATE).then(|| Resampler::new(rate as f64, OUTPUT_RATE as f64));
    let (mut resampled, mut pcm) = (Vec::new(), Vec::new());
    for chunk in chunks {
        if stopped() {
            return Ok(Spoken { complete: false, warning });
        }
        let chunk = chunk.map_err(|e| anyhow!("Phonon: {e}"))?;
        let samples = match &mut resampler {
            Some(r) => {
                resampled.clear();
                r.push(&chunk, &mut resampled);
                &resampled
            }
            None => &chunk,
        };
        pcm.clear();
        pcm.extend(samples.iter().copied().map(pcm16));
        on_pcm(&pcm);
    }
    Ok(Spoken { complete: true, warning })
}

/// One loaded checkpoint (a few hundred ms to load) for the next request; keyed by model and rate.
#[derive(Default, Clone)]
pub struct Loaded(Arc<Mutex<Option<(PathBuf, i32, Arc<Synth>)>>>);

impl Loaded {
    pub fn get(&self, model: &Path, speed: f32) -> Result<Arc<Synth>> {
        let key = (duration_delta(speed) * 100.0).round() as i32;
        let mut slot = self.0.lock().unwrap();
        if let Some((p, k, synth)) = slot.as_ref()
            && p == model
            && *k == key
        {
            return Ok(synth.clone());
        }
        *slot = None; // free the old model first
        let synth = Arc::new(load(model, speed)?);
        *slot = Some((model.to_path_buf(), key, synth.clone()));
        Ok(synth)
    }

    pub fn forget(&self) {
        *self.0.lock().unwrap() = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn model_ids() {
        let dir = Path::new("/s");
        assert_eq!(model_dir(dir, "phonon-40m-multilingual").unwrap(), Path::new("/s/models/phonon-40m-multilingual"));
        assert!(model_dir(dir, "../x").is_err());
        assert!(model_dir(dir, "phonon-../x").is_err());
        assert!(model_dir(dir, "whisper-base").is_err());
        assert!(model_dir(dir, "phonon-40m.part").is_err());
        assert_eq!(model_page("phonon-40m-multilingual"), "https://ollama.com/library/phonon:40m-multilingual");
    }

    #[test]
    fn speed_maps_to_duration_delta() {
        assert_eq!(duration_delta(1.0), 0.0);
        assert!(duration_delta(1.3) < -0.4 && duration_delta(1.3) >= -0.5);
        assert!(duration_delta(0.8) > 0.3);
        assert_eq!(duration_delta(3.0), -0.5);
    }

    #[test]
    fn default_voice_per_language() {
        let v = |name: &str, lang: &str| CatalogVoice { name: name.into(), language: Some(lang.into()), locale: None, gender: None, description: None };
        let catalog = [v("Zoey", "en"), v("Nele", "de"), v("Juniper", "en"), v("Anton", "de")];
        let model: Vec<String> = ["default", "Juniper", "Anton", "Nele"].map(String::from).to_vec();
        // the catalog's order decides, among the voices the model has
        assert_eq!(default_voice(&catalog, &model, "en").map(|v| v.name.as_str()), Some("Juniper"));
        assert_eq!(default_voice(&catalog, &model, "de").map(|v| v.name.as_str()), Some("Nele"));
        assert!(default_voice(&catalog, &model, "fr").is_none());
        assert!(default_voice(&[], &model, "de").is_none());
    }

    /// The desktop app's speech folder; the test below only runs where read aloud downloaded a model.
    fn app_speech_dir() -> Option<PathBuf> {
        let home = std::env::var_os("HOME")?;
        let dir = Path::new(&home).join("Library/Application Support/app.hollr.desktop/speech");
        local_models(&dir).iter().any(|m| m.id == "phonon-40m-multilingual").then_some(dir)
    }

    #[test]
    fn synthesizes_german_with_the_local_model() {
        let Some(dir) = app_speech_dir() else {
            eprintln!("no phonon-40m-multilingual in the desktop app's data – skipped");
            return;
        };
        let t = Instant::now();
        let synth = load(&model_dir(&dir, "phonon-40m-multilingual").unwrap(), 1.0).unwrap();
        let loaded = t.elapsed();
        let t = Instant::now();
        let mut first = None;
        let mut samples = 0;
        let spoken = synthesize(&synth, &dir, "Alles klar, ich schaue mir das gleich an.", "de", None, || false, |pcm| {
            first.get_or_insert(t.elapsed());
            samples += pcm.len();
        })
        .unwrap();
        let first = first.expect("audio");
        let seconds = samples as f64 / OUTPUT_RATE as f64;
        eprintln!(
            "phonon-40m-multilingual: load {:.0} ms, first chunk {:.0} ms, {seconds:.2} s of audio in {:.0} ms",
            loaded.as_secs_f64() * 1000.0,
            first.as_secs_f64() * 1000.0,
            t.elapsed().as_secs_f64() * 1000.0
        );
        assert!(spoken.complete && spoken.warning.is_none());
        assert!(seconds > 1.0 && seconds < 8.0, "{seconds} s for one short sentence");

        // stopped after the first chunk: nothing more comes
        let mut chunks = 0;
        let stop = std::cell::Cell::new(false);
        let spoken = synthesize(&synth, &dir, "Das ist ein etwas längerer Satz, der nicht zu Ende gesprochen wird.", "de", None, || stop.get(), |_| {
            chunks += 1;
            stop.set(true);
        })
        .unwrap();
        assert!(!spoken.complete);
        assert_eq!(chunks, 1);
    }
}
