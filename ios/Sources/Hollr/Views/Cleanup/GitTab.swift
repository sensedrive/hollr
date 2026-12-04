import SwiftUI

/// „Aufräumen · Git“ (design next-cleanup-iphone-2; desktop cleanup/Git.svelte): per machine, one section per repo it
/// knows with what keeps a project tidy – remote branches whose work is done, local branches merged or with their
/// upstream gone, stashes, .git, GitHub Actions storage, open PRs untouched for two weeks. The scan runs on the server
/// in the background (`git fetch --prune`, `gh`); the tab asks every 2 s while it or a job runs, else every minute.
/// Nothing goes by itself: every delete is confirmed (a second time where something would be lost), then runs as a job
/// on its row – a failure stays there with the output and „Erneut versuchen“. Several machines: one block each.
struct GitTab: View {
    let servers: [Server]
    @State private var model = GitCleanStore()
    @State private var filter: GitFilter = .all
    /// a repo folded or unfolded by hand (`server|root`); otherwise open when something is aufräumbar
    @State private var toggled: [String: Bool] = [:]
    /// „+ N Repos ohne Auffälliges“ opened
    @State private var showQuiet = false
    /// `server|kind|root`: aufräumbare remote branches all shown, the ones that stay shown
    @State private var unfolded: Set<String> = []
    @State private var ask: GitAskRequest?
    @State private var toolsFor: Server?
    @State private var notice: WorktreesView.Notice?
    @Environment(\.openURL) private var openURL

    init(servers: [Server]) {
        self.servers = servers
    }

    /// aufräumbare remote branches shown before „+ N weitere“
    private static let fold = 8
    private var many: Bool { servers.count > 1 }
    private var all: [GitRepo] { servers.flatMap { model.scans[$0.id]?.repos ?? [] } }
    private var counts: [GitFilter: Int] { GitClean.counts(all) }
    private var scanning: Bool { servers.contains { model.scans[$0.id]?.scanning != nil } }

    var body: some View {
        List {
            Section {
                summary.gitPlainRow(top: 0, bottom: 2)
                let going = model.going(servers)
                if going > 0 { runningBanner(going).gitPlainRow(top: 6, bottom: 4) }
                if !all.isEmpty {
                    GitFilterChips(counts: counts, filter: $filter).gitPlainRow(top: 8, bottom: 2)
                }
            }
            ForEach(servers) { server in machine(server) }
        }
        .listStyle(.insetGrouped)
        .listSectionSpacing(.compact)
        .themedList()
        .refreshable { await model.load(servers, rescan: true) }
        .task(id: servers.map(\.id)) { await poll() }
        .sheet(item: $ask) { request in
            GitConfirmSheet(request: request) { run in confirm(request, run) }
        }
        .navigationDestination(item: $toolsFor) { ToolsView(server: $0) }
        .alert(notice?.title ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("OK") { notice = nil }
        } message: {
            Text(notice?.message ?? "")
        }
    }

    // MARK: top

    private var summary: some View {
        Group {
            if all.isEmpty {
                Text(scanning ? String(localized: "prüft …") : String(localized: "Branches, Stashes, .git und Actions-Speicher je Repo"))
            } else {
                let tidy = counts[.tidy, default: 0]
                line(Text("\(String(all.count)) Repos"), green: tidy > 0 ? String(localized: "\(String(tidy)) aufräumbar") : nil)
                    + Text(verbatim: " · ")
                    + Text("nichts geht von selbst – jede Löschung läuft nach Bestätigung im Hintergrund")
            }
        }
        .font(Typo.note)
        .foregroundStyle(Theme.muted)
    }

