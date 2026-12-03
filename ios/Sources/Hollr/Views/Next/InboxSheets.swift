import SwiftUI

/// Head of an Inbox sheet: agent badge, space › session, close.
private struct InboxSheetHead: View {
    let ref: AgentRef
    let close: () -> Void

    var body: some View {
        HStack(spacing: Gap.s) {
            AgentBadge(pane: ref.pane)
            ProjectBar(color: Theme.identity(ref.workspace), height: 13)
            Text(ref.workspace).font(Typo.md.weight(.semibold)).foregroundStyle(Theme.fg).lineLimit(1)
            if ref.title != ref.workspace {
                Text(verbatim: "›").font(Typo.md).foregroundStyle(Theme.dim)
                Text(ref.title).font(Typo.md).foregroundStyle(Theme.muted).lineLimit(1)
            }
            Spacer(minLength: Gap.s)
            Button(action: close) { IconView(.x, size: 14) }
                .buttonStyle(.icon(size: 36))
                .background(Theme.washSoft, in: Circle())
                .accessibilityLabel("Schließen")
        }
        .padding(.top, Gap.l + Gap.xs).padding(.horizontal, Gap.l + 4).padding(.bottom, Gap.m)
    }
}

/// The question as the agent asked it, loaded from its timeline: option details and what it said before asking.
private struct InboxAskDetail {
    var question: AskQuestion?
    /// the agent's last words before the question
    var context: String?

    static func load(_ entry: InboxEntry) async -> InboxAskDetail? {
        guard entry.kind == .ask,
              let timeline = try? await HollrClient.timeline(entry.ref.server, pane: entry.ref.pane.pane, limit: 30)
        else { return nil }
        let items = timeline.visibleItems
        guard let at = items.lastIndex(where: { $0.id == entry.turn }) else { return nil }
        var detail = InboxAskDetail()
        if case let .ask(_, questions, _, _) = items[at] { detail.question = questions.first }
        for item in items[..<at].reversed() {
            if case let .text(_, text) = item {
                detail.context = InboxEntry.plain(text, max: 280)
                break
            }
        }
        return detail
    }
}

// MARK: - Antworten

/// „Inbox · Antworten“: the question, its options with their details, „Oder eigene Antwort …“, Chat öffnen / Antworten.
/// The own answer uses the chat's draft: what you start here is still there in the chat.
struct InboxAnswerSheet: View {
    let entry: InboxEntry
    let openChat: () -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(SessionStore.self) private var sessions
    @Environment(DraftStore.self) private var drafts
    @Environment(Inbox.self) private var inbox
    @State private var detail: InboxAskDetail?
    @State private var picked: Int?
    @State private var sending = false
    @State private var error: String?
    @FocusState private var focused: Bool

    /// one tap on an option answers it (omp's ask); without options the text goes to the agent
    private var hasOptions: Bool { entry.kind == .ask && !entry.options.isEmpty }

    private var text: String {
        drafts.draft(for: entry.ref).text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var ready: Bool { !sending && (picked != nil || !text.isEmpty) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            InboxSheetHead(ref: entry.ref) { dismiss() }
            ScrollView {
                VStack(alignment: .leading, spacing: Gap.m) {
                    prompt
                    if hasOptions { options }
                    field
                    if let error {
                        Text(error).font(Typo.sm).foregroundStyle(Theme.red)
                    }
                }
                .padding(.horizontal, Gap.l + 4)
                .padding(.bottom, Gap.l)
            }
            .scrollBounceBehavior(.basedOnSize)
            footer
        }
        .background(Theme.side)
        .task { detail = await InboxAskDetail.load(entry) }
        .onAppear { if picked == nil, hasOptions { picked = entry.recommended } }
    }

