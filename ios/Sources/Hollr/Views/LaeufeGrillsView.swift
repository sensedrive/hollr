import SwiftUI

/// „Läufe & Grills“ in the Spaces tab (desktop SandcastleList): the Sandcastle runs, grills and leftover sessions of
/// every machine in one list – what waits for you on top, then the runs, then the grills (each with its finished ones
/// folded into „Erledigt“), then the older sessions. The phone has no machine switcher: a chip row („Alle · p16 · wr“)
/// narrows it to one machine. A tap opens the space like the Spaces list does.
struct LaeufeGrillsView: View {
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    /// the machine shown alone (its id), "" = all – this device only
    @AppStorage("laeufe.machine") private var machine = ""
    @State private var runsDoneOpen = false
    @State private var grillsDoneOpen = false
    @State private var olderOpen = false
    @State private var hideError: String?

    private var laeufe: LaeufeStore { LaeufeStore.shared }

    /// the machine filter, when that machine is still paired
    private var only: Server? { store.servers.first { $0.id.uuidString == machine } }

    var body: some View {
        let servers = store.servers
        let only = only
        let by = laeufe.sections(only.map { [$0] } ?? servers, herdr: herdr)
        let kinds = LaeufeGrills.byKind(by)
        let withProject = LaeufeGrills.showsProject(by)
        let labels = machineShort(servers)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: Gap.m) {
                if servers.count > 1 { chips(servers) }
                if kinds.isEmpty {
                    empty(only)
                } else {
                    let row = { (e: HollrEntry) in
                        EntryRow(entry: e, title: laeufe.title(e, servers: reachable), withProject: withProject,
                                 machine: servers.count > 1 && only == nil ? labels[e.server] : nil,
                                 machineTone: tone(e.server))
                    }
                    if !kinds.waiting.isEmpty {
                        header(String(localized: "Wartet auf dich"), count: kinds.waiting.count) {
                            Circle().fill(Theme.warn).frame(width: 7, height: 7)
                        }
                        card(kinds.waiting.map { link($0, row($0)) })
                    }
                    if !kinds.runs.isEmpty || !kinds.runsDone.isEmpty {
                        header(String(localized: "Läufe"), count: kinds.runs.count) { KindBadge(kind: .run, size: 16) }
                        card(kinds.runs.map { link($0, row($0)) },
                             fold: kinds.runsDone.isEmpty ? nil : (title: String(localized: "Erledigt"), count: kinds.runsDone.count, open: $runsDoneOpen),
                             folded: kinds.runsDone.map { link($0, row($0)) })
                    }
                    if !kinds.grills.isEmpty || !kinds.grillsDone.isEmpty {
                        header(String(localized: "Grills"), count: kinds.grills.count) { KindBadge(kind: .grill, size: 16) }
                        card(kinds.grills.map { link($0, row($0)) },
                             fold: kinds.grillsDone.isEmpty ? nil : (title: String(localized: "Erledigt"), count: kinds.grillsDone.count, open: $grillsDoneOpen),
                             folded: kinds.grillsDone.map { link($0, row($0)) })
                    }
                    if !kinds.older.isEmpty {
                        header(String(localized: "Ältere Sitzungen"), count: kinds.older.count) {
                            Circle().fill(Theme.dim).frame(width: 7, height: 7)
                        }
                        card([], fold: (title: String(localized: "Ältere Sitzungen"), count: kinds.older.count, open: $olderOpen),
                             folded: kinds.older.map { link($0, row($0)) }, foldIcon: nil)
                    }
                }
            }
            .padding(.horizontal, Gap.l)
            .padding(.bottom, Gap.xxxl)
        }
        .background(Theme.bg)
        .refreshable {
            await herdr.refreshSpaces(store.servers)
            await laeufe.refresh(reachable)
        }
        .task {
            while !Task.isCancelled {
                await laeufe.refresh(reachable)
                try? await Task.sleep(for: .seconds(15))
            }
        }
        .alert("Fehler", isPresented: Binding(get: { hideError != nil }, set: { if !$0 { hideError = nil } })) {
            Button("OK") { hideError = nil }
        } message: { Text(hideError ?? "") }
    }

    private var reachable: [Server] { store.servers.filter { herdr.errors[$0.id] == nil } }

    /// the machine pill: its name, or – when long – its avatar label (p16)
    private func machineShort(_ servers: [Server]) -> [UUID: String] {
        let labels = LaeufeGrills.machineLabels(servers.map(\.label))
        var out: [UUID: String] = [:]
        for (server, label) in zip(servers, labels) { out[server.id] = server.label.count <= 9 ? server.label : label }
        return out
    }

    /// dot red when unreachable, green once its spaces loaded, grey while connecting
    private func tone(_ id: UUID) -> Color {
        if herdr.errors[id] != nil { return Theme.red }
        return herdr.spaces[id] == nil ? Theme.dim : Theme.live
    }

    // MARK: parts

    /// „Alle · p16 · wr“ – the avatar labels the desktop switcher shows
    private func chips(_ servers: [Server]) -> some View {
        let labels = LaeufeGrills.machineLabels(servers.map(\.label))
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                chip(String(localized: "Alle"), on: only == nil, a11y: String(localized: "Alle Maschinen")) { machine = "" }
                ForEach(servers.indices, id: \.self) { i in
                    chip(labels[i], on: only?.id == servers[i].id, a11y: servers[i].label) { machine = servers[i].id.uuidString }
                }
            }
        }
        .padding(.top, Gap.xs)
    }

    private func chip(_ title: String, on: Bool, a11y: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title)
                .font(Typo.note.weight(.medium))
                .foregroundStyle(on ? Theme.onAccent : Theme.muted)
                .padding(.horizontal, 12)
                .frame(height: 30)
                .background(on ? Theme.accent : Theme.washSoft, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(a11y)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func header<Lead: View>(_ title: String, count: Int, @ViewBuilder lead: () -> Lead) -> some View {
        HStack(spacing: 6) {
            lead()
            Text(title.uppercased()).font(Typo.xs.weight(.semibold)).tracking(0.6).foregroundStyle(Theme.muted)
            Text(verbatim: "\(count)").font(Typo.xs.monospacedDigit()).foregroundStyle(Theme.dim)
        }
        .padding(.top, Gap.s)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    /// rows on one card, hairlines between; `fold` a folded group at its end („Erledigt 6 ›“)
    private func card(_ rows: [AnyView], fold: (title: String, count: Int, open: Binding<Bool>)? = nil,
                      folded: [AnyView] = [], foldIcon: HIcon? = .check) -> some View {
        VStack(spacing: 0) {
            ForEach(rows.indices, id: \.self) { i in
                if i > 0 { Divider().overlay(Theme.border) }
                rows[i]
            }
            if let fold {
                if !rows.isEmpty { Divider().overlay(Theme.border) }
                Button { withAnimation(.easeOut(duration: 0.15)) { fold.open.wrappedValue.toggle() } } label: {
                    HStack(spacing: Gap.s) {
                        if let foldIcon { IconView(foldIcon, size: 13).foregroundStyle(Theme.green) }
                        Text(fold.title).font(Typo.md).foregroundStyle(Theme.muted)
                        Spacer(minLength: Gap.s)
                        Text(verbatim: "\(fold.count)").font(Typo.sm.monospacedDigit()).foregroundStyle(Theme.dim)
                        IconView(fold.open.wrappedValue ? .chevronDown : .chevronRight, size: 12).foregroundStyle(Theme.dim)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: "\(fold.title): \(fold.count)"))
                .accessibilityAddTraits(fold.open.wrappedValue ? .isSelected : [])
                if fold.open.wrappedValue {
                    ForEach(folded.indices, id: \.self) { i in
                        Divider().overlay(Theme.border)
                        folded[i]
                    }
                }
            }
        }
        .background(Theme.card, in: RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.lg, style: .continuous).strokeBorder(Theme.border, lineWidth: 1))
    }

    /// a tap opens the space (a finished run: its worktree), like the Spaces list
    private func link(_ e: HollrEntry, _ row: EntryRow) -> AnyView {
        guard let server = store.servers.first(where: { $0.id == e.server }) else { return AnyView(row) }
        return AnyView(
            NavigationLink(value: SpaceRoute(server: server, space: e.opens)) { row }
                .buttonStyle(.plain)
                .contextMenu {
                    if let pr = e.pr, let url = URL(string: pr.url) {
                        Link(destination: url) { Label(String(localized: "Pull Request #\(pr.n) öffnen"), icon: .external) }
                    }
                    Button { hide(server, e) } label: { Label("Verstecken", icon: .eyeSlash) }
                }
        )
    }

    /// „Verstecken“ – every space of the entry; they keep running
    private func hide(_ server: Server, _ e: HollrEntry) {
        Task {
            do {
                for space in e.spaces where !space.isHidden { try await herdr.setHidden(server, ws: space.id, hidden: true) }
            } catch {
                hideError = error.localizedDescription
            }
        }
    }

    private func empty(_ only: Server?) -> some View {
        VStack(spacing: 10) {
            KindBadge(kind: .run, size: 44)
            Text("Keine Läufe oder Grills").font(Typo.lg).foregroundStyle(Theme.fg)
            Group {
                if let only {
                    Text("Auf \(only.label) gibt es keine Sandcastle-Läufe oder Grills.")
                } else {
                    Text("Keine Sandcastle-Läufe oder Grills auf deinen Maschinen. Starte einen Lauf oder Grill im Sandcastle-Board.")
                }
            }
            .font(Typo.note)
            .foregroundStyle(Theme.muted)
            .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 100)
        .padding(.horizontal, Gap.l)
    }
}

