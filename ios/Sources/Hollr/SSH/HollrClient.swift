import Citadel
import CryptoKit
import Foundation
import NIOCore
import NIOSSH

extension HollrClient {
    /// "de" or "en" – sent to the server for texts it produces (server info, tools, push)
    static var appLanguage: String { Bundle.main.preferredLocalizations.first == "en" ? "en" : "de" }
}

enum HollrError: LocalizedError {
    case hostKeyMismatch(expected: String, got: String)
    case unreachable(String)
    case server(String)
    case badResponse

    var errorDescription: String? {
        switch self {
        case let .hostKeyMismatch(expected, got):
            return String(localized: "Server-Schlüssel stimmt nicht (erwartet \(expected.prefix(18))…, bekommen \(got.prefix(18))…). Nicht verbinden – Server neu koppeln.")
        case let .unreachable(detail): return String(localized: "Server nicht erreichbar: \(detail)")
        case let .server(message): return message
        case .badResponse: return String(localized: "Unerwartete Antwort vom Server. Ist hollr dort aktuell? (install.sh erneut ausführen)")
        }
    }
}

/// Accepts exactly the host key whose fingerprint came with the pairing QR code.
final class PinnedHostKey: NIOSSHClientServerAuthenticationDelegate {
    let fingerprint: String
    init(_ fingerprint: String) { self.fingerprint = fingerprint }

    func validateHostKey(hostKey: NIOSSHPublicKey, validationCompletePromise: EventLoopPromise<Void>) {
        let got = sshFingerprint(hostKey)
        if got == fingerprint {
            validationCompletePromise.succeed(())
        } else {
            validationCompletePromise.fail(HollrError.hostKeyMismatch(expected: fingerprint, got: got))
        }
    }
}

enum HollrClient {
    /// Connects to the first reachable address. The addresses are tried staggered (happy eyeballs):
    /// the last one that worked first, then every 1.5 s the next one in parallel – a server with
    /// many addresses (Docker bridges, Tailscale switched off) no longer costs 8 s per dead address.
    static func connect(
        addresses: [String], port: Int, user: String, fingerprint: String,
        key: Curve25519.Signing.PrivateKey
    ) async throws -> SSHClient {
        #if DEBUG
        // the screenshot demo server never touches the network
        if fingerprint == DemoMode.fingerprint { throw HollrError.unreachable("Demo") }
        #endif
        var hosts = addresses
        if let last = await ConnectionInfo.shared.via[fingerprint], let i = hosts.firstIndex(of: last) {
            hosts.insert(hosts.remove(at: i), at: 0)
        }
        guard !hosts.isEmpty else { throw HollrError.unreachable("keine Adresse") }
        let race = ConnectRace(count: hosts.count)
        let client: SSHClient
        do {
            client = try await connectRace(race, hosts: hosts, port: port, user: user, fingerprint: fingerprint, key: key)
        } catch {
            await ConnectionInfo.shared.failed(fingerprint: fingerprint)
            throw error
        }
        if let host = race.host { await ConnectionInfo.shared.connected(fingerprint: fingerprint, host: host) }
        return client
    }

