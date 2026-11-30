//! `ServerBrain` (SPEC §8.5): the model runs on the server of the bound session – `hollr gate brain` over the app's
//! SSH connection, one channel per conversation. JSON lines both ways. To the server: requests
//! `{"id","op":"respond"|"narrate"|"summarize",…}`, `{"op":"cancel","id"}` and the tool results
//! `{"op":"toolResult","call",result|error}`. From the server: first `{"ready":true,"model"}` (or `{"error"}` and the
//! end), then the model's tool calls `{"ev":"tool","id","call","name","args"}` and the answers `{"id",result|error}`.
//! The tools run here (through the frontend): they change the conversation itself – its binding, omp's work.
//!
//! The channel opens with the conversation (~2 s until the server's model gateway is up – the fillers cover it). A
//! channel that ended (connection lost, server restarted) is reopened by the next call, at most once per call.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Condvar, Mutex, Weak};
use std::time::{Duration, Instant};

use anyhow::{anyhow, bail, Result};
use russh::ChannelMsg;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use super::{BrainRequest, BrainStep, BrainToolCaller, Emit, Lang, SummaryLength, VoiceBrain};
use crate::hollr::Hollr;

/// SPEC §8.5 time limits and how long a call waits for the channel.
#[derive(Clone, Copy)]
struct Limits {
    /// the server's first line after the channel opened (its model gateway starts in ~2 s)
    ready: Duration,
    /// a call waits this long for a channel that is still opening (SSH connect included)
    open_wait: Duration,
    respond: Duration,
    /// SPEC §6: after a second the conversation says its template sentence
    narrate: Duration,
    summarize: Duration,
}

/// The server keeps SPEC's 8 s / 6 s itself and answers `{"error":"timeout"}`; the device waits a second longer, so
/// its own limit only catches a channel that went silent (and then drops it).
const LIMITS: Limits = Limits {
    ready: Duration::from_secs(10),
    open_wait: Duration::from_secs(20),
    respond: Duration::from_secs(9),
    narrate: Duration::from_secs(1),
    summarize: Duration::from_secs(7),
};

/// Opening a session channel on a pooled connection: longer means the connection is dead (as in follow.rs).
const OPEN_TIMEOUT: Duration = Duration::from_secs(15);

const TOO_OLD: &str = "Hollr auf dem Server ist zu alt – unter Server › Werkzeuge aktualisieren.";
const NO_ANSWER: &str = "Unerwartete Antwort vom Server";
const LOST: &str = "Verbindung zum Sprachmodell verloren";
const LATE: &str = "Das Sprachmodell hat nicht rechtzeitig geantwortet";

// ------------------------------------------------------------ the channel

/// One open `brain` channel, independent of SSH (the tests run a fake server or the real gate as a local process).
pub struct Pipe {
    /// one line to the server (without the newline); dropping it closes the channel, which ends the server's process
    pub send: Box<dyn Fn(String) -> Result<()> + Send + Sync>,
    /// the server's lines; disconnected once the channel ended
    pub lines: Receiver<String>,
}

pub type Opener = Arc<dyn Fn() -> Result<Pipe> + Send + Sync>;

/// `hollr gate brain` on `server` over the app's pooled SSH connections, like the `follow` stream.
pub fn ssh(app: AppHandle, server: String) -> Opener {
    Arc::new(move || tauri::async_runtime::block_on(open_ssh(app.clone(), server.clone())))
}

async fn open_ssh(app: AppHandle, server: String) -> Result<Pipe> {
    let hollr = app.state::<Hollr>();
    let lease = hollr.handle_for(&server).await?;
    let opened = tokio::time::timeout(OPEN_TIMEOUT, async {
        let channel = lease.channel_open_session().await?;
        channel.exec(true, "brain").await?;
        Ok::<_, russh::Error>(channel)
    })
    .await;
    let mut channel = match opened {
        Ok(Ok(c)) => c,
        // a dead pooled connection: the next open reconnects
        _ => {
            hollr.drop_stale(&server, &lease.arc()).await;
            bail!("Keine Verbindung zum Server");
        }
    };
    let (out_tx, mut out_rx) = tokio::sync::mpsc::unbounded_channel::<String>();
    let (in_tx, in_rx) = mpsc::channel::<String>();
    tauri::async_runtime::spawn(async move {
        // the lease keeps the channel's place on its connection (hollr.rs SESSION_BUDGET)
        let _lease = lease;
        let mut buf = Vec::<u8>::new();
        'run: loop {
            tokio::select! {
                line = out_rx.recv() => {
                    let Some(mut line) = line else { break };
                    line.push('\n');
                    if channel.data(line.as_bytes()).await.is_err() {
                        break;
                    }
                }
                msg = channel.wait() => match msg {
                    Some(ChannelMsg::Data { data }) => {
                        buf.extend_from_slice(&data);
                        while let Some(nl) = buf.iter().position(|b| *b == b'\n') {
                            let line: Vec<u8> = buf.drain(..=nl).collect();
                            let line = String::from_utf8_lossy(&line).trim().to_string();
                            if !line.is_empty() && in_tx.send(line).is_err() {
                                break 'run;
                            }
                        }
                    }
                    Some(ChannelMsg::Eof | ChannelMsg::Close) | None => break,
                    _ => {}
                },
            }
        }
        // stdin closed ends the server's process
        let _ = channel.eof().await;
        let _ = channel.close().await;
    });
    Ok(Pipe { send: Box::new(move |line| out_tx.send(line).map_err(|_| anyhow!(LOST))), lines: in_rx })
}

