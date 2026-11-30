import Foundation

/// SPEC §3 step 1: after turnSilenceMs of silence, does the text so far end the turn?
/// The word lists are docs/live-local/fixtures/turn-end.json (`continuation`) – TurnEndTests keeps them equal.
enum TurnEnd: Equatable {
    /// nothing was said – keep listening
    case empty
    case complete
    /// it ends on a word that wants more ("und", "mit", "äh") – the brain decides
    case uncertain

    static let continuation: [VoiceLanguage: Set<String>] = [
        .de: ["und", "oder", "aber", "äh", "ähm", "hm", "also", "dann", "weil", "dass", "wenn", "mit", "für", "von", "zu",
              "der", "die", "das", "den", "dem", "ein", "eine", "einen", "noch", "bitte"],
        .en: ["and", "or", "but", "uh", "um", "so", "then", "because", "that", "if", "with", "for", "of", "to", "the", "a",
              "an", "please"],
    ]

    static func classify(_ text: String, language: VoiceLanguage) -> TurnEnd {
        guard let last = words(text).last else { return .empty }
        return continuation[language]?.contains(last) == true ? .uncertain : .complete
    }

    /// lower-cased words without punctuation ("Option, äh," → ["option", "äh"])
    static func words(_ text: String) -> [String] {
        let separators = CharacterSet.punctuationCharacters.union(.symbols).union(.whitespacesAndNewlines)
        return text.lowercased().components(separatedBy: separators).filter { !$0.isEmpty }
    }
}

extension VoiceLanguage {
    private static let common: [VoiceLanguage: Set<String>] = [
        .de: ["der", "die", "das", "und", "ist", "nicht", "ich", "du", "wir", "ihr", "ein", "eine", "einen", "mit", "auf",
              "für", "von", "zu", "den", "dem", "des", "im", "auch", "wird", "sind", "noch", "bei", "wie", "aber", "oder",
              "kann", "nur", "schon", "jetzt", "dann", "wenn", "dass", "hier", "mal", "bitte", "danke", "habe", "hat",
              "haben", "wurde", "werden", "sich", "aus", "nach", "über", "keine", "kein", "diese", "dieser", "alle", "mehr",
              "sehr", "gibt", "damit", "weil", "doch", "also", "beim", "vom", "zum", "zur"],
        .en: ["the", "and", "is", "are", "not", "you", "we", "it", "this", "that", "with", "for", "of", "to", "in", "on",
              "be", "have", "has", "was", "were", "will", "can", "but", "or", "if", "then", "what", "which", "there", "here",
              "from", "an", "as", "at", "by", "do", "does", "should", "would", "could", "now", "just", "all", "any", "some",
              "its", "they", "these", "those", "into", "about"],
    ]

    /// German or English by common words and umlauts, like the desktop's `detectLanguage` (speechText.ts) –
    /// for engines that don't say which language they heard (Parakeet). `fallback` when the text doesn't tell.
    static func detect(_ text: String, fallback: VoiceLanguage) -> VoiceLanguage {
        let words = TurnEnd.words(text)
        var de = words.filter { common[.de]?.contains($0) == true }.count
        let en = words.filter { common[.en]?.contains($0) == true }.count
        de += 2 * text.lowercased().filter { "äöüß".contains($0) }.count
        // one common word decides only when the other language has none
        if de == en || max(de, en) == 0 || (max(de, en) == 1 && min(de, en) > 0) { return fallback }
        return de > en ? .de : .en
    }
}
