//! Prompt text for Qwen3 and reading its replies. The format is Qwen3's chat template (ChatML, tools listed in the
//! system message, calls as `<tool_call>{json}</tool_call>`, results as `<tool_response>` in a user turn), written out
//! here instead of rendered from the model's Jinja template: the runner then only sees text, and the order of the
//! parts is chosen for llama.cpp's cache – what stays the same for the whole conversation comes first.

use serde_json::{Value, json};

use crate::voice::{BrainContext, BrainQuestion, BrainRequest, BrainStep, BrainTurn, Lang, SummaryLength};

/// SPEC §8.2: the system prompt shared with iOS and macOS
const BRAIN_PROMPT: &str = include_str!("../../../../../docs/live-local/fixtures/brain-prompt.md");

/// SPEC §8.2: rounds of conversation the model sees
pub const MEMORY_TURNS: usize = 8;

const TOOL_INTRO: &str = "# Tools\n\nYou may call one or more functions to assist with the user query.\n\nYou are provided with \
function signatures within <tools></tools> XML tags:\n<tools>";
const TOOL_OUTRO: &str = "\n</tools>\n\nFor each function call, return a json object with function name and arguments \
within <tool_call></tool_call> XML tags:\n<tool_call>\n{\"name\": <function-name>, \"arguments\": <args-json-object>}\n</tool_call>";

/// The fixture's section for `lang`: everything below `## de` / `## en` up to the next heading.
fn section(lang: Lang) -> &'static str {
    let heading = match lang {
        Lang::De => "\n## de\n",
        Lang::En => "\n## en\n",
    };
    let start = BRAIN_PROMPT.find(heading).map(|i| i + heading.len()).expect("brain-prompt.md has a section per language");
    let rest = &BRAIN_PROMPT[start..];
    rest[..rest.find("\n## ").unwrap_or(rest.len())].trim()
}

/// The section split into the instructions and the session lines with their {placeholders} (from the first line
/// that has one): the instructions are the same for every call, the session lines change all the time.
fn split(lang: Lang) -> (&'static str, &'static str) {
    let text = section(lang);
    let at = text.lines().find(|l| l.contains('{')).and_then(|l| text.find(l)).unwrap_or(text.len());
    (text[..at].trim_end(), text[at..].trim())
}

/// SPEC §8.3, the same names and arguments on every platform
pub const TOOLS: [&str; 8] =
    ["send_to_agent", "answer_question", "interrupt_agent", "get_status", "read_answer", "switch_session", "new_chat", "session_status"];

/// The tools as Qwen's template lists them (`tool | tojson`: keys in this order, Python's `", "` / `": "`), written
/// out because serde_json would sort the keys.
const TOOL_SPECS: [&str; 8] = [
    r#"{"type": "function", "function": {"name": "send_to_agent", "description": "Pass a task, a correction or anything that should change the code on to omp, in the user's words. While omp works it steers the running work.", "parameters": {"type": "object", "properties": {"text": {"type": "string", "description": "what omp should do"}}, "required": ["text"]}}}"#,
    r#"{"type": "function", "function": {"name": "answer_question", "description": "Answer omp's open question. Questions and options are counted from 1, as listed under the open question. Per question either the chosen option or, if the user answers in their own words, text.", "parameters": {"type": "object", "properties": {"picks": {"type": "array", "items": {"type": "object", "properties": {"question": {"type": "integer", "description": "number of the question, from 1"}, "option": {"type": "integer", "description": "number of the chosen option, from 1"}, "text": {"type": "string", "description": "the user's own answer, only when no option fits"}}, "required": ["question"]}}}, "required": ["picks"]}}}"#,
    r#"{"type": "function", "function": {"name": "interrupt_agent", "description": "Stop omp's running work (like pressing Esc). Only when the user explicitly wants omp to stop; never for a new chat or another session.", "parameters": {"type": "object", "properties": {}}}}"#,
    r#"{"type": "function", "function": {"name": "get_status", "description": "The current state of the session as text.", "parameters": {"type": "object", "properties": {}}}}"#,
    r#"{"type": "function", "function": {"name": "read_answer", "description": "omp's last answer as text.", "parameters": {"type": "object", "properties": {"full": {"type": "boolean", "description": "true: all of it, false: shortened"}}, "required": ["full"]}}}"#,
    r#"{"type": "function", "function": {"name": "switch_session", "description": "Switch to another session, matched by its title.", "parameters": {"type": "object", "properties": {"name": {"type": "string", "description": "title of the session"}}, "required": ["name"]}}}"#,
    r#"{"type": "function", "function": {"name": "new_chat", "description": "Start a new chat with omp, optionally with a first task. The work in the current session goes on.", "parameters": {"type": "object", "properties": {"prompt": {"type": "string", "description": "the first task"}}}}}"#,
    r#"{"type": "function", "function": {"name": "session_status", "description": "Look at the status of another session without switching to it.", "parameters": {"type": "object", "properties": {"name": {"type": "string", "description": "title of the session"}}, "required": ["name"]}}}"#,
];

