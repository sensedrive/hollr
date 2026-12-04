import Foundation
import Observation

// „Aufräumen“ › Git: the JSON of the `gitclean` gate (server/src/gitclean.ts), the calls, and what the tab computes from
// it – per repo what is aufräumbar, what a bulk delete takes, why the rest stays, the filter's sections. Ports
// desktop/src/lib/views/cleanup/git/gitclean.ts.

/// A delete running on the server in the background, or failed (cleanupjobs.ts). Actions storage: how far it got.
struct GitJob: Codable, Hashable {
    /// queued | running | failed
    let phase: String
    /// ms
    let startedAt: Double
    var error: String? = nil
    /// artifacts / caches: deleted so far, of
    var done: Int? = nil
    var total: Int? = nil

    var failed: Bool { phase == "failed" }
    /// queued or running
    var going: Bool { phase != "failed" }
}

struct GitPRRef: Codable, Hashable {
    let n: Int
    /// open | merged | closed
    let state: String
    var url: String? = nil
    var doneAt: Double? = nil
}

struct GitRemoteBranch: Codable, Hashable, Identifiable {
    let name: String
    let sha: String
    /// last commit, ms
    let date: Double
    let author: String
    let subject: String
    /// in the default branch by ancestry
    let merged: Bool
    var pr: GitPRRef? = nil
    var checkedOut: String? = nil
    let protected: Bool
    let tidy: Bool
    /// why it isn't aufräumbar (what a forced delete says yes to)
    let why: String?
    var job: GitJob? = nil

    var id: String { name }
}

struct GitLocalBranch: Codable, Hashable, Identifiable {
    let name: String
    let sha: String
    let date: Double
    let subject: String
    var upstream: String? = nil
    /// its upstream is gone from origin
    let gone: Bool
    let merged: Bool
    var checkedOut: String? = nil
    let protected: Bool
    let tidy: Bool
    let why: String?
    var job: GitJob? = nil

    var id: String { name }
}

struct GitStash: Codable, Hashable, Identifiable {
    let sha: String
    /// `stash@{0}` when scanned
    let ref: String
    let date: Double
    let message: String
    var branch: String? = nil
    let tidy: Bool
    var job: GitJob? = nil

    var id: String { sha }
}

struct GitObjects: Codable, Hashable {
    let size: Double
    let loose: Int
    let looseSize: Double
    let packs: Int
    let packSize: Double
    let garbageSize: Double
    let prunable: Int
    /// worth compacting
    let tidy: Bool
    var job: GitJob? = nil
}

struct GitHubCache: Codable, Hashable, Identifiable {
    let id: Int
    let key: String
    let ref: String
    let size: Double
    let created: Double
    let used: Double
    let tidy: Bool
}

struct GitHubArtifact: Codable, Hashable, Identifiable {
    let id: Int
    let name: String
    let size: Double
    let created: Double
    let expires: Double
    var branch: String? = nil
    let tidy: Bool
}

struct GitActionJobs: Codable, Hashable {
    var artifacts: GitJob? = nil
    var caches: GitJob? = nil
}

struct GitActions: Codable, Hashable {
    let caches: [GitHubCache]
    let artifacts: [GitHubArtifact]
    let expired: Int
    var jobs: GitActionJobs = GitActionJobs()
}

struct GitStalePR: Codable, Hashable, Identifiable {
    let n: Int
    let title: String
    var url: String? = nil
    var author: String? = nil
    let branch: String
    let draft: Bool
    let updated: Double

    var id: Int { n }
}

/// the last compaction: bytes before and after
struct GitCompaction: Codable, Hashable {
    let before: Double
    let after: Double
    let at: Double
}

