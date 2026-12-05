import SwiftUI

extension HollrClient {
    struct PluginInfo: Decodable, Identifiable, Hashable {
        let id: String
        let name: String
        let description: String?
        let version: String?
        /// gate commands the app relays for the plugin page (manifest `host.gate`)
        let host: Host?
        let error: String?

        struct Host: Decodable, Hashable { let gate: [String] }
    }

    /// A relayed gate call: any JSON answer, handed back to the plugin page as it came.
    static func pluginGate(_ server: Server, command: String, stdin: [String: Any]) async throws -> Any {
        try await fs(server, stdin, as: AnyJSON.self, command: command).value
    }

    /// Plugins linked on the server (`hollr plugin link`).
    static func plugins(_ server: Server) async throws -> [PluginInfo] {
        struct R: Decodable { let plugins: [PluginInfo] }
        return try await fs(server, ["op": "list"], as: R.self, command: "plugins").plugins
    }

    /// What `hollr plugin update` would bring (manifest versions, upstream commits), or why it can't.
    struct PluginUpdate: Decodable, Hashable {
        let version: String
        /// manifest version on the upstream branch; nil when unknown
        let latest: String?
        /// upstream commits touching the plugin folder that are not here yet
        let behind: Int
        let available: Bool
        /// German, short: why the update can't run
        let blocked: String?
        let source: String?
    }

    /// The update state of every plugin (the server fetches each checkout's upstream); nil = hollr there answers
    /// unknown ops with the list, so it can't update plugins yet.
    static func pluginUpdates(_ server: Server) async throws -> [String: PluginUpdate]? {
        struct R: Decodable { let updates: [String: PluginUpdate]? }
        return try await fs(server, ["op": "updates"], as: R.self, command: "plugins", seconds: 45).updates
    }

    /// Fast-forwards the plugin's checkout and stops its process (the next open starts the new code).
    static func updatePlugin(_ server: Server, id: String) async throws -> PluginUpdate {
        struct R: Decodable { let update: PluginUpdate? }
        guard let update = try await fs(server, ["op": "update", "id": id], as: R.self, command: "plugins", seconds: 90).update else {
            throw HollrError.server(PluginUpdate.unsupported)
        }
        return update
    }

    /// Starts the plugin's web UI on the server if needed; the URL carries the access token in its fragment.
    static func openPlugin(_ server: Server, id: String) async throws -> URL {
        struct R: Decodable { let port: Int; let url: String }
        let r = try await fs(server, ["op": "open", "id": id], as: R.self, command: "plugins", seconds: 20)
        guard let url = URL(string: r.url) else { throw HollrError.badResponse }
        return url
    }
}

extension HollrClient.PluginUpdate {
    static var unsupported: String {
        String(localized: "Hollr auf diesem Server kann Plugins noch nicht aktualisieren – in Werkzeuge aktualisieren.")
    }

    /// the newer manifest version upstream names, else nil (the pill then counts the changes)
    var newVersion: String? {
        guard let latest, latest != version else { return nil }
        return latest
    }
}

typealias PluginInfo = HollrClient.PluginInfo
typealias PluginUpdate = HollrClient.PluginUpdate

/// A plugin updated from the list: its process was stopped, so the PluginView of that server+id reloads.
@MainActor @Observable
final class PluginUpdated {
    static let shared = PluginUpdated()

    private(set) var event: (server: Server.ID, plugin: String, serial: Int)?

    func post(server: Server.ID, plugin: String) {
        event = (server, plugin, (event?.serial ?? 0) + 1)
    }
}

/// Any JSON value, for answers the app passes through without knowing their shape.
struct AnyJSON: Decodable {
    let value: Any

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { value = NSNull() }
        else if let b = try? c.decode(Bool.self) { value = b }
        else if let n = try? c.decode(Double.self) { value = n }
        else if let s = try? c.decode(String.self) { value = s }
        else if let a = try? c.decode([AnyJSON].self) { value = a.map(\.value) }
        else { value = try c.decode([String: AnyJSON].self).mapValues(\.value) }
    }
}

