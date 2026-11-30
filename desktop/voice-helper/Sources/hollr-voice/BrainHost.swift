import Foundation

/// The model side of the protocol (SPEC §8, §10.2): the same brain as the iOS app (Brain/, linked from
/// ios/Sources/Hollr/Voice/Brain), its tool calls turned into `tool` events the app answers with `toolResult`.
/// Each call runs as its own task, so a slow `respond` does not hold up `turnComplete`.
final class BrainHost: @unchecked Sendable {
    /// guards everything below
    private let lock = NSLock()
    /// made on first use; nil inside = no on-device model on this Mac
    private var made: (any VoiceBrain)??
    private var nextTool = 0
    private var waiting: [Int: CheckedContinuation<String, Error>] = [:]

    /// the `req` of `respond`, as Rust's voice::BrainRequest serialises it
    private struct Request: Decodable {
        let utterance: String
        let lang: BrainLanguage
        let context: BrainContext
        let memory: [BrainTurn]
    }

    private struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    func handle(_ msg: [String: Any]) {
        let command = msg["m"] as? String
        if command == "toolResult" { return toolResult(msg) }
        guard let id = msg["id"] as? Int else { return Wire.error("\(command ?? "–"): id required") }
        switch command {
        case "available":
            Wire.reply(id, LocalBrain.isAvailable)
        case "respond":
            guard let req = decode(Request.self, msg["req"]) else { return Wire.fail(id, Failure("respond: bad req")) }
            run(id) { brain in
                try await brain.respond(to: req.utterance, language: req.lang, context: req.context, memory: req.memory,
                                        tools: HelperTools(host: self, request: id))
            }
        case "turnComplete":
            guard let text = msg["text"] as? String, let lang = language(msg) else {
                return Wire.fail(id, Failure("turnComplete: text and lang required"))
            }
            run(id, without: false) { await $0.isTurnComplete(text, language: lang) }
        case "narrate":
            guard let step = decode(BrainStep.self, msg["step"]), let lang = language(msg) else {
                return Wire.fail(id, Failure("narrate: step and lang required"))
            }
            // without a model the app says the template sentence itself (SPEC §6.1)
            run(id, without: nil as String?) { await $0.narrate(step, language: lang) }
        case "summarize":
            guard let answer = msg["answer"] as? String, let lang = language(msg),
                  let length = (msg["len"] as? String).flatMap(SummaryLength.init(rawValue:))
            else { return Wire.fail(id, Failure("summarize: answer, len and lang required")) }
            run(id) { try await $0.summarize(answer, length: length, language: lang) }
        default:
            Wire.error("unknown command \(command ?? "–")")
        }
    }

    /// Loads the model for both languages ahead of the first utterance (the conversation starts the microphone).
    func prewarm() {
        guard #available(macOS 26.0, *), let brain = brain() as? AppleBrain else { return }
        Task {
            for language in BrainLanguage.allCases { await brain.prewarm(language: language) }
        }
    }

    /// One tool call to the app; its `toolResult` resumes it.
    func callTool(request: Int, name: String, args: [String: Any]) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            lock.lock()
            nextTool += 1
            let id = nextTool
            waiting[id] = continuation
            lock.unlock()
            Wire.send(["ev": "tool", "id": id, "req": request, "name": name, "args": args])
        }
    }

    private func toolResult(_ msg: [String: Any]) {
        guard let id = msg["id"] as? Int else { return Wire.error("toolResult: id required") }
        lock.lock()
        let continuation = waiting.removeValue(forKey: id)
        lock.unlock()
        guard let continuation else { return Wire.error("toolResult: no call \(id)") }
        if let error = msg["error"] as? String {
            continuation.resume(throwing: Failure(error))
        } else {
            continuation.resume(returning: msg["result"] as? String ?? "")
        }
    }

    private func brain() -> (any VoiceBrain)? {
        lock.lock()
        defer { lock.unlock() }
        if made == nil { made = .some(LocalBrain.make()) }
        return made!
    }

    /// a call the app must not get without a model: it fails
    private func run<T>(_ id: Int, _ body: @escaping (any VoiceBrain) async throws -> T) {
        guard let brain = brain() else { return Wire.fail(id, Failure("no on-device model on this Mac")) }
        Task {
            do {
                Wire.reply(id, try await body(brain))
            } catch {
                Wire.fail(id, error)
            }
        }
    }

    /// a call with a fixed answer when there is no model
    private func run<T>(_ id: Int, without fallback: T, _ body: @escaping (any VoiceBrain) async -> T) {
        guard let brain = brain() else { return Wire.reply(id, fallback) }
        Task { Wire.reply(id, await body(brain)) }
    }

    private func language(_ msg: [String: Any]) -> BrainLanguage? {
        (msg["lang"] as? String).flatMap(BrainLanguage.init(rawValue:))
    }

    private func decode<T: Decodable>(_ type: T.Type, _ value: Any?) -> T? {
        guard let value, let data = try? JSONSerialization.data(withJSONObject: value) else { return nil }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try? decoder.decode(type, from: data)
    }
}

/// SPEC §8.3: the model's tools as `tool` events to the app, which runs them against the session.
final class HelperTools: BrainTools, @unchecked Sendable {
    private let host: BrainHost
    private let request: Int

    init(host: BrainHost, request: Int) {
        self.host = host
        self.request = request
    }

    private func call(_ name: String, _ args: [String: Any] = [:]) async throws -> String {
        try await host.callTool(request: request, name: name, args: args)
    }

    /// the reading tools cannot fail towards the model: it hears what went wrong instead
    private func read(_ name: String, _ args: [String: Any] = [:]) async -> String {
        do {
            return try await call(name, args)
        } catch {
            return error.localizedDescription
        }
    }

    func sendToAgent(_ text: String) async throws { _ = try await call("send_to_agent", ["text": text]) }
    func answerQuestion(_ picks: [BrainPick]) async throws {
        _ = try await call("answer_question", ["picks": picks.map(\.toolArguments)])
    }
    func interruptAgent() async throws { _ = try await call("interrupt_agent") }
    func status() async -> String { await read("get_status") }
    func readAnswer(full: Bool) async -> String { await read("read_answer", ["full": full]) }
    func switchSession(_ name: String) async throws -> String { try await call("switch_session", ["name": name]) }
    func newChat(prompt: String?) async throws -> String {
        try await call("new_chat", prompt.map { ["prompt": $0] } ?? [:])
    }
    func sessionStatus(_ name: String) async -> String { await read("session_status", ["name": name]) }
}
