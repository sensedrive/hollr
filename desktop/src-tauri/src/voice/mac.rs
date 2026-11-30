//! macOS backend: the Swift helper `hollr-voice` (desktop/voice-helper/, bundled as a Tauri sidecar next to the app
//! binary) runs the microphone with the system's echo cancellation, the speaker it cancels and Apple's on-device
//! model. One helper process serves both `MacAudio` and `MacBrain`. Protocol (SPEC §10.2): JSON lines, commands
//! `{"m":…}` on its stdin, events `{"ev":…}` on its stdout; a command with an `id` gets exactly one
//! `{"ev":"result","id",value|error}`. The model's tool calls come as `{"ev":"tool","id","req","name","args"}`
//! (`req` = the `respond` they belong to) and are answered with `{"m":"toolResult","id",result|error}`.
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

use super::{BrainRequest, BrainStep, BrainToolCaller, Lang, SummaryLength, VoiceAudio, VoiceBrain};

/// voice processing takes ~2 s to come up on a MacBook
const START_TIMEOUT: Duration = Duration::from_secs(10);
/// SPEC §3 / §8.4: isTurnComplete within 400 ms, else "not finished"
const TURN_TIMEOUT: Duration = Duration::from_millis(400);
/// an utterance's answer, tool calls included (SPEC §2: 1.5 s for actions, 2.5 s in words – this only ends a hang)
const RESPOND_TIMEOUT: Duration = Duration::from_secs(8);
/// SPEC §6: after a second the conversation says its template sentence
const NARRATE_TIMEOUT: Duration = Duration::from_secs(1);
const SUMMARIZE_TIMEOUT: Duration = Duration::from_secs(6);
/// asked during barge-in; the helper answers from memory
const PLAYED_TIMEOUT: Duration = Duration::from_millis(250);
/// the first `available` loads nothing, it only asks the system
const AVAILABLE_TIMEOUT: Duration = Duration::from_secs(5);
/// more crashes than this within `CRASH_WINDOW` and the microphone is not restarted again
const MAX_RESTARTS: usize = 3;
const CRASH_WINDOW: Duration = Duration::from_secs(60);

/// Where the bundle (and `tauri dev`) puts the sidecar: next to the app's own binary.
pub fn bundled_path() -> Result<PathBuf> {
    let exe = std::env::current_exe().context("own executable")?;
    Ok(exe.with_file_name("hollr-voice"))
}

enum Reply {
    Done(Result<Value, String>),
    Tool { id: Value, name: String, args: Value },
}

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

    /// A command with `id`; the reply (and, for `respond`, tool calls) arrive on the receiver. The sender is
    /// dropped when the helper exits, so the receiver never waits for a dead process.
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
    fn call(self: &Arc<Self>, msg: Value, spawn: bool, timeout: Option<Duration>) -> Result<Value> {
        let (id, rx) = self.request(msg, spawn)?;
        let reply = match timeout {
            Some(t) => rx.recv_timeout(t).map_err(|e| match e {
                RecvTimeoutError::Timeout => {
                    self.pending.lock().unwrap().remove(&id);
                    anyhow!("hollr-voice did not answer within {} ms", t.as_millis())
                }
                RecvTimeoutError::Disconnected => anyhow!("hollr-voice stopped"),
            })?,
            None => rx.recv().map_err(|_| anyhow!("hollr-voice stopped"))?,
        };
        match reply {
            Reply::Done(result) => result.map_err(|e| anyhow!(e)),
            Reply::Tool { .. } => Err(anyhow!("hollr-voice: tool call outside respond")),
        }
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
                let _ = tx.send(Reply::Done(result));
            }
            Some("tool") => {
                let tx = msg["req"].as_u64().and_then(|req| self.pending.lock().unwrap().get(&req).map(|(_, tx)| tx.clone()));
                let tool = Reply::Tool {
                    id: msg["id"].clone(),
                    name: msg["name"].as_str().unwrap_or_default().to_string(),
                    args: msg.get("args").cloned().unwrap_or(json!({})),
                };
                // the respond it belongs to is gone (RESPOND_TIMEOUT passed): the model must not wait for an answer forever
                if tx.is_none_or(|tx| tx.send(tool).is_err()) {
                    let _ = self.send(&json!({"m": "toolResult", "id": msg["id"], "error": "the request is gone"}), false);
                }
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
                    if let Ok(Reply::Done(Err(e))) = rx.recv_timeout(START_TIMEOUT) {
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
        let started = shared.call(json!({"m": "start"}), true, Some(START_TIMEOUT));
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
        let played = self.helper.shared.call(json!({"m": "played", "tag": tag}), false, Some(PLAYED_TIMEOUT));
        played.ok().and_then(|v| v.as_u64()).unwrap_or(0) as usize
    }

    fn stop(&mut self) {
        let shared = &self.helper.shared;
        shared.audio_on.store(false, Ordering::Relaxed);
        let _ = shared.send(&json!({"m": "stop"}), false);
        *shared.on_frame.lock().unwrap() = None;
    }
}

