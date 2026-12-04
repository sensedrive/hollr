import XCTest
@testable import Hollr

/// „Aufräumen · Git“: what the tab computes from the `gitclean` scan (desktop views/cleanup/git/gitclean.ts).
final class GitCleanTests: XCTestCase {
    private func remote(_ name: String, tidy: Bool, protected: Bool = false, why: String? = nil, checkedOut: String? = nil,
                        job: GitJob? = nil, merged: Bool = false) -> GitRemoteBranch {
        GitRemoteBranch(name: name, sha: "abc", date: 0, author: "m", subject: "s", merged: merged, checkedOut: checkedOut,
                        protected: protected, tidy: tidy, why: why, job: job)
    }

    private func local(_ name: String, tidy: Bool, merged: Bool = true, protected: Bool = false, job: GitJob? = nil) -> GitLocalBranch {
        GitLocalBranch(name: name, sha: "abc", date: 0, subject: "s", gone: !merged, merged: merged, protected: protected,
                       tidy: tidy, why: nil, job: job)
    }

    private func repo(_ name: String, remote: [GitRemoteBranch] = [], local: [GitLocalBranch] = [], stashes: [GitStash] = [],
                      objects: GitObjects? = nil, actions: GitActions? = nil, stale: [GitStalePR] = [], fetchError: String? = nil) -> GitRepo {
        GitRepo(root: "/r/\(name)", name: name, at: 0, fetchError: fetchError, remote: remote, local: local, stashes: stashes,
                objects: objects, actions: actions, stalePrs: stale)
    }

    private let running = GitJob(phase: "running", startedAt: 1)
    private let failed = GitJob(phase: "failed", startedAt: 1, error: "nope")
    private let main = GitLocalBranch(name: "main", sha: "a", date: 0, subject: "s", gone: false, merged: true, protected: true,
                                      tidy: false, why: nil)

    private func objects(tidy: Bool, job: GitJob? = nil) -> GitObjects {
        GitObjects(size: 100, loose: 10, looseSize: 10, packs: 2, packSize: 80, garbageSize: 10, prunable: 0, tidy: tidy, job: job)
    }

    // MARK: repoTidy

    func testWhatIsAlreadyGoingIsNotCountedAgain() {
        let r = repo("tendr", remote: [remote("a", tidy: true), remote("b", tidy: true, job: running), remote("c", tidy: false)],
                     local: [local("x", tidy: true), local("y", tidy: true, merged: false)],
                     objects: objects(tidy: true, job: running))
        let t = GitClean.repoTidy(r)
        XCTAssertEqual(t.remote.map(\.name), ["a"])
        XCTAssertEqual(t.local.map(\.name), ["x", "y"])
        XCTAssertEqual(t.unmerged.map(\.name), ["y"])
        XCTAssertEqual(t.gc, 0)
        XCTAssertEqual(t.total, 3)
    }

    func testAFailedJobCountsAsAufraeumbarAgain() {
        let r = repo("tendr", remote: [remote("a", tidy: true, job: failed)], objects: objects(tidy: true))
        XCTAssertEqual(GitClean.repoTidy(r).total, 2)
    }

    func testActionsStorageWhileItsJobRunsIsNotOffered() {
        let artifact = GitHubArtifact(id: 1, name: "hollr-linux", size: 1000, created: 0, expires: 0, tidy: true)
        let cache = GitHubCache(id: 2, key: "k", ref: "refs/pull/3/merge", size: 500, created: 0, used: 0, tidy: true)
        let busy = repo("hollr", actions: GitActions(caches: [cache], artifacts: [artifact], expired: 0,
                                                     jobs: GitActionJobs(artifacts: GitJob(phase: "queued", startedAt: 1))))
        let t = GitClean.repoTidy(busy)
        XCTAssertTrue(t.artifacts.isEmpty)
        XCTAssertEqual(t.caches.map(\.id), [2])
        XCTAssertEqual(t.cacheBytes, 500)
        XCTAssertTrue(GitClean.repoBusy(busy))
    }