fn im(role: &str, content: &str) -> String {
    format!("<|im_start|>{role}\n{content}<|im_end|>\n")
}

/// The part of every `respond` prompt that stays the same for a conversation in `lang` (warm-up of the runner).
pub fn respond_prefix(lang: Lang) -> String {
    let mut system = format!("{}\n\n{TOOL_INTRO}", split(lang).0);
    for spec in TOOL_SPECS {
        system.push('\n');
        system.push_str(spec);
    }
    system.push_str(TOOL_OUTRO);
    im("system", &system)
}

fn or_dash(v: &Option<String>) -> &str {
    v.as_deref().filter(|s| !s.trim().is_empty()).unwrap_or("–")
}

/// The open question(s) as the model sees them, numbered from 1 like the `answer_question` tool counts.
pub fn render_ask(ask: &[BrainQuestion], lang: Lang) -> String {
    let (none, options, recommended, multi) = match lang {
        Lang::De => ("keine", "Optionen", "empfohlen", "mehrere möglich"),
        Lang::En => ("none", "options", "recommended", "several possible"),
    };
    if ask.is_empty() {
        return none.into();
    }
    let mut out = String::new();
    for (i, q) in ask.iter().enumerate() {
        out.push_str(&format!("\n{}. {}", i + 1, q.question.trim()));
        if !q.options.is_empty() {
            let list: Vec<String> = q
                .options
                .iter()
                .enumerate()
                .map(|(j, o)| match q.recommended == Some(j as u32) {
                    true => format!("{}) {} ({recommended})", j + 1, o.trim()),
                    false => format!("{}) {}", j + 1, o.trim()),
                })
                .collect();
            out.push_str(&format!(" – {options}: {}", list.join(", ")));
        }
        if q.multi {
            out.push_str(&format!(" ({multi})"));
        }
    }
    out
}

/// The session lines of the fixture with the context filled in.
pub fn render_state(ctx: &BrainContext, lang: Lang) -> String {
    let none = match lang {
        Lang::De => "keine",
        Lang::En => "none",
    };
    let sessions = if ctx.sessions.is_empty() { none.to_string() } else { ctx.sessions.join(", ") };
    split(lang)
        .1
        .replace("{session_title}", ctx.session_title.trim())
        .replace("{status}", &ctx.status)
        .replace("{phase}", or_dash(&ctx.phase))
        .replace("{todo_done}", &ctx.todo_done.to_string())
        .replace("{todo_total}", &ctx.todo_total.to_string())
        .replace("{intent}", or_dash(&ctx.intent))
        .replace("{ask}", &render_ask(&ctx.ask, lang))
        .replace("{last_answer}", or_dash(&ctx.last_answer))
        .replace("{sessions}", &sessions)
}

/// Everything for one `respond` up to the open assistant turn: instructions and tools, the last rounds as the user
/// really heard them, the session state, the utterance. The rounds are a transcript, not chat turns: they hold only
/// what was said, and a model that sees itself answer "Mach ich." without a tool call goes on doing exactly that.
pub fn respond_prompt(req: &BrainRequest) -> String {
    let mut p = respond_prefix(req.lang);
    let skip = req.memory.len().saturating_sub(MEMORY_TURNS);
    if skip < req.memory.len() {
        let (head, user) = match req.lang {
            Lang::De => ("Verlauf:", "Nutzer"),
            Lang::En => ("History:", "User"),
        };
        let mut history = head.to_string();
        for BrainTurn { user: said, hollr } in &req.memory[skip..] {
            history.push_str(&format!("\n{user}: {}\nHollr: {}", said.trim(), hollr.trim()));
        }
        p.push_str(&im("system", &history));
    }
    p.push_str(&im("system", &render_state(&req.context, req.lang)));
    p.push_str(&im("user", &req.utterance));
    p.push_str("<|im_start|>assistant\n");
    p
}

