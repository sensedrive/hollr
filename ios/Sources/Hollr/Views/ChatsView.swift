import SwiftUI

/// The Chats tab: the omp chats without a project of every server that has them, in one list – „Angepinnt“, then by
/// day. An open chat (a tab of the Chats workspace) shows its dot and opens its session; a past one opens again with
/// `omp --resume`. Pins and titles are kept on the server, so every device shows the same.
struct ChatsView: View {
    /// show a session (agent id "serverUUID|pane")
    let onOpen: (String) -> Void
    /// a new chat started on the server (server, pane)
    let onStarted: (Server, String) -> Void
    /// the session on screen – its row is marked
    var selected: String?
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @Environment(SessionStore.self) private var sessions
    @Environment(DictationSettings.self) private var dictation
    @Environment(Dictator.self) private var dictator
    @State private var query = ""
    @State private var starting = false
    /// row ids being resumed
    @State private var resuming: Set<String> = []
    /// per row id (and `Self.newKey` for „Neuer Chat“): why it failed
    @State private var errors: [String: String] = [:]
    @State private var renaming: ChatEntry?
    @State private var newTitle = ""
    /// where „Neuer Chat“ starts when several servers have chats (server id) – the last one used
    @AppStorage("chats.server") private var lastServer = ""

    private static let newKey = "__new__"

