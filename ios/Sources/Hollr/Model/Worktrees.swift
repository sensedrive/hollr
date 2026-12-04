import Foundation
import Observation

// „Worktrees & Speicher“: every git worktree on a machine, whichever tool made it, with its size (`gate worktrees`,
// server/src/worktrees.ts). The JSON shapes mirror the server; grouping, the filters and the counts follow the desktop
// app (desktop/src/lib/views/worktrees/worktrees.ts).

/// node_modules, target, …: a worktree's summed by name; a main checkout's one by one with its `path`
struct HeavyDir: Codable, Hashable {
    let name: String
    /// bytes
    let size: Double
    var path: String? = nil
}

struct WorktreePR: Codable, Hashable {
    let n: Int
    /// open | merged | closed
    let state: String
    var url: String? = nil
}

/// the herdr space that works in a worktree
struct WorktreeSpace: Codable, Hashable {
    let id: String
    let label: String
}

struct Worktree: Codable, Identifiable, Hashable {
    let path: String
    /// main checkout of its repo; "" when git forgot the folder and its repo is gone
    let repo: String
    let branch: String?
    let head: String
    /// herdr, sandcastle, orca, buzz, conductor, codex, claude, cursor, superset, manual
    let tool: String
    /// ms
    let lastCommit: Double?
    /// ms
    let lastChange: Double?
    let dirty: Int
    /// commits only here (on no remote, not merged, not in a merged PR)
    let unpushed: Int
    let merged: Bool
    var pr: WorktreePR? = nil
    /// the folder is gone, git still lists it
    let missing: Bool
    /// git's reason ("" without one); nil = not locked
    var locked: String? = nil
    /// the folder is there, git forgot it: shown, never deleted
    var orphan: Bool? = nil
    /// bytes; nil until measured
    var size: Double? = nil
    var heavy: [HeavyDir]? = nil
    var space: WorktreeSpace? = nil
    /// a space of the same repo: „Space öffnen“ opens the worktree through it
    var openVia: String? = nil
    /// removable without losing anything (server's isTidy)
    let tidy: Bool
    /// its removal running on the server in the background, or failed (a missing one: its repo's prune)
    var job: WorktreeJobState? = nil

    /// each build/dependency folder on its own, relative, the biggest first („Build-Ordner …“)
    var dirs: [HeavyDir]? = nil
    /// its build folders being removed in the background, or that failed
    var artifacts: ArtifactJob? = nil

    var id: String { path }
    var isOrphan: Bool { orphan == true }
    var isLocked: Bool { locked != nil }
    /// what the heavy folders (node_modules & Co.) take together
    var heavySize: Double { (heavy ?? []).reduce(0) { $0 + $1.size } }
    var repoName: String { repo.split(separator: "/").last.map(String.init) ?? "" }
    var folderName: String { path.split(separator: "/").last.map(String.init) ?? path }
    /// the branch, else the folder (forgotten by git) or the detached commit
    var title: String {
        if let branch { return branch }
        return isOrphan ? folderName : String(localized: "losgelöst \(String(head.prefix(7)))")
    }
}

/// A worktree's removal as its row shows it.
struct WorktreeJobState: Codable, Hashable {
    /// queued | removing | failed
    let phase: String
    /// ms
    let startedAt: Double
    var error: String? = nil

    var running: Bool { phase == "queued" || phase == "removing" }
    var failed: Bool { phase == "failed" }
}

/// A removal running on the server (server/src/worktrees.ts WorktreeJob): one job after the other in a detached
/// worker; a finished one is gone (so is its worktree), a failed one stays until retried or dismissed.
struct WorktreeJob: Codable, Hashable {
    /// remove | prune
    let op: String
    /// remove: the worktree; prune: the repo's main checkout
    let path: String
    let repo: String
    let branch: String?
    /// queued | removing | failed
    let phase: String
    /// ms
    let startedAt: Double
    /// ms of its last phase change
    let at: Double
    let deleteBranch: Bool
    let force: Bool
    /// bytes it frees
    var size: Double? = nil
    var error: String? = nil
}

struct WorktreeRepo: Codable, Hashable {
    let root: String
    let name: String
    var slug: String? = nil
    var defaultRef: String? = nil
    /// the main checkout without the worktrees inside it
    var size: Double? = nil
    /// its biggest build/dependency folders (`desktop/src-tauri/target`)
    var heavy: [HeavyDir]? = nil
    /// all its build folders, the worktrees' kept inside it left out
    var dirs: [HeavyDir]? = nil
    /// their removal in the background, or that failed
    var artifacts: ArtifactJob? = nil
}