    // MARK: which repos, in which order

    func testAReposWithOnlyItsDefaultBranchIsQuiet() {
        XCTAssertFalse(GitClean.interesting(repo("calm", local: [main])))
        XCTAssertTrue(GitClean.interesting(repo("work", local: [main, local("x", tidy: false)])))
        XCTAssertTrue(GitClean.interesting(repo("broken", fetchError: "no network")))
    }

    func testReposWithAJobFirstThenTheMostToTidyThenByName() {
        let a = repo("alpha", remote: [remote("1", tidy: true)])
        let b = repo("beta", remote: [remote("1", tidy: true), remote("2", tidy: true)])
        let c = repo("gamma", remote: [remote("1", tidy: false, job: running)])
        let d = repo("delta", remote: [remote("1", tidy: true)])
        XCTAssertEqual(GitClean.sortRepos([a, b, c, d]).map(\.name), ["gamma", "beta", "alpha", "delta"])
    }

    func testAlleHidesQuietReposUntilAskedAufraeumbarShowsOnlyTheOnesWithSomething() {
        let calm = repo("calm", local: [main])
        let work = repo("work", remote: [remote("1", tidy: true)])
        XCTAssertEqual(GitClean.shownRepos([calm, work], filter: .all, quiet: false).map(\.name), ["work"])
        XCTAssertEqual(GitClean.shownRepos([calm, work], filter: .all, quiet: true).map(\.name), ["work", "calm"])
        XCTAssertEqual(GitClean.shownRepos([calm, work], filter: .tidy, quiet: false).map(\.name), ["work"])
    }

    // MARK: sections and counts

    func testAufraeumbarShowsTidyRowsAndRowsWithAJobOnly() {
        let r = repo("tendr", remote: [remote("a", tidy: true), remote("b", tidy: false), remote("c", tidy: false, job: failed)],
                     local: [main, local("x", tidy: true)], objects: objects(tidy: false))
        let s = GitClean.repoSections(r, .tidy)
        XCTAssertEqual(s.remote.map(\.name), ["a", "c"])
        XCTAssertEqual(s.remoteTidy.map(\.name), ["a", "c"])
        XCTAssertTrue(s.remoteKeep.isEmpty)
        XCTAssertEqual(s.local.map(\.name), ["x"])
        XCTAssertNil(s.objects)
        let all = GitClean.repoSections(r, .all)
        XCTAssertEqual(all.remoteKeep.map(\.name), ["b"])
        XCTAssertNotNil(all.objects)
    }

    func testOneKindShowsOnlyItsSection() {
        let r = repo("tendr", remote: [remote("a", tidy: true)], local: [local("x", tidy: true)],
                     stale: [GitStalePR(n: 3, title: "t", branch: "b", draft: false, updated: 0)])
        let s = GitClean.repoSections(r, .local)
        XCTAssertTrue(s.remote.isEmpty)
        XCTAssertEqual(s.local.count, 1)
        XCTAssertTrue(s.stalePrs.isEmpty)
        XCTAssertEqual(GitClean.repoSections(r, .prs).stalePrs.count, 1)
        XCTAssertTrue(GitClean.repoSections(repo("empty"), .all).isEmpty)
    }

    func testCountsForTheChips() {
        let r = repo("tendr", remote: [remote("a", tidy: true), remote("b", tidy: false)], local: [main],
                     stashes: [GitStash(sha: "s1", ref: "stash@{0}", date: 0, message: "m", tidy: true)],
                     objects: objects(tidy: true))
        let c = GitClean.counts([r, repo("other", remote: [remote("z", tidy: false)])])
        XCTAssertEqual(c[.remote], 3)
        XCTAssertEqual(c[.local], 1)
        XCTAssertEqual(c[.stash], 1)
        XCTAssertEqual(c[.git], 1)
        XCTAssertEqual(c[.tidy], 3)
        XCTAssertEqual(c[.all], 5)
    }

