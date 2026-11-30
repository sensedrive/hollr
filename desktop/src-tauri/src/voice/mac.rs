//! macOS backend: the Swift helper `hollr-voice` (desktop/voice-helper/, bundled as a Tauri sidecar next to the app
//! binary) runs the microphone with the system's echo cancellation and the speaker it cancels – audio only, the model
//! runs on the server (brain.rs). Protocol (SPEC §10.2): JSON lines, commands `{"m":…}` on its stdin, events
//! `{"ev":…}` on its stdout; a command with an `id` gets exactly one `{"ev":"result","id",value|error}`.
//!
//! The helper crashing fails the calls in flight; the next call starts a new one, and a running microphone is
//! restarted at once (unless it keeps crashing).

use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{anyhow, Context, Result};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde_json::{json, Value};

use super::VoiceAudio;

/// voice processing takes ~2 s to come up on a MacBook
const START_TIMEOUT: Duration = Duration::from_secs(10);
/// asked during barge-in; the helper answers from memory
const PLAYED_TIMEOUT: Duration = Duration::from_millis(250);
/// more crashes than this within `CRASH_WINDOW` and the microphone is not restarted again
const MAX_RESTARTS: usize = 3;
const CRASH_WINDOW: Duration = Duration::from_secs(60);

/// Where the bundle (and `tauri dev`) puts the sidecar: next to the app's own binary.
pub fn bundled_path() -> Result<PathBuf> {
    let exe = std::env::current_exe().context("own executable")?;
    Ok(exe.with_file_name("hollr-voice"))
}

type Reply = Result<Value, String>;

struct Proc {
    child: Child,
    stdin: ChildStdin,
    generation: u64,
}

type FrameSink = Box<dyn Fn(&[i16]) + Send>;

struct Shared {
    path: PathBuf,
    proc: Mutex<Option<Proc>>,
    /// request id → the process generation it went to and where its reply goes
    pending: Mutex<HashMap<u64, (u64, Sender<Reply>)>>,
    next_id: AtomicU64,
    generations: AtomicU64,
    /// called on the reader thread under this lock: the callback must not start or stop the audio itself
    on_frame: Mutex<Option<FrameSink>>,
    /// the microphone should be running: a crash restarts it
    audio_on: AtomicBool,
    closing: AtomicBool,
    crashes: Mutex<VecDeque<Instant>>,
}

/// The helper process, started on first use. Dropping the last handle ends it.
pub struct Helper {
    shared: Arc<Shared>,
}

impl Helper {
    pub fn new(path: PathBuf) -> Arc<Helper> {
        Arc::new(Helper {
            shared: Arc::new(Shared {
                path,
                proc: Mutex::new(None),
                pending: Mutex::new(HashMap::new()),
                next_id: AtomicU64::new(1),
                generations: AtomicU64::new(0),
                on_frame: Mutex::new(None),
                audio_on: AtomicBool::new(false),
                closing: AtomicBool::new(false),
                crashes: Mutex::new(VecDeque::new()),
            }),
        })
    }

    /// the sidecar of this app
    pub fn bundled() -> Result<Arc<Helper>> {
        Ok(Self::new(bundled_path()?))
    }
}

impl Drop for Helper {
    fn drop(&mut self) {
        self.shared.shutdown();
    }
}

impl Shared {
    /// A command without reply; dropped when no helper runs and `spawn` is false (audio commands: without a running
    /// microphone there is nothing to play to).
    fn send(self: &Arc<Self>, msg: &Value, spawn: bool) -> Result<()> {
        let mut proc = self.proc.lock().unwrap();
        if proc.is_none() && !spawn {
            return Ok(());
        }
        let p = self.ensure_running(&mut proc)?;
        write_line(&mut p.stdin, msg)
    }