struct GitRepo: Codable, Hashable, Identifiable {
    let root: String
    let name: String
    var slug: String? = nil
    var defaultBranch: String? = nil
    var defaultRef: String? = nil
    /// when this repo was scanned, ms
    let at: Double
    var fetchError: String? = nil
    var ghError: String? = nil
    let remote: [GitRemoteBranch]
    let local: [GitLocalBranch]
    let stashes: [GitStash]
    var objects: GitObjects? = nil
    var gc: GitCompaction? = nil
    var actions: GitActions? = nil
    let stalePrs: [GitStalePR]

    var id: String { root }
}

struct GitScanProgress: Codable, Hashable {
    let done: Int
    let total: Int
    var repo: String? = nil
}

/// a job as the scan lists it (the rows carry their own)
struct GitScanJob: Codable, Hashable {
    let key: String
    let phase: String
}

struct GitScan: Codable, Equatable {
    let host: String
    let at: Double?
    let scanning: GitScanProgress?
    let repos: [GitRepo]
    let jobs: [GitScanJob]
}

enum GitKind: String, Hashable {
    case remote, local, stash, gc, artifacts, caches
}

struct GitOK: Decodable {
    var ok: Bool? = nil
}

struct GitBulkResult: Decodable {
    struct Refusal: Decodable, Hashable {
        let name: String
        let why: String
    }

    let ok: Bool
    let queued: Int
    let refused: [Refusal]
}

struct GitStashStat: Decodable {
    let stat: String
}

extension HollrClient {
    /// The cached scan with the live jobs; starts a background scan when the last one is old (`rescan`: always).
    /// A server without the `gitclean` command answers `HollrError.server("not_allowed")`.
    static func gitClean(_ server: Server, rescan: Bool = false) async throws -> GitScan {
        try await fs(server, ["op": rescan ? "rescan" : "scan"], as: GitScan.self, command: "gitclean")
    }

    /// Checked at once (a refusal throws), then a background job; `force` only after a second confirmation.
    static func deleteGit(_ server: Server, repo: String, kind: GitKind, name: String? = nil, ids: [Int]? = nil,
                          force: Bool = false) async throws {
        var body: [String: Any] = ["op": "delete", "repo": repo, "kind": kind.rawValue]
        if let name { body["name"] = name }
        if let ids { body["ids"] = ids }
        if force { body["force"] = true }
        _ = try await fs(server, body, as: GitOK.self, command: "gitclean", seconds: 60)
    }

    /// Many branches or stashes of one kind; refused ones fail on their rows.
    static func bulkGit(_ server: Server, repo: String, kind: GitKind, names: [String], force: Bool = false) async throws -> GitBulkResult {
        var body: [String: Any] = ["op": "bulk", "repo": repo, "kind": kind.rawValue, "names": names]
        if force { body["force"] = true }
        return try await fs(server, body, as: GitBulkResult.self, command: "gitclean", seconds: 120)
    }

    static func retryGit(_ server: Server, repo: String, kind: GitKind, name: String = "") async throws {
        _ = try await fs(server, ["op": "retry", "repo": repo, "kind": kind.rawValue, "name": name], as: GitOK.self,
                         command: "gitclean", seconds: 60)
    }

    static func dismissGit(_ server: Server, repo: String, kind: GitKind, name: String = "") async throws {
        _ = try await fs(server, ["op": "dismiss", "repo": repo, "kind": kind.rawValue, "name": name], as: GitOK.self,
                         command: "gitclean")
    }

    /// what dropping a stash throws away (`git stash show --stat`)
    static func stashStat(_ server: Server, repo: String, sha: String) async throws -> String {
        try await fs(server, ["op": "stash", "repo": repo, "name": sha], as: GitStashStat.self, command: "gitclean").stat
    }
}

// MARK: - what the tab computes (desktop gitclean.ts)

enum GitFilter: String, CaseIterable, Hashable {
    case all, tidy, remote, local, stash, git, actions, prs
}

