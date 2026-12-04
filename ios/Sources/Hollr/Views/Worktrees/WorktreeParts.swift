import SwiftUI

// The pieces of „Worktrees & Speicher“ (design next-worktrees-iphone): the volume card, the machine pills, the filter
// chips, a repo's head, the Hauptordner row and a worktree's row.

/// A size bar: node_modules & Co. in orange, the rest grey (a main checkout's blue), scaled to the page's biggest one.
struct WorktreeSizeBar: View {
    let size: Double?
    let heavy: Double
    /// bytes of the page's biggest worktree: the bar's 100 %
    let max: Double
    var rest: Color = Theme.dim.opacity(0.7)
    var width: CGFloat = 56

    var body: some View {
        let bytes = size ?? 0
        let full: Double = bytes > 0 && max > 0 ? Swift.min(1, Swift.max(0.04, bytes / max)) : 0
        let heavyPart: Double = bytes > 0 ? full * Swift.min(1, heavy / bytes) : 0
        HStack(spacing: 0) {
            Rectangle().fill(Theme.orange).frame(width: width * CGFloat(heavyPart))
            Rectangle().fill(rest).frame(width: width * CGFloat(full - heavyPart))
            Spacer(minLength: 0)
        }
        .frame(width: width, height: 4)
        .background(Theme.wash(0.08))
        .clipShape(Capsule())
        .accessibilityHidden(true)
    }
}

/// Diagonal stripes in a colour (the aufräumbar part of the worktrees, the build folders of the main checkouts).
struct WorktreeStripes: View {
    let color: Color

    var body: some View {
        Canvas { context, size in
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(color.opacity(0.4)))
            var lines = Path()
            var x = -size.height
            while x < size.width {
                lines.move(to: CGPoint(x: x, y: size.height))
                lines.addLine(to: CGPoint(x: x + size.height, y: 0))
                x += 6
            }
            context.stroke(lines, with: .color(color), lineWidth: 2.5)
        }
        .clipped()
    }
}

/// The volume of a machine and what worktrees take of it: one bar – worktrees (their aufräumbar part striped), the
/// repos' main checkouts (their build folders striped), the rest of the disk, free – and the numbers; while a scan
/// runs, its progress.
struct WorktreeDiskCard: View {
    let scan: WorktreeScan
    let totals: WorktreeTotals

    private var progress: WorktreeScanProgress? { scan.scanning }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
                Text(progress != nil ? String(localized: "Worktrees belegen bisher \(Worktrees.bytes(totals.size))")
                                     : String(localized: "Worktrees belegen \(Worktrees.bytes(totals.size))"))
                    .font(Typo.title)
                    .foregroundStyle(Theme.fg)
                Spacer(minLength: 0)
                if progress == nil, let at = scan.at {
                    Text(RelativeTime.string(at)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                }
            }
            if let disk = scan.disk {
                (Text(verbatim: "\(disk.volume) · ")
                    + Text("\(Worktrees.bytes(disk.free)) frei").fontWeight(.semibold).foregroundStyle(Theme.fg)
                    + Text(verbatim: " ")
                    + Text("von \(Worktrees.bytes(disk.total))"))
                    .font(Typo.note)
                    .foregroundStyle(Theme.muted)
                    .padding(.top, 2)
            }
            if let progress { progressLine(progress) }
            if let disk = scan.disk {
                bar(disk).padding(.top, 10)
                legend(disk).padding(.top, 10)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle(padding: EdgeInsets(top: 14, leading: 14, bottom: 12, trailing: 14))
    }

    private func progressLine(_ p: WorktreeScanProgress) -> some View {
        HStack(spacing: 7) {
            Circle().fill(Theme.work).frame(width: 6, height: 6)
            Group {
                switch p.phase {
                case "sizes": Text("Größen werden berechnet … \(p.done) von \(p.total)")
                case "git": Text("Worktrees werden geprüft … \(p.done) von \(p.total)")
                default: Text("Suche Worktrees …")
                }
            }
            .font(Typo.sm)
            .foregroundStyle(Theme.work)
            .lineLimit(1)
            Spacer(minLength: Gap.s)
            if p.total > 0 {
                ProgressMeter(value: Double(p.done) / Double(p.total), width: 70, height: 3, color: Theme.work)
            }
        }
        .padding(.top, Gap.s)
    }

