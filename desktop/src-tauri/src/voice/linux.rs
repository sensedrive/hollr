//! Linux backend of the voice conversation (SPEC §10.2): `LinuxAudio` (cpal + WebRTC echo cancellation). The model
//! runs on the server like on every platform (brain.rs).

mod audio;

pub use audio::LinuxAudio;
