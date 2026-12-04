import SwiftUI

/// „Läufe & Grills“ in the Spaces tab (desktop SandcastleList): the Sandcastle runs, grills and leftover sessions of
/// every machine in one calm list – what waits for you on top, then the runs, then the grills (each with its finished
/// ones folded into „Erledigt“), then the older sessions, folded. The phone has no machine switcher: a chip row
/// („Alle · p16 · wr“) narrows it to one machine. A tap opens the space like the Spaces list does. Nothing here can be
/// hidden – the server tidies finished runs and grills away.
struct LaeufeGrillsView: View {
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    /// the machine shown alone (its id), "" = all – this device only
    @AppStorage("laeufe.machine") private var machine = ""
    @State private var runsDoneOpen = false
    @State private var grillsDoneOpen = false
    @State private var olderOpen = false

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
            LazyVStack(alignment: .leading, spacing: Gap.s) {
                if servers.count > 1 { chips(servers) }
                if kinds.isEmpty {
                    empty(only)
                } else {
                    let row = { (e: HollrEntry, mark: Bool) in
                        EntryRow(entry: e, title: laeufe.title(e, servers: reachable), withProject: withProject, mark: mark,
                                 machine: servers.count > 1 && only == nil ? labels[e.server] : nil,
                                 offline: herdr.errors[e.server] != nil)
                    }
                    if !kinds.waiting.isEmpty {
                        header(String(localized: "Wartet auf dich"), count: kinds.waiting.count, waiting: true)
                        card(kinds.waiting.map { link($0, row($0, true)) })
                    }
                    if !kinds.runs.isEmpty || !kinds.runsDone.isEmpty {
                        header(String(localized: "Läufe"), count: kinds.runs.count,
                               right: running(kinds.runs.filter { $0.section == .active }.count))
                        card(kinds.runs.map { link($0, row($0, false)) },
                             fold: kinds.runsDone.isEmpty ? nil : (count: kinds.runsDone.count, open: $runsDoneOpen),
                             folded: kinds.runsDone.map { link($0, row($0, false)) })
                    }
                    if !kinds.grills.isEmpty || !kinds.grillsDone.isEmpty {
                        header(String(localized: "Grills"), count: kinds.grills.count, right: running(kinds.grills.count))
                        card(kinds.grills.map { link($0, row($0, false)) },
                             fold: kinds.grillsDone.isEmpty ? nil : (count: kinds.grillsDone.count, open: $grillsDoneOpen),
                             folded: kinds.grillsDone.map { link($0, row($0, false)) })
                    }
                    if !kinds.older.isEmpty {
                        olderHeader(count: kinds.older.count)
                        if olderOpen {
                            card(kinds.older.map { e in
                                link(e, OlderRow(name: e.name, machine: servers.count > 1 && only == nil ? labels[e.server] : nil,
                                                 offline: herdr.errors[e.server] != nil))
                            })
                        }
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
    }

    private var reachable: [Server] { store.servers.filter { herdr.errors[$0.id] == nil } }

    /// the machine as dim text: its name, or – when long – its avatar label (p16)
    private func machineShort(_ servers: [Server]) -> [UUID: String] {
        let labels = LaeufeGrills.machineLabels(servers.map(\.label))
        var out: [UUID: String] = [:]
        for (server, label) in zip(servers, labels) { out[server.id] = server.label.count <= 9 ? server.label : label }
        return out
    }

    /// „1 läuft“ / „3 laufen“ at the right of a heading
    private func running(_ n: Int) -> String? {
        n == 0 ? nil : n == 1 ? String(localized: "1 läuft") : String(localized: "\(n) laufen")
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

    /// WARTET AUF DICH 1 · LÄUFE 2 … 1 läuft – plain, an orange dot only for what waits
    private func header(_ title: String, count: Int, waiting: Bool = false, right: String? = nil) -> some View {
        HStack(spacing: 6) {
            if waiting { Circle().fill(Theme.warn).frame(width: 6, height: 6) }
            Text(title.uppercased()).font(Typo.xs.weight(.semibold)).tracking(0.6).foregroundStyle(Theme.muted)
            Text(verbatim: "\(count)").font(Typo.xs.monospacedDigit()).foregroundStyle(Theme.dim)
            Spacer(minLength: Gap.s)
            if let right { Text(right).font(Typo.xs).foregroundStyle(Theme.dim) }
        }
        .padding(.top, Gap.m)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    /// „ÄLTERE SITZUNGEN 6 ›“ – folded by default
    private func olderHeader(count: Int) -> some View {
        Button { withAnimation(.easeOut(duration: 0.15)) { olderOpen.toggle() } } label: {
            HStack(spacing: 6) {
                Text(String(localized: "Ältere Sitzungen").uppercased()).font(Typo.xs.weight(.semibold)).tracking(0.6)
                    .foregroundStyle(Theme.muted)
                Text(verbatim: "\(count)").font(Typo.xs.monospacedDigit()).foregroundStyle(Theme.dim)
                Spacer(minLength: Gap.s)
                IconView(olderOpen ? .chevronDown : .chevronRight, size: 11).foregroundStyle(Theme.dim)
            }
            .padding(.top, Gap.m)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: "\(String(localized: "Ältere Sitzungen")): \(count)"))
        .accessibilityAddTraits([.isHeader])
        .accessibilityValue(olderOpen ? String(localized: "aufgeklappt") : String(localized: "zugeklappt"))
    }

    /// rows on one card, hairlines between; `fold` the finished ones at its end („Erledigt 6 ›“)
    private func card(_ rows: [AnyView], fold: (count: Int, open: Binding<Bool>)? = nil, folded: [AnyView] = []) -> some View {
        VStack(spacing: 0) {
            ForEach(rows.indices, id: \.self) { i in
                if i > 0 { Divider().overlay(Theme.border) }
                rows[i]
            }
            if let fold {
                if !rows.isEmpty { Divider().overlay(Theme.border) }
                Button { withAnimation(.easeOut(duration: 0.15)) { fold.open.wrappedValue.toggle() } } label: {
                    HStack(spacing: Gap.s) {
                        Text("Erledigt").font(Typo.note).foregroundStyle(Theme.muted)
                        Text(verbatim: "\(fold.count)").font(Typo.sm.monospacedDigit()).foregroundStyle(Theme.dim)
                        Spacer(minLength: Gap.s)
                        IconView(fold.open.wrappedValue ? .chevronDown : .chevronRight, size: 11).foregroundStyle(Theme.dim)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 40)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: "\(String(localized: "Erledigt")): \(fold.count)"))
                .accessibilityValue(fold.open.wrappedValue ? String(localized: "aufgeklappt") : String(localized: "zugeklappt"))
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

    /// a tap opens the space (a finished run: its worktree), like the Spaces list; a long press its pull request
    private func link<Row: View>(_ e: HollrEntry, _ row: Row) -> AnyView {
        guard let server = store.servers.first(where: { $0.id == e.server }) else { return AnyView(row) }
        return AnyView(
            NavigationLink(value: SpaceRoute(server: server, space: e.opens)) { row }
                .buttonStyle(.plain)
                .contextMenu {
                    if let pr = e.pr, let url = URL(string: pr.url) {
                        Link(destination: url) { Label(String(localized: "Pull Request #\(pr.n) öffnen"), icon: .external) }
                    }
                }
        )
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

/// castle on blue for a run (dim for a leftover session), flame on orange for a grill – only where both kinds mix
struct KindBadge: View {
    let kind: HollrEntry.Kind
    var size: CGFloat = 16

    var body: some View {
        let tint = kind == .grill ? Theme.orange : kind == .run ? Theme.blue : Theme.dim
        Image(systemName: kind == .grill ? "flame.fill" : "building.columns.fill")
            .font(.system(size: size * 0.6, weight: .semibold))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(tint.opacity(0.16), in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
            .accessibilityLabel(kind == .grill ? String(localized: "Grill") : String(localized: "Sandcastle-Lauf"))
    }
}

/// One run or grill: what it is about and its state; below – only when there is something – its progress (a grill's
/// seven steps, a run's bar) with round / step, PR, ticket and issue in one dim line, the machine at the right.
private struct EntryRow: View {
    let entry: HollrEntry
    let title: EntryTitle
    let withProject: Bool
    /// the kind badge – only in „Wartet auf dich“, where runs and grills mix
    let mark: Bool
    /// the machine, nil with one machine or a machine filter
    let machine: String?
    let offline: Bool

    var body: some View {
        let going = LaeufeGrills.isGoing(entry)
        let text = LaeufeGrills.titleText(entry, title)
        let progress = LaeufeGrills.progress(entry)
        let meta = ([progress?.text ?? ""] + LaeufeGrills.meta(title, title: text)).filter { !$0.isEmpty }
        let second = progress != nil || !meta.isEmpty
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                if mark { KindBadge(kind: entry.kind) }
                headline(text, going: going)
                Spacer(minLength: Gap.xs)
                if !second, let machine { MachineText(label: machine, offline: offline) }
                if let state = LaeufeGrills.state(entry) { StateText(text: state.text, tone: state.tone) }
            }
            if second {
                HStack(spacing: 6) {
                    if let ticks = progress?.ticks {
                        StepTicks(step: ticks)
                    } else if let fraction = progress?.fraction {
                        ProgressMeter(value: max(0.04, fraction), width: 42, height: 3, color: Theme.work)
                    }
                    metaLine(meta)
                    Spacer(minLength: Gap.xs)
                    if let machine { MachineText(label: machine, offline: offline) }
                }
                .padding(.leading, mark ? 22 : 0)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private func headline(_ text: String, going: Bool) -> some View {
        let project = withProject && entry.section != .older ? entry.project : nil
        return (Text(verbatim: project.map { "\($0) · " } ?? "").foregroundColor(Theme.dim)
            + Text(verbatim: text).foregroundColor(going ? Theme.fg : Theme.muted))
            .font(.system(size: 13, weight: .semibold))
            .lineLimit(1)
            .truncationMode(.tail)
    }

    /// „Runde 2 · #3772 · TENDR-1113 +1 · #3278“ – PR, keys and issues in mono
    private func metaLine(_ parts: [String]) -> some View {
        var line = Text(verbatim: "")
        for (i, part) in parts.enumerated() {
            if i > 0 { line = line + Text(verbatim: " · ") }
            let mono = part.hasPrefix("#") || part.first.map { $0.isUppercase && part.contains("-") && part.contains(where: \.isNumber) } == true
            line = line + Text(verbatim: part).font(mono ? Typo.monoXS : Typo.sm)
        }
        return line
            .font(Typo.sm)
            .foregroundStyle(Theme.dim)
            .lineLimit(1)
            .truncationMode(.tail)
    }
}

/// A leftover Sandcastle session: one compact dim line, the machine beside it.
private struct OlderRow: View {
    let name: String
    let machine: String?
    let offline: Bool

    var body: some View {
        HStack(spacing: 6) {
            Text(verbatim: name).font(.system(size: 12.5)).foregroundStyle(Theme.dim).lineLimit(1)
            Spacer(minLength: Gap.xs)
            if let machine { MachineText(label: machine, offline: offline) }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// the machine as dim text; red when unreachable
private struct MachineText: View {
    let label: String
    let offline: Bool

    var body: some View {
        Text(verbatim: label)
            .font(Typo.xs)
            .foregroundStyle(offline ? Theme.red : Theme.dim)
            .lineLimit(1)
            .fixedSize()
    }
}

/// „wartet“ orange, „3/5“ purple – each with a dot; „PR offen“ muted; finished ones dim. No pill.
private struct StateText: View {
    let text: String
    let tone: LaeufeGrills.StateTone

    private var color: Color {
        switch tone {
        case .waiting: return Theme.warn
        case .working: return Theme.work
        case .quiet: return Theme.muted
        case .dim: return Theme.dim
        }
    }

    var body: some View {
        HStack(spacing: 4) {
            if tone == .waiting || tone == .working { Circle().fill(color).frame(width: 6, height: 6) }
            Text(verbatim: text).font(Typo.xs.weight(tone == .dim ? .regular : .semibold)).lineLimit(1)
        }
        .foregroundStyle(color)
        .fixedSize()
    }
}

/// a grill's seven steps: done ones filled, the current one half
private struct StepTicks: View {
    let step: Int

    var body: some View {
        HStack(spacing: 2) {
            ForEach(0..<7, id: \.self) { i in
                Capsule()
                    .fill(i < step - 1 ? Theme.work : i == step - 1 ? Theme.work.opacity(0.5) : Theme.wash(0.1))
                    .frame(width: 5, height: 3)
            }
        }
        .accessibilityElement()
        .accessibilityLabel(String(localized: "Schritt \(step) von 7"))
    }
}
