import SwiftUI

/// Hollr Next Inbox (first tab): everything that waits for you across all machines – questions answered with one
/// tap, Freigaben allowed or denied right here, new results and errors, and below what is working right now.
/// Swipe left: „Später“ / „Erledigt“; swipe right: answer, allow or open.
struct InboxView: View {
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @Environment(SessionStore.self) private var sessions
    @Environment(Inbox.self) private var inbox
    @Environment(\.openAgent) private var openAgent
    @State private var filter: InboxFilter = .all
    /// the answer sheet („Eigene Antwort …“, a tap on a question)
    @State private var answering: InboxEntry?
    /// the Freigabe sheet (a tap on a Freigabe)
    @State private var approving: InboxEntry?
    /// no shell to open chats in: the chat opens as sheet here
    @State private var localAgent: String?
    /// an answer or „Erledigt“ didn't reach the server – shown, the card comes back
    @State private var actionError: String?

    var body: some View {
        List {
            header.inboxRow(top: Gap.s, bottom: Gap.m)
            filterBar.inboxRow(bottom: Gap.s)
            cards
            if filter == .all {
                rowsSection(String(localized: "Arbeitet gerade"), workingRefs)
                rowsSection(String(localized: "Ruhig"), lingeringRefs)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .environment(\.defaultMinListRowHeight, 0)
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle("Inbox")
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await refresh() }
        .animation(.easeInOut(duration: 0.25), value: inbox.entries.map(\.id))
        .inboxFeed()
        .sheet(item: $answering) { entry in
            InboxAnswerSheet(entry: entry, openChat: { answering = nil; open(entry.ref.id) })
                .presentationDetents([.medium, .large])
                .dialogSheet()
        }
        .sheet(item: $approving) { entry in
            if let approval = entry.approval {
                InboxApprovalSheet(entry: entry, approval: approval,
                                   decide: { index in approving = nil; pick(entry, index) },
                                   openChat: { approving = nil; open(entry.ref.id) })
                    .presentationDetents([.medium, .large])
                    .dialogSheet()
            }
        }
        .sheet(item: Binding(get: { localAgent.map(SheetID.init) }, set: { localAgent = $0?.id })) { item in
            AgentSheet(agentId: item.id)
                .presentationDetents([.fraction(0.82), .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Theme.bg)
        }
        .alert("Fehler", isPresented: Binding(get: { actionError != nil }, set: { if !$0 { actionError = nil } })) {
            Button("OK") { actionError = nil }
        } message: { Text(actionError ?? "") }
    }

    // MARK: Head

    private var header: some View {
        HStack(alignment: .center, spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Inbox")
                    .font(Typo.display)
                    .displayTracking()
                    .foregroundStyle(Theme.fg)
                    .accessibilityAddTraits(.isHeader)
                Text(summary)
                    .font(Typo.md)
                    .foregroundStyle(Theme.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            Spacer(minLength: Gap.s)
            filterMenu
        }
    }

    /// „2 brauchen dich · 1 Ergebnis · 2 arbeiten“
    private var summary: String {
        guard herdr.loaded else { return String(localized: "Lädt …") }
        let needs = inbox.entries.filter(\.needsYou).count
        let results = inbox.entries.count - needs
        let working = workingRefs.count
        var parts: [String] = []
        if needs > 0 {
            parts.append(needs == 1 ? String(localized: "1 braucht dich") : String(localized: "\(needs) brauchen dich"))
        }
        if results > 0 {
            parts.append(results == 1 ? String(localized: "1 Ergebnis") : String(localized: "\(results) Ergebnisse"))
        }
        if working > 0 {
            parts.append(working == 1 ? String(localized: "1 arbeitet") : String(localized: "\(working) arbeiten"))
        }
        return parts.isEmpty ? String(localized: "Nichts wartet auf dich") : parts.joined(separator: " · ")
    }

    private var filterMenu: some View {
        Menu {
            Picker("Filter", selection: $filter) {
                ForEach(InboxFilter.allCases, id: \.self) { option in
                    Text(option.title).tag(option)
                }
            }
            if inbox.entries.contains(where: { $0.kind == .done }) {
                Button { seenAllResults() } label: {
                    Label("Alle Ergebnisse als gesehen markieren", systemImage: "checkmark.circle")
                }
            }
        } label: {
            Image(systemName: "line.3.horizontal.decrease")
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(filter == .all ? Theme.fg : Theme.accent)
                .frame(width: 40, height: 40)
                .background(Theme.card, in: Circle())
                .contentShape(Circle())
        }
        .accessibilityLabel("Filter")
    }

    /// Alle · Fragen · Freigaben · Fertig – one capsule track, the chosen one raised
    private var filterBar: some View {
        HStack(spacing: 0) {
            ForEach(InboxFilter.allCases, id: \.self) { option in
                filterSegment(option)
            }
        }
        .padding(3)
        .background(Theme.card, in: Capsule())
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Filter")
    }

    private func filterSegment(_ option: InboxFilter) -> some View {
        let on = option == filter
        let count = inbox.entries.filter { option.includes($0) }.count
        return Button {
            withAnimation(.easeOut(duration: 0.15)) { filter = option }
        } label: {
            HStack(spacing: 4) {
                Text(option.title)
                    .font(Typo.md.weight(on ? .semibold : .medium))
                    .foregroundStyle(on ? Theme.fg : Theme.muted)
                if option == .all && count > 0 {
                    Text(verbatim: "\(count)")
                        .font(Typo.md.weight(.medium).monospacedDigit())
                        .foregroundStyle(on ? Theme.fg : Theme.dim)
                }
            }
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, minHeight: Metric.control)
            .background {
                if on { Capsule().fill(Theme.elevated).elevation(.card, radius: 99) }
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: Cards

    @ViewBuilder private var cards: some View {
        let shown = inbox.entries.filter { filter.includes($0) }
        if shown.isEmpty {
            emptyState.inboxRow(top: Gap.xxl, bottom: Gap.xl)
        } else {
            ForEach(Array(shown.enumerated()), id: \.element.id) { index, entry in
                card(entry, glows: index == 0 && entry.needsYou)
            }
            swipeHint.inboxRow(top: 2, bottom: Gap.s)
        }
    }

    private func card(_ entry: InboxEntry, glows: Bool) -> some View {
        InboxEntryCard(entry: entry, glows: glows,
                       open: { open(entry.ref.id) },
                       answer: { answering = entry },
                       pick: { pick(entry, $0) },
                       approve: { approving = entry },
                       dismiss: { dismiss(entry) })
            .inboxRow(top: 6, bottom: 6)
            .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                Button { dismiss(entry) } label: { Label("Erledigt", systemImage: "checkmark") }
                    .tint(Theme.green)
                Button { dismiss(entry) } label: { Label("Später", systemImage: "clock") }
                    .tint(Theme.warn)
            }
            .swipeActions(edge: .leading, allowsFullSwipe: true) { leadingAction(entry) }
    }

    /// swipe right: the card's main thing – allow a Freigabe, answer a question, open a result
    @ViewBuilder private func leadingAction(_ entry: InboxEntry) -> some View {
        if let approval = entry.approval {
            Button { pick(entry, approval.allow) } label: { Label("Erlauben", systemImage: "checkmark") }
                .tint(Theme.accent)
        } else if entry.kind == .ask || entry.kind == .waiting {
            Button { answering = entry } label: { Label("Antworten", systemImage: "arrowshape.turn.up.left") }
                .tint(Theme.accent)
        } else {
            Button { open(entry.ref.id) } label: { Label("Ansehen", systemImage: "bubble.left") }
                .tint(Theme.accent)
        }
    }

    private var swipeHint: some View {
        Text("← wischen: erledigt / später · → wischen: antworten")
            .font(Typo.sm)
            .foregroundStyle(Theme.dim)
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
    }

    @ViewBuilder private var emptyState: some View {
        if !herdr.loaded {
            VStack(spacing: Gap.m) {
                Spinner(color: Theme.muted, size: 18)
                Text("Lädt …").font(Typo.md).foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity)
        } else {
            VStack(spacing: Gap.s) {
                IconView(.check, size: 22)
                    .foregroundStyle(Theme.live)
                    .frame(width: 56, height: 56)
                    .background(Theme.live.opacity(0.14), in: Circle())
                Text("Alles erledigt")
                    .font(Typo.title)
                    .foregroundStyle(Theme.fg)
                    .padding(.top, Gap.xs)
                Text(filter == .all
                     ? String(localized: "Nichts wartet auf dich. Fragen, Freigaben und neue Ergebnisse erscheinen hier.")
                     : String(localized: "Nichts in diesem Filter."))
                    .font(Typo.md)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 300)
            }
            .frame(maxWidth: .infinity)
        }
    }

    // MARK: Arbeitet gerade, Ruhig

    /// agents at work, not from hidden spaces, the longest running first – not a run's session that outlived its run
    private var workingRefs: [AgentRef] {
        herdr.allAgents(store.servers, includeShells: false)
            .filter { $0.pane.agent != nil && $0.pane.lingering == nil && !herdr.hides($0) && herdr.shownStatus($0) == "working" }
            .sorted { ($0.pane.since ?? 0) < ($1.pane.since ?? 0) }
    }

    /// Sandcastle sessions herdr still calls working after their run ended (they wait on background jobs): quiet, as
    /// on the desktop's „Ruhig“, the newest end first
    private var lingeringRefs: [AgentRef] {
        herdr.allAgents(store.servers, includeShells: false)
            .filter { $0.pane.lingering != nil && !herdr.hides($0) && herdr.shownStatus($0) == "working" }
            .sorted { ($0.pane.lingering?.runEnded ?? 0) > ($1.pane.lingering?.runEnded ?? 0) }
    }

    @ViewBuilder private func rowsSection(_ title: String, _ refs: [AgentRef]) -> some View {
        if !refs.isEmpty {
            SectionHeader(title: title, trailing: "\(refs.count)")
                .inboxRow(top: Gap.l, bottom: Gap.xs)
            VStack(spacing: 0) {
                ForEach(Array(refs.enumerated()), id: \.element.id) { index, ref in
                    if index > 0 {
                        Rectangle().fill(Theme.border).frame(height: 1).padding(.leading, 56)
                    }
                    InboxWorkingRow(ref: ref) { open(ref.id) }
                }
            }
            .background(Theme.card, in: RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
            .elevation(.card, radius: Radius.lg)
            .inboxRow(top: 0, bottom: Gap.xxl)
        }
    }

    // MARK: Actions

    private func open(_ id: String) {
        if let openAgent { openAgent(id) } else { localAgent = id }
    }

    /// one tap on an option (a chip, Erlauben / Ablehnen): answered, off the list until the agent needs you again
    private func pick(_ entry: InboxEntry, _ index: Int) {
        Haptics.tap(.medium)
        let session = sessions.session(for: entry.ref)
        let ask = entry.turn
        withAnimation { inbox.markAnswered(entry) }
        Task {
            let sent = await session.answer(ask: ask, picks: [AskPick(options: [index])])
            if !sent { actionError = session.lastError ?? String(localized: "Antwort nicht gesendet.") }
        }
    }

    /// „Später“ / „Erledigt“: off the list right away, on every device once the server has it
    private func dismiss(_ entry: InboxEntry) {
        Haptics.tap(.light)
        withAnimation { inbox.dismiss(entry) }
        Task {
            do { try await herdr.dismiss(entry) } catch { actionError = error.localizedDescription }
        }
    }

    private func seenAllResults() {
        for entry in inbox.entries where entry.kind == .done { dismiss(entry) }
    }

    private func refresh() async {
        await herdr.refresh(store.servers, force: true)
        await inbox.update(herdr.allAgents(store.servers, includeShells: false).filter { !herdr.hides($0) },
                           shared: herdr.shared)
    }
}

// MARK: - Filter and kinds

/// The Inbox filter: Alle · Fragen · Freigaben · Fertig
enum InboxFilter: Hashable, CaseIterable {
    case all, questions, approvals, done

    var title: String {
        switch self {
        case .all: return String(localized: "Alle")
        case .questions: return String(localized: "Fragen")
        case .approvals: return String(localized: "Freigaben")
        case .done: return String(localized: "Fertig")
        }
    }

    func includes(_ entry: InboxEntry) -> Bool {
        switch self {
        case .all: return true
        case .questions: return (entry.kind == .ask || entry.kind == .waiting) && entry.approval == nil
        case .approvals: return entry.approval != nil
        case .done: return entry.kind == .done || entry.kind == .error
        }
    }
}

/// A Freigabe: a question whose options allow or deny something (omp asks „Erlauben · Immer erlauben · Ablehnen“,
/// agents in English „Allow · Always allow · Deny“). Indexes into the entry's options.
struct InboxApproval: Equatable {
    let allow: Int
    let always: Int?
    let deny: Int

    private static let allowWords: Set<String> = ["erlauben", "zulassen", "freigeben", "ausführen", "allow", "approve",
                                                  "ja", "yes", "ok", "run"]
    private static let denyWords: Set<String> = ["ablehnen", "verweigern", "nicht", "abbrechen", "deny", "reject",
                                                 "decline", "nein", "no", "cancel"]
    private static let alwaysWords = ["immer", "always", "nicht mehr fragen", "don't ask again", "dont ask again"]

    init?(_ options: [String]) {
        guard options.count >= 2, options.count <= 4 else { return nil }
        var allow: Int?, always: Int?, deny: Int?
        for (index, option) in options.enumerated() {
            let text = option.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
            let first = text.split(whereSeparator: { !$0.isLetter && $0 != "'" }).first.map(String.init) ?? ""
            if Self.alwaysWords.contains(where: { text.contains($0) }) {
                if always == nil { always = index }
            } else if Self.denyWords.contains(first) {
                if deny == nil { deny = index }
            } else if Self.allowWords.contains(first) {
                if allow == nil { allow = index }
            }
        }
        guard let allow, let deny else { return nil }
        self.allow = allow
        self.always = always
        self.deny = deny
    }
}

extension InboxEntry {
    /// a question that is a Freigabe (allow / deny)
    var approval: InboxApproval? { kind == .ask ? InboxApproval(options) : nil }

    /// questions, Freigaben, waiting agents and errors want you; results are just news
    var needsYou: Bool { kind != .done }
}

/// „2 Min“ on a card: how long ago the agent entered its state (server time, ms)
enum InboxTime {
    static func short(_ since: Double?, now: Date) -> String? {
        guard let since else { return nil }
        let minutes = Int(max(0, now.timeIntervalSince1970 - since / 1000) / 60)
        if minutes < 1 { return String(localized: "jetzt") }
        if minutes < 60 { return String(localized: "\(minutes) Min") }
        let hours = minutes / 60
        if hours < 24 { return String(localized: "\(hours) Std") }
        return String(localized: "\(hours / 24) T")
    }
}

// MARK: - Shared plumbing

private struct OpenAgentKey: EnvironmentKey { static let defaultValue: ((String) -> Void)? = nil }

extension EnvironmentValues {
    /// set by the shell: opens an agent (`AgentRef.id`) as the chat sheet
    var openAgent: ((String) -> Void)? {
        get { self[OpenAgentKey.self] }
        set { self[OpenAgentKey.self] = newValue }
    }
}

/// Keeps the inbox current: on every herdr change (the live feed makes this immediate) and on every change of what
/// was seen, dismissed or marked unread (on any device).
private struct InboxFeed: ViewModifier {
    @Environment(ServerStore.self) private var store
    @Environment(HerdrStore.self) private var herdr
    @Environment(Inbox.self) private var inbox

    /// what the inbox is built from: the agents, which spaces are hidden, what was seen / dismissed / marked unread
    private struct Input: Equatable {
        let trees: [UUID: [Workspace]]
        let hidden: [UUID: Set<String>]
        let shared: [UUID: SharedState]
    }

    func body(content: Content) -> some View {
        content.task(id: Input(trees: herdr.trees, hidden: herdr.hiddenIds, shared: herdr.shared)) {
            await inbox.update(herdr.allAgents(store.servers, includeShells: false).filter { !herdr.hides($0) },
                               shared: herdr.shared)
        }
    }
}

extension View {
    /// keep `Inbox` current while this view is on screen (the Inbox tab, the Übersicht)
    func inboxFeed() -> some View { modifier(InboxFeed()) }

    /// a full-width Inbox list row: no separator, no background, page margins
    fileprivate func inboxRow(top: CGFloat = 0, bottom: CGFloat = 0) -> some View {
        listRowInsets(EdgeInsets(top: top, leading: Gap.l, bottom: bottom, trailing: Gap.l))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}
