import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// The on-device brain where the platform has one – the app and the desktop helper ask here instead of repeating the
/// availability checks.
enum LocalBrain {
    enum Unavailable: Equatable {
        /// before iOS/macOS 27 the tool call can't be forced and routing is unreliable (SPEC §8.1): /live stays
        case system
        /// Apple Intelligence is off, not ready, or doesn't speak German and English
        case model
    }

    /// nil = the local model can run (iOS/macOS 27 with Apple Intelligence, German and English)
    static var unavailable: Unavailable? {
        #if canImport(FoundationModels)
        if #available(iOS 27.0, macOS 27.0, *) { return AppleBrain.isAvailable ? nil : .model }
        #endif
        return .system
    }

    static var isAvailable: Bool { unavailable == nil }

    static func make() -> (any VoiceBrain)? {
        #if canImport(FoundationModels)
        if #available(iOS 27.0, macOS 27.0, *), AppleBrain.isAvailable { return AppleBrain() }
        #endif
        return nil
    }
}

#if canImport(FoundationModels)

/// SPEC §8 with Apple's Foundation Models: one `LanguageModelSession` per utterance with the eight tools of §8.3.
///
/// - One tool per utterance: a tool call ends the model's turn (`ToolDesk.Finished`). After sending, answering or
///   stopping, the filler has already acknowledged it, so Hollr says a fixed sentence or nothing; after a look-up
///   a second, tool-less session puts the result into words. Without this the second pass costs about a second, and
///   with iOS/macOS 27's required tool calling the model would never stop calling tools.
/// - From iOS/macOS 27 a tool call is required: the on-device model otherwise says "I'll pass it on" without doing it
///   (eval: German tasks and question answers mostly missed). A status question goes through `get_status`.
/// - The session for the next call is built and prewarmed after each call, so instructions and tool schemas are
///   processed before the user speaks again – not during a call, where it would compete for the model. The session
///   state, history and utterance go into the prompt.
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
    /// for putting a look-up into words
    private var spareWords: [BrainLanguage: LanguageModelSession] = [:]
    private var spareTurn: LanguageModelSession?
    private let greedy = GenerationOptions(samplingMode: .greedy)

    /// Loads the model and processes the fixed instructions for `language`; call when the conversation starts.
    func prewarm(language: BrainLanguage) {
        if spareTalk[language] == nil { spareTalk[language] = Self.talkSession(language) }
        if spareWords[language] == nil { spareWords[language] = Self.wordsSession(language) }
        if spareTurn == nil { spareTurn = Self.turnSession() }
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
        defer { if spareTalk[language] == nil { spareTalk[language] = Self.talkSession(language) } }
        await desk.begin(tools: tools, language: language, ask: context.ask, confirming: confirming?.picks)
        let prompt = BrainText.prompt(utterance: utterance, context: context, memory: memory, language: language,
                                      awaitingConfirmation: confirming?.sentence)
        var options = greedy
        if #available(iOS 27.0, macOS 27.0, *) {
            options = GenerationOptions(samplingMode: .greedy, toolCallingMode: .required)
        }
        var answer = ""
        do {
            answer = try await session.respond(to: prompt, options: options).content
        } catch let error as LanguageModelSession.ToolCallError where error.underlyingError is ToolDesk.Finished {
            // a tool ended the turn, the desk knows how
        }
        if let held = await desk.held {
            let sentence = BrainText.confirmation(held, ask: context.ask, language: language)
            pending = Pending(ask: context.ask, picks: held, sentence: sentence)
            return sentence
        }
        switch await desk.ending {
        case let .say(sentence):
            return sentence
        case let .phrase(result):
            let words = spareWords.removeValue(forKey: language) ?? Self.wordsSession(language)
            defer { if spareWords[language] == nil { spareWords[language] = Self.wordsSession(language) } }
            let reply = try await words.respond(
                to: BrainText.phrasePrompt(prompt, result: result, language: language), options: greedy)
            return BrainText.spoken(reply.content, maxSentences: 2)
        case nil:
            // longer readings go through the "details" rule and summarize (SPEC §4, §8.4)
            return BrainText.spoken(answer, maxSentences: 2)
        }
    }

    func isTurnComplete(_ text: String, language: BrainLanguage) async -> Bool {
        let session = spareTurn ?? Self.turnSession()
        spareTurn = nil
        defer { if spareTurn == nil { spareTurn = Self.turnSession() } }
        let options = greedy
        return await BrainDeadline.run(Self.turnDeadline, fallback: false) {
            let answer = try? await session.respond(to: text, generating: Bool.self, includeSchemaInPrompt: false, options: options)
            return answer?.content ?? false
        }
    }

    func narrate(_ step: BrainStep, language: BrainLanguage) async -> String? {
        guard let template = step.template(language) else { return nil }
        let instructions = language == .de
            ? "Du sagst in einem kurzen deutschen Satz, was der Programmier-Agent omp gerade tut, etwa „Er liest gerade die Seitenleiste.“ Er = omp. Nur dieser eine Satz, keine Pfade, kein Markdown."
            : "You say in one short English sentence what the coding agent omp is doing right now, like \"It's reading the sidebar.\" It = omp. Only that one sentence, no paths, no Markdown."
        var facts: [String] = []
        if let phase = step.phase, !phase.isEmpty { facts.append("Phase: " + phase) }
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

    private static func wordsSession(_ language: BrainLanguage) -> LanguageModelSession {
        let session = LanguageModelSession(instructions: BrainText.rules(language))
        session.prewarm()
        return session
    }

    /// One instruction for both languages: the model judged German utterances better with English examples.
    private static func turnSession() -> LanguageModelSession {
        let session = LanguageModelSession(instructions: """
            Decide whether the speaker has finished the utterance. false = it stops mid-sentence and something is \
            missing (ends on and, or, with, for, the, um, äh, und, mit, die …). true = a complete request or question, \
            even when it ends on "please"/"bitte".
            Examples: "Bau die Liste mit" → false. "Mach das bitte" → true. "Ähm" → false. "Run the tests and" → false. \
            "Run the tests please" → true.
            """)
        session.prewarm()
        return session
    }
}

