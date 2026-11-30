//! `VoiceBrain` on Linux (SPEC §8): Qwen3 in the `hollr-brain` runner, loaded once per conversation. Tool calls in
//! Qwen's format go through the `BrainToolCaller`; results that the user should hear (status, other sessions) go
//! back to the model, actions (`send_to_agent`, `answer_question`, `interrupt_agent`) end the turn – the filler
//! already acknowledged them, a second round would only cost time.

use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Result, bail};

use super::answer::{self, Held};
use super::prompt::{self, Call};
use super::runner::{self, Runner};
use crate::voice::{BrainRequest, BrainStep, BrainToolCaller, Lang, SummaryLength, VoiceBrain};

/// SPEC §3
const TURN_TIMEOUT: Duration = Duration::from_millis(400);
/// SPEC §6: after this the conversation says its template sentence
const NARRATE_TIMEOUT: Duration = Duration::from_secs(1);
/// model rounds per utterance (call → result → answer); more means the model is going in circles
const ROUNDS: usize = 3;
/// a tool call carries the user's words, which can be long
const REPLY_TOKENS: u32 = 400;
/// summaries get the answer up to this many characters (the runner's aux slot holds 2048 tokens)
const SUMMARY_INPUT_CHARS: usize = 4000;

pub struct LinuxBrain {
    runner: Runner,
    /// the picks for several questions until the user says yes (SPEC §8.4)
    held: Mutex<Option<Held>>,
}

/// What came of one tool call.
enum Routed {
    /// an action went out: nothing more for the model to say
    Done,
    /// a result the model has to put into words (or an error it can fix)
    Result(String),
    /// several questions: say the repeat and wait for the user's yes
    Hold(String),
}

impl LinuxBrain {
    /// Starts the runner with the downloaded model and fills its caches with the fixed prompts of `lang`.
    pub fn load(model_dir: &Path, lang: Lang) -> Result<Self> {
        if !runner::cpu_supported() {
            bail!("Der Prozessor ist für das lokale Sprachmodell zu alt (AVX2 fehlt)");
        }
        let Some(binary) = runner::binary() else { bail!("hollr-brain fehlt in dieser Installation") };
        if !super::model::is_downloaded(model_dir) {
            bail!("Das Sprachmodell ist noch nicht geladen");
        }
        let runner = Runner::start(&binary, &super::model::path(model_dir))?;
        let warm = [
            ("respond", prompt::respond_prefix(lang)),
            ("turn", prompt::turn_prefix(lang)),
            ("aux", prompt::narrate_prefix(lang)),
        ];
        std::thread::scope(|s| {
            let jobs: Vec<_> = warm.iter().map(|(slot, p)| s.spawn(|| runner.generate(slot, p, 0, 0.0, None))).collect();
            jobs.into_iter().try_for_each(|j| j.join().expect("warm-up thread").map(drop))
        })?;
        Ok(Self { runner, held: Mutex::new(None) })
    }

    pub fn load_ms(&self) -> u64 {
        self.runner.load_ms
    }

    fn route(&self, call: &Call, req: &BrainRequest, tools: &dyn BrainToolCaller) -> Routed {
        let de = req.lang == Lang::De;
        if !prompt::TOOLS.contains(&call.name.as_str()) {
            return Routed::Result(if de { format!("Unbekanntes Werkzeug {}.", call.name) } else { format!("Unknown tool {}.", call.name) });
        }
        let args = if call.name == "answer_question" {
            let ask = &req.context.ask;
            match answer::picks(&call.args, ask, req.lang) {
                Err(e) => return Routed::Result(e),
                Ok(picks) if ask.len() >= 2 => {
                    *self.held.lock().unwrap() = Some(Held::new(&picks, ask));
                    return Routed::Hold(answer::repeat(&picks, ask, req.lang));
                }
                Ok(picks) => answer::session_args(&picks),
            }
        } else {
            call.args.clone()
        };
        match tools.call(&call.name, args) {
            Ok(_) if matches!(call.name.as_str(), "send_to_agent" | "answer_question" | "interrupt_agent") => Routed::Done,
            Ok(result) => Routed::Result(result),
            Err(e) => Routed::Result(if de { format!("Fehler: {e:#}") } else { format!("Error: {e:#}") }),
        }
    }

