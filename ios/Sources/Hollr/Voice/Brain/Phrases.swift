import Foundation

/// The fixed sentences Hollr says besides the fillers (those are Fillers.sentences) – one table for the conversation
/// and the model's tools, in the utterance's language. `%@` takes the arguments in order.
enum Phrase: CaseIterable, Sendable {
    case stoppedOmp
    /// %@ = what went wrong
    case failed
    case noAnswerYet
    case ompDone
    case noOpenQuestion
    case whichOption
    /// %@ = the open questions' numbers
    case questionsOpen
    /// %@ = a session's title, quoted
    case alreadyThere
    case switched
    case noSuchSession
    case closed
    case newChat
    case newChatWithTask
    /// %@ = the titles
    case several
    /// a title in the language's quotes
    case quoted

    static let table: [Phrase: [BrainLanguage: String]] = [
        .stoppedOmp: [.de: "Ich habe omp gestoppt.", .en: "I stopped omp."],
        .failed: [.de: "Das hat nicht geklappt: %@", .en: "That didn't work: %@"],
        .noAnswerYet: [.de: "omp hat noch nichts geantwortet.", .en: "omp hasn't answered yet."],
        .ompDone: [.de: "omp ist fertig.", .en: "omp is done."],
        .noOpenQuestion: [.de: "Es gibt gerade keine offene Rückfrage.", .en: "There is no open question right now."],
        .whichOption: [.de: "Welche Option meinst du?", .en: "Which option do you mean?"],
        .questionsOpen: [.de: "Frage %@ ist noch offen.", .en: "Question %@ is still open."],
        .alreadyThere: [.de: "Du bist schon bei %@.", .en: "You're already in %@."],
        .switched: [.de: "Gewechselt zu %@.", .en: "Switched to %@."],
        .noSuchSession: [.de: "Keine Sitzung heißt %@.", .en: "No session is called %@."],
        .closed: [.de: "%@ ist geschlossen.", .en: "%@ is closed."],
        .newChat: [.de: "Neuer Chat ist offen.", .en: "A new chat is open."],
        .newChatWithTask: [.de: "Neuer Chat ist offen, omp hat den Auftrag.", .en: "A new chat is open and omp has the task."],
        .several: [.de: "Mehrere passen: %@. Welche meinst du?", .en: "Several match: %@. Which one?"],
        .quoted: [.de: "„%@“", .en: "\"%@\""],
    ]

    func text(_ language: BrainLanguage, _ arguments: String...) -> String {
        text(language, arguments)
    }

    func text(_ language: BrainLanguage, _ arguments: [String]) -> String {
        let template = Self.table[self]?[language] ?? ""
        return arguments.isEmpty ? template : String(format: template, arguments: arguments.map { $0 as CVarArg })
    }
}
