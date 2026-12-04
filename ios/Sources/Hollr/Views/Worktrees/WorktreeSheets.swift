import SwiftUI

/// „Worktree entfernen?“ – asks the server first what would be lost (checked live: unsaved files, commits that exist
/// only here). Nothing lost: one button (`git worktree remove`). Losses: they are listed, the button says „Mit Verlust
/// entfernen …“ and a second confirmation names them again – only that one sends `force`. Can't go at all (a space
/// works in it, locked, folder gone): the reason, no button.
struct RemoveWorktreeSheet: View {
    let server: Server
    let worktree: Worktree
    /// removed; the server's note (e.g. a branch that stayed)
    let onRemoved: (String?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var info: WorktreeCheck?
    @State private var error: String?
    @State private var busy = false
    @State private var deleteBranch = false
    @State private var confirmForce = false

    private var lossy: Bool { info?.lossy ?? false }
    private var size: Double? { info?.size ?? worktree.size }
    private var heavyDirs: [HeavyDir] { info?.heavy ?? worktree.heavy ?? [] }

    var body: some View {
        DialogScaffold(icon: .trash, tone: .danger, title: String(localized: "Worktree entfernen?"),
                       onClose: busy ? nil : { dismiss() }) {
            Text(verbatim: [worktree.branch ?? worktree.folderName, worktree.repoName].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(Typo.monoSmall)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .truncationMode(.middle)
                .padding(.top, -10)
            content
            if let error {
                Text(error).font(Typo.sm).foregroundStyle(Theme.red)
            }
        } footer: {
            footer
        }
        .dialogSheet()
        .interactiveDismissDisabled(busy)
        .task { await check() }
        .alert("Arbeit endgültig verwerfen?", isPresented: $confirmForce) {
            Button("Endgültig entfernen", role: .destructive) { Task { await remove(force: true) } }
            Button("Abbrechen", role: .cancel) {}
        } message: {
            Text(lossSummary)
        }
    }

    @ViewBuilder private var content: some View {
        if let info {
            if let blocked = info.blocked {
                Label(blocked, icon: .alert).font(Typo.md).foregroundStyle(Theme.orange)
            } else if info.lossy {
                Text("Hier liegt Arbeit, die es nirgends sonst gibt. Nach dem Entfernen ist sie weg – git kann sie nicht zurückholen.")
                    .foregroundStyle(Theme.muted)
                if info.dirty > 0 { filesBox(info) }
                if info.unpushed > 0 { commitsBox(info) }
            } else {
                Text("Nichts geht verloren: keine ungespeicherten Dateien, jeder Commit ist gepusht oder gemergt.")
                    .foregroundStyle(Theme.muted)
            }
            if info.blocked == nil {
                if let size, size > 0 { freed(size) }
                if info.branchDeletable, let branch = info.branch {
                    Toggle(isOn: $deleteBranch) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text("Branch \(branch) auch löschen").font(Typo.md)
                            if info.unpushed == 1 {
                                Text("Der Branch hat 1 Commit, der nur hier ist").font(Typo.sm).foregroundStyle(Theme.dim)
                            } else if info.unpushed > 1 {
                                Text("Der Branch hat \(info.unpushed) Commits, die nur hier sind").font(Typo.sm).foregroundStyle(Theme.dim)
                            }
                        }
                    }
                    .padding(.vertical, 10).padding(.horizontal, 14)
                    .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
                    .disabled(busy)
                }
            }
        } else if error == nil {
            SkeletonBar(height: 64).shimmer()
        }
    }

    @ViewBuilder private var footer: some View {
        VStack(spacing: Gap.s) {
            if let info, info.blocked == nil {
                Button {
                    if lossy { confirmForce = true } else { Task { await remove(force: false) } }
                } label: {
                    if busy {
                        Spinner(color: .white, size: 16)
                    } else {
                        Label(lossy ? String(localized: "Mit Verlust entfernen …") : String(localized: "Entfernen"), icon: .trash)
                    }
                }
                .buttonStyle(WorktreeSolidButtonStyle(color: Theme.red))
                .disabled(busy)
            }
            Button(info?.blocked == nil ? String(localized: "Abbrechen") : String(localized: "Schließen")) { dismiss() }
                .buttonStyle(.hollr(.secondary, fullWidth: true))
                .disabled(busy)
            Text(verbatim: lossy ? "git worktree remove --force" : "git worktree remove")
                .font(Typo.monoXS)
                .foregroundStyle(Theme.dim)
        }
        .frame(maxWidth: .infinity)
    }