    /// `respond` with the timing of the first model reply (ms until its first token).
    fn respond_timed(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> Result<(String, Option<u64>)> {
        let held = self.held.lock().unwrap().take();
        if let Some(held) = held
            && held.still_open(&req.context.ask)
            && answer::is_confirmation(&req.utterance)
        {
            tools.call("answer_question", held.args)?;
            return Ok((String::new(), None));
        }
        let mut prompt = prompt::respond_prompt(&req);
        let mut first_ms = None;
        let mut said = String::new();
        for _ in 0..ROUNDS {
            let generated = self.runner.generate("respond", &prompt, REPLY_TOKENS, 0.0, None)?;
            first_ms.get_or_insert(generated.first_ms.unwrap_or(generated.ms));
            let reply = prompt::parse_reply(&generated.text);
            said = reply.text;
            if reply.calls.is_empty() {
                break;
            }
            let mut results = Vec::new();
            for call in &reply.calls {
                match self.route(call, &req, tools) {
                    Routed::Done => {}
                    Routed::Result(r) => results.push(r),
                    Routed::Hold(repeat) => return Ok((repeat, first_ms)),
                }
            }
            if results.is_empty() {
                break;
            }
            prompt.push_str(&prompt::tool_round(&generated.text, &results));
        }
        Ok((said, first_ms))
    }
}

impl VoiceBrain for LinuxBrain {
    fn respond(&self, req: BrainRequest, tools: &dyn BrainToolCaller) -> Result<String> {
        self.respond_timed(req, tools).map(|(said, _)| said)
    }

    fn is_turn_complete(&self, text: &str, lang: Lang) -> bool {
        self.runner
            .generate("turn", &prompt::turn_prompt(text, lang), 2, 0.0, Some(TURN_TIMEOUT))
            .is_ok_and(|g| prompt::is_yes_word(&g.text))
    }

    fn narrate(&self, step: &BrainStep, lang: Lang) -> Option<String> {
        let g = self.runner.generate("aux", &prompt::narrate_prompt(step, lang), 40, 0.5, Some(NARRATE_TIMEOUT)).ok()?;
        Some(prompt::spoken(&g.text)).filter(|s| !s.is_empty())
    }

    fn summarize(&self, answer: &str, len: SummaryLength, lang: Lang) -> Result<String> {
        let answer = match answer.char_indices().nth(SUMMARY_INPUT_CHARS) {
            Some((cut, _)) => &answer[..cut],
            None => answer,
        };
        let max = match len {
            SummaryLength::Short => 160,
            SummaryLength::Medium => 320,
        };
        let g = self.runner.generate("aux", &prompt::summarize_prompt(answer, len, lang), max, 0.3, None)?;
        Ok(prompt::spoken(&g.text))
    }
}

#[cfg(test)]
mod tests {
    use std::time::Instant;

    use serde_json::{Value, json};

    use super::*;
    use crate::voice::{BrainContext, BrainQuestion, BrainTurn};

    /// Records the calls and answers like the session would.
    #[derive(Default)]
    struct Tools(Mutex<Vec<(String, Value)>>);

    impl BrainToolCaller for Tools {
        fn call(&self, name: &str, args: Value) -> Result<String> {
            self.0.lock().unwrap().push((name.to_string(), args));
            Ok(match name {
                "get_status" => "Status working, Phase Build 2/5, gerade: Editing ChatList",
                "session_status" => "Server: idle. Letzte Antwort: Alle Tests grün.",
                "switch_session" => "Gewechselt zu Docs.",
                "new_chat" => "Neuer Chat gestartet.",
                "read_answer" => "Ich habe die Chatliste umgebaut: Archiv als eigener Tab, Suche oben, Tests grün.",
                _ => "ok",
            }
            .to_string())
        }
    }

    fn context(ask: Vec<BrainQuestion>) -> BrainContext {
        BrainContext {
            session_title: "Chatliste".into(),
            status: "working".into(),
            phase: Some("Build".into()),
            todo_done: 2,
            todo_total: 5,
            intent: Some("Editing ChatList".into()),
            ask,
            last_answer: Some("Ich habe die Chatliste umgebaut und die Tests laufen lassen.".into()),
            sessions: vec!["Server (idle)".into(), "Docs (done)".into()],
        }
    }

    fn question(q: &str, options: &[&str], recommended: u32) -> BrainQuestion {
        BrainQuestion { question: q.into(), options: options.iter().map(|o| o.to_string()).collect(), recommended: Some(recommended), multi: false }
    }

