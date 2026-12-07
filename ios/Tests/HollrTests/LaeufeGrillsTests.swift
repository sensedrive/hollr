import XCTest
@testable import Hollr

/// The cases of the desktop app's views/spaces/hollrGroups.test.ts – the phone groups by the same rules.
final class LaeufeGrillsTests: XCTestCase {
    private let wk = UUID(uuidString: "00000000-0000-0000-0000-00000000000A")!
    private let mm = UUID(uuidString: "00000000-0000-0000-0000-00000000000B")!

    private func sp(_ id: String, _ label: String, origin: String? = nil, status: String = "idle", worktree: Bool = false,
                    root: String? = nil, run: Space.Run? = nil, pr: Space.PR? = nil) -> Space {
        Space(id: id, label: label, number: Int(id.dropFirst()) ?? 0, focused: false, status: status, root: root ?? "/p/\(id)",
              repo: nil, isWorktree: worktree, git: nil, paneCount: 0, origin: origin, pr: pr, run: run)
    }

    private func run(_ id: String, _ kind: String, outcome: String? = nil) -> Space.Run {
        Space.Run(id: id, project: "tendr", kind: kind, outcome: outcome)
    }

    private func pr(_ n: Int, _ state: String? = nil, _ title: String? = nil) -> Space.PR {
        Space.PR(n: n, url: "https://x/pull/\(n)", state: state, title: title)
    }

    private func liveRun(pane: String? = nil, cwd: String = "/elsewhere", status: String = "ended",
                         issues: [LiveRun.Issue] = [], pr: Int? = nil, flow: LiveRun.Flow? = nil) -> LiveRun {
        LiveRun(slug: "o/tendr", pane: pane, cwd: cwd, branch: "main", status: status,
                progress: LiveRun.Progress(total: 5, merged: 3), issues: issues, pr: pr, flow: flow)
    }

    private func flow(_ id: String, round: Int? = nil, current: String? = nil) -> LiveRun.Flow {
        LiveRun.Flow(id: id, file: "f", iteration: round.map { LiveRun.Flow.Iteration(n: $0) }, current: current, stages: [])
    }

    private func liveGrill(status: String = "running", n: Int = 3278, step: Int? = 2) -> LiveGrill {
        LiveGrill(slug: "o/tendr", n: n, key: "TENDR-979", pane: nil, status: status, step: step, steps: nil)
    }

    private let status: (Space) -> String = { $0.status }

    private func entries(_ spaces: [Space], server: UUID? = nil, live: SandcastleLive? = nil) -> [HollrEntry] {
        LaeufeGrills.entries(server: server ?? wk, spaces: spaces, statusOf: status, live: live)
    }

    private func names(_ list: [HollrEntry]?) -> [String] { (list ?? []).map(\.name) }

    // MARK: Sandcastle entries

    private var sample: [Space] {
        [
            sp("w1", "Sandcastle tendr · PR 3772 · TENDR-1128", origin: "sandcastle", run: run("r1", "session"), pr: pr(3772, "open")),
            sp("w2", "PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", worktree: true, run: run("r1", "worktree"), pr: pr(3772, "open")),
            sp("w3", "PR 3653 · TENDR-1099 TENDR-1100", origin: "sandcastle", worktree: true, run: run("r2", "worktree"), pr: pr(3653, "merged")),
            sp("w4", "TENDR-1113 TENDR-1130", origin: "sandcastle", worktree: true, run: run("r3", "worktree")),
            sp("w5", "Auto-Grill TENDR-1145 · #3776", origin: "grill", status: "working"),
            sp("w6", "Sandcastle tendr", origin: "sandcastle"),
            sp("w7", "Sandcastle tendr · Touren Patrick 26.11.", origin: "sandcastle"),
            sp("w8", "hollr"),
        ]
    }

    func testRunSessionAndWorktreeAreOneEntry() {
        let by = LaeufeGrills.bySection(entries(sample))
        XCTAssertEqual(by[.review]?.count, 1)
        let e = by[.review]![0]
        XCTAssertEqual(e.primary.id, "w1")
        XCTAssertEqual(e.worktree?.id, "w2")
        XCTAssertEqual(e.name, "PR 3772 · TENDR-1128 TENDR-1110")
        XCTAssertEqual(e.pr?.n, 3772)
        XCTAssertEqual(e.server, wk)
    }

