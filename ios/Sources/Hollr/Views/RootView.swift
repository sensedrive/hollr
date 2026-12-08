import SwiftUI
#if canImport(ActivityKit) && !targetEnvironment(macCatalyst)
import ActivityKit
#endif
#if DEBUG
import WhisperKit
#endif

struct RootView: View {
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @Environment(SessionStore.self) private var sessions
    @Environment(Inbox.self) private var inbox
    @Environment(\.scenePhase) private var scenePhase
    @Binding var pairing: PairingRequest?
    /// the network generation the last tree refresh ran under (NetworkWatch)
    @State private var lastNetwork = 0
    /// the speech model is warmed when the app comes to the front: the first dictation needn't wait for it
    @Environment(DictationSettings.self) private var dictationSettings
    /// the one microphone: a call started from a notification or the Action button takes it from a dictation
    @Environment(Dictator.self) private var dictator
    @State private var tab: RootTab = .inbox
    /// the iPhone shell's tab (NextShell) and its Mehr stack
    @State private var nextTab: NextTab = .inbox
    @State private var morePath = NavigationPath()
    /// the board opened by „Im Board zeigen“ in Mehr – told about the next ticket instead of loading again
    @State private var boardShown: PluginRoute?
    @State private var sheetAgent: String?
    @State private var spacesPath = NavigationPath()
    @State private var agentPath: [String] = []
    @State private var chatsPath: [String] = []
    @State private var settingsPath: [SettingsRoute] = []
    @State private var boardSerial = 0
    @State private var newChat = false
    @Namespace private var zoom
    @State private var shared: SharedItem?
    @State private var tour: [Tip]?
    @State private var sheetDetent: PresentationDetent = .fraction(0.82)
    #if DEBUG
    @State private var debugDictation: DictationRequest?
    #endif
    @Environment(\.horizontalSizeClass) private var sizeClass
    private var wide: Bool { sizeClass == .regular }
    /// iPhone (and a narrow iPad window): the Hollr Next tab bar; iPad and Mac keep the tabs with the split view
    private var nextShell: Bool { UIDevice.current.userInterfaceIdiom == .phone || !wide }

    enum RootTab { case inbox, home, chats, spaces, agents, settings }

    var body: some View {
        content.environment(\.zoomNamespace, zoom)
    }

    // the tabs as their own properties: in one body the Release compiler needed >300 ms to type-check

    private var chatsTab: some View {
        NavigationStack(path: $chatsPath) {
            ChatsView(onOpen: { chatsPath.append($0) }, onStarted: { server, pane in
                Task { await herdr.started(server, pane: pane) }
                chatsPath.append("\(server.id.uuidString)|\(pane)")
            }, selected: chatsPath.last)
            .navigationDestination(for: String.self) { id in
                // switching chats (chips) replaces the chat on the stack, closing pops it
                AgentDetailView(agentId: id, path: replacingLast(of: $chatsPath, shown: id))
            }
        }
    }

    private var spacesTab: some View {
        NavigationStack(path: $spacesPath) {
            SpacesView()
                .navigationDestination(for: String.self) { id in
                    // switching chats (chips) replaces the chat on the stack, closing pops it
                    AgentDetailView(agentId: id, path: spacesChatPath(id))
                }
        }
    }

    private func spacesChatPath(_ id: String) -> Binding<[String]> {
        Binding(
            get: { [id] },
            set: { new in
                if !spacesPath.isEmpty { spacesPath.removeLast() }
                if let next = new.last { spacesPath.append(next) }
            }
        )
    }

    /// a chat's path as AgentDetailView sees it: the chat shown; a switch replaces it, closing pops it
    private func replacingLast(of path: Binding<[String]>, shown id: String) -> Binding<[String]> {
        Binding(
            get: { [id] },
            set: { new in
                if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                if let next = new.last { path.wrappedValue.append(next) }
            }
        )
    }

