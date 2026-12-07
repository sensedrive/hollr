import Foundation

// „Läufe & Grills“ (Spaces tab): one entry per Sandcastle run (its session and worktree spaces share `run.id`), per
// grill, per leftover session – of every machine in one list, sorted by where they stand instead of herdr's order.
// A port of the desktop app's views/spaces/hollrGroups.ts; the same rules, the same cases in LaeufeGrillsTests:
//   waiting – a session of it waits for you (question, Freigabe), or the run/grill reports it waits
//   active  – works, a run without its PR yet, a grill still going
//   review  – the run's PR is open
//   done    – the PR is merged or closed, the grill finished (the server tidies these up)
//   older   – „Sandcastle …“ sessions no run is known for any more
// A run whose flow ended (its spaces' `run.outcome`) is through: a session of it that still works – spinning on a
// watcher it never stopped, a follow-up – no longer makes it run, and without a PR it is done (aborted or not).
// The server's `sandcastle` gate (op status) adds what the spaces don't know: a grill's step, a run's progress.

/// A run as the `sandcastle` gate reports it (server/src/sandcastle.ts `Run`) – the fields used here.
struct LiveRun: Decodable, Hashable {
    let slug: String?
    let pane: String?
    let cwd: String
    let branch: String
    /// running / waiting / loop-ended / ended
    let status: String
    let progress: Progress
    let issues: [Issue]
    let pr: Int?
    /// its batch flow: the stage running now (worktree, sandcastle, checks, pr, deploy, testplan)
    let flow: Flow?

    struct Progress: Decodable, Hashable {
        let total: Int
        let merged: Int
    }

    struct Issue: Decodable, Hashable {
        let n: Int
        let title: String?
    }

    struct Flow: Decodable, Hashable {
        let id: String
        let file: String
        /// the loop's round (as the board counts it)
        let iteration: Iteration?
        let current: String?
        let stages: [Stage]

        struct Iteration: Decodable, Hashable { let n: Int }
        struct Stage: Decodable, Hashable { let stage: String }
    }
}

/// A grill as the `sandcastle` gate reports it (server/src/grills.ts `Grill`) – the fields used here.
struct LiveGrill: Decodable, Hashable {
    let slug: String?
    let n: Int?
    let key: String?
    let pane: String?
    /// running / waiting / idle / done / ended
    let status: String
    /// the first step not done, 1–7; 8 when all are done; nil without a flow
    let step: Int?
    let steps: [Step]?

    struct Step: Decodable, Hashable { let label: String }
}

struct SandcastleLive: Decodable, Hashable {
    let runs: [LiveRun]
    let grills: [LiveGrill]
}

enum HollrSection: String, CaseIterable {
    case waiting, active, review, done, older
}

struct HollrEntry: Identifiable, Hashable {
    enum Kind: String { case run, grill, session }

    /// "<server>|<primary space>"
    let key: String
    /// the machine it runs on
    let server: UUID
    let kind: Kind
    /// all its spaces – the session first
    let spaces: [Space]
    /// the session first
    let primary: Space
    /// what a tap opens: while the run goes (or a session of it asks you something) the session, once its flow ended
    /// the worktree – the PR's branch; the session sits in the repo's main folder, which is on main
    let opens: Space
    /// the run's worktree space, when it has one besides the session
    let worktree: Space?
    let pr: Space.PR?
    /// the worktree's (else the session's) name without Hollr's „Sandcastle <project> · “ / „Grill “ prefix
    let name: String
    let project: String?
    let section: HollrSection
    /// the run's flow ended with this: ok / failed / aborted; a grill ended before its last step: aborted
    let outcome: String?
    let run: LiveRun?
    let grill: LiveGrill?

    var id: String { key }
}

