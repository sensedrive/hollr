import SwiftUI

// The pieces the Docker and Caches tabs of „Aufräumen“ share (design next-cleanup-iphone): an entry's row with its job
// („wartet …“ / „wird entfernt …“ with a moving bar, a failure in red with the output, „Erneut versuchen“ and
// „Verwerfen“), the size bar, the running banner, the bulk button, filter chips, section heads, the notes of a machine
// that can't answer, and the boxes of the confirmations.

/// One entry's size as a bar, scaled to the page's biggest one.
struct CleanupSizeBar: View {
    let size: Double?
    let max: Double
    var color: Color = Theme.blue
    var width: CGFloat = 56

    var body: some View {
        let bytes = size ?? 0
        let full: Double = bytes > 0 && max > 0 ? Swift.min(1, Swift.max(0.04, bytes / max)) : 0
        HStack(spacing: 0) {
            Rectangle().fill(color).frame(width: width * CGFloat(full))
            Spacer(minLength: 0)
        }
        .frame(width: width, height: 4)
        .background(Theme.wash(0.08))
        .clipShape(Capsule())
        .accessibilityHidden(true)
    }
}

/// What a job is doing, as a pill: „wartet …“, the running text with a spinner, „fehlgeschlagen“.
struct CleanupJobPill: View {
    let job: CleanupJob
    /// what a running job does („wird entfernt …“)
    let running: String
    /// Mole's sections: the time it runs inside the pill
    var since = false

    var body: some View {
        switch job.phase {
        case "running":
            HStack(spacing: 5) {
                Spinner(color: Theme.work, size: 10)
                Text(running).font(Typo.xs.weight(.semibold)).lineLimit(1)
                if since {
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(Worktrees.since(job.startedAt, now: context.date)).font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                }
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
    }
}

/// A failed job's output with „Erneut versuchen“ and „Verwerfen“ – it stays until one of them is pressed.
struct CleanupFailure: View {
    let error: String
    var busy = false
    let onRetry: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label {
                Text(verbatim: error).font(Typo.monoSmall)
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
        }
    }
}

/// One entry of the Docker and Caches tabs: its name, pills and a line about it on the left, its size with a bar and
/// its age on the right. While its job runs it is dimmed with the job's pill and a moving bar (no actions); a failed
/// job stays on it with the output, „Erneut versuchen“ and „Verwerfen“ (AGENTS.md).
struct CleanupRow<Pills: View, Meta: View>: View {
    let name: String
    var mono = true
    /// bytes; nil while unmeasured
    let size: Double?
    let max: Double
    var tone: Color = Theme.blue
    /// its age („vor 4 Wo.“)
    var right: String? = nil
    var job: CleanupJob? = nil
    /// what a running job does („wird entfernt …“)
    var running = String(localized: "wird entfernt …")
    var busy = false
    var onRetry: () -> Void = {}
    var onDismiss: () -> Void = {}
    @ViewBuilder var pills: Pills
    @ViewBuilder var meta: Meta

    private var going: Bool { job?.going ?? false }

