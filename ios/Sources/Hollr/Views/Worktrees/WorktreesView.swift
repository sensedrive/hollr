import SwiftUI

/// „Worktrees & Speicher“ (design next-worktrees-iphone): every git worktree on a machine, whichever tool made it, with
/// what it takes on disk – the volume's free space and the worktrees' share, then the worktrees by repo, the biggest
/// first. The pills on top pick the machine; „Alle“ shows one section per machine with its repos folded. Filter: Alle ·
/// Aufräumbar (nothing would be lost) · one tool. The server scans in the background (sizes come last); while it does,
/// the page asks every 2 s, else every minute. Nothing goes by itself: „Entfernen“ and „Aufräumbare entfernen“ confirm
/// first and list what goes (and what is lost). „Build-Ordner …“ on a row (swipe or hold) and „Build-Ordner ruhiger
/// Worktrees …“ remove only node_modules & Co. – the worktrees stay. Mehr › „Worktrees & Speicher“ on the iPhone,
/// Einstellungen on iPad/Mac; `embedded`: the Worktrees tab of „Aufräumen“, whose shell shows the machine chips and the
/// volume and polls the model it hands in.
struct WorktreesView: View {
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @State private var ownModel = WorktreesStore()
    /// inside „Aufräumen“: no pills, no volume card, no title, no polling of its own
    private let embedded: Bool
    /// the machines to show (the shell's choice); nil = the page's own pills decide
    private let servers: [Server]?
    private let injected: WorktreesStore?

    init(embedded: Bool = false, servers: [Server]? = nil, model: WorktreesStore? = nil) {
        self.embedded = embedded
        self.servers = servers
        self.injected = model
    }

    private var model: WorktreesStore { injected ?? ownModel }
    /// the machine shown: a server id, "all" for every machine; "" (never picked) = the first
    @AppStorage("worktrees.machine") private var machine = ""
    /// inside a repo: the oldest change first instead of the biggest
    @AppStorage("worktrees.byAge") private var byAge = false
    @State private var filter: WorktreeFilter = .all
    /// `server|repo`: a folded repo opened (one machine: its rest, Alle: the repo itself)
    @State private var unfolded: Set<String> = []
    @State private var removing: RemoveTarget?
    @State private var bulk: BulkRequest?
    @State private var opened: SpaceRoute?
    @State private var toolsFor: Server?
    @State private var notice: Notice?
    @State private var cleaning: ArtifactTarget?
    @State private var quiet: QuietRequest?

    /// a repo shows this many worktrees, the rest behind „N weitere“
    private static let fold = 8

    struct RemoveTarget: Identifiable {
        let server: Server
        let worktree: Worktree
        var id: String { WorktreesStore.key(server, worktree.path) }
    }

    struct BulkRequest: Identifiable {
        let id = UUID()
        let items: [BulkRemoveItem]
    }

    struct Notice {
        let title: String
        let message: String
    }

    /// „Build-Ordner …“ of a worktree or main checkout
    struct ArtifactTarget: Identifiable {
        let server: Server
        let root: String
        let title: String
        var id: String { WorktreesStore.key(server, root) }
    }

    struct QuietRequest: Identifiable {
        let id = UUID()
        let items: [ArtifactQuietItem]
    }

    // MARK: scope and numbers

    /// the one machine shown, nil under „Alle“
    private var only: Server? {
        if let servers { return servers.count == 1 ? servers.first : nil }
        guard store.servers.count > 1 else { return store.servers.first }
        if machine == "all" { return nil }
        return store.servers.first { $0.id.uuidString == machine } ?? store.servers.first
    }

    private var shown: [Server] { servers ?? (only.map { [$0] } ?? store.servers) }
    private var lists: [[Worktree]] { shown.map { model.scans[$0.id]?.worktrees ?? [] } }
    private var counts: WorktreeCounts { Worktrees.counts(lists) }
    private var scanning: Bool { shown.contains { model.scans[$0.id]?.scanning != nil } }
    /// removals running in the background on the shown machines, with what they free
    private var active: (count: Int, size: Double) { model.active(shown) }
    /// bytes of the biggest worktree on the page: the bars' 100 %
    private var maxSize: Double { Swift.max(1, lists.joined().map { $0.size ?? 0 }.max() ?? 0) }

