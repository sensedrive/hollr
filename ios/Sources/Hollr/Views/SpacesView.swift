import SwiftUI

struct SpaceRoute: Hashable {
    let server: Server
    let space: Space
}

/// The most urgent state among a space's agent panes as their dots show it (waits for you → new result → working →
/// ready; a seen result is ready, one marked unread new); herdr's own space state when no agent runs there.
@MainActor func urgentStatus(of space: Space, in refs: [AgentRef], herdr: HerdrStore) -> String {
    let rank: [String: Int] = ["blocked": 0, "done": 1, "working": 2, "idle": 3]
    let statuses: [String] = refs.filter { $0.pane.pane.hasPrefix(space.id + ":") && $0.pane.agent != nil }
        .map { herdr.shownStatus($0) }
    return statuses.min { (rank[$0] ?? 4) < (rank[$1] ?? 4) } ?? space.status
}

/// The Spaces tab: „Spaces · Chats · Läufe & Grills“. Spaces: herdr's spaces per server (SpacesSidebar) – repos with
/// their worktrees nested below, standalone workspaces; spaces hidden with „Verstecken“ fold into „Versteckt“ at the
/// end of their server. Chats (only with `onChat`, the Hollr Next shell): the omp chats without a project. Läufe &
/// Grills: the spaces Hollr opened for Sandcastle runs and grills, by where they stand (LaeufeGrillsView).
struct SpacesView: View {
    /// opens a chat (its agent id) – the Chats segment shows only when set
    var onChat: ((String) -> Void)? = nil
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @State private var newSpace = UserDefaults.standard.string(forKey: "hollrSheet") == "newspace"
    @State private var closing: Space?
    @State private var closingServer: Server?
    /// „Öffnen“ from a context menu
    @State private var opened: SpaceRoute?
    @State private var hideError: String?
    /// „Versteckt“ unfolded – this device only, like the desktop app's sidebar
    @AppStorage("spaces.hiddenOpen") private var hiddenOpen = false
    /// „Anordnen“: drag spaces and worktrees into the order every device shows
    @State private var arranging = false
    /// the segment shown – this device only
    @AppStorage("spaces.mode") private var storedMode = Mode.spaces

    enum Mode: String {
        case spaces, chats, laeufe
    }

    /// the Chats segment only where the shell has no Chats tab of its own
    private var mode: Mode { storedMode == .chats && onChat == nil ? .spaces : storedMode }