/// Apple's on-device model (macOS 27 with Apple Intelligence) through the helper.
pub struct MacBrain {
    helper: Arc<Helper>,
}

impl MacBrain {
    pub fn new(helper: Arc<Helper>) -> Self {
        Self { helper }
    }

    /// the helper's answer: false before macOS 27, with Apple Intelligence off or the model not downloaded – and without the helper
    pub fn available(&self) -> bool {
        let reply = self.helper.shared.call(json!({"m": "available"}), true, Some(AVAILABLE_TIMEOUT));
        reply.map(|v| v.as_bool() == Some(true)).unwrap_or_else(|e| {
            crate::diag::write(&format!("hollr-voice available: {e:#}"));
            false
        })
    }
}

impl VoiceBrain for MacBrain {
    fn respond(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> Result<String> {
        let shared = &self.helper.shared;
        let (id, rx) = shared.request(json!({"m": "respond", "req": req}), true)?;
        let deadline = Instant::now() + RESPOND_TIMEOUT;
        loop {
            let reply = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())).map_err(|e| match e {
                RecvTimeoutError::Timeout => {
                    // its late tool calls get an error (the "tool" event finds no request)
                    shared.pending.lock().unwrap().remove(&id);
                    anyhow!("hollr-voice did not answer within {} s", RESPOND_TIMEOUT.as_secs())
                }
                RecvTimeoutError::Disconnected => anyhow!("hollr-voice stopped"),
            })?;
            match reply {
                Reply::Done(result) => {
                    let value = result.map_err(|e| anyhow!(e))?;
                    return Ok(value.as_str().unwrap_or_default().to_string());
                }
                Reply::Tool { id, name, args } => {
                    let answer = match tools.call(&name, args) {
                        Ok(result) => json!({"m": "toolResult", "id": id, "result": result}),
                        Err(e) => json!({"m": "toolResult", "id": id, "error": format!("{e:#}")}),
                    };
                    shared.send(&answer, false)?;
                }
            }
        }
    }

    fn is_turn_complete(&self, text: &str, lang: Lang) -> bool {
        let msg = json!({"m": "turnComplete", "text": text, "lang": lang});
        let reply = self.helper.shared.call(msg, true, Some(TURN_TIMEOUT));
        reply.ok().and_then(|v| v.as_bool()).unwrap_or(false)
    }

    fn narrate(&self, step: &BrainStep, lang: Lang) -> Option<String> {
        let msg = json!({"m": "narrate", "step": step, "lang": lang});
        match self.helper.shared.call(msg, true, Some(NARRATE_TIMEOUT)) {
            Ok(v) => v.as_str().filter(|s| !s.trim().is_empty()).map(str::to_string),
            Err(e) => {
                crate::diag::write(&format!("hollr-voice narrate: {e:#}"));
                None
            }
        }
    }

    fn summarize(&self, answer: &str, len: SummaryLength, lang: Lang) -> Result<String> {
        let msg = json!({"m": "summarize", "answer": answer, "len": len, "lang": lang});
        let value = self.helper.shared.call(msg, true, Some(SUMMARIZE_TIMEOUT))?;
        value.as_str().map(str::to_string).ok_or_else(|| anyhow!("hollr-voice summarize: no text"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::BrainContext;
    use std::os::unix::fs::PermissionsExt;

    /// Stands in for hollr-voice: answers every command, logs each start (pid) to `spawns`, crashes on the
    /// utterance "crash" and answers turnComplete for "slow" too late.
    const FAKE: &str = r#"#!/usr/bin/env python3
import base64, json, os, sys, time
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
        out({"ev": "result", "id": i, "value": played.get(m["tag"], 0)})
    elif c == "available":
        out({"ev": "result", "id": i, "value": True})
    elif c == "respond":
        u = m["req"]["utterance"]
        if u == "crash":
            os._exit(3)
        out({"ev": "tool", "id": 7, "req": i, "name": "get_status", "args": {"u": u}})
        r = json.loads(sys.stdin.readline())
        assert r["m"] == "toolResult" and r["id"] == 7
        out({"ev": "result", "id": i, "value": "Stand: " + r.get("result", "Fehler " + r.get("error", ""))})
    elif c == "turnComplete":
        if m["text"] == "slow":
            time.sleep(1)
        out({"ev": "result", "id": i, "value": m["text"].endswith(".")})
    elif c == "narrate":
        p = m["step"]["phase"]
        out({"ev": "result", "id": i, "value": None if p is None else "Jetzt: %s." % p})
    elif c == "summarize":
        if m["len"] != "short":
            out({"ev": "result", "id": i, "error": "nur kurz"})
        else:
            out({"ev": "result", "id": i, "value": m["answer"][:5] + "|" + m["lang"]})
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

    fn request(utterance: &str) -> BrainRequest {
        BrainRequest { utterance: utterance.into(), lang: Lang::De, context: BrainContext::default(), memory: vec![] }
    }

    struct Tools(Mutex<Vec<(String, Value)>>);

    impl BrainToolCaller for Tools {
        fn call(&self, name: &str, args: Value) -> Result<String> {
            self.0.lock().unwrap().push((name.to_string(), args));
            Ok("omp arbeitet".into())
        }
    }

    #[test]
    fn requests_get_their_answers() {
        let fake = Fake::new("calls");
        let brain = MacBrain::new(Helper::new(fake.path.clone()));
        assert!(brain.available());
        assert_eq!(brain.summarize("Alles erledigt", SummaryLength::Short, Lang::En).unwrap(), "Alles|en");
        assert_eq!(brain.summarize("x", SummaryLength::Medium, Lang::De).unwrap_err().to_string(), "nur kurz");
        assert_eq!(brain.narrate(&BrainStep { phase: Some("Tests".into()), intent: None }, Lang::De).as_deref(), Some("Jetzt: Tests."));
        assert_eq!(brain.narrate(&BrainStep { phase: None, intent: None }, Lang::De), None);
        assert!(brain.is_turn_complete("Mach das.", Lang::De));
        assert!(!brain.is_turn_complete("und dann", Lang::De));
        // too late counts as "not finished" – and the late answer must not confuse the next call
        let t = Instant::now();
        assert!(!brain.is_turn_complete("slow", Lang::De));
        assert!(t.elapsed() < Duration::from_millis(600));
        // the fake answers one at a time: let the late answer arrive, it goes nowhere
        std::thread::sleep(Duration::from_millis(700));
        assert!(brain.is_turn_complete("Fertig.", Lang::De));
        assert_eq!(fake.spawns().len(), 1);
    }

    #[test]
    fn tool_calls_go_through_the_caller() {
        let fake = Fake::new("tools");
        let brain = MacBrain::new(Helper::new(fake.path.clone()));
        let tools = Tools(Mutex::new(vec![]));
        assert_eq!(brain.respond(request("wie weit?"), &tools).unwrap(), "Stand: omp arbeitet");
        assert_eq!(*tools.0.lock().unwrap(), vec![("get_status".to_string(), json!({"u": "wie weit?"}))]);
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
        let brain = MacBrain::new(helper.clone());
        let frames = Arc::new(Mutex::new(0usize));
        let sink = frames.clone();
        audio.start(Box::new(move |_| *sink.lock().unwrap() += 1)).unwrap();
        until("mic frames", || *frames.lock().unwrap() == 3);
        let tools = Tools(Mutex::new(vec![]));
        assert_eq!(brain.respond(request("crash"), &tools).unwrap_err().to_string(), "hollr-voice stopped");
        // a new helper with the microphone running again, and the model answers
        until("restart", || *frames.lock().unwrap() == 6);
        assert_eq!(brain.respond(request("und?"), &tools).unwrap(), "Stand: omp arbeitet");
        let spawns = fake.spawns();
        assert_eq!(spawns.len(), 2);
        assert!(!alive(spawns[0]));

        // dropping the last handle ends the helper
        drop((audio, brain, helper));
        until("helper exit", || !alive(spawns[1]));
    }

    #[test]
    fn missing_helper_is_not_available() {
        let brain = MacBrain::new(Helper::new(PathBuf::from("/nonexistent/hollr-voice")));
        assert!(!brain.available());
        assert!(brain.summarize("x", SummaryLength::Short, Lang::De).is_err());
    }
}