    private var tidyItems: [BulkRemoveItem] {
        shown.flatMap { server in
            (model.scans[server.id]?.worktrees ?? []).filter { $0.tidy && model.job(server, $0) == nil }.map {
                BulkRemoveItem(server: server, machine: only == nil ? server.label : nil, worktree: $0)
            }
        }
    }

    /// „Build-Ordner ruhiger Worktrees“: untouched for 14 days, in no space, not aufräumbar
    private var quietItems: [ArtifactQuietItem] {
        let now = Date().timeIntervalSince1970 * 1000
        return shown.flatMap { server in
            Artifacts.quiet(model.scans[server.id]?.worktrees ?? [], now: now)
                .filter { model.artifactJob(server, $0.worktree.path, nil) == nil }
                .map { item in
                    var item = item
                    item.server = server
                    item.machine = only == nil ? server.label : nil
                    return item
                }
        }
    }

    // MARK: page

    var body: some View {
        page
        // closing reloads: a check may have found the list older than git (the server updated its cache)
        .sheet(item: $removing, onDismiss: { Task { await model.load(shown) } }) { target in
            RemoveWorktreeSheet(server: target.server, worktree: target.worktree) { deleteBranch, force in
                confirmRemove(target, deleteBranch: deleteBranch, force: force)
            }
        }
        .sheet(item: $bulk) { request in
            BulkRemoveSheet(items: request.items) { deleteBranches in confirmBulk(request.items, deleteBranches: deleteBranches) }
        }
        .sheet(item: $cleaning) { target in
            ArtifactsSheet(server: target.server, root: target.root, title: target.title) { dirs, force in
                confirmArtifacts(target, dirs: dirs, force: force)
            }
        }
        .sheet(item: $quiet) { request in
            QuietArtifactsSheet(items: request.items) { confirmQuiet(request.items) }
        }
    }

    @ViewBuilder private var page: some View {
        if embedded {
            list
        } else {
            list
                .navigationTitle("Worktrees")
                .navigationBarTitleDisplayMode(.large)
                .toolbar { toolbar }
        }
    }

    private var list: some View {
        List {
            if !embedded && servers == nil && store.servers.count > 1 {
                WorktreeMachinePills(servers: store.servers, selection: $machine, current: only)
                    .plainRow(top: 0, bottom: 4, edge: 0)
            }
            if let only {
                machinePage(only)
            } else {
                allMachines
            }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .themedList()
        .refreshable { await model.load(shown, rescan: true) }
        .task(id: shown.map(\.id)) { if !embedded { await poll() } }
        .navigationDestination(item: $opened) { SpaceDetailView(server: $0.server, space: $0.space) }
        .navigationDestination(item: $toolsFor) { ToolsView(server: $0) }
        .alert(notice?.title ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("OK") { notice = nil }
        } message: {
            Text(notice?.message ?? "")
        }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            Menu {
                Picker("Sortierung", selection: $byAge) {
                    Text("Nach Größe").tag(false)
                    Text("Nach Alter").tag(true)
                }
            } label: {
                Image(systemName: "arrow.up.arrow.down")
            }
            .accessibilityLabel("Sortierung")
            if scanning {
                Spinner(color: Theme.accent, size: 18)
                    .frame(width: 32, height: 32)
                    .accessibilityLabel("Prüft …")
            } else {
                Button { Task { await model.load(shown, rescan: true) } } label: { Image(.refresh) }
                    .accessibilityLabel("Neu prüfen")
            }
        }
    }

    // MARK: one machine

