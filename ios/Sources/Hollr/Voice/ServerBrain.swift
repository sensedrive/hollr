import Foundation

/// One open `gate brain` channel (SPEC §8.5): the server's lines as they arrive, ours as they are written.
protocol BrainLink: AnyObject {
    /// the server's lines without the newline; ends (or throws) when the channel closes
    var lines: AsyncThrowingStream<Data, Error> { get }
    /// one JSON line – the newline is added
    func send(_ line: Data)
    func close()
}

/// The server can't run the model (SPEC §8.1): the conversation gives way to /live.
struct BrainUnavailable: LocalizedError, Equatable {
    /// the server's code: not_allowed (its Hollr predates `brain`), no_omp, not_logged_in, no_model – or a message
    let code: String
    var model: String?

    var tooOld: Bool { code == "not_allowed" }

    var errorDescription: String? {
        switch code {
        case "not_allowed": String(localized: "Hollr auf dem Server ist zu alt – unter Server › Werkzeuge aktualisieren.")
        case "no_omp": String(localized: "Auf dem Server ist kein omp installiert.")
        case "not_logged_in": String(localized: "omp ist auf dem Server nicht angemeldet.")
        case "no_model": String(localized: "Das Sprachmodell \(model ?? "") ist auf dem Server nicht verfügbar.")
        default: String(localized: "Das Sprachmodell auf dem Server ist nicht erreichbar: \(code)")
        }
    }
}

/// A call that didn't get its answer.
enum BrainFailure: LocalizedError, Equatable {
    /// over its time limit (SPEC §8.5)
    case timeout
    /// the channel closed under it
    case dropped
    /// the server's error for this call
    case server(String)
    case unknownTool(String)

    var errorDescription: String? {
        switch self {
        case .timeout: String(localized: "Das Sprachmodell hat nicht rechtzeitig geantwortet.")
        case .dropped: String(localized: "Die Verbindung zum Sprachmodell ist abgerissen.")
        case let .server(message): message
        case let .unknownTool(name): "unknown tool \(name)"
        }
    }
}

/// SPEC §8.5: the model runs on the server of the bound session (`gate brain`, Claude Haiku with omp's credentials
/// there). This side sends the requests, runs the tools the model calls against the conversation and sends their
/// results back.
///
/// - One channel per conversation, opened when it binds – the server needs about 2 s until it is ready, the fillers
///   cover that – and opened anew on the other server when a switch goes there. A request still running on the old
///   channel (the switch itself is one) finishes there.
/// - A channel that drops after it was ready is opened again once; requests that hadn't run a tool go again (one that
///   had may have reached omp already). Once a call succeeds, the next drop may reconnect again.
/// - Time limits per call (SPEC §8.5). A tool running on the device stops the clock – a new chat waits for omp to
///   start – and its result starts it anew for the model's next step.
@MainActor
final class ServerBrain: VoiceBrain {
    /// SPEC §8.5
    struct Limits {
        var narrate: Duration = .seconds(1)
        var respond: Duration = .seconds(8)
        var summarize: Duration = .seconds(6)
        /// the server says ready after about 2 s (omp's gateway starting); a channel not ready by then is given up
        var ready: Duration = .seconds(15)
    }

    /// servers whose Hollr predates `brain` (it answered not_allowed): calls there go to /live until the app restarts
    private(set) static var tooOld: Set<String> = []

    typealias Connect = @MainActor (_ server: String) async throws -> any BrainLink

    private let limits: Limits
    private let connect: Connect
    /// the server of the bound session
    private var server: String?
    /// where new calls go
    private var channel: Channel?
    private var requests: [Int: Request] = [:]
    private var nextId = 1
    /// a dropped channel was opened again and no call has succeeded since
    private var reconnected = false
    private var closed = false

    init(limits: Limits = Limits(), connect: @escaping Connect) {
        self.limits = limits
        self.connect = connect
    }

    /// "serverUUID|pane" → the server's part
    nonisolated static func server(of paneId: String) -> String {
        String(paneId.split(separator: "|", maxSplits: 1).first ?? "")
    }

    // MARK: VoiceBrain

    func open(_ paneId: String) async throws {
        guard !closed else { return }
        let server = Self.server(of: paneId)
        self.server = server
        try await ready(channel(on: server))
    }

