import SwiftUI

/// „Aufräumen“ › Caches › Mole (tw93/Mole, macOS only): what Mole would clear beyond Hollr's own cache list, always its
/// own preview first. Project artifacts (`mo purge --dry-run`: nothing touched in the last 7 days) as a list with kind
/// and size, „Alle mit Mole entfernen …“; caches, logs and the Trash (`mo clean --dry-run`) as groups, „Mit Mole
/// aufräumen …“. Both confirm with exactly the preview and run as a job on the server. Not installed: what it would
/// add and „Mole installieren“ (`brew install mole`) when Homebrew is there.
struct MoleSections: View {
    let server: Server
    let mole: MoleState
    let scanning: Bool
    let model: CleanupStore
    /// a confirmation to open
    let onAsk: (MoleJob) -> Void
    let onNotice: (CleanupNotice) -> Void
    @State private var open = false

    private var targets: [MolePurgeItem] { Caches.purgeTargets(mole) }
    private var items: [MolePurgeItem] { mole.purge?.items ?? [] }
    private var maxSize: Double {
        Swift.max(1, (items.map { $0.size ?? 0 } + (mole.clean?.preview.sections ?? []).map(\.size)).max() ?? 0)
    }

    private func job(_ id: MoleJob) -> CleanupJob? { model.job(server, .caches, id.rawValue, mole.job(id)) }

    var body: some View {
        if !mole.installed {
            Section {
                intro.cleanupPlain(top: 4, bottom: 6)
            } header: {
                head
            }
        } else {
            purgeSection
            cleanSection
        }
    }

    private var head: some View {
        HStack(spacing: 9) {
            Text(verbatim: "🐹")
                .font(.system(size: 13))
                .frame(width: 22, height: 22)
                .background(Theme.purple.opacity(0.18), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
            Text(verbatim: "Mole").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg)
            Group {
                if !mole.installed {
                    Text("nicht installiert")
                } else if let at = mole.purge?.at {
                    Text(verbatim: "\(mole.version ?? "") · ") + Text("Vorschau \(RelativeTime.string(at))")
                } else {
                    Text(verbatim: mole.version ?? "")
                }
            }
            .font(Typo.sm)
            .foregroundStyle(Theme.dim)
            .lineLimit(1)
            Spacer(minLength: Gap.s)
            if mole.installed {
                Button { Task { await model.load(server, .caches, rescan: true) } } label: { Label("Vorschau neu", icon: .refresh) }
                    .buttonStyle(.hollr(.ghost, small: true))
                    .disabled(scanning)
            }
        }
        .textCase(nil)
    }

    // MARK: not installed

    private var intro: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Mole (tw93/Mole, frei, GPL) räumt auf dem Mac auf, was Hollrs eigene Liste nicht abdeckt. Hollr zeigt immer erst Moles Vorschau und lässt es nur nach deiner Bestätigung laufen – nie mit sudo.")
                .font(Typo.md).foregroundStyle(Theme.muted)
            add("internaldrive", String(localized: "Projekt-Artefakte in allen Projektordnern"),
                String(localized: "node_modules, target, dist … mit Moles eigener Regel: nichts, was in 7 Tagen angefasst wurde"))
            add("folder", String(localized: "App-Caches, Logs, Browser-Caches"),
                String(localized: "was Hollrs Liste oben nicht kennt – in Gruppen, mit Vorschau"))
            add("trash", String(localized: "Reste deinstallierter Apps und der Papierkorb"),
                String(localized: "Mole leert ihn mit – die Bestätigung sagt es jedes Mal"))
            if let job = job(.install), job.failed { failure(.install, job) }
            if let job = job(.install), job.going {
                CleanupJobPill(job: job, running: String(localized: "wird installiert …"), since: true)
            } else if mole.brew {
                Button { onAsk(.install) } label: { Label(String(localized: "Mole installieren"), systemImage: "arrow.down.circle") }
                    .buttonStyle(.hollr(.primary, fullWidth: true))
                Text(verbatim: "brew install mole").font(Typo.monoXS).foregroundStyle(Theme.dim).frame(maxWidth: .infinity)
            } else {
                Text("Ohne Homebrew: Mole selbst installieren (github.com/tw93/Mole)").font(Typo.sm).foregroundStyle(Theme.dim)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle(padding: EdgeInsets(top: 16, leading: 16, bottom: 16, trailing: 16))
    }

