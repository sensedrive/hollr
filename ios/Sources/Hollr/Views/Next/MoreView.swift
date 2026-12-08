import SwiftUI

/// Mehr's own pages (the stack also takes SettingsRoute for the plugins and agent ids for chats).
enum MoreRoute: Hashable {
    case server(Server)
    case servers
    case tools
    case toolsOn(Server)
    case dashboard
    case chats
    case sessions
    case cleanup
    case settings
    case design
    case live
    case speech
    case snippets
    case notifications
    case integrations
    case models
    case news
    case tips
}

/// Mehr (iPhone tab): everything that isn't Inbox, Spaces or Suche – the servers with pairing and tools, the
/// overview, chats and all sessions, plugins, the settings and what's new.
struct MoreView: View {
    @Binding var path: NavigationPath
    @Binding var sheetAgent: String?
    let onPair: () -> Void
    let onNewChat: () -> Void
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @Environment(DictationSettings.self) private var dictation

    var body: some View {
        List {
            Group {
                serversSection
                viewsSection
                Section {
                    NavigationLink(value: SettingsRoute.plugins) {
                        MoreRow(title: String(localized: "Plugins verwalten"), symbol: "puzzlepiece.extension", tint: Theme.blue)
                    }
                } header: {
                    SectionHeader(title: String(localized: "Plugins"))
                }
                settingsSection
                hollrSection
            }
            .listRowBackground(Theme.card)
        }
        .themedList()
        .navigationTitle("Mehr")
        .navigationBarTitleDisplayMode(.large)
        .navigationDestination(for: MoreRoute.self) { destination($0) }
        .navigationDestination(for: SettingsRoute.self) { route in
            switch route {
            case .plugins: PluginsView()
            case let .plugin(p): PluginView(server: p.server, plugin: p.plugin, ticket: p.open, repo: p.repo)
            }
        }
    }

    // MARK: sections

    private var serversSection: some View {
        Section {
            ForEach(store.servers) { server in
                NavigationLink(value: MoreRoute.server(server)) { ServerLine(server: server) }
            }
            Button(action: onPair) {
                MoreRow(title: String(localized: "Server koppeln"), symbol: "qrcode.viewfinder", tint: Theme.accent,
                        value: String(localized: "QR scannen"))
            }
            .buttonStyle(.plain)
            NavigationLink(value: MoreRoute.servers) {
                MoreRow(title: String(localized: "Server & Geräte"), icon: .server, tint: Theme.muted)
            }
            NavigationLink(value: MoreRoute.tools) {
                MoreRow(title: String(localized: "Werkzeuge"), symbol: "shippingbox", tint: Theme.orange)
            }
        } header: {
            SectionHeader(title: String(localized: "Server"), trailing: "\(store.servers.count)")
        }
    }

    private var viewsSection: some View {
        Section {
            NavigationLink(value: MoreRoute.dashboard) {
                MoreRow(title: String(localized: "Übersicht"), icon: .grid, tint: Theme.accent)
            }
            NavigationLink(value: MoreRoute.chats) {
                MoreRow(title: String(localized: "Chats"), icon: .chats, tint: Theme.cyan)
            }
            NavigationLink(value: MoreRoute.sessions) {
                MoreRow(title: String(localized: "Alle Sitzungen"), icon: .list, tint: Theme.purple,
                        value: "\(herdr.allAgents(store.servers).count)")
            }
            NavigationLink(value: MoreRoute.cleanup) {
                MoreRow(title: String(localized: "Aufräumen"), symbol: "sparkles", tint: Theme.orange)
            }
            Button(action: onNewChat) {
                MoreRow(title: String(localized: "Neuer Chat"), icon: .plus, tint: Theme.green)
            }
            .buttonStyle(.plain)
        } header: {
            SectionHeader(title: String(localized: "Arbeit"))
        }
    }

    private var settingsSection: some View {
        Section {
            NavigationLink(value: MoreRoute.settings) {
                MoreRow(title: String(localized: "Allgemein"), symbol: "gearshape", tint: Theme.muted)
            }
            NavigationLink(value: MoreRoute.design) {
                MoreRow(title: String(localized: "Design"), symbol: "paintpalette", tint: Theme.pink, value: designValue)
            }
            NavigationLink(value: MoreRoute.live) {
                MoreRow(title: String(localized: "Live"), symbol: "phone.bubble", tint: Theme.green,
                        value: LiveSettings.usesLocal(dictation) ? String(localized: "Lokal") : String(localized: "omp /live"))
            }
            NavigationLink(value: MoreRoute.speech) {
                MoreRow(title: String(localized: "Diktat"), symbol: "waveform", tint: Theme.green, value: dictation.engine.title)
            }
            NavigationLink(value: MoreRoute.snippets) {
                MoreRow(title: String(localized: "Prompt-Bausteine"), symbol: "text.badge.plus", tint: Theme.cyan)
            }
            NavigationLink(value: MoreRoute.notifications) {
                MoreRow(title: String(localized: "Benachrichtigungen"), icon: .bell, tint: Theme.yellow)
            }
            NavigationLink(value: MoreRoute.integrations) {
                MoreRow(title: String(localized: "Zugänge"), icon: .key, tint: Theme.yellow)
            }
            NavigationLink(value: MoreRoute.models) {
                MoreRow(title: String(localized: "Modelle"), icon: .cpu, tint: Theme.purple)
            }
        } header: {
            SectionHeader(title: String(localized: "Einstellungen"))
        }
    }