    var body: some View {
        HStack(alignment: .top, spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 5) {
                Text(verbatim: name)
                    .font(mono ? Typo.mono.weight(.medium) : Typo.md.weight(.medium))
                    .foregroundStyle(Theme.fg)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .opacity(going ? 0.6 : 1)
                InboxChipFlow(spacing: 5) {
                    Group { pills }.opacity(going ? 0.6 : 1)
                    if let job { CleanupJobPill(job: job, running: running) }
                }
                if let job, job.failed {
                    CleanupFailure(error: job.error ?? String(localized: "fehlgeschlagen"), busy: busy, onRetry: onRetry, onDismiss: onDismiss)
                } else {
                    VStack(alignment: .leading, spacing: 2) { meta }
                        .font(Typo.sm)
                        .foregroundStyle(Theme.dim)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    if job?.phase == "running" { WorktreeIndeterminateBar().frame(width: 120) }
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 7) {
                Group {
                    if let size {
                        Text(Worktrees.bytes(size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
                    } else {
                        SkeletonBar(width: 44, height: 11).shimmer()
                    }
                    CleanupSizeBar(size: size, max: max, color: tone)
                }
                .opacity(going ? 0.6 : 1)
                if let job, job.phase == "running" {
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(Worktrees.since(job.startedAt, now: context.date)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                } else if job == nil, let right {
                    Text(right).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                }
            }
            .fixedSize()
        }
        .padding(.vertical, 2)
        .opacity(busy ? 0.55 : 1)
        .overlay { if busy { Spinner(color: Theme.accent, size: 18) } }
        .accessibilityElement(children: job?.failed == true ? .contain : .combine)
    }
}

extension CleanupRow where Meta == EmptyView {
    init(name: String, mono: Bool = true, size: Double?, max: Double, tone: Color = Theme.blue, right: String? = nil,
         @ViewBuilder pills: () -> Pills) {
        self.init(name: name, mono: mono, size: size, max: max, tone: tone, right: right, pills: pills) { EmptyView() }
    }
}

extension View {
    /// a row of the tabs' lists: the card, its insets – red tint with a bar on the left while its job failed
    func cleanupRow(failed: Bool = false) -> some View {
        listRowInsets(EdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14))
            .listRowBackground(WorktreeListRow.background(failed: failed))
    }

    /// a row without the card: page background, no separator, the page's margins
    func cleanupPlain(top: CGFloat, bottom: CGFloat) -> some View {
        listRowInsets(EdgeInsets(top: top, leading: 0, bottom: bottom, trailing: 0))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}

/// „N laufen …“: jobs run in the background on the server.
struct CleanupRunningBanner: View {
    let count: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: Gap.s) {
                Spinner(color: Theme.work, size: 13)
                Text(count == 1 ? String(localized: "1 läuft …") : String(localized: "\(String(count)) laufen …"))
                    .font(Typo.md.weight(.semibold))
                    .foregroundStyle(Theme.work)
                    .lineLimit(1)
            }
            Text("Läuft im Hintergrund auf dem Server weiter – auch wenn du die App schließt.")
                .font(Typo.sm)
                .foregroundStyle(Theme.dim)
                .padding(.leading, 21)
        }
        .padding(.vertical, 10).padding(.horizontal, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.work.opacity(0.12), in: RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// „N aufräumbar · X frei    Entfernen …“
struct CleanupBulkButton: View {
    let count: Int
    let size: Double
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: "checkmark.circle").font(.system(size: 17)).foregroundStyle(Theme.green)
                (Text("\(String(count)) aufräumbar").fontWeight(.semibold).foregroundStyle(Theme.fg)
                    + Text(verbatim: " · ")
                    + Text("\(Worktrees.bytes(size)) frei").foregroundStyle(Theme.muted))
                    .font(Typo.md)
                    .lineLimit(1)
                Spacer(minLength: Gap.s)
                Text("Entfernen …").font(Typo.md.weight(.semibold)).foregroundStyle(Theme.accent)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 46)
            .background(Theme.green.opacity(0.1), in: RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Radius.lg, style: .continuous).strokeBorder(Theme.green.opacity(0.28), lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// One filter chip's value, label and count; `tidy` greens its count.
struct CleanupChip<Value: Hashable>: Identifiable {
    let value: Value
    let label: String
    let count: Int
    var tidy = false

    var id: Value { value }
}

/// Alle · Aufräumbar | one chip per kind, with their counts (a line after the second).
struct CleanupFilterChips<Value: Hashable>: View {
    let chips: [CleanupChip<Value>]
    @Binding var filter: Value

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(Array(chips.enumerated()), id: \.element.id) { i, chip in
                    if i == 2 {
                        Rectangle().fill(Theme.borderStrong).frame(width: 1, height: 18).padding(.horizontal, 2)
                    }
                    button(chip)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Filter")
    }

    private func button(_ chip: CleanupChip<Value>) -> some View {
        let on = filter == chip.value
        return Button {
            withAnimation(.easeOut(duration: 0.12)) { filter = chip.value }
        } label: {
            HStack(spacing: 6) {
                if chip.tidy { Image(systemName: "checkmark.circle").font(.system(size: 12, weight: .medium)) }
                Text(chip.label).font(Typo.note.weight(.medium)).lineLimit(1)
                Text(verbatim: String(chip.count)).font(Typo.monoXS)
                    .foregroundStyle(chip.tidy && chip.count > 0 ? Theme.green : Theme.dim)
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

/// A section's head: its title and, on the right, what it holds.
struct CleanupSectionHeader: View {
    let title: String
    var meta: Text? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
            Text(title).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
            Spacer(minLength: Gap.s)
            if let meta { meta.font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1) }
        }
        .textCase(nil)
    }
}

/// A machine above its sections under „Alle“.
struct CleanupMachineHeader: View {
    let server: Server
    var scanning = false
    var failed = false

    var body: some View {
        HStack(spacing: Gap.s) {
            Circle().fill(failed ? Theme.red : Theme.green).frame(width: 7, height: 7)
            Text(server.label).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
            Spacer(minLength: Gap.s)
            if scanning { Text("prüft …").font(Typo.sm).foregroundStyle(Theme.work) }
        }
        .textCase(nil)
    }
}

/// A machine that can't answer: Hollr there is too old (with the way to update it), or the server's message.
struct CleanupErrorCard: View {
    let server: Server
    let error: String
    let onUpdate: () -> Void
    let onRetry: () -> Void

    var body: some View {
        let tooOld = error == WorktreesStore.tooOldCode
        VStack(spacing: 10) {
            IconView(.alert, size: 20)
                .foregroundStyle(Theme.orange)
                .frame(width: 44, height: 44)
                .background(Theme.orange.opacity(0.14), in: Circle())
            if tooOld {
                Text("Hollr ist dort zu alt").font(Typo.title).foregroundStyle(Theme.fg)
                Text("Hollr auf \(server.label) ist zu alt für „Aufräumen“. Aktualisiere Hollr dort, dann erscheint es hier.")
                    .font(Typo.md).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                Button(action: onUpdate) { Label("Hollr aktualisieren …", systemImage: "arrow.down.circle") }
                    .buttonStyle(.hollr(.primary))
                    .padding(.top, 4)
            } else {
                Text(verbatim: error).font(Typo.md).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                Button(action: onRetry) { Label("Erneut versuchen", icon: .refresh) }
                    .buttonStyle(.hollr(.secondary))
            }
        }
        .frame(maxWidth: .infinity)
        .cardStyle(padding: EdgeInsets(top: 18, leading: 16, bottom: 18, trailing: 16))
    }
}

/// Rows that stand in while the first scan runs.
struct CleanupSkeletonRow: View {
    let index: Int

    var body: some View {
        HStack(spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 7) {
                SkeletonBar(width: CGFloat(150 + (index * 37) % 90), height: 12)
                SkeletonBar(width: CGFloat(90 + (index * 23) % 60), height: 10)
            }
            Spacer(minLength: 0)
            SkeletonBar(width: 44, height: 12)
        }
        .padding(.vertical, 6)
        .shimmer()
    }
}

/// „N weitere · X“: a folded list's rest.
struct CleanupFoldButton: View {
    let count: Int
    var size: Double? = nil
    let action: () -> Void

    var body: some View {
        Button {
            withAnimation { action() }
        } label: {
            HStack(spacing: Gap.s) {
                Text("\(String(count)) weitere")
                Spacer(minLength: Gap.s)
                if let size { Text(Worktrees.bytes(size)).font(Typo.monoSmall) }
                IconView(.chevronDown, size: 13)
            }
            .font(Typo.note)
            .foregroundStyle(Theme.muted)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// A line of the confirmations: „Wird frei: X“ and what else.
struct CleanupFreed: View {
    let label: String
    let size: Double
    var extra: String? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
            Image(systemName: "internaldrive").foregroundStyle(Theme.muted)
            VStack(alignment: .leading, spacing: 2) {
                (Text(label) + Text(verbatim: " ") + Text(Worktrees.bytes(size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                    .foregroundStyle(Theme.muted)
                if let extra { Text(extra).foregroundStyle(Theme.dim) }
            }
        }
        .font(Typo.note)
    }
}

/// A box of the confirmations: orange for what has to be said yes to, quiet for what to know.
struct CleanupBox: View {
    let text: String
    var icon: HIcon = .alert
    var warn = true

    var body: some View {
        Label { Text(text) } icon: { IconView(icon, size: 14) }
            .labelStyle(GapLabelStyle(spacing: 8))
            .font(warn ? Typo.md.weight(.semibold) : Typo.note)
            .foregroundStyle(warn ? Theme.orange : Theme.muted)
            .padding(.vertical, 10).padding(.horizontal, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(warn ? Theme.orange.opacity(0.09) : .clear, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Radius.row, style: .continuous)
                .strokeBorder(warn ? Theme.orange.opacity(0.3) : Theme.border, lineWidth: 1))
    }
}

/// A command as it runs, in a field (`$ brew cleanup -s`).
struct CleanupCommand: View {
    let command: String

    var body: some View {
        Text(verbatim: "$ \(command)")
            .font(Typo.monoSmall)
            .foregroundStyle(Theme.fg)
            .textSelection(.enabled)
            .padding(.vertical, 10).padding(.horizontal, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }
}

/// An alert's title and message (a refusal the server gave at once).
struct CleanupNotice {
    let title: String
    let message: String
}

extension View {
    /// A row's actions, by swipe and by holding it: its one action (`title`, nil = none, e.g. what can't go), or
    /// for a failed job „Erneut versuchen“ and „Verwerfen“; nothing while its job runs.
    func cleanupActions(job: CleanupJob?, busy: Bool, title: String?, icon: HIcon = .trash, tint: Color = Theme.red,
                        onAct: @escaping () -> Void, onRetry: @escaping () -> Void = {}, onDismiss: @escaping () -> Void = {}) -> some View {
        swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if busy || job?.going == true {
                // nothing to do while the server works on it
            } else if job?.failed == true {
                Button(action: onDismiss) { Label("Verwerfen", icon: .x) }
                    .tint(Theme.dim)
                Button(action: onRetry) { Label("Erneut versuchen", icon: .refresh) }
                    .tint(Theme.accent)
            } else if let title {
                Button(action: onAct) { Label(title, icon: icon) }
                    .tint(tint)
            }
        }
        .contextMenu {
            if busy || job?.going == true {
                // nothing to do while the server works on it
            } else if job?.failed == true {
                Button(action: onRetry) { Label("Erneut versuchen", icon: .refresh) }
                Button(action: onDismiss) { Label("Verwerfen", icon: .x) }
            } else if let title {
                Button(role: .destructive, action: onAct) { Label(title, icon: icon) }
            }
        }
    }
}

/// Why an entry can't go (a container uses it, nothing can tear it down here), under its row.
struct CleanupRefusal: View {
    let text: String

    var body: some View {
        Label { Text(verbatim: text).lineLimit(2) } icon: { IconView(.info, size: 12) }
            .labelStyle(GapLabelStyle(spacing: 5))
            .font(Typo.sm)
            .foregroundStyle(Theme.dim)
    }
}
