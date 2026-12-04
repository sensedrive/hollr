import Foundation

// „Aufräumen“ › Docker: the JSON of the `docker` gate (server/src/docker.ts `view`) – the stacks (compose projects,
// lul-workr's per-PR test servers), the build cache, images, volumes, containers, each with whether it is aufräumbar
// (`tidy`), why it can't go (`refusal`) and its job – and what the tab computes from it (desktop cleanup.ts).

/// lul-workr's sandbox base image or a project image built on it
struct DockerSandbox: Codable, Hashable {
    /// base | project
    let kind: String
    var version: String? = nil
    var node: Int? = nil
    var project: String? = nil
}

struct DockerImage: Codable, Hashable, Identifiable {
    let id: String
    /// what `docker image rm` gets: `repo:tag`, the id when it has no tag
    let ref: String
    var repo: String? = nil
    var tag: String? = nil
    /// bytes; `unique`: what removing it frees
    let size: Double
    let unique: Double
    /// ms
    let created: Double
    let containers: [String]
    let used: Int
    let dangling: Bool
    var sandbox: DockerSandbox? = nil
    var outdated: String? = nil
    var stack: String? = nil
    let tidy: Bool
    var refusal: String? = nil
    var job: CleanupJob? = nil
}

struct DockerContainer: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    let image: String
    /// running · exited · created · paused · restarting · dead
    let state: String
    let status: String
    let size: Double
    let created: Double
    /// ms; nil while it runs
    var stoppedAt: Double? = nil
    var stack: String? = nil
    var dokku: String? = nil
    let volumes: [String]
    var memory: Double? = nil
    let tidy: Bool
    var refusal: String? = nil
    var job: CleanupJob? = nil
}

struct DockerVolume: Codable, Hashable, Identifiable {
    let name: String
    let size: Double
    let links: Int
    let containers: [String]
    let anonymous: Bool
    var stack: String? = nil
    var orphanOf: String? = nil
    var orphanKind: String? = nil
    let tidy: Bool
    var refusal: String? = nil
    var job: CleanupJob? = nil

    var id: String { name }
}

struct DockerPR: Codable, Hashable {
    let n: Int
    /// open | merged | closed
    let state: String
    var url: String? = nil
}

struct DockerTeardown: Codable, Hashable {
    var cwd: String? = nil
    let cmd: String
}

struct DockerStack: Codable, Hashable, Identifiable {
    /// `compose:<project>` · `workr:<prefix>-<stackId>`
    let key: String
    /// compose | workr
    let kind: String
    let name: String
    var dir: String? = nil
    var dirMissing: Bool? = nil
    let containers: [String]
    let running: Int
    let total: Int
    /// bytes of RAM its running containers use
    let memory: Double
    let size: Double
    /// compose: its volumes (go only with `--volumes`)
    let volumeSize: Double
    let volumes: [String]
    var stoppedAt: Double? = nil
    var pr: DockerPR? = nil
    /// what tears it down; nil = nothing on this machine can
    var teardown: DockerTeardown? = nil
    let tidy: Bool
    /// what the confirmation has to say yes to (it runs, its PR is open) – then the removal sends `force`
    var refusal: String? = nil
    /// what nothing overrides (no teardown on this machine)
    var blocked: String? = nil
    var job: CleanupJob? = nil

    var id: String { key }
}

struct DockerTotals: Codable, Hashable {
    let images: Double
    let containers: Double
    let volumes: Double
    let cache: Double
}

struct DockerBuildCache: Codable, Hashable {
    let size: Double
    let reclaimable: Double
    let count: Int
    let tidy: Bool
    var job: CleanupJob? = nil
}

struct DockerScan: Codable {
    let host: String
    /// ms; nil before the first scan finished
    let at: Double?
    let scanning: Bool
    /// ok | missing (no docker binary) | stopped (the daemon doesn't answer)
    let state: String
    /// stopped: what docker said
    var daemonError: String? = nil
    /// Docker's version
    var server: String? = nil
    var disk: WorktreeDisk? = nil
    var totals: DockerTotals? = nil
    var reclaimable: DockerTotals? = nil
    var images: [DockerImage]? = nil
    var containers: [DockerContainer]? = nil
    var volumes: [DockerVolume]? = nil
    var cache: DockerBuildCache? = nil
    var stacks: [DockerStack]? = nil
    var memTotal: Double? = nil
    /// `docker image prune`'s job
    var dangling: CleanupJob? = nil
    var jobs: [CleanupJob]? = nil
}

