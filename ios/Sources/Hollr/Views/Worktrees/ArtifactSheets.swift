import SwiftUI

// „Build-Ordner …“ of a main checkout or worktree and „Build-Ordner ruhiger Worktrees …“ (design
// next-cleanup-iphone-2; desktop ArtifactsDialog.svelte, QuietDialog.svelte), and how their removal shows on a row.

/// „Build-Ordner werden entfernt …“ / „Build-Ordner warten …“ / „Build-Ordner: fehlgeschlagen“
struct ArtifactJobPill: View {
    let job: ArtifactJob

    var body: some View {
        switch job.phase {
        case "running":
            HStack(spacing: 5) {
                Spinner(color: Theme.work, size: 10)
                Text("Build-Ordner werden entfernt …").font(Typo.xs.weight(.semibold)).lineLimit(1)
            }
            .foregroundStyle(Theme.work)
            .padding(.horizontal, 8)
            .frame(height: Metric.pill)
            .background(Theme.work.opacity(0.14), in: Capsule())
        case "queued":
            HStack(spacing: 4) {
                Image(systemName: "clock").font(.system(size: 10, weight: .medium))
                Text("Build-Ordner warten …").font(Typo.xs.weight(.semibold)).lineLimit(1)
            }
            .foregroundStyle(Theme.muted)
            .padding(.horizontal, 8)
            .frame(height: Metric.pill)
            .background(Theme.washSoft, in: Capsule())
            .overlay(Capsule().strokeBorder(Theme.border, lineWidth: 1))
        default:
            Pill(text: String(localized: "Build-Ordner: fehlgeschlagen"), tint: Theme.red)
        }
    }
}

/// A failed build-folder removal on its row: the output in red, „Erneut versuchen“ and „Verwerfen“.
struct ArtifactFailure: View {
    let job: ArtifactJob
    var busy = false
    let onRetry: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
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
        }
    }
}

/// „Build-Ordner von … entfernen?“ – the recreatable folders the scan measured, as the server checks them right now:
/// each with its kind (dependencies: back with the next install, a download; build output: back with the next build),
/// its size and why it may go (git ignores it, its manifest lies beside it). A folder changed in the last 24 h starts
/// unticked; ticking it makes the button „Trotzdem entfernen“ (the second confirmation, sent with `force`). A process
/// that may build or install there blocks everything; open shells and agent CLIs are only named. Confirming closes it
/// at once: the server removes them in the background and the row says so.
struct ArtifactsSheet: View {
    let server: Server
    /// the checkout: a worktree's path or a main checkout
    let root: String
    /// the repo's name (main checkout) or the worktree's branch
    let title: String
    let onConfirm: (_ dirs: [String], _ force: Bool) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var check: ArtifactsCheck?
    @State private var error: String?
    @State private var picked: Set<String> = []

    private var selection: ArtifactSelection { Artifacts.selection(check?.folders ?? [], picked: picked) }

    var body: some View {
        DialogScaffold(icon: .folder, title: String(localized: "Build-Ordner von \(title) entfernen?"), onClose: { dismiss() }) {
            Text(verbatim: Worktrees.homeless(root) + (check.map { " · " + ($0.kind == "main" ? String(localized: "Hauptordner") : String(localized: "Worktree")) } ?? ""))
                .font(Typo.monoSmall)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .truncationMode(.middle)
                .padding(.top, -10)
            content
        } footer: {
            footer
        }
        .dialogSheet()
        .task { await load() }
    }

