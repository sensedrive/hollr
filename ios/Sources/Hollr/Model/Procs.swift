import Foundation
import Observation

// „Aufräumen · Prozesse“: memory and the processes that take it (`procs` gate, server/src/procs.ts). The JSON shapes
// mirror the server; the grouping, the filter and the memory bar's parts follow the desktop app
// (desktop/src/lib/views/cleanup/procs/procs.ts, labels.ts).

enum ProcGroup: String, CaseIterable, Hashable {
    case agents, dev, browser, containers, other

    var label: String {
        switch self {
        case .agents: return String(localized: "Agenten")
        case .dev: return String(localized: "Dev-Server")
        case .browser: return String(localized: "Browser für Tests")
        case .containers: return String(localized: "Container")
        case .other: return String(localized: "Sonstige große")
        }
    }

    /// the chips' short names
    var chip: String {
        switch self {
        case .agents: return String(localized: "Agenten")
        case .dev: return String(localized: "Dev-Server")
        case .browser: return String(localized: "Browser")
        case .containers: return String(localized: "Container")
        case .other: return String(localized: "Sonstige")
        }
    }
}

struct ProcMemory: Codable, Hashable {
    let total: Double
    let used: Double
    let available: Double
    var app: Double? = nil
    var wired: Double? = nil
    var compressed: Double? = nil
    var cached: Double? = nil
    let swapTotal: Double
    let swapUsed: Double
    /// normal | warn | critical
    let pressure: String
}

struct ProcGroupSum: Codable, Hashable {
    let rss: Double
    let count: Int
}

/// Ending one, as its row shows it.
struct ProcJobView: Codable, Hashable {
    /// ending | done | failed
    let phase: String
    /// TERM | KILL
    let signal: String
    let startedAt: Double
    let at: Double
    var error: String? = nil
    /// pids still running when it gave up
    var left: [Int]? = nil
}

struct ProcMember: Codable, Hashable {
    let pid: Int
    let rss: Double
    let name: String
}

struct ProcSpace: Codable, Hashable {
    let id: String
    let label: String
}

struct ProcEntry: Codable, Hashable, Identifiable {
    let pid: Int
    /// ms: when it started (identifies it with the pid – pids are reused)
    let started: Double
    /// agents | dev | browser | containers | other
    let group: String
    let name: String
    let command: String
    /// bytes of all its processes
    let rss: Double
    let cpu: Double
    /// seconds
    let uptime: Double
    /// its processes, itself included
    let count: Int
    let members: [ProcMember]
    var cwd: String? = nil
    var project: String? = nil
    var space: ProcSpace? = nil
    var pane: String? = nil
    var title: String? = nil
    let ports: [Int]
    var service: String? = nil
    var daemon: Bool? = nil
    /// the agent of an open session: ending it is said loudly (and sent with `agent: true`)
    var session: Bool? = nil
    var detached: Bool? = nil
    /// cwd-gone | orphan | no-pane | no-space | zombie
    var leftover: String? = nil
    /// self | hollr | herdr | sshd | docker | system | user | zombie
    var protected: String? = nil
    var ppid: Int? = nil
    var job: ProcJobView? = nil

    var id: Int { pid }
    var kind: ProcGroup { ProcGroup(rawValue: group) ?? .other }
    var isSession: Bool { session == true }
}

/// a docker compose project (or a single container) with what its containers take
struct ProcStack: Codable, Hashable, Identifiable {
    let name: String
    var compose: String? = nil
    let containers: Int
    let rss: Double
    let cpu: Double
    let ports: [Int]
    var uptime: Double? = nil

    var id: String { name }
}

/// an ending as the scan lists it
struct ProcJob: Codable, Hashable {
    let pid: Int
    let started: Double
    let name: String
    let signal: String
    let phase: String
    let startedAt: Double
    let at: Double
    let rss: Double
    var error: String? = nil
    var left: [Int]? = nil

    var view: ProcJobView { ProcJobView(phase: phase, signal: signal, startedAt: startedAt, at: at, error: error, left: left) }
}

struct ProcsScan: Codable, Equatable {
    let host: String
    let at: Double
    let platform: String
    let memory: ProcMemory
    /// bytes and process count per group, over every process of the machine
    let groups: [String: ProcGroupSum]
    let entries: [ProcEntry]
    let containers: [ProcStack]
    var dockerVm: Double? = nil
    let jobs: [ProcJob]

    func sum(_ g: ProcGroup) -> ProcGroupSum { groups[g.rawValue] ?? ProcGroupSum(rss: 0, count: 0) }
}

struct ProcEnded: Decodable {
    let ok: Bool
    let job: ProcJob
}

extension HollrClient {
    /// A server without the `procs` command answers `HollrError.server("not_allowed")`.
    static func procs(_ server: Server) async throws -> ProcsScan {
        try await fs(server, ["op": "scan"], as: ProcsScan.self, command: "procs")
    }

