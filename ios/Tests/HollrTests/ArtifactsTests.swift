import XCTest
@testable import Hollr

/// „Build-Ordner …“ and „Build-Ordner ruhiger Worktrees“ (desktop views/worktrees/worktrees.ts, ArtifactsDialog.svelte).
final class ArtifactsTests: XCTestCase {
    private let day: Double = 86_400_000
    private let now: Double = 1_800_000_000_000

    /// a worktree as the server lists it; `extra` adds JSON fields
    private func worktree(_ path: String, lastChange: Double?, dirs: [(String, Double)], tidy: Bool = false,
                          extra: String = "") throws -> Worktree {
        let d = dirs.map { dir -> String in
            let name = dir.0.split(separator: "/").last.map(String.init) ?? dir.0
            return "{\"name\":\"\(name)\",\"size\":\(dir.1),\"path\":\"\(dir.0)\"}"
        }
        .joined(separator: ",")
        let change = lastChange.map { String($0) } ?? "null"
        let branch = path.split(separator: "/").last.map(String.init) ?? path
        let json = """
        {"path":"\(path)","repo":"/r/tendr","branch":"\(branch)","head":"abc","tool":"herdr",
         "lastCommit":null,"lastChange":\(change),"dirty":0,"unpushed":0,"merged":false,"missing":false,"tidy":\(tidy),
         "dirs":[\(d)]\(extra)}
        """
        return try JSONDecoder().decode(Worktree.self, from: Data(json.utf8))
    }

    private func folder(_ path: String, kind: ArtifactKind = .deps, size: Double = 100, refusal: String? = nil, soft: Bool = false) -> ArtifactFolder {
        ArtifactFolder(path: path, name: path, kind: kind, back: "bun/npm install", size: size, manifest: "package.json", ignored: true,
                       changedAt: 0, refusal: refusal, soft: soft)
    }

    func testQuietWorktreesAreUntouchedFor14DaysAndOnlyTheirKnownFoldersGo() throws {
        let old = try worktree("/w/old", lastChange: now - 20 * day, dirs: [("node_modules", 300), ("apps/web/.next", 200), ("logs", 50)])
        let fresh = try worktree("/w/fresh", lastChange: now - 2 * day, dirs: [("node_modules", 900)])
        let items = Artifacts.quiet([old, fresh], now: now)
        XCTAssertEqual(items.map(\.worktree.path), ["/w/old"])
        XCTAssertEqual(items.first?.dirs.map(\.name), ["node_modules", ".next"])
        XCTAssertEqual(items.first?.deps, 300)
        XCTAssertEqual(items.first?.build, 200)
        XCTAssertEqual(items.first?.size, 500)
    }

    func testAufraeumbarInASpaceGoingOrUnknownAgeAreNeverQuiet() throws {
        let tidy = try worktree("/w/tidy", lastChange: now - 30 * day, dirs: [("node_modules", 1)], tidy: true)
        let used = try worktree("/w/used", lastChange: now - 30 * day, dirs: [("node_modules", 1)],
                                extra: #","space":{"id":"w1","label":"tendr"}"#)
        let going = try worktree("/w/going", lastChange: now - 30 * day, dirs: [("node_modules", 1)],
                                 extra: #","artifacts":{"phase":"running","startedAt":1}"#)
        let unknown = try worktree("/w/unknown", lastChange: nil, dirs: [("node_modules", 1)])
        let quiet = try worktree("/w/quiet", lastChange: now - 30 * day, dirs: [("node_modules", 1)])
        XCTAssertEqual(Artifacts.quiet([tidy, used, going, unknown, quiet], now: now).map(\.worktree.path), ["/w/quiet"])
    }

    func testTheBiggestQuietWorktreeComesFirst() throws {
        let small = try worktree("/w/small", lastChange: now - 15 * day, dirs: [("target", 10)])
        let big = try worktree("/w/big", lastChange: now - 15 * day, dirs: [("target", 99)])
        XCTAssertEqual(Artifacts.quiet([small, big], now: now).map(\.worktree.path), ["/w/big", "/w/small"])
    }

    func testFoldersWithoutARefusalStartTicked() {
        let folders = [folder("node_modules"), folder("dist", kind: .build, refusal: "geändert", soft: true),
                       folder("vendor", refusal: "git verfolgt Dateien darin.")]
        XCTAssertEqual(Artifacts.initialPick(folders), ["node_modules"])
    }

    func testAHardRefusalNeverGoesASoftOneOnlyTrotzdem() {
        let folders = [folder("node_modules", size: 300), folder("dist", kind: .build, size: 50, refusal: "geändert", soft: true),
                       folder("vendor", size: 999, refusal: "git verfolgt Dateien darin.")]
        let plain = Artifacts.selection(folders, picked: ["node_modules", "vendor"])
        XCTAssertEqual(plain.chosen, ["node_modules"])
        XCTAssertFalse(plain.force)
        XCTAssertEqual(plain.size, 300)
        XCTAssertEqual(plain.deps, 300)
        let soft = Artifacts.selection(folders, picked: ["node_modules", "dist"])
        XCTAssertEqual(soft.chosen, ["node_modules", "dist"])
        XCTAssertTrue(soft.force)
        XCTAssertEqual(soft.size, 350)
        XCTAssertEqual(soft.deps, 300)
    }

    func testTheCheckDecodesAsTheServerSendsIt() throws {
        let json = """
        {"root":"/r/tendr","kind":"main","folders":[{"path":"node_modules","name":"node_modules","kind":"deps","back":"bun/npm install",
          "size":1024,"manifest":"package.json","ignored":true,"changedAt":5,"refusal":null,"soft":false}],
         "procs":[{"name":"node","count":2}],"open":"2 Shells, omp","blocked":"Ein Build läuft darin."}
        """
        let c = try JSONDecoder().decode(ArtifactsCheck.self, from: Data(json.utf8))
        XCTAssertEqual(c.folders.first?.kind, .deps)
        XCTAssertFalse(c.folders.first?.hard ?? true)
        XCTAssertEqual(c.procs.first?.count, 2)
        XCTAssertNotNil(c.blocked)
    }
}
