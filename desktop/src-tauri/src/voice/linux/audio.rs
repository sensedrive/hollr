//! `VoiceAudio` on Linux: cpal microphone and speaker with WebRTC's audio processing in between – echo cancellation
//! (AEC3) against exactly what goes to the speaker, noise suppression and a high-pass filter. Everything is processed
//! at 16 kHz in 10 ms frames, the rate the speech recognition wants; the speaker gets the 24 kHz speech resampled to
//! its own rate. The default devices are ALSA's "default", i.e. PipeWire/PulseAudio, which follows device changes
//! itself; a broken stream is opened again.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread::JoinHandle;
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{ErrorKind, SampleFormat, StreamConfig};
use webrtc_audio_processing::Processor;
use webrtc_audio_processing::config::{Config, EchoCanceller, HighPassFilter, NoiseSuppression};

use crate::dictation::Downsampler;
use crate::voice::VoiceAudio;

/// the processing rate: what the microphone frames come out at
const RATE: u32 = 16_000;
/// 10 ms, the frame of WebRTC's audio processing
const FRAME: usize = RATE as usize / 100;
/// the speech that comes in
const SPEECH_RATE: f64 = 24_000.0;
/// SPEC §2 duckGainDb
const DUCK_GAIN_DB: f32 = -18.0;
/// ducking fades over about this long instead of clicking
const DUCK_FADE_S: f32 = 0.02;
/// tags whose played samples are kept (the conversation asks right after stopping)
const PLAYED_TAGS: usize = 32;

fn processor() -> Result<Processor> {
    let apm = Processor::new(RATE).map_err(|e| anyhow!("Echo-Unterdrückung: {e}"))?;
    apm.set_config(Config {
        echo_canceller: Some(EchoCanceller::default()),
        noise_suppression: Some(NoiseSuppression::default()),
        high_pass_filter: Some(HighPassFilter::default()),
        ..Config::default()
    });
    Ok(apm)
}

struct Chunk {
    tag: u64,
    pcm: Vec<f32>,
    pos: usize,
}

/// The speech waiting for the speaker (24 kHz) and how much of each tag was played.
#[derive(Default)]
struct Queue {
    chunks: VecDeque<Chunk>,
    played: VecDeque<(u64, usize)>,
}

impl Queue {
    fn push(&mut self, pcm24k: &[i16], tag: u64) {
        let pcm = pcm24k.iter().map(|s| *s as f32 / 32768.0).collect();
        self.chunks.push_back(Chunk { tag, pcm, pos: 0 });
    }

    /// The next 24 kHz sample, counted for its tag; None when nothing is queued.
    fn pop(&mut self) -> Option<f32> {
        while self.chunks.front().is_some_and(|c| c.pos >= c.pcm.len()) {
            self.chunks.pop_front();
        }
        let chunk = self.chunks.front_mut()?;
        let s = chunk.pcm[chunk.pos];
        chunk.pos += 1;
        let tag = chunk.tag;
        match self.played.iter_mut().rev().find(|(t, _)| *t == tag) {
            Some((_, n)) => *n += 1,
            None => {
                if self.played.len() == PLAYED_TAGS {
                    self.played.pop_front();
                }
                self.played.push_back((tag, 1));
            }
        }
        Some(s)
    }

    fn played(&self, tag: u64) -> usize {
        self.played.iter().rev().find(|(t, _)| *t == tag).map_or(0, |(_, n)| *n)
    }
}

/// What the audio callbacks share with the `LinuxAudio` handle.
struct Shared {
    apm: Processor,
    queue: Mutex<Queue>,
    ducked: AtomicBool,
}

/// The speaker side: 24 kHz speech → device rate (linear interpolation, pulled sample by sample so the queue can be
/// flushed at any time), ducking, and the same signal at 16 kHz as the echo canceller's reference.
struct Render {
    step: f64,
    phase: f64,
    prev: f32,
    next: f32,
    gain: f32,
    fade: f32,
    reference: Downsampler,
    pending: Vec<f32>,
    mono: Vec<f32>,
}

impl Render {
    fn new(device_rate: u32) -> Self {
        Self {
            step: SPEECH_RATE / device_rate as f64,
            phase: 0.0,
            prev: 0.0,
            next: 0.0,
            gain: 1.0,
            fade: 1.0 - (-1.0 / (DUCK_FADE_S * device_rate as f32)).exp(),
            reference: Downsampler::new(device_rate as f64),
            pending: Vec::new(),
            mono: Vec::new(),
        }
    }