    /// Checks at once (a refusal throws), then the server signals it in the background; `agent` only after the app said
    /// that this is the agent of an open session, `KILL` only after a failed TERM and a second confirmation.
    static func endProc(_ server: Server, pid: Int, started: Double, kill: Bool, agent: Bool) async throws -> ProcJob {
        var body: [String: Any] = ["op": "end", "pid": pid, "started": started, "signal": kill ? "KILL" : "TERM"]
        if agent { body["agent"] = true }
        return try await fs(server, body, as: ProcEnded.self, command: "procs", seconds: 60).job
    }

    static func dismissProc(_ server: Server, pid: Int) async throws {
        struct R: Decodable { let ok: Bool? }
        _ = try await fs(server, ["op": "dismiss", "pid": pid], as: R.self, command: "procs")
    }
}

// MARK: - filters, groups, the memory bar (desktop procs.ts)

/// Alle · Verwaist · one group
enum ProcFilter: Hashable {
    case all, leftover
    case group(ProcGroup)

    func matches(_ e: ProcEntry) -> Bool {
        switch self {
        case .all: return true
        case .leftover: return e.leftover != nil
        case let .group(g): return e.kind == g
        }
    }
}

/// the rows of a group (biggest first) and its numbers over the whole machine
struct ProcGroupView: Identifiable {
    let id: ProcGroup
    let rows: [ProcEntry]
    let rss: Double
    let count: Int
}

struct ProcCounts: Equatable {
    var all = 0
    var leftover = 0
    var groups: [ProcGroup: Int] = [:]

    subscript(_ f: ProcFilter) -> Int {
        switch f {
        case .all: return all
        case .leftover: return leftover
        case let .group(g): return groups[g] ?? 0
        }
    }
}

/// one part of the memory bar
enum ProcMemoryPart: Hashable {
    case group(ProcGroup)
    /// what the system holds beyond the groups (kernel, wired, compressed)
    case system
    case available
}

/// a part of the memory bar and its bytes
struct ProcMemorySlice: Identifiable, Hashable {
    let id: ProcMemoryPart
    let bytes: Double
}

/// why an entry looks left over, as its row says it
enum ProcLeftoverText: Hashable {
    case worktreeGone, folderGone, parentGone, noPane, noSpace, zombie

    var text: String {
        switch self {
        case .worktreeGone: return String(localized: "Worktree gelöscht")
        case .folderGone: return String(localized: "Ordner gelöscht")
        case .parentGone: return String(localized: "Elternprozess beendet")
        case .noPane: return String(localized: "kein Pane")
        case .noSpace: return String(localized: "kein Space offen")
        case .zombie: return String(localized: "Zombie")
        }
    }
}

enum Procs {
    /// the groups by what they take – „Sonstige“ always last; rows only those the filter lets through
    static func groups(entries: [ProcEntry], sums: [String: ProcGroupSum], filter: ProcFilter) -> [ProcGroupView] {
        ProcGroup.allCases.map { g in
            ProcGroupView(id: g,
                          rows: entries.filter { $0.kind == g && filter.matches($0) }.sorted { $0.rss > $1.rss },
                          rss: sums[g.rawValue]?.rss ?? 0,
                          count: sums[g.rawValue]?.count ?? 0)
        }
        .sorted { a, b in
            let oa = a.id == .other, ob = b.id == .other
            if oa != ob { return ob }
            return a.rss > b.rss
        }
    }

    /// the chips' counts: rows per group, leftovers
    static func counts(_ entries: [ProcEntry]) -> ProcCounts {
        var c = ProcCounts()
        c.all = entries.count
        for g in ProcGroup.allCases { c.groups[g] = 0 }
        for e in entries {
            c.groups[e.kind, default: 0] += 1
            if e.leftover != nil { c.leftover += 1 }
        }
        return c
    }

    /// bytes the leftovers would free
    static func leftoverRss(_ entries: [ProcEntry]) -> Double {
        entries.reduce(0) { $0 + ($1.leftover != nil ? $1.rss : 0) }
    }

    /// The memory bar: the groups' RSS, then what the system itself holds (used minus the groups – RSS counts shared
    /// pages more than once, so the groups are scaled down when they add up to more than used), then what is available.
    static func memoryParts(_ m: ProcMemory, _ sums: [String: ProcGroupSum]) -> [ProcMemorySlice] {
        let sum: Double = ProcGroup.allCases.reduce(0) { $0 + (sums[$1.rawValue]?.rss ?? 0) }
        let scale = sum > m.used && sum > 0 ? m.used / sum : 1
        var parts = ProcGroup.allCases.map { ProcMemorySlice(id: .group($0), bytes: (sums[$0.rawValue]?.rss ?? 0) * scale) }
        parts.append(ProcMemorySlice(id: .system, bytes: Swift.max(0, m.used - sum * scale)))
        parts.append(ProcMemorySlice(id: .available, bytes: m.available))
        return parts
    }

    /// a ports list for a line: the first few and how many more
    static func portsText(_ ports: [Int], room: Int = 3) -> (shown: [Int], more: Int) {
        (Array(ports.prefix(room)), Swift.max(0, ports.count - room))
    }

