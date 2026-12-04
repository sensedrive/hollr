import SwiftUI

/// „Aufräumen“ › Docker (design next-cleanup-iphone): per machine what Docker holds – the stacks (compose projects,
/// lul-workr's per-PR test servers with their PR and RAM), the build cache, images, volumes, containers – biggest
/// first. Filter: Alle · Aufräumbar · one kind. Nothing goes by itself: a row's swipe (or hold) and „N aufräumbar …
/// Entfernen …“ open a confirmation that lists exactly what goes; then each runs as a job on the server and its row
/// says so. What a container uses can't be removed (the row says why). Docker not installed or not running: the
/// machine says so. The shell (CleanupView) polls the scans; an action reloads its machine at once.
struct DockerTab: View {
    let servers: [Server]
    let model: CleanupStore
    @State private var filter: DockerFilter = .all
    /// `server|section`: a folded list opened
    @State private var unfolded: Set<String> = []
    @State private var request: DockerRequest?
    @State private var notice: CleanupNotice?
    @State private var toolsFor: Server?

    private var many: Bool { servers.count > 1 }
    private var scans: [DockerScan] { servers.compactMap { model.docker[$0.id] }.filter { $0.state == "ok" } }
    private var counts: DockerCounts { scans.map { Docker.counts($0) }.reduce(DockerCounts(), +) }
    private var scanning: Bool { servers.contains { model.docker[$0.id]?.scanning == true } }

    private var tidyGroups: [DockerGroup] {
        servers.compactMap { server in
            guard let scan = model.docker[server.id], scan.state == "ok" else { return nil }
            let items = Docker.tidyItems(scan)
            return items.isEmpty ? nil : DockerGroup(server: server, items: items)
        }
    }

