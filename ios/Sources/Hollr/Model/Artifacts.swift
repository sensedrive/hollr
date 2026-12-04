import Foundation

// „Build-Ordner …“: the recreatable folders (node_modules, target, …) of a main checkout or worktree, removed by the
// server in the background (`gate artifacts`, server/src/artifacts.ts), and „Build-Ordner ruhiger Worktrees“. The JSON
// shapes mirror the server; the rules follow the desktop app (desktop/src/lib/views/worktrees/worktrees.ts,
// ArtifactsDialog.svelte, QuietDialog.svelte).

/// A removal of build folders on a worktree's or main checkout's row.
struct ArtifactJob: Codable, Hashable {
    /// queued | running | failed
    let phase: String
    /// ms
    let startedAt: Double
    var error: String? = nil

    var failed: Bool { phase == "failed" }
    var going: Bool { phase != "failed" }
}

/// deps: back with the next install (a download) · build: back with the next build
enum ArtifactKind: String, Codable, Hashable {
    case deps, build
}

/// One folder as the server checked it right now.
struct ArtifactFolder: Codable, Hashable, Identifiable {
    /// relative to the checkout
    let path: String
    let name: String
    let kind: ArtifactKind
    /// how it comes back („bun/npm install“, „cargo build“)
    let back: String
    let size: Double
    let manifest: String?
    let ignored: Bool
    /// ms
    let changedAt: Double
    let refusal: String?
    /// only „trotzdem“ (a second confirmation) lets it go: changed in the last 24 h
    let soft: Bool

    var id: String { path }
    /// refused for good: not even „trotzdem“
    var hard: Bool { refusal != nil && !soft }
}

struct ArtifactProcs: Codable, Hashable {
    let name: String
    let count: Int
}

struct ArtifactsCheck: Codable, Hashable {
    let root: String
    /// main | worktree
    let kind: String
    let folders: [ArtifactFolder]
    /// processes that block it (building, installing …), by name
    let procs: [ArtifactProcs]
    /// shells, multiplexers and agent CLIs open in it – they don't block: „2 Shells, omp“
    let open: String?
    /// why nothing can go now
    let blocked: String?
}

struct ArtifactsQueued: Decodable {
    var ok: Bool? = nil
    var queued: Int? = nil
    var failed: Int? = nil
}

extension HollrClient {
    static func checkArtifacts(_ server: Server, root: String) async throws -> ArtifactsCheck {
        try await fs(server, ["op": "check", "root": root], as: ArtifactsCheck.self, command: "artifacts", seconds: 60)
    }

    /// `force` only after the sheet's second confirmation (folders changed in the last 24 h)
    static func removeArtifacts(_ server: Server, root: String, dirs: [String], force: Bool) async throws {
        var body: [String: Any] = ["op": "remove", "root": root, "dirs": dirs]
        if force { body["force"] = true }
        _ = try await fs(server, body, as: ArtifactsQueued.self, command: "artifacts", seconds: 60)
    }

    /// „Build-Ordner ruhiger Worktrees“: each checked again, never forced; a refused one fails on its row
    static func removeArtifacts(_ server: Server, items: [(root: String, dirs: [String])]) async throws {
        let list: [[String: Any]] = items.map { ["root": $0.root, "dirs": $0.dirs] }
        _ = try await fs(server, ["op": "bulk", "items": list], as: ArtifactsQueued.self, command: "artifacts", seconds: 120)
    }

    static func retryArtifacts(_ server: Server, root: String) async throws {
        _ = try await fs(server, ["op": "retry", "root": root], as: ArtifactsQueued.self, command: "artifacts", seconds: 60)
    }

    static func dismissArtifacts(_ server: Server, root: String) async throws {
        _ = try await fs(server, ["op": "dismiss", "root": root], as: ArtifactsQueued.self, command: "artifacts")
    }
}

/// One quiet worktree of „Build-Ordner ruhiger Worktrees“ with the folders that would go.
struct ArtifactQuietItem: Identifiable {
    let worktree: Worktree
    let dirs: [HeavyDir]
    let deps: Double
    let build: Double
    var server: Server? = nil
    /// the machine, under „Alle“
    var machine: String? = nil

    var size: Double { deps + build }
    var id: String { (server.map { WorktreesStore.key($0, worktree.path) }) ?? worktree.path }
}

/// what the sheet's ticks add up to
struct ArtifactSelection: Equatable {
    var chosen: [String] = []
    /// a soft one (changed in the last 24 h) is ticked: „Trotzdem entfernen“, sent with `force`
    var force = false
    var size: Double = 0
    /// of those, dependencies (a download to get back)
    var deps: Double = 0
}

enum Artifacts {
    /// the names the server removes, and what kind each is
    static let kinds: [String: ArtifactKind] = [
        "node_modules": .deps, ".venv": .deps, "venv": .deps, "vendor": .deps, "Pods": .deps,
        "target": .build, ".next": .build, "dist": .build, "build": .build, "DerivedData": .build,
    ]

    /// a worktree untouched this long, in no space and not aufräumbar, is „ruhig“: its build folders may go in bulk
    static let quietMs: Double = 14 * 86_400_000

    /// Worktrees whose build folders can go in bulk: untouched for 14 days, in no space, not aufräumbar (those go
    /// whole), folder there and known to git, nothing running for it; only the known folder names. The biggest first.
    static func quiet(_ list: [Worktree], now: Double) -> [ArtifactQuietItem] {
        var out: [ArtifactQuietItem] = []
        for w in list {
            if w.tidy || w.space != nil || w.missing || w.isOrphan || w.job != nil || w.artifacts != nil { continue }
            guard let change = w.lastChange, now - change >= quietMs else { continue }
            let dirs = (w.dirs ?? []).filter { kinds[$0.name] != nil }
            if dirs.isEmpty { continue }
            var deps: Double = 0
            var build: Double = 0
            for d in dirs {
                if kinds[d.name] == .deps { deps += d.size } else { build += d.size }
            }
            out.append(ArtifactQuietItem(worktree: w, dirs: dirs, deps: deps, build: build))
        }
        return out.sorted { $0.size > $1.size }
    }

    /// The folders a removal takes: the ticked ones that may go (a hard refusal never; a soft one only „trotzdem“).
    static func selection(_ folders: [ArtifactFolder], picked: Set<String>) -> ArtifactSelection {
        let chosen = folders.filter { picked.contains($0.path) && !$0.hard }
        return ArtifactSelection(chosen: chosen.map(\.path),
                                 force: chosen.contains { $0.soft },
                                 size: chosen.reduce(0) { $0 + $1.size },
                                 deps: chosen.filter { $0.kind == .deps }.reduce(0) { $0 + $1.size })
    }

    /// what starts ticked: every folder without a refusal
    static func initialPick(_ folders: [ArtifactFolder]) -> Set<String> {
        Set(folders.filter { $0.refusal == nil }.map(\.path))
    }
}
