import SwiftUI

// The pieces of „Aufräumen · Prozesse“ (design next-cleanup-iphone-2; desktop cleanup/procs/MemoryCard.svelte,
// ProcRow.svelte, EndDialog.svelte): the memory card, one process row, the filter chips and the „… beenden?“ sheet.

extension ProcGroup {
    var color: Color {
        switch self {
        case .agents: return Theme.purple
        case .dev: return Theme.blue
        case .browser: return Theme.cyan
        case .containers: return Theme.pink
        case .other: return Theme.dim
        }
    }

    var icon: HIcon {
        switch self {
        case .agents: return .sparkle
        case .dev: return .terminal
        case .browser: return .globe
        case .containers: return .server
        case .other: return .grid
        }
    }
}

/// The memory of one machine: in use and available, the pressure (green / orange / red), the bar split by what takes
/// it (the groups, then the system's own part), the swap.
struct ProcMemoryCard: View {
    let scan: ProcsScan
    let machine: String

    private var memory: ProcMemory { scan.memory }
    private var parts: [ProcMemorySlice] { Procs.memoryParts(scan.memory, scan.groups) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: Gap.s) {
                Text("Arbeitsspeicher \(Worktrees.bytes(memory.used)) belegt").font(Typo.title).foregroundStyle(Theme.fg)
                Spacer(minLength: 0)
                pressure
            }
            (Text(verbatim: "\(machine) · ")
                + Text("\(Worktrees.bytes(memory.available)) verfügbar").fontWeight(.semibold).foregroundStyle(Theme.fg)
                + Text(verbatim: " ")
                + Text("von \(Worktrees.bytes(memory.total))"))
                .font(Typo.note)
                .foregroundStyle(Theme.muted)
                .padding(.top, 2)
            bar.padding(.top, 10)
            LazyVGrid(columns: [GridItem(.flexible(), alignment: .leading), GridItem(.flexible(), alignment: .leading)],
                      alignment: .leading, spacing: 6) {
                ForEach(parts) { p in legend(p.id, p.bytes) }
                swap
            }
            .padding(.top, 10)
            Text("aktualisiert \(RelativeTime.string(scan.at))").font(Typo.xs).foregroundStyle(Theme.dim).padding(.top, 8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle(padding: EdgeInsets(top: 14, leading: 14, bottom: 12, trailing: 14))
    }

    private var pressure: some View {
        let (text, color): (String, Color) = {
            switch memory.pressure {
            case "critical": return (String(localized: "Druck kritisch"), Theme.red)
            case "warn": return (String(localized: "Druck erhöht"), Theme.orange)
            default: return (String(localized: "Druck normal"), Theme.green)
            }
        }()
        return HStack(spacing: 4) {
            Circle().fill(color).frame(width: 5, height: 5)
            Text(text).font(Typo.xs.weight(.semibold))
        }
        .foregroundStyle(color)
        .padding(.horizontal, 7)
        .frame(height: 20)
        .background(color.opacity(0.15), in: Capsule())
        .fixedSize()
    }