    func testSortedByWhereTheyStand() {
        let by = LaeufeGrills.bySection(entries(sample))
        XCTAssertEqual(names(by[.active]), ["TENDR-1145 · #3776", "TENDR-1113 TENDR-1130"])
        XCTAssertEqual(names(by[.done]), ["PR 3653 · TENDR-1099 TENDR-1100"])
        XCTAssertEqual(names(by[.older]), ["Touren Patrick 26.11.", "tendr"])
        XCTAssertFalse(by.values.joined().contains { $0.primary.id == "w8" })
    }

    func testWaitingWinsAndProjectShowsWithSeveral() {
        let two = LaeufeGrills.bySection(entries([
            sp("w1", "PR 3 · A-1", origin: "sandcastle", worktree: true, run: run("r1", "worktree"), pr: pr(3, "open")),
            sp("w2", "Sandcastle ilims", origin: "sandcastle", status: "working"),
            sp("w3", "Grill B-2 · #9", origin: "grill", status: "blocked"),
        ]))
        XCTAssertEqual(names(two[.waiting]), ["B-2 · #9"])
        XCTAssertEqual(names(two[.active]), ["ilims"])
        XCTAssertEqual(two[.review]?.map(\.project), ["tendr"])
        XCTAssertTrue(LaeufeGrills.showsProject(two))
        XCTAssertFalse(LaeufeGrills.showsProject(LaeufeGrills.bySection(entries(sample))))
    }

    func testMachinesMergeIntoOneList() {
        let all = LaeufeGrills.bySection(
            entries([sp("w1", "PR 10 · A-1", origin: "sandcastle", worktree: true, run: run("r1", "worktree"), pr: pr(10, "open"))], server: wk)
                + entries([sp("w1", "PR 12 · A-2", origin: "sandcastle", worktree: true, run: run("r1", "worktree"), pr: pr(12, "open"))], server: mm))
        XCTAssertEqual(all[.review]?.map(\.key), ["\(mm.uuidString)|w1", "\(wk.uuidString)|w1"])
    }

    func testEndedFlowIsThrough() {
        let by = LaeufeGrills.bySection(entries([
            // the flow ended ok and the PR is merged, but the session still waits on a watcher it never stopped
            sp("w1", "Sandcastle tendr · PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", status: "working",
               run: run("r1", "session", outcome: "ok"), pr: pr(3772, "merged")),
            sp("w2", "PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", worktree: true, run: run("r1", "worktree", outcome: "ok"), pr: pr(3772, "merged")),
            // aborted before it had a PR
            sp("w3", "TENDR-1113 TENDR-1130", origin: "sandcastle", worktree: true, run: run("r2", "worktree", outcome: "aborted")),
            // still going
            sp("w4", "Sandcastle tendr · TENDR-1150", origin: "sandcastle", status: "working", run: run("r3", "session")),
            // through, but its session asks you something
            sp("w5", "Sandcastle tendr · PR 3900", origin: "sandcastle", status: "blocked", run: run("r4", "session", outcome: "ok"), pr: pr(3900, "open")),
        ]))
        XCTAssertEqual(names(by[.done]), ["PR 3772 · TENDR-1128 TENDR-1110", "TENDR-1113 TENDR-1130"])
        XCTAssertEqual(by[.done]?.map(\.outcome), ["ok", "aborted"])
        XCTAssertEqual(names(by[.active]), ["TENDR-1150"])
        XCTAssertEqual(names(by[.waiting]), ["PR 3900"])
    }

    func testFinishedRunOpensAtItsWorktree() {
        let session = sp("w1", "Sandcastle tendr · PR 3990 · TENDR-1153", origin: "sandcastle", root: "/p/tendr",
                         run: run("r1", "session", outcome: "ok"), pr: pr(3990, "open"))
        let tree = sp("w2", "PR 3990 · TENDR-1153 Schnellerfassung", origin: "sandcastle", worktree: true, root: "/wt/tendr-1153",
                      run: run("r1", "worktree", outcome: "ok"), pr: pr(3990, "open"))
        XCTAssertEqual(entries([session, tree])[0].opens.id, "w2")
        // still going: the session, where it works; through but asking you something: the session too
        var going = session, goingTree = tree
        going.run = run("r1", "session")
        goingTree.run = run("r1", "worktree")
        XCTAssertEqual(entries([going, goingTree])[0].opens.id, "w1")
        let asking = sp("w1", session.label, origin: "sandcastle", status: "blocked", root: "/p/tendr",
                        run: run("r1", "session", outcome: "ok"), pr: pr(3990, "open"))
        XCTAssertEqual(entries([asking, tree])[0].opens.id, "w1")
    }