    var body: some View {
        let entries: [ChatEntry] = allEntries
        let sections: [ChatSection] = ChatIndex.sections(entries, query: query)
        let refs: [String: AgentRef] = openRefs
        let labels: Bool = Set(entries.map(\.server.id)).count > 1
        List {
            if LiveSettings.usesLocal(dictation) { talkRow(sections.flatMap(\.entries), refs: refs) }
            if let error = errors[Self.newKey] {
                Text(error).font(Typo.sm).foregroundStyle(Theme.warn).listRowBackground(Theme.card)
            }
            if sections.isEmpty { empty }
            ForEach(sections) { section in
                Section {
                    ForEach(section.entries) { entry in row(entry, ref: entry.agentId.flatMap { refs[$0] }, label: labels) }
                } header: {
                    SectionHeader(title: section.group.title)
                }
            }
        }
        .themedList()
        .navigationTitle("Chats")
        .searchable(text: $query, prompt: Text("Chats durchsuchen"))
        .toolbar { ToolbarItem(placement: .topBarTrailing) { newButton } }
        .refreshable { await reload() }
        .task { await herdr.refreshSpaces(store.servers) }
        .alert("Chat umbenennen", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } }),
               presenting: renaming) { entry in
            TextField(entry.chat?.title ?? "", text: $newTitle)
            Button("Abbrechen", role: .cancel) {}
            Button("Sichern") { rename(entry, to: newTitle) }
        } message: { _ in
            Text("Leer lassen für den Titel von omp.")
        }
    }

    // MARK: data

    /// servers that know `gate chats` (a server before it answers not_allowed and is left out)
    private var capable: [Server] { store.servers.filter { herdr.chats[$0.id] != nil } }

    private var allEntries: [ChatEntry] {
        capable.flatMap { server in
            ChatIndex.entries(server: server, list: herdr.chats[server.id]?.chats ?? [], open: openPanes(server),
                              doc: herdr.shared[server.id])
        }
    }

    /// the Chats workspace's panes in tab order – the list's title, else omp's once it has one (a fresh omp shows
    /// just its folder, „chats“)
    private func openPanes(_ server: Server) -> [ChatIndex.OpenPane] {
        guard let ws = herdr.chatsWorkspace(server) else { return [] }
        let own: [AgentRef] = herdr.agents(on: server).filter { $0.pane.pane.hasPrefix(ws + ":") }
        return SharedOrder.ordered(own, saved: herdr.tabOrder(server, ws: ws), id: { $0.tabId }).map { ref in
            let folder: String = ref.pane.cwd.split(separator: "/").last.map(String.init) ?? ""
            let fresh: Bool = ref.pane.title.isEmpty || ref.pane.title == folder
            return ChatIndex.OpenPane(pane: ref.pane.pane, title: fresh ? String(localized: "Neuer Chat") : ref.pane.title)
        }
    }

    /// the open sessions by agent id (for their dots)
    private var openRefs: [String: AgentRef] {
        let refs: [AgentRef] = capable.flatMap { herdr.agents(on: $0) }
        return Dictionary(refs.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    }

    /// where „Neuer Chat“ starts: the last server used, else the first with chats
    private var defaultServer: Server? {
        capable.first { $0.id.uuidString == lastServer } ?? capable.first
    }

    private func reload() async {
        await herdr.refreshSpaces(store.servers)
        for server in capable { await herdr.loadShared(server) }
    }

    // MARK: rows

    @ViewBuilder private var empty: some View {
        if !query.isEmpty {
            Text("Keine Treffer").font(Typo.note).foregroundStyle(Theme.muted).listRowBackground(Theme.card)
        } else if capable.isEmpty && store.servers.contains(where: { herdr.spaces[$0.id] != nil }) {
            FootNote(String(localized: "Hollr auf dem Server ist zu alt für Chats – in Werkzeuge aktualisieren."))
        } else {
            Text("Noch keine Chats").font(Typo.note).foregroundStyle(Theme.muted).listRowBackground(Theme.card)
        }
    }

    @ViewBuilder private func row(_ entry: ChatEntry, ref: AgentRef?, label: Bool) -> some View {
        let status: String? = ref.map { herdr.shownStatus($0) } ?? (entry.pane == nil ? nil : entry.chat?.status ?? "idle")
        let content = ChatRow(title: entry.title, status: status, agent: ref?.pane.agent != nil || ref == nil,
                              server: label ? entry.server.label : nil, busy: resuming.contains(entry.id),
                              error: errors[entry.id])
        Group {
            if let id = entry.agentId {
                NavigationLink(value: id) { content }
            } else {
                Button { resume(entry) } label: { content.contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .disabled(resuming.contains(entry.id))
            }
        }
        .listRowBackground(entry.agentId != nil && entry.agentId == selected ? Theme.accentSoft : Theme.card)
        .swipeActions(edge: .leading) { pinButton(entry).tint(Theme.accent) }
        .swipeActions(edge: .trailing) { renameButton(entry).tint(Theme.dim) }
        .contextMenu {
            pinButton(entry)
            renameButton(entry)
        }
    }

    /// a fresh chat has no id yet: nothing to pin or rename
    @ViewBuilder private func pinButton(_ entry: ChatEntry) -> some View {
        if entry.chat != nil {
            Button { setPinned(entry, !entry.pinned) } label: {
                if entry.pinned { Label("Lösen", icon: .pinSlash) } else { Label("Anpinnen", icon: .pin) }
            }
        }
    }

    @ViewBuilder private func renameButton(_ entry: ChatEntry) -> some View {
        if entry.chat != nil {
            Button {
                newTitle = entry.title
                renaming = entry
            } label: { Label("Umbenennen", icon: .pencil) }
        }
    }

    // MARK: „Neuer Chat“

    @ViewBuilder private var newButton: some View {
        let servers: [Server] = capable
        if servers.count > 1, let preferred = defaultServer {
            serverMenu(servers, preferred: preferred)
        } else if let server = servers.first {
            Button { start(server) } label: { plusLabel }
                .buttonStyle(.icon())
                .disabled(starting)
                .accessibilityLabel("Neuer Chat")
        }
    }

    /// several servers: „+“ asks where – the last one used first, ticked
    private func serverMenu(_ servers: [Server], preferred: Server) -> some View {
        let ordered: [Server] = [preferred] + servers.filter { $0.id != preferred.id }
        return Menu {
            Section("Neuer Chat auf …") {
                ForEach(ordered) { server in serverButton(server, ticked: server.id == preferred.id) }
            }
        } label: { plusLabel }
        .buttonStyle(.icon())
        .disabled(starting)
        .accessibilityLabel("Neuer Chat")
    }

    private func serverButton(_ server: Server, ticked: Bool) -> some View {
        Button { start(server) } label: {
            if ticked { Label(server.label, icon: .check) } else { Text(verbatim: server.label) }
        }
    }

    @ViewBuilder private var plusLabel: some View {
        if starting { ProgressView().controlSize(.small) } else { Image(.plus) }
    }

    // MARK: „Sprechen“ (local conversation)

    /// Starts a conversation with the session the last one was bound to – else the first open chat, else a new one.
    @ViewBuilder private func talkRow(_ entries: [ChatEntry], refs: [String: AgentRef]) -> some View {
        if let conversation = sessions.conversation {
            HStack(spacing: Gap.m) {
                LiveDot(color: conversation.color)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Gespräch · \(conversation.title)").font(Typo.md).foregroundStyle(Theme.fg).lineLimit(1)
                    Text(conversation.stateLabel).font(Typo.sm).foregroundStyle(Theme.muted)
                }
                Spacer(minLength: Gap.s)
                Button("Beenden", role: .destructive) { conversation.end() }.buttonStyle(.hollr(small: true))
            }
            .listRowBackground(Theme.card)
        } else {
            let target = talkTarget(entries, refs: refs)
            Button { talk(target) } label: {
                HStack(spacing: Gap.m) {
                    Image(systemName: "waveform").foregroundStyle(Theme.live)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Sprechen").font(Typo.md).foregroundStyle(Theme.fg)
                        Text(target.map { String(localized: "mit „\($0.chatTitle)“") } ?? String(localized: "in einem neuen Chat"))
                            .font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(starting || dictator.isBusy)
            .listRowBackground(Theme.card)
        }
    }

    private func talkTarget(_ entries: [ChatEntry], refs: [String: AgentRef]) -> AgentRef? {
        if let last = UserDefaults.standard.string(forKey: LiveSettings.lastSessionKey),
           let ref = herdr.ref(id: last, servers: store.servers), ref.pane.agent == "omp" { return ref }
        return entries.lazy.compactMap { $0.agentId.flatMap { refs[$0] } }.first { $0.pane.agent == "omp" }
    }

    private func talk(_ target: AgentRef?) {
        let context = CallContext(herdr: herdr, store: store, dictation: dictation, dictator: dictator)
        if let target {
            sessions.startCall(target, context)
            onOpen(target.id)
            return
        }
        guard let server = defaultServer else { return }
        lastServer = server.id.uuidString
        starting = true
        errors[Self.newKey] = nil
        Task {
            do {
                let pane = try await HollrClient.newChatInChats(server)
                await herdr.refresh([server])
                onStarted(server, pane)
                if let ref = herdr.ref(id: "\(server.id.uuidString)|\(pane)", servers: store.servers) {
                    sessions.startCall(ref, context)
                }
            } catch {
                errors[Self.newKey] = error.localizedDescription
            }
            starting = false
        }
    }

    // MARK: actions

    /// „Neuer Chat“: started on the server, then shown
    private func start(_ server: Server) {
        lastServer = server.id.uuidString
        starting = true
        errors[Self.newKey] = nil
        Task {
            do {
                let pane = try await HollrClient.newChatInChats(server)
                await herdr.refresh([server])
                onStarted(server, pane)
                await herdr.refreshSpaces([server])
            } catch {
                errors[Self.newKey] = error.localizedDescription
            }
            starting = false
        }
    }

    /// A past chat: opened again on the server (may take a while for a long one), then shown
    private func resume(_ entry: ChatEntry) {
        guard let chat = entry.chat else { return }
        let server = entry.server
        resuming.insert(entry.id)
        errors[entry.id] = nil
        Task {
            do {
                let pane = try await HollrClient.resumeChat(server, id: chat.id)
                await herdr.refresh([server])
                onOpen("\(server.id.uuidString)|\(pane)")
                await herdr.refreshSpaces([server])
            } catch HollrError.server("not_found") {
                errors[entry.id] = String(localized: "Diesen Chat gibt es nicht mehr.")
            } catch {
                errors[entry.id] = error.localizedDescription
            }
            resuming.remove(entry.id)
        }
    }

    private func setPinned(_ entry: ChatEntry, _ pinned: Bool) {
        guard let chat = entry.chat else { return }
        errors[entry.id] = nil
        Task {
            do {
                try await herdr.setChatPinned(entry.server, id: chat.id, pinned)
            } catch {
                errors[entry.id] = error.localizedDescription
            }
        }
    }

    /// blank – or omp's own title – drops the chat's own title
    private func rename(_ entry: ChatEntry, to title: String) {
        guard let chat = entry.chat else { return }
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        errors[entry.id] = nil
        Task {
            do {
                try await herdr.renameChat(entry.server, id: chat.id, title: trimmed == chat.title ? nil : trimmed)
            } catch {
                errors[entry.id] = error.localizedDescription
            }
        }
    }
}

/// One chat (like SpaceRow): a dot while it is open, the title, the server when the list shows several, and a
/// spinner while it opens again; why it failed below.
private struct ChatRow: View {
    let title: String
    /// as the dots show it; nil for a past chat
    let status: String?
    let agent: Bool
    let server: String?
    let busy: Bool
    let error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 10) {
                // the dot's column stays for past chats too: the titles line up
                ZStack {
                    if let status {
                        StatusDot(status: status, agent: agent, size: 7, pulse: status == "working")
                    }
                }
                .frame(width: 9)
                Text(title)
                    .font(Typo.md)
                    .foregroundStyle(Theme.fg)
                    .lineLimit(1)
                    .truncationMode(.tail)
                Spacer(minLength: Gap.s)
                if let server {
                    Text(verbatim: server).font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
                }
                if busy { ProgressView().controlSize(.small) }
            }
            .accessibilityElement(children: .combine)
            if let error {
                Text(error).font(Typo.sm).foregroundStyle(Theme.warn).padding(.leading, 19)
            }
        }
    }
}