    func close() {
        closed = true
        for request in Array(requests.values) { finish(request, .failure(CancellationError())) }
        if let channel { shut(channel, because: CancellationError()) }
        channel = nil
    }

    func respond(to utterance: String, language: VoiceLanguage, context: BrainContext, memory: [BrainTurn],
                 tools: BrainTools) async throws -> String {
        let req = BrainRequest(utterance: utterance, lang: language, context: context, memory: memory)
        return try await call(Outgoing(op: "respond", req: req), tools: tools, limit: limits.respond)
    }

    func narrate(_ step: BrainStep, language: VoiceLanguage) async -> String? {
        let said = try? await call(Outgoing(op: "narrate", step: step, lang: language), tools: nil, limit: limits.narrate)
        return said.flatMap { $0.isEmpty ? nil : $0 }
    }

    func summarize(_ answer: String, length: SummaryLength, language: VoiceLanguage) async throws -> String {
        try await call(Outgoing(op: "summarize", answer: answer, length: length, lang: language), tools: nil,
                       limit: limits.summarize)
    }

    // MARK: Calls

    private final class Request {
        let id: Int
        let message: Outgoing
        let tools: BrainTools?
        let limit: Duration
        let started = ContinuousClock.now
        /// the channel it was sent on
        var channel: Channel?
        var continuation: CheckedContinuation<String, Error>?
        /// the result when it came before the caller waited for it
        var outcome: Result<String, Error>?
        var deadline: Task<Void, Never>?
        var ranTool = false
        var resent = false

        init(id: Int, message: Outgoing, tools: BrainTools?, limit: Duration) {
            self.id = id
            self.message = message
            self.tools = tools
            self.limit = limit
        }
    }

