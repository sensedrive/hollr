import SwiftUI

/// „Aufräumen“ (design next-cleanup-iphone): what eats a machine's disk and memory, and what can go. Pinned on top,
/// shared by every tab: the machine pills (Alle · one machine), the disk card (free of total, what Worktrees, Docker
/// and the caches take, their aufräumbar part striped; under „Alle“ one line per machine) and the tabs Worktrees ·
/// Docker · Caches · Git · Prozesse with what each takes. Below, the tab's own list. The scans run on the servers in
/// the background; the page asks every 2 s while one runs or a job goes (Worktrees, Docker, Caches), else every minute.
/// Nothing goes by itself: every removal is confirmed and then runs as a job on its row. Mehr › „Aufräumen“ on the
/// iPhone, Einstellungen on iPad/Mac.
struct CleanupView: View {
    @Environment(ServerStore.self) private var store
    @State private var model = CleanupStore()
    @State private var worktrees = WorktreesStore()
    /// the machine shown: a server id, "all" for every machine; "" (never picked) = the first
    @AppStorage("cleanup.machine") private var machine = ""
    /// the tab shown last on this device
    @AppStorage("cleanup.tab") private var tab: CleanupTab = .worktrees

    /// the one machine shown, nil under „Alle“
    private var only: Server? {
        guard store.servers.count > 1 else { return store.servers.first }
        if machine == "all" { return nil }
        return store.servers.first { $0.id.uuidString == machine } ?? store.servers.first
    }

    private var shown: [Server] { only.map { [$0] } ?? store.servers }

    private func diskState(_ server: Server) -> CleanupDiskState {
        Cleanup.diskState(docker: model.docker[server.id], caches: model.caches[server.id], worktrees: worktrees.scans[server.id])
    }

    private func scanning(_ server: Server) -> Bool {
        model.scanning(server) || worktrees.scans[server.id]?.scanning != nil
    }

    /// something on the shown machines is being scanned or removed: ask again in 2 s
    private var working: Bool { model.working(shown) || worktrees.working(shown) }

    var body: some View {
        VStack(spacing: 0) {
            header
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Theme.bg)
        .navigationTitle("Aufräumen")
        .navigationBarTitleDisplayMode(.large)
        .toolbar { toolbar }
        .task(id: shown.map(\.id)) { await poll() }
    }

    /// Worktrees embedded has no refresh of its own: the shell's button rescans it (Docker and Caches bring theirs)
    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            if tab != .worktrees {
                EmptyView()
            } else if shown.contains(where: { worktrees.scans[$0.id]?.scanning != nil }) {
                Spinner(color: Theme.accent, size: 18)
                    .frame(width: 32, height: 32)
                    .accessibilityLabel("Prüft …")
            } else {
                Button { Task { await worktrees.load(shown, rescan: true) } } label: { Image(.refresh) }
                    .accessibilityLabel("Neu prüfen")
            }
        }
    }

    // MARK: pinned head

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            if store.servers.count > 1 {
                WorktreeMachinePills(servers: store.servers, selection: $machine, current: only)
                    .contentMargins(.horizontal, 16, for: .scrollContent)
            }
            Group {
                if let only {
                    CleanupDiskCard(server: only, state: diskState(only), busy: scanning(only),
                                    failed: model.error(only, .docker) != nil && model.error(only, .caches) != nil
                                        && worktrees.errors[only.id] != nil)
                } else {
                    CleanupDiskLines(rows: shown.map { CleanupDiskLines.Row(server: $0, state: diskState($0)) })
                }
            }
            .padding(.horizontal, 16)
            CleanupTabBar(selection: $tab, sizes: Cleanup.tabSizes(shown.map { diskState($0) }))
        }
        .padding(.top, 2)
    }

    // MARK: the tab

    @ViewBuilder private var content: some View {
        switch tab {
        case .worktrees: WorktreesView(embedded: true, servers: shown, model: worktrees)
        case .docker: DockerTab(servers: shown, model: model)
        case .caches: CachesTab(servers: shown, model: model)
        case .git: GitTab(servers: shown)
        case .procs: ProcsTab(servers: shown)
        }
    }

    // MARK: work

    /// every 2 s while something scans or a job goes, else every minute (the first load right away)
    private func poll() async {
        await loadAll()
        var waited: Double = 0
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(2))
            if Task.isCancelled { return }
            waited += 2
            if working || waited >= 60 {
                waited = 0
                await loadAll()
            }
        }
    }

    private func loadAll() async {
        let servers = shown
        await model.load(servers)
        await worktrees.load(servers)
    }
}