    /// A command with `id`; the reply arrives on the receiver. The sender is dropped when the helper exits, so the
    /// receiver never waits for a dead process.
    fn request(self: &Arc<Self>, mut msg: Value, spawn: bool) -> Result<(u64, Receiver<Reply>)> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        msg["id"] = json!(id);
        let (tx, rx) = mpsc::channel();
        let mut proc = self.proc.lock().unwrap();
        if proc.is_none() && !spawn {
            return Err(anyhow!("hollr-voice is not running"));
        }
        let p = self.ensure_running(&mut proc)?;
        self.pending.lock().unwrap().insert(id, (p.generation, tx));
        if let Err(e) = write_line(&mut p.stdin, &msg) {
            self.pending.lock().unwrap().remove(&id);
            return Err(e);
        }
        Ok((id, rx))
    }

    /// waits for the result of `request`, at most `timeout`
    fn call(self: &Arc<Self>, msg: Value, spawn: bool, timeout: Duration) -> Result<Value> {
        let (id, rx) = self.request(msg, spawn)?;
        let reply = rx.recv_timeout(timeout).map_err(|e| match e {
            RecvTimeoutError::Timeout => {
                self.pending.lock().unwrap().remove(&id);
                anyhow!("hollr-voice did not answer within {} ms", timeout.as_millis())
            }
            RecvTimeoutError::Disconnected => anyhow!("hollr-voice stopped"),
        })?;
        reply.map_err(|e| anyhow!(e))
    }

    fn ensure_running<'a>(self: &Arc<Self>, proc: &'a mut Option<Proc>) -> Result<&'a mut Proc> {
        if proc.is_none() {
            *proc = Some(self.spawn()?);
        }
        Ok(proc.as_mut().expect("just started"))
    }

    fn spawn(self: &Arc<Self>) -> Result<Proc> {
        let mut child = Command::new(&self.path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .with_context(|| format!("start {}", self.path.display()))?;
        let generation = self.generations.fetch_add(1, Ordering::Relaxed) + 1;
        let stdout = child.stdout.take().expect("piped stdout");
        let stderr = child.stderr.take().expect("piped stderr");
        let stdin = child.stdin.take().expect("piped stdin");
        let shared = self.clone();
        std::thread::Builder::new()
            .name("hollr-voice-out".into())
            .spawn(move || {
                for line in BufReader::new(stdout).lines() {
                    let Ok(line) = line else { break };
                    shared.event(&line);
                }
                shared.exited(generation);
            })
            .context("reader thread")?;
        // the helper's own complaints (crash reports, system errors) go to the diagnostic log
        std::thread::Builder::new()
            .name("hollr-voice-err".into())
            .spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    crate::diag::write(&format!("hollr-voice: {line}"));
                }
            })
            .context("stderr thread")?;
        Ok(Proc { child, stdin, generation })
    }

    fn event(self: &Arc<Self>, line: &str) {
        let Ok(msg) = serde_json::from_str::<Value>(line) else {
            crate::diag::write(&format!("hollr-voice: not JSON: {}", line.chars().take(120).collect::<String>()));
            return;
        };
        match msg["ev"].as_str() {
            Some("mic") => {
                let Some(pcm) = msg["pcm"].as_str().and_then(|b| STANDARD.decode(b).ok()) else { return };
                let samples: Vec<i16> = pcm.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect();
                if let Some(on_frame) = self.on_frame.lock().unwrap().as_ref() {
                    on_frame(&samples);
                }
            }
            Some("result") => {
                let Some(id) = msg["id"].as_u64() else { return };
                let Some((_, tx)) = self.pending.lock().unwrap().remove(&id) else { return };
                let result = match msg.get("error").and_then(Value::as_str) {
                    Some(e) => Err(e.to_string()),
                    None => Ok(msg.get("value").cloned().unwrap_or(Value::Null)),
                };
                let _ = tx.send(result);
            }
            Some("error") => crate::diag::write(&format!("hollr-voice: {}", msg["msg"].as_str().unwrap_or_default())),
            _ => {}
        }
    }

    /// The helper's stdout closed: it exited or crashed.
    fn exited(self: &Arc<Self>, generation: u64) {
        // taken out under the lock, waited for outside it: other calls must not queue behind the dying process
        let gone = {
            let mut proc = self.proc.lock().unwrap();
            if proc.as_ref().is_some_and(|p| p.generation == generation) { proc.take() } else { None }
        };
        if let Some(mut p) = gone {
            let status = p.child.wait();
            if !self.closing.load(Ordering::Relaxed) {
                crate::diag::write(&format!("hollr-voice exited: {status:?}"));
            }
        }
        // dropping the senders fails the calls that went to this process
        self.pending.lock().unwrap().retain(|_, (g, _)| *g != generation);
        if self.closing.load(Ordering::Relaxed) || !self.audio_on.load(Ordering::Relaxed) {
            return;
        }
        let now = Instant::now();
        {
            let mut crashes = self.crashes.lock().unwrap();
            crashes.retain(|t| now.duration_since(*t) < CRASH_WINDOW);
            if crashes.len() >= MAX_RESTARTS {
                crate::diag::write("hollr-voice keeps crashing: microphone not restarted");
                self.audio_on.store(false, Ordering::Relaxed);
                return;
            }
            crashes.push_back(now);
        }
        // the reply is only logged: there is no caller left to give it to
        match self.request(json!({"m": "start"}), true) {
            Ok((_, rx)) => {
                std::thread::spawn(move || {
                    if let Ok(Err(e)) = rx.recv_timeout(START_TIMEOUT) {
                        crate::diag::write(&format!("hollr-voice: microphone restart failed: {e}"));
                    }
                });
            }
            Err(e) => crate::diag::write(&format!("hollr-voice: restart failed: {e:#}")),
        }
    }

    /// stdin closed = the helper stops its audio and exits; killed if it does not within a second
    fn shutdown(&self) {
        self.closing.store(true, Ordering::Relaxed);
        self.audio_on.store(false, Ordering::Relaxed);
        let Some(Proc { mut child, stdin, .. }) = self.proc.lock().unwrap().take() else { return };
        drop(stdin);
        let deadline = Instant::now() + Duration::from_secs(1);
        while Instant::now() < deadline {
            if let Ok(Some(_)) = child.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn write_line(stdin: &mut ChildStdin, msg: &Value) -> Result<()> {
    let mut line = serde_json::to_vec(msg)?;
    line.push(b'\n');
    stdin.write_all(&line).context("write to hollr-voice")
}

fn pcm_base64(samples: &[i16]) -> String {
    let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    STANDARD.encode(bytes)
}

/// Microphone and speaker through the helper's voice-processing audio engine.
pub struct MacAudio {
    helper: Arc<Helper>,
}

impl MacAudio {
    pub fn new(helper: Arc<Helper>) -> Self {
        Self { helper }
    }
}

impl VoiceAudio for MacAudio {
    fn start(&mut self, on_frame: Box<dyn Fn(&[i16]) + Send>) -> Result<()> {
        let shared = &self.helper.shared;
        *shared.on_frame.lock().unwrap() = Some(on_frame);
        shared.audio_on.store(true, Ordering::Relaxed);
        let started = shared.call(json!({"m": "start"}), true, START_TIMEOUT);
        if started.is_err() {
            shared.audio_on.store(false, Ordering::Relaxed);
            *shared.on_frame.lock().unwrap() = None;
        }
        started.map(|_| ()).context("microphone")
    }

    fn enqueue(&mut self, pcm24k: &[i16], tag: u64) {
        let msg = json!({"m": "play", "tag": tag, "pcm": pcm_base64(pcm24k)});
        if let Err(e) = self.helper.shared.send(&msg, false) {
            crate::diag::write(&format!("hollr-voice play: {e:#}"));
        }
    }

    fn flush(&mut self) {
        let _ = self.helper.shared.send(&json!({"m": "flush"}), false);
    }

    fn set_ducked(&mut self, ducked: bool) {
        let _ = self.helper.shared.send(&json!({"m": "duck", "on": ducked}), false);
    }

    fn played_samples(&self, tag: u64) -> usize {
        let played = self.helper.shared.call(json!({"m": "played", "tag": tag}), false, PLAYED_TIMEOUT);
        played.ok().and_then(|v| v.as_u64()).unwrap_or(0) as usize
    }

    fn stop(&mut self) {
        let shared = &self.helper.shared;
        shared.audio_on.store(false, Ordering::Relaxed);
        let _ = shared.send(&json!({"m": "stop"}), false);
        *shared.on_frame.lock().unwrap() = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// Stands in for hollr-voice: answers every command, logs each start (pid) to `spawns` and crashes when asked
    /// for the played samples of tag 99.
    const FAKE: &str = r#"#!/usr/bin/env python3
import base64, json, os, sys
with open(sys.argv[0] + ".spawns", "a") as f:
    f.write("%d\n" % os.getpid())
def out(m):
    sys.stdout.write(json.dumps(m) + "\n"); sys.stdout.flush()
played = {}
for line in sys.stdin:
    m = json.loads(line); c = m["m"]; i = m.get("id")
    if c == "start":
        out({"ev": "result", "id": i, "value": None})
        for _ in range(3):
            out({"ev": "mic", "pcm": base64.b64encode(b"\x01\x00\xff\xff" * 160).decode()})
    elif c == "play":
        played[m["tag"]] = played.get(m["tag"], 0) + len(base64.b64decode(m["pcm"])) // 2
    elif c == "played":
        if m["tag"] == 99:
            os._exit(3)
        out({"ev": "result", "id": i, "value": played.get(m["tag"], 0)})
"#;

    struct Fake {
        dir: PathBuf,
        path: PathBuf,
    }

    impl Fake {
        fn new(name: &str) -> Fake {
            let dir = std::env::temp_dir().join(format!("hollr-voice-test-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("hollr-voice");
            std::fs::write(&path, FAKE).unwrap();
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
            Fake { dir, path }
        }

        fn spawns(&self) -> Vec<u32> {
            let log = std::fs::read_to_string(self.path.with_extension("spawns")).unwrap_or_default();
            log.lines().map(|l| l.parse().unwrap()).collect()
        }
    }

    impl Drop for Fake {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn alive(pid: u32) -> bool {
        Command::new("kill").args(["-0", &pid.to_string()]).stderr(Stdio::null()).status().unwrap().success()
    }

    fn until(what: &str, mut f: impl FnMut() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !f() {
            assert!(Instant::now() < deadline, "timed out waiting for {what}");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    #[test]
    fn audio_frames_and_playback() {
        let fake = Fake::new("audio");
        let mut audio = MacAudio::new(Helper::new(fake.path.clone()));
        // without a running microphone nothing is started for playback
        audio.enqueue(&[1, 2, 3], 1);
        assert_eq!(audio.played_samples(1), 0);
        assert!(fake.spawns().is_empty());
        let frames = Arc::new(Mutex::new(Vec::<Vec<i16>>::new()));
        let sink = frames.clone();
        audio.start(Box::new(move |f| sink.lock().unwrap().push(f.to_vec()))).unwrap();
        until("mic frames", || frames.lock().unwrap().len() == 3);
        assert_eq!(&frames.lock().unwrap()[0][..2], &[1, -1]);
        audio.enqueue(&vec![0; 2400], 4);
        audio.enqueue(&vec![0; 600], 4);
        audio.set_ducked(true);
        audio.flush();
        assert_eq!(audio.played_samples(4), 3000);
        audio.stop();
    }

    #[test]
    fn crash_fails_the_call_and_restarts_the_microphone() {
        let fake = Fake::new("crash");
        let helper = Helper::new(fake.path.clone());
        let mut audio = MacAudio::new(helper.clone());
        let frames = Arc::new(Mutex::new(0usize));
        let sink = frames.clone();
        audio.start(Box::new(move |_| *sink.lock().unwrap() += 1)).unwrap();
        until("mic frames", || *frames.lock().unwrap() == 3);
        assert_eq!(audio.played_samples(99), 0);
        // a new helper with the microphone running again, and it answers
        until("restart", || *frames.lock().unwrap() == 6);
        audio.enqueue(&[0; 10], 5);
        assert_eq!(audio.played_samples(5), 10);
        let spawns = fake.spawns();
        assert_eq!(spawns.len(), 2);
        assert!(!alive(spawns[0]));

        // dropping the last handle ends the helper
        drop((audio, helper));
        until("helper exit", || !alive(spawns[1]));
    }

    #[test]
    fn missing_helper_fails_the_start() {
        let mut audio = MacAudio::new(Helper::new(PathBuf::from("/nonexistent/hollr-voice")));
        assert!(audio.start(Box::new(|_| {})).is_err());
    }
}