    @ViewBuilder private func machinePage(_ server: Server) -> some View {
        if let scan = model.scans[server.id] {
            Section {
                Text(summary(scan)).font(Typo.note).foregroundStyle(Theme.muted)
                    .plainRow(top: 0, bottom: 2)
                if !embedded {
                    WorktreeDiskCard(scan: scan, totals: Worktrees.totals(scan.worktrees))
                        .plainRow(top: 6, bottom: 4)
                }
                if active.count > 0 { activeBanner.plainRow(top: 6, bottom: 4) }
                if !tidyItems.isEmpty && !scanning { bulkButton.plainRow(top: 6, bottom: 4) }
                if !quietItems.isEmpty && !scanning { quietButton.plainRow(top: 6, bottom: 4) }
                if counts.all > 0 {
                    WorktreeFilterChips(counts: counts, filter: $filter).plainRow(top: 8, bottom: 2, edge: 0)
                }
            }
            if scan.listing {
                skeletonSection(6)
            } else {
                let groups = Worktrees.groups(scan, filter: filter, byAge: byAge)
                if groups.isEmpty {
                    Section {
                        Text(emptyText).font(Typo.md).foregroundStyle(Theme.muted)
                    }
                    .listRowBackground(Theme.card)
                }
                ForEach(groups) { group in repoSection(server, scan, group) }
            }
        } else if let error = model.errors[server.id] {
            Section { errorCard(server, error).plainRow(top: 6, bottom: 6) }
        } else {
            Section {
                Text("Suche Worktrees …").font(Typo.note).foregroundStyle(Theme.muted).plainRow(top: 0, bottom: 2)
                SkeletonBar(height: 120).shimmer().plainRow(top: 6, bottom: 6)
            }
            skeletonSection(6)
        }
    }