    private var bar: some View {
        GeometryReader { geo in
            HStack(spacing: 0) {
                ForEach(parts.filter { $0.id != .available }) { p in
                    swatch(p.id).frame(width: memory.total > 0 ? geo.size.width * CGFloat(p.bytes / memory.total) : 0)
                }
                Spacer(minLength: 0)
            }
        }
        .frame(height: 10)
        .background(Theme.wash(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .accessibilityHidden(true)
    }

    @ViewBuilder private func swatch(_ id: ProcMemoryPart) -> some View {
        switch id {
        case let .group(g): Rectangle().fill(g == .other ? Theme.dim.opacity(0.75) : g.color)
        case .system: WorktreeStripes(color: Theme.dim)
        case .available: Rectangle().fill(Theme.wash(0.08))
        }
    }

    private func label(_ id: ProcMemoryPart) -> String {
        switch id {
        case let .group(g): return g.label
        case .system: return scan.platform == "linux" ? String(localized: "Kernel & Cache") : String(localized: "System & komprimiert")
        case .available: return String(localized: "verfügbar")
        }
    }

    private func legend(_ id: ProcMemoryPart, _ bytes: Double) -> some View {
        HStack(spacing: 6) {
            swatch(id).frame(width: 9, height: 9).clipShape(RoundedRectangle(cornerRadius: 3, style: .continuous))
            Text(label(id)).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
            Text(Worktrees.bytes(bytes)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
        }
    }

    @ViewBuilder private var swap: some View {
        if memory.swapTotal > 0 {
            HStack(spacing: 6) {
                Text("Swap").font(Typo.sm).foregroundStyle(Theme.muted)
                Text(Worktrees.bytes(memory.swapUsed)).font(Typo.monoSmall.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                ProgressMeter(value: memory.swapUsed / memory.swapTotal, width: 40, height: 4,
                              color: memory.swapUsed / memory.swapTotal > 0.6 ? Theme.orange : Theme.dim)
            }
        } else {
            Text("Swap aus").font(Typo.sm).foregroundStyle(Theme.muted)
        }
    }
}

/// Alle · Verwaist | one chip per group, with their counts.
struct ProcFilterChips: View {
    let counts: ProcCounts
    @Binding var filter: ProcFilter

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                chip(.all, String(localized: "Alle"))
                chip(.leftover, String(localized: "Verwaist"), symbol: "exclamationmark.triangle")
                Rectangle().fill(Theme.borderStrong).frame(width: 1, height: 18).padding(.horizontal, 2)
                ForEach(ProcGroup.allCases, id: \.self) { g in chip(.group(g), g.chip) }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Filter")
    }

    private func chip(_ value: ProcFilter, _ label: String, symbol: String? = nil) -> some View {
        let on = filter == value
        let n = counts[value]
        return Button {
            withAnimation(.easeOut(duration: 0.12)) { filter = value }
        } label: {
            HStack(spacing: 6) {
                if let symbol { Image(systemName: symbol).font(.system(size: 11, weight: .medium)) }
                Text(verbatim: label).font(Typo.note.weight(.medium)).lineLimit(1)
                Text(verbatim: "\(n)").font(Typo.monoXS).foregroundStyle(value == .leftover && n > 0 ? Theme.red : Theme.dim)
            }
            .foregroundStyle(on ? Theme.fg : Theme.muted)
            .padding(.horizontal, 11)
            .frame(height: 30)
            .background(on ? Theme.accentSoft : Theme.raised, in: Capsule())
            .overlay(Capsule().strokeBorder(on ? Theme.accent.opacity(0.45) : Theme.border, lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// One entry of „Prozesse“: its memory with all its processes (bar scaled to the biggest on the page), what it is
/// (agent with its session title, a dev stack with its service, …), leftover marks, the space or project it belongs to,
/// its ports, uptime and CPU. Protected ones show a lock with the reason. Ending runs on the server: „wird beendet …“,
/// then „Beendet · … frei“; a failure stays in red with what still runs, „Nochmal“, „Hart beenden …“, „Ausblenden“.
struct ProcListRow: View {
    let entry: ProcEntry
    /// bytes of the biggest entry on the page: the bars' 100 %
    let max: Double
    var busy = false
    var onSpace: () -> Void = {}
    var onRetry: () -> Void = {}
    var onKill: () -> Void = {}
    var onDismiss: () -> Void = {}

    private var e: ProcEntry { entry }
    private var job: ProcJobView? { e.job }
    private var failed: Bool { job?.phase == "failed" }

    /// an agent's session title, or „Hintergrunddienste“ for omp's worker
    private var agentTitle: String? {
        guard e.kind == .agents else { return nil }
        if e.daemon == true { return String(localized: "Hintergrunddienste") }
        return e.title.map { "„\($0)“" }
    }

    private var sub: String {
        if e.kind == .agents {
            return ["PID \(e.pid)", e.daemon == true ? "__omp_worker_daemon" : "", e.cwd.map(Worktrees.homeless) ?? ""]
                .filter { !$0.isEmpty }.joined(separator: " · ")
        }
        if let service = e.service {
            return [String(localized: "omp-Dienst \(service)"), e.cwd.map(Worktrees.homeless) ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
        }
        if let cwd = e.cwd, e.kind != .other { return Worktrees.homeless(cwd) }
        return Worktrees.homeless(e.command)
    }

    var body: some View {
        HStack(alignment: .top, spacing: Gap.m) {
            IconView(e.kind.icon, size: 13)
                .foregroundStyle(e.kind.color)
                .frame(width: 24, height: 24)
                .background(e.kind.color.opacity(0.16), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
            VStack(alignment: .leading, spacing: 4) {
                InboxChipFlow(spacing: 5) {
                    Text(verbatim: e.name).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                    if let title = agentTitle {
                        Text(verbatim: title).font(Typo.note).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                    if e.leftover != nil { Pill(text: String(localized: "verwaist"), tint: Theme.red) }
                    if e.isSession { Pill(text: String(localized: "offene Sitzung"), tint: Theme.live) }
                    if e.detached == true && e.leftover == nil { Pill(text: String(localized: "ohne Terminal")) }
                    if let job { state(job) }
                }
                if let job, failed {
                    Label {
                        Text(job.error ?? String(localized: "Beenden fehlgeschlagen")).font(Typo.monoSmall)
                    } icon: {
                        IconView(.alert, size: 12)
                    }
                    .labelStyle(GapLabelStyle(spacing: 6))
                    .foregroundStyle(Theme.red)
                    .textSelection(.enabled)
                    HStack(spacing: Gap.s) {
                        Button(action: onRetry) { Label("Nochmal", icon: .refresh) }
                            .buttonStyle(.hollr(.secondary, small: true))
                        Button(action: onKill) { Text("Hart beenden …") }
                            .buttonStyle(.hollr(.danger, small: true))
                        Button("Ausblenden", action: onDismiss)
                            .buttonStyle(.hollr(.ghost, small: true))
                    }
                    .disabled(busy)
                    .padding(.top, 2)
                } else {
                    (leftoverText + Text(verbatim: sub))
                        .font(Typo.monoXS).foregroundStyle(Theme.dim).lineLimit(1).truncationMode(.middle)
                    placeLine
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 5) {
                Text(Worktrees.bytes(e.rss)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
                WorktreeSizeBar(size: e.rss, heavy: 0, max: max, rest: e.kind.color)
                if e.count > 1 {
                    Text("+\(String(e.count - 1)) Unterproz.").font(Typo.xs).foregroundStyle(Theme.dim)
                }
                if job == nil {
                    if let lock = Procs.protection(e) {
                        IconView(.key, size: 12).foregroundStyle(Theme.dim).accessibilityLabel(Text(verbatim: lock))
                    } else {
                        Text(verbatim: "\(Procs.duration(e.uptime)) · \(Procs.cpu(e.cpu))").font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
                    }
                }
            }
            .fixedSize()
        }
        .padding(.vertical, 2)
        .opacity(busy || job?.phase == "done" ? 0.6 : 1)
        .overlay { if busy { Spinner(color: Theme.accent, size: 18) } }
        .accessibilityElement(children: failed ? .contain : .combine)
    }

    private var leftoverText: Text {
        guard let why = e.leftover else { return Text(verbatim: "") }
        return Text(verbatim: Procs.leftover(why, cwd: e.cwd).text).foregroundStyle(Theme.red) + Text(verbatim: " · ")
    }

    @ViewBuilder private var placeLine: some View {
        let place = Procs.place(e)
        let ports = Procs.portsText(e.ports)
        if !place.isEmpty || !e.ports.isEmpty {
            HStack(spacing: 6) {
                if let space = e.space {
                    Button(action: onSpace) {
                        HStack(spacing: 5) {
                            RoundedRectangle(cornerRadius: 2, style: .continuous).fill(Theme.identity(space.label)).frame(width: 3, height: 11)
                            Text(verbatim: place).underline(color: Theme.borderStrong).lineLimit(1)
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint(Text("Space öffnen"))
                } else if !place.isEmpty {
                    Text(verbatim: place).lineLimit(1)
                }
                ForEach(ports.shown, id: \.self) { p in
                    Text(verbatim: ":\(p)").font(Typo.monoXS)
                        .padding(.horizontal, 5).padding(.vertical, 1)
                        .background(Theme.wash(0.08), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                }
                if ports.more > 0 { Text(verbatim: "+\(ports.more)").font(Typo.xs).foregroundStyle(Theme.dim) }
            }
            .font(Typo.sm)
            .foregroundStyle(Theme.muted)
        }
    }

    @ViewBuilder private func state(_ job: ProcJobView) -> some View {
        switch job.phase {
        case "ending":
            TimelineView(.periodic(from: .now, by: 1)) { context in
                HStack(spacing: 5) {
                    Spinner(color: Theme.work, size: 10)
                    Text("wird beendet … \(String(Int(Swift.max(0, (context.date.timeIntervalSince1970 * 1000 - job.startedAt) / 1000)))) s")
                        .font(Typo.xs.weight(.semibold)).lineLimit(1)
                }
                .foregroundStyle(Theme.work)
                .padding(.horizontal, 8)
                .frame(height: Metric.pill)
                .background(Theme.work.opacity(0.14), in: Capsule())
            }
        case "done":
            Pill(text: String(localized: "Beendet · \(Worktrees.bytes(e.rss)) frei"), tint: Theme.green, icon: .check)
        default:
            Pill(text: String(localized: "fehlgeschlagen"), tint: Theme.red)
        }
    }
}

/// A docker compose stack (or a single container) in the Container group: the Docker tab cleans them up.
struct ProcStackRow: View {
    let stack: ProcStack
    let max: Double

    var body: some View {
        let ports = Procs.portsText(stack.ports)
        HStack(alignment: .top, spacing: Gap.m) {
            IconView(.server, size: 13)
                .foregroundStyle(Theme.pink)
                .frame(width: 24, height: 24)
                .background(Theme.pink.opacity(0.16), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: stack.name).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                Text(verbatim: (stack.compose != nil ? "Compose · " : "") + String(localized: "\(String(stack.containers)) Container"))
                    .font(Typo.monoXS).foregroundStyle(Theme.dim).lineLimit(1)
                if !ports.shown.isEmpty {
                    HStack(spacing: 4) {
                        ForEach(ports.shown, id: \.self) { p in
                            Text(verbatim: ":\(p)").font(Typo.monoXS).foregroundStyle(Theme.muted)
                                .padding(.horizontal, 5).padding(.vertical, 1)
                                .background(Theme.wash(0.08), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                        }
                        if ports.more > 0 { Text(verbatim: "+\(ports.more)").font(Typo.xs).foregroundStyle(Theme.dim) }
                    }
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 5) {
                Text(Worktrees.bytes(stack.rss)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg)
                WorktreeSizeBar(size: stack.rss, heavy: 0, max: max, rest: Theme.pink)
                Text(verbatim: [stack.uptime.map(Procs.duration), Procs.cpu(stack.cpu)].compactMap { $0 }.joined(separator: " · "))
                    .font(Typo.xs).foregroundStyle(Theme.dim).lineLimit(1)
            }
            .fixedSize()
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

/// „… beenden?“ – names exactly what ends: PID, name, project/space, ports and the memory it frees, the biggest of its
/// processes below. SIGTERM first; an agent of an open session says so loudly (its button too). `kill`: the second
/// confirmation after SIGTERM was not enough – SIGKILL, with what that leaves behind. Confirming closes it at once: the
/// server ends it in the background and the row shows it.
struct ProcEndSheet: View {
    let entry: ProcEntry
    let kill: Bool
    let onConfirm: () -> Void
    /// „Lieber im Space selbst beenden?“
    var onSpace: (() -> Void)? = nil
    @Environment(\.dismiss) private var dismiss

    private var e: ProcEntry { entry }

    private var title: String {
        if kill { return String(localized: "Hart beenden?") }
        if e.isSession { return String(localized: "Agent einer offenen Sitzung beenden?") }
        switch e.kind {
        case .dev: return String(localized: "Dev-Server beenden?")
        case .browser: return String(localized: "Test-Browser beenden?")
        case .agents: return String(localized: "Agent beenden?")
        default: return String(localized: "Prozess beenden?")
        }
    }

    private var place: String {
        var parts: [String] = []
        if e.isSession, let title = e.title {
            let head = e.space?.label ?? e.project ?? ""
            parts.append(head + (head.isEmpty ? "" : ", ") + String(localized: "Sitzung „\(title)“"))
        } else if !Procs.place(e).isEmpty {
            parts.append(Procs.place(e))
        }
        if e.ports.count == 1 {
            parts.append(String(localized: "Port \(String(e.ports[0]))"))
        } else if e.ports.count > 1 {
            parts.append(String(localized: "Ports \(Procs.portList(e.ports))"))
        }
        return parts.joined(separator: ", ")
    }

    /// what still runs after SIGTERM, or all of it
    private var left: Int { kill ? (e.job?.left?.count ?? e.count) : e.count }

    private var command: String {
        var pids: [Int]
        if kill, let l = e.job?.left, !l.isEmpty { pids = l } else { pids = [e.pid] + e.members.map(\.pid).filter { $0 != e.pid } }
        pids = Array(pids.prefix(3))
        return "kill -\(kill ? "KILL" : "TERM") " + pids.map(String.init).joined(separator: " ") + (left > pids.count ? " …" : "")
    }

    private var who: String {
        let size = Worktrees.bytes(e.rss)
        if kill { return "\(e.name) · " + String(localized: "\(String(left)) Prozesse laufen nach SIGTERM weiter") + ", \(size)" }
        if !place.isEmpty { return String(localized: "Beendet PID \(String(e.pid)) \(e.name) (\(place)), \(size)") }
        return String(localized: "Beendet PID \(String(e.pid)) \(e.name), \(size)")
    }

    var body: some View {
        DialogScaffold(icon: .stop, tone: .danger, title: title, onClose: { dismiss() }) {
            Text(verbatim: who).font(Typo.note).foregroundStyle(Theme.muted).padding(.top, -10).textSelection(.enabled)
            if kill {
                loud(String(localized: "SIGKILL lässt keine Zeit zum Aufräumen"),
                     String(localized: "Offene Dateien, Sperren und temporäre Profile bleiben liegen. Für einen verwaisten Test-Browser ist das in Ordnung – für eine Datenbank nicht."))
            } else {
                if e.isSession {
                    loud(String(localized: "Das ist der Agent hinter einer offenen Sitzung"),
                         String(localized: "Was er gerade tut, bricht ab. Der Space \(e.space?.label ?? "") bleibt offen, das Pane zeigt danach nur noch die Shell."))
                    if let onSpace {
                        HStack(spacing: Gap.s) {
                            Text("Lieber im Space selbst beenden?").font(Typo.note).foregroundStyle(Theme.muted)
                            Button {
                                dismiss()
                                onSpace()
                            } label: { Label("Space öffnen", systemImage: "square.stack.3d.up") }
                                .buttonStyle(.hollr(.ghost, small: true))
                        }
                    }
                }
                Text(verbatim: intro).foregroundStyle(Theme.muted)
                if e.count > 1 { members }
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: Gap.s) {
                        IconView(.cpu, size: 14).foregroundStyle(Theme.muted)
                        (Text("Wird frei:") + Text(verbatim: " ") + Text(Worktrees.bytes(e.rss)).font(Typo.mono.weight(.semibold)).foregroundStyle(Theme.fg))
                            .foregroundStyle(Theme.muted)
                    }
                    if !e.ports.isEmpty {
                        Text("die Ports \(Procs.portList(e.ports)) werden frei").font(Typo.sm).foregroundStyle(Theme.dim).padding(.leading, 22)
                    }
                }
                .font(Typo.note)
            }
        } footer: {
            VStack(spacing: Gap.s) {
                Button {
                    onConfirm()
                    dismiss()
                } label: {
                    Label(kill ? String(localized: "Hart beenden") : e.isSession ? String(localized: "Agent trotzdem beenden") : String(localized: "Beenden"),
                          icon: .stop)
                }
                .buttonStyle(WorktreeSolidButtonStyle(color: Theme.red))
                Button("Abbrechen") { dismiss() }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                Text(verbatim: command).font(Typo.monoXS).foregroundStyle(Theme.dim).lineLimit(1).truncationMode(.middle)
            }
            .frame(maxWidth: .infinity)
        }
        .dialogSheet()
    }

    private var intro: String {
        var parts: [String] = []
        if e.count > 1 {
            parts.append(e.kind == .dev ? String(localized: "Der ganze Stack endet: \(String(e.count)) Prozesse.")
                                        : String(localized: "\(String(e.count)) Prozesse enden mit ihm."))
        }
        if let service = e.service { parts.append(String(localized: "Gestartet als omp-Dienst \(service).")) }
        parts.append(String(localized: "Erst freundlich (SIGTERM) – was nach 10 s noch läuft, zeigt Hollr dir an."))
        return parts.joined(separator: " ")
    }

    private var members: some View {
        let shown = Array(e.members.prefix(5))
        return VStack(alignment: .leading, spacing: 4) {
            ForEach(shown, id: \.pid) { m in
                HStack(spacing: 10) {
                    Text(verbatim: String(m.pid)).foregroundStyle(Theme.dim).frame(width: 52, alignment: .leading)
                    Text(Worktrees.bytes(m.rss)).frame(width: 62, alignment: .trailing)
                    Text(verbatim: m.name).lineLimit(1)
                }
            }
            if e.count > shown.count {
                Text("… und \(String(e.count - shown.count)) weitere").foregroundStyle(Theme.dim)
            }
        }
        .font(Typo.monoSmall)
        .foregroundStyle(Theme.muted)
        .padding(.vertical, 10).padding(.horizontal, Gap.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.raised, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }

    private func loud(_ head: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(head, icon: .alert).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.red)
            Text(text).font(Typo.note).foregroundStyle(Theme.muted)
        }
        .padding(.vertical, 12).padding(.horizontal, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.red.opacity(0.1), in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.row, style: .continuous).strokeBorder(Theme.red.opacity(0.38), lineWidth: 1))
    }
}