    private func runningBanner(_ n: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: Gap.s) {
                Spinner(color: Theme.work, size: 13)
                Text("\(String(n)) laufen …").font(Typo.md.weight(.semibold)).foregroundStyle(Theme.work)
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

    // MARK: one machine

    @ViewBuilder private func machine(_ server: Server) -> some View {
        let scan = model.scans[server.id]
        let error = model.errors[server.id]
        if many || scan?.scanning != nil {
            Section {
                EmptyView()
            } header: {
                HStack(spacing: Gap.s) {
                    if many {
                        Circle().fill(error != nil ? Theme.red : Theme.green).frame(width: 7, height: 7)
                        Text(verbatim: server.label).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                    }
                    Spacer(minLength: Gap.s)
                    if let p = scan?.scanning {
                        Text(p.total > 0 ? String(localized: "prüft \(p.repo ?? "") … \(String(p.done)) von \(String(p.total))")
                                         : String(localized: "prüft …"))
                            .font(Typo.sm).foregroundStyle(Theme.work).lineLimit(1)
                    }
                }
                .textCase(nil)
            }
        }
        if let error, scan == nil {
            Section {
                GitProcErrorCard(server: server, error: error,
                                 tooOldText: String(localized: "Hollr auf diesem Rechner ist zu alt für „Aufräumen“."),
                                 onUpdate: { toolsFor = server },
                                 onRetry: { Task { await model.load(server) } })
                    .gitPlainRow(top: 6, bottom: 6)
            }
        } else if let scan, !(scan.at == nil && scan.repos.isEmpty) {
            if scan.repos.isEmpty {
                Section {
                    Text("Keine Git-Repos auf diesem Rechner gefunden.").font(Typo.md).foregroundStyle(Theme.muted)
                }
                .listRowBackground(Theme.card)
            } else {
                let shown = GitClean.shownRepos(scan.repos, filter: filter, quiet: showQuiet)
                ForEach(shown) { repo in repoBlock(server, repo) }
                if filter == .all && shown.count < scan.repos.count {
                    Section {
                        Button { withAnimation { showQuiet = true } } label: {
                            Text("+ \(String(scan.repos.count - shown.count)) Repos ohne Auffälliges")
                                .font(Typo.note).foregroundStyle(Theme.muted)
                        }
                        .buttonStyle(.plain)
                        .gitPlainRow(top: 4, bottom: 4)
                    }
                }
            }
        } else {
            Section {
                ForEach(0..<4, id: \.self) { i in
                    HStack(spacing: 14) {
                        SkeletonBar(width: 26, height: 26)
                        SkeletonBar(width: CGFloat(120 + i * 40), height: 13)
                        Spacer(minLength: 0)
                    }
                    .shimmer()
                    .listRowBackground(Theme.card)
                }
            }
        }
    }

    private func isOpen(_ server: Server, _ repo: GitRepo, tidy: Int) -> Bool {
        toggled["\(server.id.uuidString)|\(repo.root)"] ?? (filter != .all || tidy > 0)
    }

    // MARK: one repo

    @ViewBuilder private func repoBlock(_ server: Server, _ r: GitRepo) -> some View {
        let tidy = GitClean.repoTidy(r)
        let open = isOpen(server, r, tidy: tidy.total)
        let s = GitClean.repoSections(r, filter)
        Section {
            GitRepoHead(repo: r, tidy: tidy.total, open: open) {
                let key = "\(server.id.uuidString)|\(r.root)"
                withAnimation { toggled[key] = !open }
            }
            .gitPlainRow(top: 14, bottom: 2, edge: 4)
            if open {
                if r.fetchError != nil || r.ghError != nil {
                    Label {
                        fetchWarning(r)
                    } icon: {
                        IconView(.alert, size: 13)
                    }
                    .labelStyle(GapLabelStyle(spacing: 6))
                    .font(Typo.sm)
                    .foregroundStyle(Theme.orange)
                    .gitPlainRow(top: 2, bottom: 2, edge: 4)
                }
                if s.isEmpty {
                    Text(filter == .tidy ? String(localized: "Nichts aufzuräumen.") : String(localized: "Nichts in dieser Auswahl."))
                        .font(Typo.note).foregroundStyle(Theme.muted)
                        .gitPlainRow(top: 4, bottom: 4, edge: 4)
                }
            }
        }
        if open {
            if !s.remote.isEmpty { remoteSection(server, r, s, tidy) }
            if !s.local.isEmpty { localSection(server, r, s, tidy) }
            if !s.stashes.isEmpty { stashSection(server, r, s, tidy) }
            if let o = s.objects { objectsSection(server, r, o) }
            if let a = s.actions { actionsSection(server, r, a, tidy) }
            if !s.stalePrs.isEmpty { prsSection(s.stalePrs) }
            if let slug = r.slug, filter == .all, r.remote.isEmpty, r.actions == nil, let url = URL(string: "https://github.com/\(slug)") {
                Section {
                    Button { openURL(url) } label: { Label(slug, icon: .external) }
                        .buttonStyle(.plain)
                        .foregroundStyle(Theme.accent)
                        .font(Typo.note)
                        .gitPlainRow(top: 2, bottom: 2, edge: 4)
                }
            }
        }
    }

    // MARK: remote branches

    private func remoteSection(_ server: Server, _ r: GitRepo, _ s: GitSections, _ tidy: GitTidy) -> some View {
        let allKey = "\(server.id.uuidString)|tidy|\(r.root)"
        let keepKey = "\(server.id.uuidString)|keep|\(r.root)"
        let shownTidy = unfolded.contains(allKey) || s.remoteTidy.count <= Self.fold + 1 ? s.remoteTidy : Array(s.remoteTidy.prefix(Self.fold))
        let showKeep = unfolded.contains(keepKey) || s.remoteKeep.count <= 2
        return Section {
            ForEach(shownTidy) { b in remoteRow(server, r, b) }
            if shownTidy.count < s.remoteTidy.count {
                foldRow(String(localized: "+ \(String(s.remoteTidy.count - shownTidy.count)) weitere aufräumbare"),
                        String(localized: "PR gemergt oder geschlossen, oder in main enthalten")) { _ = unfolded.insert(allKey) }
            }
            if !s.remoteKeep.isEmpty {
                if showKeep {
                    ForEach(s.remoteKeep) { b in remoteRow(server, r, b) }
                } else {
                    foldRow(String(localized: "+ \(String(s.remoteKeep.count)), die bleiben"),
                            GitClean.keepCounts(s.remoteKeep).map { GitClean.keepText($0.reason, $0.count) }.joined(separator: ", ")) {
                        _ = unfolded.insert(keepKey)
                    }
                }
            }
        } header: {
            GitSubHead(icon: "arrow.up.circle", title: String(localized: "Remote-Branches auf origin")) {
                line(Text("\(String(r.remote.count)) auf origin"),
                     green: tidy.remote.isEmpty ? nil : String(localized: "\(String(tidy.remote.count)) aufräumbar"),
                     dim: r.fetchError == nil ? String(localized: "geholt \(RelativeTime.string(r.at))") : nil)
            } trailing: {
                if !tidy.remote.isEmpty {
                    Button { ask = GitAskRequest(server: server, repo: r, ask: .remote(tidy.remote), machine: machineLabel(server)) } label: {
                        Label(String(localized: "\(String(tidy.remote.count)) auf GitHub löschen …"), icon: .trash)
                    }
                    .buttonStyle(.hollr(.secondary, small: true))
                }
            }
        }
    }

    private func remoteRow(_ server: Server, _ r: GitRepo, _ b: GitRemoteBranch) -> some View {
        let job = model.job(server, .remote, r.root, b.name, b.job)
        let busy = model.isBusy(server, .remote, r.root, b.name)
        let deletable = !b.protected && job == nil
        return GitEntryRow(tone: b.tidy ? Theme.green : Theme.dim, name: b.name, right: RelativeTime.string(b.date), job: job, busy: busy,
                           onRetry: { settle(server, r, .remote, b.name, retry: true) },
                           onDismiss: { settle(server, r, .remote, b.name, retry: false) }) {
            if b.protected { Pill(text: String(localized: "geschützt")) }
            if let pr = b.pr {
                GitLinkPill(text: prText(pr), tint: prTint(pr), url: pr.url)
            } else if b.merged && !b.protected {
                Pill(text: String(localized: "in main enthalten"), tint: Theme.green)
            }
            if !b.tidy && !b.protected && job == nil && b.pr?.state != "open" {
                Pill(text: GitClean.reasonText(b), tint: Theme.orange)
            }
        } meta: {
            Text(verbatim: b.author)
            Text(verbatim: b.subject).truncationMode(.tail)
        }
        .gitRowCard(failed: job?.failed == true)
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if deletable {
                Button { ask = GitAskRequest(server: server, repo: r, ask: .remote([b]), machine: machineLabel(server)) } label: {
                    Label(b.tidy ? String(localized: "Löschen") : String(localized: "Trotzdem …"), icon: .trash)
                }
                .tint(b.tidy ? Theme.red : Theme.orange)
            }
        }
        .contextMenu {
            if let url = b.pr?.url.flatMap({ URL(string: $0) }) {
                Button { openURL(url) } label: { Label("PR auf GitHub öffnen", icon: .external) }
            }
            Button { UIPasteboard.general.string = b.name } label: { Label("Namen kopieren", icon: .copy) }
            if deletable {
                Divider()
                Button(role: .destructive) { ask = GitAskRequest(server: server, repo: r, ask: .remote([b]), machine: machineLabel(server)) } label: {
                    Label(b.tidy ? String(localized: "Auf GitHub löschen") : String(localized: "Trotzdem löschen …"), icon: .trash)
                }
            }
        }
    }

