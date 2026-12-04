import XCTest
@testable import Hollr

/// „Aufräumen“ › Docker, Caches and the disk card: the rules of the desktop app's views/cleanup/cleanup.ts and
/// data.svelte.ts on the JSON of the `docker` and `caches` gates (server/src/docker.ts, caches.ts, mole.ts).
final class CleanupTests: XCTestCase {
    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    /// workr as the gate shows it: two stacks (one merged and stopped-ish, one with its PR open), the build cache,
    /// three images (one dangling, one used, one outdated whose removal failed), two volumes (one anonymous loose,
    /// one named), two containers (one of a stack)
    private let dockerJSON = """
    {
      "version": 1, "host": "workr", "at": 1700000000000, "scanning": false, "state": "ok", "server": "29.1",
      "disk": { "mount": "/", "total": 1000, "free": 400 },
      "totals": { "images": 100, "containers": 20, "volumes": 50, "cache": 30 },
      "reclaimable": { "images": 40, "containers": 5, "volumes": 30, "cache": 25 },
      "images": [
        { "id": "sha256:aa", "ref": "sha256:aa", "repo": null, "tag": null, "size": 12, "unique": 12, "created": 1, "containers": [], "used": 0,
          "dangling": true, "tidy": true, "refusal": null },
        { "id": "sha256:bb", "ref": "mysql:9.7.0", "repo": "mysql", "tag": "9.7.0", "size": 60, "unique": 50, "created": 2, "containers": ["db"], "used": 1,
          "dangling": false, "tidy": false, "refusal": "Ein Container benutzt es." },
        { "id": "sha256:cc", "ref": "lul-workr-sandbox:1.0.9-node24", "repo": "lul-workr-sandbox", "tag": "1.0.9-node24", "size": 21, "unique": 21,
          "created": 3, "containers": [], "used": 0, "dangling": false, "sandbox": { "kind": "base", "version": "1.0.9", "node": 24 },
          "outdated": "lul-workr ist auf 1.1.5", "tidy": true, "refusal": null,
          "job": { "phase": "failed", "startedAt": 5, "error": "conflict" } }
      ],
      "containers": [
        { "id": "c1", "name": "sandcastle-1a62", "image": "sandcastle:tendr", "state": "exited", "status": "Exited (0) 3 weeks ago", "size": 3,
          "created": 1, "stoppedAt": 10, "volumes": [], "tidy": true, "refusal": null },
        { "id": "c2", "name": "tendr-pr-2624-web.1", "image": "tendr:pr-2624", "state": "running", "status": "Up", "size": 4, "created": 1,
          "stoppedAt": null, "stack": "workr:tendr-pr-2624", "volumes": [], "memory": 500, "tidy": false, "refusal": "Läuft." }
      ],
      "volumes": [
        { "name": "50af8f93aa50af8f93aa50af8f93aa50af8f93aa50af8f93aa50af8f93aa1234", "size": 9, "links": 0, "containers": [], "anonymous": true,
          "tidy": true, "refusal": null },
        { "name": "bpg_mongo_data", "size": 2, "links": 0, "containers": [], "anonymous": false, "orphanOf": "bpg", "orphanKind": "compose",
          "tidy": true, "refusal": null }
      ],
      "cache": { "size": 30, "reclaimable": 25, "count": 283, "tidy": true },
      "stacks": [
        { "key": "workr:tendr-pr-2624", "kind": "workr", "name": "tendr-pr-2624", "dir": "/Users/m/projects/tendr", "containers": ["tendr-pr-2624-web.1"],
          "running": 18, "total": 18, "memory": 5000, "size": 93, "volumeSize": 0, "volumes": [], "stoppedAt": null,
          "pr": { "n": 2624, "state": "merged" }, "teardown": { "cwd": "/Users/m/projects/tendr", "cmd": "yarn workr:destroy --pr 2624 --yes" },
          "tidy": true, "refusal": null, "blocked": null },
        { "key": "workr:tendr-pr-3809", "kind": "workr", "name": "tendr-pr-3809", "containers": [], "running": 18, "total": 18, "memory": 4800,
          "size": 12, "volumeSize": 0, "volumes": [], "stoppedAt": null, "pr": { "n": 3809, "state": "open" },
          "teardown": { "cmd": "yarn workr:destroy --pr 3809 --yes" }, "tidy": false,
          "refusal": "PR #3809 ist noch offen – nur nach Bestätigung abbauen.", "blocked": null },
        { "key": "compose:haccp", "kind": "compose", "name": "haccp", "dirMissing": true, "containers": [], "running": 1, "total": 2, "memory": 0,
          "size": 1, "volumeSize": 0, "volumes": [], "stoppedAt": null, "teardown": null, "tidy": true,
          "refusal": "Kein Abbau bekannt.", "blocked": "Kein Abbau bekannt." }
      ],
      "memTotal": 30000,
      "dangling": null,
      "jobs": [
        { "key": "image:sha256:cc", "label": "Image lul-workr-sandbox", "phase": "failed", "startedAt": 5, "at": 6, "error": "conflict" },
        { "key": "buildcache", "label": "Build-Cache", "phase": "running", "startedAt": 7, "at": 7 },
        { "key": "dangling", "label": "Images ohne Namen", "phase": "queued", "startedAt": 8, "at": 8 }
      ]
    }
    """