    private func bar(_ disk: WorktreeDisk) -> some View {
        let main = scan.mainSize
        let build = scan.buildSize
        let rest = Swift.max(0, disk.total - disk.free - totals.size - main)
        return GeometryReader { geo in
            let part = { (bytes: Double) -> CGFloat in
                disk.total > 0 ? geo.size.width * CGFloat(Swift.max(0, bytes) / disk.total) : 0
            }
            HStack(spacing: 0) {
                Rectangle().fill(Theme.orange).frame(width: part(totals.size - totals.tidy))
                WorktreeStripes(color: Theme.orange).frame(width: part(totals.tidy))
                WorktreeStripes(color: Theme.blue).frame(width: part(build))
                Rectangle().fill(Theme.blue).frame(width: part(main - build))
                Rectangle().fill(Theme.dim.opacity(0.55)).frame(width: part(rest))
                Spacer(minLength: 0)
            }
        }
        .frame(height: 10)
        .background(Theme.wash(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .accessibilityHidden(true)
    }

    private func legend(_ disk: WorktreeDisk) -> some View {
        let main = scan.mainSize
        let build = scan.buildSize
        let rest = Swift.max(0, disk.total - disk.free - totals.size - main)
        return LazyVGrid(columns: [GridItem(.flexible(), alignment: .leading), GridItem(.flexible(), alignment: .leading)],
                         alignment: .leading, spacing: 6) {
            item(String(localized: "Worktrees"), totals.size) { Theme.orange }
            if totals.tidy > 0 { item(String(localized: "aufräumbar"), totals.tidy) { WorktreeStripes(color: Theme.orange) } }
            if main > 0 { item(String(localized: "Hauptordner"), main) { Theme.blue } }
            if build > 0 { item(String(localized: "Build-Ordner"), build) { WorktreeStripes(color: Theme.blue) } }
            item(String(localized: "Rest"), rest) { Theme.dim.opacity(0.55) }
            item(String(localized: "frei"), disk.free) { Theme.wash(0.08) }
        }
    }

    private func item<Swatch: View>(_ label: String, _ bytes: Double, @ViewBuilder swatch: () -> Swatch) -> some View {
        HStack(spacing: 6) {
            swatch().frame(width: 9, height: 9).clipShape(RoundedRectangle(cornerRadius: 3, style: .continuous))
            Text(label).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
            Text(Worktrees.bytes(bytes)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
        }
    }
}

/// Alle · one machine (like Läufe & Grills on the iPhone). `selection`: a server id or "all".
struct WorktreeMachinePills: View {
    let servers: [Server]
    @Binding var selection: String
    let current: Server?

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                pill(String(localized: "Alle"), on: current == nil) { selection = "all" }
                ForEach(servers) { server in
                    pill(server.label, on: current?.id == server.id) { selection = server.id.uuidString }
                }
            }
        }
    }