    var body: some View {
        VStack(spacing: 0) {
            segments
                .padding(.horizontal, Gap.l)
                .padding(.bottom, Gap.s)
            switch mode {
            case .spaces: spacesList
            case .chats:
                if let onChat {
                    ChatsView(onOpen: onChat, onStarted: { server, pane in
                        Task { await herdr.started(server, pane: pane) }
                        onChat("\(server.id.uuidString)|\(pane)")
                    })
                }
            case .laeufe: LaeufeGrillsView()
            }
        }
        .background(Theme.bg)
        .navigationTitle("Spaces")
        .toolbar {
            if mode == .spaces {
                ToolbarItem(placement: .topBarLeading) {
                    Button(arranging ? String(localized: "Fertig") : String(localized: "Anordnen")) {
                        withAnimation { arranging.toggle() }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { newSpace = true } label: { Image(.plus) }
                        .buttonStyle(.icon())
                        .accessibilityLabel("Neuer Space")
                }
            }
        }
        .sheet(isPresented: $newSpace) { NewSpaceView() }
        .modifier(CloseSpaceModifier(server: closingServer ?? store.servers.first ?? Server.placeholder, space: $closing))
        .navigationDestination(for: SpaceRoute.self) { SpaceDetailView(server: $0.server, space: $0.space) }
        .navigationDestination(item: $opened) { SpaceDetailView(server: $0.server, space: $0.space) }
        .alert("Fehler", isPresented: Binding(get: { hideError != nil }, set: { if !$0 { hideError = nil } })) {
            Button("OK") { hideError = nil }
        } message: { Text(hideError ?? "") }
        .task {
            while !Task.isCancelled {
                await herdr.refreshSpaces(store.servers)
                // the live feed refreshes spaces on every change – git state too (the server watches the
                // spaces' repos); this is the safety net for a server without a live feed or a change it missed
                let allLive = store.servers.allSatisfy { herdr.live.contains($0.id) }
                try? await Task.sleep(for: .seconds(allLive ? 30 : 10))
            }
        }
    }

    /// „Spaces · Chats · Läufe & Grills 4“ – the count: runs and grills that wait or still go, on every machine
    private var segments: some View {
        let by = LaeufeStore.shared.sections(store.servers, herdr: herdr)
        let going = [HollrSection.waiting, .active, .review].reduce(0) { $0 + (by[$1]?.count ?? 0) }
        var options: [(value: Mode, title: String)] = [(.spaces, String(localized: "Spaces"))]
        if onChat != nil { options.append((.chats, String(localized: "Chats"))) }
        options.append((.laeufe, going > 0 ? String(localized: "Läufe & Grills \(going)") : String(localized: "Läufe & Grills")))
        return Segmented(label: String(localized: "Ansicht"), options: options,
                         selection: Binding(get: { mode }, set: { storedMode = $0; if $0 != .spaces { arranging = false } }))
            .frame(maxWidth: .infinity)
    }

    private var spacesList: some View {
        List {
            ForEach(store.servers) { server in
                if arranging {
                    SpacesArrangeSection(server: server, dot: serverColor(server), onReorder: { reorder(server, $0) })
                } else {
                    SpacesSection(server: server, dot: serverColor(server), hiddenOpen: $hiddenOpen,
                                  onOpen: { opened = SpaceRoute(server: server, space: $0) },
                                  onClose: { closingServer = server; closing = $0 },
                                  onHide: { setHidden(server, $0, $1) },
                                  onUnread: { markUnread(server, $0) })
                }
            }
        }
        // the drag handles only while arranging: swipe actions and links work as before otherwise
        .environment(\.editMode, .constant(arranging ? .active : .inactive))
        .themedList()
        .refreshable { await herdr.refreshSpaces(store.servers) }
    }

    /// „Verstecken“ / „Zurückholen“ – the list changes right away and goes back on an error, which shows
    private func setHidden(_ server: Server, _ space: Space, _ hidden: Bool) {
        Task {
            do {
                try await herdr.setHidden(server, ws: space.id, hidden: hidden)
            } catch {
                hideError = error.localizedDescription
            }
        }
    }

    /// „Als ungelesen markieren“ for every session of the space – shown as new on every device until opened
    private func markUnread(_ server: Server, _ space: Space) {
        let refs = herdr.agents(on: server).filter { $0.workspaceId == space.id && $0.pane.agent != nil }
        Task {
            do {
                try await herdr.markUnread(refs)
            } catch {
                hideError = error.localizedDescription
            }
        }
    }

    /// A dragged order: on the server, so every device shows it (like the desktop sidebar)
    private func reorder(_ server: Server, _ change: SharedChange) {
        Task {
            do {
                try await herdr.patchShared(server, [change])
            } catch {
                hideError = error.localizedDescription
            }
        }
    }

    /// server status dot: green once its spaces loaded, red on an error, grey while connecting
    private func serverColor(_ server: Server) -> Color {
        if herdr.errors[server.id] != nil { return Theme.red }
        return herdr.spaces[server.id] == nil ? Theme.dim : Theme.live
    }

    /// repo main checkout first, its worktrees nested below; other workspaces standalone. Every space lands in
    /// exactly one group – two main checkouts of the same repo don't both get its worktrees.
    static func group(_ spaces: [Space]) -> [(key: String, spaces: [Space])] {
        var groups: [(key: String, spaces: [Space])] = []
        var placed = Set<String>()
        for space in spaces where !space.isWorktree && placed.insert(space.id).inserted {
            let worktrees = spaces.filter { $0.isWorktree && $0.repo != nil && $0.repo == space.repo && placed.insert($0.id).inserted }
            groups.append((space.id, [space] + worktrees))
        }
        for orphan in spaces where placed.insert(orphan.id).inserted { groups.append((orphan.id, [orphan])) }
        return groups
    }

    /// One server's section as rows: loading placeholders, the main rows (not hidden or waiting for you, in the
    /// dragged order, worktrees nested; the spaces Hollr opened for runs and grills are in „Läufe & Grills“), „Versteckt“
    /// and – unfolded – the hidden ones. One flat list with ids unique in the whole List (`scope` = the server): a
    /// SwiftUI List whose diff sees an id twice, or rows that come and go through `if`s next to moving ones, crashes
    /// UICollectionView ("invalid number of items", bad moves/deletes).
    static func rows(_ spaces: [Space]?, status: (Space) -> String, order: SharedState?, hiddenOpen: Bool,
                     scope: String) -> [SpaceListRow] {
        var out: [SpaceListRow] = []
        if spaces == nil {
            for i in 0..<5 { out.append(SpaceListRow(id: "\(scope)|skeleton|\(i)", kind: .skeleton(i))) }
        }
        var seen = Set<String>()
        let unique: [Space] = (spaces ?? []).filter { seen.insert($0.id).inserted }
        let shown = HiddenSpaces.shown(unique, status: status)
        let groups = SharedOrder.groups(group(shown.filter { $0.origin == nil }), in: order)
        var listed = Set<String>()
        for group in groups {
            for space in group.spaces where listed.insert(space.id).inserted {
                out.append(SpaceListRow(id: "\(scope)|\(space.id)", kind: .space(space, nested: space.id != group.key)))
            }
        }
        if unique.isEmpty { out.append(SpaceListRow(id: "\(scope)|loading", kind: .loading)) }
        let hidden: [Space] = HiddenSpaces.hidden(unique).filter { !$0.isChats && !listed.contains($0.id) }
        if !hidden.isEmpty {
            out.append(SpaceListRow(id: "\(scope)|hidden", kind: .hiddenToggle(hidden.count)))
            if hiddenOpen {
                for space in hidden { out.append(SpaceListRow(id: "\(scope)|hidden|\(space.id)", kind: .hidden(space))) }
            }
        }
        return out
    }
}

/// A row of a server's spaces section (SpacesView.rows). Every kind is exactly one row.
struct SpaceListRow: Identifiable, Equatable {
    enum Kind: Equatable {
        case skeleton(Int)
        case space(Space, nested: Bool)
        case loading
        /// how many are hidden
        case hiddenToggle(Int)
        case hidden(Space)
    }
    let id: String
    let kind: Kind
}

/// One server's spaces: the main list (not hidden, or hidden but waiting for you), then „Versteckt“ with the hidden
/// ones below while unfolded. Unfolding doesn't bring them back; opening one keeps it hidden.
private struct SpacesSection: View {
    let server: Server
    let dot: Color
    @Binding var hiddenOpen: Bool
    let onOpen: (Space) -> Void
    let onClose: (Space) -> Void
    /// (space, hidden)
    let onHide: (Space, Bool) -> Void
    let onUnread: (Space) -> Void
    @Environment(HerdrStore.self) private var herdr