struct WorktreeDisk: Codable, Hashable {
    let mount: String
    let total: Double
    let free: Double

    /// the Mac's data volume carries the name the Finder shows
    var volume: String { mount == "/System/Volumes/Data" || mount == "/" ? "Macintosh HD" : mount }
}

struct WorktreeScanProgress: Codable, Hashable {
    /// repos | git | sizes
    let phase: String
    let done: Int
    let total: Int
    let startedAt: Double
}

struct WorktreeScan: Codable, Equatable {
    let host: String
    /// when the cached list was made; nil before the first scan finished its git part
    let at: Double?
    let scanning: WorktreeScanProgress?
    var disk: WorktreeDisk? = nil
    let repos: [WorktreeRepo]
    let worktrees: [Worktree]
    /// the server is a Mac: „Im Finder zeigen“ works there
    var finder: Bool? = nil
    /// removals running or failed (nil from servers before the jobs)
    var jobs: [WorktreeJob]? = nil

    /// the main checkouts' bytes
    var mainSize: Double { repos.reduce(0) { $0 + ($1.size ?? 0) } }
    /// of those, their build/dependency folders (target, node_modules, …)
    var buildSize: Double { repos.reduce(0) { $0 + ($1.heavy ?? []).reduce(0) { $0 + $1.size } } }
    /// the list stands only after the first scan's git part
    var listing: Bool { at == nil && scanning != nil }
}

/// What removing one would throw away, checked live (`op: check`).
struct WorktreeCheck: Codable {
    struct Commit: Codable, Hashable {
        let hash: String
        let subject: String
    }

    let path: String
    let repo: String
    let branch: String?
    let missing: Bool
    var locked: String? = nil
    var space: WorktreeSpace? = nil
    /// `git status --porcelain` lines ("M path"), the first ones
    let files: [String]
    let dirty: Int
    let commits: [Commit]
    let unpushed: Int
    var size: Double? = nil
    var heavy: [HeavyDir]? = nil
    let branchDeletable: Bool
    /// why it can't go at all (main checkout, folder gone, locked, a space works in it)
    let blocked: String?

    var lossy: Bool { dirty > 0 || unpushed > 0 }
}

struct WorktreeQueued: Decodable {
    let ok: Bool
    var job: WorktreeJob? = nil
}

struct WorktreesQueued: Decodable {
    let ok: Bool
    let queued: Int
    let failed: Int
}

extension HollrClient {
    /// The cached scan with the live parts; starts a background scan when the last one is old (`rescan`: always).
    /// A server before 0.65 answers `HollrError.server("not_allowed")`.
    static func worktrees(_ server: Server, rescan: Bool = false) async throws -> WorktreeScan {
        try await fs(server, ["op": rescan ? "rescan" : "scan"], as: WorktreeScan.self, command: "worktrees")
    }

    static func checkWorktree(_ server: Server, path: String) async throws -> WorktreeCheck {
        try await fs(server, ["op": "check", "path": path], as: WorktreeCheck.self, command: "worktrees", seconds: 60)
    }

    /// Checks at once (a refusal throws), then the server removes it in the background. `force` only after the user
    /// confirmed the listed losses a second time (RemoveWorktreeSheet); the server refuses a lossy one without it.
    @discardableResult
    static func removeWorktree(_ server: Server, path: String, deleteBranch: Bool, force: Bool) async throws -> WorktreeQueued {
        var body: [String: Any] = ["op": "remove", "path": path, "deleteBranch": deleteBranch]
        if force { body["force"] = true }
        return try await fs(server, body, as: WorktreeQueued.self, command: "worktrees", seconds: 60)
    }

    /// „Aufräumbare entfernen“: each checked and queued, never forced (missing ones: their repo is pruned); a refused
    /// one comes back as a failed job on its row
    @discardableResult
    static func removeWorktrees(_ server: Server, paths: [String], deleteBranch: Bool) async throws -> WorktreesQueued {
        try await fs(server, ["op": "bulk", "paths": paths, "deleteBranch": deleteBranch], as: WorktreesQueued.self,
                     command: "worktrees", seconds: 120)
    }

    /// a failed removal again (the server checks again first); `path`: the job's (a prune job's: the repo)
    static func retryRemoval(_ server: Server, path: String) async throws {
        _ = try await fs(server, ["op": "retry", "path": path], as: WorktreeQueued.self, command: "worktrees", seconds: 60)
    }

    /// a failed removal off its row
    static func dismissRemoval(_ server: Server, path: String) async throws {
        _ = try await fs(server, ["op": "dismiss", "path": path], as: WorktreeQueued.self, command: "worktrees")
    }

