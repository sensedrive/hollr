//! hollr-brain: runs the local voice model (Qwen3 GGUF) with llama.cpp for Hollr Desktop on Linux. Knows nothing of
//! prompts or tools – the app builds the prompt text (src-tauri/src/voice/linux/prompt.rs) and reads the answer.
//!
//! Usage: `hollr-brain --model <file.gguf> [--threads N]`. One JSON object per line:
//!   ← `{"ready":true,"load_ms":…}` once the model is loaded, or `{"error":"…"}` and exit
//!   → `{"id":7,"slot":"respond","prompt":"…","max":200,"temp":0.3}`
//!   ← `{"id":7,"text":"…","prompt_tokens":…,"cached":…,"gen_tokens":…,"first_ms":…,"ms":…}` or `{"id":7,"error":"…"}`
//!   → `{"cancel":7}` stops request 7 after the current token or prompt batch (it answers with an error)
//! `max: 0` only fills the slot's cache with the prompt (warm-up). The model ends a reply with its end-of-turn token.
//!
//! Every slot keeps its own KV cache: a prompt that starts like the slot's previous one only computes the new part
//! (the long system prompt with the tool list is computed once per conversation). Every slot runs on a thread of its
//! own, so a turn check is not stuck behind a summary. stdin closed = exit.

use std::collections::HashSet;
use std::io::{BufRead, Write};
use std::num::NonZeroU32;
use std::sync::Mutex;
use std::sync::mpsc;
use std::time::Instant;

use llama_cpp_2::context::LlamaContext;
use llama_cpp_2::context::params::LlamaContextParams;
use llama_cpp_2::llama_backend::LlamaBackend;
use llama_cpp_2::llama_batch::LlamaBatch;
use llama_cpp_2::model::LlamaModel;
use llama_cpp_2::model::params::LlamaModelParams;
use llama_cpp_2::sampling::LlamaSampler;
use llama_cpp_2::token::LlamaToken;
use serde::Deserialize;
use serde_json::{Value, json};

/// name and context size: the conversation (system prompt, tools, 8 rounds of memory, session state), the quick
/// turn-end check, and narration/summaries (an answer of up to ~1500 tokens plus the reply)
const SLOTS: [(&str, u32); 3] = [("respond", 4096), ("turn", 512), ("aux", 2048)];
const BATCH: usize = 512;

#[derive(Deserialize)]
#[serde(untagged)]
enum Message {
    Cancel { cancel: u64 },
    Generate(Request),
}

#[derive(Deserialize)]
struct Request {
    id: u64,
    slot: String,
    prompt: String,
    max: u32,
    #[serde(default)]
    temp: f32,
}

/// Requests in flight and the ones asked to stop; one lock so a late cancel can't outlive its request.
#[derive(Default)]
struct Flight {
    active: HashSet<u64>,
    cancelled: HashSet<u64>,
}

struct Shared {
    out: Mutex<std::io::Stdout>,
    flight: Mutex<Flight>,
}

impl Shared {
    fn send(&self, v: Value) {
        let mut out = self.out.lock().unwrap();
        let _ = writeln!(out, "{v}");
        let _ = out.flush();
    }
    fn cancelled(&self, id: u64) -> bool {
        self.flight.lock().unwrap().cancelled.contains(&id)
    }
    fn finish(&self, id: u64) {
        let mut f = self.flight.lock().unwrap();
        f.active.remove(&id);
        f.cancelled.remove(&id);
    }
}

struct Slot<'m> {
    ctx: LlamaContext<'m>,
    /// the tokens whose keys/values are in the cache, in order
    cached: Vec<LlamaToken>,
}

fn main() {
    let shared = Shared { out: Mutex::new(std::io::stdout()), flight: Mutex::default() };
    if let Err(e) = run(&shared) {
        shared.send(json!({ "error": e }));
        std::process::exit(1);
    }
}

