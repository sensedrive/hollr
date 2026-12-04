import Foundation

/// „Läufe & Grills“ across machines (desktop views/spaces/sandcastle.svelte.ts): what each server's `sandcastle` gate
/// reports about its runs and grills (step, progress, waiting), and titles looked up in the Sandcastle plugin – a
/// ticket's JIRA summary, a grill's GitHub issue.
@MainActor @Observable
final class LaeufeStore {
    static let shared = LaeufeStore()

    /// per server: the gate's runs and grills (absent: not loaded, or a server without that gate)
    private(set) var live: [UUID: SandcastleLive] = [:]
    private var looked: [String: String] = [:]
    /// asked already (not observed: written while the list renders)
    @ObservationIgnored private var asked = Set<String>()
    /// the plugin's projects: name → owner/repo; nil until loaded
    @ObservationIgnored private var slugs: [String: String]?

    /// Reloads the runs and grills of the given (reachable) servers; offline or an older server keeps what the spaces
    /// know.
    func refresh(_ servers: [Server]) async {
        for server in servers {
            if let r = try? await HollrClient.fs(server, ["op": "status"], as: SandcastleLive.self, command: "sandcastle") {
                if live[server.id] != r { live[server.id] = r }
            }
        }
    }

    /// The entries of `servers` by section; hidden spaces only while they wait for you, like the Spaces list.
    func sections(_ servers: [Server], herdr: HerdrStore) -> [HollrSection: [HollrEntry]] {
        let entries: [HollrEntry] = servers.flatMap { server -> [HollrEntry] in
            let refs = herdr.agents(on: server)
            let status: (Space) -> String = { urgentStatus(of: $0, in: refs, herdr: herdr) }
            let spaces = (herdr.spaces[server.id] ?? []).filter { sp in
                guard let origin = sp.origin, origin != "chat" else { return false }
                return !sp.isHidden || status(sp) == "blocked"
            }
            guard !spaces.isEmpty else { return [] }
            return LaeufeGrills.entries(server: server.id, spaces: spaces, statusOf: status, live: live[server.id],
                                        panesOf: { sp in refs.filter { $0.workspaceId == sp.id }.map(\.pane.pane) })
        }
        return LaeufeGrills.bySection(entries)
    }

    /// What the list shows of an entry (LaeufeGrills.entryTitle); a name without words of its own takes its first
    /// ticket's JIRA summary, a grill's also its GitHub issue's title – looked up once, shown when they arrive.
    func title(_ e: HollrEntry, servers: [Server]) -> EntryTitle {
        let own = LaeufeGrills.entryTitle(e)
        if !own.summary.isEmpty { return own }
        let slug = e.grill?.slug ?? e.run?.slug
        var ticket: String?
        if let key = own.keys.first {
            let project = e.project
            ticket = lookedUp("jira:\(key)") { [weak self] in
                guard let self else { return nil }
                var s = slug
                if s == nil, let project { s = await self.slug(of: project, servers: servers) }
                guard let s else { return nil }
                let r: TicketAnswer? = await self.pluginApi("/api/jira/issue?slug=\(Self.encoded(s))&key=\(Self.encoded(key))", servers: servers)
                return r?.ticket?.summary
            }
        }
        var issue: String?
        if let g = e.grill, let gslug = g.slug, let n = g.n {
            issue = lookedUp("issue:\(gslug)#\(n)") { [weak self] in
                let r: IssueAnswer? = await self?.pluginApi("/api/issue?slug=\(Self.encoded(gslug))&n=\(n)", servers: servers)
                return r?.title
            }
        }
        return LaeufeGrills.entryTitle(e, ticket: ticket, issue: issue)
    }

    /// `key`'s title once known; the first call starts `find`
    private func lookedUp(_ key: String, find: @escaping @MainActor () async -> String?) -> String? {
        if asked.insert(key).inserted {
            Task { [weak self] in
                if let title = await find() { self?.looked[key] = title }
            }
        }
        return looked[key]
    }

    private func pluginApi<T: Decodable>(_ path: String, servers: [Server]) async -> T? {
        guard let first = servers.first,
              let target = await BoardLink.shared.target(prefer: first, servers: servers) else { return nil }
        return try? await HollrClient.fs(target.0, ["op": "api", "id": "sandcastle", "path": path], as: T.self, command: "plugins")
    }

    private func slug(of project: String, servers: [Server]) async -> String? {
        if slugs == nil {
            // offline: nil, asked again next time
            guard let r: ProjectsAnswer = await pluginApi("/api/projects", servers: servers) else { return nil }
            slugs = Dictionary((r.projects ?? []).map { ($0.name, $0.slug) }, uniquingKeysWith: { a, _ in a })
        }
        return slugs?[project]
    }

    /// like JS encodeURIComponent
    private static func encoded(_ s: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-_.!~*'()")
        return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
    }
}

/// the Sandcastle plugin's answers used here
private struct TicketAnswer: Decodable {
    let ticket: Ticket?
    struct Ticket: Decodable { let summary: String? }
}

private struct IssueAnswer: Decodable { let title: String? }

private struct ProjectsAnswer: Decodable {
    let projects: [Project]?
    struct Project: Decodable { let slug: String; let name: String }
}