    // MARK: why a branch stays

    func testKeepReasonFromTheServersWhy() {
        XCTAssertEqual(GitClean.keepReason(remote("m", tidy: false, protected: true)), .protected)
        XCTAssertEqual(GitClean.keepReason(remote("p", tidy: false, why: "PR #12 ist offen")), .open)
        XCTAssertEqual(GitClean.keepReason(remote("w", tidy: false, why: "x", checkedOut: "/wt")), .checkedOut)
        XCTAssertEqual(GitClean.keepReason(remote("w", tidy: false, why: "Ausgecheckt in /wt")), .checkedOut)
        XCTAssertEqual(GitClean.keepReason(remote("n", tidy: false, why: "Neue Commits nach PR #4")), .newCommits)
        XCTAssertEqual(GitClean.keepReason(remote("y", tidy: false, why: "Letzter Commit vor 3 Stunden")), .young)
        XCTAssertEqual(GitClean.keepReason(remote("u", tidy: false, why: "Nicht gemergt")), .unmerged)
        XCTAssertEqual(GitClean.prNumber("Neue Commits nach PR #48"), "48")
        XCTAssertEqual(GitClean.prNumber(nil), "")
    }

    func testKeepCountsInTheFixedOrder() {
        let list = [remote("1", tidy: false, why: "Nicht gemergt"), remote("2", tidy: false, why: "PR #3 ist offen"),
                    remote("3", tidy: false, why: "PR #4 ist offen"), remote("4", tidy: false, protected: true)]
        let counts = GitClean.keepCounts(list)
        XCTAssertEqual(counts.map { $0.reason }, [.protected, .open, .unmerged])
        XCTAssertEqual(counts.map { $0.count }, [1, 2, 1])
    }

    func testActionsItemsGroupedByNameTheBiggestFirst() {
        let g = GitClean.itemGroups(names: ["a", "b", "a"], sizes: [1, 5, 2])
        XCTAssertEqual(g.map { $0.name }, ["b", "a"])
        XCTAssertEqual(g.map { $0.count }, [1, 2])
        XCTAssertEqual(GitClean.refName("refs/pull/12/merge"), "12/merge")
    }

    func testTheScanDecodesAsTheServerSendsIt() throws {
        let json = """
        {"host":"mbp","at":null,"scanning":{"done":1,"total":4,"repo":"tendr"},
         "repos":[{"root":"/r/tendr","name":"tendr","slug":"o/tendr","at":1700000000000,
           "remote":[{"name":"feat","sha":"a","date":1,"author":"m","subject":"s","merged":true,"pr":{"n":3,"state":"merged"},
                      "protected":false,"tidy":true,"why":null,"job":{"phase":"running","startedAt":5}}],
           "local":[],"stashes":[],
           "objects":{"size":10,"loose":1,"looseSize":1,"packs":1,"packSize":8,"garbageSize":1,"prunable":0,"tidy":false},
           "gc":{"before":20,"after":10,"at":3},
           "actions":{"caches":[],"artifacts":[{"id":7,"name":"x","size":3,"created":1,"expires":2,"tidy":true}],"expired":2,
                      "jobs":{"artifacts":{"phase":"failed","startedAt":1,"error":"gh","done":2,"total":9}}},
           "stalePrs":[]}],
         "jobs":[{"key":"remote:/r/tendr:feat","label":"x","phase":"running","startedAt":5,"at":5}]}
        """
        let scan = try JSONDecoder().decode(GitScan.self, from: Data(json.utf8))
        XCTAssertNil(scan.at)
        XCTAssertTrue(GitClean.scanBusy(scan))
        let r = try XCTUnwrap(scan.repos.first)
        XCTAssertEqual(r.remote.first?.job?.going, true)
        XCTAssertEqual(r.actions?.jobs.artifacts?.total, 9)
        XCTAssertEqual(r.gc?.after, 10)
    }
}
