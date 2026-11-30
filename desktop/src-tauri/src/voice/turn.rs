//! SPEC §3 step 1: after `turnSilenceMs` of silence, does the text so far end the turn? The continuation words are
//! docs/live-local/fixtures/turn-end.json itself (compiled in), so the rule cannot drift from the fixtures the iOS
//! app is tested against too. Plus SPEC §9's fallback language detection for when Whisper names no language.

use std::collections::HashSet;
use std::sync::LazyLock;

use super::Lang;

const FIXTURE: &str = include_str!("../../../../docs/live-local/fixtures/turn-end.json");

struct Words {
    de: HashSet<String>,
    en: HashSet<String>,
}

static CONTINUATION: LazyLock<Words> = LazyLock::new(|| {
    let json: serde_json::Value = serde_json::from_str(FIXTURE).expect("turn-end.json is JSON");
    let list = |lang: &str| -> HashSet<String> {
        json["continuation"][lang].as_array().expect("continuation per language").iter().filter_map(|w| w.as_str().map(str::to_string)).collect()
    };
    Words { de: list("de"), en: list("en") }
});

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TurnEnd {
    /// nothing was said – keep listening
    Empty,
    Complete,
    /// it ends on a word that wants more ("und", "mit", "äh") – the brain decides
    Uncertain,
}

/// lower-cased words without punctuation ("Option, äh," → ["option", "äh"])
pub fn words(text: &str) -> Vec<String> {
    text.split(|c: char| !(c.is_alphanumeric() || c == '\''))
        .map(|w| w.trim_matches('\'').to_lowercase())
        .filter(|w| !w.is_empty())
        .collect()
}

pub fn classify(text: &str, lang: Lang) -> TurnEnd {
    let Some(last) = words(text).pop() else { return TurnEnd::Empty };
    let list = match lang {
        Lang::De => &CONTINUATION.de,
        Lang::En => &CONTINUATION.en,
    };
    if list.contains(&last) { TurnEnd::Uncertain } else { TurnEnd::Complete }
}

const COMMON_DE: &[&str] = &[
    "der", "die", "das", "und", "ist", "nicht", "ich", "du", "wir", "ihr", "ein", "eine", "einen", "mit", "auf", "für", "von", "zu",
    "den", "dem", "des", "im", "auch", "wird", "sind", "noch", "bei", "wie", "aber", "oder", "kann", "nur", "schon", "jetzt", "dann",
    "wenn", "dass", "hier", "mal", "bitte", "danke", "habe", "hat", "haben", "wurde", "werden", "sich", "aus", "nach", "über",
    "keine", "kein", "diese", "dieser", "alle", "mehr", "sehr", "gibt", "damit", "weil", "doch", "also", "beim", "vom", "zum", "zur",
];
const COMMON_EN: &[&str] = &[
    "the", "and", "is", "are", "not", "you", "we", "it", "this", "that", "with", "for", "of", "to", "in", "on", "be", "have", "has",
    "was", "were", "will", "can", "but", "or", "if", "then", "what", "which", "there", "here", "from", "an", "as", "at", "by", "do",
    "does", "should", "would", "could", "now", "just", "all", "any", "some", "its", "they", "these", "those", "into", "about", "how",
];

/// German or English by common words and umlauts, like the frontend's `detectLanguage` (speechText.ts) – for when
/// Whisper names another language; `fallback` when the text doesn't tell.
pub fn detect(text: &str, fallback: Lang) -> Lang {
    let words = words(text);
    let mut de = words.iter().filter(|w| COMMON_DE.contains(&w.as_str())).count();
    let en = words.iter().filter(|w| COMMON_EN.contains(&w.as_str())).count();
    de += 2 * text.to_lowercase().chars().filter(|c| "äöüß".contains(*c)).count();
    // one common word decides only when the other language has none
    if de == en || de.max(en) == 0 || (de.max(en) == 1 && de.min(en) > 0) {
        return fallback;
    }
    if de > en { Lang::De } else { Lang::En }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixture_cases() {
        let json: serde_json::Value = serde_json::from_str(FIXTURE).unwrap();
        let cases = json["cases"].as_array().unwrap();
        assert!(cases.len() >= 10);
        for case in cases {
            let lang = if case["lang"] == "en" { Lang::En } else { Lang::De };
            let text = case["text"].as_str().unwrap();
            let want = match case["expect"].as_str().unwrap() {
                "empty" => TurnEnd::Empty,
                "complete" => TurnEnd::Complete,
                "uncertain" => TurnEnd::Uncertain,
                other => panic!("unknown expectation {other}"),
            };
            assert_eq!(classify(text, lang), want, "{text:?} ({lang:?})");
        }
    }

    #[test]
    fn detects_language() {
        assert_eq!(detect("Wie weit bist du mit den Tests?", Lang::En), Lang::De);
        assert_eq!(detect("How far are you with the tests?", Lang::De), Lang::En);
        assert_eq!(detect("Stopp", Lang::En), Lang::En);
        assert_eq!(detect("Läuft", Lang::En), Lang::De);
    }
}