/// Alle · Aufräumbar · one kind
enum DockerFilter: Hashable {
    case all, tidy, stacks, images, containers, volumes, cache
}

/// One removable thing of a confirmation.
struct DockerItem: Hashable, Identifiable {
    enum Kind: Hashable {
        case stack, image, container, volume, cache
    }

    let key: String
    let kind: Kind
    let name: String
    let size: Double
    /// why it can go, in a few words
    let why: String
    /// a stack that runs or whose PR is open: its removal has to send `force`
    var force = false

    var id: String { key }
}

struct DockerCounts: Equatable {
    var all = 0
    var tidy = 0
    var stacks = 0
    var images = 0
    var containers = 0
    var volumes = 0
    var cache = 0

    static func + (a: DockerCounts, b: DockerCounts) -> DockerCounts {
        DockerCounts(all: a.all + b.all, tidy: a.tidy + b.tidy, stacks: a.stacks + b.stacks, images: a.images + b.images,
                     containers: a.containers + b.containers, volumes: a.volumes + b.volumes, cache: a.cache + b.cache)
    }
}

struct DockerSections {
    var stacks: [DockerStack] = []
    /// shown when the filter lets the build cache through and it holds something
    var cache = false
    var images: [DockerImage] = []
    /// named volumes and those with a job; anonymous unused ones are one row (`anon`)
    var volumes: [DockerVolume] = []
    var anon: [DockerVolume] = []
    var containers: [DockerContainer] = []

    var isEmpty: Bool { stacks.isEmpty && !cache && images.isEmpty && volumes.isEmpty && anon.isEmpty && containers.isEmpty }
}

extension HollrClient {
    /// The cached scan with the live parts; starts a background scan when the last one is old (`rescan`: always).
    /// A server before „Aufräumen“ answers `HollrError.server("not_allowed")`.
    static func docker(_ server: Server, rescan: Bool = false) async throws -> DockerScan {
        try await fs(server, ["op": rescan ? "rescan" : "scan"], as: DockerScan.self, command: "docker")
    }

    /// Checks the entries now and queues them (one refused entry throws; with many, a refused one fails on its row).
    /// `force`: a stack that runs or whose PR is open – only after the confirmation said so; `volumes`: compose down
    /// --volumes, only when ticked.
    static func removeDocker(_ server: Server, keys: [String], force: Bool, volumes: Bool) async throws {
        var body: [String: Any] = ["op": "remove", "keys": keys]
        if force { body["force"] = true }
        if volumes { body["volumes"] = true }
        _ = try await fs(server, body, as: CleanupAnswer.self, command: "docker", seconds: 60)
    }

    static func retryDocker(_ server: Server, key: String) async throws {
        _ = try await fs(server, ["op": "retry", "key": key], as: CleanupAnswer.self, command: "docker", seconds: 60)
    }

    static func dismissDocker(_ server: Server, key: String) async throws {
        _ = try await fs(server, ["op": "dismiss", "key": key], as: CleanupAnswer.self, command: "docker")
    }
}

// MARK: - keys, sections, counts (desktop cleanup.ts)

enum Docker {
    static let buildCacheKey = "buildcache"
    static let danglingKey = "dangling"
    /// a list shows this many, the rest behind „N weitere“
    static let fold = 8

    static func key(_ i: DockerImage) -> String { "image:\(i.id)" }
    static func key(_ c: DockerContainer) -> String { "container:\(c.id)" }
    static func key(_ v: DockerVolume) -> String { "volume:\(v.name)" }
    static func key(_ s: DockerStack) -> String { "stack:\(s.key)" }