    /// Fills `out` (interleaved, `channels`) and hands what it played to the echo canceller.
    fn fill(&mut self, shared: &Shared, out: &mut [f32], channels: usize) {
        let target = if shared.ducked.load(Ordering::Relaxed) { 10f32.powf(DUCK_GAIN_DB / 20.0) } else { 1.0 };
        self.mono.clear();
        {
            let mut queue = shared.queue.lock().unwrap();
            for frame in out.chunks_mut(channels) {
                while self.phase >= 1.0 {
                    self.prev = self.next;
                    self.next = queue.pop().unwrap_or(0.0);
                    self.phase -= 1.0;
                }
                self.gain += (target - self.gain) * self.fade;
                let s = (self.prev + (self.next - self.prev) * self.phase as f32) * self.gain;
                self.phase += self.step;
                frame.fill(s);
                self.mono.push(s);
            }
        }
        self.reference.push(&self.mono, &mut self.pending);
        let mut at = 0;
        while self.pending.len() - at >= FRAME {
            // the reference only fails for a wrong frame size, which FRAME rules out
            let _ = shared.apm.analyze_render_frame([&self.pending[at..at + FRAME]]);
            at += FRAME;
        }
        self.pending.drain(..at);
    }
}

/// The microphone side: device rate → 16 kHz mono → echo cancellation etc. → s16 frames of 10 ms.
struct Capture {
    down: Downsampler,
    pending: Vec<f32>,
    mono: Vec<f32>,
    frame: [f32; FRAME],
    pcm: [i16; FRAME],
}

impl Capture {
    fn new(device_rate: u32) -> Self {
        Self { down: Downsampler::new(device_rate as f64), pending: Vec::new(), mono: Vec::new(), frame: [0.0; FRAME], pcm: [0; FRAME] }
    }

    fn push(&mut self, apm: &Processor, data: &[f32], channels: usize, mut on_frame: impl FnMut(&[i16])) {
        self.mono.clear();
        self.mono.extend(data.chunks(channels).map(|f| f.iter().sum::<f32>() / channels as f32));
        self.down.push(&self.mono, &mut self.pending);
        let mut at = 0;
        while self.pending.len() - at >= FRAME {
            self.frame.copy_from_slice(&self.pending[at..at + FRAME]);
            at += FRAME;
            if apm.process_capture_frame([&mut self.frame[..]]).is_err() {
                continue;
            }
            for (o, s) in self.pcm.iter_mut().zip(&self.frame) {
                *o = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
            }
            on_frame(&self.pcm);
        }
        self.pending.drain(..at);
    }
}

type OnFrame = Arc<Mutex<Box<dyn Fn(&[i16]) + Send>>>;

pub struct LinuxAudio {
    shared: Arc<Shared>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl LinuxAudio {
    pub fn new() -> Result<Self> {
        let shared = Shared { apm: processor()?, queue: Mutex::default(), ducked: AtomicBool::new(false) };
        Ok(Self { shared: Arc::new(shared), stop: Arc::new(AtomicBool::new(false)), thread: None })
    }
}

impl VoiceAudio for LinuxAudio {
    fn start(&mut self, on_frame: Box<dyn Fn(&[i16]) + Send>) -> Result<()> {
        self.stop();
        self.stop = Arc::new(AtomicBool::new(false));
        let (ready_tx, ready_rx) = mpsc::channel();
        let (shared, stop) = (self.shared.clone(), self.stop.clone());
        let on_frame: OnFrame = Arc::new(Mutex::new(on_frame));
        // cpal's streams stay on the thread that made them
        let thread = std::thread::Builder::new().name("voice-audio".into()).spawn(move || run(shared, on_frame, stop, ready_tx))?;
        match ready_rx.recv() {
            Ok(Ok(())) => {
                self.thread = Some(thread);
                Ok(())
            }
            Ok(Err(e)) => Err(e),
            Err(_) => Err(anyhow!("Audio beendet")),
        }
    }

    fn enqueue(&mut self, pcm24k: &[i16], tag: u64) {
        self.shared.queue.lock().unwrap().push(pcm24k, tag);
    }

    fn flush(&mut self) {
        self.shared.queue.lock().unwrap().chunks.clear();
    }

    fn set_ducked(&mut self, ducked: bool) {
        self.shared.ducked.store(ducked, Ordering::Relaxed);
    }

    fn played_samples(&self, tag: u64) -> usize {
        self.shared.queue.lock().unwrap().played(tag)
    }

    fn stop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
        self.flush();
    }
}

