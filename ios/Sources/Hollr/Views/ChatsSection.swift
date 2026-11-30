import SwiftUI

/// A server's „Chats“: omp chats without a project, each a tab of the Chats workspace. The open ones (its panes in
/// herdr's tree), then the past ones from omp's session files – the newest five until „Alle anzeigen“; tapping one
/// opens it again with `omp --resume`.
struct ChatsSection: View {
    let server: Server
    let title: String
    /// a new chat started: open it like a new session
    let onStarted: (Server, String) -> Void
    /// an agent id ("serverUUID|pane") to show
    let onOpen: (String) -> Void
    @Environment(HerdrStore.self) private var herdr
    @State private var showAll = false
    @State private var starting = false
    /// chat ids being resumed
    @State private var resuming: Set<String> = []
    /// per chat id (and `Self.newKey` for „Neuer Chat“): why it failed
    @State private var errors: [String: String] = [:]

    private static let pastShown = 5
    private static let newKey = "__new__"

    var body: some View {
        Section {
            ForEach(rows) { row in self.row(row) }
                .listRowBackground(Theme.card)
        } header: {
            HStack(spacing: Gap.s) {
                SectionHeader(title: title)
                Button(action: start) {
                    if starting { ProgressView().controlSize(.small) } else { Image(.plus) }
                }
                .buttonStyle(.icon(size: 28))
                .disabled(starting)
                .accessibilityLabel("Neuer Chat")
            }
        }
    }

    private struct Row: Identifiable {
        enum Kind {
            case open(AgentRef, title: String)
            case past(Chat)
            case toggle(Int)
            case empty
            case error(String)
        }
        let id: String
        let kind: Kind
    }

    /// one flat list with ids unique in the whole List (see SpacesView.rows)
    private var rows: [Row] {
        let scope = "\(server.id.uuidString)|chats"
        let list = herdr.chats[server.id]?.chats ?? []
        var out: [Row] = []
        if let error = errors[Self.newKey] { out.append(Row(id: "\(scope)|error", kind: .error(error))) }
        if let ws = herdr.chatsWorkspace(server) {
            let own: [AgentRef] = herdr.agents(on: server).filter { $0.pane.pane.hasPrefix(ws + ":") }
            for ref in SharedOrder.ordered(own, saved: herdr.tabOrder(server, ws: ws), id: { $0.tabId }) {
                // the list's title, else omp's once it has one – a fresh omp shows just its folder („chats“)
                let folder: String = ref.pane.cwd.split(separator: "/").last.map(String.init) ?? ""
                let fresh: Bool = ref.pane.title.isEmpty || ref.pane.title == folder
                let fallback: String = fresh ? String(localized: "Neuer Chat") : ref.pane.title
                let title: String = list.first { $0.pane == ref.pane.pane }?.title ?? fallback
                out.append(Row(id: "\(scope)|open|\(ref.pane.pane)", kind: .open(ref, title: title)))
            }
        }
        let past = list.filter { $0.pane == nil }
        for chat in showAll ? past : Array(past.prefix(Self.pastShown)) {
            out.append(Row(id: "\(scope)|past|\(chat.id)", kind: .past(chat)))
        }
        if past.count > Self.pastShown { out.append(Row(id: "\(scope)|toggle", kind: .toggle(past.count))) }
        if out.isEmpty { out.append(Row(id: "\(scope)|empty", kind: .empty)) }
        return out
    }

    @ViewBuilder private func row(_ row: Row) -> some View {
        switch row.kind {
        case let .open(ref, title):
            NavigationLink(value: ref.id) {
                ChatRow(title: title, status: herdr.shownStatus(ref), agent: ref.pane.agent != nil)
            }
        case let .past(chat):
            pastRow(chat)
        case let .toggle(count):
            Button { withAnimation { showAll.toggle() } } label: {
                Text(showAll ? String(localized: "Weniger") : String(localized: "Alle anzeigen (\(count))"))
                    .font(Typo.note)
                    .foregroundStyle(Theme.accent)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        case .empty:
            Text("Noch keine Chats").font(Typo.note).foregroundStyle(Theme.muted)
        case let .error(message):
            Text(message).font(Typo.sm).foregroundStyle(Theme.warn)
        }
    }

    private func pastRow(_ chat: Chat) -> some View {
        let busy = resuming.contains(chat.id)
        return Button { resume(chat) } label: {
            VStack(alignment: .leading, spacing: 2) {
                ChatRow(title: chat.title, status: nil, agent: true) {
                    if busy {
                        ProgressView().controlSize(.small)
                    } else {
                        Text(RelativeTime.string(chat.at)).font(Typo.sm).foregroundStyle(Theme.dim)
                    }
                }
                if let error = errors[chat.id] {
                    Text(error).font(Typo.sm).foregroundStyle(Theme.warn).padding(.leading, 19)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(busy)
    }

    /// „Neuer Chat“: started on the server, then opened like a new session
    private func start() {
        starting = true
        errors[Self.newKey] = nil
        Task {
            do {
                let pane = try await HollrClient.newChatInChats(server)
                await herdr.refresh([server])
                onStarted(server, pane)
                await herdr.refreshSpaces([server])
            } catch {
                errors[Self.newKey] = error.localizedDescription
            }
            starting = false
        }
    }

    /// A past chat: opened again on the server (may take a while for a long one), then shown
    private func resume(_ chat: Chat) {
        resuming.insert(chat.id)
        errors[chat.id] = nil
        Task {
            do {
                let pane = try await HollrClient.resumeChat(server, id: chat.id)
                await herdr.refresh([server])
                onOpen("\(server.id.uuidString)|\(pane)")
                await herdr.refreshSpaces([server])
            } catch HollrError.server("not_found") {
                errors[chat.id] = String(localized: "Diesen Chat gibt es nicht mehr.")
            } catch {
                errors[chat.id] = error.localizedDescription
            }
            resuming.remove(chat.id)
        }
    }
}

/// One chat in the Chats section (like SpaceRow): a dot while it works, waits or has a new result, the title, and
/// on the right what the row adds (a past chat's time).
private struct ChatRow<Trailing: View>: View {
    let title: String
    /// as the dots show it; nil for a past chat
    let status: String?
    let agent: Bool
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: 10) {
            Group {
                if let status {
                    StatusDot(status: status, agent: agent, size: 7, pulse: status == "working")
                }
            }
            .frame(width: 9)
            Text(title)
                .font(Typo.md)
                .foregroundStyle(status == nil ? Theme.muted : Theme.fg)
                .lineLimit(1)
            Spacer(minLength: Gap.s)
            trailing
        }
        .accessibilityElement(children: .combine)
    }
}

extension ChatRow where Trailing == EmptyView {
    init(title: String, status: String?, agent: Bool) {
        self.init(title: title, status: status, agent: agent) { EmptyView() }
    }
}