    /// „2, 3 + 4“ for the confirmation
    static func portList(_ ports: [Int]) -> String {
        ports.count > 3 ? ports.prefix(2).map(String.init).joined(separator: ", ") + " + \(ports.count - 2)"
                        : ports.map(String.init).joined(separator: ", ")
    }

    /// where an entry belongs: „tendr · 3653“
    static func place(_ e: ProcEntry) -> String { e.project ?? e.space?.label ?? "" }

    /// why it looks left over; a deleted folder of a tool's worktree is a deleted worktree
    static func leftover(_ why: String, cwd: String?) -> ProcLeftoverText {
        switch why {
        case "cwd-gone": return (cwd ?? "").contains("/worktrees/") ? .worktreeGone : .folderGone
        case "orphan": return .parentGone
        case "no-pane": return .noPane
        case "no-space": return .noSpace
        default: return .zombie
        }
    }

    /// why it has no „Beenden“; nil = it may end
    static func protection(_ e: ProcEntry) -> String? {
        guard let p = e.protected else { return nil }
        switch p {
        case "zombie":
            let parent = e.ppid.map { String($0) } ?? "?"
            return String(localized: "Ein Zombie – nur sein Elternprozess (PID \(parent)) kann ihn abräumen")
        case "self": return String(localized: "Geschützt: Hollr selbst")
        case "hollr": return String(localized: "Geschützt: Hollr")
        case "herdr": return String(localized: "Geschützt: herdr trägt alle Spaces")
        case "sshd": return String(localized: "Geschützt: der SSH-Dienst")
        case "docker": return String(localized: "Geschützt: Docker – im Docker-Tab aufräumen")
        case "user": return String(localized: "Geschützt: gehört einem anderen Benutzer")
        default: return String(localized: "Geschützt: gehört zum System")
        }
    }

    /// `ps` uptime: „1 T 22 h“, „6 h 12 min“, „8 min“ (the desktop app's `duration`)
    static func duration(_ seconds: Double) -> String {
        let s = Int(Swift.max(0, seconds))
        let d = s / 86400, h = (s % 86400) / 3600, m = (s % 3600) / 60
        if d > 0 { return String(localized: "\(String(d)) T \(String(h)) h") }
        if h > 0 { return String(localized: "\(String(h)) h \(String(m)) min") }
        return String(localized: "\(String(m)) min")
    }

    /// CPU with one decimal in the app's language
    static func cpu(_ value: Double) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "de")
        f.minimumFractionDigits = 1
        f.maximumFractionDigits = 1
        return "\(f.string(from: NSNumber(value: value)) ?? String(value)) %"
    }
}

// MARK: - store

/// The scans of the tab's machines and the endings just confirmed. One per open tab.
@MainActor
@Observable
final class ProcsStore {
    private(set) var scans: [UUID: ProcsScan] = [:]
    /// the server's message; "not_allowed" = Hollr there is too old
    private(set) var errors: [UUID: String] = [:]
    /// `server|pid` of rows a request is on its way for
    private(set) var busy: Set<String> = []
    /// `server|pid`: confirmed, until the server lists its job
    private(set) var pending: [String: ProcJobView] = [:]

    nonisolated static func key(_ server: Server, _ pid: Int) -> String { "\(server.id.uuidString)|\(pid)" }

    func load(_ server: Server) async {
        do {
            let s = try await HollrClient.procs(server)
            scans[server.id] = s
            errors[server.id] = nil
            for j in s.jobs { pending[Self.key(server, j.pid)] = nil }
        } catch {
            errors[server.id] = WorktreesStore.message(error)
        }
    }

    func load(_ servers: [Server]) async {
        await withTaskGroup(of: Void.self) { group in
            for server in servers {
                group.addTask { await self.load(server) }
            }
        }
    }

    /// the machine's entries with a job confirmed here that the server hasn't listed yet
    func entries(_ server: Server) -> [ProcEntry] {
        guard let s = scans[server.id] else { return [] }
        return s.entries.map { e in
            guard e.job == nil, let p = pending[Self.key(server, e.pid)] else { return e }
            var copy = e
            copy.job = p
            return copy
        }
    }

    func isBusy(_ server: Server, _ pid: Int) -> Bool { busy.contains(Self.key(server, pid)) }

    /// SIGTERM (or SIGKILL after the second confirmation) in the background; returns the refusal, if any
    func end(_ server: Server, _ e: ProcEntry, kill: Bool) async -> String? {
        let k = Self.key(server, e.pid)
        busy.insert(k)
        defer { busy.remove(k) }
        do {
            let job = try await HollrClient.endProc(server, pid: e.pid, started: e.started, kill: kill, agent: e.isSession)
            pending[k] = job.view
            await load(server)
            return nil
        } catch {
            return WorktreesStore.message(error)
        }
    }

    /// a failed ending off its row
    func dismiss(_ server: Server, _ e: ProcEntry) async -> String? {
        let k = Self.key(server, e.pid)
        busy.insert(k)
        defer { busy.remove(k) }
        do {
            try await HollrClient.dismissProc(server, pid: e.pid)
            pending[k] = nil
            await load(server)
            return nil
        } catch {
            return WorktreesStore.message(error)
        }
    }
}