// MARK: - Tools (SPEC §8.3)

/// Where the tools of one session meet the conversation: the session is built ahead, the conversation's
/// `BrainTools`, the language and the open question arrive with the utterance. Every tool ends the model's turn.
@available(iOS 26.0, macOS 26.0, *)
actor ToolDesk {
    /// Thrown by every tool: one tool per utterance, the desk decides what Hollr says.
    struct Finished: Error {}

    enum Ending: Sendable {
        /// a fixed sentence (empty = nothing, the filler said it)
        case say(String)
        /// a look-up result the model puts into words
        case phrase(String)
    }

    private var tools: BrainTools?
    private(set) var language = BrainLanguage.de
    private var ask: [BrainQuestion] = []
    /// answers read back last turn: the model repeating them is the yes
    private var confirming: [BrainPick]?
    /// answers to several questions that wait for a yes instead of going out
    private(set) var held: [BrainPick]?
    private(set) var ending: Ending?

    func begin(tools: BrainTools, language: BrainLanguage, ask: [BrainQuestion], confirming: [BrainPick]?) {
        self.tools = tools
        self.language = language
        self.ask = ask
        self.confirming = confirming
    }

    /// A tool that changes something; Hollr then says `closing`.
    func act(closing: String, _ body: @Sendable (BrainTools) async throws -> Void) async throws -> String {
        if let tools {
            do {
                try await body(tools)
                ending = .say(closing)
            } catch {
                ending = .say(failure(error))
            }
        }
        throw Finished()
    }

    /// A tool whose text the model then says in its own words.
    func look(_ body: @Sendable (BrainTools) async throws -> String) async throws -> String {
        if let tools {
            do {
                ending = .phrase(try await body(tools))
            } catch {
                ending = .say(failure(error))
            }
        }
        throw Finished()
    }

    /// A tool whose text Hollr reads as it is – the whole answer the user asked for, not two sentences of it.
    func recite(_ body: @Sendable (BrainTools) async throws -> String) async throws -> String {
        if let tools {
            do {
                ending = .say(try await body(tools))
            } catch {
                ending = .say(failure(error))
            }
        }
        throw Finished()
    }

    func answer(_ picks: [BrainPick]) async throws -> String {
        guard !ask.isEmpty else {
            ending = .say(Phrase.noOpenQuestion.text(language))
            throw Finished()
        }
        let valid = picks.map { pick -> BrainPick in
            // the model often says the option in words, as text instead of or next to the number
            guard let text = pick.text, ask.indices.contains(pick.question),
                  let option = BrainText.option(for: text, in: ask[pick.question]),
                  pick.option == nil || pick.option == option else { return pick }
            return BrainPick(question: pick.question, option: option)
        }.filter { pick in
            ask.indices.contains(pick.question)
                && (pick.option.map { ask[pick.question].options.indices.contains($0) } ?? !(pick.text ?? "").isEmpty)
        }
        guard !valid.isEmpty else {
            ending = .say(Phrase.whichOption.text(language))
            throw Finished()
        }
        if ask.count > 1, valid != confirming {
            held = valid
            throw Finished()
        }
        // the "ack_answer" filler already said okay
        return try await act(closing: "") { try await $0.answerQuestion(valid) }
    }

    private func failure(_ error: Error) -> String {
        Phrase.failed.text(language, error.localizedDescription)
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct SendToAgentTool: Tool {
    let desk: ToolDesk
    let name = "send_to_agent"
    let description = """
        Pass a task or correction on to omp – anything that should change the code (e.g. "Bau …", "Schreib Tests", \
        "Nimm lieber …", "Add …"). Saying that you pass it on does nothing; only this tool reaches omp.
        """

    @Generable struct Arguments {
        @Guide(description: "the user's words, smoothed at most")
        var text: String
    }

    func call(arguments: Arguments) async throws -> String {
        let text = arguments.text
        // the "ack_task" filler already said it goes to omp
        return try await desk.act(closing: "") { try await $0.sendToAgent(text) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct AnswerQuestionTool: Tool {
    let desk: ToolDesk
    let name = "answer_question"
    let description = """
        Send the user's answer to omp's open question (e.g. "die zweite", "wie empfohlen", "the third one"). \
        Questions and options count from 1. Only this tool reaches omp.
        """

    @Generable struct Pick {
        @Guide(description: "number of the question, from 1")
        var question: Int
        @Guide(description: "number of the chosen option, from 1 (2 for \"die zweite\" or \"the second\"); leave out for an own answer")
        var option: Int?
        @Guide(description: "the user's own answer when no option fits")
        var text: String?
    }

    @Generable struct Arguments {
        var picks: [Pick]
    }

    func call(arguments: Arguments) async throws -> String {
        // the model counts from 1 like the spoken options, BrainPick from 0 like the server
        try await desk.answer(arguments.picks.map { BrainPick(question: $0.question - 1, option: $0.option.map { $0 - 1 }, text: $0.text) })
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct InterruptAgentTool: Tool {
    let desk: ToolDesk
    let name = "interrupt_agent"
    let description = "Stop omp's running work when the user tells omp to stop or cancel (e.g. \"Brich ab\", \"Tell it to stop\")."

    @Generable struct Arguments {}

    func call(arguments: Arguments) async throws -> String {
        let closing = Phrase.stoppedOmp.text(await desk.language)
        return try await desk.act(closing: closing) { try await $0.interruptAgent() }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct GetStatusTool: Tool {
    let desk: ToolDesk
    let name = "get_status"
    let description = "The current session's state, for questions like \"Wie weit bist du?\" or \"What are you doing?\"."

    @Generable struct Arguments {}

    func call(arguments: Arguments) async throws -> String {
        try await desk.look { await $0.status() }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct ReadAnswerTool: Tool {
    let desk: ToolDesk
    let name = "read_answer"
    let description = "omp's last answer, for questions about what omp said or found."

    @Generable struct Arguments {
        @Guide(description: "true for the whole answer, false for a shortened one")
        var full: Bool
    }

    func call(arguments: Arguments) async throws -> String {
        let full = arguments.full
        // the whole answer was asked for: read as it is, not put into two sentences
        if full { return try await desk.recite { await $0.readAnswer(full: true) } }
        return try await desk.look { await $0.readAnswer(full: false) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct SwitchSessionTool: Tool {
    let desk: ToolDesk
    let name = "switch_session"
    let description = "Switch to another session by its name (e.g. \"Wechsel zu …\", \"Switch to …\")."

    @Generable struct Arguments {
        @Guide(description: "the session's name as the user said it")
        var name: String
    }

    func call(arguments: Arguments) async throws -> String {
        let name = arguments.name
        return try await desk.look { try await $0.switchSession(name) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct NewChatTool: Tool {
    let desk: ToolDesk
    let name = "new_chat"
    let description = "Start a new chat with omp, optionally with a first task (e.g. \"Neuer Chat: …\")."

    @Generable struct Arguments {
        @Guide(description: "the first task in the user's words, if they gave one")
        var prompt: String?
    }

    func call(arguments: Arguments) async throws -> String {
        let trimmed = arguments.prompt?.trimmingCharacters(in: .whitespacesAndNewlines)
        let prompt = trimmed?.isEmpty == false ? trimmed : nil
        return try await desk.look { try await $0.newChat(prompt: prompt) }
    }
}

@available(iOS 26.0, macOS 26.0, *)
struct SessionStatusTool: Tool {
    let desk: ToolDesk
    let name = "session_status"
    let description = """
        Look up how another session is doing, without switching (e.g. "Wie steht's beim Login-Fix?"). Call it \
        whenever the user asks about another session: the session list only has title and status.
        """

    @Generable struct Arguments {
        @Guide(description: "the session's name as the user said it")
        var name: String
    }

    func call(arguments: Arguments) async throws -> String {
        let name = arguments.name
        return try await desk.look { await $0.sessionStatus(name) }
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
