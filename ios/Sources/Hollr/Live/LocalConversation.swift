import AVFoundation
import Foundation

/// Einstellungen › Live (SPEC §11). Read when a conversation starts; the settings page edits the same keys.
enum LiveSettings {
    enum Mode: String, CaseIterable {
        /// the conversation on this device (Conversation)
        case local
        /// omp /live on the server
        case live
    }

    static let modeKey = "live.mode"
    static let narrationKey = "live.narration"
    static let summaryKey = "live.summary"
    static let fillersKey = "live.fillers"
    static let speedKey = "live.speed"
    /// the agent id the last conversation was bound to (the Chats tab's „Sprechen“ starts there)
    static let lastSessionKey = "live.lastSession"

    static var mode: Mode { Mode(rawValue: UserDefaults.standard.string(forKey: modeKey) ?? "") ?? .local }

    @MainActor
    static func options(_ dictation: DictationSettings) -> Conversation.Options {
        let defaults = UserDefaults.standard
        var options = Conversation.Options()
        options.narration = defaults.object(forKey: narrationKey) as? Bool ?? true
        options.fillers = defaults.object(forKey: fillersKey) as? Bool ?? true
        options.summary = SummaryLength(rawValue: defaults.string(forKey: summaryKey) ?? "") ?? .short
        options.language = dictation.language == "en" ? .en : .de
        return options
    }

    static var speed: Float {
        let stored = UserDefaults.standard.object(forKey: speedKey) as? Double ?? 1
        return Float(stored)
    }

    /// Why the local conversation can't run here; nil = it can. Before iOS/macOS 27 the model's tool calls can't be
    /// forced and routing is unreliable (SPEC §8.1) – /live stays.
    @MainActor
    static func unavailableReason(_ dictation: DictationSettings) -> String? {
        guard #available(iOS 27.0, macCatalyst 27.0, *) else {
            return String(localized: "Braucht iOS 27 bzw. macOS 27 mit Apple Intelligence.")
        }
        guard LocalBrain.isAvailable else {
            return String(localized: "Apple Intelligence ist aus oder noch nicht bereit (Systemeinstellungen › Apple Intelligence & Siri).")
        }
        let parakeet = ParakeetCache.isDownloaded(dictation.parakeetModel)
        guard parakeet || DictationSettings.whisperFolder(dictation.whisperModel) != nil else {
            return String(localized: "Braucht ein Sprachmodell auf dem Gerät: Parakeet oder Whisper unter Einstellungen › Sprache laden.")
        }
        return nil
    }

    /// The local conversation is chosen and can run.
    @MainActor
    static func usesLocal(_ dictation: DictationSettings) -> Bool {
        mode == .local && unavailableReason(dictation) == nil
    }
}

/// What starting a call needs besides the session store.
@MainActor
struct CallContext {
    let herdr: HerdrStore
    let store: ServerStore
    let dictation: DictationSettings
    let dictator: Dictator
}

/// Builds and starts the app's conversation: dictation's speech model, Phonon or the system voice, Apple's model.
@MainActor
enum LocalCall {
    static func make(pane: AgentSession, context: CallContext, sessions: SessionStore) -> Conversation? {
        guard let brain = LocalBrain.make() else { return nil }
        let listener = Listener(settings: context.dictation, context: DictationContext(session: pane))
        let speech = SpeechOut(sink: listener.sink)
        speech.speed = LiveSettings.speed
        let host = AppConversationHost(herdr: context.herdr, store: context.store, sessions: sessions)
        return Conversation(pane: pane, listener: listener, speech: speech, brain: brain, host: host,
                            options: LiveSettings.options(context.dictation))
    }

    static func start(_ conversation: Conversation) async {
        guard await AVAudioApplication.requestRecordPermission() else {
            conversation.fail(String(localized: "Ohne Mikrofon-Zugriff geht es nicht (Einstellungen › Hollr › Mikrofon)."))
            return
        }
        await conversation.start()
    }
}

