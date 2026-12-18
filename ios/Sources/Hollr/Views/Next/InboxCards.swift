import SwiftUI

/// One Inbox card (Hollr Next): agent badge, space › session, age and a state pill on top; below what it is about –
/// a question with answer chips, a Freigabe with Ablehnen / Erlauben, a waiting agent, a result or an error.
struct InboxEntryCard: View {
    let entry: InboxEntry
    /// the top card: amber glow (only one thing on the page glows)
    let glows: Bool
    let open: () -> Void
    /// the answer sheet
    let answer: () -> Void
    /// answered with option `index`
    let pick: (Int) -> Void
    /// the Freigabe sheet
    let approve: () -> Void
    /// „Erledigt“
    let dismiss: () -> Void

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: Radius.lg, style: .continuous) }

    var body: some View {
        VStack(alignment: .leading, spacing: Gap.m) {
            head
            content
        }
        .padding(Gap.l)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.card, in: shape)
        .background(glows ? Theme.warn.opacity(0.05) : .clear, in: shape)
        .modifier(InboxCardChrome(glows: glows))
        .contentShape(shape)
        .contextMenu { menu }
    }

    // MARK: head

    /// the session's name when it differs from the space (else the agent's own title)
    private var session: String? {
        if entry.ref.title != entry.ref.workspace { return entry.ref.title }
        let title = entry.ref.pane.title.trimmingCharacters(in: .whitespaces)
        return title.isEmpty || title == entry.ref.workspace ? nil : title
    }

    private var head: some View {
        HStack(spacing: Gap.s) {
            AgentBadge(pane: entry.ref.pane)
            HStack(spacing: 6) {
                ProjectBar(color: Theme.identity(entry.ref.workspace), height: 13)
                Text(entry.ref.workspace)
                    .font(Typo.md.weight(.semibold))
                    .foregroundStyle(Theme.fg)
                    .lineLimit(1)
                    .layoutPriority(1)
                if let session {
                    Text(verbatim: "›").font(Typo.md).foregroundStyle(Theme.dim)
                    Text(session).font(Typo.md).foregroundStyle(Theme.muted).lineLimit(1)
                }
            }
            Spacer(minLength: Gap.xs)
            TimelineView(.periodic(from: .now, by: 30)) { context in
                if let age = InboxTime.short(entry.ref.pane.since, now: context.date) {
                    Text(age).font(Typo.sm).foregroundStyle(Theme.dim).lineLimit(1).fixedSize()
                }
            }
            InboxStatePill(entry: entry)
        }
        .contentShape(Rectangle())
        .onTapGesture(perform: open)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityHint("Chat öffnen")
    }

    // MARK: content

    @ViewBuilder private var content: some View {
        if let approval = entry.approval {
            approvalBody(approval)
        } else {
            switch entry.kind {
            case .ask: questionBody
            case .waiting: waitingBody
            case .done: resultBody
            case .error: errorBody
            }
        }
    }

    private var questionBody: some View {
        VStack(alignment: .leading, spacing: Gap.m) {
            Text(entry.text)
                .font(.body.weight(.semibold))
                .foregroundStyle(Theme.fg)
                .lineLimit(5)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture(perform: answer)
            if entry.options.isEmpty {
                // several questions or multi-select: answered in the sheet (text) or the chat
                HStack(spacing: Gap.s) {
                    Button(action: answer) { Label("Antworten", icon: .reply) }
                        .buttonStyle(.hollr(.primary, small: true))
                    Button(action: open) { Text("Ansehen") }
                        .buttonStyle(.hollr(.secondary, small: true))
                }
            } else {
                InboxChipFlow(spacing: Gap.s) {
                    ForEach(Array(entry.options.enumerated()), id: \.offset) { index, option in
                        Button { pick(index) } label: {
                            InboxChip(text: option, recommended: index == entry.recommended)
                        }
                        .buttonStyle(.plain)
                    }
                    Button(action: answer) { InboxChip(text: String(localized: "Eigene Antwort …"), quiet: true) }
                        .buttonStyle(.plain)
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Antwortoptionen")
            }
        }
    }

    private func approvalBody(_ approval: InboxApproval) -> some View {
        VStack(alignment: .leading, spacing: Gap.m) {
            Text(entry.text)
                .font(Typo.mono)
                .foregroundStyle(Theme.fg)
                .lineLimit(3)
                .padding(.horizontal, Gap.m).padding(.vertical, 10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.termBg, in: RoundedRectangle(cornerRadius: Radius.md, style: .continuous))
                .contentShape(Rectangle())
                .onTapGesture(perform: approve)
                .accessibilityHint("Freigabe ansehen")
            HStack(spacing: Gap.s) {
                Button { pick(approval.deny) } label: { Text("Ablehnen") }
                    .buttonStyle(.hollr(.secondary, fullWidth: true))
                Button { pick(approval.allow) } label: { Text("Erlauben") }
                    .buttonStyle(.hollr(.primary, fullWidth: true))
            }
            if let always = approval.always {
                Button { pick(always) } label: { Text("Immer erlauben in \(entry.ref.workspace)") }
                    .buttonStyle(.hollr(.ghost, small: true, fullWidth: true))
            }
        }
    }

    private var waitingBody: some View {
        VStack(alignment: .leading, spacing: Gap.m) {
            if !entry.text.isEmpty {
                Text(entry.text)
                    .font(Typo.md)
                    .foregroundStyle(Theme.muted)
                    .lineLimit(3)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                    .onTapGesture(perform: open)
            }
            HStack(spacing: Gap.s) {
                Button(action: answer) { Label("Antworten", icon: .reply) }
                    .buttonStyle(.hollr(.primary, small: true))
                Button(action: open) { Text("Ansehen") }
                    .buttonStyle(.hollr(.secondary, small: true))
            }
        }
    }

    private var resultBody: some View {
        HStack(alignment: .bottom, spacing: Gap.m) {
            Text(entry.text.isEmpty ? String(localized: "Fertig.") : entry.text)
                .font(Typo.md)
                .foregroundStyle(Theme.muted)
                .lineLimit(3)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture(perform: open)
            Button(action: open) { Text("Ansehen") }
                .buttonStyle(.hollr(.secondary, small: true))
        }
    }

    private var errorBody: some View {
        VStack(alignment: .leading, spacing: Gap.m) {
            Text(verbatim: "× " + (entry.text.isEmpty ? String(localized: "Fehler") : entry.text))
                .font(Typo.mono)
                .foregroundStyle(Theme.red)
                .lineLimit(3)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture(perform: open)
            HStack(spacing: Gap.s) {
                Button(action: open) { Text("Ansehen") }
                    .buttonStyle(.hollr(.secondary, small: true))
                Button(action: answer) { Label("Antworten", icon: .reply) }
                    .buttonStyle(.hollr(.ghost, small: true))
            }
        }
    }

    @ViewBuilder private var menu: some View {
        Button(action: open) { Label("Chat öffnen", icon: .message) }
        if entry.approval != nil {
            Button(action: approve) { Label("Freigabe ansehen", systemImage: "shield") }
        } else if entry.kind != .done {
            Button(action: answer) { Label("Antworten", icon: .reply) }
        }
        Button(action: dismiss) { Label("Erledigt", icon: .check) }
    }
}