    private var spaces: [Space] { herdr.spaces[server.id] ?? [] }
    private var refs: [AgentRef] { herdr.agents(on: server) }

    var body: some View {
        let refs = refs
        let rows = SpacesView.rows(herdr.spaces[server.id], status: { urgentStatus(of: $0, in: refs, herdr: herdr) },
                                   order: herdr.shared[server.id], hiddenOpen: hiddenOpen, scope: server.id.uuidString)
        Section {
            ForEach(rows) { row in self.row(row, refs: refs) }
                .listRowBackground(Theme.card)
        } header: {
            SectionHeader(title: server.label, dot: dot)
        }
    }

    @ViewBuilder private func row(_ row: SpaceListRow, refs: [AgentRef]) -> some View {
        switch row.kind {
        case let .skeleton(i): skeleton(i)
        case .loading: Text("Lade …").foregroundStyle(Theme.muted)
        case let .hiddenToggle(count): HiddenToggle(count: count, open: $hiddenOpen)
        case let .space(space, nested): visibleRow(space, status: urgentStatus(of: space, in: refs, herdr: herdr), nested: nested)
        case let .hidden(space): hiddenRow(space, status: urgentStatus(of: space, in: refs, herdr: herdr))
        }
    }

    private func skeleton(_ i: Int) -> some View {
        HStack(spacing: 10) {
            SkeletonBar(width: CGFloat([170, 220, 140, 200, 160][i % 5]), height: 14)
            Spacer()
            SkeletonBar(width: 36, height: 10)
        }
        .padding(.vertical, Gap.xs)
        .shimmer()
    }