/// One machine's volume: its name, free of total, when it was checked (or „prüft …“), one bar – Worktrees, Docker,
/// Caches, each with its aufräumbar part striped, the rest of what is used – and the legend.
struct CleanupDiskCard: View {
    let server: Server
    let state: CleanupDiskState
    var busy = false
    /// the machine doesn't answer: say so instead of a skeleton that never fills
    var failed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
                if let disk = state.disk {
                    let low = disk.total > 0 && disk.free / disk.total < 0.15
                    (Text(verbatim: Cleanup.volumeName(disk, machine: server.label)).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.fg)
                        + Text(verbatim: " · ")
                        + Text("\(Worktrees.bytes(disk.free)) frei").fontWeight(.semibold).foregroundStyle(low ? Theme.orange : Theme.fg)
                        + Text(verbatim: " ")
                        + Text("von \(Worktrees.bytes(disk.total))"))
                        .font(Typo.note)
                        .foregroundStyle(Theme.muted)
                        .lineLimit(1)
                } else {
                    Text(verbatim: server.label).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                }
                Spacer(minLength: 0)
                if busy {
                    HStack(spacing: 6) {
                        Circle().fill(Theme.work).frame(width: 6, height: 6)
                        Text("prüft …")
                    }
                    .font(Typo.sm)
                    .foregroundStyle(Theme.work)
                } else if let at = state.at {
                    Text(RelativeTime.string(at)).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                }
            }
            if let disk = state.disk {
                CleanupDiskBar(disk: disk, parts: state.parts, height: 8).padding(.top, 9)
                legend(disk).padding(.top, 8)
            } else if failed {
                Text("nicht erreichbar").font(Typo.sm).foregroundStyle(Theme.orange).padding(.top, 6)
            } else {
                SkeletonBar(height: 8).shimmer().padding(.top, 9)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle(padding: EdgeInsets(top: 12, leading: 14, bottom: 11, trailing: 14))
    }

    private func legend(_ disk: WorktreeDisk) -> some View {
        let bar = Cleanup.diskBar(disk, state.parts)
        return InboxChipFlow(spacing: 12) {
            ForEach(state.parts.filter { $0.size > 0 }, id: \.tab) { p in
                item(p.tab.label, Worktrees.bytes(p.size)) { CleanupDiskBar.color(p.tab) }
            }
            if state.tidy > 0 {
                item(String(localized: "aufräumbar"), Worktrees.bytes(state.tidy), tint: Theme.green) { WorktreeStripes(color: Theme.dim) }
            }
            item(String(localized: "Rest"), Worktrees.bytes(bar.rest)) { Theme.dim.opacity(0.55) }
            item(String(localized: "frei"), Worktrees.bytes(disk.free)) { Theme.wash(0.08) }
        }
    }

    private func item<Swatch: View>(_ label: String, _ value: String, tint: Color = Theme.fg, @ViewBuilder swatch: () -> Swatch) -> some View {
        HStack(spacing: 6) {
            swatch().frame(width: 9, height: 9).clipShape(RoundedRectangle(cornerRadius: 3, style: .continuous))
            Text(label).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
            Text(verbatim: value).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(tint).lineLimit(1)
        }
    }
}

