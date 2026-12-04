import Foundation

// „Aufräumen“ › Caches: the JSON of the `caches` gate (server/src/caches.ts `view`) – the developer tools' caches that
// exist on a machine, each with the tool's own command (null = only shown), and on a Mac Mole's previews and jobs
// (server/src/mole.ts) – and what the tab computes from them (desktop cleanup.ts).

struct CacheEntry: Codable, Hashable, Identifiable {
    let id: String
    let label: String
    let path: String
    let note: String
    /// the tool's own command, as it runs; nil = only shown
    var command: String? = nil
    /// why there is none
    var showOnly: String? = nil
    /// Playwright: browser versions a newer one replaced, and what they take
    var old: [String]? = nil
    var oldSize: Double? = nil
    /// bytes; nil until measured
    var size: Double? = nil
    let tidy: Bool
    var job: CleanupJob? = nil
}

struct CachesProgress: Codable, Hashable {
    let done: Int
    let total: Int
}

/// One candidate of `mo purge --dry-run`.
struct MolePurgeItem: Codable, Hashable, Identifiable {
    /// as Mole prints it: `~/projects/tendr/node_modules`
    let path: String
    let name: String
    /// deps | build
    let kind: String
    /// bytes; nil when Mole could not measure it
    var size: Double? = nil
    /// in a cloud-synced folder: `mo purge --yes` leaves it out
    let cloud: Bool

    var id: String { path }
    /// where it lies: the path without its own name
    var folder: String { path.count > name.count ? String(path.dropLast(name.count + 1)) : path }
}

struct MoleCleanSection: Codable, Hashable, Identifiable {
    let name: String
    let items: Int
    let size: Double
    let unknown: Int

    var id: String { name }
}

struct MoleTrash: Codable, Hashable {
    var size: Double? = nil
    let items: Int
}

struct MoleCleanPreview: Codable, Hashable {
    let sections: [MoleCleanSection]
    let total: Double
    let items: Int
    var trash: MoleTrash? = nil
}

struct MolePurge: Codable, Hashable {
    let at: Double
    let items: [MolePurgeItem]
    var error: String? = nil
}

struct MoleClean: Codable, Hashable {
    let at: Double
    let preview: MoleCleanPreview
    let systemSkipped: Bool
    var error: String? = nil
}

/// Mole's jobs, by their id on the gate (`caches` `{op: mole, id}`, retried and dismissed like a cache).
enum MoleJob: String, Identifiable {
    case install = "mole-install"
    case purge = "mole-purge"
    case clean = "mole-clean"

    var id: String { rawValue }
}

/// Mole (tw93/Mole, macOS): installed or not, its two previews and its jobs
struct MoleState: Codable, Hashable {
    let installed: Bool
    var version: String? = nil
    /// Homebrew is there: „Mole installieren“ works
    let brew: Bool
    var purge: MolePurge? = nil
    var clean: MoleClean? = nil
    /// by job id (`mole-purge` …)
    var jobs: [String: CleanupJob]? = nil

    func job(_ id: MoleJob) -> CleanupJob? { jobs?[id.rawValue] }
}

struct CachesScan: Codable {
    let host: String
    let at: Double?
    /// while the sizes are measured
    var scanning: CachesProgress? = nil
    var disk: WorktreeDisk? = nil
    let caches: [CacheEntry]
    var jobs: [CleanupJob]? = nil
    var mole: MoleState? = nil

    /// the list stands only after the first scan
    var listing: Bool { at == nil && scanning != nil }
}

/// Alle · Leerbar
enum CacheFilter: Hashable {
    case all, tidy
}

extension HollrClient {
    /// The cached scan with the live parts; starts a background scan when the last one is old (`rescan`: always).
    static func caches(_ server: Server, rescan: Bool = false) async throws -> CachesScan {
        try await fs(server, ["op": rescan ? "rescan" : "scan"], as: CachesScan.self, command: "caches")
    }

    /// queues the cache's own command
    static func cleanCache(_ server: Server, id: String) async throws {
        _ = try await fs(server, ["op": "clean", "id": id], as: CleanupAnswer.self, command: "caches", seconds: 60)
    }

    /// a failed clearing (or Mole job) again
    static func retryCache(_ server: Server, id: String) async throws {
        _ = try await fs(server, ["op": "retry", "id": id], as: CleanupAnswer.self, command: "caches", seconds: 60)
    }

    /// a failed clearing (or Mole job) off its row
    static func dismissCache(_ server: Server, id: String) async throws {
        _ = try await fs(server, ["op": "dismiss", "id": id], as: CleanupAnswer.self, command: "caches")
    }

    /// queues a Mole job; `mole-purge` carries exactly the preview's candidates the confirmation listed
    static func runMole(_ server: Server, _ job: MoleJob, paths: [String]? = nil) async throws {
        var body: [String: Any] = ["op": "mole", "id": job.rawValue]
        if let paths { body["paths"] = paths }
        _ = try await fs(server, body, as: CleanupAnswer.self, command: "caches", seconds: 60)
    }
}

enum Caches {
    /// a cache's note or why it is only shown, as the server words it (German), in the app's language when the
    /// catalog has it (the desktop app's `t(c.note)`)
    static func serverText(_ text: String) -> String {
        Bundle.main.localizedString(forKey: text, value: text, table: nil)
    }

    static func total(_ scan: CachesScan) -> Double { scan.caches.reduce(0) { $0 + ($1.size ?? 0) } }

    static func tidyBytes(_ scan: CachesScan) -> Double { scan.caches.reduce(0) { $0 + ($1.tidy ? ($1.size ?? 0) : 0) } }

    /// the rows for a filter, biggest first (unmeasured last); a clearing keeps its row whatever the filter
    static func shown(_ list: [CacheEntry], filter: CacheFilter) -> [CacheEntry] {
        Docker.stableSorted(list.filter { filter == .all || $0.tidy || $0.job != nil }) { ($0.size ?? -1) > ($1.size ?? -1) }
    }

    /// what `mo purge --yes` takes: every candidate of the preview but those in cloud-synced folders
    static func purgeTargets(_ mole: MoleState?) -> [MolePurgeItem] {
        (mole?.purge?.items ?? []).filter { !$0.cloud }
    }

    /// the bytes of candidates of one kind (deps | build), nil for all
    static func purgeBytes(_ items: [MolePurgeItem], kind: String? = nil) -> Double {
        items.filter { kind == nil || $0.kind == kind }.reduce(0) { $0 + ($1.size ?? 0) }
    }
}
