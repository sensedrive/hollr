import Foundation

/// SPEC §5: the short sentences Hollr says without the model – the acknowledgement right after the user stopped
/// talking (it covers the model's thinking), "still working", goodbye. Rendered ahead when a conversation starts.
/// Sentences and question words are docs/live-local/fixtures/fillers.json – FillersTests keeps them equal.
enum Fillers {
    enum Group: String, CaseIterable, Sendable {
        case ackTask = "ack_task"
        case ackQuestion = "ack_question"
        case ackAnswer = "ack_answer"
        case stillWorking = "still_working"
        case goodbye
        case autoEnd = "auto_end"
        case didntCatch = "didnt_catch"

        /// the acknowledgements – the only ones "Füllsätze aus" drops
        var isAck: Bool { [.ackTask, .ackQuestion, .ackAnswer].contains(self) }
    }

    static let sentences: [Group: [VoiceLanguage: [String]]] = [
        .ackTask: [
            .de: ["Okay, gebe ich weiter.", "Alles klar, mach ich.", "Gut, ich sag's ihm.", "Okay, ich kümmere mich drum."],
            .en: ["Okay, passing it on.", "Got it, on it.", "Alright, I'll tell it.", "Okay, I'm on it."],
        ],
        .ackQuestion: [
            .de: ["Moment, ich schau mal nach.", "Ich schau kurz nach.", "Gute Frage, Moment.", "Lass mich nachsehen."],
            .en: ["One moment, let me check.", "Let me take a look.", "Good question, one sec.", "Let me see."],
        ],
        .ackAnswer: [
            .de: ["Okay.", "Alles klar.", "Verstanden."],
            .en: ["Okay.", "Got it.", "Understood."],
        ],
        .stillWorking: [
            .de: ["Dauert noch etwas.", "Er ist noch dran.", "Ist noch in Arbeit."],
            .en: ["Still working on it.", "This takes a bit longer.", "Still at it."],
        ],
        .goodbye: [
            .de: ["Alles klar, bis später.", "Okay, ich leg auf."],
            .en: ["Alright, talk later.", "Okay, hanging up."],
        ],
        .autoEnd: [
            .de: ["Ich beende das Gespräch, es ist eine Weile ruhig."],
            .en: ["I'll end the call, it's been quiet for a while."],
        ],
        .didntCatch: [
            .de: ["Das hab ich nicht verstanden.", "Sag das bitte noch mal."],
            .en: ["I didn't catch that.", "Say that again, please."],
        ],
    ]

    static let questionWords: [VoiceLanguage: [String]] = [
        .de: ["wie", "was", "wo", "wann", "warum", "wieso", "weshalb", "welche", "welcher", "welches", "wer", "wieviel", "wie viel",
              "kannst", "hast", "ist", "sind", "gibt", "läuft"],
        .en: ["how", "what", "where", "when", "why", "which", "who", "can", "did", "is", "are", "does", "do"],
    ]

    /// The acknowledgement for an utterance that goes to the model: an answer while omp asks, a look-up for a
    /// question, else passing a task on.
    static func group(for utterance: String, language: VoiceLanguage, pendingAsk: Bool) -> Group {
        if pendingAsk { return .ackAnswer }
        if utterance.trimmingCharacters(in: .whitespacesAndNewlines).hasSuffix("?") { return .ackQuestion }
        let text = FastIntent.normalized(utterance)
        let asks = questionWords[language]?.contains { text == $0 || text.hasPrefix($0 + " ") } == true
        return asks ? .ackQuestion : .ackTask
    }

    /// Picks variants at random, never the same one twice in a row per group and language.
    struct Picker {
        private var last: [String: Int] = [:]
        private var random: () -> Double

        /// `random` in 0..<1 (tests make it predictable)
        init(random: @escaping () -> Double = { Double.random(in: 0..<1) }) {
            self.random = random
        }

        /// index into `sentences[group][language]`
        mutating func pick(_ group: Group, _ language: VoiceLanguage) -> Int {
            let count = sentences[group]?[language]?.count ?? 0
            guard count > 1 else { return 0 }
            let key = group.rawValue + language.rawValue
            let index: Int
            if let previous = last[key] {
                // one of the others: the previous one is left out of the draw
                let drawn = min(Int(random() * Double(count - 1)), count - 2)
                index = drawn >= previous ? drawn + 1 : drawn
            } else {
                index = min(Int(random() * Double(count)), count - 1)
            }
            last[key] = index
            return index
        }
    }
}