/// what of a repo is aufräumbar and not already going
struct GitTidy {
    var remote: [GitRemoteBranch] = []
    var local: [GitLocalBranch] = []
    var stashes: [GitStash] = []
    var artifacts: [GitHubArtifact] = []
    var caches: [GitHubCache] = []
    var gc = 0
    /// local branches whose commits main doesn't have (upstream gone after a squash merge): `-D`
    var unmerged: [GitLocalBranch] = []
    var artifactBytes: Double = 0
    var cacheBytes: Double = 0
    var total = 0
}

/// what a repo shows under a filter: the sections, each only with its rows
struct GitSections {
    var remote: [GitRemoteBranch] = []
    /// aufräumbar (and going) first
    var remoteTidy: [GitRemoteBranch] = []
    var remoteKeep: [GitRemoteBranch] = []
    var local: [GitLocalBranch] = []
    var stashes: [GitStash] = []
    var objects: GitObjects? = nil
    var actions: GitActions? = nil
    var stalePrs: [GitStalePR] = []

    var isEmpty: Bool {
        remote.isEmpty && local.isEmpty && stashes.isEmpty && objects == nil && actions == nil && stalePrs.isEmpty
    }
}

/// why a remote branch stays
enum GitKeepReason: String, CaseIterable, Hashable {
    case protected, open, checkedOut, young, unmerged, newCommits
}

enum GitClean {
    private static func open(_ job: GitJob?) -> Bool { job?.going ?? false }

    static func repoTidy(_ r: GitRepo) -> GitTidy {
        var t = GitTidy()
        t.remote = r.remote.filter { $0.tidy && !open($0.job) }
        t.local = r.local.filter { $0.tidy && !open($0.job) }
        t.stashes = r.stashes.filter { $0.tidy && !open($0.job) }
        if let a = r.actions {
            if !open(a.jobs.artifacts) { t.artifacts = a.artifacts.filter(\.tidy) }
            if !open(a.jobs.caches) { t.caches = a.caches.filter(\.tidy) }
        }
        t.gc = (r.objects?.tidy ?? false) && !open(r.objects?.job) ? 1 : 0
        t.unmerged = t.local.filter { !$0.merged }
        t.artifactBytes = t.artifacts.reduce(0) { $0 + $1.size }
        t.cacheBytes = t.caches.reduce(0) { $0 + $1.size }
        t.total = t.remote.count + t.local.count + t.stashes.count + t.artifacts.count + t.caches.count + t.gc
        return t
    }

    /// a job of this repo is queued or running
    static func repoBusy(_ r: GitRepo) -> Bool {
        r.remote.contains { open($0.job) } || r.local.contains { open($0.job) } || r.stashes.contains { open($0.job) }
            || open(r.objects?.job) || open(r.actions?.jobs.artifacts) || open(r.actions?.jobs.caches)
    }

    /// the scan runs or a job does: the tab asks again soon
    static func scanBusy(_ s: GitScan?) -> Bool {
        guard let s else { return false }
        return s.scanning != nil || s.jobs.contains { $0.phase != "failed" }
    }

    /// the repos with a job first, then the most to tidy, then by name
    static func sortRepos(_ repos: [GitRepo]) -> [GitRepo] {
        repos.map { (r: $0, n: repoTidy($0).total, busy: repoBusy($0)) }
            .sorted { a, b in
                if a.busy != b.busy { return a.busy }
                if a.n != b.n { return a.n > b.n }
                return a.r.name.localizedCompare(b.r.name) == .orderedAscending
            }
            .map { $0.r }
    }

    /// a repo worth a section in „Alle“: something besides its default branch, or a job, or a failure
    static func interesting(_ r: GitRepo) -> Bool {
        r.remote.contains { !$0.protected } || r.local.contains { !$0.protected } || !r.stashes.isEmpty
            || (r.objects?.tidy ?? false) || !(r.actions?.artifacts.isEmpty ?? true) || !(r.actions?.caches.isEmpty ?? true)
            || !r.stalePrs.isEmpty || r.fetchError != nil
    }