    /// what makes an entry aufräumbar, in a few words (the rows and the bulk confirmation say it)
    static func why(_ s: DockerStack) -> String {
        if let pr = s.pr {
            return pr.state == "merged" ? String(localized: "PR #\(String(pr.n)) gemergt") : String(localized: "PR #\(String(pr.n)) geschlossen")
        }
        return s.dirMissing == true ? String(localized: "Ordner fehlt") : String(localized: "seit einer Woche gestoppt")
    }

    static func why(_ i: DockerImage) -> String {
        i.dangling ? String(localized: "ohne Namen") : String(localized: "alte Version")
    }

    static func why(_ c: DockerContainer) -> String {
        c.name.hasPrefix("sandcastle-") ? String(localized: "Sandcastle-Lauf, gestoppt") : String(localized: "seit einer Woche gestoppt")
    }

    static func why(_ v: DockerVolume) -> String {
        v.anonymous ? String(localized: "anonym, an keinem Container") : String(localized: "\(v.orphanOf ?? "") ist abgebaut")
    }

    /// the stack's own confirmation: its one entry; `force` when it still runs or its PR is open
    static func item(_ s: DockerStack) -> DockerItem {
        DockerItem(key: key(s), kind: .stack, name: s.name, size: s.size, why: why(s), force: s.refusal != nil)
    }

    static func item(_ i: DockerImage) -> DockerItem {
        DockerItem(key: key(i), kind: .image, name: i.ref, size: i.unique, why: i.tidy ? why(i) : String(localized: "ungenutzt"))
    }

    static func item(_ v: DockerVolume) -> DockerItem {
        DockerItem(key: key(v), kind: .volume, name: v.name, size: v.size, why: v.tidy ? why(v) : String(localized: "ungenutzt"))
    }

    static func item(_ c: DockerContainer) -> DockerItem {
        DockerItem(key: key(c), kind: .container, name: c.name, size: c.size, why: c.tidy ? why(c) : String(localized: "gestoppt"))
    }

    static func cacheItem(_ c: DockerBuildCache) -> DockerItem {
        DockerItem(key: buildCacheKey, kind: .cache, name: String(localized: "Build-Cache"), size: c.reclaimable,
                   why: String(localized: "nicht in Benutzung"))
    }

    /// The force rule: a removal sends `force` only when one of its stacks still runs or its PR is open – what the
    /// confirmation said in orange. Everything else never goes by force.
    static func forces(_ items: [DockerItem]) -> Bool { items.contains { $0.force } }

    /// Everything aufräumbar, biggest first – what „Aufräumbare entfernen“ lists. Entries with a job are left out.
    static func tidyItems(_ scan: DockerScan) -> [DockerItem] {
        var out: [DockerItem] = []
        for s in scan.stacks ?? [] where s.tidy && s.job == nil && s.blocked == nil {
            out.append(item(s))
        }
        if let c = scan.cache, c.tidy, c.job == nil { out.append(cacheItem(c)) }
        for i in scan.images ?? [] where i.tidy && i.job == nil && i.refusal == nil {
            out.append(DockerItem(key: key(i), kind: .image, name: i.ref, size: i.unique, why: why(i)))
        }
        for v in scan.volumes ?? [] where v.tidy && v.job == nil && v.refusal == nil {
            out.append(DockerItem(key: key(v), kind: .volume, name: v.name, size: v.size, why: why(v)))
        }
        for c in scan.containers ?? [] where c.tidy && c.job == nil && c.refusal == nil {
            out.append(DockerItem(key: key(c), kind: .container, name: c.name, size: c.size, why: why(c)))
        }
        return stableSorted(out) { $0.size > $1.size }
    }

    static func counts(_ scan: DockerScan) -> DockerCounts {
        let stacks = scan.stacks ?? [], images = scan.images ?? [], containers = scan.containers ?? [], volumes = scan.volumes ?? []
        let cache = (scan.cache?.count ?? 0) > 0 ? 1 : 0
        let tidy = stacks.filter(\.tidy).count + images.filter(\.tidy).count + containers.filter(\.tidy).count
            + volumes.filter(\.tidy).count + (scan.cache?.tidy == true ? 1 : 0)
        return DockerCounts(all: stacks.count + images.count + containers.count + volumes.count + cache, tidy: tidy,
                            stacks: stacks.count, images: images.count, containers: containers.count, volumes: volumes.count, cache: cache)
    }

