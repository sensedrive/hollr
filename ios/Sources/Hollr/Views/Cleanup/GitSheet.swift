import SwiftUI

/// What a confirmation asks about, on which machine and repo.
struct GitAskRequest: Identifiable {
    let id = UUID()
    let server: Server
    let repo: GitRepo
    let ask: GitAsk
    /// the machine, when the tab shows several
    let machine: String?
}

/// The one confirmation of every delete in the Git tab (desktop GitDialog.svelte): what goes (a list, the first few),
/// why that is safe, the command. What is not aufräumbar needs a second, loud step: a remote branch whose work isn't in
/// main („Trotzdem löschen“, sent with `force`), local branches whose commits main doesn't have (`git branch -D`). A
/// stash shows what dropping it throws away (`git stash show --stat`). On yes the sheet closes at once; the server runs
/// it in the background and the rows say how far it got.
struct GitConfirmSheet: View {
    let request: GitAskRequest
    let onRun: (GitRun) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var step = 1
    @State private var stat: String?
    @State private var statError: String?

    private static let limit = 8
    private var repo: GitRepo { request.repo }

    var body: some View {
        DialogScaffold(icon: icon, tone: tone, title: title, onClose: { dismiss() }) {
            Text(verbatim: [repo.name, repo.slug, request.machine].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                .font(Typo.monoSmall)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .truncationMode(.middle)
                .padding(.top, -10)
            content
        } footer: {
            VStack(spacing: Gap.s) {
                buttons
                Button("Abbrechen") { dismiss() }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                Text(verbatim: command).font(Typo.monoXS).foregroundStyle(Theme.dim).lineLimit(1).truncationMode(.middle)
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
        .task {
            guard case let .stash(s) = request.ask else { return }
            do { stat = try await HollrClient.stashStat(request.server, repo: repo.root, sha: s.sha) } catch {
                statError = WorktreesStore.message(error)
            }
        }
    }

    // MARK: head

    private var icon: HIcon {
        switch request.ask {
        case .stash: return .list
        case .gc: return .server
        default: return .trash
        }
    }

    private var tone: Tone {
        if case .gc = request.ask { return .accent }
        return .danger
    }

    private var unmerged: [GitLocalBranch] {
        if case let .local(list) = request.ask { return list.filter { !$0.merged } }
        return []
    }

    private var merged: [GitLocalBranch] {
        if case let .local(list) = request.ask { return list.filter(\.merged) }
        return []
    }

    private var title: String {
        switch request.ask {
        case let .remote(list):
            if step == 2 { return String(localized: "\(list.first?.name ?? "") trotzdem löschen?") }
            return list.count == 1 ? String(localized: "\(list.first?.name ?? "") auf GitHub löschen?")
                                   : String(localized: "\(String(list.count)) Remote-Branches auf GitHub löschen?")
        case let .local(list):
            if step == 2 { return String(localized: "\(String(unmerged.count)) nicht in main – mit „git branch -D“ löschen?") }
            return list.count == 1 ? String(localized: "Lokalen Branch \(list.first?.name ?? "") löschen?")
                                   : String(localized: "\(String(list.count)) lokale Branches löschen?")
        case .stash: return String(localized: "Stash verwerfen?")
        case .gc: return String(localized: ".git von \(repo.name) komprimieren?")
        case let .artifacts(items): return String(localized: "\(String(items.count)) Actions-Artifacts löschen?")
        case let .caches(items): return String(localized: "\(String(items.count)) Actions-Caches löschen?")
        }
    }

    private var command: String {
        switch request.ask {
        case let .remote(list):
            return "git push origin --delete " + (list.count == 1 ? list.first?.name ?? "" : "…")
        case .local: return step == 2 ? "git branch -D …" : "git branch -d …"
        case let .stash(s): return "git stash drop \(s.ref)"
        case .gc: return "git maintenance run --task=gc"
        case .artifacts: return "gh api -X DELETE …/actions/artifacts/…"
        case .caches: return "gh api -X DELETE …/actions/caches/…"
        }
    }

    // MARK: body

    @ViewBuilder private var content: some View {
        switch request.ask {
        case let .remote(list):
            if step == 2, let b = list.first {
                remoteForce(b)
            } else {
                remoteList(list)
            }
        case let .local(list):
            if step == 2 { localForce } else { localList(list) }
        case let .stash(s):
            stashBody(s)
        case .gc:
            Text("git packt die losen Objekte und wirft weg, was kein Branch, kein Tag und kein Reflog mehr braucht und älter als zwei Wochen ist. Arbeit geht dabei nicht verloren.")
                .foregroundStyle(Theme.muted)
            if let o = repo.objects {
                (Text("Jetzt") + Text(verbatim: " ") + Text(Worktrees.bytes(o.size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
                    + Text(verbatim: " · ")
                    + Text("\(String(o.packs)) Packs, \(String(o.loose)) lose Objekte").foregroundStyle(Theme.dim))
                    .font(Typo.note).foregroundStyle(Theme.muted)
            }
        case let .artifacts(items):
            Text("Downloads aus CI-Läufen, älter als 7 Tage oder von Branches, deren Arbeit erledigt ist. Die Läufe selbst und ihre Logs bleiben.")
                .foregroundStyle(Theme.muted)
            groupList(GitClean.itemGroups(names: items.map(\.name), sizes: items.map(\.size)))
            freed(items.reduce(0) { $0 + $1.size })
        case let .caches(items):
            Text("Caches von PRs, die nicht mehr offen sind, oder seit Tagen unbenutzt. Der nächste Lauf baut sie bei Bedarf neu.")
                .foregroundStyle(Theme.muted)
            groupList(GitClean.itemGroups(names: items.map { String(localized: "Cache von \(GitClean.refName($0.ref))") },
                                          sizes: items.map(\.size)))
            freed(items.reduce(0) { $0 + $1.size })
        }
    }

    @ViewBuilder private func remoteList(_ list: [GitRemoteBranch]) -> some View {
        if let b = list.first, list.contains(where: { !$0.tidy }) {
            Text("Dieser Branch ist nicht aufräumbar: \(GitClean.reasonText(b)). Auf GitHub löschen geht nur mit einer zweiten Bestätigung.")
                .foregroundStyle(Theme.muted)
        } else {
            Text("Ihre Arbeit ist in main: der PR ist gemergt oder geschlossen, oder main enthält sie schon. Keiner hat einen offenen PR, keiner ist hier ausgecheckt, alle sind älter als ein Tag. Hollr prüft vor jedem noch einmal, ob er auf GitHub noch so aussieht.")
                .foregroundStyle(Theme.muted)
        }
        listBox(list.prefix(Self.limit).map { b in
            (ok: b.tidy, name: b.name, why: b.tidy ? GitClean.tidyWhy(b) : GitClean.reasonText(b))
        }, more: list.count - Self.limit)
        let keep = list.count > 1 ? GitClean.keepCounts(repo.remote.filter { !$0.tidy }) : []
        if !keep.isEmpty {
            let stays = keep.map { GitClean.keepText($0.reason, $0.count) }.joined(separator: ", ")
            Label {
                Text("Bleiben: \(stays).")
                    + Text(verbatim: " ")
                    + Text("Ein gelöschter PR-Branch lässt sich auf der PR-Seite wiederherstellen.")
            } icon: {
                IconView(.info, size: 14)
            }
            .labelStyle(GapLabelStyle(spacing: 8))
            .font(Typo.note)
            .foregroundStyle(Theme.muted)
        }
    }

    @ViewBuilder private func remoteForce(_ b: GitRemoteBranch) -> some View {
        loudBox(GitClean.reasonText(b), forceText(b))
        Text("Letzter Commit \(RelativeTime.string(b.date)) von \(b.author): \(b.subject)")
            .font(Typo.note).foregroundStyle(Theme.muted)
    }

    /// what deleting a branch that isn't aufräumbar means
    private func forceText(_ b: GitRemoteBranch) -> String {
        if GitClean.keepReason(b) == .open {
            let n = GitClean.prNumber(b.why)
            return String(localized: "GitHub schließt damit den offenen PR #\(n).")
        }
        if let pr = b.pr {
            return String(localized: "Auf GitHub ist er danach weg; die PR-Seite #\(String(pr.n)) kann ihn wiederherstellen.")
        }
        return String(localized: "Diese Commits gibt es dann womöglich nirgends mehr: kein PR, über den sich der Branch wiederherstellen ließe.")
    }

    @ViewBuilder private func localList(_ list: [GitLocalBranch]) -> some View {
        Text("Nur der Branch hier auf diesem Rechner geht; GitHub und die Worktrees bleiben unberührt.")
            .foregroundStyle(Theme.muted)
        listBox(list.prefix(Self.limit).map { b in
            (ok: b.merged, name: b.name,
             why: b.merged ? String(localized: "in main enthalten")
                 : b.gone ? String(localized: "Upstream weg, nicht in main") : String(localized: "nicht gemergt"))
        }, more: list.count - Self.limit)
    }

    @ViewBuilder private var localForce: some View {
        loudBox(String(localized: "Ihre Commits sind nicht in main"),
                String(localized: "Meist ein Squash-Merge: der PR ist gemergt, seine Commits aber unter anderem Namen. Ohne Upstream gibt es sie danach nur noch im PR auf GitHub."))
        listBox(unmerged.prefix(Self.limit).map { b in
            (ok: false, name: b.name, why: b.gone ? String(localized: "Upstream weg") : String(localized: "nicht gemergt"))
        }, more: unmerged.count - Self.limit)
    }

    @ViewBuilder private func stashBody(_ s: GitStash) -> some View {
        Text(verbatim: [s.ref, "„\(s.message)“", s.branch, RelativeTime.string(s.date)].compactMap { $0 }.joined(separator: " · "))
            .font(Typo.note).foregroundStyle(Theme.muted)
        Text("Diese Änderungen liegen nur im Stash:").font(Typo.note).foregroundStyle(Theme.muted)
        Group {
            if let stat {
                Text(verbatim: stat.isEmpty ? String(localized: "(leer)") : stat)
            } else if let statError {
                Text(verbatim: statError)
            } else {
                Text("lädt …")
            }
        }
        .font(Typo.monoSmall)
        .foregroundStyle(Theme.fg)
        .textSelection(.enabled)
        .padding(.vertical, 10).padding(.horizontal, Gap.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }

    // MARK: pieces

    private func listBox(_ lines: [(ok: Bool, name: String, why: String)], more: Int) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(lines.enumerated()), id: \.offset) { i, line in
                HStack(spacing: 10) {
                    IconView(line.ok ? .check : .alert, size: 13).foregroundStyle(line.ok ? Theme.green : Theme.orange).frame(width: 16)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(verbatim: line.name).font(Typo.monoSmall).foregroundStyle(Theme.fg).lineLimit(1).truncationMode(.middle)
                        Text(verbatim: line.why).font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .padding(.vertical, 6)
                .overlay(alignment: .top) { if i > 0 { Rectangle().fill(Theme.border).frame(height: 1) } }
            }
            if more > 0 {
                Text("+ \(String(more)) weitere").font(Typo.sm).foregroundStyle(Theme.muted).padding(.vertical, 6)
            }
        }
        .padding(.horizontal, Gap.m).padding(.vertical, 4)
        .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }

    private func groupList(_ groups: [(name: String, count: Int, size: Double)]) -> some View {
        listBox(groups.prefix(Self.limit).map { g in
            (ok: true, name: g.name, why: "\(g.count) × · \(Worktrees.bytes(g.size))")
        }, more: groups.count - Self.limit)
    }

    private func loudBox(_ head: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(head, icon: .alert).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.red)
            Text(text).font(Typo.note).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 12).padding(.horizontal, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.red.opacity(0.1), in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.row, style: .continuous).strokeBorder(Theme.red.opacity(0.38), lineWidth: 1))
    }

    private func freed(_ bytes: Double) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: Gap.s) {
                IconView(.cpu, size: 14).foregroundStyle(Theme.muted)
                (Text("Wird frei:") + Text(verbatim: " ") + Text(Worktrees.bytes(bytes)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                    .foregroundStyle(Theme.muted)
            }
            Text("vom Speicherkontingent auf GitHub · läuft im Hintergrund").font(Typo.sm).foregroundStyle(Theme.dim).padding(.leading, 22)
        }
        .font(Typo.note)
    }