/// castle on blue for a run (dim for a leftover session), flame on orange for a grill
struct KindBadge: View {
    let kind: HollrEntry.Kind
    var size: CGFloat = 22

    var body: some View {
        let tint = kind == .grill ? Theme.orange : kind == .run ? Theme.blue : Theme.dim
        Image(systemName: kind == .grill ? "flame.fill" : "building.columns.fill")
            .font(.system(size: size * 0.55, weight: .semibold))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(tint.opacity(0.16), in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
            .accessibilityLabel(kind == .grill ? String(localized: "Grill") : String(localized: "Sandcastle-Lauf"))
    }
}

/// One run, grill or session: badge, what it is about, the state pill; chips (PR, ticket, issue) and the machine;
/// while it goes its progress – a grill's seven steps, a run's bar.
private struct EntryRow: View {
    let entry: HollrEntry
    let title: EntryTitle
    let withProject: Bool
    /// the machine pill, nil with one machine or a machine filter
    let machine: String?
    let machineTone: Color

    var body: some View {
        let going = LaeufeGrills.isGoing(entry)
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: Gap.s) {
                KindBadge(kind: entry.kind)
                summary(going: going)
                Spacer(minLength: Gap.xs)
                if let pill = LaeufeGrills.pill(entry) { StatePill(text: pill.text, tone: pill.tone) }
            }
            HStack(spacing: 6) {
                chips
                Spacer(minLength: Gap.xs)
                if let machine {
                    HStack(spacing: 4) {
                        Circle().fill(machineTone).frame(width: 6, height: 6)
                        Text(verbatim: machine).font(Typo.xs.weight(.medium)).foregroundStyle(Theme.muted)
                    }
                    .padding(.horizontal, 7)
                    .frame(height: 20)
                    .background(Theme.washSoft, in: Capsule())
                }
            }
            .padding(.leading, 30)
            if let progress = LaeufeGrills.progress(entry) {
                HStack(spacing: Gap.s) {
                    if let ticks = progress.ticks {
                        StepTicks(step: ticks)
                    } else if let fraction = progress.fraction {
                        ProgressMeter(value: max(0.04, fraction), width: 80, height: 4, color: Theme.work)
                    }
                    Text(progress.text).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1)
                }
                .padding(.leading, 30)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private func summary(going: Bool) -> some View {
        let text = title.summary.isEmpty ? (entry.kind == .grill ? String(localized: "Grill") : entry.name) : title.summary
        let project = withProject && entry.section != .older ? entry.project : nil
        return HStack(spacing: 4) {
            if let project { Text(verbatim: "\(project) ·").foregroundStyle(Theme.dim) }
            Text(verbatim: text).foregroundStyle(going ? Theme.fg : Theme.muted)
        }
        .font(Typo.md.weight(.semibold))
        .lineLimit(1)
    }