/// A message from a plugin page to the app (host relay): validated here, the trust boundary, so it is tested.
enum PluginHostRequest: Equatable {
    case servers(id: String)
    case theme(id: String)
    case gate(id: String, server: String, command: String, stdin: [String: AnyHashable])
    case openSession(server: String, pane: String)
    /// the page lost its plugin server (restart, new port/token): run the normal open again
    case reopen
    /// a request with an id that can't be served – answered with an error so the page doesn't hang
    case reject(id: String, error: String)

    static func parse(_ body: Any, allowed: [String]) -> PluginHostRequest? {
        guard let m = body as? [String: Any], (m["hollr"] as? NSNumber)?.intValue == 1 else { return nil }
        func str(_ key: String, max: Int = 200) -> String? {
            guard let v = m[key] as? String, !v.isEmpty, v.count <= max else { return nil }
            return v
        }
        let type = m["type"] as? String
        if type == "reopen" { return .reopen }
        if type == "open-session" {
            guard let server = str("server"), let pane = str("pane", max: 100) else { return nil }
            return .openSession(server: server, pane: pane)
        }
        guard let id = str("id", max: 100) else { return nil }
        if type == "servers" { return .servers(id: id) }
        if type == "theme" { return .theme(id: id) }
        guard type == "gate" else { return nil }
        guard let server = str("server"), let command = str("command", max: 40) else {
            return .reject(id: id, error: "Ungültige Anfrage")
        }
        guard allowed.contains(command) else {
            return .reject(id: id, error: "Gate-Befehl \(command) ist für dieses Plugin nicht freigegeben")
        }
        let raw = m["stdin"] ?? [String: Any]()
        guard let stdin = raw as? [String: Any], let hashable = stdin as? [String: AnyHashable] else {
            return .reject(id: id, error: "stdin muss ein Objekt sein")
        }
        return .gate(id: id, server: server, command: command, stdin: hashable)
    }
}

extension Palette {
    /// The colour variables a plugin page mirrors (same names and mixes as the desktop app's theme.ts), so the
    /// page looks like the rest of Hollr. A theme switch rebuilds the view tree (`ThemedRoot` .id), the page asks again.
    var hostTheme: [String: Any] {
        func hex(_ v: UInt32) -> String { String(format: "#%06X", v) }
        let vars: [String: String] = [
            "bg": hex(bg), "side": hex(isDark ? Palette.mix(bg, surface, 0.5) : surface), "card": hex(surface),
            "raised": hex(raised), "fg": hex(fg), "muted": hex(muted), "dim": hex(Palette.mix(dim, muted, 0.6)),
            "border": hex(border), "accent": hex(accent), "red": hex(red), "green": hex(green), "yellow": hex(yellow),
            "orange": hex(orange), "purple": hex(purple), "cyan": hex(cyan), "pink": hex(pink), "blue": hex(blue),
        ]
        return ["dark": isDark, "vars": vars]
    }
}

/// Einstellungen' own navigation: the plugins, and one of them open
enum SettingsRoute: Hashable {
    case plugins
    case plugin(PluginRoute)
}

struct PluginRoute: Hashable {
    let server: Server
    let plugin: PluginInfo
    /// board ticket to show (`<KEY>:<n>` / `:<n>`, „Im Board zeigen“): fragment `open=` on the first load
    var open: String? = nil
    /// `owner/name` with an issue `open` (`:<n>`): fragment `repo=`
    var repo: String? = nil
}

/// The plugins of every paired server; a plugin opens its own web UI (PluginView). Updates are asked for after
/// the list (the server fetches git upstreams), so the list never waits for them.
struct PluginsView: View {
    @Environment(ServerStore.self) private var store
    @State private var loads: [Server.ID: Load] = [:]
    @State private var updates: [Server.ID: Updates] = [:]
    /// row keys (`server|plugin`) with an update running
    @State private var updating: Set<String> = []
    /// row key → version just updated to, shown for a few seconds
    @State private var updated: [String: String] = [:]
    @State private var updateErrors: [String: String] = [:]

    private enum Load {
        case loaded([PluginInfo])
        case tooOld
        case failed(String)
    }

