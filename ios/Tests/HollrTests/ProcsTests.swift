import XCTest
@testable import Hollr

/// The cases of the desktop app's views/cleanup/procs/procs.test.ts – „Aufräumen · Prozesse“ groups by the same rules.
final class ProcsTests: XCTestCase {
    private let gb: Double = 1024 * 1024 * 1024

    private func entry(_ pid: Int, _ group: String, _ rss: Double, leftover: String? = nil, cwd: String? = nil) -> ProcEntry {
        ProcEntry(pid: pid, started: 0, group: group, name: String(pid), command: "", rss: rss, cpu: 0, uptime: 0, count: 1,
                  members: [], cwd: cwd, ports: [], leftover: leftover)
    }

    private func groups(_ agents: Double, _ dev: Double, _ browser: Double, _ containers: Double, _ other: Double) -> [String: ProcGroupSum] {
        ["agents": ProcGroupSum(rss: agents, count: 1), "dev": ProcGroupSum(rss: dev, count: 1),
         "browser": ProcGroupSum(rss: browser, count: 1), "containers": ProcGroupSum(rss: containers, count: 1),
         "other": ProcGroupSum(rss: other, count: 1)]
    }

    private func mem(_ used: Double, total: Double? = nil) -> ProcMemory {
        let t = total ?? 24 * gb
        return ProcMemory(total: t, used: used, available: t - used, swapTotal: 0, swapUsed: 0, pressure: "normal")
    }

    // MARK: memoryParts

    func testMemoryPartsAreTheGroupsThenTheSystemThenAvailable() {
        let parts = Procs.memoryParts(mem(20 * gb), groups(2 * gb, 2 * gb, 1 * gb, 1 * gb, 3 * gb))
        XCTAssertEqual(parts.map(\.id), [.group(.agents), .group(.dev), .group(.browser), .group(.containers), .group(.other), .system, .available])
        XCTAssertEqual(parts.map { $0.bytes / gb }, [2, 2, 1, 1, 3, 11, 4])
    }

    func testSharedPagesCountedTwiceNeverMakeTheBarLongerThanUsed() {
        let parts = Procs.memoryParts(mem(10 * gb), groups(8 * gb, 8 * gb, 0, 0, 4 * gb))
        let used = parts.filter { $0.id != .available }.reduce(0) { $0 + $1.bytes }
        XCTAssertEqual(used.rounded(), 10 * gb)
        XCTAssertEqual(parts.first { $0.id == .system }?.bytes, 0)
        XCTAssertEqual(parts.first { $0.id == .group(.agents) }?.bytes.rounded(), 4 * gb)
    }

    // MARK: filters

    private lazy var entries = [
        entry(1, "agents", 3 * gb),
        entry(2, "dev", 1 * gb, leftover: "cwd-gone"),
        entry(3, "dev", 2 * gb),
        entry(4, "browser", 1.5 * gb, leftover: "orphan"),
    ]

    func testVerwaistKeepsOnlyTheLeftoversInTheirGroupBiggestFirst() {
        let gs = Procs.groups(entries: entries, sums: groups(3 * gb, 3 * gb, 1.5 * gb, 0, 0), filter: .leftover)
        XCTAssertEqual(gs.first { $0.id == .dev }?.rows.map(\.pid), [2])
        XCTAssertEqual(gs.first { $0.id == .browser }?.rows.map(\.pid), [4])
        XCTAssertEqual(gs.first { $0.id == .agents }?.rows.count, 0)
        // the group's numbers stay the machine's
        XCTAssertEqual(gs.first { $0.id == .dev }?.rss, 3 * gb)
    }

    func testGroupsByWhatTheyTakeContainersFirstSonstigeLast() {
        let order = Procs.groups(entries: [], sums: groups(3 * gb, 1 * gb, 2 * gb, 38 * gb, 40 * gb), filter: .all).map(\.id)
        XCTAssertEqual(order, [.containers, .agents, .browser, .dev, .other])
    }