    private let cachesJSON = """
    {
      "host": "MacBook-Pro16", "at": 1700000100000, "scanning": null,
      "disk": { "mount": "/System/Volumes/Data", "total": 500, "free": 300 },
      "caches": [
        { "id": "bun", "label": "bun", "path": "/Users/m/.bun/install/cache", "note": "lädt beim nächsten Install neu",
          "command": "bun pm cache rm", "size": 27, "tidy": true },
        { "id": "cargo", "label": "Cargo-Registry", "path": "/Users/m/.cargo/registry", "note": "lädt beim nächsten Build neu",
          "command": null, "showOnly": "cargo-cache ist nicht installiert – nur angezeigt", "size": 100, "tidy": false },
        { "id": "brew", "label": "Homebrew", "path": "/Users/m/Library/Caches/Homebrew", "note": "alte Downloads",
          "command": "brew cleanup -s", "size": 74, "tidy": true, "job": { "phase": "running", "startedAt": 9 } },
        { "id": "npm", "label": "npm", "path": "/Users/m/.npm/_cacache", "note": "lädt beim nächsten Install neu",
          "command": "npm cache clean --force", "tidy": false }
      ],
      "jobs": [{ "key": "cache:brew", "label": "Homebrew", "phase": "running", "startedAt": 9, "at": 9 }],
      "mole": {
        "installed": true, "version": "1.75.0", "brew": true,
        "purge": { "at": 1, "items": [
          { "path": "~/projects/tendr/node_modules", "name": "node_modules", "kind": "deps", "size": 1900, "cloud": false },
          { "path": "~/Documents/x/dist", "name": "dist", "kind": "build", "size": null, "cloud": true },
          { "path": "~/projects/hollr/target", "name": "target", "kind": "build", "size": 2800, "cloud": false }
        ] },
        "clean": { "at": 1, "preview": { "sections": [{ "name": "Logs", "items": 18, "size": 210, "unknown": 2 }], "total": 210, "items": 18,
                   "trash": { "size": null, "items": 12 } }, "systemSkipped": true },
        "jobs": { "mole-purge": { "phase": "failed", "startedAt": 3, "error": "Mole fand mehr" } }
      }
    }
    """

    private func docker() throws -> DockerScan { try decode(DockerScan.self, dockerJSON) }
    private func caches() throws -> CachesScan { try decode(CachesScan.self, cachesJSON) }

    // MARK: Docker

    func testDecodesTheGatesScan() throws {
        let scan = try docker()
        XCTAssertEqual(scan.images?.count, 3)
        XCTAssertEqual(scan.stacks?.first?.pr?.n, 2624)
        XCTAssertEqual(scan.images?[2].job?.failed, true)
        XCTAssertEqual(scan.images?[2].sandbox?.node, 24)
        XCTAssertNil(scan.dangling)
        XCTAssertEqual(scan.stacks?[2].blocked, "Kein Abbau bekannt.")
    }