    private enum Updates {
        case known([String: PluginUpdate])
        /// hollr there answers `updates` with the plain list
        case unsupported
    }

    var body: some View {
        List {
            ForEach(store.servers) { server in
                Section {
                    rows(server)
                } header: {
                    SectionHeader(title: server.label, dot: dot(loads[server.id]))
                }
            }
        }
        .themedList()
        .navigationTitle("Plugins")
        .task { await reload() }
        .refreshable { await reload() }
    }

    @ViewBuilder private func rows(_ server: Server) -> some View {
        switch loads[server.id] {
        case nil:
            Text("Lade …").foregroundStyle(Theme.muted).listRowBackground(Theme.card)
        case .tooOld:
            FootNote(String(localized: "Hollr auf diesem Server ist zu alt für Plugins – in Werkzeuge aktualisieren."))
        case let .failed(message):
            FootNote(message)
        case let .loaded(plugins) where plugins.isEmpty:
            FootNote(String(localized: "Keine Plugins. Auf dem Server: hollr plugin link <ordner>"))
        case let .loaded(plugins):
            // ids unique in the whole List: the same plugin can be linked on several servers
            ForEach(plugins.map { PluginItem(id: "\(server.id.uuidString)|\($0.id)", plugin: $0) }) { item in
                let update = updateInfo(server, item.plugin.id)
                let extra = hasUpdateRow(item.id, update)
                Group {
                    if item.plugin.error == nil {
                        NavigationLink(value: SettingsRoute.plugin(PluginRoute(server: server, plugin: item.plugin))) { PluginRow(plugin: item.plugin) }
                    } else {
                        PluginRow(plugin: item.plugin)
                    }
                }
                .listRowBackground(Theme.card)
                .listRowSeparator(extra ? .hidden : .automatic, edges: .bottom)
                // own row under the plugin: its button doesn't fight the NavigationLink for taps
                if extra {
                    updateRow(server, item, update)
                        .listRowBackground(Theme.card)
                        .listRowSeparator(.hidden, edges: .top)
                }
            }
            if case .unsupported = updates[server.id] {
                FootNote(PluginUpdate.unsupported)
            }
        }
    }

    private func updateInfo(_ server: Server, _ id: String) -> PluginUpdate? {
        guard case let .known(map) = updates[server.id] else { return nil }
        return map[id]
    }

    private func hasUpdateRow(_ key: String, _ update: PluginUpdate?) -> Bool {
        if updated[key] != nil || updateErrors[key] != nil { return true }
        guard let update else { return false }
        return update.available || (update.behind > 0 && update.blocked != nil)
    }

    @ViewBuilder private func updateRow(_ server: Server, _ item: PluginItem, _ update: PluginUpdate?) -> some View {
        VStack(alignment: .leading, spacing: Gap.xs) {
            if let version = updated[item.id] {
                Text("Aktualisiert auf v\(version)").font(Typo.sm).foregroundStyle(Theme.green)
            } else if let update, update.available {
                let running = updating.contains(item.id)
                HStack(spacing: Gap.s) {
                    UpdatePill(update: update)
                    Spacer(minLength: 0)
                    Button { Task { await runUpdate(server, item) } } label: {
                        HStack(spacing: 6) {
                            if running { Spinner(color: Theme.onAccent, size: 13) }
                            running ? Text("Aktualisiert …") : Text("Aktualisieren")
                        }
                    }
                    .buttonStyle(.hollr(.primary, small: true))
                    .disabled(running)
                }
            } else if let update, update.behind > 0, let blocked = update.blocked {
                Group {
                    if let version = update.newVersion {
                        Text("Update v\(version) nicht möglich: \(blocked)")
                    } else {
                        Text("Update nicht möglich: \(blocked)")
                    }
                }
                .font(Typo.sm).foregroundStyle(Theme.orange.opacity(0.8))
            }
            if updated[item.id] == nil, let error = updateErrors[item.id] {
                Text(error).font(Typo.sm).foregroundStyle(Theme.red)
            }
        }
        .padding(.vertical, 2)
    }

    private struct PluginItem: Identifiable {
        let id: String
        let plugin: PluginInfo
    }