/// Continues a prompt after the model's reply `raw` (with its tool calls) by their results, up to the next open
/// assistant turn.
pub fn tool_round(raw: &str, results: &[String]) -> String {
    let mut p = format!("{}<|im_end|>\n<|im_start|>user", raw.trim_end());
    for r in results {
        p.push_str(&format!("\n<tool_response>\n{r}\n</tool_response>"));
    }
    p.push_str("<|im_end|>\n<|im_start|>assistant\n");
    p
}

#[derive(Debug, PartialEq)]
pub struct Call {
    pub name: String,
    pub args: Value,
}

/// A reply of the model: what it says and the tools it calls.
#[derive(Debug, PartialEq)]
pub struct Reply {
    pub text: String,
    pub calls: Vec<Call>,
}

/// Splits a reply into spoken text and `<tool_call>` blocks; a block cut off by the token limit counts up to the
/// end. Unreadable blocks are dropped (the text around them still counts).
pub fn parse_reply(raw: &str) -> Reply {
    let mut text = String::new();
    let mut calls = Vec::new();
    let mut rest = raw;
    while let Some(start) = rest.find("<tool_call>") {
        text.push_str(&rest[..start]);
        let body = &rest[start + "<tool_call>".len()..];
        let (json, after) = match body.find("</tool_call>") {
            Some(end) => (&body[..end], &body[end + "</tool_call>".len()..]),
            None => (body, ""),
        };
        if let Ok(v) = serde_json::from_str::<Value>(json.trim())
            && let Some(name) = v["name"].as_str()
        {
            // some models send the arguments as a JSON string
            let args = match &v["arguments"] {
                Value::String(s) => serde_json::from_str(s).unwrap_or(Value::Null),
                Value::Null => json!({}),
                a => a.clone(),
            };
            calls.push(Call { name: name.to_string(), args });
        }
        rest = after;
    }
    text.push_str(rest);
    Reply { text: spoken(&text), calls }
}