    /// the repos a machine shows under a filter (`quiet`: „Alle“ with the ones without anything shown too)
    static func shownRepos(_ repos: [GitRepo], filter: GitFilter, quiet: Bool) -> [GitRepo] {
        let sorted = sortRepos(repos)
        if filter == .all && !quiet { return sorted.filter(interesting) }
        return sorted.filter { filter != .tidy || repoTidy($0).total > 0 || interesting($0) }
    }

    /// a row the filter shows: aufräumbar, or with a job (a failure stays visible)
    private static func keepRow(_ f: GitFilter, tidy: Bool, job: GitJob?) -> Bool { f != .tidy || tidy || job != nil }

    static func repoSections(_ r: GitRepo, _ f: GitFilter) -> GitSections {
        let on = { (k: GitFilter) in f == .all || f == .tidy || f == k }
        var s = GitSections()
        s.remote = on(.remote) ? r.remote.filter { keepRow(f, tidy: $0.tidy, job: $0.job) } : []
        s.remoteTidy = s.remote.filter { $0.tidy || $0.job != nil }
        s.remoteKeep = s.remote.filter { !$0.tidy && $0.job == nil }
        s.local = on(.local) ? r.local.filter { keepRow(f, tidy: $0.tidy, job: $0.job) } : []
        s.stashes = on(.stash) ? r.stashes.filter { keepRow(f, tidy: $0.tidy, job: $0.job) } : []
        if on(.git), let o = r.objects, keepRow(f, tidy: o.tidy, job: o.job) { s.objects = o }
        if on(.actions), let a = r.actions {
            let actionsTidy = a.artifacts.contains(where: \.tidy) || a.caches.contains(where: \.tidy)
                || a.jobs.artifacts != nil || a.jobs.caches != nil
            let any = !a.artifacts.isEmpty || !a.caches.isEmpty || a.jobs.artifacts != nil || a.jobs.caches != nil
            if (f != .tidy || actionsTidy) && any { s.actions = a }
        }
        s.stalePrs = f == .all || f == .prs ? r.stalePrs : []
        return s
    }

    /// counts for the filter chips, over all shown repos
    static func counts(_ repos: [GitRepo]) -> [GitFilter: Int] {
        var c: [GitFilter: Int] = Dictionary(uniqueKeysWithValues: GitFilter.allCases.map { ($0, 0) })
        for r in repos {
            c[.tidy, default: 0] += repoTidy(r).total
            c[.remote, default: 0] += r.remote.count
            c[.local, default: 0] += r.local.count
            c[.stash, default: 0] += r.stashes.count
            c[.git, default: 0] += r.objects == nil ? 0 : 1
            c[.actions, default: 0] += (r.actions?.artifacts.count ?? 0) + (r.actions?.caches.count ?? 0)
            c[.prs, default: 0] += r.stalePrs.count
        }
        let kinds: [GitFilter] = [.remote, .local, .stash, .actions, .prs]
        let all = kinds.reduce(0) { $0 + (c[$1] ?? 0) }
        c[.all] = all
        return c
    }