    private func dot(_ load: Load?) -> Color {
        switch load {
        case nil: return Theme.dim
        case .loaded: return Theme.live
        case .tooOld, .failed: return Theme.red
        }
    }

    private func reload() async {
        await withTaskGroup(of: (Server, Load).self) { group in
            for server in store.servers {
                group.addTask { (server, await Self.load(server)) }
            }
            for await (server, load) in group {
                loads[server.id] = load
                if case let .loaded(plugins) = load, !plugins.isEmpty { Task { await checkUpdates(server) } }
            }
        }
    }

    nonisolated private static func load(_ server: Server) async -> Load {
        do {
            return .loaded(try await HollrClient.plugins(server))
        } catch HollrError.server("not_allowed") {
            return .tooOld
        } catch {
            return .failed(error.localizedDescription)
        }
    }

    private func checkUpdates(_ server: Server) async {
        do {
            updates[server.id] = try await HollrClient.pluginUpdates(server).map(Updates.known) ?? .unsupported
        } catch {
            // no answer this time: no update UI; the list itself shows a server that is down
            updates[server.id] = nil
        }
    }

    private func runUpdate(_ server: Server, _ item: PluginItem) async {
        updating.insert(item.id)
        updateErrors[item.id] = nil
        do {
            let result = try await HollrClient.updatePlugin(server, id: item.plugin.id)
            updating.remove(item.id)
            if case var .known(map) = updates[server.id] {
                map[item.plugin.id] = result
                updates[server.id] = .known(map)
            }
            updated[item.id] = result.version
            PluginUpdated.shared.post(server: server.id, plugin: item.plugin.id)
            loads[server.id] = await Self.load(server)
            await checkUpdates(server)
            try? await Task.sleep(for: .seconds(4))
            if updated[item.id] == result.version { updated[item.id] = nil }
        } catch {
            updating.remove(item.id)
            if case let HollrError.server(message) = error, message == PluginUpdate.unsupported {
                updates[server.id] = .unsupported
            }
            updateErrors[item.id] = error.localizedDescription
        }
    }
}

/// „Update v0.4.0“, or the number of upstream changes when the manifest version didn't move.
private struct UpdatePill: View {
    let update: PluginUpdate

    var body: some View {
        Group {
            if let version = update.newVersion {
                Text("Update v\(version)")
            } else if update.behind == 1 {
                Text("Update · 1 Änderung")
            } else {
                Text("Update · \(update.behind) Änderungen")
            }
        }
        .font(Typo.xs.weight(.semibold))
        .foregroundStyle(Theme.accent)
        .lineLimit(1)
        .padding(.horizontal, 8).padding(.vertical, 1)
        .background(Theme.accent.opacity(0.18), in: Capsule())
    }
}

private struct PluginRow: View {
    let plugin: PluginInfo

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(plugin.name).font(Typo.md).foregroundStyle(plugin.error == nil ? Theme.fg : Theme.dim)
            if let version = plugin.version {
                Text(verbatim: "v\(version)").font(Typo.sm).foregroundStyle(Theme.dim)
            }
            if let error = plugin.error {
                Text(error).font(Typo.sm).foregroundStyle(Theme.red)
            } else if let description = plugin.description {
                Text(description).font(Typo.sm).foregroundStyle(Theme.muted)
            }
        }
        .padding(.vertical, 2)
    }
}

/// A plugin's web UI, embedded through the SSH tunnel. Its URL carries a token: not kept in the recent list,
/// links to public pages open in Safari.
struct PluginView: View {
    let server: Server
    let plugin: PluginInfo
    var ticket: String? = nil
    var repo: String? = nil
    /// whether the fragment already carried `open` (a reload doesn't repeat it)
    @State private var opened = false
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @State private var model = BrowserModel(start: nil, remembers: false, popupsOutside: true, hostBridge: true)
    @State private var openError: String?
    @State private var opening = false
    @State private var lastReopen = Date.distantPast
    @Environment(\.bottomBarTop) private var barTop
    /// the bottom of the space the page gets (global y)
    @State private var pageBottom: CGFloat = 0