    @ViewBuilder private var chips: some View {
        if let pr = title.pr {
            HStack(spacing: 3) {
                IconView(.branch, size: 10)
                Text(verbatim: "\(pr)").font(Typo.monoXS.weight(.semibold))
            }
            .foregroundStyle(Theme.fg)
            .modifier(ChipFrame())
        }
        if let key = title.keys.first {
            Text(verbatim: key).font(Typo.monoXS).foregroundStyle(Theme.muted).modifier(ChipFrame())
        }
        if title.keys.count > 1 {
            Text(verbatim: "+\(title.keys.count - 1)").font(Typo.xs).foregroundStyle(Theme.dim)
        }
        if let issue = title.issues.first {
            Text(verbatim: title.issues.count > 1 ? "#\(issue) +\(title.issues.count - 1)" : "#\(issue)")
                .font(Typo.xs).foregroundStyle(Theme.dim)
        }
    }
}

private struct ChipFrame: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 5)
            .frame(height: 18)
            .overlay(RoundedRectangle(cornerRadius: 5, style: .continuous).strokeBorder(Theme.border, lineWidth: 1))
    }
}

/// „wartet“, „3/5“, „gemergt“ … – a dot while it waits or works
private struct StatePill: View {
    let text: String
    let tone: LaeufeGrills.PillTone

    private var tint: Color? {
        switch tone {
        case .waiting: return Theme.warn
        case .working: return Theme.work
        case .result: return Theme.accent
        case .success: return Theme.green
        case .dim: return nil
        }
    }

    var body: some View {
        let tint = self.tint
        HStack(spacing: 4) {
            if tone == .waiting || tone == .working { Circle().fill(tint ?? Theme.muted).frame(width: 5, height: 5) }
            Text(verbatim: text).font(Typo.xs.weight(.semibold)).lineLimit(1)
        }
        .foregroundStyle(tint ?? Theme.muted)
        .padding(.horizontal, 8)
        .frame(height: Metric.pill)
        .background(tint?.opacity(0.14) ?? Theme.washSoft, in: Capsule())
    }
}

/// a grill's seven steps: done ones filled, the current one half
private struct StepTicks: View {
    let step: Int

    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<7, id: \.self) { i in
                Capsule()
                    .fill(i < step - 1 ? Theme.work : i == step - 1 ? Theme.work.opacity(0.5) : Theme.wash(0.1))
                    .frame(width: 9, height: 4)
            }
        }
        .accessibilityElement()
        .accessibilityLabel(String(localized: "Schritt \(step) von 7"))
    }
}