    private func call(_ message: Outgoing, tools: BrainTools?, limit: Duration) async throws -> String {
        guard !closed, server != nil else { throw BrainFailure.dropped }
        let id = nextId
        nextId += 1
        var message = message
        message.id = id
        let request = Request(id: id, message: message, tools: tools, limit: limit)
        requests[id] = request
        startClock(request)
        // an outcome before the continuation below is in place waits in `request.outcome`
        Task { await dispatch(request) }
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                if let outcome = request.outcome { continuation.resume(with: outcome) } else { request.continuation = continuation }
            }
        } onCancel: {
            Task { @MainActor in self.cancel(id) }
        }
    }

    /// Sends `request` on the current channel once that is ready.
    private func dispatch(_ request: Request) async {
        guard requests[request.id] === request, let server else { return }
        let channel = channel(on: server)
        request.channel = channel
        do {
            try await ready(channel)
        } catch {
            if requests[request.id] === request { finish(request, .failure(error)) }
            return
        }
        guard requests[request.id] === request, request.channel === channel else { return }
        send(request.message, on: channel)
    }

    private func startClock(_ request: Request) {
        request.deadline?.cancel()
        let limit = request.limit
        request.deadline = Task { [weak self] in
            try? await Task.sleep(for: limit)
            guard !Task.isCancelled, let self, self.requests[request.id] === request else { return }
            HollrLog.error("brain: \(request.message.op) over \(limit)")
            if let channel = request.channel { self.send(Outgoing(id: request.id, op: "cancel"), on: channel) }
            self.finish(request, .failure(BrainFailure.timeout))
        }
    }

    private func cancel(_ id: Int) {
        guard let request = requests[id] else { return }
        if let channel = request.channel { send(Outgoing(id: id, op: "cancel"), on: channel) }
        finish(request, .failure(CancellationError()))
    }

    private func finish(_ request: Request, _ result: Result<String, Error>) {
        guard requests.removeValue(forKey: request.id) != nil else { return }
        request.deadline?.cancel()
        let ms = Int((ContinuousClock.now - request.started) / .milliseconds(1))
        switch result {
        case .success:
            reconnected = false
            HollrLog.info("brain: \(request.message.op) answered in \(ms) ms")
        case let .failure(error):
            if !(error is CancellationError) { HollrLog.error("brain: \(request.message.op) failed after \(ms) ms: \(error)") }
        }
        if let continuation = request.continuation { continuation.resume(with: result) } else { request.outcome = result }
        request.continuation = nil
        if let old = request.channel { retireIfIdle(old) }
    }

    // MARK: Tools (SPEC §8.3)

    /// The arguments of SPEC §8.3, 0-based (the server converts).
    struct ToolArgs: Decodable, Equatable {
        var text: String?
        var picks: [BrainPick]?
        var full: Bool?
        var name: String?
        var prompt: String?

        /// for the log: the arguments in short, at most 120 characters
        var logText: String {
            var parts: [String] = []
            if let text { parts.append("text: \"\(text)\"") }
            if let prompt { parts.append("prompt: \"\(prompt)\"") }
            if let name { parts.append("name: \"\(name)\"") }
            if let picks {
                let shown = picks.map { pick in "\(pick.question)→" + (pick.option.map(String.init) ?? "\"\(pick.text ?? "")\"") }
                parts.append("picks: " + shown.joined(separator: ", "))
            }
            if let full { parts.append("full: \(full)") }
            let all = parts.joined(separator: ", ")
            return all.count > 120 ? String(all.prefix(119)) + "…" : all
        }
    }

    /// Runs one tool; the text goes back to the model.
    static func run(_ name: String, _ args: ToolArgs, on tools: BrainTools) async throws -> String {
        switch name {
        case "send_to_agent":
            try await tools.sendToAgent(args.text ?? "")
            return "sent"
        case "answer_question":
            try await tools.answerQuestion(args.picks ?? [])
            return "answered"
        case "interrupt_agent":
            try await tools.interruptAgent()
            return "stopped"
        case "get_status":
            return await tools.status()
        case "read_answer":
            return await tools.readAnswer(full: args.full ?? false)
        case "switch_session":
            return try await tools.switchSession(args.name ?? "")
        case "new_chat":
            let prompt = args.prompt?.trimmingCharacters(in: .whitespacesAndNewlines)
            return try await tools.newChat(prompt: prompt?.isEmpty == false ? prompt : nil)
        case "session_status":
            return await tools.sessionStatus(args.name ?? "")
        default:
            throw BrainFailure.unknownTool(name)
        }
    }

    private func tool(_ name: String, args: ToolArgs, call: Int, for id: Int, on channel: Channel) {
        guard let request = requests[id], request.channel === channel, let tools = request.tools else {
            send(Outgoing(op: "toolResult", call: call, error: "cancelled"), on: channel)
            return
        }
        request.ranTool = true
        request.deadline?.cancel()
        Task {
            HollrLog.info("brain: tool \(name) asked (\(args.logText))")
            let started = ContinuousClock.now
            var reply = Outgoing(op: "toolResult", call: call)
            do {
                reply.result = try await Self.run(name, args, on: tools)
            } catch {
                reply.error = error.localizedDescription
            }
            let ms = Int((ContinuousClock.now - started) / .milliseconds(1))
            HollrLog.info("brain: tool \(name) ran in \(ms) ms" + (reply.error.map { " – failed: \($0)" } ?? ""))
            guard requests[id] === request else { return }
            send(reply, on: channel)
            startClock(request)
        }
    }

    // MARK: Channels

    private final class Channel {
        let server: String
        let opened = ContinuousClock.now
        var link: (any BrainLink)?
        var reader: Task<Void, Never>?
        var ready = false
        var failure: Error?
        var shut = false
        var waiters: [CheckedContinuation<Void, Error>] = []

        init(server: String) { self.server = server }
    }

    /// The current channel on `server`; another server's is retired.
    private func channel(on server: String) -> Channel {
        if let channel, channel.server == server { return channel }
        if let old = channel {
            channel = nil
            retireIfIdle(old)
        }
        let fresh = Channel(server: server)
        channel = fresh
        fresh.reader = Task { [weak self] in await self?.run(fresh) }
        return fresh
    }

    private func ready(_ channel: Channel) async throws {
        if channel.ready { return }
        if let failure = channel.failure { throw failure }
        try await withCheckedThrowingContinuation { channel.waiters.append($0) }
    }

    private func run(_ channel: Channel) async {
        let link: any BrainLink
        do {
            link = try await connect(channel.server)
        } catch {
            return dropped(channel, error)
        }
        guard !channel.shut else { return link.close() }
        channel.link = link
        let readyLimit = limits.ready
        let limit = Task { [weak self] in
            try? await Task.sleep(for: readyLimit)
            guard !Task.isCancelled, !channel.ready else { return }
            self?.dropped(channel, BrainFailure.timeout)
        }
        defer { limit.cancel() }
        do {
            for try await line in link.lines { handle(line, on: channel) }
            dropped(channel, nil)
        } catch {
            dropped(channel, error)
        }
    }

    private struct Incoming: Decodable {
        var ready: Bool?
        var model: String?
        var ev: String?
        var id: Int?
        var call: Int?
        var name: String?
        var args: ToolArgs?
        var result: String?
        var error: String?
    }

    private func handle(_ line: Data, on channel: Channel) {
        guard !channel.shut else { return }
        guard let message = try? JSONDecoder().decode(Incoming.self, from: line) else {
            return HollrLog.error("brain: unreadable line \(String(decoding: line.prefix(200), as: UTF8.self))")
        }
        if message.ready == true {
            channel.ready = true
            let ms = Int((ContinuousClock.now - channel.opened) / .milliseconds(1))
            HollrLog.info("brain: ready in \(ms) ms (\(message.model ?? "?"))")
            resume(channel.waiters, with: nil)
            channel.waiters = []
        } else if message.ev == "tool", let id = message.id, let call = message.call, let name = message.name {
            tool(name, args: message.args ?? ToolArgs(), call: call, for: id, on: channel)
        } else if let id = message.id {
            guard let request = requests[id], request.channel === channel else { return }
            if let error = message.error {
                finish(request, .failure(BrainFailure.server(error)))
            } else {
                finish(request, .success(message.result ?? ""))
            }
        } else if let code = message.error, !channel.ready {
            // the server can't run the model; it ends the channel next
            let missing = BrainUnavailable(code: code, model: message.model)
            HollrLog.error("brain: unavailable on \(channel.server): \(code)")
            if missing.tooOld { Self.tooOld.insert(channel.server) }
            channel.failure = missing
            resume(channel.waiters, with: missing)
            channel.waiters = []
        }
    }

    /// The channel ended – on its own, by an error or over the ready limit.
    private func dropped(_ channel: Channel, _ error: Error?) {
        guard !channel.shut else { return }
        let reason = channel.failure ?? error ?? BrainFailure.dropped
        let wasReady = channel.ready
        let wasCurrent = self.channel === channel
        shut(channel, because: reason)
        if wasCurrent { self.channel = nil }
        let stranded = requests.values.filter { $0.channel === channel }
        guard wasReady, !closed, !reconnected else {
            if wasReady { HollrLog.error("brain: channel on \(channel.server) dropped again: \(reason)") }
            for request in stranded { finish(request, .failure(reason)) }
            return
        }
        HollrLog.error("brain: channel on \(channel.server) dropped (\(reason)) – opening it again")
        reconnected = true
        for request in stranded {
            guard !request.ranTool, !request.resent else {
                finish(request, .failure(BrainFailure.dropped))
                continue
            }
            request.resent = true
            request.channel = nil
            Task { await dispatch(request) }
        }
        if wasCurrent, let server { _ = self.channel(on: server) }
    }

    /// A channel that is no longer current closes once its last call is done.
    private func retireIfIdle(_ channel: Channel) {
        guard channel !== self.channel, !requests.values.contains(where: { $0.channel === channel }) else { return }
        shut(channel, because: CancellationError())
    }

    private func shut(_ channel: Channel, because reason: Error) {
        guard !channel.shut else { return }
        channel.shut = true
        if channel.failure == nil { channel.failure = reason }
        channel.reader?.cancel()
        channel.link?.close()
        resume(channel.waiters, with: channel.failure)
        channel.waiters = []
    }

    private func resume(_ waiters: [CheckedContinuation<Void, Error>], with error: Error?) {
        for waiter in waiters {
            if let error { waiter.resume(throwing: error) } else { waiter.resume() }
        }
    }

    // MARK: Wire

    /// Every line the device sends (SPEC §8.5); unset fields stay out.
    private struct Outgoing: Encodable {
        var id: Int?
        var op: String
        var req: BrainRequest?
        var step: BrainStep?
        var answer: String?
        var length: SummaryLength?
        var lang: VoiceLanguage?
        var call: Int?
        var result: String?
        var error: String?
    }

    private func send(_ message: Outgoing, on channel: Channel) {
        guard !channel.shut, let link = channel.link, let line = try? JSONEncoder().encode(message) else { return }
        link.send(line)
    }
}