/// The sessions a conversation can reach: the open omp panes of every server and the past chats of the Chats tab.
@MainActor
final class AppConversationHost: ConversationHost {
    private let herdr: HerdrStore
    private let store: ServerStore
    private let agentSessions: SessionStore

    init(herdr: HerdrStore, store: ServerStore, sessions: SessionStore) {
        self.herdr = herdr
        self.store = store
        agentSessions = sessions
    }

    func sessions() -> [VoiceSession] {
        store.servers.flatMap { server -> [VoiceSession] in
            let open = herdr.agents(on: server).filter { $0.pane.agent == "omp" }
            let chats = herdr.chats[server.id]?.chats ?? []
            let shown = open.map { ref in
                let chatTitle = chats.first { $0.pane == ref.pane.pane }?.title
                let title = agentSessions.sessions[ref.id]?.timeline?.cleanTitle ?? chatTitle ?? ref.chatTitle
                return VoiceSession(id: ref.id, title: title, status: herdr.shownStatus(ref))
            }
            let panes = Set(open.map(\.pane.pane))
            let past = chats.filter { chat in chat.pane.map { !panes.contains($0) } ?? true }.map {
                VoiceSession(id: Self.chatKey(server, $0.id), title: $0.title, status: nil)
            }
            return shown + past
        }
    }

    func open(_ session: VoiceSession) async throws -> ConversationPane {
        if let past = parseChat(session.id) {
            let pane = try await HollrClient.resumeChat(past.server, id: past.chat)
            return try await ready(past.server, pane: pane)
        }
        guard let ref = herdr.ref(id: session.id, servers: store.servers) else {
            throw ConversationError(String(localized: "Die Sitzung gibt es nicht mehr."))
        }
        return agentSessions.session(for: ref)
    }

    func newChat(near pane: ConversationPane) async throws -> ConversationPane {
        // the bound session's server, else the first that has chats
        let capable = store.servers.filter { herdr.chats[$0.id] != nil }
        guard let server = capable.first(where: { pane.id.hasPrefix($0.id.uuidString) }) ?? capable.first else {
            throw ConversationError(String(localized: "Kein Server kann Chats öffnen – Hollr dort aktualisieren."))
        }
        let created = try await HollrClient.newChatInChats(server)
        await herdr.started(server, pane: created)
        return try await ready(server, pane: created)
    }

    func timeline(of session: VoiceSession) async -> Timeline? {
        guard session.isOpen, let ref = herdr.ref(id: session.id, servers: store.servers) else { return nil }
        if let known = agentSessions.sessions[ref.id]?.timeline { return known }
        return try? await HollrClient.timeline(ref.server, pane: ref.pane.pane)
    }

    func bound(_ pane: ConversationPane) {
        UserDefaults.standard.set(pane.id, forKey: LiveSettings.lastSessionKey)
    }

    /// The session of a pane that just opened, once the tree lists it.
    private func ready(_ server: Server, pane: String) async throws -> ConversationPane {
        let id = "\(server.id.uuidString)|\(pane)"
        for _ in 0..<20 {
            await herdr.refresh([server])
            if let ref = herdr.ref(id: id, servers: store.servers) { return agentSessions.session(for: ref) }
            try await Task.sleep(for: .milliseconds(300))
        }
        throw ConversationError(String(localized: "Der neue Chat ist noch nicht da – gleich noch mal versuchen."))
    }

    private static func chatKey(_ server: Server, _ chat: String) -> String { "chat|\(server.id.uuidString)|\(chat)" }

    private func parseChat(_ key: String) -> (server: Server, chat: String)? {
        let parts = key.split(separator: "|", maxSplits: 2).map(String.init)
        guard parts.count == 3, parts[0] == "chat", let server = store.servers.first(where: { $0.id.uuidString == parts[1] })
        else { return nil }
        return (server, parts[2])
    }
}

extension AgentRef {
    /// omp's title for the pane, else the tab's – a fresh omp only shows its folder
    var chatTitle: String {
        let title = pane.title.trimmingCharacters(in: .whitespaces)
        return title.isEmpty || title == pane.folder ? self.title : title
    }
}