    /// The entries per section for a filter, biggest first (those with a job first: a failed removal must not hide
    /// behind „N weitere“); a stack's containers are listed with the stack only, except under „Container“.
    static func sections(_ scan: DockerScan, filter f: DockerFilter) -> DockerSections {
        let on = { (s: DockerFilter) in f == .all || f == .tidy || f == s }
        // the job keeps its entry in the list while it runs or after it failed, whatever the filter says
        let keep = { (tidy: Bool, job: CleanupJob?) in f != .tidy || tidy || job != nil }
        let rank = { (job: CleanupJob?) in job == nil ? 1 : 0 }
        var out = DockerSections()
        if on(.stacks) {
            out.stacks = stableSorted((scan.stacks ?? []).filter { keep($0.tidy, $0.job) }) {
                rank($0.job) != rank($1.job) ? rank($0.job) < rank($1.job) : $0.size > $1.size
            }
        }
        if on(.cache), let c = scan.cache, c.size > 0, keep(c.tidy, c.job) { out.cache = true }
        if on(.images) {
            out.images = stableSorted((scan.images ?? []).filter { keep($0.tidy, $0.job) }) {
                rank($0.job) != rank($1.job) ? rank($0.job) < rank($1.job) : $0.unique > $1.unique
            }
        }
        if on(.volumes) {
            let vols = stableSorted((scan.volumes ?? []).filter { keep($0.tidy, $0.job) }) {
                rank($0.job) != rank($1.job) ? rank($0.job) < rank($1.job) : $0.size > $1.size
            }
            let loose = { (v: DockerVolume) in v.anonymous && v.links == 0 && v.job == nil }
            out.volumes = vols.filter { !loose($0) }
            out.anon = vols.filter(loose)
        }
        if on(.containers) {
            out.containers = stableSorted((scan.containers ?? []).filter { keep($0.tidy, $0.job) && (f == .containers || $0.stack == nil) }) {
                rank($0.job) != rank($1.job) ? rank($0.job) < rank($1.job) : $0.size > $1.size
            }
        }
        return out
    }

    static func total(_ scan: DockerScan) -> Double {
        guard let t = scan.totals else { return 0 }
        return t.images + t.containers + t.volumes + t.cache
    }

    /// what the aufräumbar entries free (the build cache's reclaimable part)
    static func tidyBytes(_ scan: DockerScan) -> Double { tidyItems(scan).reduce(0) { $0 + $1.size } }

    /// the bars' 100 %: the biggest stack, image, volume or the build cache
    static func maxSize(_ scan: DockerScan) -> Double {
        let sizes = [scan.cache?.size ?? 0] + (scan.stacks ?? []).map(\.size) + (scan.images ?? []).map(\.unique) + (scan.volumes ?? []).map(\.size)
        return Swift.max(1, sizes.max() ?? 0)
    }

    /// `compose:bpg` → `bpg`
    static func stackName(_ key: String) -> String {
        key.replacingOccurrences(of: #"^\w+:"#, with: "", options: .regularExpression)
    }

    /// an anonymous volume's name: a hash nobody chose
    static func isAnonymous(_ name: String) -> Bool {
        name.range(of: #"^[0-9a-f]{48,64}$"#, options: .regularExpression) != nil
    }

    /// the command each kind of entry goes with (the confirmation's footer)
    static func command(_ item: DockerItem) -> String {
        if item.key == danglingKey { return "docker image prune" }
        switch item.kind {
        case .stack: return "lul-workr / compose down"
        case .image: return "docker image rm"
        case .container: return "docker container rm"
        case .volume: return "docker volume rm"
        case .cache: return "docker builder prune"
        }
    }

    /// a sort that keeps the server's order between equals (the desktop's Array.sort is stable)
    static func stableSorted<T>(_ list: [T], by less: (T, T) -> Bool) -> [T] {
        list.enumerated().sorted { a, b in
            if less(a.element, b.element) { return true }
            if less(b.element, a.element) { return false }
            return a.offset < b.offset
        }.map { $0.element }
    }
}