    /// a new session opens as sheet over the dashboard, like tapping a card
    private func openNew(_ server: Server, _ pane: String) {
        let id = "\(server.id.uuidString)|\(pane)"
        Task { await herdr.started(server, pane: pane) }
        if !nextShell { tab = .home }
        Task {
            try? await Task.sleep(for: .milliseconds(450))
            sheetAgent = id
        }
    }

    @ViewBuilder private var agentsTab: some View {
        if wide {
            // Mac / wide window: sidebar + one or two chats side by side
            AgentsSplitView(onNewChat: { newChat = true }, selection: Binding(
                get: { agentPath.last }, set: { agentPath = $0.map { [$0] } ?? [] }))
        } else {
            NavigationStack(path: $agentPath) {
                AgentListView(onNewChat: { newChat = true })
                    .navigationDestination(for: String.self) { id in AgentDetailView(agentId: id, path: $agentPath) }
            }
        }
    }

    /// Einstellungen, with the plugins one step in (SettingsRoute)
    private var settingsTab: some View {
        NavigationStack(path: $settingsPath) {
            SettingsView(onPair: { pairing = PairingRequest() })
                .navigationDestination(for: SettingsRoute.self) { route in
                    switch route {
                    case .plugins: PluginsView()
                    case let .plugin(p): PluginView(server: p.server, plugin: p.plugin, ticket: p.open, repo: p.repo)
                    }
                }
        }
    }

    /// „Im Board zeigen“ from a chat: the plugins with the board (Mehr on the iPhone, Einstellungen on iPad/Mac) – told
    /// about the ticket when it is already shown
    private func showInBoard(_ request: BoardLink.Request) {
        sheetAgent = nil
        let route = PluginRoute(server: request.server, plugin: request.plugin, open: request.ticket, repo: request.repo)
        if nextShell {
            nextTab = .more
            if let shown = boardShown, shown.server.id == request.server.id, shown.plugin.id == request.plugin.id {
                boardSerial += 1
                BoardLink.shared.event = (request.server.id, request.ticket, request.repo, boardSerial)
            } else {
                var path = NavigationPath()
                path.append(SettingsRoute.plugins)
                path.append(SettingsRoute.plugin(route))
                morePath = path
                boardShown = route
            }
            return
        }
        tab = .settings
        if case let .plugin(shown) = settingsPath.last, shown.server.id == request.server.id, shown.plugin.id == request.plugin.id {
            boardSerial += 1
            BoardLink.shared.event = (request.server.id, request.ticket, request.repo, boardSerial)
        } else {
            settingsPath = [.plugins, .plugin(route)]
        }
    }

    /// what waits for you (questions, approvals, errors) – the Inbox tab's badge
    private var waiting: Int { inbox.entries.filter { $0.kind != .done }.count }

    /// the shell for the device: Hollr Next tab bar on the iPhone, the tabs with the split view on iPad and Mac
    @ViewBuilder private var shell: some View {
        if nextShell {
            NextShell(tab: $nextTab, spacesPath: $spacesPath, morePath: $morePath, sheetAgent: $sheetAgent,
                      onPair: { pairing = PairingRequest() }, onNewChat: { newChat = true })
                .onChange(of: morePath.count) { _, depth in
                    // the board page left: the next „Im Board zeigen“ opens it again
                    if depth < 2 { boardShown = nil }
                }
        } else {
            tabs
        }
    }

    private var tabs: some View {
        TabView(selection: $tab) {
            NavigationStack { InboxView() }
                .tabItem { Label { Text("Inbox") } icon: { Image(systemName: "tray").environment(\.symbolVariants, .none) } }
                .badge(waiting)
                .tag(RootTab.inbox)

            NavigationStack {
                DashboardView(onNew: { newChat = true }, sheetAgent: $sheetAgent)
                    .safeAreaInset(edge: .bottom) { LiveBar(path: $agentPath, tab: $tab) }
            }
            .tabItem { TabLabel(title: "Übersicht", icon: .grid) }
            .tag(RootTab.home)

            chatsTab
            .tabItem { TabLabel(title: "Chats", icon: .chats) }
            .tag(RootTab.chats)

            spacesTab
            .tabItem { TabLabel(title: "Spaces", icon: .folder) }
            .tag(RootTab.spaces)

            agentsTab
            .safeAreaInset(edge: .bottom) { LiveBar(path: $agentPath, tab: $tab) }
            .tabItem { TabLabel(title: "Agents", icon: .message) }
            .tag(RootTab.agents)

            settingsTab
                .tabItem { TabLabel(title: "Einstellungen", icon: .sliders) }
                .tag(RootTab.settings)
        }
    }