    var body: some View {
        List {
            Section { head }
            ForEach(servers) { server in machine(server) }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .themedList()
        .refreshable { await model.load(servers, [.docker], rescan: true) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if scanning {
                    Spinner(color: Theme.accent, size: 18)
                        .frame(width: 32, height: 32)
                        .accessibilityLabel("Prüft …")
                } else {
                    Button { Task { await model.load(servers, [.docker], rescan: true) } } label: { Image(.refresh) }
                        .accessibilityLabel("Neu prüfen")
                }
            }
        }
        .sheet(item: $request) { r in
            DockerConfirmSheet(request: r) { volumes in confirm(r, volumes: volumes) }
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
        if !scans.isEmpty {
            summary.font(Typo.note).foregroundStyle(Theme.muted).cleanupPlain(top: 0, bottom: 2)
        }
        let going = model.going(servers, .docker)
        if going > 0 { CleanupRunningBanner(count: going).cleanupPlain(top: 6, bottom: 4) }
        let groups = tidyGroups
        if !groups.isEmpty && !scanning {
            let items = groups.flatMap(\.items)
            CleanupBulkButton(count: items.count, size: items.reduce(0) { $0 + $1.size }) {
                request = DockerRequest(groups: groups)
            }
            .cleanupPlain(top: 6, bottom: 4)
        }
        if counts.all > 0 {
            CleanupFilterChips(chips: chips, filter: $filter).cleanupPlain(top: 8, bottom: 2)
        }
    }

    /// „Docker 29.1 · 51 Images · 55 Container · 191 Volumes · 61,6 GB aufräumbar“
    private var summary: Text {
        let c = counts
        var text = Text(verbatim: "")
        if !many, let version = scans.first?.server { text = text + Text(verbatim: "Docker \(version) · ") }
        text = text + Text("\(String(c.images)) Images · \(String(c.containers)) Container · \(String(c.volumes)) Volumes")
        let tidy = tidyGroups.flatMap(\.items).reduce(0) { $0 + $1.size }
        if tidy > 0 {
            text = text + Text(verbatim: " · ") + Text("\(Worktrees.bytes(tidy)) aufräumbar").foregroundStyle(Theme.green)
        }
        return text
    }

    private var chips: [CleanupChip<DockerFilter>] {
        let c = counts
        return [
            CleanupChip(value: .all, label: String(localized: "Alle"), count: c.all),
            CleanupChip(value: .tidy, label: String(localized: "Aufräumbar"), count: c.tidy, tidy: true),
            CleanupChip(value: .stacks, label: String(localized: "Stacks"), count: c.stacks),
            CleanupChip(value: .images, label: String(localized: "Images"), count: c.images),
            CleanupChip(value: .containers, label: String(localized: "Container"), count: c.containers),
            CleanupChip(value: .volumes, label: String(localized: "Volumes"), count: c.volumes),
            CleanupChip(value: .cache, label: String(localized: "Build-Cache"), count: c.cache),
        ]
    }

    // MARK: one machine

    @ViewBuilder private func machine(_ server: Server) -> some View {
        let scan = model.docker[server.id]
        let error = model.error(server, .docker)
        if many {
            Section {
                EmptyView()
            } header: {
                CleanupMachineHeader(server: server, scanning: scan?.scanning == true, failed: error != nil)
            }
        }
        if scan == nil, let error {
            Section {
                CleanupErrorCard(server: server, error: error, onUpdate: { toolsFor = server },
                                 onRetry: { Task { await model.load(server, .docker) } })
                    .cleanupPlain(top: 6, bottom: 6)
            }
        } else if let scan, !(scan.at == nil && scan.scanning) {
            if scan.state == "missing" {
                Section {
                    note(title: String(localized: "Docker ist nicht installiert"),
                         text: String(localized: "Auf \(server.label) gibt es keinen docker-Befehl – hier gibt es nichts aufzuräumen."))
                        .cleanupPlain(top: 6, bottom: 6)
                }
            } else if scan.state == "stopped" {
                Section { stopped(server, scan).cleanupPlain(top: 6, bottom: 6) }
            } else {
                machineBody(server, scan)
            }
        } else {
            Section {
                ForEach(0..<3, id: \.self) { i in CleanupSkeletonRow(index: i).listRowBackground(Theme.card) }
            }
        }
    }

    private func note(title: String, text: String) -> some View {
        HStack(alignment: .top, spacing: Gap.m) {
            Image(systemName: "shippingbox")
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(Theme.muted)
                .frame(width: 36, height: 36)
                .background(Theme.dim.opacity(0.16), in: RoundedRectangle(cornerRadius: Radius.md, style: .continuous))
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(Typo.title).foregroundStyle(Theme.fg)
                Text(text).font(Typo.md).foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 0)
        }
        .cardStyle(padding: EdgeInsets(top: 16, leading: 16, bottom: 16, trailing: 16))
    }

