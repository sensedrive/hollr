//! The `hollr-brain` process (desktop/hollr-brain): llama.cpp with the model, in a process of its own because
//! whisper-rs links a different ggml than llama.cpp (both static, they cannot share one binary). JSON lines over
//! stdin/stdout; requests to different slots run at the same time, each answer carries its request's id.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use serde_json::{Value, json};

/// loading maps ~2.5 GB from disk; a cold cache on a slow disk takes a while
const LOAD_TIMEOUT: Duration = Duration::from_secs(120);

/// Where the packages put the runner (deb/rpm: /usr/bin/hollr-desktop → /usr/lib/hollr/; the AppImage keeps the same
/// layout below its root); development builds use the one hollr-brain/build.sh made.
pub fn binary() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let mut candidates = vec![exe.parent()?.join("../lib/hollr/hollr-brain")];
    if cfg!(debug_assertions) {
        candidates.push(Path::new(env!("CARGO_MANIFEST_DIR")).join("../hollr-brain/target/release/hollr-brain"));
    }
    candidates.into_iter().find(|p| p.is_file())
}

/// The runner is built for x86-64-v3 (AVX2, FMA, F16C – the model is unusably slow without them); ARM builds need
/// only the base set. Checked before starting it, so an older CPU gets a message instead of a crash.
#[cfg(target_arch = "x86_64")]
pub fn cpu_supported() -> bool {
    is_x86_feature_detected!("avx2") && is_x86_feature_detected!("fma") && is_x86_feature_detected!("f16c")
}

#[cfg(not(target_arch = "x86_64"))]
pub fn cpu_supported() -> bool {
    cfg!(target_arch = "aarch64")
}

/// One generation as the runner reports it (times in ms since the request reached it). The token counts are read
/// only when the struct is printed (Debug) while tuning.
#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct Generated {
    pub text: String,
    pub prompt_tokens: usize,
    /// prompt tokens taken from the slot's cache
    pub cached: usize,
    pub gen_tokens: usize,
    /// until the first new token was sampled
    pub first_ms: Option<u64>,
    pub ms: u64,
}

type Waiting = Arc<Mutex<HashMap<u64, mpsc::Sender<Result<Generated, String>>>>>;

pub struct Runner {
    child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
    waiting: Waiting,
    next: AtomicU64,
    pub load_ms: u64,
}

impl Runner {
    /// Starts the runner with `model` and waits until it is loaded.
    pub fn start(binary: &Path, model: &Path) -> Result<Self> {
        let mut child = Command::new(binary)
            .arg("--model")
            .arg(model)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .with_context(|| format!("{} lässt sich nicht starten", binary.display()))?;
        let stdin = child.stdin.take().context("stdin")?;
        let stdout = child.stdout.take().context("stdout")?;
        let waiting: Waiting = Arc::default();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<u64, String>>();
        {
            let waiting = waiting.clone();
            std::thread::Builder::new().name("hollr-brain-out".into()).spawn(move || read(stdout, ready_tx, waiting))?;
        }
        let mut runner = Self { child: Mutex::new(child), stdin: Mutex::new(stdin), waiting, next: AtomicU64::new(1), load_ms: 0 };
        match ready_rx.recv_timeout(LOAD_TIMEOUT) {
            Ok(Ok(load_ms)) => {
                runner.load_ms = load_ms;
                Ok(runner)
            }
            Ok(Err(e)) => bail!("Sprachmodell: {e}"),
            Err(_) => bail!("Sprachmodell lädt nicht"),
        }
    }

    /// Generates up to `max` tokens after `prompt` in `slot` (`max` 0 = only cache the prompt). With `timeout` the
    /// request is cancelled in the runner when it runs out.
    pub fn generate(&self, slot: &str, prompt: &str, max: u32, temp: f32, timeout: Option<Duration>) -> Result<Generated> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = mpsc::channel();
        self.waiting.lock().unwrap().insert(id, tx);
        if let Err(e) = self.send(json!({ "id": id, "slot": slot, "prompt": prompt, "max": max, "temp": temp })) {
            self.waiting.lock().unwrap().remove(&id);
            return Err(e);
        }
        let reply = match timeout {
            Some(t) => match rx.recv_timeout(t) {
                Ok(r) => r,
                Err(_) => {
                    self.waiting.lock().unwrap().remove(&id);
                    let _ = self.send(json!({ "cancel": id }));
                    bail!("Zeit abgelaufen");
                }
            },
            None => rx.recv().map_err(|_| anyhow!("Sprachmodell beendet"))?,
        };
        reply.map_err(|e| anyhow!("Sprachmodell: {e}"))
    }

    fn send(&self, v: Value) -> Result<()> {
        let mut stdin = self.stdin.lock().unwrap();
        writeln!(stdin, "{v}").and_then(|_| stdin.flush()).context("Sprachmodell beendet")
    }
}

impl Drop for Runner {
    fn drop(&mut self) {
        let mut child = self.child.lock().unwrap();
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// The runner's output: the ready line, then answers by id. When it ends, everyone still waiting gets an error.
fn read(stdout: impl std::io::Read, ready: mpsc::Sender<Result<u64, String>>, waiting: Waiting) {
    let mut ready = Some(ready);
    for line in BufReader::new(stdout).lines() {
        let Ok(line) = line else { break };
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(ready) = ready.take() {
            let _ = ready.send(match v["ready"].as_bool() {
                Some(true) => Ok(v["load_ms"].as_u64().unwrap_or(0)),
                _ => Err(v["error"].as_str().unwrap_or("unbekannter Fehler").to_string()),
            });
            continue;
        }
        let Some(id) = v["id"].as_u64() else { continue };
        let Some(tx) = waiting.lock().unwrap().remove(&id) else { continue };
        let _ = tx.send(match v["error"].as_str() {
            Some(e) => Err(e.to_string()),
            None => serde_json::from_value(v).map_err(|e| e.to_string()),
        });
    }
    if let Some(ready) = ready {
        let _ = ready.send(Err("Prozess beendet".into()));
    }
    for (_, tx) in waiting.lock().unwrap().drain() {
        let _ = tx.send(Err("Prozess beendet".into()));
    }
}
