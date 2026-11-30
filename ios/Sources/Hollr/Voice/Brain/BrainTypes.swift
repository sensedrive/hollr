import Foundation

// The voice conversation's model ("brain", docs/live-local/SPEC.md §8, §10.1). It runs on the server (`gate brain`,
// ServerBrain); these types are what goes over its channel – Codable with the camelCase keys of SPEC §8.5.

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
    /// omp's last answer, at most `lastAnswerLimit` characters
    var lastAnswer: String?
    /// other sessions: "title (status)"
    var sessions: [String] = []
    /// omp's texts after the last user message, oldest first – silent progress for the model, never read out
    var progress: [String] = []

    static let lastAnswerLimit = 1500
    /// at most this many progress texts, each at most `progressTextLimit` characters
    static let progressCount = 3
    static let progressTextLimit = 300
}

/// What `respond` sends (SPEC §8.5).
struct BrainRequest: Codable, Equatable, Sendable {
    var utterance: String
    var lang: VoiceLanguage
    var context: BrainContext
    var memory: [BrainTurn]
}

/// A new step while omp works (SPEC §6).
struct BrainStep: Codable, Equatable, Sendable {
    var phase: String?
    var intent: String?

    /// SPEC §6.1: the sentence when the model takes too long; nil when the step says nothing.
    func template(_ language: VoiceLanguage) -> String? {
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

/// The model (SPEC §8): what Hollr says, progress sentences, summaries.
@MainActor
protocol VoiceBrain: AnyObject {
    /// The conversation is bound to `paneId` ("serverUUID|pane"): the model is reached through that session's server.
    /// Returns once it is ready; throws `BrainUnavailable` when the server can't run it (SPEC §8.1: /live then).
    func open(_ paneId: String) async throws
    /// The conversation ended.
    func close()
    /// What Hollr says (empty = nothing). Tool calls run through `tools` before it returns.
    func respond(to utterance: String, language: VoiceLanguage, context: BrainContext,
                 memory: [BrainTurn], tools: BrainTools) async throws -> String
    /// one short sentence for a new step (SPEC §6); nil = the template
    func narrate(_ step: BrainStep, language: VoiceLanguage) async -> String?
    func summarize(_ answer: String, length: SummaryLength, language: VoiceLanguage) async throws -> String
}

/// The model's tools (SPEC §8.3), run against the session by the conversation.
@MainActor
protocol BrainTools: AnyObject {
    func sendToAgent(_ text: String) async throws
    func answerQuestion(_ picks: [BrainPick]) async throws
    func interruptAgent() async throws
    func status() async -> String
    func readAnswer(full: Bool) async -> String
    func switchSession(_ name: String) async throws -> String
    func newChat(prompt: String?) async throws -> String
    func sessionStatus(_ name: String) async -> String
}