    @ViewBuilder private var prompt: some View {
        if entry.kind == .ask {
            Text(entry.text)
                .font(Typo.title)
                .foregroundStyle(Theme.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let context = detail?.context, !context.isEmpty {
                Text(context).font(Typo.md).foregroundStyle(Theme.muted).lineLimit(4)
            }
        } else {
            Text(entry.kind == .error ? String(localized: "Fehler") : String(localized: "\(entry.ref.pane.agentName) wartet auf dich"))
                .font(Typo.title)
                .foregroundStyle(Theme.fg)
            if !entry.text.isEmpty {
                Text(entry.text).font(Typo.md).foregroundStyle(Theme.muted).lineLimit(6)
            }
        }
    }

    private var options: some View {
        VStack(spacing: Gap.s) {
            ForEach(Array(entry.options.enumerated()), id: \.offset) { index, option in
                Button {
                    Haptics.tap(.light)
                    picked = picked == index ? nil : index
                } label: { optionRow(index, option) }
                .buttonStyle(.plain)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Antwortoptionen")
    }

    private func optionRow(_ index: Int, _ option: String) -> some View {
        let on = picked == index
        let shape = RoundedRectangle(cornerRadius: Radius.row, style: .continuous)
        return HStack(spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: Gap.s) {
                    Text(option).font(.body.weight(.semibold)).foregroundStyle(Theme.fg).multilineTextAlignment(.leading)
                    if index == entry.recommended { RecommendedBadge() }
                }
                if let description = detail?.question?.description(index) {
                    Text(description).font(Typo.sm).foregroundStyle(Theme.muted).multilineTextAlignment(.leading)
                }
            }
            Spacer(minLength: Gap.s)
            ZStack {
                Circle().strokeBorder(on ? Theme.accent : Theme.borderStrong, lineWidth: 1.5)
                if on {
                    Circle().fill(Theme.accent)
                    IconView(.check, size: 12).foregroundStyle(Theme.onAccent)
                }
            }
            .frame(width: 26, height: 26)
        }
        .padding(.horizontal, Gap.l).padding(.vertical, 14)
        .frame(maxWidth: .infinity, minHeight: Metric.touch + 12, alignment: .leading)
        .background(on ? Theme.accentSoft : Theme.card, in: shape)
        .overlay(shape.strokeBorder(on ? Theme.accent.opacity(0.8) : Theme.border, lineWidth: 1))
        .contentShape(shape)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var field: some View {
        let draft = drafts.draft(for: entry.ref)
        return TextField(hasOptions ? String(localized: "Oder eigene Antwort …") : String(localized: "Eigene Antwort …"),
                         text: Binding(get: { draft.text }, set: { draft.text = $0 }), axis: .vertical)
            .lineLimit(1...5)
            .focused($focused)
            .submitLabel(.send)
            .onSubmit(send)
            .fieldStyle(focused: focused, radius: Radius.row)
    }

    private var footer: some View {
        HStack(spacing: Gap.m) {
            Button(action: openChat) {
                Label("Chat öffnen", icon: .message)
                    .font(Typo.md.weight(.medium))
                    .foregroundStyle(Theme.accent)
            }
            .buttonStyle(.plain)
            Spacer(minLength: Gap.s)
            Button(action: send) {
                HStack(spacing: Gap.s) {
                    if sending { Spinner(color: Theme.onAccent, size: 14) } else { IconView(.arrowUp, size: 14) }
                    Text("Antworten")
                }
                .frame(minWidth: 150)
            }
            .buttonStyle(.hollr(.primary))
            .disabled(!ready)
        }
        .padding(.horizontal, Gap.l + 4).padding(.vertical, Gap.m)
    }

    private func send() {
        guard ready else { return }
        let draft = drafts.draft(for: entry.ref)
        let session = sessions.session(for: entry.ref)
        if hasOptions {
            var pick = AskPick(text: text)
            if let picked { pick.options = [picked] }
            sending = true
            error = nil
            Task {
                let sent = await session.answer(ask: entry.turn, picks: [pick])
                sending = false
                if sent {
                    draft.clear()
                    Haptics.notify(.success)
                    withAnimation { inbox.markAnswered(entry) }
                    dismiss()
                } else {
                    error = session.lastError ?? String(localized: "Antwort nicht gesendet.")
                }
            }
        } else {
            // a waiting agent, an error, or several questions at once: the text goes to the agent (omp takes it as
            // the answer while it asks)
            session.sendText(text)
            draft.clear()
            Haptics.notify(.success)
            withAnimation { inbox.markAnswered(entry) }
            dismiss()
        }
    }
}

// MARK: - Freigabe

/// „Inbox · Freigabe“: what the agent wants to do, where, and Erlauben · Immer erlauben in <space> · Ablehnen.
struct InboxApprovalSheet: View {
    let entry: InboxEntry
    let approval: InboxApproval
    let decide: (Int) -> Void
    let openChat: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var detail: InboxAskDetail?

    /// a command in the question (`…` or ```…```) and the words around it
    private var parsed: (command: String?, rest: String) {
        let raw = detail?.question?.question ?? entry.text
        let parts = raw.replacingOccurrences(of: "```", with: "`").components(separatedBy: "`")
        guard parts.count >= 3 else { return (nil, entry.text) }
        var command = parts[1].trimmingCharacters(in: .whitespacesAndNewlines)
        // ```bash\n…```: drop the language line
        if let newline = command.firstIndex(of: "\n"), !command[..<newline].contains(" ") {
            command = String(command[command.index(after: newline)...])
        }
        let rest = InboxEntry.plain(([parts[0]] + parts.dropFirst(2)).joined(separator: " "))
        return command.isEmpty ? (nil, entry.text) : (command, rest)
    }

    /// „~/projects/tendr“
    private var place: String {
        let cwd = entry.ref.pane.cwd
        let home = cwd.replacingOccurrences(of: #"^/(Users|home)/[^/]+"#, with: "~", options: .regularExpression)
        return String(localized: "auf \(entry.ref.server.label) · in \(home)")
    }

    var body: some View {
        let parsed = parsed
        VStack(alignment: .leading, spacing: 0) {
            InboxSheetHead(ref: entry.ref) { dismiss() }
            ScrollView {
                VStack(alignment: .leading, spacing: Gap.l) {
                    title(command: parsed.command != nil)
                    if let command = parsed.command {
                        commandBox(command)
                        if !parsed.rest.isEmpty {
                            Text(parsed.rest).font(Typo.md).foregroundStyle(Theme.muted)
                        }
                    } else {
                        Text(parsed.rest).font(Typo.md).foregroundStyle(Theme.fg)
                    }
                    buttons
                    Button(action: openChat) {
                        Label("Chat öffnen", icon: .message)
                            .font(Typo.md.weight(.medium))
                            .foregroundStyle(Theme.accent)
                    }
                    .buttonStyle(.plain)
                    .frame(maxWidth: .infinity)
                }
                .padding(.horizontal, Gap.l + 4)
                .padding(.bottom, Gap.l)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(Theme.side)
        .task { detail = await InboxAskDetail.load(entry) }
    }

    private func title(command: Bool) -> some View {
        let agent = AgentKind(entry.ref.pane.agent).name
        return HStack(alignment: .center, spacing: Gap.m + 2) {
            Image(systemName: "shield")
                .font(.system(size: 22, weight: .medium))
                .foregroundStyle(Theme.warn)
                .frame(width: 56, height: 56)
                .background(Theme.warn.opacity(0.14), in: RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Radius.lg, style: .continuous)
                    .strokeBorder(Theme.warn.opacity(0.35), lineWidth: 1))
            VStack(alignment: .leading, spacing: 4) {
                Text(command ? String(localized: "\(agent) möchte einen Befehl ausführen")
                             : String(localized: "\(agent) bittet um Freigabe"))
                    .font(Typo.title)
                    .foregroundStyle(Theme.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(place).font(Typo.sm).foregroundStyle(Theme.muted).lineLimit(2)
            }
        }
    }

    private func commandBox(_ command: String) -> some View {
        (Text(verbatim: "$ ").foregroundStyle(Theme.dim) + Text(verbatim: command).foregroundStyle(Theme.fg))
            .font(Typo.mono)
            .textSelection(.enabled)
            .padding(.horizontal, Gap.l).padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.termBg, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }

    private var buttons: some View {
        VStack(spacing: Gap.s + 2) {
            Button { decide(approval.allow) } label: {
                Label("Erlauben", icon: .check).font(.body.weight(.semibold)).frame(minHeight: 46)
            }
            .buttonStyle(.hollr(.primary, fullWidth: true))
            if let always = approval.always {
                Button { decide(always) } label: {
                    Text("Immer erlauben in \(entry.ref.workspace)").font(.body.weight(.medium)).frame(minHeight: 46)
                }
                .buttonStyle(.hollr(.secondary, fullWidth: true))
            }
            Button { decide(approval.deny) } label: {
                Text("Ablehnen").font(.body.weight(.semibold)).foregroundStyle(Theme.red).frame(minHeight: 46)
            }
            .buttonStyle(.hollr(.danger, fullWidth: true))
        }
    }
}