    private func add(_ symbol: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: symbol).font(.system(size: 14, weight: .medium)).foregroundStyle(Theme.purple).frame(width: 18).padding(.top, 1)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(Typo.md.weight(.medium)).foregroundStyle(Theme.fg)
                Text(text).font(Typo.sm).foregroundStyle(Theme.dim)
            }
        }
    }

    // MARK: project artifacts

    private var purgeSection: some View {
        let rows = open || items.count <= Docker.fold + 1 ? items : Array(items.prefix(Docker.fold))
        let size = Caches.purgeBytes(targets)
        let purgeJob = job(.purge)
        return Section {
            if let purgeJob, purgeJob.failed { failure(.purge, purgeJob).cleanupRow(failed: true) }
            if let error = mole.purge?.error { warning(error).listRowBackground(Theme.card) }
            if items.isEmpty {
                Text(mole.purge != nil ? String(localized: "Mole findet nichts, was 7 Tage unberührt ist.")
                                       : String(localized: "Noch keine Vorschau – „Vorschau neu“."))
                    .font(Typo.md).foregroundStyle(Theme.muted)
                    .listRowBackground(Theme.card)
            }
            ForEach(rows) { i in
                CleanupRow(name: i.name, size: i.size, max: maxSize, tone: Theme.purple) {
                    Pill(text: i.kind == "deps" ? String(localized: "Abhängigkeiten") : String(localized: "Build-Ausgabe"),
                         tint: i.kind == "deps" ? Theme.orange : Theme.blue)
                    if i.cloud { Pill(text: String(localized: "Cloud – Mole lässt es aus")) }
                } meta: {
                    Text(verbatim: i.folder).font(Typo.monoSmall)
                }
                .cleanupRow()
            }
            if rows.count < items.count {
                CleanupFoldButton(count: items.count - rows.count) { open = true }
                    .listRowBackground(Theme.card)
            }
            if !targets.isEmpty && purgeJob == nil {
                Button { onAsk(.purge) } label: { Label(String(localized: "Alle mit Mole entfernen …"), icon: .trash) }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                    .cleanupPlain(top: 8, bottom: 2)
            }
        } header: {
            VStack(alignment: .leading, spacing: 10) {
                head
                subhead(String(localized: "Projekt-Artefakte"), command: "mo purge --dry-run", job: purgeJob,
                        meta: Text(verbatim: "\(targets.count) · ") + Text(Worktrees.bytes(size)).fontWeight(.semibold).foregroundStyle(Theme.fg))
            }
        } footer: {
            Text("nur was 7 Tage unberührt ist").font(Typo.sm).foregroundStyle(Theme.dim)
        }
    }

    // MARK: caches, logs, Trash

    private var cleanSection: some View {
        let clean = mole.clean
        let cleanJob = job(.clean)
        return Section {
            if let cleanJob, cleanJob.failed { failure(.clean, cleanJob).cleanupRow(failed: true) }
            if let error = clean?.error { warning(error).listRowBackground(Theme.card) }
            if let clean, !clean.preview.sections.isEmpty {
                ForEach(clean.preview.sections) { s in
                    CleanupRow(name: s.name, mono: false, size: s.size, max: maxSize, tone: Theme.purple) {
                        EmptyView()
                    } meta: {
                        Text(s.unknown > 0 ? String(localized: "\(String(s.items)) Einträge") + " · " + String(localized: "\(String(s.unknown)) ohne Größe")
                                           : String(localized: "\(String(s.items)) Einträge"))
                    }
                    .cleanupRow()
                }
                VStack(alignment: .leading, spacing: 4) {
                    if let trash = clean.preview.trash {
                        Label(String(localized: "Der Papierkorb wird geleert (\(String(trash.items)) Einträge)"), icon: .trash)
                            .foregroundStyle(Theme.orange)
                    }
                    if clean.systemSkipped {
                        Label(String(localized: "Systemweite Caches lässt Mole aus – sie bräuchten Administrator-Rechte, Hollr ruft Mole nie mit sudo auf."), icon: .info)
                            .foregroundStyle(Theme.muted)
                    }
                }
                .font(Typo.sm)
                .labelStyle(GapLabelStyle(spacing: 6))
                .cleanupPlain(top: 6, bottom: 0)
            } else {
                Text(clean != nil ? String(localized: "Mole findet nichts zum Aufräumen.") : String(localized: "Noch keine Vorschau – „Vorschau neu“."))
                    .font(Typo.md).foregroundStyle(Theme.muted)
                    .listRowBackground(Theme.card)
            }
            if let clean, clean.preview.items > 0, cleanJob == nil {
                Button { onAsk(.clean) } label: { Label(String(localized: "Mit Mole aufräumen …"), icon: .trash) }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                    .cleanupPlain(top: 8, bottom: 2)
            }
        } header: {
            subhead(String(localized: "Caches, Logs, Papierkorb"), command: "mo clean --dry-run", job: cleanJob,
                    meta: clean.map(cleanMeta))
        }
    }

    /// „ohne Systemteile · 2,7 GB“
    private func cleanMeta(_ clean: MoleClean) -> Text {
        var text = Text(verbatim: "")
        if clean.systemSkipped { text = Text("ohne Systemteile") + Text(verbatim: " · ") }
        return text + Text(Worktrees.bytes(clean.preview.total)).fontWeight(.semibold).foregroundStyle(Theme.fg)
    }

    // MARK: pieces

    private func subhead(_ title: String, command: String, job: CleanupJob?, meta: Text?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
                Text(title).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                Text(verbatim: command).font(Typo.monoXS).foregroundStyle(Theme.dim).lineLimit(1)
                Spacer(minLength: Gap.s)
                if let meta { meta.font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1) }
            }
            if let job, job.going { CleanupJobPill(job: job, running: String(localized: "Mole räumt auf …"), since: true) }
        }
        .textCase(nil)
    }

    private func failure(_ id: MoleJob, _ job: CleanupJob) -> some View {
        CleanupFailure(error: job.error ?? String(localized: "fehlgeschlagen"), busy: model.isBusy(server, .caches, id.rawValue),
                       onRetry: { settle(id, retry: true) }, onDismiss: { settle(id, retry: false) })
    }

    private func warning(_ text: String) -> some View {
        Label { Text(verbatim: text).font(Typo.monoSmall) } icon: { IconView(.alert, size: 12) }
            .labelStyle(GapLabelStyle(spacing: 6))
            .foregroundStyle(Theme.orange)
    }

    private func settle(_ id: MoleJob, retry: Bool) {
        Task {
            if let failure = await model.settle(server, .caches, id.rawValue, retry: retry) {
                onNotice(CleanupNotice(title: "Mole", message: failure))
            }
        }
    }
}