/// the top card glows amber, the rest sit on a card shadow
private struct InboxCardChrome: ViewModifier {
    let glows: Bool

    func body(content: Content) -> some View {
        if glows {
            content.glow(.waiting, radius: Radius.lg)
        } else {
            content.elevation(.card, radius: Radius.lg)
        }
    }
}

/// „fragt“ / „Freigabe“ / „wartet“ / „fertig“ / „Fehler“: a dot and the word in the state's colour
struct InboxStatePill: View {
    let entry: InboxEntry

    private var style: (label: String, color: Color) {
        if entry.approval != nil { return (String(localized: "Freigabe"), Theme.warn) }
        switch entry.kind {
        case .ask: return (String(localized: "fragt"), Theme.warn)
        case .waiting: return (String(localized: "wartet"), Theme.warn)
        case .done: return (String(localized: "fertig"), Theme.accent)
        case .error: return (String(localized: "Fehler"), Theme.red)
        }
    }

    var body: some View {
        let style = style
        HStack(spacing: 5) {
            Circle().fill(style.color).frame(width: 6, height: 6)
            Text(style.label).font(Typo.sm.weight(.semibold)).foregroundStyle(style.color).lineLimit(1)
        }
        .padding(.horizontal, 9)
        .frame(minHeight: Metric.pill + 4)
        .background(style.color.opacity(0.14), in: Capsule())
        .fixedSize()
    }
}