    private func visibleRow(_ space: Space, status: String, nested: Bool) -> some View {
        NavigationLink(value: SpaceRoute(server: server, space: space)) {
            SpaceRow(space: space, status: status, nested: nested)
        }
        .swipeActions {
            Button(role: .destructive) { onClose(space) } label: { Label("Schließen", icon: .x) }
            if !space.isHidden && space.isHideable {
                Button { onHide(space, true) } label: { Label("Verstecken", icon: .eyeSlash) }
                    .tint(Theme.dim)
            }
        }
        .contextMenu {
            if refs.contains(where: { $0.workspaceId == space.id && $0.pane.agent != nil }) {
                Button { onUnread(space) } label: { Label("Als ungelesen markieren", systemImage: "circle.fill") }
            }
            if space.isHidden {
                Button { onHide(space, false) } label: { Label("Zurückholen", icon: .arrowUp) }
            } else if space.isHideable {
                Button { onHide(space, true) } label: { Label("Verstecken", icon: .eyeSlash) }
            }
            Button(role: .destructive) { onClose(space) } label: { Label("Schließen", icon: .x) }
        }
    }

    private func hiddenRow(_ space: Space, status: String) -> some View {
        NavigationLink(value: SpaceRoute(server: server, space: space)) {
            SpaceRow(space: space, status: status, nested: false).opacity(0.6)
        }
        .swipeActions {
            Button(role: .destructive) { onClose(space) } label: { Label("Beenden", icon: .stop) }
            Button { onHide(space, false) } label: { Label("Zurückholen", icon: .arrowUp) }
                .tint(Theme.accent)
        }
        .contextMenu {
            Button { onOpen(space) } label: { Label("Öffnen", icon: .chevronRight) }
            Button { onHide(space, false) } label: { Label("Zurückholen", icon: .arrowUp) }
            Button(role: .destructive) { onClose(space) } label: { Label("Space beenden", icon: .stop) }
        }
    }
}

/// „Anordnen“ for one server: its spaces (a repo with its worktrees counts as one) and, per repo, its worktrees –
/// dragged into the order the server keeps for every device (`spaceOrder`, `worktreeOrder`).
private struct SpacesArrangeSection: View {
    let server: Server
    let dot: Color
    let onReorder: (SharedChange) -> Void
    @Environment(HerdrStore.self) private var herdr

    /// what the main list shows, in its order
    private var groups: [(key: String, spaces: [Space])] {
        let refs = herdr.agents(on: server)
        let shown = HiddenSpaces.shown(herdr.spaces[server.id] ?? []) { urgentStatus(of: $0, in: refs, herdr: herdr) }
        return SharedOrder.groups(SpacesView.group(shown.filter { $0.origin == nil }), in: herdr.shared[server.id])
    }

    /// ids unique in the whole List: the same space id ("w1") exists on every server
    private func items(_ spaces: [Space]) -> [ArrangeItem] {
        spaces.map { ArrangeItem(id: "\(server.id.uuidString)|\($0.id)", space: $0) }
    }

