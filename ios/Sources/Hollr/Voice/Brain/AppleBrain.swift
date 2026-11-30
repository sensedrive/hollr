import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// The on-device brain where the platform has one – the app and the desktop helper ask here instead of repeating the
/// availability checks.
enum LocalBrain {
    /// iOS/macOS 26 with Apple Intelligence on and German and English supported (SPEC §8.1)
    static var isAvailable: Bool {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *) { return AppleBrain.isAvailable }
        #endif
        return false
    }

    static func make() -> (any VoiceBrain)? {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *), AppleBrain.isAvailable { return AppleBrain() }
        #endif
        return nil
    }
}

#if canImport(FoundationModels)

/// SPEC §8 with Apple's Foundation Models: one `LanguageModelSession` per utterance with the eight tools of §8.3.
/// The session for the next call is built and prewarmed ahead, so instructions and tool schemas are processed
/// before the user stops talking; the session state, history and utterance go into the prompt.
@available(iOS 26.0, macOS 26.0, *)
actor AppleBrain: VoiceBrain {
    static var isAvailable: Bool {
        let model = SystemLanguageModel.default
        return model.availability == .available
            && BrainLanguage.allCases.allSatisfy { model.supportsLocale(Locale(identifier: $0.rawValue)) }
    }

    /// SPEC §3
    static let turnDeadline: Duration = .milliseconds(400)
    /// SPEC §6.1
    static let narrateDeadline: Duration = .seconds(1)
    /// what summarize reads of an answer – the model's whole context is 4096 tokens
    static let summarizeInputLimit = 6000

    /// Answers to several questions, read back and waiting for a yes (SPEC §8.4).
    private struct Pending {
        let ask: [BrainQuestion]
        let picks: [BrainPick]
        let sentence: String
    }

    private var pending: Pending?
    private var spareTalk: [BrainLanguage: (LanguageModelSession, ToolDesk)] = [:]
    private var spareTurn: [BrainLanguage: LanguageModelSession] = [:]
    private let greedy = GenerationOptions(samplingMode: .greedy)

    /// Loads the model and processes the fixed instructions for `language`; call when the conversation starts.
    func prewarm(language: BrainLanguage) {
        if spareTalk[language] == nil { spareTalk[language] = Self.talkSession(language) }
        if spareTurn[language] == nil { spareTurn[language] = Self.turnSession(language) }
    }

    // MARK: VoiceBrain

    func respond(to utterance: String, language: BrainLanguage, context: BrainContext,
                 memory: [BrainTurn], tools: BrainTools) async throws -> String {
        if let held = pending, held.ask != context.ask { pending = nil }
        let confirming = pending
        pending = nil
        if let confirming, BrainText.isAffirmative(utterance) {
            // the "ack_answer" filler already said okay
            try await tools.answerQuestion(confirming.picks)
            return ""
        }

        let (session, desk) = spareTalk.removeValue(forKey: language) ?? Self.talkSession(language)
        spareTalk[language] = Self.talkSession(language)
        await desk.begin(tools: tools, language: language, ask: context.ask, confirming: confirming?.picks)
        let prompt = BrainText.prompt(utterance: utterance, context: context, memory: memory, language: language,
                                      awaitingConfirmation: confirming?.sentence)
        let answer = try await session.respond(to: prompt, options: greedy).content
        if let held = await desk.held {
            let sentence = BrainText.confirmation(held, ask: context.ask, language: language)
            pending = Pending(ask: context.ask, picks: held, sentence: sentence)
            return sentence
        }
        // longer readings go through the "details" rule and summarize (SPEC §4, §8.4)
        return BrainText.spoken(answer, maxSentences: 2)
    }

    func isTurnComplete(_ text: String, language: BrainLanguage) async -> Bool {
        let session = spareTurn.removeValue(forKey: language) ?? Self.turnSession(language)
        spareTurn[language] = Self.turnSession(language)
        let options = greedy
        return await BrainDeadline.run(Self.turnDeadline, fallback: false) {
            (try? await session.respond(to: text, generating: Bool.self, options: options).content) ?? false
        }
    }

    func narrate(_ step: BrainStep, language: BrainLanguage) async -> String? {
        guard let template = step.template(language) else { return nil }
        let instructions = language == .de
            ? "Du sagst in einem kurzen deutschen Satz, was der Programmier-Agent omp gerade tut, etwa „Er liest gerade die Seitenleiste.“ Er = omp. Nur dieser eine Satz, keine Pfade, kein Markdown."
            : "You say in one short English sentence what the coding agent omp is doing right now, like \"It's reading the sidebar.\" It = omp. Only that one sentence, no paths, no Markdown."
        var facts: [String] = []
        if let phase = step.phase, !phase.isEmpty { facts.append((language == .de ? "Phase: " : "Phase: ") + phase) }
        if let intent = step.intent, !intent.isEmpty { facts.append((language == .de ? "Gerade: " : "Now: ") + intent) }
        let prompt = facts.joined(separator: "\n")
        let options = greedy
        let said = await BrainDeadline.run(Self.narrateDeadline, fallback: nil as String?) {
            let session = LanguageModelSession(instructions: instructions)
            return try? await session.respond(to: prompt, options: options).content
        }
        let sentence = said.map { BrainText.spoken($0, maxSentences: 1) } ?? ""
        return sentence.isEmpty ? template : sentence
    }

    func summarize(_ answer: String, length: SummaryLength, language: BrainLanguage) async throws -> String {
        let sentences = length == .short ? (language == .de ? "1 bis 3" : "1 to 3") : (language == .de ? "4 bis 6" : "4 to 6")
        let instructions = language == .de
            ? "Fasse die Antwort des Programmier-Agenten omp zum Vorlesen auf Deutsch zusammen: \(sentences) kurze Sätze gesprochene Sprache. Keine Listen, kein Markdown, keine Pfade, keinen Code buchstabieren. Nur die Zusammenfassung."
            : "Summarise the coding agent omp's answer in English for reading aloud: \(sentences) short spoken sentences. No lists, no Markdown, never spell out paths or code. Only the summary."
        // a coding answer is content to transform, not a request – the default guardrails refuse some of it
        let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)
        let session = LanguageModelSession(model: model, instructions: instructions)
        let input = answer.count > Self.summarizeInputLimit ? String(answer.prefix(Self.summarizeInputLimit)) + "…" : answer
        let summary = try await session.respond(to: input, options: greedy).content
        return BrainText.spoken(summary, maxSentences: length == .short ? 3 : 6)
    }

    // MARK: Sessions

    private static func talkSession(_ language: BrainLanguage) -> (LanguageModelSession, ToolDesk) {
        let desk = ToolDesk()
        let tools: [any Tool] = [
            SendToAgentTool(desk: desk), AnswerQuestionTool(desk: desk), InterruptAgentTool(desk: desk),
            GetStatusTool(desk: desk), ReadAnswerTool(desk: desk), SwitchSessionTool(desk: desk),
            NewChatTool(desk: desk), SessionStatusTool(desk: desk),
        ]
        let session = LanguageModelSession(tools: tools, instructions: BrainText.rules(language))
        session.prewarm()
        return (session, desk)
    }

    private static func turnSession(_ language: BrainLanguage) -> LanguageModelSession {
        let instructions = language == .de
            ? "Du bekommst den erkannten Text einer gesprochenen Äußerung an einen Programmier-Assistenten. Entscheide, ob der Sprecher fertig ist (true) oder mitten im Gedanken abbricht und gleich weiterredet (false). Ein vollständiger Auftrag, eine Frage oder eine kurze Antwort ist fertig; endet der Text auf ein Füllwort oder ein Bindewort, ist er nicht fertig."
            : "You get the recognised text of a spoken utterance to a coding assistant. Decide whether the speaker is done (true) or broke off mid-thought and is about to continue (false). A complete task, a question or a short answer is done; text ending in a filler or a conjunction is not."
        let session = LanguageModelSession(instructions: instructions)
        session.prewarm()
        return session
    }
}