    // the push handlers as their own functions: inline, `content` took >300 ms to type-check in Release

    /// tapped push notification → open that agent
    private func openPushed(_ pane: String?) {
        guard let pane, let request = PushManager.shared.openRequest else { return }
        PushManager.shared.openRequest = nil
        let server = store.servers.first { $0.hostFingerprint == request.fp } ?? store.servers.first
        if let server { sheetAgent = "\(server.id.uuidString)|\(pane)" }
        LiveActivities.endIfDone(pane: pane) // seen – no need to keep it on the lock screen
    }

    /// a live request from a notification or the Action button: open that agent and start the call (local
    /// conversation or /live, Einstellungen › Live) once its pane is known
    private func openLive(_ pane: String?) {
        guard let pane, let request = PushManager.shared.liveRequest else { return }
        PushManager.shared.liveRequest = nil
        guard let server = store.servers.first(where: { $0.hostFingerprint == request.fp }) else { return }
        let id = "\(server.id.uuidString)|\(pane)"
        sheetAgent = id
        Task {
            // the tree may still be loading after a cold start
            for _ in 0..<20 where herdr.ref(id: id, servers: store.servers) == nil {
                try? await Task.sleep(for: .milliseconds(300))
            }
            guard let ref = herdr.ref(id: id, servers: store.servers) else { return }
            sessions.startCall(ref, CallContext(herdr: herdr, store: store, dictation: dictationSettings, dictator: dictator))
        }
    }

    /// the Action button without an agent: the call goes to the last chosen session (like „Sprechen“ in Chats), else a
    /// new chat
    private func talkToLastSession() {
        guard PushManager.shared.talkRequested else { return }
        PushManager.shared.talkRequested = false
        let context = CallContext(herdr: herdr, store: store, dictation: dictationSettings, dictator: dictator)
        Task {
            // after a cold start the tree and the chats are still loading: a new chat only when there really is none
            for _ in 0..<20 where LocalCall.lastTarget(herdr: herdr, servers: store.servers) == nil {
                try? await Task.sleep(for: .milliseconds(300))
            }
            do {
                let ref: AgentRef
                if let last = LocalCall.lastTarget(herdr: herdr, servers: store.servers) {
                    ref = last
                } else {
                    ref = try await LocalCall.newChat(herdr: herdr, servers: store.servers)
                }
                sheetAgent = ref.id
                sessions.startCall(ref, context)
            } catch {
                HollrLog.error("talk: \(error)")
            }
        }
    }

    /// the tabs with what notifications, intents and board links ask for (own function: inside `content` the
    /// Release compiler needed >300 ms)
    private var requestedTabs: some View {
        shell
            .onChange(of: BoardLink.shared.request) { _, request in
                guard let request else { return }
                BoardLink.shared.request = nil
                showInBoard(request)
            }
            .onChange(of: PushManager.shared.openRequest?.pane) { _, pane in openPushed(pane) }
            .onChange(of: PushManager.shared.liveRequest?.pane) { _, pane in openLive(pane) }
            .onChange(of: PushManager.shared.talkRequested, initial: true) { talkToLastSession() }
    }

