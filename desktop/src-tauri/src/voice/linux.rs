//! Linux backend of the voice conversation (SPEC §10.2): `LinuxAudio` (cpal + WebRTC echo cancellation) and
//! `LinuxBrain` (Qwen3 with llama.cpp in the `hollr-brain` runner, desktop/hollr-brain/). The model file comes from
//! `model::download` into `model::dir(<app data>)`.

mod answer;
mod audio;
mod brain;
pub mod model;
mod prompt;
mod runner;

pub use audio::LinuxAudio;
pub use brain::LinuxBrain;

/// Whether this installation can run the local model at all: the runner is there and the CPU is fast enough (the
/// model may still have to be downloaded).
pub fn brain_supported() -> bool {
    runner::cpu_supported() && runner::binary().is_some()
}
