import Foundation
import Observation

// „Aufräumen“: what eats a machine's disk and memory, and what can go – tabs Worktrees · Docker · Caches · Git ·
// Prozesse under one disk card every tab shares. The JSON mirrors the server's gates (server/src/docker.ts, caches.ts,
// cleanupjobs.ts); what the page computes from it follows the desktop app (desktop/src/lib/views/cleanup/cleanup.ts,
// data.svelte.ts). Docker's types live in Docker.swift, the caches' and Mole's in Caches.swift.

/// The tabs, in their fixed order.
enum CleanupTab: String, CaseIterable, Identifiable {
    case worktrees, docker, caches, git, procs

    var id: String { rawValue }

    var label: String {
        switch self {
        case .worktrees: return String(localized: "Worktrees")
        case .docker: return String(localized: "Docker")
        case .caches: return String(localized: "Caches")
        case .git: return String(localized: "Git")
        case .procs: return String(localized: "Prozesse")
        }
    }

    var symbol: String {
        switch self {
        case .worktrees: return "arrow.triangle.branch"
        case .docker: return "shippingbox"
        case .caches: return "folder"
        case .git: return "arrow.triangle.merge"
        case .procs: return "cpu"
        }
    }
}

/// A removal or clearing in the background (AGENTS.md): queued, running, or failed with the command's output
/// (server/src/cleanupjobs.ts, as the gates show it on an entry).
struct CleanupJob: Codable, Hashable {
    /// queued | running | failed
    let phase: String
    /// ms
    let startedAt: Double
    var error: String? = nil

    var going: Bool { phase != "failed" }
    var failed: Bool { phase == "failed" }
}

/// What a gate answers to an action (`remove`, `clean`, `mole`, `retry`, `dismiss`); a refusal comes as an error.
struct CleanupAnswer: Decodable {
    let ok: Bool?
}

/// One category of the disk card: what it takes and how much of that is aufräumbar.
struct CleanupDiskPart: Hashable {
    let tab: CleanupTab
    var size: Double
    var tidy: Double
}

/// The disk of a machine and what each category takes of it, as far as the scans know.
struct CleanupDiskState {
    var disk: WorktreeDisk?
    var parts: [CleanupDiskPart]
    /// ms of the oldest of the scans that finished; nil before any
    var at: Double?

    var tidy: Double { parts.reduce(0) { $0 + $1.tidy } }
}

enum Cleanup {
    /// jobs that are still going (queued or running)
    static func runningJobs(_ jobs: [CleanupJob]?) -> Int {
        (jobs ?? []).filter(\.going).count
    }

    /// The disk card's numbers for one machine (desktop `diskOf`): Worktrees, Docker (only while it runs) and the
    /// caches, each with its aufräumbar part; the disk from whichever scan has it.
    static func diskState(docker: DockerScan?, caches: CachesScan?, worktrees: WorktreeScan?) -> CleanupDiskState {
        let wt = worktrees.map { Worktrees.totals($0.worktrees) }
        let ok = docker?.state == "ok"
        let parts = [
            CleanupDiskPart(tab: .worktrees, size: wt?.size ?? 0, tidy: wt?.tidy ?? 0),
            CleanupDiskPart(tab: .docker, size: ok ? docker.map(Docker.total) ?? 0 : 0, tidy: ok ? docker.map(Docker.tidyBytes) ?? 0 : 0),
            CleanupDiskPart(tab: .caches, size: caches.map(Caches.total) ?? 0, tidy: caches.map(Caches.tidyBytes) ?? 0),
        ]
        let ats = [docker?.at, caches?.at, worktrees?.at].compactMap { $0 }.filter { $0 > 0 }
        return CleanupDiskState(disk: docker?.disk ?? caches?.disk ?? worktrees?.disk, parts: parts, at: ats.min())
    }

    /// The volume's bar: each category with its aufräumbar part, then the rest of what is used – all clamped to the
    /// disk (Docker on a Mac lives in a VM file, its numbers may exceed what the volume shows as used).
    static func diskBar(_ disk: WorktreeDisk, _ parts: [CleanupDiskPart]) -> (parts: [CleanupDiskPart], rest: Double) {
        var left = Swift.max(0, disk.total - disk.free)
        let out = parts.map { p -> CleanupDiskPart in
            let size = Swift.min(p.size, left)
            left -= size
            return CleanupDiskPart(tab: p.tab, size: size, tidy: Swift.min(p.tidy, size))
        }
        return (out, left)
    }

    /// The Mac's data volume carries the name the Finder shows; elsewhere the machine and its mount point.
    static func volumeName(_ disk: WorktreeDisk, machine: String) -> String {
        disk.mount == "/System/Volumes/Data" ? "Macintosh HD" : "\(machine) · \(disk.mount)"
    }

    /// what the tab bar says next to Worktrees, Docker and Caches: their sizes over the shown machines
    static func tabSizes(_ states: [CleanupDiskState]) -> [CleanupTab: Double] {
        var out: [CleanupTab: Double] = [:]
        for state in states {
            for p in state.parts { out[p.tab, default: 0] += p.size }
        }
        return out
    }
}

// MARK: - store