    private var content: some View {
        Group {
            if store.servers.isEmpty {
                WelcomeView { pairing = PairingRequest() }
            } else {
                requestedTabs
                .task { PushManager.shared.start(servers: store.servers) }
                // shared from another app: which agent gets it?
                .onChange(of: scenePhase, initial: true) { _, phase in
                    if phase == .active, shared == nil { shared = SharedItem.pending().first }
                }
                .sheet(item: $shared) { item in
                    SharedItemSheet(item: item) { shared = nil }
                }
                // after an update: what's new and where it hides (once; again in Settings › Tipps & Tricks)
                .task {
                    try? await Task.sleep(for: .seconds(1.5))
                    #if DEBUG
                    if DemoMode.isOn { return } // screenshots: no tour sheet over the screen
                    #endif
                    if !store.servers.isEmpty, shared == nil, sheetAgent == nil { tour = Tips.pending() }
                }
                .sheet(isPresented: Binding(get: { tour != nil }, set: { if !$0 { tour = nil; Tips.markSeen() } })) {
                    TipsTour(tips: tour ?? []) { tour = nil }
                }
                // widgets and Siri read a snapshot of what the app knows
                .onChange(of: herdr.trees) { writeSnapshot() }
                .onChange(of: herdr.usage) { writeSnapshot() }
                .onChange(of: store.servers) { _, servers in
                    PushManager.shared.updateServers(servers)
                    herdr.startFeeds(servers)
                }
                .onChange(of: sheetAgent) { _, id in
                    sheetDetent = .fraction(0.82)
                    Diagnostics.shared.note(id.map { "chat sheet open \(AgentRef.pane(ofId: $0))" } ?? "chat sheet closed")
                }
                // where the user was when something went wrong (diag breadcrumbs, cheap)
                .onChange(of: tab) { _, tab in Diagnostics.shared.note("tab \(tab)") }
                .onChange(of: nextTab) { _, tab in Diagnostics.shared.note("tab \(tab.rawValue)") }
                // Inbox cards open their chat as the sheet
                .environment(\.openAgent) { sheetAgent = $0 }
                .sheet(item: Binding(get: { sheetAgent.map(SheetID.init) }, set: { sheetAgent = $0?.id })) { item in
                    AgentSheet(agentId: item.id)
                        .presentationDetents([.fraction(0.82), .large], selection: $sheetDetent)
                        .presentationDragIndicator(.visible)
                        .presentationBackground(Theme.bg)
                        // zen mode in a half-open sheet: open it fully (no bars, no room to spare)
                        .environment(\.expandSheet) { sheetDetent = .large }
                }
            }
        }
        .sheet(isPresented: $newChat) {
            NewChatView(onCreated: openNew)
        }
        .sheet(item: $pairing) { request in
            PairView(initialLink: request.link) { pairing = nil }
                .environment(store)
        }
        #if DEBUG
        // screenshots of the dictation screen (`-hollrSheet dictation`)
        .fullScreenCover(item: $debugDictation) { _ in
            DictationOverlay(before: "", after: "", context: DictationContext(), owner: "debug", mode: .test(done: { _ in }))
        }
        #endif
        .task(id: scenePhase) {
            // keep herdr state fresh while the app is in the foreground: the live feed pushes
            // changes; polling stays as a slow safety net (fast only while a feed is down)
            // the root view runs (a white screen without this line: SwiftUI never got to it)
            Diagnostics.shared.note("root phase \(scenePhase)")
            NetworkWatch.shared.setActive(scenePhase != .background)
            guard scenePhase == .active else {
                herdr.stopFeeds()
                // back from the background the connections are often half-open: start fresh
                if scenePhase == .background { await SSHPool.shared.closeAll() }
                return
            }
            NetworkWatch.shared.start()
            herdr.startFeeds(store.servers)
            Dictator.prewarm(dictationSettings)
            // the breadcrumbs since the last upload go to a server once the connections are up
            Task {
                try? await Task.sleep(for: .seconds(5))
                await Diagnostics.shared.upload(servers: store.servers)
            }
            while scenePhase == .active, !Task.isCancelled {
                let network = NetworkWatch.shared.generation
                // after a network change a failed server is asked again right away, not after its 30 s pause
                await herdr.refresh(store.servers, force: network != lastNetwork)
                lastNetwork = network
                let allLive = store.servers.allSatisfy { herdr.live.contains($0.id) }
                await NetworkWatch.shared.pause(allLive ? 30 : 5)
            }
        }
        #if DEBUG
        .task {
            let d = UserDefaults.standard
            debugTab(d.string(forKey: "hollrTab"))
            if !nextShell, d.string(forKey: "hollrOpen") != nil || d.string(forKey: "hollrLive") != nil { tab = .agents }
            if d.bool(forKey: "hollrSpaceTest"), let server = store.servers.first {
                do {
                    let created = try await HollrClient.space(server, ["op": "create", "cwd": "/tmp/hollr-apptest", "label": "App Test", "agent": "omp"])
                    await herdr.refreshSpaces(store.servers)
                    let listed = herdr.spaces[server.id]?.contains { $0.id == created.ws } ?? false
                    HollrLog.info("space-test: created \(created.ws ?? "-") pane \(created.pane ?? "-") listed=\(listed)")
                    try await Task.sleep(for: .seconds(3))
                    try await HollrClient.space(server, ["op": "close", "ws": created.ws ?? ""])
                    await herdr.refreshSpaces(store.servers)
                    let still = herdr.spaces[server.id]?.contains { $0.id == created.ws } ?? false
                    HollrLog.info("space-test: closed, still listed=\(still)")
                } catch {
                    HollrLog.error("space-test: \(error)")
                }
            }
            if let ws = d.string(forKey: "hollrSpace"), let server = store.servers.first {
                if nextShell { nextTab = .spaces } else { tab = .spaces }
                await herdr.refreshSpaces(store.servers)
                if let space = herdr.spaces[server.id]?.first(where: { $0.id == ws }) {
                    spacesPath.append(SpaceRoute(server: server, space: space))
                }
            }
            if let pane = d.string(forKey: "hollrSheetPane"),
               let server = d.string(forKey: "hollrServer").flatMap({ l in store.servers.first { $0.label == l } }) ?? store.servers.first {
                try? await Task.sleep(for: .seconds(2))
                sheetAgent = "\(server.id.uuidString)|\(pane)"
            }
            if d.string(forKey: "hollrSheet") == "newchat" { newChat = true }
            if d.bool(forKey: "hollrLandscape"),
               let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                try? await Task.sleep(for: .seconds(3))
                scene.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeRight)) { _ in }
            }
            #if canImport(ActivityKit) && !targetEnvironment(macCatalyst)
            if let demo = d.string(forKey: "hollrActivityDemo") {
                // what the server starts by push – started locally to look at it
                let attrs = AgentActivityAttributes(pane: "w1:p1", host: "workr", fp: "", title: "Patricks Tickets", agent: "omp")
                let state = AgentActivityAttributes.ContentState(
                    status: demo, step: demo == "waiting" ? "Darf ich die Änderungen auf main pushen?" : "Tests laufen: bun test (42 Dateien)",
                    todoDone: 3, todoTotal: 7, since: Date().timeIntervalSince1970 - 754)
                _ = try? Activity.request(attributes: attrs, content: .init(state: state, staleDate: nil))
            }
            #endif
            if d.string(forKey: "hollrSheet") == "pair" { pairing = PairingRequest() }
            if d.string(forKey: "hollrSheet") == "dictation" { debugDictation = DictationRequest(before: "", after: "") }
            if let clip = d.string(forKey: "hollrDictate") {
                let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(clip)
                let settings = DictationSettings()
                if let engine = d.string(forKey: "hollrEngine").flatMap(DictationSettings.Engine.init(rawValue:)) { settings.engine = engine }
                if let lang = d.string(forKey: "hollrLang") { settings.language = lang }
                if let model = d.string(forKey: "hollrModel") {
                    if settings.engine == .whisper { settings.whisperModel = model } else { settings.parakeetModel = model }
                }
                if settings.engine == .parakeet, !ParakeetCache.isDownloaded(settings.parakeetModel) {
                    HollrLog.info("dictate-test: downloading parakeet \(settings.parakeetModel)")
                    do {
                        try await ParakeetCache.shared.download(model: settings.parakeetModel, boost: settings.parakeetBoost) { _ in }
                    } catch { HollrLog.error("dictate-test: parakeet download failed \(error)") }
                }
                if settings.engine == .whisper, !settings.whisperReady {
                    HollrLog.info("dictate-test: downloading \(settings.whisperModel)")
                    do {
                        let folder = try await WhisperKit.download(variant: settings.whisperModel, downloadBase: DictationSettings.whisperBase)
                        HollrLog.info("dictate-test: model at \(folder.path), complete: \(settings.whisperReady)")
                    } catch {
                        HollrLog.error("dictate-test: download failed \(error)")
                    }
                }
                let started = Date()
                let terms = d.string(forKey: "hollrTerms")?.split(separator: ",").map(String.init) ?? []
                let text = await Dictator().testWithFile(url, settings: settings, context: DictationContext(terms: terms))
                HollrLog.info("dictate-test (\(settings.engine.rawValue)): \"\(text)\" in \(Int(Date().timeIntervalSince(started)))s")
            }
            // the iPhone shell shows a session as the sheet, the iPad/Mac tabs push it under Agents
            let sheetPath = Binding<[String]>(get: { sheetAgent.map { [$0] } ?? [] }, set: { sheetAgent = $0.last })
            await DebugLaunch.run(store: store, herdr: herdr, sessions: sessions, pairing: $pairing,
                                  path: nextShell ? sheetPath : $agentPath)
        }
        #endif
    }

    #if DEBUG
    /// `-hollrTab <name>`: start on that page (settings, speech, models, plugins, chats, spaces, agents, search, more, inbox)
    private func debugTab(_ name: String?) {
        guard let name else { return }
        if nextShell {
            var path = NavigationPath()
            switch name {
            case "settings", "speech": path.append(MoreRoute.settings)
            case "models": path.append(MoreRoute.models)
            case "plugins": path.append(SettingsRoute.plugins)
            case "chats": path.append(MoreRoute.chats)
            case "agents": path.append(MoreRoute.sessions)
            case "spaces": nextTab = .spaces
            case "search": nextTab = .search
            case "more": nextTab = .more
            default: break
            }
            if !path.isEmpty {
                nextTab = .more
                morePath = path
            }
            return
        }
        switch name {
        case "settings", "speech": tab = .settings
        case "plugins":
            tab = .settings
            settingsPath = [.plugins]
        case "chats": tab = .chats
        case "spaces": tab = .spaces
        case "agents": tab = .agents
        case "home": tab = .home
        default: break
        }
    }
    #endif
}