/// A Mole job to confirm on one machine, with the preview it was asked from.
struct MoleRequest: Identifiable {
    let server: Server
    let job: MoleJob
    let mole: MoleState

    var id: String { "\(server.id.uuidString)|\(job.rawValue)" }
}

/// The confirmation before Mole runs: purge lists exactly the preview's candidates (kind, size) and says it is final –
/// Mole deletes directly, no Trash, no undo; clean shows the preview's groups and says that it empties the Trash
/// (unless protected in `mo clean --whitelist`) and skips system-level parts (no sudo); install names the Homebrew
/// command. Confirming closes at once: the server runs it as a job (AGENTS.md).
struct MoleConfirmSheet: View {
    let job: MoleJob
    let mole: MoleState
    let onConfirm: () -> Void
    @Environment(\.dismiss) private var dismiss

    private var targets: [MolePurgeItem] { Caches.purgeTargets(mole) }

    private var title: String {
        switch job {
        case .install: return String(localized: "Mole installieren?")
        case .purge: return String(localized: "\(String(targets.count)) Projekt-Artefakte mit Mole entfernen?")
        case .clean: return String(localized: "Mit Mole aufräumen?")
        }
    }

    var body: some View {
        DialogScaffold(icon: job == .install ? .terminal : .trash, tone: job == .install ? .accent : .danger, title: title,
                       onClose: { dismiss() }) {
            switch job {
            case .install: install
            case .purge: purge
            case .clean: clean
            }
        } footer: {
            VStack(spacing: Gap.s) {
                Button {
                    onConfirm()
                    dismiss()
                } label: {
                    Label(confirmLabel, systemImage: job == .install ? "arrow.down.circle" : "trash")
                }
                .buttonStyle(.hollr(job == .install ? .primary : .danger, fullWidth: true))
                .disabled(job == .purge && targets.isEmpty)
                Button("Abbrechen") { dismiss() }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                Text(verbatim: job == .install ? "brew install mole" : job == .purge ? "mo purge --yes" : "mo clean")
                    .font(Typo.monoXS)
                    .foregroundStyle(Theme.dim)
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
    }

    private var confirmLabel: String {
        switch job {
        case .install: return String(localized: "Installieren")
        case .purge: return String(localized: "\(String(targets.count)) endgültig entfernen")
        case .clean: return String(localized: "Mit Mole aufräumen")
        }
    }

    @ViewBuilder private var install: some View {
        Text("Homebrew installiert Mole (tw93/Mole, GPL) – nur die Kommandozeile „mo“. Danach zeigt Hollr Moles Vorschau; aufgeräumt wird nur auf deinen Klick.")
            .foregroundStyle(Theme.muted)
        CleanupCommand(command: "brew install mole")
    }

    @ViewBuilder private var purge: some View {
        let deps = Caches.purgeBytes(targets, kind: "deps")
        let build = Caches.purgeBytes(targets, kind: "build")
        Text("Genau diese Liste aus Moles Vorschau. Findet Mole beim Lauf etwas Neues dazu, bricht Hollr ab und zeigt die neue Vorschau. Abhängigkeiten brauchen einen Download, Build-Ausgabe baut sich offline neu.")
            .foregroundStyle(Theme.muted)
        Rows {
            ForEach(targets) { i in
                HStack(spacing: Gap.s) {
                    Text(verbatim: i.path).font(Typo.monoSmall).foregroundStyle(Theme.fg).lineLimit(1).truncationMode(.middle)
                    Spacer(minLength: Gap.s)
                    Pill(text: i.kind == "deps" ? String(localized: "Abhängigkeiten") : String(localized: "Build-Ausgabe"),
                         tint: i.kind == "deps" ? Theme.orange : Theme.blue)
                    Text(verbatim: i.size.map(Worktrees.bytes) ?? "?").font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg)
                        .frame(minWidth: 56, alignment: .trailing)
                }
                .padding(.vertical, 7).padding(.horizontal, Gap.m)
            }
        }
        CleanupBox(text: String(localized: "Endgültig – Mole löscht sie direkt, ohne Papierkorb und ohne Rückgängig."))
        CleanupFreed(label: String(localized: "Wird frei:"), size: deps + build,
                     extra: String(localized: "Abhängigkeiten \(Worktrees.bytes(deps)) (Download)") + " · " + String(localized: "Build-Ausgabe \(Worktrees.bytes(build))"))
    }

    @ViewBuilder private var clean: some View {
        if let clean = mole.clean {
            Text("Mole sucht beim Lauf neu – die Gruppen sind seine letzte Vorschau (die ganze Liste: ~/.config/mole/clean-list.txt). Was Mole entfernt, ist endgültig weg.")
                .foregroundStyle(Theme.muted)
            Rows {
                ForEach(clean.preview.sections) { s in
                    HStack(spacing: Gap.s) {
                        Text(verbatim: s.name).font(Typo.note).foregroundStyle(Theme.fg).lineLimit(1)
                        Spacer(minLength: Gap.s)
                        Text("\(String(s.items)) Einträge").font(Typo.sm).foregroundStyle(Theme.dim)
                        Text(Worktrees.bytes(s.size)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg)
                            .frame(minWidth: 56, alignment: .trailing)
                    }
                    .padding(.vertical, 7).padding(.horizontal, Gap.m)
                }
            }
            if let trash = clean.preview.trash {
                CleanupBox(text: String(localized: "Der Papierkorb wird geleert (\(String(trash.items)) Einträge) – außer du schützt ihn in „mo clean --whitelist“."),
                           icon: .trash)
            } else {
                CleanupBox(text: String(localized: "mo clean leert den Papierkorb, wenn er nicht in „mo clean --whitelist“ geschützt ist – in dieser Vorschau ist er nicht dabei."),
                           icon: .trash, warn: false)
            }
            CleanupBox(text: String(localized: "Systemweite Caches lässt Mole aus: sie bräuchten Administrator-Rechte, und Hollr ruft Mole nie mit sudo auf."),
                       icon: .lock, warn: false)
            CleanupFreed(label: String(localized: "Wird frei: etwa"), size: clean.preview.total)
        }
    }
}