    /// Docker installed but not running: Hollr doesn't start it – the person does, then checks again.
    private func stopped(_ server: Server, _ scan: DockerScan) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: Gap.m) {
                Image(systemName: "shippingbox")
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(Theme.muted)
                    .frame(width: 36, height: 36)
                    .background(Theme.dim.opacity(0.16), in: RoundedRectangle(cornerRadius: Radius.md, style: .continuous))
                Text("Docker läuft nicht").font(Typo.title).foregroundStyle(Theme.fg)
            }
            Text("Auf \(server.label) ist Docker installiert, aber nicht gestartet. Hollr startet es nicht selbst – starte Docker (Desktop) und prüfe dann neu.")
                .font(Typo.md).foregroundStyle(Theme.muted)
            if let daemon = scan.daemonError {
                Text(verbatim: daemon).font(Typo.monoSmall).foregroundStyle(Theme.dim).textSelection(.enabled)
            }
            Button { Task { await model.load(server, .docker, rescan: true) } } label: { Label("Neu prüfen", icon: .refresh) }
                .buttonStyle(.hollr(.secondary))
                .disabled(scan.scanning)
                .padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle(padding: EdgeInsets(top: 16, leading: 16, bottom: 16, trailing: 16))
    }

    @ViewBuilder private func machineBody(_ server: Server, _ scan: DockerScan) -> some View {
        let sec = Docker.sections(scan, filter: filter)
        let max = Docker.maxSize(scan)
        if sec.isEmpty {
            Section {
                Text(filter == .tidy ? String(localized: "Nichts aufräumbar – Docker braucht gerade alles, was es hat.")
                                     : String(localized: "Nichts davon auf diesem Rechner."))
                    .font(Typo.md).foregroundStyle(Theme.muted)
                    .listRowBackground(Theme.card)
            }
        }
        if !sec.stacks.isEmpty {
            let mem = sec.stacks.reduce(0) { $0 + $1.memory }
            Section {
                ForEach(sec.stacks) { s in stackRow(server, s, max) }
            } header: {
                CleanupSectionHeader(title: String(localized: "Stacks"), meta: mem > 0 ? ramText(mem, of: scan.memTotal) : nil)
            }
        }
        if sec.cache, let cache = scan.cache {
            Section {
                cacheRow(server, cache, max)
            } header: {
                CleanupSectionHeader(title: String(localized: "Build-Cache"))
            }
        }
        if !sec.images.isEmpty {
            let dangling = sec.images.filter { $0.dangling && $0.job == nil }
            let images = sec.images.filter { !($0.dangling && $0.job == nil) }
            let rows = folded(server, "images", images)
            let tidy = sec.images.filter(\.tidy).count
            Section {
                if !dangling.isEmpty { danglingRow(server, scan, dangling, max) }
                ForEach(rows) { i in imageRow(server, i, max) }
                if rows.count < images.count {
                    CleanupFoldButton(count: images.count - rows.count, size: images.dropFirst(rows.count).reduce(0) { $0 + $1.unique }) {
                        unfolded.insert(foldKey(server, "images"))
                    }
                    .listRowBackground(Theme.card)
                }
            } header: {
                CleanupSectionHeader(title: String(localized: "Images"), meta: countMeta(sec.images.count, tidy: tidy, bytes: scan.totals?.images))
            }
        }
        if !sec.volumes.isEmpty || !sec.anon.isEmpty {
            let rows = folded(server, "volumes", sec.volumes)
            Section {
                if !sec.anon.isEmpty { anonRow(server, sec.anon, max) }
                ForEach(rows) { v in volumeRow(server, v, max) }
                if rows.count < sec.volumes.count {
                    CleanupFoldButton(count: sec.volumes.count - rows.count, size: sec.volumes.dropFirst(rows.count).reduce(0) { $0 + $1.size }) {
                        unfolded.insert(foldKey(server, "volumes"))
                    }
                    .listRowBackground(Theme.card)
                }
            } header: {
                CleanupSectionHeader(title: String(localized: "Volumes"),
                                     meta: countMeta(sec.volumes.count + sec.anon.count, tidy: 0, bytes: scan.totals?.volumes))
            }
        }
        if !sec.containers.isEmpty {
            let rows = folded(server, "containers", sec.containers)
            Section {
                ForEach(rows) { c in containerRow(server, c, max) }
                if rows.count < sec.containers.count {
                    CleanupFoldButton(count: sec.containers.count - rows.count, size: sec.containers.dropFirst(rows.count).reduce(0) { $0 + $1.size }) {
                        unfolded.insert(foldKey(server, "containers"))
                    }
                    .listRowBackground(Theme.card)
                }
            } header: {
                CleanupSectionHeader(title: String(localized: "Container"),
                                     meta: Text(filter == .containers ? String(sec.containers.count)
                                                                      : String(localized: "\(String(sec.containers.count)) ohne Stack")))
            }
        }
    }

    // MARK: rows

    private func stackRow(_ server: Server, _ s: DockerStack, _ max: Double) -> some View {
        let key = Docker.key(s)
        let job = model.job(server, .docker, key, s.job)
        let busy = model.isBusy(server, .docker, key)
        var meta = [s.running > 0 ? String(localized: "\(String(s.running)) von \(String(s.total)) laufen")
                                  : String(localized: "\(String(s.total)) Container, alle gestoppt")]
        if s.memory > 0 { meta.append("RAM \(Worktrees.bytes(s.memory))") }
        if let dir = s.dir { meta.append(Worktrees.homeless(dir)) }
        return CleanupRow(name: s.name, size: s.size, max: max, right: s.stoppedAt.map { RelativeTime.string($0) }, job: job,
                          running: String(localized: "wird abgebaut …"), busy: busy,
                          onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) }) {
            Pill(text: s.kind == "workr" ? "lul-workr" : "compose")
            if let pr = s.pr { Pill(text: prText(pr), tint: pr.state == "open" ? Theme.work : pr.state == "merged" ? Theme.green : nil) }
            if s.dirMissing == true { Pill(text: String(localized: "Ordner fehlt"), tint: Theme.orange) }
            if s.tidy && job == nil { Pill(text: String(localized: "aufräumbar"), tint: Theme.green) }
        } meta: {
            Text(verbatim: meta.joined(separator: " · "))
            if let blocked = s.blocked { CleanupRefusal(text: blocked) }
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: s.blocked == nil ? String(localized: "Abbauen …") : nil,
                        onAct: { request = DockerRequest(groups: [DockerGroup(server: server, items: [Docker.item(s)])], stack: s, machine: machineLabel(server)) },
                        onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) })
    }

    private func cacheRow(_ server: Server, _ c: DockerBuildCache, _ max: Double) -> some View {
        let key = Docker.buildCacheKey
        let job = model.job(server, .docker, key, c.job)
        let busy = model.isBusy(server, .docker, key)
        return CleanupRow(name: String(localized: "Build-Cache"), mono: false, size: c.size, max: max, job: job,
                          running: String(localized: "wird geleert …"), busy: busy,
                          onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) }) {
            if c.reclaimable > 0 { Pill(text: String(localized: "\(Worktrees.bytes(c.reclaimable)) frei machbar"), tint: Theme.green) }
        } meta: {
            Text(verbatim: String(localized: "\(String(c.count)) Einträge") + " · docker builder prune")
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: c.reclaimable > 0 ? String(localized: "Leeren …") : nil,
                        onAct: { ask(server, [Docker.cacheItem(c)]) },
                        onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) })
    }

    private func danglingRow(_ server: Server, _ scan: DockerScan, _ images: [DockerImage], _ max: Double) -> some View {
        let key = Docker.danglingKey
        let job = model.job(server, .docker, key, scan.dangling)
        let busy = model.isBusy(server, .docker, key)
        let size = images.reduce(0) { $0 + $1.unique }
        let name = String(localized: "\(String(images.count)) Images ohne Namen")
        return CleanupRow(name: name, mono: false, size: size, max: max, job: job,
                          running: String(localized: "wird aufgeräumt …"), busy: busy,
                          onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) }) {
            Pill(text: "dangling", tint: Theme.green)
        } meta: {
            Text(verbatim: String(localized: "alte Schichten ohne Tag, kein Container nutzt sie") + " · docker image prune")
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: String(localized: "Aufräumen …"),
                        onAct: { ask(server, [DockerItem(key: key, kind: .image, name: name, size: size, why: String(localized: "ohne Namen"))]) },
                        onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) })
    }

    private func imageRow(_ server: Server, _ i: DockerImage, _ max: Double) -> some View {
        let key = Docker.key(i)
        let job = model.job(server, .docker, key, i.job)
        let busy = model.isBusy(server, .docker, key)
        var meta: [String] = []
        if let outdated = i.outdated { meta.append(outdated) }
        if let sb = i.sandbox {
            if sb.kind == "base" {
                meta.append(String(localized: "lul-workr-Sandbox \(sb.version ?? "") · node\(String(sb.node ?? 0))"))
            } else if let project = sb.project {
                meta.append(String(localized: "Projekt-Image von \(project)"))
            }
        }
        if let stack = i.stack {
            meta.append(String(localized: "Stack \(Docker.stackName(stack))"))
        } else if !i.containers.isEmpty {
            meta.append(i.containers.prefix(3).joined(separator: ", ") + (i.containers.count > 3 ? " …" : ""))
        }
        if i.size != i.unique { meta.append(String(localized: "\(Worktrees.bytes(i.size)) mit geteilten Schichten")) }
        return CleanupRow(name: i.ref, size: i.unique, max: max, right: i.created > 0 ? RelativeTime.string(i.created) : nil, job: job,
                          busy: busy, onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) }) {
            if i.used > 0 {
                Pill(text: i.used == 1 ? String(localized: "1 Container") : String(localized: "\(String(i.used)) Container"))
            } else {
                Pill(text: String(localized: "ungenutzt"))
            }
            if i.outdated != nil { Pill(text: String(localized: "alte Version"), tint: Theme.orange) }
            if i.tidy && job == nil { Pill(text: String(localized: "aufräumbar"), tint: Theme.green) }
        } meta: {
            if !meta.isEmpty { Text(verbatim: meta.joined(separator: " · ")) }
            if let refusal = i.refusal { CleanupRefusal(text: refusal) }
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: i.refusal == nil ? String(localized: "Entfernen …") : nil,
                        tint: i.tidy ? Theme.red : Theme.dim,
                        onAct: { ask(server, [Docker.item(i)]) },
                        onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) })
    }

    /// the anonymous volumes no container has: one row
    private func anonRow(_ server: Server, _ volumes: [DockerVolume], _ max: Double) -> some View {
        let size = volumes.reduce(0) { $0 + $1.size }
        let job = volumes.lazy.compactMap { model.job(server, .docker, Docker.key($0), nil) }.first
        return CleanupRow(name: String(localized: "\(String(volumes.count)) anonyme Volumes"), mono: false, size: size, max: max, job: job) {
            Pill(text: String(localized: "ungenutzt"))
            Pill(text: String(localized: "aufräumbar"), tint: Theme.green)
        } meta: {
            Text("an keinem Container – von gelöschten Containern übrig")
        }
        .cleanupRow()
        .cleanupActions(job: job, busy: false, title: String(localized: "Entfernen …"),
                        onAct: { ask(server, volumes.map { DockerItem(key: Docker.key($0), kind: .volume, name: $0.name, size: $0.size, why: Docker.why($0)) }) })
    }

    private func volumeRow(_ server: Server, _ v: DockerVolume, _ max: Double) -> some View {
        let key = Docker.key(v)
        let job = model.job(server, .docker, key, v.job)
        let busy = model.isBusy(server, .docker, key)
        return CleanupRow(name: v.name, size: v.size, max: max, job: job, busy: busy,
                          onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) }) {
            if v.links > 0 { Pill(text: String(localized: "in Benutzung"), tint: Theme.work) } else { Pill(text: String(localized: "ungenutzt")) }
            if let orphan = v.orphanOf { Pill(text: String(localized: "\(orphan) abgebaut"), tint: Theme.orange) }
            if v.tidy && job == nil { Pill(text: String(localized: "aufräumbar"), tint: Theme.green) }
        } meta: {
            Text(v.containers.isEmpty ? String(localized: "an keinem Container")
                                      : String(localized: "an \(v.containers.prefix(3).joined(separator: ", "))"))
            if !v.anonymous && v.links == 0 {
                Text("benannt – die Daten gehen beim Entfernen verloren").foregroundStyle(Theme.orange)
            }
            if let refusal = v.refusal { CleanupRefusal(text: refusal) }
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: v.refusal == nil ? String(localized: "Entfernen …") : nil,
                        tint: v.tidy ? Theme.red : Theme.dim,
                        onAct: { ask(server, [Docker.item(v)]) },
                        onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) })
    }

    private func containerRow(_ server: Server, _ c: DockerContainer, _ max: Double) -> some View {
        let key = Docker.key(c)
        let job = model.job(server, .docker, key, c.job)
        let busy = model.isBusy(server, .docker, key)
        var meta = [c.image]
        if let memory = c.memory, memory > 0 { meta.append("RAM \(Worktrees.bytes(memory))") }
        if let stack = c.stack { meta.append(String(localized: "Stack \(Docker.stackName(stack))")) }
        return CleanupRow(name: c.name, size: c.size, max: max, right: c.stoppedAt.map { RelativeTime.string($0) }, job: job,
                          busy: busy, onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) }) {
            if c.state == "running" {
                Pill(text: String(localized: "läuft"), tint: Theme.work)
            } else {
                Pill(text: c.state == "created" ? String(localized: "nie gestartet") : String(localized: "gestoppt"))
            }
            if c.dokku != nil { Pill(text: "dokku") }
            if c.tidy && job == nil { Pill(text: String(localized: "aufräumbar"), tint: Theme.green) }
        } meta: {
            Text(verbatim: meta.joined(separator: " · ")).font(Typo.monoSmall)
            if let refusal = c.refusal { CleanupRefusal(text: refusal) }
        }
        .cleanupRow(failed: job?.failed == true)
        .cleanupActions(job: job, busy: busy, title: c.refusal == nil ? String(localized: "Entfernen …") : nil,
                        tint: c.tidy ? Theme.red : Theme.dim,
                        onAct: { ask(server, [Docker.item(c)]) },
                        onRetry: { settle(server, key, retry: true) }, onDismiss: { settle(server, key, retry: false) })
    }

    // MARK: texts

    private func prText(_ pr: DockerPR) -> String {
        switch pr.state {
        case "merged": return String(localized: "PR #\(String(pr.n)) gemergt")
        case "closed": return String(localized: "PR #\(String(pr.n)) geschlossen")
        default: return String(localized: "PR #\(String(pr.n)) offen")
        }
    }

    private func ramText(_ mem: Double, of total: Double?) -> Text {
        var text = Text(verbatim: "RAM ") + Text(Worktrees.bytes(mem)).fontWeight(.semibold).foregroundStyle(Theme.fg)
        if let total { text = text + Text(verbatim: " ") + Text("von \(Worktrees.bytes(total))") }
        return text
    }

    /// „51 · 3 aufräumbar · 28,4 GB“
    private func countMeta(_ n: Int, tidy: Int, bytes: Double?) -> Text {
        var text = Text(verbatim: String(n))
        if tidy > 0 { text = text + Text(verbatim: " · ") + Text("\(String(tidy)) aufräumbar").foregroundStyle(Theme.green) }
        if let bytes { text = text + Text(verbatim: " · ") + Text(Worktrees.bytes(bytes)).fontWeight(.semibold).foregroundStyle(Theme.fg) }
        return text
    }

    private func machineLabel(_ server: Server) -> String? { many ? server.label : nil }

    private func foldKey(_ server: Server, _ section: String) -> String { "\(server.id.uuidString)|\(section)" }

    private func folded<T>(_ server: Server, _ section: String, _ list: [T]) -> [T] {
        unfolded.contains(foldKey(server, section)) || list.count <= Docker.fold + 1 ? list : Array(list.prefix(Docker.fold))
    }

    // MARK: work

    private func ask(_ server: Server, _ items: [DockerItem]) {
        request = DockerRequest(groups: [DockerGroup(server: server, items: items)], machine: machineLabel(server))
    }

    /// The confirmation said yes: it closed at once (AGENTS.md), the server checks each entry again and queues it;
    /// the rows show the jobs. `force` only for a stack that still runs or whose PR is open – what it said in orange.
    private func confirm(_ request: DockerRequest, volumes: Bool) {
        for group in request.groups {
            let keys = group.items.map(\.key)
            let force = Docker.forces(group.items)
            Task {
                let refusal = await model.queue(group.server, .docker, keys) {
                    try await HollrClient.removeDocker(group.server, keys: keys, force: force, volumes: volumes)
                }
                if let refusal { notice = CleanupNotice(title: String(localized: "Entfernen fehlgeschlagen"), message: refusal) }
            }
        }
    }

    private func settle(_ server: Server, _ key: String, retry: Bool) {
        Task {
            if let failure = await model.settle(server, .docker, key, retry: retry) {
                notice = CleanupNotice(title: String(localized: "Entfernen fehlgeschlagen"), message: failure)
            }
        }
    }
}

/// One machine's part of a confirmation.
struct DockerGroup {
    let server: Server
    let items: [DockerItem]
}

/// What a confirmation asks about: entries of one machine, one stack, or every aufräumbar one of the shown machines.
struct DockerRequest: Identifiable {
    let id = UUID()
    let groups: [DockerGroup]
    /// one stack: its own confirmation
    var stack: DockerStack? = nil
    /// under „Alle“: whose
    var machine: String? = nil

    var items: [DockerItem] { groups.flatMap(\.items) }
}