/// Opens a channel and reads the server's first line: the model's name, or why there is none.
fn handshake(open: &Opener, limit: Duration) -> Result<(Pipe, String)> {
    let pipe = open()?;
    let first = pipe.lines.recv_timeout(limit).map_err(|e| match e {
        RecvTimeoutError::Timeout => anyhow!("Das Sprachmodell auf dem Server meldet sich nicht"),
        RecvTimeoutError::Disconnected => anyhow!("Der Server hat den Kanal zum Sprachmodell geschlossen"),
    })?;
    let msg: Value = serde_json::from_str(&first).map_err(|_| anyhow!(NO_ANSWER))?;
    if msg["ready"] == true {
        let model = msg["model"].as_str().unwrap_or_default().to_string();
        return Ok((pipe, model));
    }
    match msg["error"].as_str() {
        // servers from before `brain`: no conversation mode there, the Live button starts omp /live
        Some("not_allowed") => bail!(TOO_OLD),
        Some("no_omp") => bail!("omp ist auf dem Server nicht installiert"),
        Some("not_logged_in") => bail!("omp ist auf dem Server nicht angemeldet – dort einmal omp starten und /login"),
        Some("no_model") => {
            crate::diag::write(&format!("voice brain: no model {}", msg["model"]));
            bail!("Das Sprachmodell des Servers ist dort nicht verfügbar (HOLLR_VOICE_MODEL)")
        }
        // the gateway's own message
        Some(e) => bail!("{e}"),
        None => bail!(NO_ANSWER),
    }
}

/// Whether `server` has the model (SPEC §8.1): its name, or why not. Opens a channel and closes it again.
pub fn check(open: &Opener) -> Result<String> {
    handshake(open, LIMITS.ready).map(|(_, model)| model)
}

enum Reply {
    Done(Result<String, String>),
    Tool { call: Value, name: String, args: Value },
}

/// An open channel: the requests waiting for their answer, read by its own thread.
struct Link {
    send: Box<dyn Fn(String) -> Result<()> + Send + Sync>,
    pending: Mutex<HashMap<u64, Sender<Reply>>>,
    closed: AtomicBool,
}

impl Link {
    /// The reader holds it weakly: dropping the last handle closes the channel, which ends the reader.
    fn start(pipe: Pipe) -> Result<Arc<Link>> {
        let Pipe { send, lines } = pipe;
        let link = Arc::new(Link { send, pending: Mutex::new(HashMap::new()), closed: AtomicBool::new(false) });
        let weak = Arc::downgrade(&link);
        std::thread::Builder::new().name("voice-brain".into()).spawn(move || read(weak, lines))?;
        Ok(link)
    }

    fn send(&self, msg: &Value) -> Result<()> {
        (self.send)(msg.to_string())
    }

    fn closed(&self) -> bool {
        self.closed.load(Ordering::Relaxed)
    }
}

fn read(link: Weak<Link>, lines: Receiver<String>) {
    for line in lines {
        let Some(link) = link.upgrade() else { return };
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            crate::diag::write(&format!("voice brain: not JSON: {}", line.chars().take(120).collect::<String>()));
            continue;
        };
        let id = msg["id"].as_u64();
        if msg["ev"] == "tool" {
            let tx = id.and_then(|id| link.pending.lock().unwrap().get(&id).cloned());
            let tool = Reply::Tool {
                call: msg["call"].clone(),
                name: msg["name"].as_str().unwrap_or_default().to_string(),
                args: msg.get("args").cloned().unwrap_or(json!({})),
            };
            // the request is gone (cancelled after its time limit): the model must not wait for an answer
            if tx.is_none_or(|tx| tx.send(tool).is_err()) {
                let _ = link.send(&json!({"op": "toolResult", "call": msg["call"], "error": "cancelled"}));
            }
        } else if let Some(id) = id {
            let Some(tx) = link.pending.lock().unwrap().remove(&id) else { continue };
            let result = match msg.get("error").and_then(Value::as_str) {
                Some(e) => Err(e.to_string()),
                None => Ok(msg["result"].as_str().unwrap_or_default().to_string()),
            };
            let _ = tx.send(Reply::Done(result));
        } else if let Some(e) = msg["error"].as_str() {
            crate::diag::write(&format!("voice brain: {e}"));
        }
    }
    if let Some(link) = link.upgrade() {
        link.closed.store(true, Ordering::Relaxed);
        // dropping the senders fails the calls in flight
        link.pending.lock().unwrap().clear();
    }
}

// ------------------------------------------------------------ the brain