    var body: some View {
        let groups = groups
        Section {
            ForEach(items(groups.map { $0.spaces[0] })) { item in
                SpaceRow(space: item.space, status: "idle", nested: false)
            }
            .onMove { from, to in
                var ids = groups.map(\.key)
                ids.move(fromOffsets: from, toOffset: to)
                onReorder(.spaceOrder(ids))
            }
            .listRowBackground(Theme.card)
        } header: {
            SectionHeader(title: server.label, dot: dot)
        }
        ForEach(items(repos(groups))) { repo in
            worktrees(repo.space, trees: trees(of: repo.space.id, in: groups))
        }
    }

    /// repos with two or more worktrees (one alone has nothing to arrange)
    private func repos(_ groups: [(key: String, spaces: [Space])]) -> [Space] {
        groups.filter { $0.spaces.count > 2 }.map { $0.spaces[0] }
    }

    private func trees(of repo: String, in groups: [(key: String, spaces: [Space])]) -> [Space] {
        guard let group = groups.first(where: { $0.key == repo }) else { return [] }
        return Array(group.spaces.dropFirst())
    }

    private func worktrees(_ repo: Space, trees: [Space]) -> some View {
        Section {
            ForEach(items(trees)) { item in
                SpaceRow(space: item.space, status: "idle", nested: false)
            }
            .onMove { from, to in
                var ids = trees.map(\.id)
                ids.move(fromOffsets: from, toOffset: to)
                onReorder(.worktreeOrder(repo.id, ids))
            }
            .listRowBackground(Theme.card)
        } header: {
            SectionHeader(title: String(localized: "\(repo.label) · Worktrees"))
        }
    }
}

private struct ArrangeItem: Identifiable {
    let id: String
    let space: Space
}

/// „Versteckt“ at the end of a server's spaces: quiet, with the count; folds the hidden spaces in and out.
private struct HiddenToggle: View {
    let count: Int
    @Binding var open: Bool

    var body: some View {
        Button { open.toggle() } label: {
            HStack(spacing: Gap.s) {
                IconView(open ? .chevronDown : .chevronRight, size: 12)
                Text("Versteckt")
                Text(verbatim: "\(count)").font(Typo.monoXS)
                Spacer(minLength: Gap.s)
                Text("läuft weiter").font(Typo.sm)
            }
            .font(Typo.note)
            .foregroundStyle(Theme.dim)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(String(localized: "Versteckt: \(count)"))
        .accessibilityHint(open ? String(localized: "Zuklappen – sie bleiben versteckt") : String(localized: "Zeigen – sie bleiben versteckt"))
    }
}

/// One space in the list (molecule SpaceRow): a dot only while something happens (working / waits / new result),
/// the name, the git state quietly on the right; worktrees indented with a muted name.
struct SpaceRow: View {
    let space: Space
    let status: String
    let nested: Bool

    var body: some View {
        let state = PaneState(status: status)
        HStack(spacing: 10) {
            Group {
                if state == .working || state == .blocked || state == .result {
                    StatusDot(state, size: 7, pulse: state == .working)
                }
            }
            .frame(width: 9)
            Text(space.label)
                .font(nested ? Typo.note : Typo.md)
                .foregroundStyle(nested ? Theme.muted : Theme.fg)
                .lineLimit(1)
            if space.missing == true {
                Text("Ordner fehlt").font(Typo.sm).foregroundStyle(Theme.warn)
            }
            Spacer(minLength: Gap.s)
            if let git = space.git, git.dirty > 0 || git.ahead > 0 || git.behind > 0 {
                HStack(spacing: 6) {
                    if git.dirty > 0 { Text(verbatim: "*\(git.dirty)") }
                    if git.ahead > 0 { Text(verbatim: "↑\(git.ahead)") }
                    if git.behind > 0 { Text(verbatim: "↓\(git.behind)") }
                }
                .font(Typo.monoXS)
                .foregroundStyle(Theme.dim)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(String(localized: "\(git.dirty) geändert, \(git.ahead) voraus, \(git.behind) zurück"))
            }
        }
        .padding(.leading, nested ? 19 : 0)
        .accessibilityElement(children: .combine)
    }
}

/// One space (screen Space): head with Git & Dateien and Worktree anlegen, meta line, its sessions, worktrees and
/// uncommitted changes.
struct SpaceDetailView: View {
    let server: Server
    let space: Space
    @State private var closing: Space?
    @State private var newWorktree = false
    @State private var git: GitPanel.Tab?
    @State private var openedDebugTab = false
    @State private var changes: ChangesResponse?
    @State private var changesError: String?
    @Environment(HerdrStore.self) private var herdr
    @Environment(SessionStore.self) private var sessions
    @Environment(\.dismiss) private var dismiss