    @ViewBuilder private var content: some View {
        if let error {
            box(Theme.red) { Text(error) }
        } else if let check {
            if let blocked = check.blocked {
                box(Theme.red) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(blocked).fontWeight(.semibold)
                        Text(verbatim: check.procs.map { $0.count > 1 ? "\($0.name) ×\($0.count)" : $0.name }.joined(separator: " · "))
                            .font(Typo.monoSmall).foregroundStyle(Theme.fg)
                        Text("Hollr löscht nichts, worin gerade gebaut oder installiert werden könnte. Beenden geht unter „Prozesse“.")
                            .font(Typo.sm).foregroundStyle(Theme.muted)
                    }
                }
            } else {
                Text("Nur Ordner, die git ignoriert und die ihr Projekt neu erzeugt. Abhängigkeiten kommen mit dem nächsten Install wieder (Download), Build-Ausgabe mit dem nächsten Build.")
                    .foregroundStyle(Theme.muted)
            }
            if let open = check.open {
                Label { Text("Offen: \(open) – stört nicht, sie bauen nichts in diesen Ordnern.") } icon: { IconView(.info, size: 13) }
                    .labelStyle(GapLabelStyle(spacing: 6))
                    .font(Typo.sm)
                    .foregroundStyle(Theme.muted)
            }
            if check.folders.isEmpty {
                Text("Keine Build-Ordner gemessen – neu prüfen.").font(Typo.note).foregroundStyle(Theme.muted)
            } else {
                Rows {
                    ForEach(check.folders) { f in folderRow(f, blocked: check.blocked != nil) }
                }
                .opacity(check.blocked != nil ? 0.6 : 1)
            }
            if selection.force {
                box(Theme.orange) {
                    Text("Darunter sind Ordner, die sich in den letzten 24 Stunden geändert haben. Läuft gerade ein Install oder Build, bricht er ab.")
                }
            }
            freed
        } else {
            SkeletonBar(height: 120).shimmer()
        }
    }

    private func folderRow(_ f: ArtifactFolder, blocked: Bool) -> some View {
        let on = picked.contains(f.path)
        return Button {
            if on { picked.remove(f.path) } else { picked.insert(f.path) }
        } label: {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: on && !f.hard ? "checkmark.square.fill" : "square")
                    .font(.system(size: 18))
                    .foregroundStyle(on && !f.hard ? Theme.accent : Theme.dim)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 7) {
                        Text(verbatim: f.path).font(Typo.monoSmall.weight(.medium))
                            .foregroundStyle(f.hard ? Theme.dim : Theme.fg)
                            .lineLimit(1).truncationMode(.middle)
                        Pill(text: f.kind == .deps ? String(localized: "Abhängigkeiten") : String(localized: "Build-Ausgabe"),
                             tint: f.kind == .deps ? Theme.orange : Theme.blue)
                    }
                    Text(f.kind == .deps ? String(localized: "kommt mit \(f.back) wieder – Download")
                                         : String(localized: "kommt mit \(f.back) wieder"))
                        .font(Typo.sm).foregroundStyle(Theme.dim)
                    InboxChipFlow(spacing: 4) {
                        if f.ignored { okMark(String(localized: "git-ignoriert")) }
                        if let manifest = f.manifest { okMark(String(localized: "\(manifest) daneben")) }
                    }
                    if f.soft {
                        Label { Text("geändert \(RelativeTime.string(f.changedAt)) – läuft gerade ein Install oder Build?") } icon: {
                            Image(systemName: "clock")
                        }
                        .labelStyle(GapLabelStyle(spacing: 4))
                        .font(Typo.sm).foregroundStyle(Theme.orange)
                    } else if let refusal = f.refusal {
                        Text(refusal).font(Typo.sm).foregroundStyle(Theme.red)
                    }
                }
                Spacer(minLength: Gap.s)
                Text(Worktrees.bytes(f.size)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg)
            }
            .padding(.vertical, 9).padding(.horizontal, Gap.m)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(f.hard || blocked)
        .accessibilityAddTraits(on && !f.hard ? .isSelected : [])
    }

    private func okMark(_ text: String) -> some View {
        HStack(spacing: 3) {
            IconView(.check, size: 10).foregroundStyle(Theme.green)
            Text(text).font(Typo.sm).foregroundStyle(Theme.dim)
        }
        .padding(.trailing, 6)
    }

    private var freed: some View {
        let s = selection
        var rest: [String] = []
        if !s.chosen.isEmpty {
            rest.append(String(localized: "\(String(s.chosen.count)) Ordner"))
            if s.deps > 0 { rest.append(String(localized: "davon Abhängigkeiten \(Worktrees.bytes(s.deps)) (Download)")) }
            rest.append(String(localized: "danach misst Hollr neu"))
        }
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: Gap.s) {
                Image(systemName: "internaldrive").foregroundStyle(Theme.muted)
                (Text("Wird frei:") + Text(verbatim: " ") + Text(Worktrees.bytes(s.size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                    .foregroundStyle(Theme.muted)
            }
            if !rest.isEmpty {
                Text(verbatim: rest.joined(separator: " · ")).font(Typo.sm).foregroundStyle(Theme.dim).padding(.leading, 26)
            }
        }
        .font(Typo.note)
    }

    @ViewBuilder private var footer: some View {
        let s = selection
        VStack(spacing: Gap.s) {
            Group {
                if s.force {
                    Button { confirm() } label: { Label("Trotzdem entfernen", icon: .trash) }
                        .buttonStyle(WorktreeSolidButtonStyle(color: Theme.red))
                } else {
                    Button { confirm() } label: {
                        Label(s.chosen.count == 1 ? String(localized: "1 Ordner entfernen")
                                                  : String(localized: "\(String(s.chosen.count)) Ordner entfernen"), icon: .trash)
                    }
                    .buttonStyle(.hollr(.primary, fullWidth: true))
                }
            }
            .disabled(check == nil || check?.blocked != nil || s.chosen.isEmpty)
            Button("Abbrechen") { dismiss() }
                .buttonStyle(.hollr(.secondary, fullWidth: true))
            Text("endgültig gelöscht, nicht im Papierkorb").font(Typo.xs).foregroundStyle(Theme.dim)
        }
        .frame(maxWidth: .infinity)
    }

    private func box<Inner: View>(_ color: Color, @ViewBuilder inner: () -> Inner) -> some View {
        HStack(alignment: .top, spacing: Gap.s) {
            IconView(.alert, size: 14).padding(.top, 2)
            inner()
            Spacer(minLength: 0)
        }
        .font(Typo.note)
        .foregroundStyle(color)
        .padding(.vertical, 10).padding(.horizontal, Gap.m)
        .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.row, style: .continuous).strokeBorder(color.opacity(0.3), lineWidth: 1))
    }

    private func load() async {
        do {
            let r = try await HollrClient.checkArtifacts(server, root: root)
            check = r
            picked = Artifacts.initialPick(r.folders)
        } catch {
            self.error = WorktreesStore.message(error)
        }
    }

    private func confirm() {
        let s = selection
        guard check?.blocked == nil, !s.chosen.isEmpty else { return }
        onConfirm(s.chosen, s.force)
        dismiss()
    }
}