    // MARK: buttons

    @ViewBuilder private var buttons: some View {
        switch request.ask {
        case let .remote(list):
            if step == 2 {
                danger(String(localized: "Trotzdem löschen")) { run(GitRun(kind: .remote, names: list.map(\.name), force: true)) }
            } else if list.contains(where: { !$0.tidy }) {
                Button("Weiter …") { step = 2 }.buttonStyle(.hollr(.secondary, fullWidth: true))
            } else {
                danger(list.count == 1 ? String(localized: "Auf GitHub löschen") : String(localized: "\(String(list.count)) löschen")) {
                    run(GitRun(kind: .remote, names: list.map(\.name)))
                }
            }
        case let .local(list):
            if step == 2 {
                if !merged.isEmpty {
                    Button(String(localized: "Nur gemergte (\(String(merged.count)))")) {
                        run(GitRun(kind: .local, names: merged.map(\.name)))
                    }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                }
                danger(merged.isEmpty ? String(localized: "Mit -D löschen") : String(localized: "Alle mit -D")) {
                    run(GitRun(kind: .local, names: list.map(\.name), force: true))
                }
            } else if !unmerged.isEmpty {
                Button("Weiter …") { step = 2 }.buttonStyle(.hollr(.secondary, fullWidth: true))
            } else {
                danger(String(localized: "Löschen")) { run(GitRun(kind: .local, names: list.map(\.name))) }
            }
        case let .stash(s):
            danger(String(localized: "Verwerfen")) { run(GitRun(kind: .stash, name: s.sha)) }
        case .gc:
            Button { run(GitRun(kind: .gc)) } label: { Label("Komprimieren", icon: .server) }
                .buttonStyle(.hollr(.primary, fullWidth: true))
        case let .artifacts(items):
            danger(String(localized: "\(String(items.count)) löschen")) { run(GitRun(kind: .artifacts, ids: items.map(\.id))) }
        case let .caches(items):
            danger(String(localized: "\(String(items.count)) löschen")) { run(GitRun(kind: .caches, ids: items.map(\.id))) }
        }
    }

    private func danger(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Label(label, icon: .trash) }
            .buttonStyle(WorktreeSolidButtonStyle(color: Theme.red))
    }

    private func run(_ r: GitRun) {
        onRun(r)
        dismiss()
    }
}
