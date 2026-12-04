import SwiftUI

/// „Aufräumen · Prozesse“ (design next-cleanup-iphone-2; desktop cleanup/Procs.svelte): what takes the memory of a
/// machine and what of it is likely left over. On top the memory (in use / available / swap, the pressure as colour,
/// the bar split by group), then the processes that matter, grouped: Agenten, Dev-Server, Browser für Tests, Container
/// (the Docker tab cleans them up) and Sonstige große. Leftovers are marked and filterable („Verwaist“). One machine
/// shows its list, several one section per machine with their groups folded. The list is read every 4 s while the tab
/// is visible (Pause stops it). Nothing ends by itself: „Beenden“ confirms first and names exactly what ends; SIGTERM
/// runs on the server in the background, a failure stays on its row and only then offers SIGKILL – after a second
/// confirmation.
struct ProcsTab: View {
    let servers: [Server]
    @Environment(HerdrStore.self) private var herdr
    @Environment(\.scenePhase) private var scenePhase
    @State private var model = ProcsStore()
    @State private var filter: ProcFilter = .all
    @State private var paused = false
    /// `server|group` opened under several machines
    @State private var open: Set<String> = []
    @State private var ending: EndRequest?
    @State private var opened: SpaceRoute?
    @State private var toolsFor: Server?
    @State private var notice: WorktreesView.Notice?

    init(servers: [Server]) {
        self.servers = servers
    }

    struct EndRequest: Identifiable {
        let server: Server
        let entry: ProcEntry
        let kill: Bool
        var id: String { "\(ProcsStore.key(server, entry.pid))|\(kill)" }
    }

    private static let poll: Duration = .seconds(4)

    private var only: Server? { servers.count == 1 ? servers.first : nil }
    private var lists: [[ProcEntry]] { servers.map { model.entries($0) } }
    private var counts: ProcCounts {
        var c = Procs.counts(Array(lists.joined()))
        c.groups[.containers] = servers.reduce(0) { $0 + (model.scans[$1.id]?.containers.count ?? 0) }
        return c
    }
    private var leftovers: [ProcEntry] { lists.joined().filter { $0.leftover != nil } }
    /// bytes of the biggest entry on the page: the bars' 100 %
    private var maxRss: Double {
        let entries = lists.joined().map(\.rss)
        let stacks = servers.flatMap { model.scans[$0.id]?.containers.map(\.rss) ?? [] }
        return Swift.max(1, (entries + stacks).max() ?? 0)
    }