/// Text to be spoken: no thinking block, no Markdown marks, one line.
pub fn spoken(text: &str) -> String {
    let mut t = text.to_string();
    while let (Some(a), Some(b)) = (t.find("<think>"), t.find("</think>")) {
        if b < a {
            break;
        }
        t.replace_range(a..b + "</think>".len(), "");
    }
    let t: String = t.chars().filter(|c| !matches!(c, '*' | '#' | '`' | '_')).collect();
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// SPEC §3, the fixed part of `turn_prompt`: the quick check whether an uncertain end of turn is one. The reply is a
/// single word.
pub fn turn_prefix(lang: Lang) -> String {
    let (system, examples): (&str, [(&str, &str); 6]) = match lang {
        Lang::De => (
            "Jemand spricht mit einem Sprachassistenten und macht eine Pause. Entscheide, ob die Äußerung ein \
             abgeschlossener Gedanke ist (ja) oder ob er mitten im Satz steckt und gleich weiterspricht (nein). \
             Antworte nur mit ja oder nein.",
            [
                ("Bau die Chatliste noch mit", "nein"),
                ("Wie weit bist du?", "ja"),
                ("Nimm die zweite Option, äh,", "nein"),
                ("Lass die Tests laufen.", "ja"),
                ("Und dann sollen die", "nein"),
                ("Stopp", "ja"),
            ],
        ),
        Lang::En => (
            "Someone talks to a voice assistant and pauses. Decide whether the utterance is a complete thought (yes) \
             or whether they are in the middle of a sentence and will go on (no). Answer only yes or no.",
            [
                ("Build the chat list with", "no"),
                ("How far are you?", "yes"),
                ("Take the second option, uh,", "no"),
                ("Run the tests.", "yes"),
                ("And then the", "no"),
                ("Stop", "yes"),
            ],
        ),
    };
    let mut p = im("system", system);
    for (text, answer) in examples {
        p.push_str(&im("user", text));
        p.push_str(&im("assistant", answer));
    }
    p
}

pub fn turn_prompt(text: &str, lang: Lang) -> String {
    format!("{}{}<|im_start|>assistant\n", turn_prefix(lang), im("user", text.trim()))
}

pub fn is_yes_word(reply: &str) -> bool {
    let first = reply.trim_start().split(|c: char| !c.is_alphabetic()).next().unwrap_or("").to_lowercase();
    first == "ja" || first == "yes"
}

/// SPEC §6, the fixed part of `narrate_prompt`: one sentence about a new step of omp.
pub fn narrate_prefix(lang: Lang) -> String {
    im(
        "system",
        match lang {
            Lang::De => {
                "Du bist Hollr und sagst dem Nutzer in einem kurzen gesprochenen Satz (höchstens zwölf Wörter, kein \
                 Markdown, keine Pfade), was sein Programmier-Agent omp gerade tut. Sprich von omp als „er“."
            }
            Lang::En => {
                "You are Hollr and tell the user in one short spoken sentence (at most twelve words, no Markdown, no \
                 paths) what their coding agent omp is doing right now. Refer to omp as \"it\"."
            }
        },
    )
}

pub fn narrate_prompt(step: &BrainStep, lang: Lang) -> String {
    let now = match lang {
        Lang::De => "Gerade",
        Lang::En => "Now",
    };
    let user = format!("Phase: {}\n{now}: {}", or_dash(&step.phase), or_dash(&step.intent));
    format!("{}{}<|im_start|>assistant\n", narrate_prefix(lang), im("user", &user))
}

/// SPEC §8.4: omp's answer for the ear.
pub fn summarize_prompt(answer: &str, len: SummaryLength, lang: Lang) -> String {
    let system = match (lang, len) {
        (Lang::De, SummaryLength::Short) => SUMMARY_DE.replace("{n}", "ein bis drei"),
        (Lang::De, SummaryLength::Medium) => SUMMARY_DE.replace("{n}", "vier bis sechs"),
        (Lang::En, SummaryLength::Short) => SUMMARY_EN.replace("{n}", "one to three"),
        (Lang::En, SummaryLength::Medium) => SUMMARY_EN.replace("{n}", "four to six"),
    };
    format!("{}{}<|im_start|>assistant\n", im("system", &system), im("user", answer.trim()))
}

const SUMMARY_DE: &str = "Du bist Hollr und liest dem Nutzer die Antwort seines Programmier-Agenten omp vor – als \
gesprochene Zusammenfassung in {n} Sätzen. Keine Listen, kein Markdown, keine Pfade, Befehle oder Code buchstabieren; \
das Wichtigste zuerst, eine Frage von omp am Ende behalten. Sprich von omp als „er“.";
const SUMMARY_EN: &str = "You are Hollr and read the answer of the user's coding agent omp to them – as a spoken \
summary in {n} sentences. No lists, no Markdown, never spell out paths, commands or code; the most important first, \
keep a question of omp at the end. Refer to omp as \"it\".";

#[cfg(test)]
mod tests {
    use super::*;

    fn ctx() -> BrainContext {
        BrainContext {
            session_title: "Chatliste".into(),
            status: "working".into(),
            phase: Some("Build".into()),
            todo_done: 2,
            todo_total: 5,
            intent: Some("Editing ChatList".into()),
            ask: vec![BrainQuestion {
                question: "Archiv als Tab oder Filter?".into(),
                options: vec!["Tab".into(), "Filter".into()],
                recommended: Some(1),
                multi: false,
            }],
            last_answer: None,
            sessions: vec!["Server (idle)".into(), "Docs (done)".into()],
        }
    }

    #[test]
    fn sections_split_into_fixed_instructions_and_session_lines() {
        for lang in [Lang::De, Lang::En] {
            let (fixed, state) = split(lang);
            assert!(fixed.starts_with("Du bist Hollr") || fixed.starts_with("You are Hollr"));
            assert!(!fixed.contains('{'), "{fixed}");
            assert!(state.contains("{session_title}") && state.contains("{sessions}"));
            assert!(!state.contains("## "));
        }
    }

    #[test]
    fn state_is_filled_and_ask_counts_from_one() {
        let s = render_state(&ctx(), Lang::De);
        assert!(!s.contains('{'), "{s}");
        assert!(s.contains("Sitzung: Chatliste · Status: working"));
        assert!(s.contains("Phase: Build (2/5) · Gerade: Editing ChatList"));
        assert!(s.contains("1. Archiv als Tab oder Filter? – Optionen: 1) Tab, 2) Filter (empfohlen)"), "{s}");
        assert!(s.contains("Letzte Antwort von omp: –"));
        assert!(s.contains("Andere Sitzungen: Server (idle), Docs (done)"));
        let mut c = ctx();
        c.ask.clear();
        c.sessions.clear();
        let s = render_state(&c, Lang::En);
        assert!(s.contains("Open question: none") && s.contains("Other sessions: none"), "{s}");
    }

    #[test]
    fn respond_prompt_keeps_the_fixed_part_first_and_the_last_eight_rounds() {
        let memory = (0..10).map(|i| BrainTurn { user: format!("u{i}"), hollr: format!("h{i}") }).collect();
        let req = BrainRequest { utterance: "Wie weit bist du?".into(), lang: Lang::De, context: ctx(), memory };
        let p = respond_prompt(&req);
        assert!(p.starts_with(&respond_prefix(Lang::De)));
        assert!(!p.contains("u1\n") && p.contains("<|im_start|>system\nVerlauf:\nNutzer: u2\nHollr: h2\nNutzer: u3\n"));
        assert!(p.contains("Hollr: h9<|im_end|>\n<|im_start|>system\nSitzung: Chatliste"));
        assert!(p.ends_with("<|im_start|>user\nWie weit bist du?<|im_end|>\n<|im_start|>assistant\n"));
        let prefix = respond_prefix(Lang::De);
        for (spec, tool) in TOOL_SPECS.iter().zip(TOOLS) {
            let v: Value = serde_json::from_str(spec).unwrap();
            assert_eq!(v["function"]["name"], tool);
            assert_eq!(v["function"]["parameters"]["type"], "object");
            assert!(prefix.contains(spec));
        }
        assert!(prefix.contains("<tools>\n{\"type\": \"function\"") && prefix.ends_with("</tool_call><|im_end|>\n"));
    }

    #[test]
    fn replies_split_into_text_and_tool_calls() {
        let r = parse_reply("Okay, gebe ich weiter.\n<tool_call>\n{\"name\": \"send_to_agent\", \"arguments\": {\"text\": \"Bau das Archiv\"}}\n</tool_call>");
        assert_eq!(r.text, "Okay, gebe ich weiter.");
        assert_eq!(r.calls, vec![Call { name: "send_to_agent".into(), args: json!({ "text": "Bau das Archiv" }) }]);

        let r = parse_reply("<tool_call>\n{\"name\": \"get_status\", \"arguments\": \"{}\"}\n</tool_call>\n<tool_call>\n{\"name\": \"interrupt_agent\"}\n</tool_call>");
        assert_eq!(r.text, "");
        assert_eq!(r.calls.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["get_status", "interrupt_agent"]);
        assert_eq!(r.calls[1].args, json!({}));

        // cut off by the token limit, and a broken block
        let r = parse_reply("<tool_call>\n{\"name\": \"read_answer\", \"arguments\": {\"full\": true}}");
        assert_eq!(r.calls[0].args, json!({ "full": true }));
        assert_eq!(parse_reply("Hm <tool_call>{nope</tool_call> ja").calls, vec![]);
        assert_eq!(parse_reply("Hm <tool_call>{nope</tool_call> ja").text, "Hm ja");
    }

    #[test]
    fn spoken_text_has_no_markdown_or_thinking() {
        assert_eq!(spoken("<think>\nhm\n</think>\n\n**Er** baut  gerade `ChatList`."), "Er baut gerade ChatList.");
    }

    #[test]
    fn tool_results_continue_the_conversation() {
        let p = tool_round("<tool_call>\n{}\n</tool_call>\n", &["working, Build 2/5".into()]);
        assert_eq!(
            p,
            "<tool_call>\n{}\n</tool_call><|im_end|>\n<|im_start|>user\n<tool_response>\nworking, Build 2/5\n</tool_response><|im_end|>\n<|im_start|>assistant\n"
        );
    }

    #[test]
    fn turn_answers() {
        assert!(is_yes_word("Ja.") && is_yes_word(" yes") && !is_yes_word("Nein") && !is_yes_word("jain"));
    }
}
