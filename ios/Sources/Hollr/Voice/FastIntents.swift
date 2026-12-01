import Foundation

/// SPEC §4: what an utterance means without the model – checked first, a hit has a fixed action and no filler.
/// The word lists are docs/live-local/fixtures/fast-intents.json (`rules`) – FastIntentsTests keeps them equal.
enum FastIntent: String, CaseIterable, Sendable {
    /// stop Hollr's own output, nothing to omp
    case stop
    /// stop the output and omp (`keys esc`)
    case stopAgent = "stop_agent"
    case endCall = "end_call"
    case mute
    /// read omp's last answer in full
    case details
    /// "okay", "danke", "alles klar": nothing to answer – no filler, no model (with omp asking, the model decides)
    case backchannel

    struct Words: Equatable {
        var exact: Set<String> = []
        var prefix: [String] = []
    }

    /// Above this many words someone keeps talking: never stop/end_call/mute/backchannel.
    static let maxWordsForShortIntents = 6
    /// first match wins
    static let order: [FastIntent] = [.stopAgent, .endCall, .mute, .details, .stop, .backchannel]

    static let rules: [VoiceLanguage: [FastIntent: Words]] = [
        .de: [
            .stopAgent: Words(prefix: ["stopp hör auf", "stop hör auf", "hör auf damit", "brich ab", "abbrechen", "stopp alles",
                                       "stopp abbrechen"]),
            .stop: Words(exact: ["stopp", "stop", "halt", "warte", "moment", "ruhe", "pst", "sei still", "warte mal", "stopp bitte"]),
            .endCall: Words(exact: ["ende", "danke das wars", "danke das war's", "das wars", "das war's", "tschüss", "auflegen",
                                    "gespräch beenden", "danke tschüss"]),
            .mute: Words(exact: ["stumm", "mikro aus", "mikrofon aus", "stummschalten"]),
            .details: Words(exact: ["lies vor", "details", "lies alles vor", "mehr details", "lies die antwort vor", "ganz vorlesen"]),
            .backchannel: Words(exact: ["okay", "ok", "ja", "jep", "genau", "danke", "danke schön", "dankeschön", "vielen dank", "gut",
                                        "sehr gut", "super", "prima", "alles klar", "cool", "perfekt", "schön", "mhm", "aha", "ah",
                                        "oh", "ach so", "verstehe", "verstanden"]),
        ],
        .en: [
            .stopAgent: Words(prefix: ["stop cancel", "cancel that", "abort", "stop everything", "stop the agent"]),
            .stop: Words(exact: ["stop", "wait", "hold on", "quiet", "shush", "be quiet"]),
            .endCall: Words(exact: ["end", "thanks thats it", "thanks that's it", "thats all", "that's all", "bye", "goodbye",
                                    "hang up", "end call"]),
            .mute: Words(exact: ["mute", "mic off", "mute mic"]),
            .details: Words(exact: ["read it", "details", "read it all", "more details", "read the answer"]),
            .backchannel: Words(exact: ["okay", "ok", "yes", "yeah", "yep", "thanks", "thank you", "great", "good", "nice", "cool",
                                        "perfect", "alright", "all right", "got it", "mhm", "uh huh", "oh", "ah", "i see",
                                        "understood"]),
        ],
    ]

    /// The fast rule `utterance` hits, nil = it goes to the model. The utterance's language is asked first, then the
    /// other one: people say "Stop" or "Okay, bye" in either.
    static func classify(_ utterance: String, language: VoiceLanguage) -> FastIntent? {
        let text = normalized(utterance)
        guard !text.isEmpty else { return nil }
        let long = text.split(separator: " ").count > maxWordsForShortIntents
        let languages = [language] + VoiceLanguage.allCases.filter { $0 != language }
        for intent in order where !(long && [.stop, .endCall, .mute, .backchannel].contains(intent)) {
            for lang in languages {
                guard let words = rules[lang]?[intent] else { continue }
                if words.exact.contains(text) || words.prefix.contains(where: { text == $0 || text.hasPrefix($0 + " ") }) {
                    return intent
                }
            }
        }
        return nil
    }

    /// lower case, punctuation removed (apostrophes stay, typographic ones become '), single spaces
    static func normalized(_ text: String) -> String {
        BrainText.normalized(text.replacingOccurrences(of: "’", with: "'"))
    }
}