    private func repoSection(_ server: Server, _ scan: WorktreeScan, _ group: WorktreeRepoGroup) -> some View {
        let key = WorktreesStore.key(server, group.root)
        let rows = unfolded.contains(key) || group.shown.count <= Self.fold + 1 ? group.shown : Array(group.shown.prefix(Self.fold))
        let rest = group.shown.dropFirst(rows.count)
        return Section {
            if filter == .all, !group.root.isEmpty, let size = group.mainSize {
                mainRow(server, scan, group, size)
            }
            ForEach(rows) { w in row(server, scan, w) }
            if !rest.isEmpty {
                Button {
                    withAnimation { _ = unfolded.insert(key) }
                } label: {
                    HStack(spacing: Gap.s) {
                        Text(filter == .tidy ? String(localized: "\(rest.count) weitere aufräumbare")
                                             : String(localized: "\(rest.count) weitere Worktrees"))
                        Spacer(minLength: Gap.s)
                        Text(Worktrees.bytes(rest.reduce(0) { $0 + ($1.size ?? 0) })).font(Typo.monoSmall)
                        IconView(.chevronDown, size: 13)
                    }
                    .font(Typo.note)
                    .foregroundStyle(Theme.muted)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .listRowBackground(Theme.card)
            }
        } header: {
            WorktreeRepoHeader(group: group, filter: filter, sizing: scan.scanning?.phase == "sizes")
        }
    }

    // MARK: Alle

    @ViewBuilder private var allMachines: some View {
        Section {
            Text(allSummary).font(Typo.note).foregroundStyle(Theme.muted).plainRow(top: 0, bottom: 2)
            if active.count > 0 { activeBanner.plainRow(top: 6, bottom: 4) }
            if !tidyItems.isEmpty && !scanning { bulkButton.plainRow(top: 6, bottom: 4) }
            if !quietItems.isEmpty && !scanning { quietButton.plainRow(top: 6, bottom: 4) }
            if counts.all > 0 {
                WorktreeFilterChips(counts: counts, filter: $filter).plainRow(top: 8, bottom: 2, edge: 0)
            }
        }
        ForEach(shown) { server in machineSection(server) }
    }

    private func machineSection(_ server: Server) -> some View {
        let scan = model.scans[server.id]
        let error = model.errors[server.id]
        return Section {
            if let scan, !scan.listing {
                let groups = Worktrees.groups(scan, filter: filter, byAge: byAge)
                if groups.isEmpty {
                    Text(scan.worktrees.isEmpty ? String(localized: "Keine Worktrees.") : String(localized: "Keine passenden Worktrees."))
                        .font(Typo.md).foregroundStyle(Theme.muted)
                        .listRowBackground(Theme.card)
                }
                ForEach(groups) { group in
                    let key = WorktreesStore.key(server, group.root)
                    repoToggle(group, open: unfolded.contains(key)) {
                        withAnimation { unfolded.formSymmetricDifference([key]) }
                    }
                    if unfolded.contains(key) {
                        if filter == .all, !group.root.isEmpty, let size = group.mainSize {
                            mainRow(server, scan, group, size)
                        }
                        ForEach(group.shown) { w in row(server, scan, w) }
                    }
                }
            } else if scan == nil, let error {
                errorCard(server, error).plainRow(top: 6, bottom: 6)
            } else {
                ForEach(0..<2, id: \.self) { i in skeletonRow(i) }
            }
        } header: {
            WorktreeMachineHeader(server: server, scan: scan, failed: error != nil || herdr.errors[server.id] != nil)
        }
    }

    private func repoToggle(_ group: WorktreeRepoGroup, open: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                RoundedRectangle(cornerRadius: 2, style: .continuous)
                    .fill(group.root.isEmpty ? Theme.dim : Theme.identity(group.name))
                    .frame(width: 3, height: 15)
                VStack(alignment: .leading, spacing: 1) {
                    Text(group.root.isEmpty ? String(localized: "Ohne Repo") : group.name)
                        .font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                    (Text("\(group.shown.count) Worktrees") + Text(verbatim: " · ")
                        + (group.tidy > 0 ? Text("\(group.tidy) aufräumbar").foregroundStyle(Theme.green)
                                          : Text("nichts aufräumbar").foregroundStyle(Theme.dim)))
                        .font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: Gap.s)
                Text(Worktrees.bytes(group.size)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
                IconView(open ? .chevronDown : .chevronRight, size: 13).foregroundStyle(Theme.dim)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Theme.card)
        .accessibilityAddTraits(open ? .isSelected : [])
    }

    // MARK: rows and their actions

    private func mainRow(_ server: Server, _ scan: WorktreeScan, _ group: WorktreeRepoGroup, _ size: Double) -> some View {
        let job = model.artifactJob(server, group.root, group.mainArtifacts)
        let busy = model.isBusy(server, group.root)
        let cleanable = (group.mainHeavy ?? []).reduce(0) { $0 + $1.size } > 0 && job == nil
        return WorktreeMainRow(root: group.root, size: size, heavy: group.mainHeavy ?? [], max: maxSize, job: job, busy: busy,
                               onRetry: { settleArtifacts(server, group.root, retry: true) },
                               onDismiss: { settleArtifacts(server, group.root, retry: false) })
            .listRowInsets(EdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14))
            .listRowBackground(job?.failed == true ? AnyView(WorktreeListRow.background(failed: true)) : AnyView(WorktreeMainRow.background))
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                if cleanable && !busy {
                    Button { cleaning = ArtifactTarget(server: server, root: group.root, title: group.name) } label: {
                        Label("Build-Ordner", icon: .folder)
                    }
                    .tint(Theme.accent)
                }
            }
            .contextMenu {
                Button { UIPasteboard.general.string = group.root } label: { Label("Pfad kopieren", icon: .copy) }
                #if targetEnvironment(macCatalyst)
                if scan.finder == true {
                    Button { reveal(server, group.root) } label: { Label("Im Finder zeigen", icon: .folder) }
                }
                #endif
                if cleanable {
                    Divider()
                    Button { cleaning = ArtifactTarget(server: server, root: group.root, title: group.name) } label: {
                        Label("Build-Ordner …", icon: .folder)
                    }
                }
            }
    }

    private func row(_ server: Server, _ scan: WorktreeScan, _ w: Worktree) -> some View {
        let busy = model.isBusy(server, w.path)
        let job = model.job(server, w)
        let aj = job == nil ? model.artifactJob(server, w.path, w.artifacts) : nil
        let cleanable = !w.isOrphan && w.heavySize > 0
        let target = ArtifactTarget(server: server, root: w.path, title: w.branch ?? w.folderName)
        return WorktreeListRow(worktree: w, max: maxSize, busy: busy, job: job,
                               onRetry: { Task { await settle(server, w, retry: true) } },
                               onDismiss: { Task { await settle(server, w, retry: false) } },
                               artifacts: aj,
                               onArtifactsRetry: { settleArtifacts(server, w.path, retry: true) },
                               onArtifactsDismiss: { settleArtifacts(server, w.path, retry: false) })
            .listRowInsets(EdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14))
            .listRowBackground(WorktreeListRow.background(failed: job?.failed == true || aj?.failed == true))
            .contentShape(Rectangle())
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                if busy || job?.running == true || aj?.going == true {
                    // nothing to do while the server removes it
                } else if job?.failed == true {
                    Button { Task { await settle(server, w, retry: false) } } label: { Label("Verwerfen", icon: .x) }
                        .tint(Theme.dim)
                    Button { Task { await settle(server, w, retry: true) } } label: { Label("Erneut versuchen", icon: .refresh) }
                        .tint(Theme.accent)
                } else if aj?.failed == true {
                    Button { settleArtifacts(server, w.path, retry: false) } label: { Label("Verwerfen", icon: .x) }
                        .tint(Theme.dim)
                    Button { settleArtifacts(server, w.path, retry: true) } label: { Label("Erneut versuchen", icon: .refresh) }
                        .tint(Theme.accent)
                } else if w.missing {
                    Button { prune(server, w) } label: { Label("Aufräumen", systemImage: "sparkles") }
                        .tint(Theme.accent)
                } else {
                    if !w.isOrphan {
                        Button { removing = RemoveTarget(server: server, worktree: w) } label: { Label("Entfernen", icon: .trash) }
                            .tint(Theme.red)
                    }
                    if cleanable {
                        Button { cleaning = target } label: { Label("Build-Ordner", icon: .folder) }
                            .tint(Theme.orange)
                    }
                    Button { Task { await openSpace(server, w) } } label: { Label("Space", systemImage: "square.stack.3d.up") }
                        .tint(Theme.accent)
                }
            }
            .contextMenu {
                if job?.running == true || aj?.going == true {
                    // nothing to do while the server removes it
                } else if job?.failed == true {
                    Button { Task { await settle(server, w, retry: true) } } label: { Label("Erneut versuchen", icon: .refresh) }
                    Button { Task { await settle(server, w, retry: false) } } label: { Label("Verwerfen", icon: .x) }
                } else if aj?.failed == true {
                    Button { settleArtifacts(server, w.path, retry: true) } label: { Label("Erneut versuchen", icon: .refresh) }
                    Button { settleArtifacts(server, w.path, retry: false) } label: { Label("Verwerfen", icon: .x) }
                } else if w.missing {
                    Button { prune(server, w) } label: { Label("Aufräumen", systemImage: "sparkles") }
                } else {
                    Button { Task { await openSpace(server, w) } } label: { Label("Space öffnen", systemImage: "square.stack.3d.up") }
                    Button { UIPasteboard.general.string = w.path } label: { Label("Pfad kopieren", icon: .copy) }
                    #if targetEnvironment(macCatalyst)
                    if scan.finder == true {
                        Button { reveal(server, w.path) } label: { Label("Im Finder zeigen", icon: .folder) }
                    }
                    #endif
                    if cleanable {
                        Divider()
                        Button { cleaning = target } label: { Label("Build-Ordner …", icon: .folder) }
                    }
                    if !w.isOrphan {
                        Divider()
                        Button(role: .destructive) { removing = RemoveTarget(server: server, worktree: w) } label: {
                            Label("Entfernen …", icon: .trash)
                        }
                    }
                }
            }
    }

    /// „N werden entfernt … · X werden frei“: the server removes in the background
    private var activeBanner: some View {
        let running = active
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: Gap.s) {
                Spinner(color: Theme.work, size: 13)
                (Text(running.count == 1 ? String(localized: "1 wird entfernt …") : String(localized: "\(running.count) werden entfernt …"))
                    .fontWeight(.semibold).foregroundStyle(Theme.work)
                    + (running.size > 0
                        ? Text(verbatim: " · ") + Text("\(Worktrees.bytes(running.size)) werden frei").foregroundStyle(Theme.muted)
                        : Text(verbatim: "")))
                    .font(Typo.md)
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

    private var bulkButton: some View {
        let items = tidyItems
        let size = items.reduce(0) { $0 + ($1.worktree.missing ? 0 : ($1.worktree.size ?? 0)) }
        return Button { bulk = BulkRequest(items: items) } label: {
            HStack(spacing: 10) {
                Image(systemName: "checkmark.circle").font(.system(size: 17)).foregroundStyle(Theme.green)
                (Text("\(items.count) aufräumbar").fontWeight(.semibold).foregroundStyle(Theme.fg)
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

    /// „Build-Ordner ruhiger Worktrees …“: node_modules & Co. of worktrees untouched for 14 days – the worktrees stay
    private var quietButton: some View {
        let items = quietItems
        let size = items.reduce(0) { $0 + $1.size }
        return Button { quiet = QuietRequest(items: items) } label: {
            HStack(spacing: 10) {
                IconView(.folder, size: 16).foregroundStyle(Theme.orange)
                (Text("Build-Ordner ruhiger Worktrees").fontWeight(.semibold).foregroundStyle(Theme.fg)
                    + Text(verbatim: " · ")
                    + Text("\(Worktrees.bytes(size)) frei").foregroundStyle(Theme.muted))
                    .font(Typo.md)
                    .lineLimit(1)
                Spacer(minLength: Gap.s)
                Text("Entfernen …").font(Typo.md.weight(.semibold)).foregroundStyle(Theme.accent)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 46)
            .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Radius.lg, style: .continuous).strokeBorder(Theme.border, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(Text("node_modules & Co. von Worktrees, die seit 14 Tagen niemand angefasst hat – die Worktrees bleiben"))
    }

    private func errorCard(_ server: Server, _ error: String) -> some View {
        let tooOld = error == WorktreesStore.tooOldCode
        return VStack(spacing: 10) {
            IconView(.alert, size: 20)
                .foregroundStyle(Theme.orange)
                .frame(width: 44, height: 44)
                .background(Theme.orange.opacity(0.14), in: Circle())
            if tooOld {
                Text("Hollr ist dort zu alt").font(Typo.title).foregroundStyle(Theme.fg)
                Text("Hollr auf diesem Rechner ist zu alt für die Worktree-Übersicht. Aktualisiere Hollr auf \(server.label), dann erscheinen seine Worktrees hier.")
                    .font(Typo.md).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                Button { toolsFor = server } label: { Label("Hollr aktualisieren …", systemImage: "arrow.down.circle") }
                    .buttonStyle(.hollr(.primary))
                    .padding(.top, 4)
            } else {
                Text(error).font(Typo.md).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                Button { Task { await model.load(server) } } label: { Label("Erneut versuchen", icon: .refresh) }
                    .buttonStyle(.hollr(.secondary))
            }
        }
        .frame(maxWidth: .infinity)
        .cardStyle(padding: EdgeInsets(top: 18, leading: 16, bottom: 18, trailing: 16))
    }

    private func skeletonSection(_ n: Int) -> some View {
        Section {
            ForEach(0..<n, id: \.self) { i in skeletonRow(i) }
        } header: {
            SkeletonBar(width: 140, height: 14).shimmer().textCase(nil)
        }
    }

    private func skeletonRow(_ i: Int) -> some View {
        HStack(spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 7) {
                SkeletonBar(width: CGFloat(150 + (i * 37) % 90), height: 12)
                SkeletonBar(width: CGFloat(90 + (i * 23) % 60), height: 10)
            }
            Spacer(minLength: 0)
            SkeletonBar(width: 44, height: 12)
        }
        .padding(.vertical, 6)
        .shimmer()
        .listRowBackground(Theme.card)
    }

    // MARK: texts

    private func summary(_ scan: WorktreeScan) -> String {
        if filter == .tidy {
            return String(localized: "\(counts.tidy) aufräumbar · gemergt oder PR geschlossen, nichts ungespeichert, alles gepusht, in keinem Space offen")
        }
        let repos = Set(scan.worktrees.map(\.repo)).count
        let head = String(localized: "\(counts.all) Worktrees in \(repos) Repos")
        if scan.scanning?.phase == "sizes" { return head + " · " + String(localized: "die Liste steht, die Größen folgen") }
        guard !counts.tools.isEmpty else { return head }
        let tools = ListFormatter.localizedString(byJoining: counts.tools.map { WorktreeTools.label($0.tool) })
        return String(localized: "\(counts.all) Worktrees in \(repos) Repos · von \(tools)")
    }

    private var allSummary: String {
        let sum = Worktrees.totals(Array(lists.joined()))
        var text = String(localized: "\(shown.count) Rechner") + " · "
            + String(localized: "\(Worktrees.bytes(sum.size)) in \(counts.all) Worktrees")
        if sum.tidyCount > 0 {
            text += " · " + String(localized: "\(sum.tidyCount) aufräumbar (\(Worktrees.bytes(sum.tidy)))")
        }
        return text
    }

    private var emptyText: String {
        switch filter {
        case .all: return String(localized: "Keine Worktrees auf diesem Rechner.")
        case .tidy: return String(localized: "Nichts aufräumbar – alles ist in Arbeit, ungespeichert oder nicht gemergt.")
        case .tool: return String(localized: "Keine Worktrees dieser Art.")
        }
    }

    // MARK: work

    /// every 2 s while a machine scans, else every minute (the first load right away)
    private func poll() async {
        await model.load(shown)
        var waited: Double = 0
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(2))
            if Task.isCancelled { return }
            waited += 2
            if model.working(shown) || waited >= 60 {
                waited = 0
                await model.load(shown)
            }
        }
    }

    /// The remove sheet confirmed: the server checks once more and queues it (a refusal is said right away).
    private func confirmRemove(_ target: RemoveTarget, deleteBranch: Bool, force: Bool) {
        Task {
            let refusal = await model.queue(target.server, [target.worktree.path]) {
                _ = try await HollrClient.removeWorktree(target.server, path: target.worktree.path,
                                                         deleteBranch: deleteBranch, force: force)
            }
            if let refusal { notice = Notice(title: String(localized: "Entfernen fehlgeschlagen"), message: refusal) }
        }
    }

    /// „Build-Ordner …“ confirmed: the server checks once more and queues it; the row shows the job
    private func confirmArtifacts(_ target: ArtifactTarget, dirs: [String], force: Bool) {
        Task {
            let refusal = await model.queueArtifacts(target.server, [target.root]) {
                try await HollrClient.removeArtifacts(target.server, root: target.root, dirs: dirs, force: force)
            }
            if let refusal { notice = Notice(title: String(localized: "Build-Ordner entfernen"), message: refusal) }
        }
    }

    /// „Build-Ordner ruhiger Worktrees“ confirmed: one `bulk` per machine, never forced; a refused one fails on its row
    private func confirmQuiet(_ items: [ArtifactQuietItem]) {
        var byServer: [UUID: (server: Server, items: [(root: String, dirs: [String])])] = [:]
        for item in items {
            guard let server = item.server else { continue }
            byServer[server.id, default: (server, [])].items.append((root: item.worktree.path, dirs: item.dirs.map { $0.path ?? $0.name }))
        }
        for (server, list) in byServer.values {
            Task {
                let refusal = await model.queueArtifacts(server, list.map { $0.root }) {
                    try await HollrClient.removeArtifacts(server, items: list)
                }
                if let refusal { notice = Notice(title: String(localized: "Build-Ordner entfernen"), message: refusal) }
            }
        }
    }

    private func settleArtifacts(_ server: Server, _ root: String, retry: Bool) {
        Task {
            if let failure = await model.settleArtifacts(server, root, retry: retry) {
                notice = Notice(title: String(localized: "Build-Ordner entfernen"), message: failure)
            }
        }
    }

    /// „Aufräumbare entfernen“ confirmed: one `bulk` per machine; a refused one comes back as a failed job on its row.
    private func confirmBulk(_ items: [BulkRemoveItem], deleteBranches: Bool) {
        var byServer: [UUID: (server: Server, paths: [String])] = [:]
        for item in items { byServer[item.server.id, default: (item.server, [])].paths.append(item.worktree.path) }
        for (server, paths) in byServer.values {
            Task {
                let refusal = await model.queue(server, paths) {
                    _ = try await HollrClient.removeWorktrees(server, paths: paths, deleteBranch: deleteBranches)
                }
                if let refusal { notice = Notice(title: String(localized: "Entfernen fehlgeschlagen"), message: refusal) }
            }
        }
    }

    /// a failed removal again (the server checks again first) or off its row; a missing worktree's job is its repo's
    /// prune, addressed by the repo
    private func settle(_ server: Server, _ w: Worktree, retry: Bool) async {
        let path = w.missing ? w.repo : w.path
        model.setBusy(server, w.path, true)
        do {
            if retry { try await HollrClient.retryRemoval(server, path: path) } else { try await HollrClient.dismissRemoval(server, path: path) }
        } catch {
            notice = Notice(title: String(localized: "Entfernen fehlgeschlagen"), message: WorktreesStore.message(error))
        }
        await model.load(server)
        model.setBusy(server, w.path, false)
    }

    /// Its space – or one opened on it: through a space of its repo (herdr files it as that repo's worktree), else a
    /// space of its own on the folder.
    private func openSpace(_ server: Server, _ w: Worktree) async {
        if let ws = w.space?.id {
            await show(server, ws: ws)
            return
        }
        model.setBusy(server, w.path, true)
        defer { model.setBusy(server, w.path, false) }
        do {
            var request: [String: Any] = ["cwd": w.path]
            if let via = w.openVia {
                request["op"] = "open"
                request["ws"] = via
            } else {
                request["op"] = "create"
                request["label"] = (w.branch ?? w.path).split(separator: "/").last.map(String.init) ?? w.path
            }
            let r = try await HollrClient.space(server, request)
            await herdr.refresh(server: server)
            await herdr.refreshSpaces([server])
            if let ws = r.ws ?? r.pane.flatMap({ $0.split(separator: ":").first.map(String.init) }) {
                await show(server, ws: ws)
            }
            await model.load(server)
        } catch {
            notice = Notice(title: String(localized: "Space öffnen"), message: WorktreesStore.message(error))
        }
    }

    private func show(_ server: Server, ws: String) async {
        if herdr.spaces[server.id]?.contains(where: { $0.id == ws }) != true { await herdr.refreshSpaces([server]) }
        if let space = herdr.spaces[server.id]?.first(where: { $0.id == ws }) {
            opened = SpaceRoute(server: server, space: space)
        } else {
            notice = Notice(title: String(localized: "Space öffnen"), message: String(localized: "Der Space ist nicht mehr da."))
        }
    }

    /// queues `git worktree prune`: git forgets the repo's worktrees whose folder is already gone
    private func prune(_ server: Server, _ w: Worktree) {
        Task {
            let refusal = await model.queue(server, [w.path]) { try await HollrClient.pruneWorktrees(server, repo: w.repo) }
            if let refusal { notice = Notice(title: String(localized: "Aufräumen"), message: refusal) }
        }
    }

    private func reveal(_ server: Server, _ path: String) {
        Task {
            do { try await HollrClient.revealWorktree(server, path: path) } catch {
                notice = Notice(title: String(localized: "Im Finder zeigen"), message: WorktreesStore.message(error))
            }
        }
    }
}

private extension View {
    /// a row without the card: page background, no separator, the page's margins (`edge` 0 for a row that scrolls
    /// sideways to the screen's edge)
    func plainRow(top: CGFloat, bottom: CGFloat, edge: CGFloat = 0) -> some View {
        listRowInsets(EdgeInsets(top: top, leading: edge, bottom: bottom, trailing: edge))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}