/// The list by kind: what waits for you (either kind) on top, then the runs, then the grills – each in its state order
/// (going, PR open; finished folded) – then the leftover sessions.
struct KindGroups: Equatable {
    var waiting: [HollrEntry] = []
    /// runs (and Sandcastle sessions with work going on) still building or with their PR open
    var runs: [HollrEntry] = []
    var runsDone: [HollrEntry] = []
    var grills: [HollrEntry] = []
    var grillsDone: [HollrEntry] = []
    /// leftover sessions
    var older: [HollrEntry] = []

    var isEmpty: Bool { waiting.isEmpty && runs.isEmpty && runsDone.isEmpty && grills.isEmpty && grillsDone.isEmpty && older.isEmpty }
}

/// What the list shows of an entry: chips (PR, ticket keys, GitHub issues) and one line of what it is about.
struct EntryTitle: Equatable {
    var pr: Int? = nil
    var keys: [String] = []
    /// tickets the name had no room for („TENDR-1106 TENDR-1144 +2“ → 2)
    var more: Int? = nil
    /// GitHub issues: a grill's (#3278), a run's children when it has no ticket keys (#421 #422)
    var issues: [Int] = []
    var summary: String = ""
}

enum LaeufeGrills {
    // MARK: grouping

    /// The machine's entries. `statusOf` is the live status of a space; `panesOf` its sessions' pane ids.
    static func entries(server: UUID, spaces: [Space], statusOf: (Space) -> String, live: SandcastleLive? = nil,
                        panesOf: (Space) -> [String] = { _ in [] }) -> [HollrEntry] {
        var runOrder: [String] = []
        var byRun: [String: [Space]] = [:]
        var single: [Space] = []
        for sp in spaces {
            if sp.origin == "sandcastle", let run = sp.run {
                if byRun[run.id] == nil { runOrder.append(run.id) }
                byRun[run.id, default: []].append(sp)
            } else if sp.origin == "sandcastle" || sp.origin == "grill" {
                single.append(sp)
            }
        }
        let groups: [[Space]] = runOrder.compactMap { byRun[$0] } + single.map { [$0] }
        return groups.map { entry(server: server, members: $0, statusOf: statusOf, live: live, panesOf: panesOf) }
    }