    private static func connectRace(
        _ race: ConnectRace, hosts: [String], port: Int, user: String, fingerprint: String,
        key: Curve25519.Signing.PrivateKey
    ) async throws -> SSHClient {
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { cont in
                race.start(cont)
                for (i, host) in hosts.enumerated() {
                    Task {
                        if i > 0 {
                            try? await Task.sleep(for: .milliseconds(1500 * i))
                            if race.isDone { return }
                        }
                        do {
                            let client = try await SSHClient.connect(
                                host: host,
                                port: port,
                                authenticationMethod: .ed25519(username: user, privateKey: key),
                                hostKeyValidator: .custom(PinnedHostKey(fingerprint)),
                                reconnect: .never,
                                connectTimeout: .seconds(8)
                            )
                            // a slower address that also made it: not needed
                            if !race.win(client, host: host) { try? await client.close() }
                        } catch let error as HollrError {
                            race.fail(error, fatal: true) // wrong host key: never try the next address
                        } catch {
                            race.fail(HollrError.unreachable("\(host): \(error.localizedDescription)"), fatal: false)
                        }
                    }
                }
            }
        } onCancel: {
            race.cancel()
        }
    }

    static func connect(_ server: Server) async throws -> SSHClient {
        try await connect(
            addresses: server.addresses, port: server.port, user: server.user,
            fingerprint: server.hostFingerprint, key: try DeviceKey.load()
        )
    }

    // MARK: Pairing

    /// Uses the one-time bootstrap key from the QR code to register this phone's own key.
    static func pair(_ payload: PairingPayload, deviceName: String) async throws -> Server {
        guard let seed = payload.bootstrapSeed else { throw PairingPayload.ParseError.malformed }
        let bootstrap = try Curve25519.Signing.PrivateKey(rawRepresentation: seed)
        let client = try await connect(
            addresses: payload.a, port: payload.p, user: payload.u, fingerprint: payload.fp, key: bootstrap
        )
        defer { Task { try? await client.close() } }

        let request: [String: String] = ["pub": DeviceKey.publicLine(for: try DeviceKey.load()), "name": deviceName]
        let line = try await requestLine(client, command: "enroll", body: request)
        guard let obj = try JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else {
            throw HollrError.badResponse
        }
        guard obj["ok"] as? Bool == true, let deviceId = obj["device"] as? String else {
            let code = obj["error"] as? String ?? "unknown"
            throw HollrError.server(code == "expired" || code == "unknown_pairing"
                ? String(localized: "Der Code wurde schon benutzt oder ist abgelaufen. Auf dem Server neu erzeugen: hollr pair")
                : code == "denied"
                    ? String(localized: "Am Rechner abgelehnt.")
                    : code == "not_confirmed"
                        ? String(localized: "Am Rechner wurde nicht rechtzeitig bestätigt. Auf dem Server neu erzeugen: hollr pair")
                        : String(localized: "Kopplung abgelehnt (\(code))."))
        }
        var server = Server(
            label: payload.l, user: payload.u, addresses: payload.a, port: payload.p,
            hostFingerprint: payload.fp, deviceId: deviceId
        )
        server.network = payload.network
        return server
    }

    /// A `hollr://pair?c=…` link, paired like a scanned one (MachinesSync: an invite from another of the user's apps).
    static func pair(link: String, deviceName: String) async throws -> Server {
        try await pair(try PairingPayload.parse(link), deviceName: deviceName)
    }

    /// The user's machines and settings as this server keeps them (`gate machines`, MachinesSync). A server before
    /// that answers `HollrError.server("not_allowed")`.
    static func machines(_ server: Server, _ body: [String: Any]) async throws -> MachinesDoc {
        try await fs(server, body, as: MachinesDoc.self, command: "machines", seconds: 15)
    }

    /// A fresh one-time pairing link for this server, for another app of the same user (`gate pairlink`).
    static func pairLink(_ server: Server) async throws -> String {
        struct R: Decodable { let url: String?; let error: String? }
        let r = try JSONDecoder().decode(R.self, from: try await run("pairlink", on: server))
        guard let url = r.url else { throw HollrError.server(r.error ?? "pairlink") }
        return url
    }

    // MARK: Commands

    /// Runs one read command on the pooled connection and returns its stdout.
    private static func run(_ command: String, on server: Server) async throws -> Data {
        #if DEBUG
        if DemoMode.isDemo(server) { return DemoMode.answer(command, on: server) }
        #endif
        let client = try await SSHPool.shared.client(for: server)
        return Data(try await client.exec(command, on: server).readableBytesView)
    }

    static func tree(_ server: Server) async throws -> [Workspace] {
        let data = try await run("tree", on: server)
        struct Response: Decodable { let workspaces: [Workspace]?; let error: String? }
        guard let response = try? JSONDecoder().decode(Response.self, from: data) else {
            HollrLog.error("tree: bad response \(String(decoding: data.prefix(300), as: UTF8.self))")
            throw HollrError.badResponse
        }
        if let error = response.error { throw HollrError.server(error) }
        return response.workspaces ?? []
    }

    /// nil = unchanged since `etag` (the server then only answers {"same":true}).
    static func timeline(_ server: Server, pane: String, limit: Int = 150, etag: String? = nil) async throws -> Timeline? {
        let command = etag.map { "timeline \(pane) \(limit) \($0)" } ?? "timeline \(pane) \(limit)"
        let data = try await run(command, on: server)
        if data.count < 200, String(decoding: data, as: UTF8.self).contains("\"same\":true") { return nil }
        do {
            return try JSONRepair.decode(Timeline.self, from: data)
        } catch {
            HollrLog.error("timeline decode: \(error) \(String(decoding: data.prefix(200), as: UTF8.self))")
            throw HollrError.badResponse
        }
    }

    static func spaces(_ server: Server) async throws -> [Space] {
        let data = try await run("spaces", on: server)
        struct R: Decodable { let spaces: [Space] }
        return try JSONDecoder().decode(R.self, from: data).spaces
    }

    /// Web pages listening on the server's loopback (for the browser's quick links).
    static func ports(_ server: Server) async throws -> [WebPort] {
        let data = try await run("ports", on: server)
        struct R: Decodable { let ports: [WebPort] }
        return try JSONDecoder().decode(R.self, from: data).ports
    }

    /// create / worktree / close a herdr workspace
    @discardableResult
    static func space(_ server: Server, _ body: [String: Any]) async throws -> (ws: String?, pane: String?) {
        struct R: Decodable { let ws: String?; let pane: String? }
        let r = try await fs(server, body, as: R.self, command: "space")
        return (r.ws, r.pane)
    }

    /// „Verstecken“ / „Zurückholen“ (kept on the server); returns all hidden workspace ids after the change
    static func setHidden(_ server: Server, ws: String, hidden: Bool) async throws -> [String] {
        struct R: Decodable { let hidden: [String]? }
        let tooOld = HollrError.server(String(localized: "Hollr auf diesem Server ist zu alt zum Verstecken – in Werkzeuge aktualisieren."))
        let r: R
        do {
            r = try await fs(server, ["op": hidden ? "hide" : "unhide", "ws": ws], as: R.self, command: "space")
        } catch {
            // a server before 0.47 runs it as an unknown space op and fails with a cryptic error
            struct Hello: Decodable { let hollr: String? }
            let version = (try? await run("hello", on: server)).flatMap { try? JSONDecoder().decode(Hello.self, from: $0) }?.hollr
            if let version, !HiddenSpaces.supported(version: version) { throw tooOld }
            throw error
        }
        // an older server may also answer without the list
        guard let ids = r.hidden else { throw tooOld }
        return ids
    }

    private struct SharedAnswer: Decodable { let shared: SharedState }

    /// What the apps share about this server (SharedState). A server before `shared` answers
    /// `HollrError.server("not_allowed")`.
    static func shared(_ server: Server) async throws -> SharedState {
        try await fs(server, ["op": "get"], as: SharedAnswer.self, command: "shared").shared
    }

    /// Applies `changes` on the server; returns the doc after them.
    static func patchShared(_ server: Server, _ changes: [SharedChange]) async throws -> SharedState {
        let body: [String: Any] = ["op": "patch", "changes": changes.map(\.json)]
        return try await fs(server, body, as: SharedAnswer.self, command: "shared").shared
    }

    static func usage(_ server: Server, refresh: Bool = false) async throws -> (limits: [UsageLimit], capacity: [UsageCapacity]) {
        let data = try await run(refresh ? "usage refresh" : "usage", on: server)
        struct R: Decodable { let limits: [UsageLimit]; let capacity: [UsageCapacity]? }
        let r = try JSONDecoder().decode(R.self, from: data)
        return (r.limits, r.capacity ?? [])
    }

    /// Read-only git / file access inside a space (server checks the path stays inside).
    /// Sends a file to the server for the agent; returns where it was stored (outside the repo).
    static func upload(_ server: Server, name: String, data: Data) async throws -> String {
        struct R: Decodable { let path: String }
        let body: [String: Any] = ["name": name, "data": data.base64EncodedString()]
        return try await fs(server, body, as: R.self, command: "upload", seconds: 180).path
    }

    static func fs<T: Decodable>(_ server: Server, _ body: [String: Any], as: T.Type, command: String = "fs",
                                 seconds: Double = 30) async throws -> T {
        #if DEBUG
        if DemoMode.isDemo(server) { return try JSONDecoder().decode(T.self, from: DemoMode.answer(command, body, on: server)) }
        #endif
        let client = try await SSHPool.shared.client(for: server)
        var payload = try JSONSerialization.data(withJSONObject: body)
        payload.append(0x0a)
        var collected = Data()
        let box = DataBox()
        do {
            try await SSHPool.deadline(server, seconds: seconds) {
                try await client.withExec(command) { inbound, outbound in
                    try await outbound.write(ByteBuffer(bytes: payload))
                    for try await output in inbound {
                        if case .stdout(let buffer) = output { box.append(buffer.readableBytesView) }
                    }
                }
            }
            collected = box.data
        } catch {
            collected = box.data
            // the server closes the channel after answering – only fail if nothing came back
            if collected.isEmpty { throw error }
        }
        if let err = try? JSONDecoder().decode([String: String].self, from: collected), let message = err["error"] {
            throw HollrError.server(message)
        }
        return try JSONDecoder().decode(T.self, from: collected)
    }

    static func history(_ server: Server, pane: String, limit: Int = 80) async throws -> [LiveEvent] {
        let data = try await run("history \(pane) \(limit)", on: server)
        // a text cut inside an emoji (lone surrogate) made the whole history unreadable: repaired instead
        guard let obj = (try? JSONSerialization.jsonObject(with: JSONRepair.wellFormed(data))) as? [String: Any],
              let events = obj["events"] as? [[String: Any]] else {
            throw HollrError.badResponse
        }
        return events.compactMap { (try? JSONSerialization.data(withJSONObject: $0)).map(LiveEvent.init(json:)) }
    }

    /// Agent CLIs installed on the server (omp, claude, codex).
    static func kinds(_ server: Server) async throws -> [String] {
        let data = try await run("kinds", on: server)
        struct R: Decodable { let kinds: [String] }
        return (try? JSONDecoder().decode(R.self, from: data))?.kinds ?? []
    }

    /// Opens a new chat: a new tab in `workspace` (or a new workspace in `cwd`) running `kind`.
    static func newChat(_ server: Server, kind: String, workspace: String?, cwd: String?, label: String,
                        model: String? = nil, level: String? = nil) async throws -> String {
        let client = try await SSHPool.shared.client(for: server)
        var body = ["kind": kind, "label": label]
        if let model { body["model"] = model }
        if let level { body["level"] = level }
        if let workspace { body["workspace"] = workspace }
        if let cwd, !cwd.isEmpty { body["cwd"] = cwd }
        let line = try await requestLine(client, server: server, seconds: 90, command: "new", body: body)
        guard let obj = try JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else {
            throw HollrError.badResponse
        }
        if let pane = obj["pane"] as? String { return pane }
        throw HollrError.server((obj["error"] as? String) ?? String(localized: "Chat konnte nicht geöffnet werden."))
    }

    /// The omp chats without a project (`gate chats list`): the Chats workspace and every chat, newest first. A server
    /// before that answers `HollrError.server("not_allowed")`.
    static func chats(_ server: Server) async throws -> ChatList {
        try await fs(server, ["op": "list"], as: ChatList.self, command: "chats")
    }

    /// A new omp chat in the Chats workspace (made on first use); returns its pane.
    static func newChatInChats(_ server: Server) async throws -> String {
        try await fs(server, ["op": "new"], as: ChatPane.self, command: "chats", seconds: 90).pane
    }

    /// Opens a past chat again (`omp --resume` in a new tab of the Chats workspace) – or returns its open pane.
    static func resumeChat(_ server: Server, id: String) async throws -> String {
        try await fs(server, ["op": "resume", "id": id], as: ChatPane.self, command: "chats", seconds: 150).pane
    }

    private struct ChatPane: Decodable { let pane: String }

    /// Closes a session; its space stays (for the space's last pane the server leaves an empty terminal).
    /// A refusal throws – older servers answer nothing then (no `ok`), never a silent no-op.
    static func close(_ server: Server, pane: String) async throws {
        let data = try await run("close \(pane)", on: server)
        struct R: Decodable { let ok: Bool?; let error: String? }
        let reply = try? JSONDecoder().decode(R.self, from: data)
        if let error = reply?.error { throw HollrError.server(error) }
        guard reply?.ok == true else {
            throw HollrError.server(String(localized: "Die Sitzung ließ sich nicht schließen. Hollr auf dem Server aktualisieren (Server › Werkzeuge) und erneut versuchen."))
        }
    }

    /// Visible terminal screen of a pane (for agents without a parsed history, or prompts).
    static func screen(_ server: Server, pane: String, lines: Int = 40) async throws -> String {
        let data = try await run("screen \(pane) \(lines)", on: server)
        struct R: Decodable { let text: String? }
        return (try? JSONDecoder().decode(R.self, from: data))?.text ?? ""
    }

    static func keys(_ server: Server, pane: String, keys: [String]) async throws {
        let client = try await SSHPool.shared.client(for: server)
        _ = try await client.exec("keys \(pane) \(keys.joined(separator: " "))", on: server)
    }

    /// Sends a message. If omp waits on a question, the server makes the text its own answer. `voice`: a spoken
    /// request – the server tells omp its final answer is read aloud (older servers ignore the flag).
    static func prompt(_ server: Server, pane: String, text: String, voice: Bool = false) async throws {
        let client = try await SSHPool.shared.client(for: server)
        var body: [String: any Sendable] = ["text": text]
        if voice { body["voice"] = true }
        let line = try await requestLine(client, server: server, seconds: 30, command: "prompt \(pane)", body: body)
        if let reply = try? JSONDecoder().decode([String: String].self, from: Data(line.utf8)), let code = reply["error"] {
            throw HollrError.server(answerMessage(code))
        }
    }

    /// Answers omp's open question `ask` (its id): one pick per question. The server works out
    /// the keys – omp's cursor starts on the recommended option, multi-select toggles with Space.
    static func answer(_ server: Server, pane: String, ask: String?, picks: [AskPick]) async throws {
        var body: [String: Any] = ["picks": picks.map(\.json)]
        if let ask { body["id"] = ask }
        struct R: Decodable { let ok: Bool? }
        do {
            _ = try await fs(server, body, as: R.self, command: "answer \(pane)")
        } catch let HollrError.server(code) {
            throw HollrError.server(answerMessage(code))
        }
    }

    private static func answerMessage(_ code: String) -> String {
        switch code {
        case "no_question": String(localized: "omp fragt gerade nichts mehr.")
        case "stale_question": String(localized: "omp fragt inzwischen etwas anderes – bitte neu wählen.")
        case "bad_answer": String(localized: "Diese Antwort passt nicht zur Frage.")
        case "several_questions": String(localized: "omp stellt mehrere Fragen – bitte im Chat beantworten.")
        case "agent_blocked": String(localized: "Der Agent wartet auf eine Eingabe im Terminal – dort antworten.")
        case "not_allowed": String(localized: "Hollr auf dem Server ist zu alt – unter Server › Werkzeuge aktualisieren.")
        default: code
        }
    }

    /// Sends one JSON line on stdin and returns the first line of stdout. The server closes the channel after
    /// answering, which can race the read and throw (NIOCore.ChannelError) – an error after a whole answer line is no
    /// failure, one before any answer is.
    private static func requestLine(_ client: SSHClient, server: Server? = nil, seconds: Double = 60,
                                    command: String, body: [String: any Sendable]) async throws -> String {
        let box = DataBox()
        let run: @Sendable () async throws -> Void = {
            try await client.withExec(command) { inbound, outbound in
                var payload = try JSONSerialization.data(withJSONObject: body)
                payload.append(0x0a)
                try await outbound.write(ByteBuffer(bytes: payload))
                for try await output in inbound {
                    if case .stdout(let buffer) = output {
                        box.append(buffer.readableBytesView)
                        if box.data.contains(0x0a) { return }
                    }
                }
            }
        }
        do {
            if let server { try await SSHPool.deadline(server, seconds: seconds, run) } else { try await run() }
        } catch {
            guard box.data.contains(0x0a) else { throw error }
        }
        let collected = box.data
        let line = collected.firstIndex(of: 0x0a).map { collected[..<$0] } ?? collected[...]
        let result = String(decoding: line, as: UTF8.self)
        return result.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

/// One long-lived SSH connection per server, shared by all short commands (tree, history, …).
/// Live calls use their own connection.
actor SSHPool {
    static let shared = SSHPool()
    private var clients: [UUID: SSHClient] = [:]
    private var connecting: [UUID: Task<SSHClient, Error>] = [:]
    /// when the connection last answered a command
    private var lastOK: [UUID: Date] = [:]
    /// a connection idle longer than this is checked before use
    private static let idleCheck: TimeInterval = 30

    func client(for server: Server) async throws -> SSHClient {
        if let existing = clients[server.id], existing.isConnected {
            if let ok = lastOK[server.id], Date().timeIntervalSince(ok) < Self.idleCheck { return existing }
            // idle for a while (phone locked, Tailscale idle, network switched): a half-open connection still
            // looks connected and would hold the next command for its whole deadline – a quick check instead
            if await Self.answers(existing) {
                lastOK[server.id] = Date()
                return existing
            }
            HollrLog.error("pool: \(server.label) did not answer the check – reconnecting")
            if clients[server.id] === existing {
                clients[server.id] = nil
                Task { try? await existing.close() }
            }
        }
        clients[server.id] = nil
        if let pending = connecting[server.id] { return try await pending.value }
        let task = Task { try await HollrClient.connect(server) }
        connecting[server.id] = task
        defer { connecting[server.id] = nil }
        let client = try await task.value
        clients[server.id] = client
        lastOK[server.id] = Date()
        HollrLog.info("pool: connected \(server.label)")
        return client
    }

    /// A command answered on this server's connection.
    func alive(_ server: Server) {
        lastOK[server.id] = Date()
    }

    /// A cheap command within 4 s: does the connection still carry anything?
    private static func answers(_ client: SSHClient) async -> Bool {
        await withTaskGroup(of: Bool.self) { group in
            group.addTask { (try? await client.executeCommand("kinds")) != nil }
            group.addTask {
                try? await Task.sleep(for: .seconds(4))
                return false
            }
            defer { group.cancelAll() }
            return await group.next() ?? false
        }
    }

    func invalidate(_ server: Server) async {
        lastOK[server.id] = nil
        // closing a half-open connection can take long – don't make the caller wait for it
        if let client = clients.removeValue(forKey: server.id) { Task { try? await client.close() } }
    }

    /// Drops `client` – and only if the pool still holds it: a stream that died on an older connection must
    /// not close the fresh one the pool made meanwhile (a prompt running on it would fail).
    func invalidate(_ server: Server, ifStill client: SSHClient) async {
        guard clients[server.id] === client else {
            Task { try? await client.close() }
            return
        }
        await invalidate(server)
    }

    /// App in the background, network changed: connections may be dead without knowing it.
    func closeAll() async {
        for client in clients.values { Task { try? await client.close() } }
        clients.removeAll()
        lastOK.removeAll()
    }

    /// Runs one command with a deadline. A connection that went half-open (Mac asleep, Wi-Fi → mobile)
    /// still looks connected and would hold the command for minutes: on timeout the connection is
    /// dropped (which also ends the hanging command) and the next call reconnects.
    nonisolated static func deadline<T>(_ server: Server, seconds: Double = 20,
                                       _ op: @escaping @Sendable () async throws -> T) async throws -> T {
        try await withThrowingTaskGroup(of: T?.self) { group in
            group.addTask { try await op() }
            group.addTask {
                try await Task.sleep(for: .seconds(seconds))
                return nil
            }
            defer { group.cancelAll() }
            guard let first = try await group.next(), let value = first else {
                HollrLog.error("pool: \(server.label) did not answer within \(Int(seconds))s – reconnecting")
                await SSHPool.shared.invalidate(server)
                throw HollrError.unreachable(String(localized: "keine Antwort (Zeitüberschreitung)"))
            }
            await SSHPool.shared.alive(server)
            return value
        }
    }
}

extension HollrError {
    /// The connection itself failed (not an answer from the server): worth reconnecting.
    static func isTransport(_ error: Error) -> Bool {
        guard let e = error as? HollrError else { return !(error is DecodingError) }
        if case .unreachable = e { return true }
        return false
    }
}

/// The voice conversation's model channel (`gate brain`, ServerBrain) on the pooled connection, like `follow`.
/// Closing it ends the exec channel; the server stops on the end of its input.
final class SSHBrainLink: BrainLink {
    let lines: AsyncThrowingStream<Data, Error>
    private let writes: AsyncStream<Data>.Continuation
    private var task: Task<Void, Never>?

    init(server: Server) {
        let (lines, received) = AsyncThrowingStream<Data, Error>.makeStream()
        let (outgoing, writes) = AsyncStream<Data>.makeStream()
        self.lines = lines
        self.writes = writes
        task = Task {
            var used: SSHClient?
            do {
                let client = try await SSHPool.shared.client(for: server)
                used = client
                try await client.withExec("brain") { inbound, outbound in
                    let writer = Task {
                        for await line in outgoing { try await outbound.write(ByteBuffer(bytes: line)) }
                    }
                    defer { writer.cancel() }
                    var buffer = Data()
                    for try await output in inbound {
                        guard case .stdout(let bytes) = output else { continue }
                        buffer.append(contentsOf: bytes.readableBytesView)
                        while let nl = buffer.firstIndex(of: 0x0a) {
                            received.yield(Data(buffer[buffer.startIndex..<nl]))
                            buffer.removeSubrange(buffer.startIndex...nl)
                        }
                    }
                }
                received.finish()
            } catch {
                // a dead connection is dropped – only the one this channel ran on (see AgentSession.follow)
                if !Task.isCancelled, HollrError.isTransport(error), let used {
                    await SSHPool.shared.invalidate(server, ifStill: used)
                }
                received.finish(throwing: error)
            }
        }
    }

    func send(_ line: Data) {
        writes.yield(line + [0x0a])
    }

    func close() {
        writes.finish()
        task?.cancel()
    }
}

/// Output collected inside a @Sendable closure.
final class DataBox: @unchecked Sendable {
    private let lock = NSLock()
    private var storage = Data()
    var data: Data { lock.withLock { storage } }
    func append(_ bytes: some Sequence<UInt8>) { lock.withLock { storage.append(contentsOf: bytes) } }
}

extension SSHClient {
    /// `executeCommand` with a deadline (see SSHPool.deadline).
    func exec(_ command: String, on server: Server, seconds: Double = 20) async throws -> ByteBuffer {
        try await SSHPool.deadline(server, seconds: seconds) { try await self.executeCommand(command) }
    }
}

/// First successful connection wins; the continuation is resumed exactly once.
final class ConnectRace: @unchecked Sendable {
    private let lock = NSLock()
    private var cont: CheckedContinuation<SSHClient, Error>?
    private var failures = 0
    private let count: Int
    private var lastError: Error = HollrError.unreachable("keine Adresse")
    private(set) var host: String?

    init(count: Int) { self.count = count }

    var isDone: Bool { lock.withLock { cont == nil } }

    func start(_ cont: CheckedContinuation<SSHClient, Error>) { lock.withLock { self.cont = cont } }

    /// false when another address already won (or the attempt was cancelled)
    func win(_ client: SSHClient, host: String) -> Bool {
        let c: CheckedContinuation<SSHClient, Error>? = lock.withLock {
            defer { cont = nil }
            if cont != nil { self.host = host }
            return cont
        }
        c?.resume(returning: client)
        return c != nil
    }

    func fail(_ error: Error, fatal: Bool) {
        let c: CheckedContinuation<SSHClient, Error>? = lock.withLock {
            failures += 1
            lastError = error
            guard fatal || failures >= count else { return nil }
            defer { cont = nil }
            return cont
        }
        c?.resume(throwing: error)
    }

    func cancel() {
        let c: CheckedContinuation<SSHClient, Error>? = lock.withLock { defer { cont = nil }; return cont }
        c?.resume(throwing: CancellationError())
    }
}