    var body: some View {
        List {
            Section {
                summary.gitPlainRow(top: 0, bottom: 2)
                if let only {
                    if let scan = model.scans[only.id] {
                        ProcMemoryCard(scan: scan, machine: only.label).gitPlainRow(top: 6, bottom: 4)
                    } else if model.errors[only.id] == nil {
                        SkeletonBar(height: 104).shimmer().gitPlainRow(top: 6, bottom: 4)
                    }
                }
                ProcFilterChips(counts: counts, filter: $filter).gitPlainRow(top: 8, bottom: 2)
            }
            if let only {
                machinePage(only)
            } else {
                ForEach(servers) { server in machineSection(server) }
            }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .themedList()
        .refreshable { await model.load(servers) }
        .task(id: servers.map(\.id)) { await pollLoop() }
        .sheet(item: $ending) { request in
            ProcEndSheet(entry: request.entry, kill: request.kill, onConfirm: { end(request) },
                         onSpace: request.entry.space == nil ? nil : { Task { await openSpace(request.server, request.entry) } })
        }
        .navigationDestination(item: $opened) { SpaceDetailView(server: $0.server, space: $0.space) }
        .navigationDestination(item: $toolsFor) { ToolsView(server: $0) }
        .alert(notice?.title ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("OK") { notice = nil }
        } message: {
            Text(notice?.message ?? "")
        }
    }

    // MARK: top

    private var summary: some View {
        HStack(spacing: Gap.s) {
            Group {
                if leftovers.isEmpty {
                    Text("Speicher und Prozesse") + Text(verbatim: " · ") + Text("nichts verwaist")
                        + Text(verbatim: " · ") + Text("nichts endet von selbst")
                } else {
                    Text("Speicher und Prozesse") + Text(verbatim: " · ")
                        + Text("\(String(leftovers.count)) verwaist (\(Worktrees.bytes(Procs.leftoverRss(leftovers))))").foregroundStyle(Theme.red)
                        + Text(verbatim: " · ") + Text("nichts endet von selbst")
                }
            }
            .font(Typo.note)
            .foregroundStyle(Theme.muted)
            .onTapGesture { if !leftovers.isEmpty { withAnimation { filter = .leftover } } }
            Spacer(minLength: Gap.s)
            Button { paused.toggle() } label: {
                Label(paused ? String(localized: "Weiter") : String(localized: "Pause"), systemImage: paused ? "play.fill" : "pause.fill")
            }
            .buttonStyle(.hollr(.ghost, small: true))
            .accessibilityAddTraits(paused ? .isSelected : [])
        }
    }

    // MARK: one machine

    @ViewBuilder private func machinePage(_ server: Server) -> some View {
        if let scan = model.scans[server.id] {
            let groups = shownGroups(server, scan)
            if groups.isEmpty {
                Section {
                    Text(emptyText).font(Typo.md).foregroundStyle(Theme.muted)
                }
                .listRowBackground(Theme.card)
            }
            ForEach(groups) { g in
                Section {
                    rows(server, scan, g)
                } header: {
                    groupHead(scan, g)
                }
            }
        } else if let error = model.errors[server.id] {
            Section { errorCard(server, error).gitPlainRow(top: 6, bottom: 6) }
        } else {
            Section {
                ForEach(0..<4, id: \.self) { i in skeletonRow(i) }
            } header: {
                SkeletonBar(width: 160, height: 14).shimmer().textCase(nil)
            }
        }
    }

    /// the groups with something to show under the filter; Container while stacks run (Alle and Container only)
    private func shownGroups(_ server: Server, _ scan: ProcsScan) -> [ProcGroupView] {
        let containersOn = filter == .all || filter == .group(.containers)
        return Procs.groups(entries: model.entries(server), sums: scan.groups, filter: filter).filter { g in
            g.id == .containers ? containersOn && (!scan.containers.isEmpty || (only != nil && g.rss > 0)) : !g.rows.isEmpty
        }
    }

    @ViewBuilder private func rows(_ server: Server, _ scan: ProcsScan, _ g: ProcGroupView) -> some View {
        if g.id == .containers {
            if scan.containers.isEmpty {
                Text("Keine Container.").font(Typo.note).foregroundStyle(Theme.muted).listRowBackground(Theme.card)
            }
            ForEach(scan.containers) { c in
                ProcStackRow(stack: c, max: maxRss)
                    .listRowInsets(EdgeInsets(top: 9, leading: 14, bottom: 9, trailing: 14))
                    .listRowBackground(Theme.card)
            }
            if let vm = scan.dockerVm {
                Text("Docker-VM belegt \(Worktrees.bytes(vm)) auf diesem Rechner").font(Typo.sm).foregroundStyle(Theme.dim)
                    .listRowBackground(Theme.card)
            }
        } else {
            ForEach(g.rows) { e in row(server, e) }
        }
    }

    private func groupHead(_ scan: ProcsScan, _ g: ProcGroupView) -> some View {
        HStack(spacing: Gap.s) {
            RoundedRectangle(cornerRadius: 2, style: .continuous).fill(g.id.color).frame(width: 3, height: 15)
            Text(g.id.label).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
            Spacer(minLength: Gap.s)
            (Text(verbatim: count(scan, g)) + Text(verbatim: " · ")
                + Text(Worktrees.bytes(g.rss)).fontWeight(.semibold).foregroundStyle(Theme.fg))
                .font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
        }
        .textCase(nil)
        .accessibilityElement(children: .combine)
    }

    /// „3 Prozesse“, the containers' „5 Container“
    private func count(_ scan: ProcsScan, _ g: ProcGroupView) -> String {
        if g.id == .containers {
            return String(localized: "\(String(scan.containers.reduce(0) { $0 + $1.containers })) Container")
        }
        return g.count == 1 ? String(localized: "1 Prozess") : String(localized: "\(String(g.count)) Prozesse")
    }

    // MARK: several machines

    private func machineSection(_ server: Server) -> some View {
        let scan = model.scans[server.id]
        let error = model.errors[server.id]
        return Section {
            if let scan {
                let groups = shownGroups(server, scan)
                if groups.isEmpty {
                    Text(emptyText).font(Typo.note).foregroundStyle(Theme.muted).listRowBackground(Theme.card)
                }
                ForEach(groups) { g in
                    let key = "\(server.id.uuidString)|\(g.id.rawValue)"
                    groupToggle(scan, g, open: open.contains(key)) {
                        withAnimation { open.formSymmetricDifference([key]) }
                    }
                    if open.contains(key) { rows(server, scan, g) }
                }
            } else if let error {
                errorCard(server, error).gitPlainRow(top: 6, bottom: 6)
            } else {
                skeletonRow(0)
            }
        } header: {
            machineHead(server, scan, failed: error != nil || herdr.errors[server.id] != nil)
        }
    }

    private func machineHead(_ server: Server, _ scan: ProcsScan?, failed: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: Gap.s) {
                Circle().fill(failed ? Theme.red : Theme.green).frame(width: 7, height: 7)
                Text(verbatim: server.label).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                Spacer(minLength: Gap.s)
                if let m = scan?.memory {
                    (Text("\(Worktrees.bytes(m.used)) belegt") + Text(verbatim: " · ")
                        + Text("\(Worktrees.bytes(m.available)) verfügbar").fontWeight(.semibold)
                        .foregroundStyle(m.pressure == "critical" ? Theme.red : m.pressure == "warn" ? Theme.orange : Theme.fg))
                        .font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                }
            }
            if let scan, scan.memory.total > 0 {
                GeometryReader { geo in
                    HStack(spacing: 0) {
                        ForEach(ProcGroup.allCases, id: \.self) { g in
                            Rectangle().fill(g.color).frame(width: geo.size.width * CGFloat(scan.sum(g).rss / scan.memory.total))
                        }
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

    private func groupToggle(_ scan: ProcsScan, _ g: ProcGroupView, open: Bool, action: @escaping () -> Void) -> some View {
        let left = g.rows.filter { $0.leftover != nil }.count
        return Button(action: action) {
            HStack(spacing: 10) {
                RoundedRectangle(cornerRadius: 2, style: .continuous).fill(g.id.color).frame(width: 3, height: 15)
                VStack(alignment: .leading, spacing: 1) {
                    Text(g.id.label).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                    (Text(verbatim: count(scan, g))
                        + (left > 0 ? Text(verbatim: " · ") + Text("\(String(left)) verwaist").foregroundStyle(Theme.red) : Text(verbatim: "")))
                        .font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: Gap.s)
                Text(Worktrees.bytes(g.rss)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
                IconView(open ? .chevronDown : .chevronRight, size: 13).foregroundStyle(Theme.dim)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Theme.card)
        .accessibilityAddTraits(open ? .isSelected : [])
    }

    // MARK: a row and its actions

    private func row(_ server: Server, _ e: ProcEntry) -> some View {
        let busy = model.isBusy(server, e.pid)
        let lock = Procs.protection(e)
        let failed = e.job?.phase == "failed"
        return ProcListRow(entry: e, max: maxRss, busy: busy,
                           onSpace: { Task { await openSpace(server, e) } },
                           onRetry: { retry(server, e) },
                           onKill: { ending = EndRequest(server: server, entry: e, kill: true) },
                           onDismiss: { dismissJob(server, e) })
            .listRowInsets(EdgeInsets(top: 9, leading: 14, bottom: 9, trailing: 14))
            .listRowBackground(WorktreeListRow.background(failed: failed))
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                if busy || e.job?.phase == "ending" || e.job?.phase == "done" {
                    // nothing to do while the server ends it
                } else if failed {
                    Button { dismissJob(server, e) } label: { Label("Ausblenden", icon: .x) }
                        .tint(Theme.dim)
                    Button { ending = EndRequest(server: server, entry: e, kill: true) } label: { Label("Hart beenden", icon: .stop) }
                        .tint(Theme.red)
                    Button { retry(server, e) } label: { Label("Nochmal", icon: .refresh) }
                        .tint(Theme.accent)
                } else if lock == nil {
                    Button { ending = EndRequest(server: server, entry: e, kill: false) } label: { Label("Beenden", icon: .stop) }
                        .tint(Theme.red)
                }
            }
            .contextMenu {
                if let lock {
                    Label(lock, icon: .key)
                }
                if e.space != nil {
                    Button { Task { await openSpace(server, e) } } label: { Label("Space öffnen", systemImage: "square.stack.3d.up") }
                }
                Button { UIPasteboard.general.string = e.command } label: { Label("Befehl kopieren", icon: .copy) }
                if e.job == nil && lock == nil {
                    Divider()
                    Button(role: .destructive) { ending = EndRequest(server: server, entry: e, kill: false) } label: {
                        Label("Beenden …", icon: .stop)
                    }
                } else if failed {
                    Divider()
                    Button(role: .destructive) { ending = EndRequest(server: server, entry: e, kill: true) } label: {
                        Label("Hart beenden …", icon: .stop)
                    }
                }
            }
    }

    // MARK: states

    private var emptyText: String {
        filter == .leftover ? String(localized: "Nichts verwaist – jeder Prozess gehört zu einem offenen Space, einem Terminal oder einer App.")
                            : String(localized: "Nichts in dieser Gruppe.")
    }

    private func errorCard(_ server: Server, _ error: String) -> some View {
        GitProcErrorCard(server: server, error: error,
                         tooOldText: String(localized: "Hollr auf diesem Rechner ist zu alt für die Prozess-Übersicht."),
                         onUpdate: { toolsFor = server },
                         onRetry: { Task { await model.load(server) } })
    }

    private func skeletonRow(_ i: Int) -> some View {
        HStack(spacing: Gap.m) {
            SkeletonBar(width: 24, height: 24)
            VStack(alignment: .leading, spacing: 7) {
                SkeletonBar(width: CGFloat(140 + (i * 37) % 90), height: 12)
                SkeletonBar(width: CGFloat(90 + (i * 23) % 60), height: 10)
            }
            Spacer(minLength: 0)
            SkeletonBar(width: 52, height: 12)
        }
        .padding(.vertical, 6)
        .shimmer()
        .listRowBackground(Theme.card)
    }

    // MARK: work

    /// every 4 s while the tab is visible and not paused (the first load right away)
    private func pollLoop() async {
        await model.load(servers)
        while !Task.isCancelled {
            try? await Task.sleep(for: Self.poll)
            if Task.isCancelled { return }
            if !paused && scenePhase == .active { await model.load(servers) }
        }
    }

    /// the sheet closed at once; the server signals in the background and the row shows it
    private func end(_ request: EndRequest) {
        Task {
            if let refusal = await model.end(request.server, request.entry, kill: request.kill) {
                notice = WorktreesView.Notice(title: String(localized: "Beenden fehlgeschlagen"), message: refusal)
            }
        }
    }

    /// „Nochmal“: SIGTERM again
    private func retry(_ server: Server, _ e: ProcEntry) {
        Task {
            if let refusal = await model.end(server, e, kill: false) {
                notice = WorktreesView.Notice(title: String(localized: "Beenden fehlgeschlagen"), message: refusal)
            }
        }
    }

    private func dismissJob(_ server: Server, _ e: ProcEntry) {
        Task {
            if let failure = await model.dismiss(server, e) {
                notice = WorktreesView.Notice(title: String(localized: "Ausblenden"), message: failure)
            }
        }
    }

    /// its pane's space – the space the process belongs to
    private func openSpace(_ server: Server, _ e: ProcEntry) async {
        guard let id = e.space?.id else { return }
        if herdr.spaces[server.id]?.contains(where: { $0.id == id }) != true { await herdr.refreshSpaces([server]) }
        if let space = herdr.spaces[server.id]?.first(where: { $0.id == id }) {
            opened = SpaceRoute(server: server, space: space)
        } else {
            notice = WorktreesView.Notice(title: String(localized: "Space öffnen"), message: String(localized: "Der Space ist nicht mehr da."))
        }
    }
}