    private static func entry(server: UUID, members: [Space], statusOf: (Space) -> String, live: SandcastleLive?,
                              panesOf: (Space) -> [String]) -> HollrEntry {
        // the session first, the worktree after (stable)
        let sorted = members.filter { $0.run?.kind != "worktree" } + members.filter { $0.run?.kind == "worktree" }
        let primary = sorted[0]
        let worktree = sorted.first { $0.run?.kind == "worktree" || $0.isWorktree }
        let pr = sorted.first { $0.pr != nil }?.pr
        let kind: HollrEntry.Kind = primary.origin == "grill" ? .grill : primary.run != nil ? .run : .session
        let panes = Set(sorted.flatMap(panesOf))
        let label = (worktree ?? primary).label
        // by the run's flow, its session's pane, its PR; else its worktree's folder or branch (a session sits in the
        // repo's own folder, which every run of that repo shares)
        let runs = kind == .grill ? [] : (live?.runs ?? [])
        let trees = sorted.filter { $0.isWorktree || $0.run?.kind == "worktree" }
        let run: LiveRun? = runs.first { r in
            guard let f = r.flow else { return false }
            let id = f.id.isEmpty ? f.file : f.id
            return sorted.contains { $0.run?.id == id }
        }
            ?? runs.first { r in r.pane.map { panes.contains($0) } ?? false }
            ?? runs.first { r in
                guard let n = r.pr, n != 0 else { return false }
                return sorted.contains { $0.pr?.n == n }
            }
            ?? runs.first { r in
                trees.contains { s in s.root == r.cwd || (s.git.map { !$0.branch.isEmpty && $0.branch == r.branch } ?? false) }
            }
        let grills = kind == .grill ? (live?.grills ?? []) : []
        // a grill renamed for several tickets carries all their issues („TENDR-1122 + TENDR-1123 · #3688 #3689“)
        let ns = label as NSString
        let issues = Set(issueAnywhere.matches(in: label, range: NSRange(location: 0, length: ns.length))
            .compactMap { Int(ns.substring(with: $0.range(at: 1))) })
        let grill: LiveGrill? = grills.first { g in g.pane.map { panes.contains($0) } ?? false }
            ?? grills.first { g in g.n.map { issues.contains($0) } ?? false }

        let statuses = sorted.map(statusOf)
        let outcome = sorted.first { $0.run?.outcome != nil }?.run?.outcome
        let waiting = statuses.contains("blocked") || grill?.status == "waiting" || run?.status == "waiting"
        let working = (outcome == nil && statuses.contains("working")) || grill?.status == "running" || run?.status == "running"
        let byPr: HollrSection? = pr.map { $0.state == "merged" || $0.state == "closed" ? .done : .review }
        // the gate reports every grill that still goes (its flow, label or start) and drops finished ones after a day:
        // a grill session it doesn't know is over, also while that session sits idle
        let grillDone = statusOf(primary) == "done" || grill?.status == "done" || grill?.status == "ended"
            || (live != nil && grill == nil)
        // a grill whose session ended before its last step (by its flow) is aborted, not finished
        let grillAborted = grill?.status == "ended" && (grill?.step.map { $0 <= 7 } ?? false)
        let section: HollrSection
        if waiting {
            section = .waiting
        } else if working {
            section = .active
        } else if kind == .grill {
            section = grillDone ? .done : .active
        } else {
            section = byPr ?? (kind == .run ? (outcome != nil ? .done : .active) : .older)
        }
        let project = sorted.lazy.compactMap(projectOf).first { !$0.isEmpty }
        let name = label.replacingFirst(sandcastlePrefix, with: "").replacingFirst(grillPrefix, with: "")
        let opens = outcome != nil && worktree != nil && worktree?.id != primary.id && statusOf(primary) != "blocked"
            ? worktree! : primary
        return HollrEntry(
            key: "\(server.uuidString)|\(primary.id)", server: server, kind: kind, spaces: sorted, primary: primary,
            opens: opens, worktree: worktree?.id != primary.id ? worktree : nil, pr: pr,
            name: name.isEmpty ? (project ?? primary.label) : name, project: project, section: section,
            outcome: outcome ?? (grillAborted ? "aborted" : nil), run: run, grill: grill)
    }

    private static func projectOf(_ sp: Space) -> String? {
        if let p = sp.run?.project { return p }
        if let m = sp.label.match(sandcastleProject), let p = m[1] { return p }
        return sp.repo
    }

    /// Every machine's entries by section, newest first (by PR, else by herdr's number).
    static func bySection(_ entries: [HollrEntry]) -> [HollrSection: [HollrEntry]] {
        var out: [HollrSection: [HollrEntry]] = [:]
        for s in HollrSection.allCases { out[s] = [] }
        for e in entries { out[e.section, default: []].append(e) }
        func num(_ e: HollrEntry) -> Int { e.spaces.map(\.number).max() ?? 0 }
        for (s, list) in out {
            // stable: equal ones keep their order
            out[s] = list.enumerated().sorted { a, b in
                let (ra, rb) = (a.element.pr?.n ?? 0, b.element.pr?.n ?? 0)
                if ra != rb { return ra > rb }
                let (na, nb) = (num(a.element), num(b.element))
                if na != nb { return na > nb }
                return a.offset < b.offset
            }.map(\.element)
        }
        return out
    }

    /// The project only where it tells entries apart: several projects among what still runs or waits.
    static func showsProject(_ by: [HollrSection: [HollrEntry]]) -> Bool {
        let live = Set(HollrSection.allCases.filter { $0 != .older }.flatMap { by[$0] ?? [] }.compactMap(\.project))
        return live.count > 1
    }