    /// The model against ~10 German utterances: which tools it calls, what it says, time to first token. Needs the
    /// downloaded model in $HOLLR_LLM_DIR and a built runner (hollr-brain/build.sh):
    /// `HOLLR_LLM_DIR=… cargo test voice::linux::brain -- --ignored --nocapture`
    #[test]
    #[ignore = "needs the model and hollr-brain"]
    fn routes_german_utterances() {
        let dir = std::path::PathBuf::from(std::env::var("HOLLR_LLM_DIR").expect("HOLLR_LLM_DIR"));
        let started = Instant::now();
        let brain = LinuxBrain::load(&dir, Lang::De).unwrap();
        println!("load {} ms (runner {} ms)", started.elapsed().as_millis(), brain.load_ms());

        let one = vec![question("Soll das Archiv ein eigener Tab oder ein Filter sein?", &["Tab", "Filter"], 1)];
        let two = vec![one[0].clone(), question("Welche Farbe für archivierte Chats?", &["Grau", "Blau"], 0)];
        let memory = vec![BrainTurn { user: "Bau die Chatliste um.".into(), hollr: "Mach ich, gebe ich an omp weiter.".into() }];
        // utterance, open questions, expected calls (name, arguments as the session gets them; Null = any)
        type Case = (&'static str, Vec<BrainQuestion>, Vec<(&'static str, Value)>);
        let cases: Vec<Case> = vec![
            ("Bau in der Chatliste noch ein Archiv ein.", vec![], vec![("send_to_agent", Value::Null)]),
            ("Wie weit bist du?", vec![], vec![]),
            ("Nimm die zweite Option.", one.clone(), vec![("answer_question", json!({ "picks": [{ "question": 0, "option": 1 }] }))]),
            ("Stopp, hör sofort auf damit, das ist falsch.", vec![], vec![("interrupt_agent", Value::Null)]),
            ("Was macht eigentlich die Server-Sitzung?", vec![], vec![("session_status", Value::Null)]),
            ("Wechsel mal zur Docs-Sitzung.", vec![], vec![("switch_session", Value::Null)]),
            ("Mach einen neuen Chat auf und lass dort die Tests laufen.", vec![], vec![("new_chat", Value::Null)]),
            ("Lies mir die letzte Antwort ganz vor.", vec![], vec![("read_answer", json!({ "full": true }))]),
            ("Benenn die Funktion lieber loadChats statt fetchChats.", vec![], vec![("send_to_agent", Value::Null)]),
            ("Danke, das klingt gut.", vec![], vec![]),
            ("Bei der ersten Frage den Tab, bei der zweiten wie empfohlen.", two.clone(), vec![]),
            ("Ja, passt.", two.clone(), vec![("answer_question", json!({ "picks": [{ "question": 0, "option": 0 }, { "question": 1, "option": 0 }] }))]),
        ];
        let mut wrong = Vec::new();
        for (utterance, ask, expect) in cases {
            let tools = Tools::default();
            let req = BrainRequest { utterance: utterance.into(), lang: Lang::De, context: context(ask), memory: memory.clone() };
            let t = Instant::now();
            let (said, first_ms) = brain.respond_timed(req, &tools).unwrap();
            let calls = tools.0.into_inner().unwrap();
            println!("{utterance:?}\n    → {calls:?}\n    „{said}“  first token {first_ms:?} ms, total {} ms", t.elapsed().as_millis());
            let ok = calls.len() == expect.len()
                && calls.iter().zip(&expect).all(|((n, a), (en, ea))| n == en && (ea.is_null() || a == ea));
            if !ok {
                wrong.push(utterance);
            }
        }

        // not the examples of the prompt; complete, open, open, complete, open
        let turns = ["Mach die Suche schneller.", "Schreib noch einen Test für die", "Ich hätte gern, dass du", "Wie viele Tests sind rot?", "Und dann noch"];
        for text in turns {
            let t = Instant::now();
            println!("turn complete {text:?}: {} in {} ms", brain.is_turn_complete(text, Lang::De), t.elapsed().as_millis());
        }
        let t = Instant::now();
        let step = BrainStep { phase: Some("Build".into()), intent: Some("Editing ChatList".into()) };
        println!("narrate: {:?} in {} ms", brain.narrate(&step, Lang::De), t.elapsed().as_millis());
        let t = Instant::now();
        let answer = "Ich habe die Chatliste umgebaut. Archivierte Chats stehen jetzt in einem eigenen Tab, die Suche \
                      ist nach oben gewandert und filtert beim Tippen. In `ChatList.svelte` gibt es dafür einen neuen \
                      Store, die Tests in `chatList.test.ts` laufen alle grün. Offen ist noch, ob archivierte Chats \
                      auch in der Suche auftauchen sollen – soll ich das einbauen?";
        println!("summarize: {:?} in {} ms", brain.summarize(answer, SummaryLength::Short, Lang::De).unwrap(), t.elapsed().as_millis());
        assert!(wrong.is_empty(), "routed differently than expected: {wrong:?}");
    }
}