    private static let changesShown = 8

    /// the space as herdr reports it now (its git state changes while the page is open)
    private var current: Space { herdr.spaces[server.id]?.first { $0.id == space.id } ?? space }
    private var allRefs: [AgentRef] { herdr.agents(on: server) }
    /// its sessions, the tabs in the order dragged on any device
    private var refs: [AgentRef] {
        let own: [AgentRef] = allRefs.filter { $0.pane.pane.hasPrefix(space.id + ":") }
        return SharedOrder.ordered(own, saved: herdr.tabOrder(server, ws: space.id)) { $0.tabId }
    }
    private var worktrees: [Space] {
        guard !current.isWorktree, let repo = current.repo else { return [] }
        let all: [Space] = (herdr.spaces[server.id] ?? []).filter { $0.isWorktree && $0.repo == repo }
        return SharedOrder.worktrees(all, saved: herdr.shared[server.id]?.worktreeOrder[current.id])
    }

    /// uncommitted files, each once (unstaged first – that's what an agent just changed)
    private var changedFiles: [(file: FileChange, staged: Bool)] {
        guard let changes else { return [] }
        var seen = Set<String>()
        return (changes.unstaged.map { (file: $0, staged: false) } + changes.staged.map { (file: $0, staged: true) })
            .filter { seen.insert($0.file.path).inserted }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Gap.m) {
                actions
                meta
                SectionHeader(title: String(localized: "Sitzungen"), trailing: "\(refs.count)")
                sessionList
                if !worktrees.isEmpty {
                    SectionHeader(title: String(localized: "Worktrees"), trailing: "\(worktrees.count)")
                    Rows {
                        ForEach(worktrees) { worktree in
                            NavigationLink(value: SpaceRoute(server: server, space: worktree)) {
                                WorktreeRow(space: worktree, status: urgentStatus(of: worktree, in: allRefs, herdr: herdr))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                if let git = current.git { changesSection(branch: git.branch) }
            }
            .padding(.horizontal, Gap.l)
            .padding(.bottom, Gap.xl)
        }
        .themedPage()
        .navigationTitle(current.label)
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button(role: .destructive) { closing = current } label: {
                        Label(current.isWorktree ? "Schließen / Worktree löschen …" : "Space schließen …", icon: .trash)
                    }
                } label: { Image(.more).foregroundStyle(Theme.muted) }
                .accessibilityLabel("Mehr")
            }
        }
        .navigationDestination(item: $git) { GitPanel(server: server, space: current, tab: $0) }
        .sheet(isPresented: $newWorktree) { NewSpaceView(preselectedRepo: current) }
        .modifier(CloseSpaceModifier(server: server, space: $closing, onClosed: { dismiss() }))
        .refreshable {
            await herdr.refreshSpaces([server])
            await loadChanges()
        }
        .task(id: current.git) { await loadChanges() }
        .onAppear { Diagnostics.shared.note("space open \(space.id) on \(server.label)") }
        .onDisappear { Diagnostics.shared.note("space closed \(space.id)") }
        .onAppear {
            // debug: open the git panel on a tab right away
            guard !openedDebugTab else { return }
            openedDebugTab = true
            git = GitPanel.Tab(rawValue: UserDefaults.standard.integer(forKey: "hollrSpaceTab"))
        }
    }