enum Slot {
    Opening,
    Open(Arc<Link>),
    /// closed, or the last open failed (why)
    Down(Option<String>),
}

enum Outcome {
    Done(Result<String>),
    TimedOut,
    /// the channel ended before the answer; `tools_ran`: the request already had effects
    Lost { tools_ran: bool },
}

pub struct ServerBrain {
    open: Opener,
    /// `brain` events to the frontend: loading · ready · failed
    emit: Emit,
    limits: Limits,
    slot: Mutex<Slot>,
    changed: Condvar,
    next: AtomicU64,
}

impl ServerBrain {
    /// The brain of one conversation; its channel starts opening right away.
    pub fn open(open: Opener, emit: Emit) -> Arc<Self> {
        Self::with_limits(open, emit, LIMITS)
    }

    fn with_limits(open: Opener, emit: Emit, limits: Limits) -> Arc<Self> {
        let brain = Arc::new(Self { open, emit, limits, slot: Mutex::new(Slot::Opening), changed: Condvar::new(), next: AtomicU64::new(0) });
        let opening = brain.clone();
        let started = std::thread::Builder::new().name("voice-brain-open".into()).spawn(move || opening.connect());
        if let Err(e) = started {
            *brain.slot.lock().unwrap() = Slot::Down(Some(e.to_string()));
        }
        brain
    }

    /// Opens the channel (the slot says Opening) and wakes the calls waiting for it.
    fn connect(&self) {
        let started = Instant::now();
        (self.emit)(json!({ "t": "brain", "state": "loading" }));
        let opened = handshake(&self.open, self.limits.ready).and_then(|(pipe, model)| Ok((Link::start(pipe)?, model)));
        let slot = match opened {
            Ok((link, model)) => {
                let ms = started.elapsed().as_millis() as u64;
                crate::diag::write(&format!("voice brain: {model} ready in {ms} ms"));
                (self.emit)(json!({ "t": "brain", "state": "ready", "model": model, "ms": ms }));
                Slot::Open(link)
            }
            Err(e) => {
                let e = format!("{e:#}");
                crate::diag::write(&format!("voice brain: {e}"));
                (self.emit)(json!({ "t": "brain", "state": "failed", "error": e }));
                Slot::Down(Some(e))
            }
        };
        *self.slot.lock().unwrap() = slot;
        self.changed.notify_all();
    }

    /// The open channel; waits while it opens. A channel that is down is reopened while `may_reopen` (once per call).
    fn link(&self, may_reopen: &mut bool) -> Result<Arc<Link>> {
        let deadline = Instant::now() + self.limits.open_wait;
        let mut slot = self.slot.lock().unwrap();
        loop {
            match &*slot {
                Slot::Open(link) if !link.closed() => return Ok(link.clone()),
                Slot::Opening => {
                    let left = deadline.saturating_duration_since(Instant::now());
                    if left.is_zero() {
                        bail!("Das Sprachmodell auf dem Server meldet sich nicht");
                    }
                    slot = self.changed.wait_timeout(slot, left).unwrap().0;
                }
                Slot::Down(Some(e)) if !*may_reopen => bail!("{e}"),
                _ if !*may_reopen => bail!(LOST),
                _ => {
                    *may_reopen = false;
                    *slot = Slot::Opening;
                    drop(slot);
                    self.connect();
                    slot = self.slot.lock().unwrap();
                }
            }
        }
    }

    /// the channel if it is open now – narrate's second is too short to wait for one
    fn ready(&self) -> Option<Arc<Link>> {
        match &*self.slot.lock().unwrap() {
            Slot::Open(link) if !link.closed() => Some(link.clone()),
            _ => None,
        }
    }

    /// The next call opens a new channel (this one ended or stopped answering).
    fn drop_link(&self, link: &Arc<Link>) {
        let mut slot = self.slot.lock().unwrap();
        if matches!(&*slot, Slot::Open(l) if Arc::ptr_eq(l, link)) {
            *slot = Slot::Down(None);
        }
    }