    /// why a remote branch stays – from the server's `why` (its first reason)
    static func keepReason(protected: Bool, why: String?, checkedOut: String?) -> GitKeepReason {
        if protected { return .protected }
        let w = why ?? ""
        if w.range(of: #"^PR #\d+ ist offen"#, options: .regularExpression) != nil { return .open }
        if checkedOut != nil || w.hasPrefix("Ausgecheckt") { return .checkedOut }
        if w.hasPrefix("Neue Commits") { return .newCommits }
        if w.hasPrefix("Letzter Commit") { return .young }
        return .unmerged
    }

    static func keepReason(_ b: GitRemoteBranch) -> GitKeepReason {
        keepReason(protected: b.protected, why: b.why, checkedOut: b.checkedOut)
    }

    /// the remote branches that stay, counted by why, in a fixed order
    static func keepCounts(_ list: [GitRemoteBranch]) -> [(reason: GitKeepReason, count: Int)] {
        var n: [GitKeepReason: Int] = [:]
        for b in list { n[keepReason(b), default: 0] += 1 }
        return GitKeepReason.allCases.compactMap { k in n[k].map { (reason: k, count: $0) } }
    }

    /// the PR number in the server's `why` („PR #3 ist offen“), "" without one
    static func prNumber(_ why: String?) -> String {
        guard let why, let r = why.range(of: #"#(\d+)"#, options: .regularExpression) else { return "" }
        return String(why[r].dropFirst())
    }

    // MARK: texts

    /// why a remote branch stays, as the app says it
    static func reasonText(_ b: GitRemoteBranch) -> String {
        let n = prNumber(b.why)
        switch keepReason(b) {
        case .protected: return String(localized: "Geschützter Branch")
        case .open: return String(localized: "PR #\(n) ist offen")
        case .checkedOut: return String(localized: "Hier in einem Worktree ausgecheckt")
        case .young: return String(localized: "Letzter Commit vor weniger als einem Tag")
        case .unmerged: return String(localized: "Nicht gemergt, kein PR")
        case .newCommits: return String(localized: "Neue Commits nach PR #\(n)")
        }
    }

    /// „3 mit offenem PR“ – the fold and the bulk confirmation say what stays
    static func keepText(_ reason: GitKeepReason, _ count: Int) -> String {
        let n = String(count)
        switch reason {
        case .protected: return String(localized: "\(n) geschützt")
        case .open: return String(localized: "\(n) mit offenem PR")
        case .checkedOut: return String(localized: "\(n) hier ausgecheckt")
        case .young: return String(localized: "\(n) mit Commits von heute")
        case .unmerged: return String(localized: "\(n) nicht gemergt ohne PR")
        case .newCommits: return String(localized: "\(n) mit neuen Commits nach dem PR")
        }
    }

    /// why a remote branch is aufräumbar, short
    static func tidyWhy(_ b: GitRemoteBranch) -> String {
        if let pr = b.pr, pr.state != "open" {
            return pr.state == "merged" ? String(localized: "PR #\(String(pr.n)) gemergt")
                                        : String(localized: "PR #\(String(pr.n)) geschlossen")
        }
        return String(localized: "in main enthalten")
    }

    /// `refs/heads/x` → `x`
    static func refName(_ ref: String) -> String {
        ref.replacingOccurrences(of: #"^refs/(heads|pull)/"#, with: "", options: .regularExpression)
    }

    /// Actions artifacts or caches grouped for the confirmation – by name (caches: by their ref), the biggest first
    static func itemGroups(names: [String], sizes: [Double]) -> [(name: String, count: Int, size: Double)] {
        var by: [String: (count: Int, size: Double)] = [:]
        var order: [String] = []
        for (name, size) in zip(names, sizes) {
            if by[name] == nil { order.append(name) }
            by[name, default: (0, 0)].count += 1
            by[name, default: (0, 0)].size += size
        }
        return order.map { (name: $0, count: by[$0]?.count ?? 0, size: by[$0]?.size ?? 0) }
            .sorted { $0.size > $1.size }
    }
}

// MARK: - store

/// What a confirmation asks about; the sheet closes at once on yes, the rows then show the jobs.
enum GitAsk {
    case remote([GitRemoteBranch])
    case local([GitLocalBranch])
    case stash(GitStash)
    case gc
    case artifacts([GitHubArtifact])
    case caches([GitHubCache])

    var kind: GitKind {
        switch self {
        case .remote: return .remote
        case .local: return .local
        case .stash: return .stash
        case .gc: return .gc
        case .artifacts: return .artifacts
        case .caches: return .caches
        }
    }
}

/// what a confirmed sheet sends
struct GitRun {
    let kind: GitKind
    var name: String? = nil
    var names: [String]? = nil
    var ids: [Int]? = nil
    var force = false

    /// the rows the request touches (`kind|name`; Actions and gc: their kind alone)
    var rowNames: [String] { names ?? [name ?? ""] }
}

/// The scans of the tab's machines. One per open tab.
@MainActor
@Observable
final class GitCleanStore {
    private(set) var scans: [UUID: GitScan] = [:]
    /// the server's message; "not_allowed" = Hollr there is too old
    private(set) var errors: [UUID: String] = [:]
    /// `server|kind|repo|name` → ms: deletes just confirmed, shown as „wartet …“ until the server's list has their job
    private(set) var pending: [String: Double] = [:]
    /// `server|kind|repo|name` of rows a retry or dismiss runs on
    private(set) var busy: Set<String> = []

    func load(_ server: Server, rescan: Bool = false) async {
        do {
            scans[server.id] = try await HollrClient.gitClean(server, rescan: rescan)
            errors[server.id] = nil
        } catch {
            errors[server.id] = WorktreesStore.message(error)
        }
    }

    func load(_ servers: [Server], rescan: Bool = false) async {
        await withTaskGroup(of: Void.self) { group in
            for server in servers {
                group.addTask { await self.load(server, rescan: rescan) }
            }
        }
    }

    nonisolated static func key(_ server: Server, _ kind: GitKind, _ repo: String, _ name: String = "") -> String {
        "\(server.id.uuidString)|\(kind.rawValue)|\(repo)|\(name)"
    }

    /// a row's job: the server's, or one just confirmed that the server hasn't listed yet
    func job(_ server: Server, _ kind: GitKind, _ repo: String, _ name: String = "", _ own: GitJob?) -> GitJob? {
        if let own { return own }
        return pending[Self.key(server, kind, repo, name)].map { GitJob(phase: "queued", startedAt: $0) }
    }

    func isBusy(_ server: Server, _ kind: GitKind, _ repo: String, _ name: String = "") -> Bool {
        busy.contains(Self.key(server, kind, repo, name))
    }

    /// the jobs running on these machines (queued or running, the just confirmed ones too)
    func going(_ servers: [Server]) -> Int {
        servers.reduce(0) { n, s in n + (scans[s.id]?.jobs.filter { $0.phase != "failed" }.count ?? 0) } + pending.count
    }

    /// the scan runs or a job does on one of these machines: the tab asks every 2 s
    func busy(_ servers: [Server]) -> Bool {
        !pending.isEmpty || servers.contains { GitClean.scanBusy(scans[$0.id]) }
    }

    /// Asks the server to delete in the background: the rows say „wartet …“ at once, the list then shows the jobs.
    /// Returns the refusal, if any.
    func queue(_ server: Server, repo: String, run: GitRun) async -> String? {
        let now = Date().timeIntervalSince1970 * 1000
        let keys = run.rowNames.map { Self.key(server, run.kind, repo, $0) }
        for k in keys { pending[k] = now }
        var refusal: String?
        do {
            if let names = run.names {
                let r = try await HollrClient.bulkGit(server, repo: repo, kind: run.kind, names: names, force: run.force)
                if r.refused.count == 1 && names.count == 1 { refusal = r.refused.first?.why }
            } else {
                try await HollrClient.deleteGit(server, repo: repo, kind: run.kind, name: run.name, ids: run.ids, force: run.force)
            }
        } catch {
            refusal = WorktreesStore.message(error)
        }
        await load(server)
        for k in keys { pending[k] = nil }
        return refusal
    }

    /// a failed delete again (the server checks again first) or off its row
    func settle(_ server: Server, repo: String, kind: GitKind, name: String = "", retry: Bool) async -> String? {
        let k = Self.key(server, kind, repo, name)
        busy.insert(k)
        var failure: String?
        do {
            if retry {
                try await HollrClient.retryGit(server, repo: repo, kind: kind, name: name)
            } else {
                try await HollrClient.dismissGit(server, repo: repo, kind: kind, name: name)
            }
        } catch {
            failure = WorktreesStore.message(error)
        }
        await load(server)
        busy.remove(k)
        return failure
    }
}
