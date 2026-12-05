import SwiftUI

/// The iPhone shell (Hollr Next): Inbox · Spaces · Live orb · Suche · Mehr in a custom tab bar. Every tab keeps its
/// own stack while another one shows (badge and inbox stay current); the bar steps aside for an open chat and the
/// keyboard. Sessions open as the root's chat sheet (`sheetAgent`).
struct NextShell: View {
    @Binding var tab: NextTab
    @Binding var spacesPath: NavigationPath
    @Binding var morePath: NavigationPath
    @Binding var sheetAgent: String?
    let onPair: () -> Void
    let onNewChat: () -> Void
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @Environment(SessionStore.self) private var sessions
    @Environment(Inbox.self) private var inbox
    @Environment(DictationSettings.self) private var dictation
    @Environment(Dictator.self) private var dictator
    @State private var searchPath = NavigationPath()
    /// chats on screen per tab – the bar hides over them (the design's chat has the composer at the bottom)
    @State private var chatsShown: Set<ShownChat> = []
    @State private var keyboardUp = false
    /// the orb is opening a new chat for the call
    @State private var liveStarting = false
    @State private var liveError: String?
    /// where the bar starts (global y): a page that lays out to its own viewport keeps clear of it (PluginView)
    @State private var barTop: CGFloat = .infinity

    struct ShownChat: Hashable {
        let tab: NextTab
        let id: String
    }

    var body: some View {
        ZStack {
            page(.inbox) { NavigationStack { InboxView() } }
            page(.spaces) { spacesStack }
            page(.search) { searchStack }
            page(.more) { moreStack }
        }
        .environment(\.bottomBarTop, barHidden ? .infinity : barTop)
        .safeAreaInset(edge: .bottom, spacing: 0) { bottomBar }
        // the keyboard covers the bar: it steps aside instead of riding up on top of the keyboard
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardUp = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in keyboardUp = false }
        .alert("Live", isPresented: Binding(get: { liveError != nil }, set: { if !$0 { liveError = nil } })) {
            Button("OK") { liveError = nil }
        } message: { Text(liveError ?? "") }
    }

    /// one tab's page: kept alive, shown only when selected
    private func page<Content: View>(_ key: NextTab, @ViewBuilder content: () -> Content) -> some View {
        let shown = tab == key
        return content()
            .opacity(shown ? 1 : 0)
            .allowsHitTesting(shown)
            .accessibilityHidden(!shown)
    }

    // MARK: stacks

    private var spacesStack: some View {
        NavigationStack(path: $spacesPath) {
            SpacesView(onChat: { spacesPath.append($0) })
                .navigationDestination(for: String.self) { id in
                    // switching chats (chips) replaces the chat on the stack, closing pops it
                    AgentDetailView(agentId: id, path: replacingLast(of: $spacesPath, shown: id))
                        .modifier(ChatOnScreen(chat: ShownChat(tab: .spaces, id: id), shown: $chatsShown))
                }
        }
    }

    private var searchStack: some View {
        NavigationStack(path: $searchPath) {
            SearchView(onOpenSession: { sheetAgent = $0 }, onOpenSpace: { route in
                var path = NavigationPath()
                path.append(route)
                spacesPath = path
                tab = .spaces
            })
        }
    }

    private var moreStack: some View {
        NavigationStack(path: $morePath) {
            MoreView(path: $morePath, sheetAgent: $sheetAgent, onPair: onPair, onNewChat: onNewChat)
                .navigationDestination(for: String.self) { id in
                    AgentDetailView(agentId: id, path: replacingLast(of: $morePath, shown: id))
                        .modifier(ChatOnScreen(chat: ShownChat(tab: .more, id: id), shown: $chatsShown))
                }
        }
    }

    /// a chat's path as AgentDetailView sees it: the chat shown; a switch replaces it, closing pops it
    private func replacingLast(of path: Binding<NavigationPath>, shown id: String) -> Binding<[String]> {
        Binding(
            get: { [id] },
            set: { new in
                if !path.wrappedValue.isEmpty { path.wrappedValue.removeLast() }
                if let next = new.last { path.wrappedValue.append(next) }
            }
        )
    }

    // MARK: bar

    private var barHidden: Bool { keyboardUp || chatsShown.contains { $0.tab == tab } }

    /// what waits for you (questions, approvals, errors) – the Inbox's „brauchen dich“
    private var waiting: Int { inbox.entries.filter { $0.kind != .done }.count }

    private var liveOn: Bool { sessions.conversation != nil || sessions.liveSession != nil }

    @ViewBuilder private var bottomBar: some View {
        if !barHidden {
            VStack(spacing: 0) {
                // the running call: back to it, mute, end (hidden while its chat sheet is open)
                LiveBar(path: Binding(get: { sheetAgent.map { [$0] } ?? [] }, set: { sheetAgent = $0.last }),
                        tab: .constant(.agents))
                NextTabBar(tab: $tab, inboxCount: waiting, liveOn: liveOn, liveBusy: liveStarting,
                           onReselect: popToRoot, onLive: toggleLive)
            }
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { barTop = $0 }
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }

    private func popToRoot(_ key: NextTab) {
        switch key {
        case .inbox: break
        case .spaces: spacesPath = NavigationPath()
        case .search: searchPath = NavigationPath()
        case .more: morePath = NavigationPath()
        }
    }

    // MARK: Live

    /// The orb: ends the running call, else talks to the session the last call was with (like the Action button and
    /// „Sprechen“ in Chats) – a new chat when there is none. The chat opens as the sheet.
    private func toggleLive() {
        if let conversation = sessions.conversation {
            conversation.end()
            return
        }
        if let session = sessions.liveSession {
            session.stop()
            return
        }
        let context = CallContext(herdr: herdr, store: store, dictation: dictation, dictator: dictator)
        if let target = LocalCall.lastTarget(herdr: herdr, servers: store.servers) {
            sheetAgent = target.id
            sessions.startCall(target, context)
            return
        }
        liveStarting = true
        Task {
            do {
                let ref = try await LocalCall.newChat(herdr: herdr, servers: store.servers)
                sheetAgent = ref.id
                sessions.startCall(ref, context)
            } catch {
                HollrLog.error("live orb: \(error)")
                liveError = error.localizedDescription
            }
            liveStarting = false
        }
    }
}

private struct BottomBarTopKey: EnvironmentKey { static let defaultValue: CGFloat = .infinity }

extension EnvironmentValues {
    /// set by the iPhone shell: the global y where its tab bar starts (`.infinity`: no bar)
    var bottomBarTop: CGFloat {
        get { self[BottomBarTopKey.self] }
        set { self[BottomBarTopKey.self] = newValue }
    }
}

/// Notes a chat on screen in its tab (the tab bar hides while one is shown).
private struct ChatOnScreen: ViewModifier {
    let chat: NextShell.ShownChat
    @Binding var shown: Set<NextShell.ShownChat>

    func body(content: Content) -> some View {
        content
            .onAppear { withAnimation(.easeOut(duration: 0.2)) { _ = shown.insert(chat) } }
            .onDisappear { withAnimation(.easeOut(duration: 0.2)) { _ = shown.remove(chat) } }
    }
}