    /// One request on `link`; `tools` answers the model's tool calls (respond only). The time the tools take here
    /// does not count into `limit` – a new chat takes a while, the limit is for the server.
    fn exchange(&self, link: &Link, mut msg: Value, limit: Duration, tools: Option<&dyn BrainToolCaller>) -> Outcome {
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        msg["id"] = json!(id);
        let (tx, rx) = mpsc::channel();
        link.pending.lock().unwrap().insert(id, tx);
        if link.send(&msg).is_err() {
            link.pending.lock().unwrap().remove(&id);
            return Outcome::Lost { tools_ran: false };
        }
        let mut deadline = Instant::now() + limit;
        let mut tools_ran = false;
        loop {
            match rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Ok(Reply::Done(result)) => {
                    // the server's own limit (SPEC §8.5): the channel is fine, the model was slow
                    let result = result.map_err(|e| if e == "timeout" { anyhow!(LATE) } else { anyhow!(e) });
                    return Outcome::Done(result);
                }
                Ok(Reply::Tool { call, name, args }) => {
                    let result = match tools {
                        Some(tools) => {
                            tools_ran = true;
                            let started = Instant::now();
                            let result = tools.call(&name, args);
                            deadline += started.elapsed();
                            result
                        }
                        None => Err(anyhow!("no tools for {}", msg["op"])),
                    };
                    let answer = match result {
                        Ok(result) => json!({"op": "toolResult", "call": call, "result": result}),
                        Err(e) => json!({"op": "toolResult", "call": call, "error": format!("{e:#}")}),
                    };
                    // a channel that ended shows as Disconnected on the next receive
                    let _ = link.send(&answer);
                }
                Err(RecvTimeoutError::Timeout) => {
                    link.pending.lock().unwrap().remove(&id);
                    let _ = link.send(&json!({"op": "cancel", "id": id}));
                    return Outcome::TimedOut;
                }
                Err(RecvTimeoutError::Disconnected) => return Outcome::Lost { tools_ran },
            }
        }
    }

    /// respond and summarize: wait for the channel, reopen it once when it is gone.
    fn ask(&self, msg: Value, limit: Duration, tools: Option<&dyn BrainToolCaller>) -> Result<String> {
        let mut may_reopen = true;
        loop {
            let link = self.link(&mut may_reopen)?;
            match self.exchange(&link, msg.clone(), limit, tools) {
                Outcome::Done(result) => return result,
                Outcome::TimedOut => {
                    // a connection that died silently (the computer slept) never answers again: the next call
                    // opens a new channel (~2 s) instead of waiting out every limit
                    self.drop_link(&link);
                    bail!(LATE);
                }
                Outcome::Lost { tools_ran } => {
                    self.drop_link(&link);
                    // the tools already ran (a prompt went to omp …): asking again would run them twice
                    if tools_ran || !may_reopen {
                        bail!(LOST);
                    }
                }
            }
        }
    }
}

impl VoiceBrain for ServerBrain {
    fn respond(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> Result<String> {
        self.ask(json!({"op": "respond", "req": req}), self.limits.respond, Some(tools))
    }

    fn narrate(&self, step: &BrainStep, lang: Lang) -> Option<String> {
        let link = self.ready()?;
        match self.exchange(&link, json!({"op": "narrate", "step": step, "lang": lang}), self.limits.narrate, None) {
            Outcome::Done(Ok(text)) => Some(text).filter(|t| !t.trim().is_empty()),
            Outcome::Done(Err(e)) => {
                crate::diag::write(&format!("voice brain narrate: {e:#}"));
                None
            }
            Outcome::TimedOut => None,
            Outcome::Lost { .. } => {
                self.drop_link(&link);
                None
            }
        }
    }

    fn summarize(&self, answer: &str, len: SummaryLength, lang: Lang) -> Result<String> {
        self.ask(json!({"op": "summarize", "answer": answer, "length": len, "lang": lang}), self.limits.summarize, None)
    }
}

/// The brain of one conversation follows its binding: a session on another server (switch_session, new_chat) talks
/// to that server's model.
pub struct Brains {
    open: Box<dyn Fn(&str) -> Opener + Send + Sync>,
    emit: Emit,
    current: Mutex<Option<(String, Arc<ServerBrain>)>>,
}

impl Brains {
    /// `open`: the channel to a server by its id
    pub fn new(open: Box<dyn Fn(&str) -> Opener + Send + Sync>, emit: Emit) -> Self {
        Self { open, emit, current: Mutex::new(None) }
    }