// MARK: - Tools (SPEC §8.3)

/// Where the tools of one session meet the conversation: the session is built ahead, the conversation's
/// `BrainTools`, the language and the open question arrive with the utterance.
@available(iOS 26.0, macOS 26.0, *)
actor ToolDesk {
    private var tools: BrainTools?
    private(set) var language = BrainLanguage.de
    private(set) var ask: [BrainQuestion] = []
    /// answers read back last turn: the model repeating them is the yes
    private var confirming: [BrainPick]?
    /// answers to several questions that wait for a yes instead of going out
    private(set) var held: [BrainPick]?

    func begin(tools: BrainTools, language: BrainLanguage, ask: [BrainQuestion], confirming: [BrainPick]?) {
        self.tools = tools
        self.language = language
        self.ask = ask
        self.confirming = confirming
    }

    /// Runs a tool against the conversation; failures go back to the model as text so it can tell the user.
    func run(_ body: @Sendable (BrainTools, BrainLanguage) async throws -> String) async -> String {
        guard let tools else { return "" }
        do {
            return try await body(tools, language)
        } catch {
            return (language == .de ? "Fehler: " : "Error: ") + error.localizedDescription
        }
    }

    func answer(_ picks: [BrainPick]) async -> String {
        let de = language == .de
        guard !ask.isEmpty else { return de ? "Es gibt keine offene Rückfrage." : "There is no open question." }
        let valid = picks.filter { pick in
            ask.indices.contains(pick.question)
                && (pick.option.map { ask[pick.question].options.indices.contains($0) } ?? !(pick.text ?? "").isEmpty)
        }
        guard !valid.isEmpty else {
            return de ? "Diese Frage oder Option gibt es nicht – frag kurz nach." : "That question or option does not exist – ask briefly."
        }
        if ask.count > 1, valid != confirming {
            held = valid
            return de ? "Noch nicht gesendet: erst bestätigen lassen." : "Not sent yet: needs a yes first."
        }
        return await run { tools, _ in
            try await tools.answerQuestion(valid)
            return de ? "Antwort gesendet." : "Answer sent."
        }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct SendToAgentTool: Tool {
    let desk: ToolDesk
    let name = "send_to_agent"
    let description = "Pass a task, a correction or anything that should change the code on to omp, in the user's words."

    @Generable struct Arguments {
        @Guide(description: "the user's words, smoothed at most")
        var text: String
    }

    func call(arguments: Arguments) async throws -> String {
        let text = arguments.text
        return await desk.run { tools, language in
            try await tools.sendToAgent(text)
            return language == .de ? "An omp weitergegeben." : "Passed on to omp."
        }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct AnswerQuestionTool: Tool {
    let desk: ToolDesk
    let name = "answer_question"
    let description = "Answer omp's open question with what the user chose. Questions and options count from 1."

    @Generable struct Pick {
        @Guide(description: "number of the question, from 1")
        var question: Int
        @Guide(description: "number of the chosen option, from 1; leave out for an own answer")
        var option: Int?
        @Guide(description: "the user's own answer when no option fits")
        var text: String?
    }

    @Generable struct Arguments {
        var picks: [Pick]
    }

    func call(arguments: Arguments) async throws -> String {
        // the model counts from 1 like the spoken options, BrainPick from 0 like the server
        await desk.answer(arguments.picks.map { BrainPick(question: $0.question - 1, option: $0.option.map { $0 - 1 }, text: $0.text) })
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct InterruptAgentTool: Tool {
    let desk: ToolDesk
    let name = "interrupt_agent"
    let description = "Stop omp's running work when the user tells omp to stop or cancel."

    @Generable struct Arguments {}

    func call(arguments: Arguments) async throws -> String {
        await desk.run { tools, language in
            try await tools.interruptAgent()
            return language == .de ? "omp ist gestoppt." : "omp stopped."
        }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct GetStatusTool: Tool {
    let desk: ToolDesk
    let name = "get_status"
    let description = "The current session's state as text."

    @Generable struct Arguments {}

    func call(arguments: Arguments) async throws -> String {
        await desk.run { tools, _ in await tools.status() }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct ReadAnswerTool: Tool {
    let desk: ToolDesk
    let name = "read_answer"
    let description = "omp's last answer."

    @Generable struct Arguments {
        @Guide(description: "true for the whole answer, false for a shortened one")
        var full: Bool
    }

    func call(arguments: Arguments) async throws -> String {
        let full = arguments.full
        return await desk.run { tools, _ in await tools.readAnswer(full: full) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct SwitchSessionTool: Tool {
    let desk: ToolDesk
    let name = "switch_session"
    let description = "Switch to another session by its name."

    @Generable struct Arguments {
        @Guide(description: "the session's name as the user said it")
        var name: String
    }

    func call(arguments: Arguments) async throws -> String {
        let name = arguments.name
        return await desk.run { tools, _ in try await tools.switchSession(name) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct NewChatTool: Tool {
    let desk: ToolDesk
    let name = "new_chat"
    let description = "Start a new chat with omp, optionally with a first task."

    @Generable struct Arguments {
        @Guide(description: "the first task in the user's words, if they gave one")
        var prompt: String?
    }

    func call(arguments: Arguments) async throws -> String {
        let trimmed = arguments.prompt?.trimmingCharacters(in: .whitespacesAndNewlines)
        let prompt = trimmed?.isEmpty == false ? trimmed : nil
        return await desk.run { tools, _ in try await tools.newChat(prompt: prompt) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct SessionStatusTool: Tool {
    let desk: ToolDesk
    let name = "session_status"
    let description = "Look at another session's state without switching to it."

    @Generable struct Arguments {
        @Guide(description: "the session's name as the user said it")
        var name: String
    }

    func call(arguments: Arguments) async throws -> String {
        let name = arguments.name
        return await desk.run { tools, _ in await tools.sessionStatus(name) }
    }
}

// MARK: - Deadline

/// Returns `fallback` once `limit` passes, whether or not `operation` reacts to cancellation – a task group would
/// wait for it (SPEC §3: the turn check must not hold the conversation).
@available(iOS 26.0, macOS 26.0, *)
enum BrainDeadline {
    static func run<T: Sendable>(_ limit: Duration, fallback: T, _ operation: @escaping @Sendable () async -> T) async -> T {
        let once = Once<T>()
        return await withCheckedContinuation { continuation in
            once.start(continuation)
            let work = Task {
                once.finish(await operation())
            }
            Task {
                try? await Task.sleep(for: limit)
                if once.finish(fallback) { work.cancel() }
            }
        }
    }

    private final class Once<T>: @unchecked Sendable {
        private let lock = NSLock()
        private var continuation: CheckedContinuation<T, Never>?

        func start(_ continuation: CheckedContinuation<T, Never>) {
            lock.withLock { self.continuation = continuation }
        }

        /// true when this value was the first
        @discardableResult
        func finish(_ value: T) -> Bool {
            let waiting = lock.withLock { () -> CheckedContinuation<T, Never>? in
                defer { continuation = nil }
                return continuation
            }
            waiting?.resume(returning: value)
            return waiting != nil
        }
    }
}

#endif