    // MARK: what the gate adds

    func testRunByFlowGrillByIssue() {
        let list = entries([
            sp("w1", "TENDR-1113", origin: "sandcastle", worktree: true, run: run("flow-7", "worktree")),
            sp("w2", "Grill TENDR-979 · #3278", origin: "grill"),
        ], live: SandcastleLive(runs: [liveRun(flow: flow("flow-7", round: 2, current: "sandcastle"))], grills: [liveGrill(status: "waiting")]))
        XCTAssertEqual(list[0].run?.flow?.iteration?.n, 2)
        XCTAssertEqual(list[1].grill?.n, 3278)
        XCTAssertEqual(list[1].section, .waiting)
    }

    func testSessionInRepoFolderDoesNotTakeAnotherRun() {
        let list = entries([
            sp("w1", "Sandcastle tendr · PR 3809", origin: "sandcastle", root: "/p/tendr", run: run("flow-3809", "session"), pr: pr(3809, "open")),
            sp("w2", "Sandcastle tendr · Touren", origin: "sandcastle", root: "/p/tendr"),
        ], live: SandcastleLive(runs: [liveRun(cwd: "/p/tendr", status: "running", flow: flow("flow-412")),
                                       liveRun(cwd: "/p/tendr", flow: flow("flow-3809"))], grills: []))
        XCTAssertEqual(list[0].run?.flow?.id, "flow-3809")
        XCTAssertEqual(list[0].section, .review)
        XCTAssertNil(list[1].run)
        XCTAssertEqual(list[1].section, .older)
    }

    func testGrillReportedDoneIsDone() {
        let list = entries([sp("w2", "Grill TENDR-979 · #3278", origin: "grill")],
                           live: SandcastleLive(runs: [], grills: [liveGrill(status: "done")]))
        XCTAssertEqual(list[0].section, .done)
    }

    func testGrillTheGateNoLongerReportsIsOverWhileIdle() {
        let renamed = sp("w2", "Auto-Grill TENDR-1122 + TENDR-1123 · #3688 #3689", origin: "grill")
        let none = SandcastleLive(runs: [], grills: [])
        XCTAssertEqual(entries([renamed], live: none)[0].section, .done)
        // still working, or the gate not loaded yet: it goes on
        XCTAssertEqual(entries([sp("w2", renamed.label, origin: "grill", status: "working")], live: none)[0].section, .active)
        XCTAssertEqual(entries([renamed])[0].section, .active)
        // a label with several issues finds the grill of any of them
        let g = entries([renamed], live: SandcastleLive(runs: [], grills: [liveGrill(status: "waiting", n: 3689)]))[0]
        XCTAssertEqual(g.grill?.n, 3689)
        XCTAssertEqual(g.section, .waiting)
    }

    func testGrillEndedBeforeItsLastStepIsAborted() {
        let one = { (step: Int?) in
            self.entries([self.sp("w2", "Grill TENDR-979 · #3278", origin: "grill")],
                         live: SandcastleLive(runs: [], grills: [self.liveGrill(status: "ended", step: step)]))[0]
        }
        XCTAssertEqual(one(1).section, .done)
        XCTAssertEqual(one(1).outcome, "aborted")
        XCTAssertNil(one(8).outcome)
        XCTAssertNil(one(nil).outcome)
    }

    func testRunFoundByItsPr() {
        let list = entries([sp("w1", "PR 3772 · A-1", origin: "sandcastle", pr: pr(3772, "open"))],
                           live: SandcastleLive(runs: [liveRun(status: "running", pr: 3772)], grills: []))
        XCTAssertEqual(list[0].section, .active)
    }

    // MARK: titles