/// An answer chip on a question card; the recommended one framed in accent, „Eigene Antwort …“ quiet.
struct InboxChip: View {
    let text: String
    var recommended = false
    var quiet = false

    var body: some View {
        Text(text)
            .font(Typo.md.weight(quiet ? .regular : .medium))
            .foregroundStyle(quiet ? Theme.muted : Theme.fg)
            .lineLimit(1)
            .truncationMode(.tail)
            .padding(.horizontal, 14)
            .frame(minHeight: Metric.button)
            .background(quiet ? Color.clear : Theme.washSoft, in: Capsule())
            .overlay(Capsule().strokeBorder(recommended ? Theme.accent.opacity(0.7) : Theme.borderStrong, lineWidth: 1))
            .contentShape(Capsule())
            .accessibilityHint(recommended ? String(localized: "Empfohlen") : "")
    }
}

/// Chips in rows: as many per row as fit, a chip wider than the row is squeezed to it.
struct InboxChipFlow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let height = rows.last.map { $0.y + $0.height } ?? 0
        let width = rows.map(\.width).max() ?? 0
        return CGSize(width: proposal.width ?? width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let rows = arrange(width: bounds.width, subviews: subviews)
        for row in rows {
            for item in row.items {
                subviews[item.index].place(at: CGPoint(x: bounds.minX + item.x, y: bounds.minY + row.y),
                                           proposal: ProposedViewSize(width: item.width, height: row.height))
            }
        }
    }

    private struct Row {
        var items: [(index: Int, x: CGFloat, width: CGFloat)] = []
        var y: CGFloat = 0
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = []
        var row = Row()
        for index in subviews.indices {
            let ideal = subviews[index].sizeThatFits(.unspecified)
            let itemWidth = min(ideal.width, width)
            if !row.items.isEmpty && row.width + spacing + itemWidth > width {
                rows.append(row)
                row = Row(y: row.y + row.height + spacing)
            }
            let x = row.items.isEmpty ? 0 : row.width + spacing
            row.items.append((index: index, x: x, width: itemWidth))
            row.width = x + itemWidth
            row.height = max(row.height, ideal.height)
        }
        if !row.items.isEmpty { rows.append(row) }
        return rows
    }
}

/// A row under „Arbeitet gerade“: badge, space · session, what it does and for how long, a pulsing violet dot. A run's
/// session that outlived its run (under „Ruhig“): what it waits on and how long ago its run ended, a quiet dot.
struct InboxWorkingRow: View {
    let ref: AgentRef
    let open: () -> Void

    private var name: String {
        ref.title == ref.workspace ? ref.workspace : "\(ref.workspace) · \(ref.title)"
    }

    private func detail(_ now: Date) -> String {
        if let lingering = ref.pane.lingering {
            let line = String(localized: "Lauf fertig · wartet auf Hintergrund-Job")
            return InboxTime.short(lingering.runEnded, now: now).map { "\(line) · \($0)" } ?? line
        }
        var parts: [String] = []
        let title = ref.pane.title.trimmingCharacters(in: .whitespaces)
        if !title.isEmpty && title != ref.title && title != ref.workspace { parts.append(title) }
        if let since = ref.pane.since {
            let minutes = Int(max(0, now.timeIntervalSince1970 - since / 1000) / 60)
            parts.append(minutes < 1 ? String(localized: "seit eben")
                         : minutes < 60 ? String(localized: "seit \(minutes) Min.")
                         : String(localized: "seit \(minutes / 60) Std. \(minutes % 60) Min."))
        }
        return parts.isEmpty ? String(localized: "arbeitet") : parts.joined(separator: " · ")
    }

    var body: some View {
        Button(action: open) {
            HStack(spacing: Gap.m) {
                AgentBadge(pane: ref.pane)
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        Text(detail(context.date)).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                }
                Spacer(minLength: Gap.s)
                if ref.pane.lingering == nil {
                    StatusDot(status: "working", size: 9, pulse: true)
                        .padding(4)
                        .background(Theme.work.opacity(0.14), in: Circle())
                } else {
                    StatusDot(status: "idle", size: 9).padding(4)
                }
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Chat öffnen")
    }
}