extension RootView {
    func writeSnapshot() {
        SnapshotWriter.write(agents: herdr.allAgents(store.servers), usage: herdr.usage.values.flatMap { $0 })
    }
}

#if DEBUG
/// Test hooks for simulator/device runs (not in release builds):
///   -hollrPair <hollr://pair?c=…>   pair without the system "open in" dialog
///   -hollrOpen <pane>               open this agent (first server)
///   -hollrLive <pane>               open it and start live
///   -hollrClip <file.wav>           feed this file (app Documents) instead of the mic
///   -hollrScript "mute@20,unmute@25,leave@30,back@40,stop@50"   timed UI actions (seconds)
enum DebugLaunch {
    @MainActor
    static func run(store: ServerStore, herdr: HerdrStore, sessions: SessionStore,
                    pairing: Binding<PairingRequest?>, path: Binding<[String]>) async {
        let defaults = UserDefaults.standard
        if let link = defaults.string(forKey: "hollrPair") {
            pairing.wrappedValue = PairingRequest(link: link)
            return
        }
        guard let pane = defaults.string(forKey: "hollrLive") ?? defaults.string(forKey: "hollrOpen"),
              let server = defaults.string(forKey: "hollrServer").flatMap({ l in store.servers.first { $0.label == l } }) ?? store.servers.first else { return }
        await herdr.refresh(store.servers)
        guard let ref = herdr.agents(on: server).first(where: { $0.pane.pane == pane }) else { return }
        path.wrappedValue = [ref.id]
        guard let script = defaults.string(forKey: "hollrScript") else { return }
        let start = Date()
        for step in script.split(separator: ",") {
            let parts = step.split(separator: "@")
            guard parts.count == 2, let at = Double(parts[1]) else { continue }
            let wait = at - Date().timeIntervalSince(start)
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            let session = sessions.session(for: ref)
            HollrLog.info("script: \(parts[0]) (phase \(session.phase), omp \(session.ompState ?? "-"), items \(session.items.count))")
            switch parts[0] {
            case "mute", "unmute": session.toggleMute()
            case "leave": path.wrappedValue = []
            case "back": path.wrappedValue = [ref.id]
            case "stop": session.stop()
            case "new":
                if let pane = try? await HollrClient.newChat(server, kind: "omp", workspace: ref.pane.pane.components(separatedBy: ":").first,
                                                              cwd: nil, label: "Hollr Testchat") {
                    await herdr.refresh(store.servers)
                    path.wrappedValue = ["\(server.id.uuidString)|\(pane)"]
                    HollrLog.info("script: new chat \(pane)")
                }
            case "closechat":
                if let id = path.wrappedValue.last, let pane = id.split(separator: "|").last {
                    try? await HollrClient.close(server, pane: String(pane))
                    path.wrappedValue = []
                    await herdr.refresh(store.servers)
                    HollrLog.info("script: closed \(pane), still listed: \(herdr.agents(on: server).contains { $0.pane.pane == String(pane) })")
                }
            case "type": session.sendText(defaults.string(forKey: "hollrTypeText") ?? "Antworte nur mit dem Wort OK.")
            default: break
            }
        }
    }
}
#endif