    /// queues `git worktree prune`: git forgets the repo's worktrees whose folder is already gone
    static func pruneWorktrees(_ server: Server, repo: String) async throws {
        _ = try await fs(server, ["op": "prune", "repo": repo], as: WorktreeQueued.self, command: "worktrees")
    }

    /// shows the folder in the Finder of the server (a Mac)
    static func revealWorktree(_ server: Server, path: String) async throws {
        struct R: Decodable { let ok: Bool? }
        _ = try await fs(server, ["op": "reveal", "path": path], as: R.self, command: "worktrees")
    }
}

// MARK: - filters, groups, totals (desktop worktrees.ts)

/// Alle · Aufräumbar · one tool
enum WorktreeFilter: Hashable {
    case all, tidy
    case tool(String)
}

enum WorktreeTools {
    /// the chips' fixed order
    static let order = ["herdr", "sandcastle", "orca", "buzz", "conductor", "codex", "claude", "cursor", "superset", "manual"]

    static func label(_ tool: String) -> String {
        switch tool {
        case "sandcastle": return "Sandcastle"
        case "conductor": return "Conductor"
        case "codex": return "Codex"
        case "claude": return "Claude Code"
        case "cursor": return "Cursor"
        case "superset": return "Superset"
        case "manual": return String(localized: "von Hand")
        default: return tool
        }
    }
}

extension Worktree {
    func matches(_ filter: WorktreeFilter) -> Bool {
        switch filter {
        case .all: return true
        case .tidy: return tidy
        case let .tool(tool): return self.tool == tool
        }
    }
}

struct WorktreeCounts {
    var all = 0
    var tidy = 0
    /// every tool that occurs, in the fixed order
    var tools: [(tool: String, count: Int)] = []
}

struct WorktreeTotals {
    /// bytes of the measured worktrees
    var size: Double = 0
    /// of those, aufräumbar
    var tidy: Double = 0
    var tidyCount = 0
    var measured = 0
}

struct WorktreeRepoGroup: Identifiable {
    /// "" collects folders whose repo is gone
    let root: String
    let name: String
    var mainSize: Double?
    var mainHeavy: [HeavyDir]?
    var mainDirs: [HeavyDir]? = nil
    /// the main checkout's build folders being removed, or that failed
    var mainArtifacts: ArtifactJob? = nil
    /// every worktree of the repo, the biggest first
    var all: [Worktree] = []
    /// those the filter lets through
    var shown: [Worktree] = []
    /// bytes of all measured worktrees
    var size: Double = 0
    var tidy = 0

    var id: String { root }
}

enum Worktrees {
    /// the counts of the filter chips over the given lists
    static func counts(_ lists: [[Worktree]]) -> WorktreeCounts {
        var counts = WorktreeCounts()
        var tools: [String: Int] = [:]
        for list in lists {
            for w in list {
                counts.all += 1
                if w.tidy { counts.tidy += 1 }
                tools[w.tool, default: 0] += 1
            }
        }
        // a tool of a newer server comes after the known ones
        let known = WorktreeTools.order.filter { tools[$0] != nil }
        let other = tools.keys.filter { !WorktreeTools.order.contains($0) }.sorted()
        counts.tools = (known + other).map { (tool: $0, count: tools[$0] ?? 0) }
        return counts
    }

    static func totals(_ list: [Worktree]) -> WorktreeTotals {
        var t = WorktreeTotals()
        for w in list {
            t.size += w.size ?? 0
            if w.size != nil { t.measured += 1 }
            if w.tidy {
                t.tidyCount += 1
                t.tidy += w.size ?? 0
            }
        }
        return t
    }

    /// biggest first; unmeasured ones after the measured, the most recently changed first
    static func bySize(_ a: Worktree, _ b: Worktree) -> Bool {
        let sa = a.size ?? -1, sb = b.size ?? -1
        if sa != sb { return sa > sb }
        let ca = a.lastChange ?? 0, cb = b.lastChange ?? 0
        if ca != cb { return ca > cb }
        return a.path.localizedCompare(b.path) == .orderedAscending
    }