impl Drop for LinuxAudio {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Keeps the streams open until `stop`; a stream that breaks is opened again. The first open's result goes to `ready`;
/// later breaks and failed reopens go to the diagnostic log (each message once in a row – a missing device would
/// otherwise write every second).
fn run(shared: Arc<Shared>, on_frame: OnFrame, stop: Arc<AtomicBool>, ready: mpsc::Sender<Result<()>>) {
    let host = cpal::default_host();
    let mut ready = Some(ready);
    let mut logged = String::new();
    let mut log = |message: String| {
        if message != logged {
            crate::diag::write(&format!("voice audio: {message}"));
            logged = message;
        }
    };
    while !stop.load(Ordering::Relaxed) {
        let fault: Arc<Mutex<Option<String>>> = Arc::default();
        match open(&host, &shared, &on_frame, &fault) {
            Ok(streams) => {
                if let Some(r) = ready.take() {
                    let _ = r.send(Ok(()));
                }
                let broke = loop {
                    if stop.load(Ordering::Relaxed) {
                        break None;
                    }
                    if let Some(message) = fault.lock().unwrap().take() {
                        break Some(message);
                    }
                    std::thread::sleep(Duration::from_millis(100));
                };
                drop(streams);
                if let Some(message) = broke {
                    log(format!("{message}; reopening"));
                }
                // another device has another echo path
                shared.apm.reinitialize();
            }
            Err(e) => {
                if let Some(r) = ready.take() {
                    let _ = r.send(Err(e));
                    return;
                }
                log(format!("{e:#}"));
                std::thread::sleep(Duration::from_secs(1));
            }
        }
    }
}

/// Error callback: glitches are fine, anything else means open again.
fn on_error(fault: &Arc<Mutex<Option<String>>>, what: &'static str) -> impl FnMut(cpal::Error) + Send + 'static {
    let fault = fault.clone();
    move |e: cpal::Error| {
        if !matches!(e.kind(), ErrorKind::Xrun | ErrorKind::RealtimeDenied) {
            fault.lock().unwrap().get_or_insert_with(|| format!("{what}: {e}"));
        }
    }
}

fn open(host: &cpal::Host, shared: &Arc<Shared>, on_frame: &OnFrame, fault: &Arc<Mutex<Option<String>>>) -> Result<[cpal::Stream; 2]> {
    let output = host.default_output_device().context("Kein Lautsprecher gefunden")?;
    let input = host.default_input_device().context("Kein Mikrofon gefunden")?;
    let out_cfg = output.default_output_config().context("Lautsprecher-Format")?;
    let in_cfg = input.default_input_config().context("Mikrofon-Format")?;

    let out_channels = out_cfg.channels() as usize;
    let out_config: StreamConfig = out_cfg.config();
    let mut render = Render::new(out_cfg.sample_rate());
    let s = shared.clone();
    let out_stream = match out_cfg.sample_format() {
        SampleFormat::F32 => output.build_output_stream::<f32, _, _>(
            out_config,
            move |d: &mut [f32], _| render.fill(&s, d, out_channels),
            on_error(fault, "Lautsprecher"),
            None,
        )?,
        SampleFormat::I16 => {
            let mut scratch = Vec::new();
            output.build_output_stream::<i16, _, _>(
                out_config,
                move |d: &mut [i16], _| {
                    scratch.resize(d.len(), 0.0);
                    render.fill(&s, &mut scratch, out_channels);
                    for (o, v) in d.iter_mut().zip(&scratch) {
                        *o = (v.clamp(-1.0, 1.0) * 32767.0) as i16;
                    }
                },
                on_error(fault, "Lautsprecher"),
                None,
            )?
        }
        f => return Err(anyhow!("Lautsprecher-Format {f:?} nicht unterstützt")),
    };

    let in_channels = in_cfg.channels() as usize;
    let in_config: StreamConfig = in_cfg.config();
    let mut capture = Capture::new(in_cfg.sample_rate());
    let (s, cb) = (shared.clone(), on_frame.clone());
    let in_stream = match in_cfg.sample_format() {
        SampleFormat::F32 => input.build_input_stream::<f32, _, _>(
            in_config,
            move |d: &[f32], _| {
                let cb = cb.lock().unwrap();
                capture.push(&s.apm, d, in_channels, |f| cb(f));
            },
            on_error(fault, "Mikrofon"),
            None,
        )?,
        SampleFormat::I16 => {
            let mut scratch = Vec::new();
            input.build_input_stream::<i16, _, _>(
                in_config,
                move |d: &[i16], _| {
                    scratch.clear();
                    scratch.extend(d.iter().map(|v| *v as f32 / 32768.0));
                    let cb = cb.lock().unwrap();
                    capture.push(&s.apm, &scratch, in_channels, |f| cb(f));
                },
                on_error(fault, "Mikrofon"),
                None,
            )?
        }
        f => return Err(anyhow!("Mikrofon-Format {f:?} nicht unterstützt")),
    };
    out_stream.play()?;
    in_stream.play()?;
    Ok([in_stream, out_stream])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shared() -> Shared {
        Shared { apm: processor().unwrap(), queue: Mutex::default(), ducked: AtomicBool::new(false) }
    }

    fn rms(x: &[f32]) -> f32 {
        (x.iter().map(|v| v * v).sum::<f32>() / x.len().max(1) as f32).sqrt()
    }

    #[test]
    fn plays_tags_in_order_counts_them_at_24k_and_flushes() {
        let s = shared();
        s.queue.lock().unwrap().push(&[8000; 2400], 1);
        s.queue.lock().unwrap().push(&[8000; 2400], 2);
        let mut render = Render::new(48_000);
        // 100 ms at 48 kHz stereo = 2400 samples of 24 kHz speech: all of tag 1
        let mut out = vec![0.0; 9600];
        render.fill(&s, &mut out, 2);
        let q = s.queue.lock().unwrap();
        assert!((q.played(1) as i64 - 2400).abs() <= 1, "{}", q.played(1));
        assert!(q.played(2) <= 1);
        drop(q);
        assert!((out[4800] - 8000.0 / 32768.0).abs() < 1e-3 && out[4800] == out[4801]);

        s.queue.lock().unwrap().chunks.clear();
        render.fill(&s, &mut out, 2);
        assert!(rms(&out[100..]) < 1e-6, "silent after a flush");
        // what was played stays known after the flush
        assert!(s.queue.lock().unwrap().played(1) >= 2399);
        assert_eq!(s.queue.lock().unwrap().played(99), 0);
    }

    #[test]
    fn ducking_lowers_the_speech_by_18_db() {
        let s = shared();
        s.queue.lock().unwrap().push(&[16000; 24000], 1);
        let mut render = Render::new(48_000);
        let mut out = vec![0.0; 4800];
        render.fill(&s, &mut out, 1);
        let loud = rms(&out[2400..]);
        s.ducked.store(true, Ordering::Relaxed);
        // the fade takes ~20 ms; measure once it has settled
        render.fill(&s, &mut out, 1);
        render.fill(&s, &mut out, 1);
        let quiet = rms(&out[2400..]);
        let db = 20.0 * (quiet / loud).log10();
        assert!((db - DUCK_GAIN_DB).abs() < 0.5, "{db} dB");
    }

    /// The speaker plays speech-like noise, the microphone hears it 40 ms later at half the level; after a few seconds
    /// the echo canceller has to take most of it out.
    #[test]
    fn echo_of_the_speaker_is_removed_from_the_microphone() {
        let s = shared();
        let mut seed = 1u32;
        let mut noise = || {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 16) as i16 as f32 / 32768.0 * 0.3
        };
        // 6 s of 24 kHz "speech": noise with a 4 Hz syllable envelope
        let speech: Vec<i16> =
            (0..24_000 * 6).map(|i| (noise() * (0.5 + 0.5 * (i as f32 * 4.0 * std::f32::consts::TAU / 24_000.0).sin()) * 32767.0) as i16).collect();
        s.queue.lock().unwrap().push(&speech, 1);
        let mut render = Render::new(48_000);
        let mut capture = Capture::new(48_000);
        let delay = 48 * 40;
        let mut echo: VecDeque<f32> = std::iter::repeat_n(0.0, delay).collect();
        let (mut heard_in, mut heard_out) = (Vec::new(), Vec::new());
        let mut out = vec![0.0; 480];
        for block in 0..600 {
            render.fill(&s, &mut out, 1);
            echo.extend(&out);
            let mic: Vec<f32> = echo.drain(..480).map(|v| v * 0.5).collect();
            capture.push(&s.apm, &mic, 1, |f| {
                if block >= 500 {
                    heard_out.extend(f.iter().map(|v| *v as f32 / 32768.0));
                }
            });
            if block >= 500 {
                heard_in.extend_from_slice(&mic);
            }
        }
        let reduction = 20.0 * (rms(&heard_in) / rms(&heard_out).max(1e-6)).log10();
        println!("echo reduced by {reduction:.1} dB");
        assert!(reduction > 20.0, "echo reduced by only {reduction:.1} dB");
    }
}
