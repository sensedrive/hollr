import SwiftUI

// The pieces of „Aufräumen · Git“ (design next-cleanup-iphone-2; desktop cleanup/git/GitRow.svelte, RepoSection.svelte):
// a repo's head, a sub-section's head and one entry – a branch, a stash, .git, Actions storage, a PR.

/// „wird gelöscht …“ / „wartet …“ / „fehlgeschlagen“ on an entry with a job
struct GitJobPill: View {
    let job: GitJob
    var running: String

    var body: some View {
        switch job.phase {
        case "running":
            HStack(spacing: 5) {
                Spinner(color: Theme.work, size: 10)
                Text(running).font(Typo.xs.weight(.semibold)).lineLimit(1)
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

/// One entry of the Git tab: a small icon, its name and pills, a line about it, its age. While its job runs it says
/// so with a moving bar (dimmed, no actions); a failed job stays in red with the command's output, „Erneut versuchen“
/// and „Verwerfen“. The actions are the row's swipe and context menu (set by the tab).
struct GitEntryRow<Pills: View, Meta: View>: View {
    let icon: HIcon
    let tone: Color
    let name: String
    let mono: Bool
    let right: String?
    let job: GitJob?
    let running: String
    let busy: Bool
    let onRetry: (() -> Void)?
    let onDismiss: (() -> Void)?
    let pills: Pills
    let meta: Meta

    init(icon: HIcon = .branch, tone: Color, name: String, mono: Bool = true, right: String? = nil, job: GitJob? = nil,
         running: String = String(localized: "wird gelöscht …"), busy: Bool = false, onRetry: (() -> Void)? = nil,
         onDismiss: (() -> Void)? = nil, @ViewBuilder pills: () -> Pills, @ViewBuilder meta: () -> Meta) {
        self.icon = icon
        self.tone = tone
        self.name = name
        self.mono = mono
        self.right = right
        self.job = job
        self.running = running
        self.busy = busy
        self.onRetry = onRetry
        self.onDismiss = onDismiss
        self.pills = pills()
        self.meta = meta()
    }

    private var failed: Bool { job?.failed ?? false }
    private var going: Bool { job?.going ?? false }

    var body: some View {
        HStack(alignment: failed ? .top : .center, spacing: Gap.m) {
            IconView(icon, size: 14)
                .foregroundStyle(tone)
                .frame(width: 26, height: 26)
                .background(tone.opacity(0.15), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                .opacity(going ? 0.55 : 1)
            VStack(alignment: .leading, spacing: 4) {
                InboxChipFlow(spacing: 5) {
                    Text(verbatim: name)
                        .font(mono ? Typo.monoSmall.weight(.medium) : Typo.md.weight(.medium))
                        .foregroundStyle(Theme.fg)
                        .lineLimit(1)
                        .truncationMode(.middle)
                        .opacity(going ? 0.55 : 1)
                    pills
                    if let job { GitJobPill(job: job, running: running) }
                }
                if let job, job.failed {
                    Label {
                        Text(job.error ?? String(localized: "fehlgeschlagen")).font(Typo.monoSmall)
                    } icon: {
                        IconView(.alert, size: 12)
                    }
                    .labelStyle(GapLabelStyle(spacing: 6))
                    .foregroundStyle(Theme.red)
                    .textSelection(.enabled)
                    HStack(spacing: Gap.s) {
                        if let onRetry {
                            Button(action: onRetry) { Label("Erneut versuchen", icon: .refresh) }
                                .buttonStyle(.hollr(.secondary, small: true))
                        }
                        if let onDismiss {
                            Button("Verwerfen", action: onDismiss)
                                .buttonStyle(.hollr(.ghost, small: true))
                        }
                    }
                    .disabled(busy)
                    .padding(.top, 2)
                } else {
                    HStack(spacing: Gap.s) { meta }
                        .font(Typo.sm)
                        .foregroundStyle(Theme.dim)
                        .lineLimit(1)
                    if job?.phase == "running" { WorktreeIndeterminateBar().frame(width: 120) }
                }
            }
            Spacer(minLength: 0)
            if let job, job.going {
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    Text(Worktrees.since(job.startedAt, now: context.date)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                }
                .fixedSize()
            } else if let right, !failed {
                Text(right).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1).fixedSize()
            }
        }
        .padding(.vertical, 2)
        .opacity(busy ? 0.55 : 1)
        .overlay { if busy { Spinner(color: Theme.accent, size: 18) } }
        .accessibilityElement(children: failed ? .contain : .combine)
    }
}

/// A repo above its entries: colour, name, GitHub slug (or folder), what is aufräumbar; tapping folds it.
struct GitRepoHead: View {
    let repo: GitRepo
    let tidy: Int
    let open: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: Gap.s) {
                RoundedRectangle(cornerRadius: 2, style: .continuous)
                    .fill(Theme.identity(repo.name))
                    .frame(width: 3, height: 15)
                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 6) {
                        Text(verbatim: repo.name).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                        Text(verbatim: repo.slug ?? Worktrees.homeless(repo.root)).font(Typo.monoXS).foregroundStyle(Theme.dim)
                            .lineLimit(1).truncationMode(.middle)
                    }
                    meta.font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: Gap.s)
                IconView(open ? .chevronDown : .chevronRight, size: 13).foregroundStyle(Theme.dim)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(open ? .isSelected : [])
    }

    private var meta: Text {
        var t = Text(verbatim: "")
        if tidy > 0 { t = t + Text("\(String(tidy)) aufräumbar").foregroundStyle(Theme.green) + Text(verbatim: " · ") }
        t = t + Text("\(String(repo.remote.count)) Remote-Branches")
        if let o = repo.objects { t = t + Text(verbatim: " · \(Worktrees.bytes(o.size)) .git") }
        return t
    }
}

/// The head of a sub-section (Remote-Branches, Lokal, Stashes, .git, Actions, alte PRs) with its bulk button.
struct GitSubHead<Meta: View, Trailing: View>: View {
    let icon: String
    let title: String
    let meta: Meta
    let trailing: Trailing

