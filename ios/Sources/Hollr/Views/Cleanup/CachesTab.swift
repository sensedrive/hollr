import SwiftUI

/// „Aufräumen“ › Caches (design next-cleanup-iphone): per machine the developer tools' caches that exist there (bun,
/// npm, pnpm, yarn, Homebrew, Xcode, cargo, pip, uv, Go, Playwright), biggest first, each with the command that clears
/// it. „Leeren …“ (swipe or hold) shows that command before it runs; it then runs as a job on the server and the row
/// says „wird geleert …“. A cache without its own command is only shown, with why (Hollr deletes no folders). On a
/// Mac, Mole's sections follow (MoleSections). The shell (CleanupView) polls the scans.
struct CachesTab: View {
    let servers: [Server]
    let model: CleanupStore
    @State private var filter: CacheFilter = .all
    @State private var confirming: CacheRequest?
    @State private var mole: MoleRequest?
    @State private var notice: CleanupNotice?
    @State private var toolsFor: Server?

    struct CacheRequest: Identifiable {
        let server: Server
        let cache: CacheEntry
        var id: String { "\(server.id.uuidString)|\(cache.id)" }
    }

    private var many: Bool { servers.count > 1 }
    private var scans: [CachesScan] { servers.compactMap { model.caches[$0.id] } }
    private var scanning: Bool { servers.contains { model.caches[$0.id]?.scanning != nil } }

    var body: some View {
        List {
            Section { head }
            ForEach(servers) { server in machine(server) }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .themedList()
        .refreshable { await model.load(servers, [.caches], rescan: true) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if scanning {
                    Spinner(color: Theme.accent, size: 18)
                        .frame(width: 32, height: 32)
                        .accessibilityLabel("Prüft …")
                } else {
                    Button { Task { await model.load(servers, [.caches], rescan: true) } } label: { Image(.refresh) }
                        .accessibilityLabel("Neu prüfen")
                }
            }
        }
        .sheet(item: $confirming) { r in
            CacheConfirmSheet(cache: r.cache, machine: many ? r.server.label : nil) { clean(r.server, r.cache) }
        }
        .sheet(item: $mole) { r in
            MoleConfirmSheet(job: r.job, mole: r.mole) { start(r) }
        }
        .navigationDestination(item: $toolsFor) { ToolsView(server: $0) }
        .alert(notice?.title ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("OK") { notice = nil }
        } message: {
            Text(notice?.message ?? "")
        }
    }

    // MARK: on top

    @ViewBuilder private var head: some View {
        let all = scans.reduce(0) { $0 + $1.caches.count }
        let tidy = scans.reduce(0) { $0 + $1.caches.filter(\.tidy).count }
        if !scans.isEmpty {
            summary(all)
                .font(Typo.note)
                .foregroundStyle(Theme.muted)
                .cleanupPlain(top: 0, bottom: 2)
        }
        let going = model.going(servers, .caches)
        if going > 0 { CleanupRunningBanner(count: going).cleanupPlain(top: 6, bottom: 4) }
        if all > 0 {
            CleanupFilterChips(chips: [
                CleanupChip(value: CacheFilter.all, label: String(localized: "Alle"), count: all),
                CleanupChip(value: CacheFilter.tidy, label: String(localized: "Leerbar"), count: tidy, tidy: true),
            ], filter: $filter)
            .cleanupPlain(top: 8, bottom: 2)
        }
    }

    /// „4 Caches · 3,4 GB · 2,4 GB leerbar · geleert nur mit dem eigenen Befehl des Werkzeugs“
    private func summary(_ all: Int) -> Text {
        let total = scans.reduce(0) { $0 + Caches.total($1) }
        let tidyBytes = scans.reduce(0) { $0 + Caches.tidyBytes($1) }
        var text = Text("\(String(all)) Caches") + Text(verbatim: " · ")
        text = text + Text(Worktrees.bytes(total)).fontWeight(.semibold).foregroundStyle(Theme.fg)
        if tidyBytes > 0 {
            text = text + Text(verbatim: " · ") + Text("\(Worktrees.bytes(tidyBytes)) leerbar").foregroundStyle(Theme.green)
        }
        return text + Text(verbatim: " · ") + Text("geleert nur mit dem eigenen Befehl des Werkzeugs")
    }

    // MARK: one machine

    @ViewBuilder private func machine(_ server: Server) -> some View {
        let scan = model.caches[server.id]
        let error = model.error(server, .caches)
        Section {
            if scan == nil, let error {
                CleanupErrorCard(server: server, error: error, onUpdate: { toolsFor = server },
                                 onRetry: { Task { await model.load(server, .caches) } })
                    .cleanupPlain(top: 6, bottom: 6)
            } else if let scan, !scan.listing {
                let list = Caches.shown(scan.caches, filter: filter)
                if list.isEmpty {
                    Text(filter == .tidy ? String(localized: "Nichts zu leeren.") : String(localized: "Keine bekannten Caches auf diesem Rechner."))
                        .font(Typo.md).foregroundStyle(Theme.muted)
                        .listRowBackground(Theme.card)
                }
                let max = Swift.max(1, scan.caches.map { $0.size ?? 0 }.max() ?? 0)
                ForEach(list) { c in row(server, c, max) }
            } else {
                ForEach(0..<4, id: \.self) { i in CleanupSkeletonRow(index: i).listRowBackground(Theme.card) }
            }
        } header: {
            header(server, scan, failed: error != nil)
        }
        if let scan, let mole = scan.mole, filter == .all {
            // macOS: Mole, what it would clear beyond this list
            MoleSections(server: server, mole: mole, scanning: scan.scanning != nil, model: model,
                         onAsk: { job in self.mole = MoleRequest(server: server, job: job, mole: mole) },
                         onNotice: { notice = $0 })
        }
    }