    func testOneGroupCountsForTheChipsAndWhatTheLeftoversFree() {
        let dev = Procs.groups(entries: entries, sums: groups(3 * gb, 3 * gb, 1.5 * gb, 0, 0), filter: .group(.dev))
        XCTAssertEqual(dev.first { $0.id == .dev }?.rows.map(\.pid), [3, 2])
        let c = Procs.counts(entries)
        XCTAssertEqual(c[.all], 4)
        XCTAssertEqual(c[.leftover], 2)
        XCTAssertEqual(c[.group(.agents)], 1)
        XCTAssertEqual(c[.group(.dev)], 2)
        XCTAssertEqual(c[.group(.browser)], 1)
        XCTAssertEqual(c[.group(.containers)], 0)
        XCTAssertEqual(c[.group(.other)], 0)
        XCTAssertEqual(Procs.leftoverRss(entries), 2.5 * gb)
    }

    func testADeletedFolderOfAToolsWorktreeReadsAsADeletedWorktree() {
        XCTAssertEqual(Procs.leftover("cwd-gone", cwd: "/Users/m/.herdr/worktrees/tendr/3601"), .worktreeGone)
        XCTAssertEqual(Procs.leftover("cwd-gone", cwd: "/tmp/x"), .folderGone)
        XCTAssertEqual(Procs.leftover("orphan", cwd: nil), .parentGone)
    }

    // MARK: the rest

    func testPortsShowTheFirstThreeAndHowManyMore() {
        let p = Procs.portsText([3000, 3001, 3002, 3003, 3004])
        XCTAssertEqual(p.shown, [3000, 3001, 3002])
        XCTAssertEqual(p.more, 2)
        XCTAssertEqual(Procs.portList([4022, 4471, 4855, 4226]), "4022, 4471 + 2")
        XCTAssertEqual(Procs.portList([3000, 3001]), "3000, 3001")
    }

    func testOnlyProtectedEntriesHaveALock() {
        var e = entry(9, "other", gb)
        XCTAssertNil(Procs.protection(e))
        e.protected = "system"
        XCTAssertNotNil(Procs.protection(e))
    }

    func testAnUnknownGroupFromANewerServerCountsAsSonstige() {
        XCTAssertEqual(entry(1, "gpu", gb).kind, .other)
    }

    func testTheScanDecodesAsTheServerSendsIt() throws {
        let json = """
        {"host":"mbp","at":1700000000000,"platform":"darwin",
         "memory":{"total":25769803776,"used":22119645184,"available":3650158592,"swapTotal":8589934592,"swapUsed":6871947673,"pressure":"warn"},
         "groups":{"agents":{"rss":2254857830,"count":21},"dev":{"rss":2040109465,"count":30},"browser":{"rss":1395864371,"count":9},
                   "containers":{"rss":1395864371,"count":4},"other":{"rss":3221225472,"count":300}},
         "entries":[{"pid":99524,"started":1699800000000,"group":"agents","name":"omp","command":"omp","rss":1719664640,"cpu":3.8,
                     "uptime":165600,"count":13,"members":[{"pid":99524,"rss":1000000000,"name":"omp"}],"cwd":"/Users/m/projects/hollr",
                     "space":{"id":"w1","label":"hollr"},"pane":"w1:1","title":"Aufräumen","ports":[],"session":true,
                     "job":{"phase":"failed","signal":"TERM","startedAt":1,"at":2,"error":"läuft noch","left":[99524]}}],
         "containers":[{"name":"tendr-local","compose":"tendr-local","containers":5,"rss":536870912,"cpu":1.7,"ports":[5432]}],
         "jobs":[{"pid":99524,"started":1699800000000,"name":"omp","signal":"TERM","phase":"failed","startedAt":1,"at":2,"rss":1,
                  "targets":[{"pid":99524,"started":1699800000000}],"left":[99524]}]}
        """
        let scan = try JSONDecoder().decode(ProcsScan.self, from: Data(json.utf8))
        XCTAssertEqual(scan.entries.first?.isSession, true)
        XCTAssertEqual(scan.entries.first?.job?.left, [99524])
        XCTAssertEqual(scan.sum(.agents).count, 21)
        XCTAssertNil(scan.dockerVm)
        XCTAssertEqual(scan.containers.first?.ports, [5432])
    }
}