    // MARK: local branches

    private func localSection(_ server: Server, _ r: GitRepo, _ s: GitSections, _ tidy: GitTidy) -> some View {
        Section {
            ForEach(s.local) { b in localRow(server, r, b) }
        } header: {
            GitSubHead(icon: "arrow.triangle.branch", title: String(localized: "Lokale Branches")) {
                line(Text(verbatim: String(r.local.count)),
                     green: tidy.local.isEmpty ? nil : String(localized: "\(String(tidy.local.count)) aufräumbar"))
            } trailing: {
                if tidy.local.count > 1 {
                    Button { ask = GitAskRequest(server: server, repo: r, ask: .local(tidy.local), machine: machineLabel(server)) } label: {
                        Label(String(localized: "\(String(tidy.local.count)) löschen …"), icon: .trash)
                    }
                    .buttonStyle(.hollr(.secondary, small: true))
                }
            }
        }
    }

    private func localRow(_ server: Server, _ r: GitRepo, _ b: GitLocalBranch) -> some View {
        let job = model.job(server, .local, r.root, b.name, b.job)
        let busy = model.isBusy(server, .local, r.root, b.name)
        let deletable = !b.protected && b.checkedOut == nil && job == nil
        return GitEntryRow(tone: b.tidy ? Theme.green : Theme.dim, name: b.name, right: RelativeTime.string(b.date), job: job, busy: busy,
                           onRetry: { settle(server, r, .local, b.name, retry: true) },
                           onDismiss: { settle(server, r, .local, b.name, retry: false) }) {
            if b.protected { Pill(text: String(localized: "geschützt")) }
            if b.merged && !b.protected { Pill(text: String(localized: "gemergt"), tint: Theme.green) }
            if b.gone { Pill(text: String(localized: "Upstream weg")) }
            if b.checkedOut != nil { Pill(text: String(localized: "ausgecheckt"), tint: Theme.live) }
        } meta: {
            if let c = b.checkedOut {
                Text(verbatim: Worktrees.homeless(c)).font(Typo.monoXS)
            } else if let u = b.upstream {
                Text(verbatim: u).font(Typo.monoXS)
            } else {
                Text("kein Upstream")
            }
            Text(verbatim: b.subject)
        }
        .gitRowCard(failed: job?.failed == true)
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if deletable {
                Button { ask = GitAskRequest(server: server, repo: r, ask: .local([b]), machine: machineLabel(server)) } label: {
                    Label(b.tidy ? String(localized: "Löschen") : String(localized: "Trotzdem …"), icon: .trash)
                }
                .tint(b.tidy ? Theme.red : Theme.orange)
            }
        }
        .contextMenu {
            Button { UIPasteboard.general.string = b.name } label: { Label("Namen kopieren", icon: .copy) }
            if deletable {
                Divider()
                Button(role: .destructive) { ask = GitAskRequest(server: server, repo: r, ask: .local([b]), machine: machineLabel(server)) } label: {
                    Label(b.tidy ? String(localized: "Löschen …") : String(localized: "Trotzdem löschen …"), icon: .trash)
                }
            }
        }
    }

    // MARK: stashes, .git

    private func stashSection(_ server: Server, _ r: GitRepo, _ s: GitSections, _ tidy: GitTidy) -> some View {
        Section {
            ForEach(s.stashes) { st in
                let job = model.job(server, .stash, r.root, st.sha, st.job)
                GitEntryRow(icon: .list, tone: st.tidy ? Theme.orange : Theme.dim, name: st.ref, right: RelativeTime.string(st.date),
                            job: job, running: String(localized: "wird verworfen …"), busy: model.isBusy(server, .stash, r.root, st.sha),
                            onRetry: { settle(server, r, .stash, st.sha, retry: true) },
                            onDismiss: { settle(server, r, .stash, st.sha, retry: false) }) {
                    EmptyView()
                } meta: {
                    Text(verbatim: st.message)
                    if let branch = st.branch { Text(verbatim: branch).font(Typo.monoXS) }
                }
                .gitRowCard(failed: job?.failed == true)
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    if job == nil {
                        Button { ask = GitAskRequest(server: server, repo: r, ask: .stash(st), machine: machineLabel(server)) } label: {
                            Label("Verwerfen", icon: .trash)
                        }
                        .tint(Theme.red)
                    }
                }
                .contextMenu {
                    if job == nil {
                        Button(role: .destructive) { ask = GitAskRequest(server: server, repo: r, ask: .stash(st), machine: machineLabel(server)) } label: {
                            Label("Verwerfen …", icon: .trash)
                        }
                    }
                }
            }
        } header: {
            GitSubHead(icon: "square.stack", title: String(localized: "Stashes")) {
                line(Text(verbatim: String(r.stashes.count)),
                     green: tidy.stashes.isEmpty ? nil : String(localized: "\(String(tidy.stashes.count)) älter als 30 Tage"))
            } trailing: {
                EmptyView()
            }
        }
    }

    private func objectsSection(_ server: Server, _ r: GitRepo, _ o: GitObjects) -> some View {
        let job = model.job(server, .gc, r.root, "", o.job)
        return Section {
            GitEntryRow(icon: .server, tone: o.tidy ? Theme.green : Theme.dim, name: Worktrees.bytes(o.size), job: job,
                        running: String(localized: "wird komprimiert …"), busy: model.isBusy(server, .gc, r.root),
                        onRetry: { settle(server, r, .gc, "", retry: true) },
                        onDismiss: { settle(server, r, .gc, "", retry: false) }) {
                if o.tidy { Pill(text: String(localized: "lohnt sich"), tint: Theme.green) }
            } meta: {
                if let gc = r.gc {
                    Text("zuletzt komprimiert: \(Worktrees.bytes(gc.before)) → \(Worktrees.bytes(gc.after))").foregroundStyle(Theme.green)
                } else if !o.tidy {
                    Text("nichts zu holen – git hält es schon klein")
                } else {
                    Text("\(String(o.packs)) Packs, \(String(o.loose)) lose Objekte (\(Worktrees.bytes(o.looseSize)))")
                }
            }
            .gitRowCard(failed: job?.failed == true)
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                if job == nil {
                    Button { ask = GitAskRequest(server: server, repo: r, ask: .gc, machine: machineLabel(server)) } label: {
                        Label("Komprimieren", icon: .server)
                    }
                    .tint(Theme.accent)
                }
            }
            .contextMenu {
                if job == nil {
                    Button { ask = GitAskRequest(server: server, repo: r, ask: .gc, machine: machineLabel(server)) } label: {
                        Label("Komprimieren …", icon: .server)
                    }
                }
            }
        } header: {
            GitSubHead(icon: "internaldrive", title: ".git") {
                Text(verbatim: "count-objects").font(Typo.monoXS)
            } trailing: {
                if job == nil && o.tidy {
                    Button { ask = GitAskRequest(server: server, repo: r, ask: .gc, machine: machineLabel(server)) } label: {
                        Label("Komprimieren …", icon: .server)
                    }
                    .buttonStyle(.hollr(.secondary, small: true))
                }
            }
        }
    }

    // MARK: GitHub Actions, stale PRs

    private func actionsSection(_ server: Server, _ r: GitRepo, _ a: GitActions, _ tidy: GitTidy) -> some View {
        let artJob = model.job(server, .artifacts, r.root, "", a.jobs.artifacts)
        let cacheJob = model.job(server, .caches, r.root, "", a.jobs.caches)
        let artTidy = a.artifacts.filter(\.tidy)
        let cacheTidy = a.caches.filter(\.tidy)
        let artBytes = a.artifacts.reduce(0) { $0 + $1.size }
        let cacheBytes = a.caches.reduce(0) { $0 + $1.size }
        let tidyBytes = tidy.artifactBytes + tidy.cacheBytes
        return Section {
            if (!a.artifacts.isEmpty && (filter != .tidy || !artTidy.isEmpty)) || artJob != nil {
                GitEntryRow(icon: .arrowUp, tone: artTidy.isEmpty ? Theme.dim : Theme.blue, name: String(localized: "Artifacts"), mono: false,
                            job: artJob, running: progress(artJob), busy: model.isBusy(server, .artifacts, r.root),
                            onRetry: { settle(server, r, .artifacts, "", retry: true) },
                            onDismiss: { settle(server, r, .artifacts, "", retry: false) }) {
                    Pill(text: Worktrees.bytes(artBytes))
                    if !tidy.artifacts.isEmpty {
                        Pill(text: String(localized: "\(String(tidy.artifacts.count)) älter als 7 Tage oder erledigt"), tint: Theme.green)
                    }
                } meta: {
                    Text("\(String(a.artifacts.count)) Stück")
                    if a.expired > 0 { Text("\(String(a.expired)) abgelaufen (schon frei)") }
                }
                .gitRowCard(failed: artJob?.failed == true)
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    if !tidy.artifacts.isEmpty {
                        Button { ask = GitAskRequest(server: server, repo: r, ask: .artifacts(tidy.artifacts), machine: machineLabel(server)) } label: {
                            Label("Alte löschen", icon: .trash)
                        }
                        .tint(Theme.red)
                    }
                }
                .contextMenu {
                    if !tidy.artifacts.isEmpty {
                        Button(role: .destructive) {
                            ask = GitAskRequest(server: server, repo: r, ask: .artifacts(tidy.artifacts), machine: machineLabel(server))
                        } label: {
                            Label(String(localized: "\(String(tidy.artifacts.count)) alte löschen …"), icon: .trash)
                        }
                    }
                }
            }
            if (!a.caches.isEmpty && (filter != .tidy || !cacheTidy.isEmpty)) || cacheJob != nil {
                GitEntryRow(icon: .list, tone: cacheTidy.isEmpty ? Theme.dim : Theme.blue, name: String(localized: "Caches"), mono: false,
                            job: cacheJob, running: progress(cacheJob), busy: model.isBusy(server, .caches, r.root),
                            onRetry: { settle(server, r, .caches, "", retry: true) },
                            onDismiss: { settle(server, r, .caches, "", retry: false) }) {
                    Pill(text: Worktrees.bytes(cacheBytes))
                    if !tidy.caches.isEmpty {
                        Pill(text: String(localized: "\(String(tidy.caches.count)) unbenutzt oder von geschlossenen PRs"), tint: Theme.green)
                    } else if !a.caches.isEmpty {
                        Pill(text: String(localized: "alle in Benutzung"))
                    }
                } meta: {
                    Text(a.caches.isEmpty ? String(localized: "keine") : String(localized: "\(String(a.caches.count)) Stück"))
                    if !a.caches.isEmpty { Text("GitHub verdrängt selbst ab 10 GB") }
                }
                .gitRowCard(failed: cacheJob?.failed == true)
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    if !tidy.caches.isEmpty {
                        Button { ask = GitAskRequest(server: server, repo: r, ask: .caches(tidy.caches), machine: machineLabel(server)) } label: {
                            Label("Löschen", icon: .trash)
                        }
                        .tint(Theme.red)
                    }
                }
                .contextMenu {
                    if !tidy.caches.isEmpty {
                        Button(role: .destructive) {
                            ask = GitAskRequest(server: server, repo: r, ask: .caches(tidy.caches), machine: machineLabel(server))
                        } label: {
                            Label(String(localized: "\(String(tidy.caches.count)) löschen …"), icon: .trash)
                        }
                    }
                }
            }
        } header: {
            GitSubHead(icon: "play.circle", title: String(localized: "GitHub Actions")) {
                line(Text(Worktrees.bytes(artBytes + cacheBytes)).fontWeight(.semibold).foregroundStyle(Theme.fg)
                        + Text(verbatim: " ") + Text("vom Speicherkontingent"),
                     green: tidyBytes > 0 ? String(localized: "\(Worktrees.bytes(tidyBytes)) aufräumbar") : nil)
            } trailing: {
                EmptyView()
            }
        }
    }

    /// „12 auf origin · 5 aufräumbar · geholt vor 3 Min.“
    private func line(_ head: Text, green: String? = nil, dim: String? = nil) -> Text {
        var t = head
        if let green { t = t + Text(verbatim: " · ") + Text(verbatim: green).foregroundStyle(Theme.green) }
        if let dim { t = t + Text(verbatim: " · ") + Text(verbatim: dim).foregroundStyle(Theme.dim) }
        return t
    }

    /// `git fetch` or `gh` failed: the remote branches are from the last time, or no PR states
    private func fetchWarning(_ r: GitRepo) -> Text {
        var t = Text(verbatim: "")
        if let e = r.fetchError {
            t = Text("git fetch ging nicht – die Remote-Branches sind vom letzten Mal:") + Text(verbatim: " ") + Text(verbatim: e).font(Typo.monoSmall)
        }
        if let gh = r.ghError {
            if r.fetchError != nil { t = t + Text(verbatim: " · ") }
            t = t + Text(verbatim: gh)
        }
        return t
    }

    private func prText(_ pr: GitPRRef) -> String {
        switch pr.state {
        case "merged": return String(localized: "PR #\(String(pr.n)) gemergt")
        case "closed": return String(localized: "PR #\(String(pr.n)) geschlossen")
        default: return String(localized: "PR #\(String(pr.n)) offen")
        }
    }

    private func prTint(_ pr: GitPRRef) -> Color? {
        switch pr.state {
        case "merged": return Theme.green
        case "open": return Theme.work
        default: return nil
        }
    }

    private func progress(_ job: GitJob?) -> String {
        guard let job, let total = job.total else { return String(localized: "wird gelöscht …") }
        return String(localized: "\(String(job.done ?? 0)) von \(String(total)) gelöscht …")
    }

    private func prsSection(_ prs: [GitStalePR]) -> some View {
        Section {
            ForEach(prs) { p in
                GitEntryRow(icon: .branch, tone: Theme.work, name: "#\(p.n)",
                            right: String(localized: "seit \(RelativeTime.string(p.updated)) still")) {
                    if p.draft { Pill(text: String(localized: "Entwurf")) }
                } meta: {
                    Text(verbatim: p.title)
                    if let author = p.author { Text(verbatim: author) }
                }
                .gitRowCard(failed: false)
                .contextMenu {
                    if let url = p.url.flatMap({ URL(string: $0) }) {
                        Button { openURL(url) } label: { Label("Auf GitHub öffnen", icon: .external) }
                    }
                }
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    if let url = p.url.flatMap({ URL(string: $0) }) {
                        Button { openURL(url) } label: { Label("GitHub", icon: .external) }
                            .tint(Theme.accent)
                    }
                }
            }
        } header: {
            GitSubHead(icon: "clock", title: String(localized: "Offene PRs ohne Aktivität seit 14 Tagen")) {
                Text("nur zur Info")
            } trailing: {
                EmptyView()
            }
        }
    }

    private func foldRow(_ text: String, _ note: String, action: @escaping () -> Void) -> some View {
        Button {
            withAnimation { action() }
        } label: {
            HStack(spacing: Gap.s) {
                IconView(.chevronDown, size: 12)
                (Text(verbatim: text) + Text(verbatim: note.isEmpty ? "" : " · \(note)").foregroundStyle(Theme.dim))
                    .lineLimit(2)
                Spacer(minLength: 0)
            }
            .font(Typo.note)
            .foregroundStyle(Theme.muted)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Theme.card)
    }

    // MARK: work

    private func machineLabel(_ server: Server) -> String? { many ? server.label : nil }

    /// every 2 s while a scan or a job runs, else every minute (the first load right away)
    private func poll() async {
        await model.load(servers)
        var waited: Double = 0
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(2))
            if Task.isCancelled { return }
            waited += 2
            if model.busy(servers) || waited >= 60 {
                waited = 0
                await model.load(servers)
            }
        }
    }

    /// the sheet closed at once; the server checks, queues, and the rows show the jobs
    private func confirm(_ request: GitAskRequest, _ run: GitRun) {
        Task {
            if let refusal = await model.queue(request.server, repo: request.repo.root, run: run) {
                notice = WorktreesView.Notice(title: String(localized: "Löschen fehlgeschlagen"), message: refusal)
            }
        }
    }

    private func settle(_ server: Server, _ r: GitRepo, _ kind: GitKind, _ name: String, retry: Bool) {
        Task {
            if let failure = await model.settle(server, repo: r.root, kind: kind, name: name, retry: retry) {
                notice = WorktreesView.Notice(title: retry ? String(localized: "Erneut versuchen") : String(localized: "Verwerfen"),
                                              message: failure)
            }
        }
    }
}