    static func byKind(_ by: [HollrSection: [HollrEntry]]) -> KindGroups {
        let going = (by[.active] ?? []) + (by[.review] ?? [])
        let done = by[.done] ?? []
        return KindGroups(
            waiting: by[.waiting] ?? [],
            runs: going.filter { $0.kind != .grill },
            runsDone: done.filter { $0.kind != .grill },
            grills: going.filter { $0.kind == .grill },
            grillsDone: done.filter { $0.kind == .grill },
            older: by[.older] ?? [])
    }

    // MARK: titles

    /// A title as people write it: `\u2014` escapes (lul-workr's issue titles) decoded, a leading emoji, a
    /// conventional-commit type („feat(app): “) and a batch's date („batch 2026-12-01, “) taken off.
    static func cleanTitle(_ s: String) -> String {
        var out = decodeEscapes(s)
        let scalars = out.unicodeScalars
        // pictographs (Swift has no Extended_Pictographic property): emoji scalars above the ASCII ones (#, *, 0–9 are
        // emoji too), variation selector, zero-width joiner, spaces
        let start = scalars.firstIndex { sc in
            let picto = sc.properties.isEmoji && (sc.properties.isEmojiPresentation || sc.value > 0x238C)
            return !(picto || sc.value == 0xFE0F || sc.value == 0x200D || sc.properties.isWhitespace)
        } ?? scalars.endIndex
        out = String(String.UnicodeScalarView(scalars[start...]))
        out = out.replacingFirst(commitType, with: "").replacingFirst(batchDate, with: "")
        return out.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func decodeEscapes(_ s: String) -> String {
        let ns = s as NSString
        let matches = escape.matches(in: s, range: NSRange(location: 0, length: ns.length))
        guard !matches.isEmpty else { return s }
        let out = NSMutableString(string: s)
        for m in matches.reversed() {
            let hex = ns.substring(with: m.range(at: 1))
            guard let v = UInt32(hex, radix: 16), let scalar = Unicode.Scalar(v) else { continue }
            out.replaceCharacters(in: m.range, with: String(Character(scalar)))
        }
        return out as String
    }

    /// „PR 3809 · TENDR-1106 TENDR-1144 Lieferscheine“ → its PR number, ticket keys, GitHub issues (#3278) and the
    /// rest (cleaned, cleanTitle).
    static func splitTitle(_ name: String) -> EntryTitle {
        var rest = cleanTitle(name)
        var out = EntryTitle()
        if let m = rest.match(prNumber) {
            out.pr = m[1].flatMap { Int($0) }
            rest = String(rest.dropFirst(m[0]?.count ?? 0))
        }
        while let m = rest.match(ticketKey), let key = m[1] {
            out.keys.append(key)
            rest = String(rest.dropFirst(m[0]?.count ?? 0)).replacingFirst(keyColon, with: "")
        }
        while let m = rest.match(issueNumber), let n = m[1].flatMap({ Int($0) }) {
            out.issues.append(n)
            rest = String(rest.dropFirst(m[0]?.count ?? 0))
        }
        // „+2“ after keys or issues counts the ones left out – never a title of its own
        if !out.keys.isEmpty || !out.issues.isEmpty, let m = rest.match(moreCount) {
            out.more = m[1].flatMap { Int($0) }
            rest = String(rest.dropFirst(m[0]?.count ?? 0))
        }
        out.summary = rest.replacingFirst(summaryLead, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
        return out
    }

    /// What the list shows of an entry: chips (PR, ticket keys, GitHub issues) and one line of what it is about – the
    /// name's own words (a name cut with „…“ the whole title it was cut from), else what was looked up for it
    /// (`ticket`: its ticket's summary, `issue`: its grill's issue title), the PR's title, the run's first issue. A run
    /// named by its tickets never takes an issue's title: the issue the loop works on belongs to any of its tickets.
    static func entryTitle(_ e: HollrEntry, ticket: String? = nil, issue: String? = nil) -> EntryTitle {
        let own = splitTitle(e.name)
        let pr = own.pr ?? e.pr?.n
        let issues = !own.issues.isEmpty ? own.issues : (e.grill?.n).map { $0 != 0 ? [$0] : [] } ?? []
        let keys = !own.keys.isEmpty ? own.keys : (e.grill?.key).map { $0.isEmpty ? [] : [$0] } ?? []
        let firstIssue = keys.isEmpty ? e.run?.issues.first { !($0.title ?? "").isEmpty }?.title : nil
        let others: [String] = [ticket, e.pr?.title, firstIssue, issue].map { x in
            guard let x, !x.isEmpty else { return "" }
            return splitTitle(x).summary
        }
        var cut = ""
        if own.summary.hasSuffix("…") {
            cut = String(own.summary.dropLast())
            while cut.last?.isWhitespace == true { cut.removeLast() }
        }
        let summary: String
        if !cut.isEmpty, let whole = others.first(where: { $0.count > cut.count && $0.hasPrefix(cut) }) {
            summary = whole
        } else if !own.summary.isEmpty {
            summary = own.summary
        } else if let other = others.first(where: { !$0.isEmpty }) {
            summary = other
        } else {
            summary = !keys.isEmpty || pr != nil || !issues.isEmpty ? "" : (e.project ?? e.primary.label)
        }
        return EntryTitle(pr: pr, keys: keys, more: own.more, issues: issues, summary: summary)
    }

    /// the line's title: what it is about – never a bare „+2“ – else its PR, its ticket, „Grill“, its name
    static func titleText(_ e: HollrEntry, _ t: EntryTitle) -> String {
        if !t.summary.isEmpty { return t.summary }
        // the number as text: an interpolated Int is localised with grouping („PR 3,809“)
        if let pr = t.pr { return String(localized: "PR \(String(pr))") }
        if let key = t.keys.first { return key }
        return e.kind == .grill ? String(localized: "Grill") : e.name
    }

    /// the second line's words: PR, ticket(s), GitHub issue – the title's own words are not repeated
    static func meta(_ t: EntryTitle, title: String) -> [String] {
        let more = t.keys.count - 1 + (t.more ?? 0)
        var out: [String] = []
        if let pr = t.pr, title != String(localized: "PR \(String(pr))") { out.append("#\(pr)") }
        if let key = t.keys.first, title != key { out.append(more > 0 ? "\(key) +\(more)" : key) }
        if let issue = t.issues.first { out.append(t.issues.count > 1 ? "#\(issue) +\(t.issues.count - 1)" : "#\(issue)") }
        return out
    }

    // MARK: progress

    /// the run's stages (its batch flow), as the list names them
    static func stageName(_ stage: String) -> String? {
        switch stage {
        case "worktree": return String(localized: "Worktree")
        case "sandcastle": return String(localized: "Bauen")
        case "checks": return String(localized: "Prüfungen")
        case "pr": return String(localized: "PR")
        case "deploy": return String(localized: "Testserver")
        case "testplan": return String(localized: "Testplan")
        default: return nil
        }
    }

    static func isGoing(_ e: HollrEntry) -> Bool { e.section == .active || e.section == .waiting }

    /// colour only for waiting (orange) and running (purple), with a dot; „PR offen“ muted; finished ones dim
    enum StateTone { case waiting, working, quiet, dim }

    /// the state at the right: waits, step / children / stage, PR state
    static func state(_ e: HollrEntry) -> (text: String, tone: StateTone)? {
        switch e.section {
        case .waiting: return (String(localized: "wartet"), .waiting)
        case .active:
            if let step = e.grill?.step, step <= 7 { return ("\(step)/7", .working) }
            if let stage = e.run?.flow?.current, stage != "sandcastle", let name = stageName(stage) { return (name, .working) }
            if let p = e.run?.progress, p.total > 0 { return ("\(p.merged)/\(p.total)", .working) }
            return (String(localized: "läuft"), .working)
        case .review: return (String(localized: "PR offen"), .quiet)
        case .done:
            if e.pr?.state == "closed" { return (String(localized: "geschlossen"), .dim) }
            if e.pr != nil { return (String(localized: "gemergt"), .dim) }
            let aborted = e.outcome == "aborted" || e.outcome == "failed"
            return (aborted ? String(localized: "abgebrochen") : String(localized: "fertig"), .dim)
        case .older: return nil
        }
    }

    struct Progress: Equatable {
        /// a grill: the step it is at (1–7)
        var ticks: Int? = nil
        /// a run: children merged, else its stage (0…1)
        var fraction: Double? = nil
        /// short: a grill's step, a run's round („Runde 2“ / „Bauen“), at a later stage its children („3 von 5 gemergt“)
        var text: String
    }

    /// what goes on, for the second line: a grill's seven steps and step, a run's bar and round / stage
    static func progress(_ e: HollrEntry) -> Progress? {
        guard isGoing(e) else { return nil }
        if let g = e.grill, let step = g.step, step <= 7 {
            if let steps = g.steps, step >= 1, step <= steps.count { return Progress(ticks: step, text: steps[step - 1].label) }
            return Progress(ticks: step, text: String(localized: "Schritt \(step) von 7"))
        }
        guard let r = e.run else { return nil }
        let p = r.progress
        let stages = r.flow?.stages ?? []
        if let stage = r.flow?.current, stage != "sandcastle", stageName(stage) != nil {
            var fraction: Double? = nil
            if let at = stages.firstIndex(where: { $0.stage == stage }) { fraction = Double(at) / Double(stages.count) }
            return Progress(fraction: fraction, text: p.total > 0 ? String(localized: "\(p.merged) von \(p.total) gemergt") : "")
        }
        if p.total > 0 {
            var text = String(localized: "Bauen")
            if let round = r.flow?.iteration?.n { text = String(localized: "Runde \(round)") }
            return Progress(fraction: Double(p.merged) / Double(p.total), text: text)
        }
        return nil
    }

    // MARK: machines

    /// two letters for a machine's avatar: „mac-mini“ → mm, „build-01“ → b1, „workr“ → wr
    static func machineInitials(_ label: String) -> String {
        let parts: [[Character]] = label.lowercased().split { "-_. \t\n".contains($0) }.map { Array($0) }
        guard let a = parts.first, let first = a.first else { return "?" }
        if parts.count > 1 {
            var b = parts[1][...]
            while b.count > 1, b.first == "0" { b = b.dropFirst() }
            return String(first) + (b.first.map { String($0) } ?? "")
        }
        let tail = a.dropFirst()
        let consonant = tail.first { !"aeiouäöü".contains($0) && !$0.isNumber }
        return String(first) + (consonant ?? (a.count > 1 ? a[1] : nil)).map { String($0) }.orEmpty
    }

    private static func kindOf(_ c: Character?) -> String {
        guard let c else { return "" }
        return c.isNumber ? "d" : c.isLetter ? "l" : ""
    }

    /// Avatar labels for all paired machines at once (desktop shellLabels `machineLabels`): their initials, and where
    /// two share them the part that tells them apart – „MacBook-Pro16“ / „MacBook-Pro14“ → p16 / p14, „mac-mini“ /
    /// „mac-mega“ → mi / me. Same order as `labels`.
    static func machineLabels(_ labels: [String]) -> [String] {
        let base = labels.map(machineInitials)
        let told: [String] = labels.indices.map { i in
            let same = labels.indices.filter { base[$0] == base[i] }.map { Array(labels[$0].lowercased()) }
            if same.count < 2 { return base[i] }
            let me = Array(labels[i].lowercased())
            // the common beginning, backed off to the start of the token (letters or digits) it ends in
            var n = 0
            while n < me.count && same.allSatisfy({ n < $0.count && $0[n] == me[n] }) { n += 1 }
            while n > 0 && !kindOf(me[n - 1]).isEmpty && kindOf(me[n - 1]) == kindOf(n < me.count ? me[n] : nil) { n -= 1 }
            let rest = me[n...].drop { !$0.isLetter && !$0.isNumber }
            let digits = rest.prefix { $0.isNumber }
            if !digits.isEmpty {
                // the first letter of the last word before the digits
                let head = me[..<n]
                var letter: Character? = nil
                if let last = head.lastIndex(where: { $0.isLetter }) {
                    var start = last
                    while start > head.startIndex && head[start - 1].isLetter { start -= 1 }
                    letter = head[start]
                }
                return (letter.map { String($0) } ?? "") + String(digits.suffix(2))
            }
            let two = String(rest.prefix(2))
            return two.isEmpty ? base[i] : two
        }
        // still the same (two machines with one name): numbered
        return told.indices.map { i in
            let l = told[i]
            guard told.filter({ $0 == l }).count > 1 else { return l }
            return "\(l.prefix(2))\(told[...i].filter { $0 == l }.count)"
        }
    }

    // MARK: regexes

    private static func re(_ p: String, _ options: NSRegularExpression.Options = []) -> NSRegularExpression {
        try! NSRegularExpression(pattern: p, options: options)
    }

    private static let sandcastlePrefix = re(#"^Sandcastle \S+(?: · )?"#)
    private static let grillPrefix = re(#"^(?:Auto-)?Grill "#)
    private static let sandcastleProject = re(#"^Sandcastle (\S+)"#)
    private static let escape = re(#"\\u([0-9a-fA-F]{4})"#)
    private static let commitType = re(#"^(?:feat|fix|chore|docs|refactor|test|perf|build|ci|style|revert)(?:\([^)]*\))?!?:\s*"#, .caseInsensitive)
    private static let batchDate = re(#"^batch \d{4}-\d{2}-\d{2}[,:·\s]*"#, .caseInsensitive)
    private static let prNumber = re(#"^PR (\d+)\s*(?:·\s*)?"#)
    // further keys joined with „+“ (an agent's name for a grill of several tickets: „TENDR-1122 + TENDR-1123“)
    private static let ticketKey = re(#"^([A-Z][A-Z0-9]+-\d+)[\s,]*(?:\+\s*(?=[A-Z][A-Z0-9]+-\d))?"#)
    private static let keyColon = re(#"^[:–-]\s*"#)
    private static let issueNumber = re(#"^(?:·\s*)?#(\d+)[\s,]*"#)
    private static let issueAnywhere = re(#"#(\d+)\b"#)
    private static let summaryLead = re(#"^[·:–-]\s*"#)
    private static let moreCount = re(#"^\+(\d+)(?![\w.])[\s,]*"#)
}

private extension Optional where Wrapped == String {
    var orEmpty: String { self ?? "" }
}

private extension String {
    /// the first match's groups (0 = the whole match); nil without a match
    func match(_ re: NSRegularExpression) -> [String?]? {
        let ns = self as NSString
        guard let m = re.firstMatch(in: self, range: NSRange(location: 0, length: ns.length)) else { return nil }
        return (0..<m.numberOfRanges).map { i in
            m.range(at: i).location == NSNotFound ? nil : ns.substring(with: m.range(at: i))
        }
    }

    /// the patterns here are anchored at the start: at most one match
    func replacingFirst(_ re: NSRegularExpression, with template: String) -> String {
        let ns = self as NSString
        guard let m = re.firstMatch(in: self, range: NSRange(location: 0, length: ns.length)) else { return self }
        return ns.replacingCharacters(in: m.range, with: template)
    }
}
