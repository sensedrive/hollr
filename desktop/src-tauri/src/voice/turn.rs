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
    /// it ends on a word that wants more ("und", "mit", "äh") – listening goes on, turnMaxSilenceMs makes it sure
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

/// Self-echo guard: recognised words that are Hollr's own sentence leaking through the echo canceller (it adapts at
/// the start of each output). At least 60 % of the heard words occur in what Hollr said – a fragment or the
/// sentence's beginning; someone talking over Hollr ("Stopp, warte mal") uses words of their own.
pub fn is_echo(heard: &str, spoken: &str) -> bool {
    let heard = words(heard);
    if heard.is_empty() {
        return false;
    }
    let spoken: HashSet<String> = words(spoken).into_iter().collect();
    let hits = heard.iter().filter(|w| spoken.contains(*w)).count();
    hits * 10 >= heard.len() * 6
}

/// SPEC §9 without Whisper's per-utterance cost: "auto" (a second pass, ~0.5 s per turn end) until the first words of
/// the conversation name de or en, then that language is locked; a transcript the word check clearly finds in the
/// other language switches the lock for the following utterances.
pub struct LangLock {
    auto: bool,
    locked: Option<Lang>,
    last: Lang,
}

impl LangLock {
    /// `setting`: "de", "en" (fixed) or "auto"; `first`: the language until something is heard
    pub fn new(setting: &str, first: Lang) -> Self {
        let fixed = match setting {
            "de" => Some(Lang::De),
            "en" => Some(Lang::En),
            _ => None,
        };
        Self { auto: fixed.is_none(), locked: fixed, last: fixed.unwrap_or(first) }
    }

    /// what Whisper is asked for
    pub fn whisper(&self) -> &'static str {
        match self.locked {
            Some(Lang::De) => "de",
            Some(Lang::En) => "en",
            None => "auto",
        }
    }

    /// The language of a transcript; `named`: what Whisper detected (only when asked with "auto").
    pub fn lang_of(&self, text: &str, named: Option<Lang>) -> Lang {
        if text.trim().is_empty() {
            return self.last;
        }
        match self.locked {
            None => named.unwrap_or_else(|| detect(text, self.last)),
            Some(locked) => detect(text, locked),
        }
    }

    /// A user's turn in `lang` was heard: locked (or switched) to it. Only turns count – Hollr's echo or a noise
    /// must not pick the language.
    pub fn heard(&mut self, lang: Lang) {
        if self.auto {
            self.locked = Some(lang);
        }
        self.last = lang;
    }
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

    #[test]
    fn own_words_are_echo() {
        let said = "Hallo, ich bin Hollr. Ich lese dir gleich die Antwort von omp vor.";
        assert!(is_echo("Hallo.", said));
        assert!(is_echo("ich lese dir gleich", said));
        assert!(is_echo("Ich lese die Antwort vor", said));
        assert!(!is_echo("Stopp, warte mal.", said));
        assert!(!is_echo("Nein, lies lieber die Tests vor", said));
        assert!(!is_echo("", said));
        assert!(!is_echo("Hallo", ""));
    }

    #[test]
    fn language_is_detected_once_then_locked() {
        let mut lock = LangLock::new("auto", Lang::De);
        assert_eq!(lock.whisper(), "auto");
        assert_eq!(lock.lang_of("", None), Lang::De);
        // a transcript alone (a partial, an echo) locks nothing
        assert_eq!(lock.lang_of("How far are you?", Some(Lang::En)), Lang::En);
        assert_eq!(lock.whisper(), "auto");
        // the first turn does
        lock.heard(Lang::En);
        assert_eq!(lock.whisper(), "en");
        // a short or mixed one keeps the lock, a clearly German one switches it for the next ones
        assert_eq!(lock.lang_of("Okay", None), Lang::En);
        let de = lock.lang_of("Wie weit bist du mit den Tests?", None);
        assert_eq!(de, Lang::De);
        lock.heard(de);
        assert_eq!(lock.whisper(), "de");
        // a fixed setting stays fixed
        let mut fixed = LangLock::new("de", Lang::En);
        assert_eq!(fixed.whisper(), "de");
        fixed.heard(Lang::En);
        assert_eq!(fixed.whisper(), "de");
    }
}
