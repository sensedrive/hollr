//! On-device voice conversation with an omp session (docs/live-local/SPEC.md). This module holds the interfaces the
//! platform backends implement: audio with echo cancellation and the local model. macOS talks to the Swift helper
//! `hollr-voice` (mac.rs), Linux runs webrtc-audio-processing and llama.cpp in-process (linux.rs). The conversation
//! itself (states, fast rules, fillers, progress) lives in the frontend (desktop/src/lib/voice/).

#![allow(dead_code)] // the Tauri commands that use these come with the conversation package

#[cfg(target_os = "linux")]
pub mod linux;
#[cfg(target_os = "macos")]
pub mod mac;

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    De,
    En,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SummaryLength {
    Short,
    Medium,
}

/// One round of the conversation as the user really heard it (SPEC §7.3, §8.2).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BrainTurn {
    pub user: String,
    pub hollr: String,
}

/// The session state the model sees (SPEC §8.2); text fields already prepared for speech.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct BrainContext {
    pub session_title: String,
    pub status: String,
    pub phase: Option<String>,
    pub todo_done: u32,
    pub todo_total: u32,
    pub intent: Option<String>,
    /// the open question(s) of omp, empty = none (SPEC §8.4)
    pub ask: Vec<BrainQuestion>,
    /// omp's last answer, at most 1500 characters
    pub last_answer: Option<String>,
    /// other sessions: "title (status)"
    pub sessions: Vec<String>,
}

/// One open question of omp. Indexes are 0-based here like the server's ask; the model's `answer_question` tool
/// counts from 1 (as spoken: "die zweite") and the brain converts.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct BrainQuestion {
    pub question: String,
    pub options: Vec<String>,
    pub recommended: Option<u32>,
    pub multi: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BrainRequest {
    pub utterance: String,
    pub lang: Lang,
    pub context: BrainContext,
    pub memory: Vec<BrainTurn>,
}

/// A new step while omp works (SPEC §6).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BrainStep {
    pub phase: Option<String>,
    pub intent: Option<String>,
}

/// Microphone with echo cancellation plus the speaker it cancels (PCM s16 mono).
pub trait VoiceAudio: Send {
    /// mic frames at 16 kHz, echo already removed
    fn start(&mut self, on_frame: Box<dyn Fn(&[i16]) + Send>) -> anyhow::Result<()>;
    /// speech to play, 24 kHz
    fn enqueue(&mut self, pcm24k: &[i16], tag: u64);
    /// silent at once, queue emptied
    fn flush(&mut self);
    /// SPEC §2 duckGainDb
    fn set_ducked(&mut self, ducked: bool);
    /// samples of `tag` that reached the speaker
    fn played_samples(&self, tag: u64) -> usize;
    fn stop(&mut self);
}

/// The model's tool calls (SPEC §8.3) – executed by the frontend against the session, the result comes back as text.
pub trait BrainToolCaller: Sync {
    fn call(&self, name: &str, args: serde_json::Value) -> anyhow::Result<String>;
}

/// The local model (SPEC §8).
pub trait VoiceBrain: Send + Sync {
    /// what Hollr says (empty = nothing); tool calls run through `tools` before it returns
    fn respond(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> anyhow::Result<String>;
    /// SPEC §3, within 400 ms; false on timeout
    fn is_turn_complete(&self, text: &str, lang: Lang) -> bool;
    fn narrate(&self, step: &BrainStep, lang: Lang) -> Option<String>;
    fn summarize(&self, answer: &str, len: SummaryLength, lang: Lang) -> anyhow::Result<String>;
}