    private func header(_ server: Server, _ scan: CachesScan?, failed: Bool) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
            if many { Circle().fill(failed ? Theme.red : Theme.green).frame(width: 7, height: 7) }
            Text(many ? server.label : String(localized: "Caches"))
                .font(.system(size: many ? 17 : 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
            Spacer(minLength: Gap.s)
            if let progress = scan?.scanning {
                Text(progress.total > 0 ? String(localized: "Größen werden berechnet … \(String(progress.done)) von \(String(progress.total))")
                                        : String(localized: "prüft …"))
                    .font(Typo.sm).foregroundStyle(Theme.work).lineLimit(1)
            } else if let scan, Caches.tidyBytes(scan) > 0 {
                Text("\(Worktrees.bytes(Caches.tidyBytes(scan))) leerbar").font(Typo.sm).foregroundStyle(Theme.green).lineLimit(1)
            }
        }
        .textCase(nil)
    }

    private func row(_ server: Server, _ c: CacheEntry, _ max: Double) -> some View {
        let job = model.job(server, .caches, c.id, c.job)
        let busy = model.isBusy(server, .caches, c.id)
        var line = [Worktrees.homeless(c.path), Caches.serverText(c.showOnly ?? c.note)]
        if let old = c.old, !old.isEmpty {
            line.append(String(localized: "alt: \(old.joined(separator: ", "))") + (c.oldSize.map { " (\(Worktrees.bytes($0)))" } ?? ""))
        }
        return CleanupRow(name: c.label, mono: false, size: c.size, max: max, tone: Theme.purple, job: job,
                          running: String(localized: "wird geleert …"), busy: busy,
                          onRetry: { settle(server, c.id, retry: true) }, onDismiss: { settle(server, c.id, retry: false) }) {
            if c.command == nil { Pill(text: String(localized: "nur anzeigen")) }
        } meta: {
            Text(verbatim: line.joined(separator: " · "))
            if let command = c.command { Text(verbatim: command).font(Typo.monoSmall).foregroundStyle(Theme.muted) }
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: c.command != nil && (c.size ?? 0) > 0 ? String(localized: "Leeren …") : nil,
                        onAct: { confirming = CacheRequest(server: server, cache: c) },
                        onRetry: { settle(server, c.id, retry: true) }, onDismiss: { settle(server, c.id, retry: false) })
    }

    // MARK: work

    /// the sheet closed at once (AGENTS.md), the server queues; the row shows the job
    private func clean(_ server: Server, _ c: CacheEntry) {
        Task {
            let refusal = await model.queue(server, .caches, [c.id]) { try await HollrClient.cleanCache(server, id: c.id) }
            if let refusal { notice = CleanupNotice(title: String(localized: "Leeren fehlgeschlagen"), message: refusal) }
        }
    }

    /// a Mole job confirmed: `mole-purge` carries exactly the candidates the confirmation listed
    private func start(_ r: MoleRequest) {
        let paths = r.job == .purge ? Caches.purgeTargets(r.mole).map(\.path) : nil
        Task {
            let refusal = await model.queue(r.server, .caches, [r.job.rawValue]) { try await HollrClient.runMole(r.server, r.job, paths: paths) }
            if let refusal { notice = CleanupNotice(title: "Mole", message: refusal) }
        }
    }

    private func settle(_ server: Server, _ id: String, retry: Bool) {
        Task {
            if let failure = await model.settle(server, .caches, id, retry: retry) {
                notice = CleanupNotice(title: String(localized: "Leeren fehlgeschlagen"), message: failure)
            }
        }
    }
}

/// „{name}-Cache leeren?“: the tool's own command, what it frees, that it runs in the background.
struct CacheConfirmSheet: View {
    let cache: CacheEntry
    /// under „Alle“: whose
    let machine: String?
    let onConfirm: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        DialogScaffold(icon: .folder, title: String(localized: "\(cache.label)-Cache leeren?"), onClose: { dismiss() }) {
            Text(verbatim: [Worktrees.homeless(cache.path), cache.size.map(Worktrees.bytes), machine].compactMap { $0 }.joined(separator: " · "))
                .font(Typo.monoSmall)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
                .truncationMode(.middle)
                .padding(.top, -10)
            Text("Hollr ruft den eigenen Befehl des Werkzeugs auf, nichts sonst wird gelöscht – \(Caches.serverText(cache.note)).")
                .foregroundStyle(Theme.muted)
            CleanupCommand(command: cache.command ?? "")
            CleanupFreed(label: String(localized: "Wird frei: bis"), size: cache.size ?? 0,
                         extra: String(localized: "läuft im Hintergrund, die Zeile zeigt den Stand"))
        } footer: {
            VStack(spacing: Gap.s) {
                Button {
                    onConfirm()
                    dismiss()
                } label: {
                    Label(String(localized: "Leeren"), icon: .trash)
                }
                .buttonStyle(.hollr(.primary, fullWidth: true))
                .disabled(cache.command == nil)
                Button("Abbrechen") { dismiss() }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
    }
}