/// The bar of a disk: each category (its aufräumbar part striped), the rest of what is used, free.
struct CleanupDiskBar: View {
    let disk: WorktreeDisk
    let parts: [CleanupDiskPart]
    var height: CGFloat = 8

    static func color(_ tab: CleanupTab) -> Color {
        switch tab {
        case .worktrees: return Theme.orange
        case .docker: return Theme.blue
        default: return Theme.purple
        }
    }

    var body: some View {
        let bar = Cleanup.diskBar(disk, parts)
        GeometryReader { geo in
            let part = { (bytes: Double) -> CGFloat in
                disk.total > 0 ? geo.size.width * CGFloat(Swift.max(0, bytes) / disk.total) : 0
            }
            HStack(spacing: 0) {
                ForEach(bar.parts, id: \.tab) { p in
                    Rectangle().fill(Self.color(p.tab)).frame(width: part(p.size - p.tidy))
                    WorktreeStripes(color: Self.color(p.tab)).frame(width: part(p.tidy))
                }
                Rectangle().fill(Theme.dim.opacity(0.55)).frame(width: part(bar.rest))
                Spacer(minLength: 0)
            }
        }
        .frame(height: height)
        .background(Theme.wash(0.08))
        .clipShape(RoundedRectangle(cornerRadius: height / 2 + 1, style: .continuous))
        .accessibilityHidden(true)
    }
}

/// „Alle“: one line per machine – its name, free of total and a thin bar.
struct CleanupDiskLines: View {
    struct Row: Identifiable {
        let server: Server
        let state: CleanupDiskState

        var id: UUID { server.id }
    }

    let rows: [Row]

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            ForEach(rows) { row in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
                        Text(verbatim: row.server.label).font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                        Spacer(minLength: Gap.s)
                        if let disk = row.state.disk {
                            let low = disk.total > 0 && disk.free / disk.total < 0.15
                            (Text("\(Worktrees.bytes(disk.free)) frei").fontWeight(.semibold).foregroundStyle(low ? Theme.orange : Theme.fg)
                                + Text(verbatim: " ")
                                + Text("von \(Worktrees.bytes(disk.total))"))
                                .font(Typo.sm)
                                .foregroundStyle(Theme.muted)
                                .lineLimit(1)
                        }
                    }
                    if let disk = row.state.disk {
                        CleanupDiskBar(disk: disk, parts: row.state.parts, height: 5)
                    } else {
                        SkeletonBar(height: 5).shimmer()
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle(padding: EdgeInsets(top: 11, leading: 14, bottom: 12, trailing: 14))
    }
}

/// Worktrees · Docker · Caches · Git · Prozesse, each with what it takes on the shown machines.
struct CleanupTabBar: View {
    @Binding var selection: CleanupTab
    let sizes: [CleanupTab: Double]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 20) {
                ForEach(CleanupTab.allCases) { tab in item(tab) }
            }
        }
        .contentMargins(.horizontal, 16, for: .scrollContent)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.border).frame(height: 1) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Aufräumen")
    }

    private func item(_ tab: CleanupTab) -> some View {
        let on = selection == tab
        return Button {
            selection = tab
        } label: {
            HStack(spacing: 6) {
                Image(systemName: tab.symbol).font(.system(size: 14, weight: .medium))
                Text(tab.label).font(Typo.md.weight(on ? .semibold : .medium)).lineLimit(1)
                if let size = sizes[tab], size > 0 {
                    Text(Worktrees.bytes(size)).font(Typo.monoXS).foregroundStyle(on ? Theme.muted : Theme.dim)
                }
            }
            .foregroundStyle(on ? Theme.fg : Theme.muted)
            .frame(height: 40)
            .overlay(alignment: .bottom) {
                if on { Rectangle().fill(Theme.accent).frame(height: 2) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? [.isSelected, .isButton] : .isButton)
    }
}