    func testSplitTitle() {
        XCTAssertEqual(LaeufeGrills.splitTitle("PR 3809 · TENDR-1106 TENDR-1144 Lieferscheine drucken"),
                       EntryTitle(pr: 3809, keys: ["TENDR-1106", "TENDR-1144"], summary: "Lieferscheine drucken"))
        XCTAssertEqual(LaeufeGrills.splitTitle("TENDR-1145 · #3776"), EntryTitle(keys: ["TENDR-1145"], issues: [3776]))
        XCTAssertEqual(LaeufeGrills.splitTitle("TENDR-1104: Abweichende Öffnungszeiten"),
                       EntryTitle(keys: ["TENDR-1104"], summary: "Abweichende Öffnungszeiten"))
        XCTAssertEqual(LaeufeGrills.splitTitle("Touren Patrick 26.11."), EntryTitle(summary: "Touren Patrick 26.11."))
        // a run without ticket keys is named after its children
        XCTAssertEqual(LaeufeGrills.splitTitle("#421 #422 #425"), EntryTitle(issues: [421, 422, 425]))
        // „+2“ counts the keys left out of the name – never a summary of its own
        XCTAssertEqual(LaeufeGrills.splitTitle("PR 3809 · TENDR-1106 TENDR-1144 TENDR-1130 TENDR-1112 +2"),
                       EntryTitle(pr: 3809, keys: ["TENDR-1106", "TENDR-1144", "TENDR-1130", "TENDR-1112"], more: 2))
        XCTAssertEqual(LaeufeGrills.splitTitle("Plan +2 Tage"), EntryTitle(summary: "Plan +2 Tage"))
        // an agent's name for a grill of several tickets
        XCTAssertEqual(LaeufeGrills.splitTitle("TENDR-1122 + TENDR-1123 · #3688 #3689"),
                       EntryTitle(keys: ["TENDR-1122", "TENDR-1123"], issues: [3688, 3689]))
    }

    func testTitleNeverABareCountAndMetaDoesNotRepeatIt() {
        let list = entries([
            sp("w1", "PR 3809 · TENDR-1106 TENDR-1144 +2", origin: "sandcastle", worktree: true, run: run("r1", "worktree"), pr: pr(3809, "open")),
            sp("w2", "TENDR-1113", origin: "sandcastle", worktree: true, run: run("r2", "worktree")),
            sp("w3", "Grill #3278", origin: "grill"),
            sp("w4", "Sandcastle tendr · Touren Patrick", origin: "sandcastle"),
        ])
        let titles = list.map { LaeufeGrills.entryTitle($0) }
        XCTAssertEqual(titles[0].more, 2)
        let texts = zip(list, titles).map { LaeufeGrills.titleText($0, $1) }
        XCTAssertEqual(texts, ["PR 3809", "TENDR-1113", "Grill", "Touren Patrick"])
        XCTAssertEqual(LaeufeGrills.meta(titles[0], title: texts[0]), ["TENDR-1106 +3"])
        XCTAssertEqual(LaeufeGrills.meta(titles[1], title: texts[1]), [])
        XCTAssertEqual(LaeufeGrills.meta(titles[2], title: texts[2]), ["#3278"])
    }

    func testSandcastleSpacesCannotBeHidden() {
        var run = sp("w1", "TENDR-1113", origin: "sandcastle")
        run.hidden = true
        var grill = sp("w2", "Grill #3278", origin: "grill")
        grill.hidden = true
        var own = sp("w3", "hollr")
        own.hidden = true
        XCTAssertEqual([run, grill, own].map(\.isHideable), [false, false, true])
        XCTAssertEqual([run, grill, own].map(\.isHidden), [false, false, true])
        XCTAssertEqual(HiddenSpaces.hidden([run, grill, own]).map(\.id), ["w3"])
        XCTAssertEqual(HiddenSpaces.shown([run, grill, own]) { _ in "idle" }.map(\.id), ["w1", "w2"])
    }

    func testNameWithoutWordsTakesLookedUpTitles() {
        let list = entries([
            sp("w1", "PR 3772 · TENDR-1128", origin: "sandcastle", worktree: true, run: run("r1", "worktree"),
               pr: pr(3772, "open", "TENDR-1128: Allergene im Bestellformular")),
            sp("w2", "#4 #5", origin: "sandcastle", worktree: true, root: "/wt/r2", run: run("r2", "worktree")),
            sp("w3", "Grill TENDR-979 · #3278", origin: "grill"),
        ], live: SandcastleLive(runs: [liveRun(cwd: "/wt/r2", status: "running", issues: [LiveRun.Issue(n: 4, title: "Touren-Übersicht für Fahrer")])], grills: []))
        XCTAssertEqual(LaeufeGrills.entryTitle(list[0]).summary, "Allergene im Bestellformular")
        XCTAssertEqual(LaeufeGrills.entryTitle(list[1]).summary, "Touren-Übersicht für Fahrer")
        XCTAssertEqual(LaeufeGrills.entryTitle(list[2], issue: "TENDR-979 Abholzeiten je Standort"),
                       EntryTitle(keys: ["TENDR-979"], issues: [3278], summary: "Abholzeiten je Standort"))
    }