    private func lossBox<Rows: View>(_ title: String, @ViewBuilder rows: () -> Rows) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(title, icon: .alert).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.orange)
            rows()
        }
        .padding(.vertical, 11).padding(.horizontal, 13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.orange.opacity(0.09), in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.row, style: .continuous).strokeBorder(Theme.orange.opacity(0.3), lineWidth: 1))
    }

    private func filesBox(_ info: WorktreeCheck) -> some View {
        lossBox(info.dirty == 1 ? String(localized: "1 ungespeicherte Datei") : String(localized: "\(info.dirty) ungespeicherte Dateien")) {
            ForEach(info.files, id: \.self) { line in
                let parts = line.split(separator: " ", maxSplits: 1).map(String.init)
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(verbatim: parts.first ?? "").foregroundStyle(Theme.orange).frame(width: 18, alignment: .leading)
                    Text(verbatim: parts.count > 1 ? parts[1] : "").foregroundStyle(Theme.fg).lineLimit(1).truncationMode(.middle)
                }
                .font(Typo.monoSmall)
            }
            if info.dirty > info.files.count {
                Text("+ \(info.dirty - info.files.count) weitere").font(Typo.sm).foregroundStyle(Theme.muted)
            }
        }
    }

    private func commitsBox(_ info: WorktreeCheck) -> some View {
        lossBox(info.unpushed == 1 ? String(localized: "1 Commit nicht gepusht") : String(localized: "\(info.unpushed) Commits nicht gepusht")) {
            ForEach(info.commits, id: \.self) { c in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(verbatim: c.hash).font(Typo.monoSmall).foregroundStyle(Theme.dim)
                    Text(verbatim: c.subject).font(Typo.note).foregroundStyle(Theme.fg).lineLimit(1)
                }
            }
            if info.unpushed > info.commits.count {
                Text("+ \(info.unpushed - info.commits.count) weitere").font(Typo.sm).foregroundStyle(Theme.muted)
            }
        }
    }

    private func freed(_ size: Double) -> some View {
        let heavy = heavyDirs.reduce(0) { $0 + $1.size }
        return HStack(spacing: Gap.s) {
            Image(systemName: "internaldrive").foregroundStyle(Theme.muted)
            (Text("Wird frei:") + Text(verbatim: " ") + Text(Worktrees.bytes(size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                .foregroundStyle(Theme.muted)
            if heavy > 0, let name = heavyDirs.first?.name {
                Text("· davon \(name) \(Worktrees.bytes(heavy))").foregroundStyle(Theme.dim).lineLimit(1)
            }
        }
        .font(Typo.note)
    }

    /// what the second confirmation names
    private var lossSummary: String {
        guard let info else { return "" }
        let files = info.dirty == 1 ? String(localized: "1 ungespeicherte Datei") : String(localized: "\(info.dirty) ungespeicherte Dateien")
        let commits = info.unpushed == 1 ? String(localized: "1 Commit") : String(localized: "\(info.unpushed) Commits")
        let what = info.dirty > 0 && info.unpushed > 0 ? String(localized: "\(files) und \(commits)")
            : info.dirty > 0 ? files : commits
        return String(localized: "\(what), die es nur hier gibt, gehen verloren. git kann sie nicht zurückholen.")
    }

    private func check() async {
        do {
            let r = try await HollrClient.checkWorktree(server, path: worktree.path)
            info = r
            // a branch whose commits are elsewhere goes with it by default; one with own commits only when ticked
            let done = worktree.merged || (worktree.pr.map { $0.state != "open" } ?? false)
            deleteBranch = r.branchDeletable && r.unpushed == 0 && done
        } catch {
            self.error = WorktreesStore.message(error)
        }
    }

    /// `force` only from the second confirmation (`confirmForce`), never otherwise
    private func remove(force: Bool) async {
        guard let info, info.blocked == nil else { return }
        busy = true
        error = nil
        do {
            let r = try await HollrClient.removeWorktree(server, path: worktree.path,
                                                         deleteBranch: deleteBranch && info.branchDeletable, force: force && info.lossy)
            onRemoved(r.note)
            busy = false
            dismiss()
        } catch {
            self.error = WorktreesStore.message(error)
            busy = false
        }
    }
}

/// One worktree of „Aufräumbare entfernen“; `machine` under „Alle“.
struct BulkRemoveItem: Identifiable {
    let server: Server
    let machine: String?
    let worktree: Worktree

    var id: String { WorktreesStore.key(server, worktree.path) }
}

/// „Aufräumbare entfernen“: one confirmation that lists every worktree it would remove (why each is aufräumbar, its size,
/// the machine under „Alle“). Then one by one: `git worktree remove` – the server checks each again and refuses one that
/// got work meanwhile (never forced here) – and `git worktree prune` once per repo for folders already gone.
struct BulkRemoveSheet: View {
    let items: [BulkRemoveItem]
    @Environment(\.dismiss) private var dismiss
    @State private var deleteBranches = true
    @State private var running = false
    @State private var finished = false
    @State private var status: [String: Status] = [:]

    enum Status: Equatable {
        case busy, ok
        case failed(String)
    }

    private var total: Double { items.reduce(0) { $0 + ($1.worktree.missing ? 0 : ($1.worktree.size ?? 0)) } }
    private var failed: Int { status.values.filter { if case .failed = $0 { return true } else { return false } }.count }

    var body: some View {
        DialogScaffold(icon: .trash, title: items.count == 1 ? String(localized: "1 aufräumbaren Worktree entfernen?")
                                                             : String(localized: "\(items.count) aufräumbare Worktrees entfernen?"),
                       onClose: running ? nil : { dismiss() }) {
            Text("Alle sind gemergt oder ihr PR ist geschlossen, nichts ist ungespeichert oder ungepusht, keiner ist in einem Space offen. Hollr prüft das vor jedem einzelnen noch einmal.")
                .foregroundStyle(Theme.muted)
            Rows {
                ForEach(items) { item in line(item) }
            }
            HStack(spacing: Gap.s) {
                Image(systemName: "internaldrive").foregroundStyle(Theme.muted)
                (Text("Wird frei:") + Text(verbatim: " ") + Text(Worktrees.bytes(total)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                    .foregroundStyle(Theme.muted)
            }
            .font(Typo.note)
            Toggle(isOn: $deleteBranches) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Branches mitlöschen").font(Typo.md)
                    Text("Ihre Commits sind gepusht oder gemergt").font(Typo.sm).foregroundStyle(Theme.dim)
                }
            }
            .padding(.vertical, 10).padding(.horizontal, 14)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
            .disabled(running || finished)
        } footer: {
            VStack(spacing: Gap.s) {
                if finished {
                    Text(failed > 0 ? String(localized: "\(failed) blieben stehen") : String(localized: "Fertig"))
                        .font(Typo.note)
                        .foregroundStyle(failed > 0 ? Theme.red : Theme.green)
                    Button("Schließen") { dismiss() }
                        .buttonStyle(.hollr(.primary, fullWidth: true))
                } else {
                    Button { Task { await run() } } label: {
                        if running {
                            Spinner(color: Theme.onAccent, size: 16)
                        } else {
                            Label(String(localized: "\(items.count) entfernen"), icon: .trash)
                        }
                    }
                    .buttonStyle(.hollr(.primary, fullWidth: true))
                    .disabled(running || items.isEmpty)
                    Button("Abbrechen") { dismiss() }
                        .buttonStyle(.hollr(.secondary, fullWidth: true))
                        .disabled(running)
                }
                Text(verbatim: "git worktree remove · git worktree prune").font(Typo.monoXS).foregroundStyle(Theme.dim)
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
        .interactiveDismissDisabled(running)
    }

    private func line(_ item: BulkRemoveItem) -> some View {
        let w = item.worktree
        let state = status[item.id]
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 10) {
                Group {
                    switch state {
                    case .busy?: Spinner(color: Theme.accent, size: 13)
                    case .failed?: IconView(.x, size: 13).foregroundStyle(Theme.red)
                    default: IconView(.check, size: 13).foregroundStyle(Theme.green)
                    }
                }
                .frame(width: 16)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: w.branch ?? w.folderName).font(Typo.monoSmall).foregroundStyle(Theme.fg)
                        .lineLimit(1).truncationMode(.middle)
                    Text(verbatim: [item.machine, w.repoName, why(w)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
                }
                Spacer(minLength: Gap.s)
                Text(verbatim: w.missing ? "—" : w.size.map(Worktrees.bytes) ?? "…")
                    .font(Typo.monoSmall.weight(.semibold))
                    .foregroundStyle(Theme.fg)
            }
            if case let .failed(message)? = state {
                Text(message).font(Typo.xs).foregroundStyle(Theme.red).padding(.leading, 26)
            }
        }
        .padding(.vertical, 7).padding(.horizontal, Gap.m)
    }

    private func why(_ w: Worktree) -> String {
        if w.missing { return String(localized: "Ordner fehlt – nur git-Eintrag") }
        if w.pr?.state == "closed" { return String(localized: "PR geschlossen") }
        return String(localized: "gemergt")
    }

    private func run() async {
        running = true
        var pruned = Set<String>()
        for item in items {
            status[item.id] = .busy
            do {
                if item.worktree.missing {
                    // one prune forgets every gone folder of the repo
                    let repo = WorktreesStore.key(item.server, item.worktree.repo)
                    if !pruned.contains(repo) { try await HollrClient.pruneWorktrees(item.server, repo: item.worktree.repo) }
                    pruned.insert(repo)
                } else {
                    _ = try await HollrClient.removeWorktree(item.server, path: item.worktree.path,
                                                             deleteBranch: deleteBranches && item.worktree.branch != nil, force: false)
                }
                status[item.id] = .ok
            } catch {
                status[item.id] = .failed(WorktreesStore.message(error))
            }
        }
        running = false
        finished = true
        if failed == 0 { dismiss() }
    }
}