    private func pill(_ label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(Typo.note.weight(.medium))
                .lineLimit(1)
                .foregroundStyle(on ? Theme.onAccent : Theme.muted)
                .padding(.horizontal, Gap.m)
                .frame(height: 30)
                .background(on ? Theme.accent : Theme.raised, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Alle · Aufräumbar · one chip per tool that occurs, with their counts.
struct WorktreeFilterChips: View {
    let counts: WorktreeCounts
    @Binding var filter: WorktreeFilter

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                chip(.all, String(localized: "Alle"), counts.all)
                chip(.tidy, String(localized: "Aufräumbar"), counts.tidy, symbol: "checkmark.circle")
                Rectangle().fill(Theme.borderStrong).frame(width: 1, height: 18).padding(.horizontal, 2)
                ForEach(counts.tools, id: \.tool) { entry in
                    chip(.tool(entry.tool), WorktreeTools.label(entry.tool), entry.count)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Filter")
    }

    private func chip(_ value: WorktreeFilter, _ label: String, _ n: Int, symbol: String? = nil) -> some View {
        let on = filter == value
        return Button {
            withAnimation(.easeOut(duration: 0.12)) { filter = value }
        } label: {
            HStack(spacing: 6) {
                if let symbol { Image(systemName: symbol).font(.system(size: 12, weight: .medium)) }
                Text(label).font(Typo.note.weight(.medium)).lineLimit(1)
                Text(verbatim: "\(n)").font(Typo.monoXS)
                    .foregroundStyle(value == .tidy && n > 0 ? Theme.green : Theme.dim)
            }
            .foregroundStyle(on ? Theme.fg : Theme.muted)
            .padding(.horizontal, 11)
            .frame(height: 30)
            .background(on ? Theme.accentSoft : Theme.raised, in: Capsule())
            .overlay(Capsule().strokeBorder(on ? Theme.accent.opacity(0.45) : Theme.border, lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A repo above its worktrees: its colour, name and what it holds.
struct WorktreeRepoHeader: View {
    let group: WorktreeRepoGroup
    let filter: WorktreeFilter
    /// the sizes are still coming
    let sizing: Bool

    var body: some View {
        HStack(spacing: Gap.s) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(group.root.isEmpty ? Theme.dim : Theme.identity(group.name))
                .frame(width: 3, height: 15)
            Text(group.root.isEmpty ? String(localized: "Ohne Repo") : group.name)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Theme.fg)
                .lineLimit(1)
            Spacer(minLength: Gap.s)
            meta.font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
        }
        .textCase(nil)
        .accessibilityElement(children: .combine)
    }

    private var meta: Text {
        let size = filter == .all ? group.size : group.shown.reduce(0) { $0 + ($1.size ?? 0) }
        var text = Text(verbatim: "")
        if filter == .all && group.tidy > 0 {
            text = text + Text("\(group.tidy) aufräumbar").foregroundStyle(Theme.green) + Text(verbatim: " · ")
        }
        guard !group.shown.isEmpty else { return text + Text("keine Worktrees") }
        text = text + Text("\(group.shown.count) Worktrees") + Text(verbatim: " · ")
        if sizing { text = text + Text("bisher") + Text(verbatim: " ") }
        return text + Text(Worktrees.bytes(size)).fontWeight(.semibold).foregroundStyle(Theme.fg)
    }
}

/// The quiet first row of a repo: its main checkout – how big, which build/dependency folders make it big and how each
/// comes back. „Build-Ordner …“ (its swipe and context menu) removes only recreatable, git-ignored folders, checked by
/// the server; their removal shows here (running dimmed, a failure in red with „Erneut versuchen“ and „Verwerfen“).
struct WorktreeMainRow: View {
    let root: String
    let size: Double
    let heavy: [HeavyDir]
    let max: Double
    var job: ArtifactJob? = nil
    var busy = false
    var onRetry: () -> Void = {}
    var onDismiss: () -> Void = {}

    private var top: [HeavyDir] { Array(heavy.prefix(3)) }
    private var hints: String {
        var seen = Set<String>()
        return top.map(\.name).filter { seen.insert($0).inserted }
            .compactMap { name in Worktrees.comesBack(name).map { "\(name) – \($0)" } }
            .joined(separator: " · ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
                Text("Hauptordner").font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg)
                if let job { ArtifactJobPill(job: job) }
                Spacer(minLength: Gap.s)
                Text(Worktrees.bytes(size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
            }
            HStack(spacing: Gap.s) {
                Text(Worktrees.homeless(root)).font(Typo.monoSmall).foregroundStyle(Theme.dim)
                    .lineLimit(1).truncationMode(.middle)
                Spacer(minLength: Gap.s)
                WorktreeSizeBar(size: size, heavy: heavy.reduce(0) { $0 + $1.size }, max: max, rest: Theme.blue)
            }
            if let job, job.failed {
                ArtifactFailure(job: job, busy: busy, onRetry: onRetry, onDismiss: onDismiss)
            } else if let job, job.going {
                HStack(spacing: Gap.s) {
                    if job.phase == "running" { WorktreeIndeterminateBar().frame(width: 120) }
                    Spacer(minLength: 0)
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(Worktrees.since(job.startedAt, now: context.date)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                }
            }
            if !top.isEmpty {
                InboxChipFlow(spacing: 4) {
                    ForEach(top, id: \.self) { h in
                        HStack(spacing: 5) {
                            Circle().fill(Theme.orange).frame(width: 6, height: 6)
                            Text(h.path ?? h.name).font(Typo.monoXS).foregroundStyle(Theme.muted).lineLimit(1)
                            Text(Worktrees.bytes(h.size)).font(Typo.monoXS.weight(.semibold)).foregroundStyle(Theme.fg)
                        }
                        .padding(.trailing, Gap.s)
                    }
                }
                if !hints.isEmpty {
                    Text("Build-Ordner, kommen wieder: \(hints)").font(Typo.sm).foregroundStyle(Theme.dim)
                }
            }
        }
        .padding(.vertical, 2)
        .opacity(busy ? 0.55 : 1)
        .overlay { if busy { Spinner(color: Theme.accent, size: 18) } }
        .accessibilityElement(children: job?.failed == true ? .contain : .combine)
    }

    /// its row's tint: a touch of blue on the card
    static var background: some View {
        ZStack {
            Theme.card
            Theme.blue.opacity(0.06)
        }
    }
}

/// The tool that made a worktree: an outlined pill.
struct WorktreeToolPill: View {
    let tool: String

    var body: some View {
        Text(WorktreeTools.label(tool))
            .font(Typo.xs.weight(.medium))
            .foregroundStyle(Theme.muted)
            .lineLimit(1)
            .padding(.horizontal, 7)
            .frame(height: 20)
            .overlay(Capsule().strokeBorder(Theme.borderStrong, lineWidth: 1))
    }
}

/// One worktree: branch and size, the tool and status pills with the size bar, the folder (or its space) and age.
/// Its removal runs on the server: „wartet …“ / „wird entfernt …“ dimmed (no actions meanwhile); a failure stays in
/// red with git's message, „Erneut versuchen“ and „Verwerfen“. Its build folders' removal („Build-Ordner …“) shows the
/// same way – a removal of the whole worktree comes first.
struct WorktreeListRow: View {
    let worktree: Worktree
    let max: Double
    var busy = false
    var job: WorktreeJobState? = nil
    var onRetry: () -> Void = {}
    var onDismiss: () -> Void = {}
    /// its build folders' removal (server's or just confirmed)
    var artifacts: ArtifactJob? = nil
    var onArtifactsRetry: () -> Void = {}
    var onArtifactsDismiss: () -> Void = {}

    private var aj: ArtifactJob? { job == nil ? artifacts : nil }
    private var running: Bool { (job?.running ?? false) || (aj?.going ?? false) }

    var body: some View {
        HStack(alignment: .top, spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 5) {
                Text(worktree.title)
                    .font(Typo.mono.weight(.medium))
                    .foregroundStyle(Theme.fg)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .opacity(running ? 0.6 : 1)
                InboxChipFlow(spacing: 5) { pills }
                if let job, job.failed {
                    Label {
                        Text(job.error ?? String(localized: "Entfernen fehlgeschlagen")).font(Typo.monoSmall)
                    } icon: {
                        IconView(.alert, size: 12)
                    }
                    .labelStyle(GapLabelStyle(spacing: 6))
                    .foregroundStyle(Theme.red)
                    .textSelection(.enabled)
                    HStack(spacing: Gap.s) {
                        Button(action: onRetry) { Label("Erneut versuchen", icon: .refresh) }
                            .buttonStyle(.hollr(.secondary, small: true))
                        Button("Verwerfen", action: onDismiss)
                            .buttonStyle(.hollr(.ghost, small: true))
                    }
                    .disabled(busy)
                    .padding(.top, 2)
                } else if let aj, aj.failed {
                    ArtifactFailure(job: aj, busy: busy, onRetry: onArtifactsRetry, onDismiss: onArtifactsDismiss)
                } else {
                    detail.font(Typo.sm).lineLimit(1).truncationMode(.middle)
                    if job?.phase == "removing" || aj?.phase == "running" { WorktreeIndeterminateBar().frame(width: 120) }
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 7) {
                Group {
                    sizeText
                    WorktreeSizeBar(size: worktree.missing ? nil : worktree.size, heavy: worktree.heavySize, max: max)
                }
                .opacity(running ? 0.6 : 1)
                if let job, job.phase == "removing" {
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(Worktrees.since(job.startedAt, now: context.date)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                } else if let aj, aj.going {
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(Worktrees.since(aj.startedAt, now: context.date)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                } else if job == nil, let at = worktree.lastChange {
                    Text(RelativeTime.string(at)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                }
            }
            .fixedSize()
        }
        .padding(.vertical, 2)
        .opacity(busy ? 0.55 : 1)
        .overlay { if busy { Spinner(color: Theme.accent, size: 18) } }
        .accessibilityElement(children: job?.failed == true || aj?.failed == true ? .contain : .combine)
    }

    /// the row's card: red tint with a bar on the left while its removal failed
    @ViewBuilder static func background(failed: Bool) -> some View {
        if failed {
            ZStack(alignment: .leading) {
                Theme.card
                Theme.red.opacity(0.07)
                Rectangle().fill(Theme.red).frame(width: 3)
            }
        } else {
            Theme.card
        }
    }

    @ViewBuilder private var pills: some View {
        let w = worktree
        WorktreeToolPill(tool: w.tool).opacity(running ? 0.6 : 1)
        if let job {
            switch job.phase {
            case "removing":
                HStack(spacing: 5) {
                    Spinner(color: Theme.work, size: 10)
                    Text("wird entfernt …").font(Typo.xs.weight(.semibold)).lineLimit(1)
                }
                .foregroundStyle(Theme.work)
                .padding(.horizontal, 8)
                .frame(height: Metric.pill)
                .background(Theme.work.opacity(0.14), in: Capsule())
            case "queued":
                HStack(spacing: 4) {
                    Image(systemName: "clock").font(.system(size: 10, weight: .medium))
                    Text("wartet …").font(Typo.xs.weight(.semibold)).lineLimit(1)
                }
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 8)
                .frame(height: Metric.pill)
                .background(Theme.washSoft, in: Capsule())
                .overlay(Capsule().strokeBorder(Theme.border, lineWidth: 1))
            default:
                Pill(text: String(localized: "fehlgeschlagen"), tint: Theme.red)
            }
        } else {
            if let aj { ArtifactJobPill(job: aj) }
            if let pr = w.pr, pr.state == "open" {
                Pill(text: String(localized: "PR #\(pr.n) offen"), tint: Theme.accent)
            } else if let pr = w.pr, pr.state == "closed" {
                Pill(text: String(localized: "PR #\(pr.n) geschlossen"))
            } else if w.pr?.state == "merged" || w.merged {
                Pill(text: String(localized: "gemergt"), tint: Theme.green)
            }
            if w.dirty > 0 { Pill(text: String(localized: "\(w.dirty) ungespeichert"), tint: Theme.orange) }
            if w.unpushed > 0 { Pill(text: String(localized: "\(w.unpushed) nicht gepusht"), tint: Theme.orange) }
            if w.missing { Pill(text: String(localized: "verwaist"), tint: Theme.red) }
            if w.isOrphan { Pill(text: String(localized: "von git vergessen"), tint: Theme.red) }
            if w.space != nil { Pill(text: String(localized: "in Benutzung"), tint: Theme.live) }
            if w.isLocked { Pill(text: String(localized: "gesperrt")) }
        }
    }

    @ViewBuilder private var sizeText: some View {
        if worktree.missing {
            Text(verbatim: "—").font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.dim)
        } else if let size = worktree.size {
            Text(Worktrees.bytes(size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
        } else {
            SkeletonBar(width: 44, height: 11).shimmer()
        }
    }

    @ViewBuilder private var detail: some View {
        if running {
            Text(Worktrees.homeless(worktree.path)).font(Typo.monoSmall).foregroundStyle(Theme.dim)
        } else if worktree.missing {
            Text("Ordner fehlt").foregroundStyle(Theme.red)
        } else if let space = worktree.space {
            Text("Space „\(space.label)“").foregroundStyle(Theme.dim)
        } else {
            Text(Worktrees.homeless(worktree.path)).font(Typo.monoSmall).foregroundStyle(Theme.dim)
        }
    }
}

/// A bar whose segment slides from left to right: work without a known end (a removal on the server).
struct WorktreeIndeterminateBar: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let t = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.4) / 1.4
            GeometryReader { geo in
                Capsule().fill(Theme.work)
                    .frame(width: geo.size.width * 0.28)
                    .offset(x: geo.size.width * (CGFloat(t) * 1.28 - 0.28))
            }
        }
        .frame(height: 3)
        .background(Theme.wash(0.08))
        .clipShape(Capsule())
        .accessibilityLabel("wird entfernt …")
    }
}

/// A machine above its repos under „Alle“: its state, name, what worktrees take and what is free, with a small bar.
struct WorktreeMachineHeader: View {
    let server: Server
    let scan: WorktreeScan?
    let failed: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: Gap.s) {
                Circle().fill(failed ? Theme.red : Theme.green).frame(width: 7, height: 7)
                Text(server.label).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                Spacer(minLength: Gap.s)
                if scan?.scanning != nil {
                    Text("prüft …").font(Typo.sm).foregroundStyle(Theme.work)
                }
                if let scan, let disk = scan.disk {
                    let low = disk.total > 0 && disk.free / disk.total < 0.15
                    (Text("Worktrees") + Text(verbatim: " ")
                        + Text(Worktrees.bytes(Worktrees.totals(scan.worktrees).size)).fontWeight(.semibold).foregroundStyle(Theme.fg)
                        + Text(verbatim: " · ")
                        + Text("\(Worktrees.bytes(disk.free)) frei").fontWeight(.semibold).foregroundStyle(low ? Theme.orange : Theme.fg))
                        .font(Typo.sm)
                        .foregroundStyle(Theme.muted)
                        .lineLimit(1)
                }
            }
            if let scan, let disk = scan.disk, disk.total > 0 {
                let wt = Worktrees.totals(scan.worktrees).size
                let main = scan.mainSize
                GeometryReader { geo in
                    let part = { (bytes: Double) -> CGFloat in geo.size.width * CGFloat(Swift.max(0, bytes) / disk.total) }
                    HStack(spacing: 0) {
                        Rectangle().fill(Theme.orange).frame(width: part(wt))
                        Rectangle().fill(Theme.blue).frame(width: part(main))
                        Rectangle().fill(Theme.dim.opacity(0.55)).frame(width: part(disk.total - disk.free - wt - main))
                        Spacer(minLength: 0)
                    }
                }
                .frame(height: 6)
                .background(Theme.wash(0.08))
                .clipShape(Capsule())
                .accessibilityHidden(true)
            }
        }
        .textCase(nil)
    }
}

/// A full-width button filled with one colour (the sheets' red „Entfernen“).
struct WorktreeSolidButtonStyle: ButtonStyle {
    let color: Color
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typo.md.weight(.semibold))
            .labelStyle(GapLabelStyle())
            .lineLimit(1)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 46)
            .background(color, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
            .contentShape(Rectangle())
            .opacity(enabled ? (configuration.isPressed ? 0.75 : 1) : 0.5)
    }
}