/// Tab bar item with the design's line icon (the tab bar would switch to the filled variant).
private struct TabLabel: View {
    let title: LocalizedStringKey
    let icon: HIcon

    var body: some View {
        Label { Text(title) } icon: { Image(icon).environment(\.symbolVariants, .none) }
    }
}

struct SheetID: Identifiable {
    let id: String
}

/// An agent opened from the dashboard, shown as a bottom sheet (Moshi-style).
struct AgentSheet: View {
    let agentId: String
    @State private var path: [String] = []

    var body: some View {
        NavigationStack {
            AgentDetailView(agentId: path.last ?? agentId, path: $path)
        }
        .zoomDestination(agentId)
    }
}

/// Card → chat zooms out of the card (iOS 18); one namespace for the whole app.
private struct ZoomNamespaceKey: EnvironmentKey { static let defaultValue: Namespace.ID? = nil }

extension EnvironmentValues {
    var zoomNamespace: Namespace.ID? {
        get { self[ZoomNamespaceKey.self] }
        set { self[ZoomNamespaceKey.self] = newValue }
    }
}

private struct ZoomSource: ViewModifier {
    let id: String
    @Environment(\.zoomNamespace) private var ns
    func body(content: Content) -> some View {
        if #available(iOS 18, *), let ns { content.matchedTransitionSource(id: id, in: ns) } else { content }
    }
}

private struct ZoomDestination: ViewModifier {
    let id: String
    @Environment(\.zoomNamespace) private var ns
    func body(content: Content) -> some View {
        if #available(iOS 18, *), let ns { content.navigationTransition(.zoom(sourceID: id, in: ns)) } else { content }
    }
}

extension View {
    func zoomSource(_ id: String) -> some View { modifier(ZoomSource(id: id)) }
    func zoomDestination(_ id: String) -> some View { modifier(ZoomDestination(id: id)) }
}

struct PairingRequest: Identifiable {
    let id = UUID()
    var link: String?
}

private struct ExpandSheetKey: EnvironmentKey { static let defaultValue: (() -> Void)? = nil }

extension EnvironmentValues {
    /// set inside the agent sheet: brings it to full height
    var expandSheet: (() -> Void)? {
        get { self[ExpandSheetKey.self] }
        set { self[ExpandSheetKey.self] = newValue }
    }
}
