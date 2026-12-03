import SwiftUI

/// Suche (iPhone tab): the sessions, spaces and servers the app knows, filtered as you type – case and accents
/// don't matter. A session opens as the chat sheet, a space in the Spaces tab, a server its own page here.
struct SearchView: View {
    /// a session (agent id "serverUUID|pane")
    let onOpenSession: (String) -> Void
    let onOpenSpace: (SpaceRoute) -> Void
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @State private var query = ""
    @State private var scope: Scope = .all

    enum Scope: CaseIterable {
        case all, sessions, spaces, servers

        var title: String {
            switch self {
            case .all: return String(localized: "Alles")
            case .sessions: return String(localized: "Sitzungen")
            case .spaces: return String(localized: "Spaces")
            case .servers: return String(localized: "Server")
            }
        }
    }

    private struct SpaceHit: Identifiable {
        let server: Server
        let space: Space
        var id: String { "\(server.id.uuidString)|\(space.id)" }
    }

    private var needle: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        let q: String = needle
        let sessions: [AgentRef] = q.isEmpty || !shows(.sessions) ? [] : sessionHits(q)
        let spaces: [SpaceHit] = q.isEmpty || !shows(.spaces) ? [] : spaceHits(q)
        let servers: [Server] = q.isEmpty || !shows(.servers) ? [] : serverHits(q)
        List {
            Group {
                scopes
                if q.isEmpty {
                    EmptyState(icon: .search, title: String(localized: "Suchen"),
                               text: String(localized: "Sitzungen, Spaces und Server – auf allen gekoppelten Rechnern."))
                        .listRowBackground(Color.clear)
                } else if sessions.isEmpty && spaces.isEmpty && servers.isEmpty {
                    EmptyState(icon: .search, title: String(localized: "Nichts gefunden"),
                               text: String(localized: "Kein Treffer für „\(q)“."))
                        .listRowBackground(Color.clear)
                }
                if !sessions.isEmpty {
                    Section {
                        ForEach(sessions) { ref in sessionRow(ref, q) }
                    } header: {
                        SectionHeader(title: String(localized: "Sitzungen"), trailing: "\(sessions.count)")
                    }
                }
                if !spaces.isEmpty {
                    Section {
                        ForEach(spaces) { hit in spaceRow(hit, q) }
                    } header: {
                        SectionHeader(title: String(localized: "Spaces"), trailing: "\(spaces.count)")
                    }
                }
                if !servers.isEmpty {
                    Section {
                        ForEach(servers) { server in serverRow(server, q) }
                    } header: {
                        SectionHeader(title: String(localized: "Server"), trailing: "\(servers.count)")
                    }
                }
            }
            .listRowBackground(Theme.card)
        }
        .themedList()
        .navigationTitle("Suche")
        .navigationBarTitleDisplayMode(.large)
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always),
                    prompt: Text("Sitzungen, Spaces, Server"))
        .autocorrectionDisabled()
        .textInputAutocapitalization(.never)
        .navigationDestination(for: Server.self) { ServerDetailView(server: $0) }
    }

    private func shows(_ kind: Scope) -> Bool { scope == .all || scope == kind }

    // MARK: matching

    private func matches(_ q: String, _ fields: [String?]) -> Bool {
        fields.contains { $0?.localizedStandardContains(q) == true }
    }

    private func sessionHits(_ q: String) -> [AgentRef] {
        herdr.allAgents(store.servers, includeShells: true).filter { ref in
            matches(q, [ref.chatTitle, ref.place, ref.pane.folder, ref.pane.cwd, ref.pane.agentName,
                        ref.server.label, herdr.branch(of: ref)])
        }
    }

    private func spaceHits(_ q: String) -> [SpaceHit] {
        store.servers.flatMap { server in
            (herdr.spaces[server.id] ?? [])
                .filter { !$0.isChats && matches(q, [$0.label, $0.folder, $0.root, $0.repo, $0.git?.branch]) }
                .map { SpaceHit(server: server, space: $0) }
        }
    }

    private func serverHits(_ q: String) -> [Server] {
        store.servers.filter { server in
            matches(q, [server.label, server.displayAddress]) || server.addresses.contains { $0.localizedStandardContains(q) }
        }
    }

    /// the first match tinted like the design's search hits
    private func highlighted(_ text: String, _ q: String) -> AttributedString {
        var out = AttributedString(text)
        if let range = out.range(of: q, options: [.caseInsensitive, .diacriticInsensitive]) {
            out[range].backgroundColor = Theme.accentSoft
            out[range].foregroundColor = Theme.fg
        }
        return out
    }

    // MARK: rows

    private var scopes: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Gap.s) {
                ForEach(Scope.allCases, id: \.self) { item in
                    let on = scope == item
                    Button { scope = item } label: {
                        Text(item.title)
                            .font(Typo.note.weight(.semibold))
                            .foregroundStyle(on ? Theme.fg : Theme.muted)
                            .padding(.horizontal, Gap.m)
                            .frame(height: Metric.control)
                            .background(on ? Theme.raised : Theme.card, in: Capsule())
                            .overlay(Capsule().strokeBorder(on ? Theme.borderStrong : Theme.border, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? [.isSelected] : [])
                }
            }
            .padding(.vertical, 2)
        }
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
    }

    private func sessionRow(_ ref: AgentRef, _ q: String) -> some View {
        let status: String = herdr.shownStatus(ref)
        let state = PaneState(status: status, agent: ref.pane.agent != nil)
        let place: String = store.servers.count > 1 ? "\(ref.server.label) · \(ref.place)" : ref.place
        return Button { onOpenSession(ref.id) } label: {
            HStack(spacing: Gap.m) {
                AgentBadge(pane: ref.pane, large: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(highlighted(ref.chatTitle, q)).font(Typo.md.weight(.semibold)).lineLimit(1)
                    Text(highlighted(place, q)).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: Gap.s)
                if ref.pane.agent != nil {
                    Pill(text: state.label, tint: state == .idle ? nil : state.color)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func spaceRow(_ hit: SpaceHit, _ q: String) -> some View {
        let tint: Color = Theme.identity(hit.space.label)
        let detail: String = [store.servers.count > 1 ? hit.server.label : nil, hit.space.git?.branch, hit.space.root]
            .compactMap { $0 }.joined(separator: " · ")
        return Button { onOpenSpace(SpaceRoute(server: hit.server, space: hit.space)) } label: {
            HStack(spacing: Gap.m) {
                Text(verbatim: String(hit.space.label.prefix(1)).uppercased())
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(tint)
                    .frame(width: 38, height: 38)
                    .background(tint.opacity(0.16), in: RoundedRectangle(cornerRadius: Radius.md, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(highlighted(hit.space.label, q)).font(Typo.md.weight(.semibold)).lineLimit(1)
                    Text(highlighted(detail, q)).font(Typo.monoXS).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: Gap.s)
                IconView(.chevronRight, size: 12).foregroundStyle(Theme.dim)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func serverRow(_ server: Server, _ q: String) -> some View {
        NavigationLink(value: server) {
            HStack(spacing: Gap.m) {
                ServerAvatar(server: server)
                VStack(alignment: .leading, spacing: 2) {
                    Text(highlighted(server.label, q)).font(Typo.md.weight(.semibold)).lineLimit(1)
                    Text(highlighted(server.displayAddress, q)).font(Typo.monoXS).foregroundStyle(Theme.muted).lineLimit(1)
                }
            }
        }
    }
}