    var body: some View {
        Group {
            if let message = openError ?? model.error {
                EmptyState(icon: .alert, title: String(localized: "Plugin nicht erreichbar"), text: message) {
                    Button(String(localized: "Erneut versuchen")) { Task { await open() } }
                        .buttonStyle(.hollr(.primary, small: true))
                }
                .frame(maxHeight: .infinity)
            } else {
                // the page lays out to its own viewport, its foot („+ Bereit“) at the bottom: whatever of it the tab
                // bar would cover stays free, so the foot sits above the bar (a list would scroll under it instead)
                ZStack {
                    WebViewHost(model: model)
                        .padding(.bottom, barTop.isFinite ? max(0, pageBottom - barTop) : 0)
                }
                .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { pageBottom = $0 }
            }
        }
        .themedPage()
        .navigationTitle(plugin.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await open() } } label: {
                    if opening { Spinner(color: Theme.muted, size: 16) } else { Image(.refresh) }
                }
                .buttonStyle(.icon())
                .disabled(opening)
                .accessibilityLabel("Neu laden")
            }
        }
        .task {
            model.onHostMessage = { body in handleHost(body) }
            model.configure(servers: [server])
            await open()
        }
        // „Im Board zeigen“ while this board is on screen: an `open` event instead of a reload
        .onChange(of: BoardLink.shared.event?.serial) { _, _ in
            guard let event = BoardLink.shared.event, event.server == server.id else { return }
            BoardLink.shared.event = nil
            var data: [String: Any] = ["ticket": event.ticket]
            if let repo = event.repo { data["repo"] = repo }
            model.replyToHost(["hollr": 1, "event": "open", "data": data])
        }
        // this plugin was updated from the list: its old process is gone, open the new one
        .onChange(of: PluginUpdated.shared.event?.serial) { _, _ in
            guard let event = PluginUpdated.shared.event, event.server == server.id, event.plugin == plugin.id else { return }
            Task { await open() }
        }
    }

    /// Host relay (contract B): servers, allowlisted gate calls (in parallel, answered by id), opening a session.
    private func handleHost(_ body: Any) {
        guard let request = PluginHostRequest.parse(body, allowed: plugin.host?.gate ?? []) else { return }
        let model = model
        func reply(_ id: String, _ result: Result<Any, Error>) {
            switch result {
            case let .success(data): model.replyToHost(["hollr": 1, "id": id, "ok": true, "data": data])
            case let .failure(error): model.replyToHost(["hollr": 1, "id": id, "ok": false, "error": error.localizedDescription])
            }
        }
        switch request {
        case let .openSession(serverId, pane):
            guard let target = store.servers.first(where: { $0.id.uuidString == serverId }) else { return }
            PushManager.shared.openRequest = (target.hostFingerprint, pane)
        case .reopen:
            guard !opening, Date().timeIntervalSince(lastReopen) >= 10 else { return }
            lastReopen = Date()
            Task { await open() }
        case let .reject(id, error):
            model.replyToHost(["hollr": 1, "id": id, "ok": false, "error": error])
        case let .theme(id):
            reply(id, .success(Palette.current.hostTheme))
        case let .servers(id):
            let list: [[String: Any]] = store.servers.map {
                ["id": $0.id.uuidString, "label": $0.label, "self": $0.id == server.id, "online": herdr.errors[$0.id] == nil]
            }
            reply(id, .success(list))
        case let .gate(id, serverId, command, stdin):
            guard let target = store.servers.first(where: { $0.id.uuidString == serverId }) else {
                return model.replyToHost(["hollr": 1, "id": id, "ok": false, "error": "Unbekannter Server"])
            }
            Task {
                do {
                    reply(id, .success(try await HollrClient.pluginGate(target, command: command, stdin: stdin)))
                } catch {
                    reply(id, .failure(error))
                }
            }
        }
    }

    private func open() async {
        opening = true
        defer { opening = false }
        openError = nil
        do {
            let url = try await HollrClient.openPlugin(server, id: plugin.id)
            model.open(GrillLabel.url(url, opening: opened ? nil : ticket, repo: repo))
            opened = true
        } catch {
            openError = error.localizedDescription
        }
    }
}