    func testRunNamedByTicketsNeverTakesTheIssueItWorksOn() {
        let list = entries([
            sp("w1", "TENDR-1000 TENDR-995 +7", origin: "sandcastle", worktree: true, root: "/wt/r1", run: run("r1", "worktree")),
        ], live: SandcastleLive(runs: [liveRun(cwd: "/wt/r1", status: "running",
                                               issues: [LiveRun.Issue(n: 4055, title: "Einrichtung: Schalter (TENDR-996)")])], grills: []))
        XCTAssertEqual(LaeufeGrills.entryTitle(list[0]).summary, "")
        XCTAssertEqual(LaeufeGrills.entryTitle(list[0], ticket: "Nachbuchung an der Essenausgabe").summary, "Nachbuchung an der Essenausgabe")
    }

    func testCutNameTakesTheWholePrTitle() {
        let list = entries([
            sp("w1", "PR 3990 · TENDR-1153 Schnellerfassung – Bestellungen …", origin: "sandcastle", worktree: true, run: run("r1", "worktree"),
               pr: pr(3990, "open", "✨ TENDR-1153: Schnellerfassung – Bestellungen mehrerer Kunden per Tastatur")),
        ])
        XCTAssertEqual(LaeufeGrills.entryTitle(list[0]).summary, "Schnellerfassung – Bestellungen mehrerer Kunden per Tastatur")
    }

    func testNoiseInTitles() {
        XCTAssertEqual(LaeufeGrills.cleanTitle(#"ADR 0052 doppelt vergeben \u2014 eine Entscheidung"#), "ADR 0052 doppelt vergeben — eine Entscheidung")
        XCTAssertEqual(LaeufeGrills.cleanTitle("✨ feat(backoffice-app): batch 2026-12-01, TENDR-1128 TENDR-1110"), "TENDR-1128 TENDR-1110")
        XCTAssertEqual(LaeufeGrills.cleanTitle("Hinweis: bleibt"), "Hinweis: bleibt")
    }

    func testKeyOnlyRunTakesTicketSummaryOverBatchTitle() {
        let list = entries([
            sp("w1", "PR 3772 · TENDR-1128 TENDR-1110", origin: "sandcastle", worktree: true, run: run("r1", "worktree"),
               pr: pr(3772, "open", "✨ feat(backoffice-app): batch 2026-12-01, TENDR-1128 TENDR-1110")),
        ])
        XCTAssertEqual(LaeufeGrills.entryTitle(list[0]).summary, "")
        XCTAssertEqual(LaeufeGrills.entryTitle(list[0], ticket: "Allergene im Bestellformular").summary, "Allergene im Bestellformular")
    }

    // MARK: by kind

    func testByKind() {
        let k = LaeufeGrills.byKind(LaeufeGrills.bySection(entries([
            sp("w1", "PR 3 · A-1", origin: "sandcastle", worktree: true, run: run("r1", "worktree"), pr: pr(3, "open")),
            sp("w2", "PR 2 · A-2", origin: "sandcastle", worktree: true, run: run("r2", "worktree"), pr: pr(2, "merged")),
            sp("w3", "Grill B-2 · #9", origin: "grill", status: "blocked"),
            sp("w4", "Grill B-3 · #10", origin: "grill", status: "working"),
            sp("w5", "Grill B-4 · #11", origin: "grill", status: "done"),
        ])))
        XCTAssertEqual([k.waiting, k.runs, k.runsDone, k.grills, k.grillsDone].map(names),
                       [["B-2 · #9"], ["PR 3 · A-1"], ["PR 2 · A-2"], ["B-3 · #10"], ["B-4 · #11"]])
    }

    // MARK: machines (desktop shellLabels.test.ts)

    func testMachineLabels() {
        XCTAssertEqual(LaeufeGrills.machineInitials("mac-mini"), "mm")
        XCTAssertEqual(LaeufeGrills.machineInitials("build-01"), "b1")
        XCTAssertEqual(LaeufeGrills.machineInitials("workr"), "wr")
        XCTAssertEqual(LaeufeGrills.machineLabels(["workr", "MacBook-Pro14", "MacBook-Pro16"]), ["wr", "p14", "p16"])
        XCTAssertEqual(LaeufeGrills.machineLabels(["mac-mini", "mac-mega"]), ["mi", "me"])
        XCTAssertEqual(LaeufeGrills.machineLabels(["workr", "mac-mini", "build-01"]), ["wr", "mm", "b1"])
        XCTAssertEqual(LaeufeGrills.machineLabels(["workr", "workr"]), ["wr1", "wr2"])
    }
}