    private var actions: some View {
        HStack(spacing: Gap.s) {
            Button { git = (current.git?.dirty ?? 0) > 0 ? .changes : .files } label: {
                Label("Git & Dateien", icon: .branch)
            }
            .buttonStyle(.hollr(.secondary))
            if !current.isWorktree && current.git != nil {
                Button { newWorktree = true } label: { Label("Worktree anlegen", icon: .plus) }
                    .buttonStyle(.hollr(.primary))
            }
        }
    }

    /// branch · changes, server, path (space__meta); the last commit below
    private var meta: some View {
        VStack(alignment: .leading, spacing: Gap.xs) {
            MetaFlow {
                if let git = current.git {
                    HStack(spacing: 6) {
                        IconView(.branch, size: 13)
                        Text(gitSummary(git))
                    }
                }
                HStack(spacing: 6) {
                    IconView(.server, size: 13)
                    Text(server.label)
                }
                Text(current.root).font(Typo.monoSmall).lineLimit(2).truncationMode(.head)
            }
            .font(Typo.sm)
            .foregroundStyle(Theme.muted)
            if let commit = current.git?.lastCommit {
                Text("\(commit.subject) · \(RelativeTime.string(commit.at))")
                    .font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
            }
        }
    }

    private func gitSummary(_ git: GitSummary) -> String {
        [git.branch,
         git.dirty > 0 ? String(localized: "\(git.dirty) geändert") : nil,
         git.ahead > 0 ? String(localized: "\(git.ahead) voraus") : nil,
         git.behind > 0 ? String(localized: "\(git.behind) zurück") : nil]
            .compactMap { $0 }.joined(separator: " · ")
    }

