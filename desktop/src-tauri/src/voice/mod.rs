//! On-device voice conversation with an omp session (docs/live-local/SPEC.md). This module holds the interfaces:
//! audio with echo cancellation, which the platforms implement – macOS talks to the Swift helper `hollr-voice`
//! (mac.rs), Linux runs webrtc-audio-processing in-process (linux.rs) – and the model, which runs on the server of
//! the bound session for all of them (brain.rs, `hollr gate brain`). The session (session.rs) runs one conversation
//! with them: listening with Whisper (listen.rs, turn.rs) and speaking with Phonon or the system voice (speak.rs).
//! The conversation itself (states, fast rules, fillers, progress, the omp session it talks to) lives in the
//! frontend (desktop/src/lib/voice/).

mod brain;
#[cfg(target_os = "linux")]
pub mod linux;
mod listen;
#[cfg(target_os = "macos")]
pub mod mac;
pub mod session;
mod speak;
mod turn;

use std::sync::Arc;

use serde::{Deserialize, Serialize};

/// Sends one `voice` event to the frontend (the session adds its id).
pub type Emit = Arc<dyn Fn(serde_json::Value) + Send + Sync>;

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
#[serde(rename_all = "camelCase")]
pub struct BrainTurn {
    pub user: String,
    pub hollr: String,
}

/// The session state the model sees (SPEC §8.2); text fields already prepared for speech. camelCase on the wire to
/// the server (SPEC §8.5) and from the frontend.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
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
    /// omp's interim texts of the running turn (last 3, oldest first, at most 300 characters each): silent
    /// progress for the model, never read out
    pub progress: Vec<String>,
}

/// One open question of omp. Indexes are 0-based like the session's ask; the model's `answer_question` counts from 1
/// (as spoken: "die zweite") and the server converts its arguments back before they reach the device.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrainQuestion {
    pub question: String,
    pub options: Vec<String>,
    pub recommended: Option<u32>,
    pub multi: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrainRequest {
    pub utterance: String,
    pub lang: Lang,
    pub context: BrainContext,
    pub memory: Vec<BrainTurn>,
}

/// A new step while omp works (SPEC §6).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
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

/// The model (SPEC §8): `brain::ServerBrain` over the channel of SPEC §8.5; tool calls go to the frontend.
pub trait VoiceBrain: Send + Sync {
    /// what Hollr says (empty = nothing); tool calls run through `tools` before it returns
    fn respond(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> anyhow::Result<String>;
    fn narrate(&self, step: &BrainStep, lang: Lang) -> Option<String>;
    fn summarize(&self, answer: &str, len: SummaryLength, lang: Lang) -> anyhow::Result<String>;
}
