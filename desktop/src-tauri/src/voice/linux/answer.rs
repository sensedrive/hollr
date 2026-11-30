//! SPEC §8.3/§8.4: answering omp's open question. The model's `answer_question` counts from 1 (as spoken: „die
//! zweite“), the session's answer from 0. With two or more questions the picks are held back and repeated („Also:
//! 1 – Tab, 2 – wie empfohlen. Passt?“); they go out once the user says yes.

use serde_json::{Value, json};

use crate::voice::{BrainQuestion, Lang};

/// One pick, 0-based.
#[derive(Clone, Debug, PartialEq)]
pub struct Pick {
    pub question: usize,
    pub option: Option<usize>,
    pub text: Option<String>,
}

/// The model's 1-based picks checked against the open questions. The error is for the model (it can try again).
pub fn picks(args: &Value, ask: &[BrainQuestion], lang: Lang) -> Result<Vec<Pick>, String> {
    let de = lang == Lang::De;
    if ask.is_empty() {
        return Err(if de { "Es gibt keine offene Rückfrage." } else { "There is no open question." }.into());
    }
    let list = args["picks"].as_array().filter(|l| !l.is_empty());
    let list = list.ok_or_else(|| if de { "picks fehlt." } else { "picks is missing." }.to_string())?;
    let mut out = Vec::new();
    for p in list {
        // with a single question the number may be left out
        let n = match p["question"].as_u64() {
            Some(n) => n as usize,
            None if ask.len() == 1 => 1,
            None => return Err(if de { "Welche Frage? question fehlt." } else { "Which question? question is missing." }.into()),
        };
        let Some(q) = n.checked_sub(1).and_then(|i| ask.get(i)) else {
            return Err(if de { format!("Frage {n} gibt es nicht (1 bis {}).", ask.len()) } else { format!("There is no question {n} (1 to {}).", ask.len()) });
        };
        let option = match p["option"].as_u64() {
            Some(o) if o >= 1 && (o as usize) <= q.options.len() => Some(o as usize - 1),
            Some(o) => {
                return Err(if de {
                    format!("Frage {n} hat keine Option {o} (1 bis {}).", q.options.len())
                } else {
                    format!("Question {n} has no option {o} (1 to {}).", q.options.len())
                });
            }
            None => None,
        };
        // text is the user's own answer instead of an option; the model likes to add the option in its own words
        let text = match option {
            Some(_) => None,
            None => p["text"].as_str().map(str::trim).filter(|t| !t.is_empty()).map(String::from),
        };
        if option.is_none() && text.is_none() {
            return Err(if de { format!("Frage {n}: option oder text fehlt.") } else { format!("Question {n}: option or text is missing.") });
        }
        out.push(Pick { question: n - 1, option, text });
    }
    Ok(out)
}

/// The `answer_question` arguments for the session: 0-based like its ask.
pub fn session_args(picks: &[Pick]) -> Value {
    let list: Vec<Value> = picks
        .iter()
        .map(|p| {
            let mut v = json!({ "question": p.question });
            if let Some(o) = p.option {
                v["option"] = o.into();
            }
            if let Some(t) = &p.text {
                v["text"] = t.as_str().into();
            }
            v
        })
        .collect();
    json!({ "picks": list })
}

/// „Also: 1 – Tab, 2 – wie empfohlen. Passt?“
pub fn repeat(picks: &[Pick], ask: &[BrainQuestion], lang: Lang) -> String {
    let (lead, recommended, open, and, ok) = match lang {
        Lang::De => ("Also", "wie empfohlen", "offen", " und ", "Passt?"),
        Lang::En => ("So", "as recommended", "open", " and ", "Okay?"),
    };
    let parts: Vec<String> = ask
        .iter()
        .enumerate()
        .map(|(i, q)| {
            let labels: Vec<String> = picks
                .iter()
                .filter(|p| p.question == i)
                .map(|p| match (p.option, &p.text) {
                    (Some(o), _) if q.recommended == Some(o as u32) => recommended.to_string(),
                    (Some(o), _) => q.options[o].trim().to_string(),
                    (None, Some(t)) => t.clone(),
                    (None, None) => open.to_string(),
                })
                .collect();
            let label = if labels.is_empty() { open.to_string() } else { labels.join(and) };
            format!("{} – {label}", i + 1)
        })
        .collect();
    format!("{lead}: {}. {ok}", parts.join(", "))
}

const YES: [&str; 28] = [
    "ja", "jap", "jo", "jawohl", "passt", "genau", "richtig", "stimmt", "okay", "ok", "gut", "klar", "korrekt", "perfekt",
    "super", "abschicken", "senden", "yes", "yeah", "yep", "yup", "correct", "right", "sure", "perfect", "fine", "good", "send",
];
const NO: [&str; 14] = ["nein", "nee", "ne", "nicht", "aber", "falsch", "anders", "außer", "no", "nope", "not", "but", "wrong", "except"];