    @ViewBuilder private var sessionList: some View {
        if refs.isEmpty {
            Text("Keine Panes").font(Typo.md).foregroundStyle(Theme.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
                .cardStyle()
        } else {
            VStack(spacing: 0) {
                ForEach(refs) { ref in
                    NavigationLink(value: ref.id) {
                        SpaceSessionRow(ref: ref, status: herdr.shownStatus(ref), branch: current.git?.branch,
                                        live: sessions.sessions[ref.id]?.isLive == true)
                    }
                    .buttonStyle(.plain)
                }
            }
            .cardStyle(padding: EdgeInsets(top: Gap.xs, leading: Gap.xs, bottom: Gap.xs, trailing: Gap.xs))
        }
    }

    @ViewBuilder private func changesSection(branch: String) -> some View {
        let files = changedFiles
        SectionHeader(title: String(localized: "Änderungen auf \(branch)"), trailing: changes.map { _ in "\(files.count)" })
        if let changesError, changes == nil {
            Text(changesError).font(Typo.sm).foregroundStyle(Theme.warn)
        } else if changes == nil {
            Rows {
                ForEach(0..<3, id: \.self) { i in
                    HStack(spacing: 10) {
                        SkeletonBar(width: 10, height: 10)
                        SkeletonBar(width: CGFloat([200, 140, 170][i]), height: 10)
                        Spacer()
                    }
                    .padding(.vertical, Gap.s).padding(.horizontal, 14)
                    .frame(minHeight: Metric.touch)
                    .shimmer()
                }
            }
        } else if files.isEmpty {
            Text("Alles committet.").font(Typo.md).foregroundStyle(Theme.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
                .cardStyle()
        } else {
            Rows {
                ForEach(files.prefix(Self.changesShown), id: \.file.path) { item in
                    NavigationLink {
                        DiffScreen(server: server, space: current, source: .file(path: item.file.path, staged: item.staged),
                                   title: item.file.name)
                    } label: {
                        ChangeRow(status: item.file.status, path: item.file.path, add: item.file.add, del: item.file.del)
                    }
                    .buttonStyle(.plain)
                }
                if files.count > Self.changesShown {
                    Button { git = .changes } label: {
                        HStack {
                            Text("Alle \(files.count) Änderungen ansehen").font(Typo.note)
                            Spacer()
                            IconView(.chevronRight, size: 14).foregroundStyle(Theme.dim)
                        }
                        .foregroundStyle(Theme.accent)
                        .padding(.horizontal, 14)
                        .frame(minHeight: Metric.touch)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func loadChanges() async {
        guard current.git != nil else { return }
        do {
            changes = try await HollrClient.fs(server, ["op": "changes", "ws": space.id], as: ChangesResponse.self)
            changesError = nil
        } catch {
            changesError = error.localizedDescription
        }
    }
}

/// A session of the space (molecule WorkRow): agent badge, status dot + name, branch, coloured state + detail.
private struct SpaceSessionRow: View {
    let ref: AgentRef
    /// as the dots show it (HerdrStore.shownStatus)
    let status: String
    let branch: String?
    let live: Bool

    var body: some View {
        let shell = ref.pane.agent == nil
        let detail = ref.pane.title.trimmingCharacters(in: .whitespaces)
        HStack(spacing: 10) {
            AgentBadge(pane: ref.pane)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: Gap.s) {
                    StatusDot(status: status, agent: !shell, size: 7, pulse: status == "working")
                    Text(ref.title).font(Typo.md.weight(.semibold)).lineLimit(1)
                    if live {
                        IconView(.activity, size: 12).foregroundStyle(Theme.live).symbolEffect(.variableColor.iterative)
                    } else if ref.pane.live {
                        IconView(.activity, size: 11).foregroundStyle(Theme.live.opacity(0.7))
                    }
                    Spacer(minLength: Gap.xs)
                    if let branch {
                        Text(branch).font(Typo.monoXS).foregroundStyle(Theme.dim).lineLimit(1).truncationMode(.middle)
                    }
                }
                Group {
                    if shell {
                        Text("Terminal").foregroundStyle(Theme.muted)
                    } else if detail.isEmpty || detail == ref.title {
                        Text(Theme.statusLabel(status)).foregroundStyle(Theme.statusColor(status))
                    } else {
                        Text(Theme.statusLabel(status)).foregroundStyle(Theme.statusColor(status))
                            + Text(verbatim: " · \(detail)").foregroundStyle(Theme.muted)
                    }
                }
                .font(Typo.sm)
                .lineLimit(1)
            }
        }
        .padding(Gap.s)
        .frame(minHeight: Metric.touch)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// A worktree of the repo (space__wt): status dot, name, branch dim, chevron.
private struct WorktreeRow: View {
    let space: Space
    let status: String

    var body: some View {
        HStack(spacing: 10) {
            StatusDot(status: status, size: 7, pulse: status == "working").frame(width: 9)
            Group {
                if let branch = space.git?.branch {
                    Text(space.label).font(Typo.md.weight(.semibold))
                        + Text(verbatim: " \(branch)").font(Typo.sm).foregroundStyle(Theme.dim)
                } else {
                    Text(space.label).font(Typo.md.weight(.semibold))
                }
            }
            .lineLimit(1)
            Spacer(minLength: Gap.s)
            IconView(.chevronRight, size: 15).foregroundStyle(Theme.dim)
        }
        .padding(.vertical, 10).padding(.horizontal, 14)
        .frame(minHeight: Metric.touch)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Items side by side, wrapping onto the next line when the width runs out (flex-wrap of space__meta).
private struct MetaFlow: Layout {
    var spacing: CGFloat = Gap.l
    var lineSpacing: CGFloat = Gap.xs

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let frames = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let width = frames.map(\.maxX).max() ?? 0
        let height = frames.map(\.maxY).max() ?? 0
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (frame, view) in zip(arrange(width: bounds.width, subviews: subviews), subviews) {
            view.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                       proposal: ProposedViewSize(frame.size))
        }
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> [CGRect] {
        var frames: [CGRect] = []
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0
        for view in subviews {
            var size = view.sizeThatFits(ProposedViewSize(width: width, height: nil))
            size.width = min(size.width, width)
            if x > 0, x + size.width > width {
                x = 0
                y += line + lineSpacing
                line = 0
            }
            frames.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width + spacing
            line = max(line, size.height)
        }
        return frames
    }
}