    /// The worktrees by repo, repos by their worktrees' size; a filter keeps only repos with a match. `byAge`: the
    /// oldest change first inside each repo.
    static func groups(_ scan: WorktreeScan, filter: WorktreeFilter, byAge: Bool = false) -> [WorktreeRepoGroup] {
        var groups: [String: WorktreeRepoGroup] = [:]
        var order: [String] = []
        for r in scan.repos where groups[r.root] == nil {
            groups[r.root] = WorktreeRepoGroup(root: r.root, name: r.name, mainSize: r.size, mainHeavy: r.heavy,
                                               mainDirs: r.dirs, mainArtifacts: r.artifacts)
            order.append(r.root)
        }
        for w in scan.worktrees {
            if groups[w.repo] == nil {
                groups[w.repo] = WorktreeRepoGroup(root: w.repo, name: w.repoName)
                order.append(w.repo)
            }
            groups[w.repo]?.all.append(w)
            groups[w.repo]?.size += w.size ?? 0
            if w.tidy { groups[w.repo]?.tidy += 1 }
        }
        var out: [WorktreeRepoGroup] = order.compactMap { root -> WorktreeRepoGroup? in
            guard var g = groups[root] else { return nil }
            g.all.sort(by: bySize)
            g.shown = g.all.filter { $0.matches(filter) }
            if byAge { g.shown.sort { ($0.lastChange ?? 0) < ($1.lastChange ?? 0) } }
            return g
        }
        // „Alle“ also lists repos without worktrees: their main checkout's build folders eat space too
        let all = filter == .all
        let weight = { (g: WorktreeRepoGroup) in g.size + (all ? (g.mainSize ?? 0) : 0) }
        out = out.filter { !$0.shown.isEmpty || (all && $0.mainSize != nil) }
        out.sort { a, b in
            let wa = weight(a), wb = weight(b)
            if wa != wb { return wa > wb }
            return a.name.localizedCompare(b.name) == .orderedAscending
        }
        return out
    }

    /// `/Users/martin/x` → `~/x`
    static func homeless(_ path: String) -> String {
        path.replacingOccurrences(of: #"^/(Users|home)/[^/]+"#, with: "~", options: .regularExpression)
    }

    /// how a kind of build folder comes back once deleted (the Hauptordner row)
    static func comesBack(_ name: String) -> String? {
        switch name {
        case "target": return String(localized: "cargo clean / neu bauen")
        case "node_modules": return "bun install / npm install"
        case "DerivedData": return String(localized: "Xcode baut neu")
        case ".next", "dist", "build": return String(localized: "neu bauen")
        case ".venv": return "uv sync / pip install"
        case "vendor": return "composer install"
        default: return nil
        }
    }

    /// how long a removal runs: „seit eben“, „seit 3 Min.“, „seit 1 Std. 4 Min.“ (the desktop app's `elapsed`)
    static func since(_ startedAt: Double, now: Date = .now) -> String {
        let s = Swift.max(0, now.timeIntervalSince1970 - startedAt / 1000)
        let h = Int(s / 3600)
        let m = Int(s.truncatingRemainder(dividingBy: 3600) / 60)
        if h == 0 && m == 0 { return String(localized: "seit eben") }
        return h > 0 ? String(localized: "seit \(h) Std. \(m) Min.") : String(localized: "seit \(m) Min.")
    }

    /// "4,2 GB" – 1024 steps, one decimal below 100 (the desktop app's `bytes`)
    static func bytes(_ value: Double) -> String {
        let units = ["B", "KB", "MB", "GB", "TB", "PB"]
        var n = value
        var i = 0
        while n >= 1024 && i < units.count - 1 {
            n /= 1024
            i += 1
        }
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "de")
        f.maximumFractionDigits = i == 0 || n >= 100 ? 0 : 1
        return "\(f.string(from: NSNumber(value: n)) ?? String(Int(n))) \(units[i])"
    }
}

// MARK: - store

/// The scans of the page's machines and what runs on them. One per open page.
@MainActor
@Observable
final class WorktreesStore {
    private(set) var scans: [UUID: WorktreeScan] = [:]
    /// the server's message; "not_allowed" = Hollr there is too old (see `tooOld`)
    private(set) var errors: [UUID: String] = [:]
    /// `server|path` of rows an action runs on
    private(set) var busy: Set<String> = []
    /// `server|path` → ms: removals just confirmed, shown as „wartet …“ until the server's list has their job
    private(set) var pending: [String: Double] = [:]

    nonisolated static let tooOldCode = "not_allowed"

    func load(_ server: Server, rescan: Bool = false) async {
        do {
            scans[server.id] = try await HollrClient.worktrees(server, rescan: rescan)
            errors[server.id] = nil
        } catch {
            errors[server.id] = Self.message(error)
        }
    }

    func load(_ servers: [Server], rescan: Bool = false) async {
        await withTaskGroup(of: Void.self) { group in
            for server in servers {
                group.addTask { await self.load(server, rescan: rescan) }
            }
        }
    }