/// A short yes to the repeat („Ja, passt.“, „Genau“); anything else – a no, a change, a new topic – goes to the model.
pub fn is_confirmation(utterance: &str) -> bool {
    let lower = utterance.to_lowercase();
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric() && c != '\'').filter(|w| !w.is_empty()).collect();
    words.len() <= 5 && words.first().is_some_and(|w| YES.contains(w)) && !words.iter().any(|w| NO.contains(w))
}

/// Picks waiting for the user's yes, valid while the same questions are open.
#[derive(Debug)]
pub struct Held {
    questions: Vec<String>,
    pub args: Value,
}

impl Held {
    pub fn new(picks: &[Pick], ask: &[BrainQuestion]) -> Self {
        Self { questions: ask.iter().map(|q| q.question.clone()).collect(), args: session_args(picks) }
    }
    pub fn still_open(&self, ask: &[BrainQuestion]) -> bool {
        ask.len() == self.questions.len() && ask.iter().zip(&self.questions).all(|(q, h)| &q.question == h)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask() -> Vec<BrainQuestion> {
        vec![
            BrainQuestion { question: "Archiv als Tab oder Filter?".into(), options: vec!["Tab".into(), "Filter".into()], recommended: Some(1), multi: false },
            BrainQuestion { question: "Welche Farbe?".into(), options: vec!["Grau".into(), "Blau".into()], recommended: Some(0), multi: false },
        ]
    }

    #[test]
    fn picks_count_from_one_for_the_model_and_from_zero_for_the_session() {
        let p = picks(&json!({ "picks": [{ "question": 1, "option": 2 }, { "question": 2, "text": "Grün" }] }), &ask(), Lang::De).unwrap();
        assert_eq!(p, vec![Pick { question: 0, option: Some(1), text: None }, Pick { question: 1, option: None, text: Some("Grün".into()) }]);
        assert_eq!(session_args(&p), json!({ "picks": [{ "question": 0, "option": 1 }, { "question": 1, "text": "Grün" }] }));
        // one question: its number may be missing
        let one = &ask()[..1];
        assert_eq!(picks(&json!({ "picks": [{ "option": 1 }] }), one, Lang::De).unwrap()[0], Pick { question: 0, option: Some(0), text: None });
        // with an option, text is only the model restating it
        let p = picks(&json!({ "picks": [{ "question": 1, "option": 2, "text": "Die Archiv-Option soll ein Filter sein." }] }), &ask(), Lang::De);
        assert_eq!(p.unwrap()[0], Pick { question: 0, option: Some(1), text: None });
    }

    #[test]
    fn wrong_numbers_go_back_to_the_model() {
        let e = |args: Value| picks(&args, &ask(), Lang::De).unwrap_err();
        assert_eq!(e(json!({ "picks": [{ "question": 3, "option": 1 }] })), "Frage 3 gibt es nicht (1 bis 2).");
        assert_eq!(e(json!({ "picks": [{ "question": 0, "option": 1 }] })), "Frage 0 gibt es nicht (1 bis 2).");
        assert_eq!(e(json!({ "picks": [{ "question": 1, "option": 3 }] })), "Frage 1 hat keine Option 3 (1 bis 2).");
        assert_eq!(e(json!({ "picks": [{ "question": 1 }] })), "Frage 1: option oder text fehlt.");
        assert_eq!(e(json!({ "picks": [{ "option": 1 }] })), "Welche Frage? question fehlt.");
        assert_eq!(e(json!({})), "picks fehlt.");
        assert_eq!(picks(&json!({ "picks": [{ "question": 1, "option": 1 }] }), &[], Lang::En).unwrap_err(), "There is no open question.");
    }

    #[test]
    fn repeat_names_the_choice_or_the_recommendation() {
        let p = picks(&json!({ "picks": [{ "question": 1, "option": 1 }, { "question": 2, "option": 1 }] }), &ask(), Lang::De).unwrap();
        assert_eq!(repeat(&p, &ask(), Lang::De), "Also: 1 – Tab, 2 – wie empfohlen. Passt?");
        let p = picks(&json!({ "picks": [{ "question": 1, "option": 2 }] }), &ask(), Lang::En).unwrap();
        assert_eq!(repeat(&p, &ask(), Lang::En), "So: 1 – as recommended, 2 – open. Okay?");
    }

    #[test]
    fn only_a_short_yes_confirms() {
        for yes in ["Ja", "Ja, passt.", "Genau so", "Passt!", "Okay, schick's ab", "yes", "Yep, that's right"] {
            assert!(is_confirmation(yes), "{yes}");
        }
        for no in ["Nein", "Ja, aber bei zwei die erste", "Nimm bei eins doch den Filter", "no", "", "Ja ja ja ja ja ja"] {
            assert!(!is_confirmation(no), "{no}");
        }
    }

    #[test]
    fn held_picks_belong_to_their_questions() {
        let held = Held::new(&[Pick { question: 0, option: Some(0), text: None }], &ask());
        assert!(held.still_open(&ask()));
        assert!(!held.still_open(&ask()[..1]));
        let mut other = ask();
        other[1].question = "Welche Schrift?".into();
        assert!(!held.still_open(&other));
    }
}