fn run(shared: &Shared) -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let arg = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    let model_path = arg("--model").ok_or("--model fehlt")?;
    let threads = match arg("--threads") {
        Some(t) => t.parse::<i32>().map_err(|_| "--threads: keine Zahl")?,
        None => std::thread::available_parallelism().map_or(4, |n| n.get() as i32),
    };

    let started = Instant::now();
    let mut backend = LlamaBackend::init().map_err(|e| e.to_string())?;
    backend.void_logs();
    let model = LlamaModel::load_from_file(&backend, &model_path, &LlamaModelParams::default())
        .map_err(|e| format!("Modell lässt sich nicht laden: {e}"))?;
    // one after the other: llama.cpp may adjust the model while making a context
    let mut slots = Vec::new();
    for (name, n_ctx) in SLOTS {
        let params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(n_ctx))
            .with_n_batch(BATCH as u32)
            .with_n_threads(threads)
            .with_n_threads_batch(threads);
        let ctx = model.new_context(&backend, params).map_err(|e| format!("Kontext {name}: {e}"))?;
        slots.push((name, Slot { ctx, cached: Vec::new() }));
    }
    shared.send(json!({ "ready": true, "load_ms": started.elapsed().as_millis() as u64 }));

    std::thread::scope(|scope| {
        let mut queues = Vec::new();
        for (name, mut slot) in slots {
            let (tx, rx) = mpsc::channel::<Request>();
            queues.push((name, tx));
            let model = &model;
            scope.spawn(move || {
                for req in rx {
                    let id = req.id;
                    let reply = generate(model, &mut slot, &req, shared).unwrap_or_else(|e| {
                        // a failed decode leaves the cache in an unknown state
                        slot.cached.clear();
                        slot.ctx.clear_kv_cache();
                        json!({ "id": id, "error": e })
                    });
                    shared.finish(id);
                    shared.send(reply);
                }
            });
        }
        for line in std::io::stdin().lock().lines() {
            let Ok(line) = line else { break };
            match serde_json::from_str::<Message>(&line) {
                Ok(Message::Cancel { cancel }) => {
                    let mut f = shared.flight.lock().unwrap();
                    if f.active.contains(&cancel) {
                        f.cancelled.insert(cancel);
                    }
                }
                Ok(Message::Generate(req)) => match queues.iter().find(|(n, _)| *n == req.slot) {
                    Some((_, tx)) => {
                        shared.flight.lock().unwrap().active.insert(req.id);
                        let _ = tx.send(req);
                    }
                    None => shared.send(json!({ "id": req.id, "error": format!("unbekannter Slot {}", req.slot) })),
                },
                Err(e) => shared.send(json!({ "error": format!("unlesbare Anfrage: {e}") })),
            }
        }
        // stdin closed: the queues end, the slot threads finish
    });
    Ok(())
}

fn generate(model: &LlamaModel, slot: &mut Slot, req: &Request, shared: &Shared) -> Result<Value, String> {
    let started = Instant::now();
    let vocab = model.vocab();
    // the prompt carries Qwen's <|im_start|> markers as text: parse them as the special tokens they are
    let tokens = vocab.tokenize(req.prompt.as_bytes(), false, true);
    if tokens.is_empty() {
        return Err("leerer Prompt".into());
    }
    let n_ctx = slot.ctx.n_ctx() as usize;
    if tokens.len() + req.max as usize > n_ctx {
        return Err(format!("Prompt zu lang ({} Tokens, Platz für {})", tokens.len(), n_ctx - req.max as usize));
    }

    // reuse the cached prefix; the last prompt token is always computed again for its logits
    let keep = slot.cached.iter().zip(&tokens).take_while(|(a, b)| a == b).count().min(tokens.len() - 1);
    slot.ctx.clear_kv_cache_seq(Some(0), Some(keep as u32), None).map_err(|e| e.to_string())?;
    slot.cached.truncate(keep);

    let mut batch = LlamaBatch::new(BATCH, 1);
    let mut start = keep;
    while start < tokens.len() {
        if shared.cancelled(req.id) {
            return Err("abgebrochen".into());
        }
        let end = (start + BATCH).min(tokens.len());
        batch.clear();
        for (pos, token) in tokens.iter().enumerate().take(end).skip(start) {
            batch.add(*token, pos as i32, &[0], pos == tokens.len() - 1).map_err(|e| e.to_string())?;
        }
        slot.ctx.decode(&mut batch).map_err(|e| format!("decode: {e}"))?;
        slot.cached.extend_from_slice(&tokens[start..end]);
        start = end;
    }

    let mut sampler = if req.temp <= 0.0 {
        LlamaSampler::greedy()
    } else {
        // Qwen's recommended top-k/top-p with the caller's temperature; a fixed seed keeps runs repeatable
        LlamaSampler::chain_simple([
            LlamaSampler::top_k(20),
            LlamaSampler::top_p(0.8, 1),
            LlamaSampler::temp(req.temp),
            LlamaSampler::dist(7),
        ])
    };
    let mut text = Vec::new();
    let mut first_ms = None;
    let mut generated = 0u32;
    let mut logits = batch.n_tokens() - 1;
    while generated < req.max {
        let token = sampler.sample(&slot.ctx, logits);
        first_ms.get_or_insert(started.elapsed().as_millis() as u64);
        if vocab.is_eog(token) {
            break;
        }
        // special pieces too: <tool_call> is an added token of Qwen's vocabulary
        text.extend(vocab.token_to_piece(token, true, None));
        generated += 1;
        if shared.cancelled(req.id) {
            return Err("abgebrochen".into());
        }
        let pos = slot.cached.len();
        if pos + 1 >= n_ctx {
            break;
        }
        batch.clear();
        batch.add(token, pos as i32, &[0], true).map_err(|e| e.to_string())?;
        slot.ctx.decode(&mut batch).map_err(|e| format!("decode: {e}"))?;
        slot.cached.push(token);
        logits = 0;
    }
    Ok(json!({
        "id": req.id,
        "text": String::from_utf8_lossy(&text),
        "prompt_tokens": tokens.len(),
        "cached": keep,
        "gen_tokens": generated,
        "first_ms": first_ms,
        "ms": started.elapsed().as_millis() as u64,
    }))
}