    private var hollrSection: some View {
        Section {
            NavigationLink(value: MoreRoute.news) {
                MoreRow(title: String(localized: "Neuigkeiten"), icon: .sparkle, tint: Theme.purple,
                        pill: ReleaseNotes.hasUnseen ? String(localized: "Neu") : nil)
            }
            NavigationLink(value: MoreRoute.tips) {
                MoreRow(title: String(localized: "Tipps & Tricks"), icon: .help, tint: Theme.accent)
            }
        } header: {
            SectionHeader(title: String(localized: "Über Hollr"),
                          trailing: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String)
        }
    }

    /// like Einstellungen › Design: „Automatisch“ or the chosen palette
    private var designValue: String {
        UserDefaults.standard.bool(forKey: ThemeSettings.followKey)
            ? String(localized: "Automatisch")
            : (UserDefaults.standard.string(forKey: ThemeSettings.selectedKey) ?? Palette.hollr.name)
    }

    // MARK: pages

    @ViewBuilder private func destination(_ route: MoreRoute) -> some View {
        switch route {
        case let .server(server): ServerDetailView(server: server)
        case .servers: ServersView(onPair: onPair)
        case .tools: toolsPage
        case let .toolsOn(server): ToolsView(server: server)
        case .dashboard: DashboardView(onNew: onNewChat, sheetAgent: $sheetAgent)
        case .chats:
            ChatsView(onOpen: { path.append($0) }, onStarted: { server, pane in
                Task { await herdr.started(server, pane: pane) }
                path.append("\(server.id.uuidString)|\(pane)")
            })
        case .sessions: AgentListView(onNewChat: onNewChat)
        case .cleanup: CleanupView()
        case .settings: SettingsView(onPair: onPair)
        case .design: DesignSettingsView()
        case .live: LiveSettingsView()
        case .speech: SpeechSettingsView()
        case .snippets: SnippetSettingsView()
        case .notifications: PushSettingsView()
        case .integrations: IntegrationsView()
        case .models: ModelSettingsView()
        case .news: ReleaseNotesView()
        case .tips: TipsTour(tips: Tips.all)
        }
    }

    /// Werkzeuge: one server straight to its tools, several to a choice
    @ViewBuilder private var toolsPage: some View {
        if store.servers.count == 1, let server = store.servers.first {
            ToolsView(server: server)
        } else {
            List {
                ForEach(store.servers) { server in
                    NavigationLink(value: MoreRoute.toolsOn(server)) { ServerLine(server: server) }
                }
                .listRowBackground(Theme.card)
            }
            .themedList()
            .navigationTitle("Werkzeuge")
        }
    }
}

/// A Mehr row (next-iphone-2 „Mehr“): tinted 32 pt icon tile, title, value or pill on the right.
private struct MoreRow: View {
    let title: String
    let symbol: String
    let tint: Color
    var value: String? = nil
    var pill: String? = nil

    init(title: String, symbol: String, tint: Color, value: String? = nil, pill: String? = nil) {
        self.title = title
        self.symbol = symbol
        self.tint = tint
        self.value = value
        self.pill = pill
    }

    init(title: String, icon: HIcon, tint: Color, value: String? = nil, pill: String? = nil) {
        self.init(title: title, symbol: icon.symbol, tint: tint, value: value, pill: pill)
    }

    var body: some View {
        HStack(spacing: Gap.m) {
            Image(systemName: symbol)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(tint)
                .frame(width: 32, height: 32)
                .background(tint.opacity(0.16), in: RoundedRectangle(cornerRadius: Radius.md, style: .continuous))
                .accessibilityHidden(true)
            Text(title).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
            Spacer(minLength: Gap.s)
            if let pill {
                Pill(text: pill, tint: Theme.accent)
            } else if let value {
                Text(value).font(Typo.md).foregroundStyle(Theme.muted).lineLimit(1)
            }
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
    }
}

/// A server in Mehr: initials with the connection dot, agents and spaces (or the error).
private struct ServerLine: View {
    @Environment(HerdrStore.self) private var herdr
    let server: Server

    var body: some View {
        HStack(spacing: Gap.m) {
            ServerAvatar(server: server)
            VStack(alignment: .leading, spacing: 2) {
                Text(server.label).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                if let error = herdr.errors[server.id] {
                    Text(error).font(Typo.sm).foregroundStyle(Theme.warn).lineLimit(1)
                } else {
                    Text(summary).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                }
            }
        }
        .padding(.vertical, 2)
    }

    private var summary: String {
        let agents: Int = herdr.agents(on: server).filter { $0.pane.agent != nil }.count
        let spaces: Int = (herdr.spaces[server.id] ?? []).filter { !$0.isChats && !$0.isHidden }.count
        return String(localized: "\(agents) Agents · \(spaces) Spaces")
    }
}

/// A server's initials in a circle with its connection dot (green connected, orange problem, grey not loaded yet).
struct ServerAvatar: View {
    @Environment(HerdrStore.self) private var herdr
    let server: Server

    private var initials: String {
        let words = server.label.split(whereSeparator: { $0 == " " || $0 == "-" || $0 == "_" || $0 == "." })
        let letters: String = words.count > 1 ? words.prefix(2).compactMap { $0.first }.map { String($0) }.joined()
            : String(server.label.prefix(2))
        return letters.lowercased()
    }

    private var dot: Color {
        if herdr.errors[server.id] != nil { return Theme.orange }
        return herdr.trees[server.id] == nil ? Theme.dim : Theme.green
    }

    var body: some View {
        Text(verbatim: initials)
            .font(.system(size: 13, weight: .bold))
            .foregroundStyle(Theme.fg)
            .frame(width: 36, height: 36)
            .background(Theme.raised, in: Circle())
            .overlay(alignment: .bottomTrailing) {
                Circle().fill(dot).frame(width: 10, height: 10)
                    .overlay(Circle().strokeBorder(Theme.card, lineWidth: 2))
                    .offset(x: 1, y: 1)
            }
            .accessibilityHidden(true)
    }
}