    init(icon: String, title: String, @ViewBuilder meta: () -> Meta, @ViewBuilder trailing: () -> Trailing) {
        self.icon = icon
        self.title = title
        self.meta = meta()
        self.trailing = trailing()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 7) {
                Image(systemName: icon).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.dim).frame(width: 13)
                Text(title).font(Typo.note.weight(.semibold)).foregroundStyle(Theme.muted).lineLimit(1)
            }
            meta.font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1).padding(.leading, 20)
            trailing.padding(.top, 4)
        }
        .textCase(nil)
    }
}

/// a small chip-like pill that opens a link (a PR on GitHub)
struct GitLinkPill: View {
    let text: String
    let tint: Color?
    let url: String?
    @Environment(\.openURL) private var openURL

    var body: some View {
        if let url, let link = URL(string: url) {
            Button { openURL(link) } label: { Pill(text: text, tint: tint) }
                .buttonStyle(.plain)
                .accessibilityHint(Text("PR auf GitHub öffnen"))
        } else {
            Pill(text: text, tint: tint)
        }
    }
}

/// The filter chips: Alle · Aufräumbar | Remote-Branches · Lokal · Stashes · .git · Actions · Alte PRs
struct GitFilterChips: View {
    let counts: [GitFilter: Int]
    @Binding var filter: GitFilter

    private static let kinds: [GitFilter] = [.remote, .local, .stash, .git, .actions, .prs]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                chip(.all, String(localized: "Alle"), nil)
                chip(.tidy, String(localized: "Aufräumbar"), counts[.tidy] ?? 0, symbol: "checkmark.circle")
                Rectangle().fill(Theme.borderStrong).frame(width: 1, height: 18).padding(.horizontal, 2)
                ForEach(Self.kinds, id: \.self) { k in chip(k, label(k), counts[k] ?? 0) }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Filter")
    }

    private func label(_ f: GitFilter) -> String {
        switch f {
        case .remote: return String(localized: "Remote-Branches")
        case .local: return String(localized: "Lokal")
        case .stash: return String(localized: "Stashes")
        case .git: return ".git"
        case .actions: return String(localized: "Actions")
        case .prs: return String(localized: "Alte PRs")
        case .all: return String(localized: "Alle")
        case .tidy: return String(localized: "Aufräumbar")
        }
    }

    private func chip(_ value: GitFilter, _ label: String, _ n: Int?, symbol: String? = nil) -> some View {
        let on = filter == value
        return Button {
            withAnimation(.easeOut(duration: 0.12)) { filter = value }
        } label: {
            HStack(spacing: 6) {
                if let symbol { Image(systemName: symbol).font(.system(size: 12, weight: .medium)) }
                Text(verbatim: label).font(Typo.note.weight(.medium)).lineLimit(1)
                if let n {
                    Text(verbatim: "\(n)").font(Typo.monoXS).foregroundStyle(value == .tidy && n > 0 ? Theme.green : Theme.dim)
                }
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

/// The „Hollr ist dort zu alt“ / error card of a machine in „Aufräumen“'s Git and Prozesse tabs.
struct GitProcErrorCard: View {
    let server: Server
    let error: String
    /// the too-old text of this tab
    let tooOldText: String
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
                Text(verbatim: tooOldText + " " + String(localized: "Aktualisiere Hollr auf \(server.label)."))
                    .font(Typo.md).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                Button(action: onUpdate) { Label("Hollr aktualisieren …", systemImage: "arrow.down.circle") }
                    .buttonStyle(.hollr(.primary))
                    .padding(.top, 4)
            } else {
                Text(error).font(Typo.md).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                Button(action: onRetry) { Label("Erneut versuchen", icon: .refresh) }
                    .buttonStyle(.hollr(.secondary))
            }
        }
        .frame(maxWidth: .infinity)
        .cardStyle(padding: EdgeInsets(top: 18, leading: 16, bottom: 18, trailing: 16))
    }
}

extension View {
    /// a row without the card in the Git and Prozesse tabs: page background, no separator
    func gitPlainRow(top: CGFloat, bottom: CGFloat, edge: CGFloat = 0) -> some View {
        listRowInsets(EdgeInsets(top: top, leading: edge, bottom: bottom, trailing: edge))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }

    /// an entry's card: red tint with a bar on the left while its job failed
    func gitRowCard(failed: Bool) -> some View {
        listRowInsets(EdgeInsets(top: 9, leading: 14, bottom: 9, trailing: 14))
            .listRowBackground(WorktreeListRow.background(failed: failed))
    }
}