    /// The brain on `server`, opened when the conversation moved there; the old channel closes once the calls still
    /// on it are done.
    pub fn on(&self, server: &str) -> Arc<ServerBrain> {
        let mut current = self.current.lock().unwrap();
        if let Some((on, brain)) = &*current
            && on == server
        {
            return brain.clone();
        }
        let brain = ServerBrain::open((self.open)(server), self.emit.clone());
        *current = Some((server.to_string(), brain.clone()));
        brain
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::{BrainContext, BrainQuestion, BrainTurn};
    use std::sync::atomic::AtomicUsize;

    const SHORT: Limits = Limits {
        ready: Duration::from_millis(500),
        open_wait: Duration::from_secs(2),
        respond: Duration::from_millis(300),
        narrate: Duration::from_millis(100),
        summarize: Duration::from_millis(300),
    };

    /// A fake server per channel: `serve(open number, lines from the device, send to the device)` runs on its own
    /// thread; the device's end of the channel closing ends `from`, returning ends the channel.
    struct Fake {
        opens: Arc<AtomicUsize>,
        seen: Arc<Mutex<Vec<Value>>>,
    }

    type Serve = dyn Fn(usize, &Receiver<String>, &Sender<String>, &Mutex<Vec<Value>>) + Send + Sync;

    impl Fake {
        fn opener(serve: Arc<Serve>) -> (Fake, Opener) {
            let opens = Arc::new(AtomicUsize::new(0));
            let seen = Arc::new(Mutex::new(Vec::new()));
            let (count, log) = (opens.clone(), seen.clone());
            let open: Opener = Arc::new(move || {
                let n = count.fetch_add(1, Ordering::Relaxed) + 1;
                let (to_server, from_device) = mpsc::channel::<String>();
                let (to_device, lines) = mpsc::channel::<String>();
                let (serve, log) = (serve.clone(), log.clone());
                std::thread::spawn(move || serve(n, &from_device, &to_device, &log));
                Ok(Pipe { send: Box::new(move |l| to_server.send(l).map_err(|_| anyhow!("closed"))), lines })
            });
            (Fake { opens, seen }, open)
        }

        fn seen(&self, op: &str) -> Vec<Value> {
            self.seen.lock().unwrap().iter().filter(|m| m["op"] == op).cloned().collect()
        }
    }

    fn send(to: &Sender<String>, v: Value) {
        let _ = to.send(v.to_string());
    }

    /// next line from the device, logged
    fn next(from: &Receiver<String>, log: &Mutex<Vec<Value>>) -> Option<Value> {
        let v: Value = serde_json::from_str(&from.recv().ok()?).unwrap();
        log.lock().unwrap().push(v.clone());
        Some(v)
    }

    fn events() -> (Emit, Arc<Mutex<Vec<Value>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = seen.clone();
        (Arc::new(move |v| sink.lock().unwrap().push(v)), seen)
    }

    fn request(utterance: &str) -> BrainRequest {
        let context = BrainContext {
            session_title: "Chatliste".into(),
            status: "blocked".into(),
            todo_done: 1,
            todo_total: 3,
            ask: vec![BrainQuestion { question: "Welche?".into(), options: vec!["A".into(), "B".into()], recommended: Some(1), multi: false }],
            last_answer: Some("Fertig.".into()),
            ..Default::default()
        };
        BrainRequest { utterance: utterance.into(), lang: Lang::De, context, memory: vec![BrainTurn { user: "Hallo".into(), hollr: "Hallo!".into() }] }
    }

    #[derive(Default)]
    struct Tools(Mutex<Vec<(String, Value)>>);

    impl BrainToolCaller for Tools {
        fn call(&self, name: &str, args: Value) -> Result<String> {
            self.0.lock().unwrap().push((name.to_string(), args));
            if name == "new_chat" {
                // longer than the respond limit: the tools' time does not count
                std::thread::sleep(Duration::from_millis(400));
            }
            Ok("Gesendet.".into())
        }
    }

    /// ready, then per request: `respond` with one tool call, `narrate`/`summarize` answered from their fields;
    /// "still" is never answered, "crash" ends the channel before the answer, "crash after tool" after the tool.
    fn server(_n: usize, from: &Receiver<String>, to: &Sender<String>, log: &Mutex<Vec<Value>>) {
        send(to, json!({"ready": true, "model": "anthropic/claude-haiku-4-5"}));
        while let Some(m) = next(from, log) {
            let id = m["id"].clone();
            match m["op"].as_str().unwrap() {
                "respond" => {
                    let u = m["req"]["utterance"].as_str().unwrap().to_string();
                    match u.as_str() {
                        "still" => continue,
                        "crash" => return,
                        "server timeout" => {
                            send(to, json!({"id": id, "error": "timeout"}));
                            continue;
                        }
                        _ => {}
                    }
                    let tool = if u == "neuer Chat" { "new_chat" } else { "answer_question" };
                    send(to, json!({"ev": "tool", "id": id, "call": 7, "name": tool, "args": {"picks": [{"question": 0, "option": 1}]}}));
                    let r = next(from, log).unwrap();
                    assert_eq!((r["op"].as_str(), r["call"].as_u64()), (Some("toolResult"), Some(7)));
                    if u == "crash after tool" {
                        return;
                    }
                    send(to, json!({"id": id, "result": format!("{u}: {}", r["result"].as_str().unwrap())}));
                }
                "narrate" => match m["step"]["phase"].as_str() {
                    Some("still") => {}
                    Some(p) => send(to, json!({"id": id, "result": format!("Jetzt: {p}.")})),
                    None => send(to, json!({"id": id, "result": ""})),
                },
                "summarize" if m["length"] == "short" => send(to, json!({"id": id, "result": format!("{}|{}", m["answer"], m["lang"])})),
                "summarize" => send(to, json!({"id": id, "error": "nur kurz"})),
                _ => {}
            }
        }
    }

    fn until(what: &str, f: impl Fn() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(3);
        while !f() {
            assert!(Instant::now() < deadline, "timed out waiting for {what}");
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    #[test]
    fn requests_and_tool_calls_follow_the_protocol() {
        let (fake, open) = Fake::opener(Arc::new(server));
        let (emit, events) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        let tools = Tools::default();
        assert_eq!(brain.respond(request("die zweite"), &tools).unwrap(), "die zweite: Gesendet.");
        assert_eq!(*tools.0.lock().unwrap(), vec![("answer_question".into(), json!({"picks": [{"question": 0, "option": 1}]}))]);
        // the request on the wire: camelCase fields (SPEC §8.5)
        let req = &fake.seen("respond")[0]["req"];
        assert_eq!(req["context"]["sessionTitle"], "Chatliste");
        assert_eq!((req["context"]["todoDone"].as_u64(), req["context"]["todoTotal"].as_u64()), (Some(1), Some(3)));
        assert_eq!(req["context"]["lastAnswer"], "Fertig.");
        assert_eq!(req["context"]["ask"][0]["recommended"], 1);
        assert_eq!(req["memory"][0], json!({"user": "Hallo", "hollr": "Hallo!"}));
        assert_eq!(req["lang"], "de");

        let step = |phase: Option<&str>| BrainStep { phase: phase.map(str::to_string), intent: Some("Editing App.svelte".into()) };
        assert_eq!(brain.narrate(&step(Some("Build")), Lang::De).as_deref(), Some("Jetzt: Build."));
        assert_eq!(brain.narrate(&step(None), Lang::De), None);
        assert_eq!(fake.seen("narrate")[0]["step"], json!({"phase": "Build", "intent": "Editing App.svelte"}));
        assert_eq!(brain.summarize("Alles erledigt", SummaryLength::Short, Lang::En).unwrap(), "\"Alles erledigt\"|\"en\"");
        assert_eq!(brain.summarize("x", SummaryLength::Medium, Lang::De).unwrap_err().to_string(), "nur kurz");
        // the server's own time limit: its message, and the channel stays
        assert_eq!(brain.respond(request("server timeout"), &tools).unwrap_err().to_string(), LATE);
        // a slow tool (a new chat) does not run into the respond limit
        assert_eq!(brain.respond(request("neuer Chat"), &tools).unwrap(), "neuer Chat: Gesendet.");
        assert_eq!(fake.opens.load(Ordering::Relaxed), 1);
        let states: Vec<Value> = events.lock().unwrap().iter().map(|e| e["state"].clone()).collect();
        assert_eq!(states, vec![json!("loading"), json!("ready")]);
        assert_eq!(events.lock().unwrap()[1]["model"], "anthropic/claude-haiku-4-5");
    }

    #[test]
    fn a_late_answer_is_cancelled_and_the_next_call_opens_a_new_channel() {
        let (fake, open) = Fake::opener(Arc::new(server));
        let (emit, _) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        let tools = Tools::default();
        // narrate only uses an open channel; then: None after its limit, the channel stays
        until("ready", || brain.ready().is_some());
        let t = Instant::now();
        assert_eq!(brain.narrate(&BrainStep { phase: Some("still".into()), intent: None }, Lang::De), None);
        assert!(t.elapsed() < Duration::from_millis(250), "{:?}", t.elapsed());
        until("cancel", || fake.seen("cancel").len() == 1);
        assert_eq!(fake.seen("cancel")[0]["id"], fake.seen("narrate")[0]["id"]);
        assert_eq!(brain.narrate(&BrainStep { phase: Some("Tests".into()), intent: None }, Lang::De).as_deref(), Some("Jetzt: Tests."));
        assert_eq!(fake.opens.load(Ordering::Relaxed), 1);
        // respond: an error after its limit and a cancel; the next call reopens
        let t = Instant::now();
        assert_eq!(brain.respond(request("still"), &tools).unwrap_err().to_string(), LATE);
        assert!(t.elapsed() < Duration::from_millis(450), "{:?}", t.elapsed());
        until("cancel", || fake.seen("cancel").len() == 2);
        assert_eq!(brain.respond(request("und?"), &tools).unwrap(), "und?: Gesendet.");
        assert_eq!(fake.opens.load(Ordering::Relaxed), 2);
    }

    #[test]
    fn a_lost_channel_is_reopened_once() {
        let (fake, open) = Fake::opener(Arc::new(server));
        let (emit, _) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        let tools = Tools::default();
        // lost before any tool ran: asked again on a new channel – which ends too, then it gives up
        assert_eq!(brain.respond(request("crash"), &tools).unwrap_err().to_string(), LOST);
        assert_eq!(fake.opens.load(Ordering::Relaxed), 2);
        assert_eq!(fake.seen("respond").len(), 2);
        // lost after a tool ran: not asked again (the tool would run twice)
        assert_eq!(brain.respond(request("crash after tool"), &tools).unwrap_err().to_string(), LOST);
        assert_eq!(fake.opens.load(Ordering::Relaxed), 3);
        assert_eq!(tools.0.lock().unwrap().len(), 1);
        // the next call opens a new one and works
        assert_eq!(brain.respond(request("weiter"), &tools).unwrap(), "weiter: Gesendet.");
        assert_eq!(fake.opens.load(Ordering::Relaxed), 4);
    }

    #[test]
    fn a_channel_lost_between_calls_comes_back() {
        // the first channel ends right after ready, the second stays
        let serve = |n: usize, from: &Receiver<String>, to: &Sender<String>, log: &Mutex<Vec<Value>>| {
            if n == 1 {
                send(to, json!({"ready": true, "model": "m"}));
                return;
            }
            server(n, from, to, log)
        };
        let (fake, open) = Fake::opener(Arc::new(serve));
        let (emit, _) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        until("first channel gone", || matches!(&*brain.slot.lock().unwrap(), Slot::Open(l) if l.closed()));
        // narrate never opens one (no time for it)
        assert_eq!(brain.narrate(&BrainStep { phase: Some("Build".into()), intent: None }, Lang::De), None);
        assert_eq!(brain.summarize("Fertig", SummaryLength::Short, Lang::De).unwrap(), "\"Fertig\"|\"de\"");
        assert_eq!(fake.opens.load(Ordering::Relaxed), 2);
    }

    #[test]
    fn an_old_server_has_no_brain() {
        let serve = |_: usize, _: &Receiver<String>, to: &Sender<String>, _: &Mutex<Vec<Value>>| {
            send(to, json!({"error": "not_allowed", "hint": "hello | events"}));
        };
        let (fake, open) = Fake::opener(Arc::new(serve));
        assert_eq!(check(&open).unwrap_err().to_string(), TOO_OLD);
        let (emit, events) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        // the open failed at the start; the call tries once more
        assert_eq!(brain.respond(request("Hallo"), &Tools::default()).unwrap_err().to_string(), TOO_OLD);
        assert_eq!(fake.opens.load(Ordering::Relaxed), 3);
        let failed: Vec<Value> = events.lock().unwrap().iter().filter(|e| e["state"] == "failed").cloned().collect();
        assert_eq!(failed.len(), 2);
        assert_eq!(failed[0]["error"], TOO_OLD);
    }

    #[test]
    fn check_names_the_model_and_a_silent_server_times_out() {
        let (_, open) = Fake::opener(Arc::new(server));
        assert_eq!(check(&open).unwrap(), "anthropic/claude-haiku-4-5");
        let serve = |_: usize, from: &Receiver<String>, _: &Sender<String>, _: &Mutex<Vec<Value>>| while from.recv().is_ok() {};
        let (_, open) = Fake::opener(Arc::new(serve));
        let t = Instant::now();
        assert!(handshake(&open, Duration::from_millis(100)).is_err());
        assert!(t.elapsed() < Duration::from_millis(300));
    }

    #[test]
    fn a_tool_call_for_a_cancelled_request_gets_an_error() {
        // a tool call for a narrate the device already gave up on (narrate keeps the channel after its limit)
        let serve = |_: usize, from: &Receiver<String>, to: &Sender<String>, log: &Mutex<Vec<Value>>| {
            send(to, json!({"ready": true, "model": "m"}));
            let m = next(from, log).unwrap();
            assert_eq!(next(from, log).unwrap()["op"], "cancel");
            send(to, json!({"ev": "tool", "id": m["id"], "call": 3, "name": "send_to_agent", "args": {"text": "x"}}));
            while next(from, log).is_some() {}
        };
        let (fake, open) = Fake::opener(Arc::new(serve));
        let (emit, _) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        until("ready", || brain.ready().is_some());
        assert_eq!(brain.narrate(&BrainStep { phase: Some("Build".into()), intent: None }, Lang::De), None);
        until("tool error", || !fake.seen("toolResult").is_empty());
        assert_eq!(fake.seen("toolResult")[0], json!({"op": "toolResult", "call": 3, "error": "cancelled"}));
    }

    #[test]
    fn dropping_the_brain_closes_the_channel() {
        let closed = Arc::new(AtomicBool::new(false));
        let flag = closed.clone();
        let serve = move |n: usize, from: &Receiver<String>, to: &Sender<String>, log: &Mutex<Vec<Value>>| {
            server(n, from, to, log);
            flag.store(true, Ordering::Relaxed);
        };
        let (_, open) = Fake::opener(Arc::new(serve));
        let (emit, _) = events();
        let brain = ServerBrain::with_limits(open, emit, SHORT);
        assert_eq!(brain.summarize("a", SummaryLength::Short, Lang::De).unwrap(), "\"a\"|\"de\"");
        assert!(!closed.load(Ordering::Relaxed));
        drop(brain);
        until("channel closed", || closed.load(Ordering::Relaxed));
    }

    #[test]
    fn the_brain_follows_the_session_to_its_server() {
        let closed = Arc::new(AtomicUsize::new(0));
        let ended = closed.clone();
        let serve = move |n: usize, from: &Receiver<String>, to: &Sender<String>, log: &Mutex<Vec<Value>>| {
            server(n, from, to, log);
            ended.fetch_add(1, Ordering::Relaxed);
        };
        let (fake, open) = Fake::opener(Arc::new(serve));
        let servers = Arc::new(Mutex::new(Vec::<String>::new()));
        let asked = servers.clone();
        let (emit, _) = events();
        let brains = Brains::new(
            Box::new(move |server| {
                asked.lock().unwrap().push(server.to_string());
                open.clone()
            }),
            emit,
        );
        let first = brains.on("a");
        assert!(Arc::ptr_eq(&first, &brains.on("a")));
        assert_eq!(first.summarize("x", SummaryLength::Short, Lang::De).unwrap(), "\"x\"|\"de\"");
        drop(first);
        assert_eq!(brains.on("b").summarize("y", SummaryLength::Short, Lang::De).unwrap(), "\"y\"|\"de\"");
        assert_eq!(*servers.lock().unwrap(), vec!["a", "b"]);
        assert_eq!(fake.opens.load(Ordering::Relaxed), 2);
        // the first server's channel closed
        until("old channel closed", || closed.load(Ordering::Relaxed) == 1);
    }

    /// The real `brain` gate command of a server checkout as the channel's process (SPEC §8.5) – omp must be logged
    /// in on this computer. Measures the time to ready and the latencies of each call:
    /// `HOLLR_SERVER_DIR=<checkout>/server cargo test --lib voice::brain::tests::real_gate -- --ignored --nocapture`
    #[test]
    #[ignore = "needs a server checkout with `brain` and omp logged in"]
    fn real_gate() {
        use std::io::{BufRead, BufReader, Write};
        use std::process::{Command, Stdio};

        let dir = std::env::var("HOLLR_SERVER_DIR").expect("HOLLR_SERVER_DIR");
        let open: Opener = Arc::new(move || {
            let mut child = Command::new("bun")
                .args(["src/cli.ts", "gate"])
                .env("SSH_ORIGINAL_COMMAND", "brain")
                .current_dir(&dir)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()?;
            let stdin = Mutex::new(child.stdin.take().unwrap());
            let stdout = child.stdout.take().unwrap();
            let (tx, lines) = mpsc::channel();
            std::thread::spawn(move || {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    if tx.send(line).is_err() {
                        break;
                    }
                }
                let _ = child.wait();
            });
            let send = move |line: String| -> Result<()> {
                let mut stdin = stdin.lock().unwrap();
                stdin.write_all(line.as_bytes())?;
                stdin.write_all(b"\n")?;
                Ok(stdin.flush()?)
            };
            Ok(Pipe { send: Box::new(send), lines })
        });

        let t = Instant::now();
        eprintln!("check: {:?} in {:?}", check(&open), t.elapsed());
        let (emit, events) = events();
        let t = Instant::now();
        let brain = ServerBrain::open(open, emit);
        while events.lock().unwrap().iter().all(|e| e["state"] == "loading") {
            assert!(t.elapsed() < Duration::from_secs(30), "no ready");
            std::thread::sleep(Duration::from_millis(5));
        }
        eprintln!("open: {:?} in {:?}", events.lock().unwrap().last(), t.elapsed());

        #[derive(Default)]
        struct Logged(Mutex<Vec<(String, Value, Instant)>>);
        impl BrainToolCaller for Logged {
            fn call(&self, name: &str, args: Value) -> Result<String> {
                self.0.lock().unwrap().push((name.to_string(), args, Instant::now()));
                Ok(match name {
                    "get_status" => "„Chatliste“ arbeitet – Phase Build (2 von 5) – gerade: Editing ChatList.svelte.".into(),
                    "answer_question" => "Beantwortet.".into(),
                    _ => "Gesendet.".into(),
                })
            }
        }
        let context = |ask: Vec<BrainQuestion>| BrainContext {
            session_title: "Chatliste".into(),
            status: if ask.is_empty() { "working".into() } else { "blocked".into() },
            phase: Some("Build".into()),
            todo_done: 2,
            todo_total: 5,
            intent: Some("Editing ChatList.svelte".into()),
            ask,
            last_answer: None,
            sessions: vec!["Server-Doku (idle)".into()],
            progress: vec![],
        };
        let question = BrainQuestion { question: "Wo soll das Archiv hin?".into(), options: vec!["Tab".into(), "Seitenleiste".into()], recommended: Some(1), multi: false };
        let cases = [
            ("Wie weit bist du?", context(vec![])),
            ("Bau noch ein Archiv in die Chatliste.", context(vec![])),
            ("Was macht er gerade?", context(vec![])),
            ("Nimm die zweite.", context(vec![question])),
            ("How far along is it?", context(vec![])),
        ];
        for (utterance, context) in cases {
            let lang = if utterance.starts_with("How") { Lang::En } else { Lang::De };
            let req = BrainRequest { utterance: utterance.into(), lang, context, memory: vec![BrainTurn { user: "Hallo".into(), hollr: "Hallo!".into() }] };
            let tools = Logged::default();
            let t = Instant::now();
            let said = brain.respond(req, &tools);
            let calls: Vec<String> = tools.0.lock().unwrap().iter().map(|(n, a, at)| format!("{n} {a} at {:?}", *at - t)).collect();
            eprintln!("respond {utterance:?} in {:?}: {said:?}, tools {calls:?}", t.elapsed());
        }
        let t = Instant::now();
        let narrated = brain.narrate(&BrainStep { phase: Some("Build".into()), intent: Some("Editing ChatList.svelte".into()) }, Lang::De);
        eprintln!("narrate in {:?}: {narrated:?}", t.elapsed());
        let t = Instant::now();
        let summary = brain.summarize("Ich habe die Chatliste umgebaut: Chats sind nach Tagen gruppiert, angeheftete stehen oben, und es gibt ein Archiv. 42 Tests laufen grün.", SummaryLength::Short, Lang::De);
        eprintln!("summarize in {:?}: {summary:?}", t.elapsed());
    }
}