    func testDockerBeforeTheFirstScanHasNoLists() throws {
        let scan = try decode(DockerScan.self, #"{"host":"x","at":null,"scanning":true,"state":"ok","jobs":[]}"#)
        XCTAssertEqual(Docker.counts(scan), DockerCounts())
        XCTAssertTrue(Docker.tidyItems(scan).isEmpty)
        XCTAssertEqual(Docker.total(scan), 0)
        XCTAssertTrue(Docker.sections(scan, filter: .all).isEmpty)
    }

    func testDockerNotRunningSaysWhatDockerSaid() throws {
        let scan = try decode(DockerScan.self, #"{"host":"m","at":1,"scanning":false,"state":"stopped","daemonError":"Cannot connect to the Docker daemon"}"#)
        XCTAssertEqual(scan.state, "stopped")
        XCTAssertEqual(scan.daemonError, "Cannot connect to the Docker daemon")
    }

    func testCountsPerKind() throws {
        let c = Docker.counts(try docker())
        XCTAssertEqual(c, DockerCounts(all: 3 + 3 + 2 + 2 + 1, tidy: 2 + 2 + 1 + 2 + 1, stacks: 3, images: 3, containers: 2, volumes: 2, cache: 1))
        XCTAssertEqual((c + c).all, 22)
    }

    func testTidyItemsLeaveOutJobsRefusalsAndBlockedStacksBiggestFirst() throws {
        let items = Docker.tidyItems(try docker())
        // the merged stack, the build cache (its reclaimable part), the dangling image, both volumes, the stopped
        // sandcastle container – not the failed image (it has a job), not the blocked compose stack
        XCTAssertEqual(items.map(\.key), [
            "stack:workr:tendr-pr-2624", "buildcache", "image:sha256:aa",
            "volume:50af8f93aa50af8f93aa50af8f93aa50af8f93aa50af8f93aa50af8f93aa1234", "container:c1", "volume:bpg_mongo_data",
        ])
        XCTAssertEqual(items.map(\.size), [93, 25, 12, 9, 3, 2])
        XCTAssertEqual(Docker.tidyBytes(try docker()), 144)
    }

    func testTheForceRule() throws {
        let scan = try docker()
        let stacks = scan.stacks ?? []
        // merged PR: no force; PR open: the confirmation's „Trotzdem abbauen“ sends force
        XCTAssertFalse(Docker.forces([Docker.item(stacks[0])]))
        XCTAssertTrue(Docker.forces([Docker.item(stacks[1])]))
        // the bulk of the aufräumbar ones forces only when one of its stacks runs or has its PR open
        XCTAssertFalse(Docker.forces(Docker.tidyItems(scan)))
        // images, volumes, containers never go by force
        XCTAssertFalse(Docker.forces((scan.images ?? []).map { Docker.item($0) } + (scan.containers ?? []).map { Docker.item($0) }))
    }

    func testSectionsAll() throws {
        let sec = Docker.sections(try docker(), filter: .all)
        XCTAssertEqual(sec.stacks.map(\.name), ["tendr-pr-2624", "tendr-pr-3809", "haccp"])
        XCTAssertTrue(sec.cache)
        // the one with a job first (a failed removal must not hide), then by what removing frees
        XCTAssertEqual(sec.images.map(\.id), ["sha256:cc", "sha256:bb", "sha256:aa"])
        // the anonymous loose volume is its own row
        XCTAssertEqual(sec.anon.count, 1)
        XCTAssertEqual(sec.volumes.map(\.name), ["bpg_mongo_data"])
        // a stack's container is listed with the stack only
        XCTAssertEqual(sec.containers.map(\.id), ["c1"])
    }

    func testSectionsTidyKeepJobs() throws {
        let sec = Docker.sections(try docker(), filter: .tidy)
        XCTAssertEqual(sec.stacks.map(\.name), ["tendr-pr-2624", "haccp"])
        XCTAssertEqual(sec.images.map(\.id), ["sha256:cc", "sha256:aa"])
        XCTAssertTrue(sec.cache)
    }

    func testSectionsOneKind() throws {
        let scan = try docker()
        let containers = Docker.sections(scan, filter: .containers)
        XCTAssertTrue(containers.stacks.isEmpty && containers.images.isEmpty && !containers.cache)
        // under „Container“ every one, the stacks' too
        XCTAssertEqual(Set(containers.containers.map(\.id)), ["c1", "c2"])
        let cache = Docker.sections(scan, filter: .cache)
        XCTAssertTrue(cache.cache)
        XCTAssertTrue(cache.stacks.isEmpty && cache.images.isEmpty && cache.volumes.isEmpty && cache.anon.isEmpty && cache.containers.isEmpty)
    }

    func testTotalsAndRunningJobs() throws {
        let scan = try docker()
        XCTAssertEqual(Docker.total(scan), 200)
        XCTAssertEqual(Cleanup.runningJobs(scan.jobs), 2)
        XCTAssertEqual(Cleanup.runningJobs(nil), 0)
        XCTAssertEqual(Docker.maxSize(scan), 93)
    }

    func testHelpers() {
        XCTAssertEqual(Docker.stackName("compose:bpg"), "bpg")
        XCTAssertEqual(Docker.stackName("workr:tendr-pr-2624"), "tendr-pr-2624")
        XCTAssertTrue(Docker.isAnonymous(String(repeating: "a1", count: 32)))
        XCTAssertFalse(Docker.isAnonymous("bpg_mongo_data"))
        XCTAssertEqual(Docker.stableSorted([(1, "a"), (2, "b"), (1, "c"), (2, "d")]) { $0.0 > $1.0 }.map { $0.1 }, ["b", "d", "a", "c"])
    }

    // MARK: Caches and Mole

    func testCachesTotalsAndFilter() throws {
        let scan = try caches()
        XCTAssertEqual(Caches.total(scan), 27 + 100 + 74)
        XCTAssertEqual(Caches.tidyBytes(scan), 27 + 74)
        XCTAssertEqual(Caches.shown(scan.caches, filter: .all).map(\.id), ["cargo", "brew", "bun", "npm"])
        XCTAssertEqual(Caches.shown(scan.caches, filter: .tidy).map(\.id), ["brew", "bun"])
        XCTAssertEqual(Cleanup.runningJobs(scan.jobs), 1)
        XCTAssertFalse(scan.listing)
    }

    func testMolePreviewAndJobs() throws {
        let mole = try XCTUnwrap(try caches().mole)
        // `mo purge --yes` leaves the cloud-synced one out: the confirmation lists exactly the rest
        XCTAssertEqual(Caches.purgeTargets(mole).map(\.path), ["~/projects/tendr/node_modules", "~/projects/hollr/target"])
        XCTAssertEqual(Caches.purgeBytes(Caches.purgeTargets(mole)), 4700)
        XCTAssertEqual(Caches.purgeBytes(Caches.purgeTargets(mole), kind: "deps"), 1900)
        XCTAssertEqual(mole.job(.purge)?.error, "Mole fand mehr")
        XCTAssertNil(mole.job(.clean))
        XCTAssertEqual(mole.clean?.preview.trash?.items, 12)
        XCTAssertEqual(mole.purge?.items.first?.folder, "~/projects/tendr")
        XCTAssertTrue(Caches.purgeTargets(nil).isEmpty)
    }

    // MARK: the disk card

    func testDiskStateTakesEachCategory() throws {
        let worktrees = try decode(WorktreeScan.self, """
        {"host":"workr","at":1600000000000,"scanning":null,"repos":[],"worktrees":[
          {"path":"/w/a","repo":"/r","branch":"a","head":"abc","tool":"herdr","lastCommit":null,"lastChange":null,"dirty":0,"unpushed":0,
           "merged":true,"missing":false,"size":40,"tidy":true},
          {"path":"/w/b","repo":"/r","branch":"b","head":"abd","tool":"herdr","lastCommit":null,"lastChange":null,"dirty":1,"unpushed":0,
           "merged":false,"missing":false,"size":60,"tidy":false}
        ]}
        """)
        let state = Cleanup.diskState(docker: try docker(), caches: try caches(), worktrees: worktrees)
        XCTAssertEqual(state.parts.map(\.tab), [.worktrees, .docker, .caches])
        XCTAssertEqual(state.parts.map(\.size), [100, 200, 201])
        XCTAssertEqual(state.parts.map(\.tidy), [40, 144, 101])
        XCTAssertEqual(state.tidy, 285)
        // the disk from Docker's scan first, the oldest scan's time
        XCTAssertEqual(state.disk?.mount, "/")
        XCTAssertEqual(state.at, 1600000000000)
        XCTAssertEqual(Cleanup.tabSizes([state, state])[.docker], 400)
    }

    func testDiskStateWithoutDockerRunning() throws {
        let stopped = try decode(DockerScan.self, #"{"host":"m","at":1,"scanning":false,"state":"stopped","totals":{"images":5,"containers":0,"volumes":0,"cache":0}}"#)
        let state = Cleanup.diskState(docker: stopped, caches: try caches(), worktrees: nil)
        XCTAssertEqual(state.parts[1].size, 0)
        XCTAssertEqual(state.parts[0].size, 0)
        XCTAssertEqual(state.disk?.mount, "/System/Volumes/Data")
        XCTAssertNil(Cleanup.diskState(docker: nil, caches: nil, worktrees: nil).at)
    }

    func testDiskBarClampsToWhatIsUsed() {
        let disk = WorktreeDisk(mount: "/System/Volumes/Data", total: 100, free: 40)
        let parts = [CleanupDiskPart(tab: .worktrees, size: 20, tidy: 5),
                     CleanupDiskPart(tab: .docker, size: 50, tidy: 45),
                     CleanupDiskPart(tab: .caches, size: 10, tidy: 2)]
        let bar = Cleanup.diskBar(disk, parts)
        // Docker's VM file reports more than the volume shows as used: it gets what is left
        XCTAssertEqual(bar.parts.map(\.size), [20, 40, 0])
        XCTAssertEqual(bar.parts.map(\.tidy), [5, 40, 0])
        XCTAssertEqual(bar.rest, 0)
        XCTAssertEqual(Cleanup.diskBar(disk, [CleanupDiskPart(tab: .caches, size: 10, tidy: 0)]).rest, 50)
        XCTAssertEqual(Cleanup.volumeName(disk, machine: "m"), "Macintosh HD")
        XCTAssertEqual(Cleanup.volumeName(WorktreeDisk(mount: "/", total: 1, free: 0), machine: "workr"), "workr · /")
    }
}