    func tooOld(_ server: Server) -> Bool { errors[server.id] == Self.tooOldCode }

    nonisolated static func key(_ server: Server, _ path: String) -> String { "\(server.id.uuidString)|\(path)" }

    func isBusy(_ server: Server, _ path: String) -> Bool { busy.contains(Self.key(server, path)) }

    func setBusy(_ server: Server, _ path: String, _ on: Bool) {
        if on { busy.insert(Self.key(server, path)) } else { busy.remove(Self.key(server, path)) }
    }

    nonisolated static func message(_ error: Error) -> String {
        if let e = error as? HollrError, case let .server(message) = e { return message }
        return error.localizedDescription
    }

    /// a row's removal: the server's, or one just confirmed that the server hasn't listed yet
    func job(_ server: Server, _ w: Worktree) -> WorktreeJobState? {
        if let job = w.job { return job }
        return pending[Self.key(server, w.path)].map { WorktreeJobState(phase: "queued", startedAt: $0) }
    }

    /// the removals running in the background on these machines (queued or removing, the just confirmed ones too)
    /// and the bytes they free
    func active(_ servers: [Server]) -> (count: Int, size: Double) {
        var sizes: [String: Double] = [:]
        for server in servers {
            guard let scan = scans[server.id] else { continue }
            for job in scan.jobs ?? [] where job.phase != "failed" { sizes[Self.key(server, job.path)] = job.size ?? 0 }
            for w in scan.worktrees where pending[Self.key(server, w.path)] != nil { sizes[Self.key(server, w.path)] = w.size ?? 0 }
        }
        return (sizes.count, sizes.values.reduce(0, +))
    }

    /// Asks the server to remove in the background: the rows say „wartet …“ at once, the list then shows the jobs.
    /// Returns the refusal (it changed since the sheet checked), if any.
    func queue(_ server: Server, _ paths: [String], _ send: () async throws -> Void) async -> String? {
        let now = Date().timeIntervalSince1970 * 1000
        for path in paths { pending[Self.key(server, path)] = now }
        var refusal: String?
        do { try await send() } catch { refusal = Self.message(error) }
        await load(server)
        for path in paths { pending[Self.key(server, path)] = nil }
        return refusal
    }

    /// `server|root` → ms: build-folder removals just confirmed, shown as „Build-Ordner warten …“ until the server
    /// lists their job
    private(set) var artifactsPending: [String: Double] = [:]

    /// a checkout's build-folder removal (`root`: a worktree's path or a main checkout): the server's, or one just
    /// confirmed
    func artifactJob(_ server: Server, _ root: String, _ own: ArtifactJob?) -> ArtifactJob? {
        if let own { return own }
        return artifactsPending[Self.key(server, root)].map { ArtifactJob(phase: "queued", startedAt: $0) }
    }

    /// build folders being removed on these machines (worktrees and main checkouts)
    func artifactsGoing(_ servers: [Server]) -> Bool {
        servers.contains { server in
            guard let scan = scans[server.id] else { return false }
            return scan.worktrees.contains { $0.artifacts?.going == true } || scan.repos.contains { $0.artifacts?.going == true }
        } || !artifactsPending.isEmpty
    }

    /// a scan, a removal or a build-folder removal runs on one of these machines: the page asks every 2 s
    func working(_ servers: [Server]) -> Bool {
        servers.contains { scans[$0.id]?.scanning != nil } || active(servers).count > 0 || artifactsGoing(servers)
    }

    /// Build folders to the server: the rows say „Build-Ordner warten …“ at once, the list then shows the jobs.
    /// Returns the refusal, if any.
    func queueArtifacts(_ server: Server, _ roots: [String], _ send: () async throws -> Void) async -> String? {
        let now = Date().timeIntervalSince1970 * 1000
        for root in roots { artifactsPending[Self.key(server, root)] = now }
        var refusal: String?
        do { try await send() } catch { refusal = Self.message(error) }
        await load(server)
        for root in roots { artifactsPending[Self.key(server, root)] = nil }
        return refusal
    }

    /// a failed build-folder removal again (the server checks again first) or off its row
    func settleArtifacts(_ server: Server, _ root: String, retry: Bool) async -> String? {
        setBusy(server, root, true)
        defer { setBusy(server, root, false) }
        var failure: String?
        do {
            if retry { try await HollrClient.retryArtifacts(server, root: root) } else { try await HollrClient.dismissArtifacts(server, root: root) }
        } catch {
            failure = Self.message(error)
        }
        await load(server)
        return failure
    }
}