/// „Build-Ordner von N ruhigen Worktrees entfernen?“: one confirmation for the worktrees untouched for 14 days, in no
/// space and not aufräumbar – their node_modules & Co. go, the worktrees stay. The server checks each checkout again
/// (never forced); a refused one fails on its row. Confirming closes it at once.
struct QuietArtifactsSheet: View {
    let items: [ArtifactQuietItem]
    let onConfirm: () -> Void
    @Environment(\.dismiss) private var dismiss

    private var deps: Double { items.reduce(0) { $0 + $1.deps } }
    private var build: Double { items.reduce(0) { $0 + $1.build } }

    var body: some View {
        DialogScaffold(icon: .folder, title: String(localized: "Build-Ordner von \(String(items.count)) ruhigen Worktrees entfernen?"),
                       onClose: { dismiss() }) {
            Text("Seit 14 Tagen unberührt, in keinem Space offen, aber nicht aufräumbar. Die Worktrees bleiben – nur node_modules & Co. gehen und kommen beim nächsten Install oder Build wieder. Hollr prüft jeden Ordner vorher noch einmal (git-ignoriert, Manifest daneben, kein Prozess darin).")
                .foregroundStyle(Theme.muted)
            Rows {
                ForEach(items) { item in line(item) }
            }
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: Gap.s) {
                    Image(systemName: "internaldrive").foregroundStyle(Theme.muted)
                    (Text("Wird frei:") + Text(verbatim: " ") + Text(Worktrees.bytes(deps + build)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                        .foregroundStyle(Theme.muted)
                }
                Text(verbatim: [deps > 0 ? String(localized: "Abhängigkeiten \(Worktrees.bytes(deps)) (Download)") : "",
                                build > 0 ? String(localized: "Build-Ausgabe \(Worktrees.bytes(build))") : ""]
                    .filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(Typo.sm).foregroundStyle(Theme.dim).padding(.leading, 26)
            }
            .font(Typo.note)
        } footer: {
            VStack(spacing: Gap.s) {
                Button {
                    onConfirm()
                    dismiss()
                } label: {
                    Label(String(localized: "\(String(items.count)) Worktrees entschlacken"), icon: .trash)
                }
                .buttonStyle(.hollr(.primary, fullWidth: true))
                .disabled(items.isEmpty)
                Button("Abbrechen") { dismiss() }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                Text("endgültig, nicht im Papierkorb").font(Typo.xs).foregroundStyle(Theme.dim)
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
    }

    private func line(_ item: ArtifactQuietItem) -> some View {
        let w = item.worktree
        var names: [String] = []
        for d in item.dirs where !names.contains(d.name) { names.append(d.name) }
        let why = [item.machine, w.repoName, w.lastChange.map { RelativeTime.string($0) }, names.joined(separator: " · ")]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return HStack(spacing: 10) {
            IconView(.check, size: 13).foregroundStyle(Theme.green).frame(width: 16)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: w.branch ?? w.folderName).font(Typo.monoSmall).foregroundStyle(Theme.fg)
                    .lineLimit(1).truncationMode(.middle)
                Text(verbatim: why).font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
            }
            Spacer(minLength: Gap.s)
            Text(Worktrees.bytes(item.size)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg)
        }
        .padding(.vertical, 7).padding(.horizontal, Gap.m)
    }
}
