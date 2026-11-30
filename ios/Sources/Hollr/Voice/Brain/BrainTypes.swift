import Foundation

// The local model ("brain") of the voice conversation (docs/live-local/SPEC.md §8, §10.1). Everything in this folder
// depends on Foundation/FoundationModels only: the macOS desktop helper `hollr-voice` compiles the same files.
// The types mirror desktop/src-tauri/src/voice/mod.rs; Codable with camelCase keys (decode Rust's JSON with
// `.convertFromSnakeCase`).

enum BrainLanguage: String, Codable, CaseIterable, Sendable {
    case de, en
}

enum SummaryLength: String, Codable, Sendable {
    /// 1–3 sentences
    case short
    /// 4–6 sentences
    case medium
}

/// One of omp's open questions. Indices are 0-based like the app's AskQuestion and the server; only the model sees
/// them 1-based (as spoken, SPEC §8.4).
struct BrainQuestion: Codable, Equatable, Sendable {
    var question: String
    var options: [String] = []
    /// index of the recommended option
    var recommended: Int?
    /// several options can be picked
    var multi = false
}

/// The answer to one question (SPEC §8.3 `answer_question`), 0-based like the app's AskPick.
struct BrainPick: Codable, Equatable, Sendable {
    var question: Int
    var option: Int?
    /// an own answer instead of (or next to) an option
    var text: String?

    /// The arguments of SPEC §8.3 as the model (and the desktop frontend) sees them: numbers 1-based.
    var toolArguments: [String: Any] {
        var out: [String: Any] = ["question": question + 1]
        if let option { out["option"] = option + 1 }
        if let text, !text.isEmpty { out["text"] = text }
        return out
    }
}

/// One round of the conversation as the user really heard it (SPEC §7.3, §8.2).
struct BrainTurn: Codable, Equatable, Sendable {
    var user: String
    /// what Hollr said and the user heard – cut where a barge-in stopped it
    var hollr: String
}

/// The session state the model sees (SPEC §8.2); text fields already prepared for speech.
struct BrainContext: Codable, Equatable, Sendable {
    var sessionTitle: String
    /// working | blocked | idle | done
    var status: String
    var phase: String?
    var todoDone = 0
    var todoTotal = 0
    /// intent of the running tool call
    var intent: String?
    /// omp's open question(s); empty = none
    var ask: [BrainQuestion] = []
    /// omp's last answer (the brain uses at most `lastAnswerLimit` characters)
    var lastAnswer: String?
    /// other sessions: "title (status)"
    var sessions: [String] = []

    static let lastAnswerLimit = 1500
}

/// A new step while omp works (SPEC §6).
struct BrainStep: Codable, Equatable, Sendable {
    var phase: String?
    var intent: String?

    /// SPEC §6.1: the sentence when there is no model or it takes too long; nil when the step says nothing.
    func template(_ language: BrainLanguage) -> String? {
        if let intent = intent?.trimmingCharacters(in: .whitespacesAndNewlines), !intent.isEmpty {
            switch language {
            case .de: return "Er \(intent)."
            case .en: return "It's \(intent.prefix(1).lowercased() + intent.dropFirst())."
            }
        }
        if let phase = phase?.trimmingCharacters(in: .whitespacesAndNewlines), !phase.isEmpty {
            switch language {
            case .de: return "Jetzt: \(phase)."
            case .en: return "Now: \(phase)."
            }
        }
        return nil
    }
}

/// The model (SPEC §8): what Hollr says, turn ends, progress sentences, summaries.
protocol VoiceBrain: AnyObject {
    static var isAvailable: Bool { get }
    /// What Hollr says (empty = nothing). Tool calls run through `tools` before it returns.
    func respond(to utterance: String, language: BrainLanguage, context: BrainContext,
                 memory: [BrainTurn], tools: BrainTools) async throws -> String
    /// SPEC §3: within 400 ms, false on timeout
    func isTurnComplete(_ text: String, language: BrainLanguage) async -> Bool
    /// one short sentence for a new step (SPEC §6)
    func narrate(_ step: BrainStep, language: BrainLanguage) async -> String?
    func summarize(_ answer: String, length: SummaryLength, language: BrainLanguage) async throws -> String
}

/// The model's tools (SPEC §8.3), run against the session by the conversation. Sendable: the model calls them from
/// its own executor.
protocol BrainTools: AnyObject, Sendable {
    func sendToAgent(_ text: String) async throws
    func answerQuestion(_ picks: [BrainPick]) async throws
    func interruptAgent() async throws
    func status() async -> String
    func readAnswer(full: Bool) async -> String
    func switchSession(_ name: String) async throws -> String
    func newChat(prompt: String?) async throws -> String
    func sessionStatus(_ name: String) async -> String
}