/// The Docker and caches scans of the page's machines and what runs on them, shared by the shell (the disk card, the
/// tab sizes) and the Docker and Caches tabs. The shell polls; an action reloads its machine at once.
@MainActor
@Observable
final class CleanupStore {
    enum Kind: String {
        case docker, caches
    }

    private(set) var docker: [UUID: DockerScan] = [:]
    private(set) var caches: [UUID: CachesScan] = [:]
    /// `kind|server` → the error of the last load; "not_allowed" = Hollr there is too old (see `tooOld`)
    private(set) var errors: [String: String] = [:]
    /// `server|kind|key` → ms: actions just confirmed, shown as „wartet …“ until the server's list has their job
    private(set) var pending: [String: Double] = [:]
    /// `server|kind|key` of rows a retry or dismiss is on its way for
    private(set) var busy: Set<String> = []

    nonisolated static func key(_ server: Server, _ kind: Kind, _ key: String) -> String {
        "\(server.id.uuidString)|\(kind.rawValue)|\(key)"
    }

    private func errorKey(_ server: Server, _ kind: Kind) -> String { "\(kind.rawValue)|\(server.id.uuidString)" }

    func load(_ server: Server, _ kind: Kind, rescan: Bool = false) async {
        do {
            switch kind {
            case .docker: docker[server.id] = try await HollrClient.docker(server, rescan: rescan)
            case .caches: caches[server.id] = try await HollrClient.caches(server, rescan: rescan)
            }
            errors[errorKey(server, kind)] = nil
        } catch {
            errors[errorKey(server, kind)] = WorktreesStore.message(error)
        }
    }

    func load(_ servers: [Server], _ kinds: [Kind] = [.docker, .caches], rescan: Bool = false) async {
        await withTaskGroup(of: Void.self) { group in
            for server in servers {
                for kind in kinds {
                    group.addTask { await self.load(server, kind, rescan: rescan) }
                }
            }
        }
    }

    func error(_ server: Server, _ kind: Kind) -> String? { errors[errorKey(server, kind)] }

    /// an older Hollr on the server lacks the command and answers "not_allowed"
    func tooOld(_ server: Server, _ kind: Kind) -> Bool { error(server, kind) == WorktreesStore.tooOldCode }

    /// a scan runs on this machine (the disk card says „prüft …“)
    func scanning(_ server: Server) -> Bool {
        docker[server.id]?.scanning == true || caches[server.id]?.scanning != nil
    }

    /// something on these machines is being scanned or removed: the page asks again in 2 s, not in a minute
    func working(_ servers: [Server]) -> Bool {
        let ids = Set(servers.map(\.id.uuidString))
        if pending.keys.contains(where: { ids.contains(String($0.prefix(36))) }) { return true }
        return servers.contains { s in
            scanning(s) || Cleanup.runningJobs(docker[s.id]?.jobs) > 0 || Cleanup.runningJobs(caches[s.id]?.jobs) > 0
        }
    }

    /// queued or running jobs of a kind on these machines (the „N laufen …“ banner)
    func going(_ servers: [Server], _ kind: Kind) -> Int {
        servers.reduce(0) { n, s in
            let jobs = kind == .docker ? docker[s.id]?.jobs : caches[s.id]?.jobs
            let waiting = pending.keys.filter { $0.hasPrefix("\(s.id.uuidString)|\(kind.rawValue)|") }.count
            return n + Cleanup.runningJobs(jobs) + waiting
        }
    }

    /// a row's job: the server's, or one just confirmed that the server hasn't listed yet
    func job(_ server: Server, _ kind: Kind, _ key: String, _ job: CleanupJob?) -> CleanupJob? {
        if let job { return job }
        return pending[Self.key(server, kind, key)].map { CleanupJob(phase: "queued", startedAt: $0) }
    }

    func isBusy(_ server: Server, _ kind: Kind, _ key: String) -> Bool { busy.contains(Self.key(server, kind, key)) }

    /// Asks the server to start in the background: the rows say „wartet …“ at once, the list then shows the jobs.
    /// Returns the refusal, if any.
    func queue(_ server: Server, _ kind: Kind, _ keys: [String], _ send: () async throws -> Void) async -> String? {
        let now = Date().timeIntervalSince1970 * 1000
        for key in keys { pending[Self.key(server, kind, key)] = now }
        var refusal: String?
        do { try await send() } catch { refusal = WorktreesStore.message(error) }
        await load(server, kind)
        for key in keys { pending[Self.key(server, kind, key)] = nil }
        return refusal
    }

    /// a failed job again (the server checks once more first) or off its row; returns the error, if any
    func settle(_ server: Server, _ kind: Kind, _ key: String, retry: Bool) async -> String? {
        let k = Self.key(server, kind, key)
        busy.insert(k)
        var failure: String?
        do {
            switch (kind, retry) {
            case (.docker, true): try await HollrClient.retryDocker(server, key: key)
            case (.docker, false): try await HollrClient.dismissDocker(server, key: key)
            case (.caches, true): try await HollrClient.retryCache(server, id: key)
            case (.caches, false): try await HollrClient.dismissCache(server, id: key)
            }
        } catch {
            failure = WorktreesStore.message(error)
        }
        await load(server, kind)
        busy.remove(k)
        return failure
    }
}
