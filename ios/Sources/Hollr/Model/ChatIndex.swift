import Foundation

/// One row of the Chats tab: a chat of `gate chats` (open or past) or a fresh one – a pane of the Chats workspace
/// that isn't in the list until its first message.
struct ChatEntry: Identifiable, Equatable {
    let server: Server
    /// nil for a fresh chat: no id yet, so no pin and no title of its own
    let chat: Chat?
    /// its pane while it is open
    let pane: String?
    /// the title given with „Umbenennen“, else omp's
    let title: String
    /// ms – last change of its session (a fresh chat: none)
    let at: Double
    /// place among the server's pins (0 = newest pin); nil = not pinned
    var pin: Int? = nil

    var id: String { "\(server.id.uuidString)|" + (chat.map { "chat|\($0.id)" } ?? "fresh|\(pane ?? "")") }
    /// the session to show ("serverUUID|pane") while it is open
    var agentId: String? { pane.map { "\(server.id.uuidString)|\($0)" } }
    var pinned: Bool { pin != nil }
}

/// The groups of the Chats tab, in this order; empty ones are left out.
enum ChatGroup: CaseIterable {
    case pinned, today, yesterday, week, older

    var title: String {
        switch self {
        case .pinned: return String(localized: "Angepinnt")
        case .today: return String(localized: "Heute")
        case .yesterday: return String(localized: "Gestern")
        case .week: return String(localized: "Letzte 7 Tage")
        case .older: return String(localized: "Älter")
        }
    }
}

struct ChatSection: Identifiable, Equatable {
    let group: ChatGroup
    let entries: [ChatEntry]
    var id: ChatGroup { group }
}

/// The Chats tab's list from the chat lists, the open panes and the shared pins and titles (pure, tested).
enum ChatIndex {
    /// a pane of the Chats workspace (in tab order) with the title it shows before the list knows it
    struct OpenPane: Equatable {
        let pane: String
        let title: String
    }

    /// One server's rows: its fresh chats (open panes without a list entry), then every chat of its list.
    static func entries(server: Server, list: [Chat], open: [OpenPane], doc: SharedState?) -> [ChatEntry] {
        let listed = Set(list.compactMap(\.pane))
        let fresh: [ChatEntry] = open.filter { !listed.contains($0.pane) }.map {
            ChatEntry(server: server, chat: nil, pane: $0.pane, title: $0.title, at: 0)
        }
        let pins: [String] = doc?.chatPins ?? []
        let titles: [String: String] = doc?.chatTitles ?? [:]
        let chats: [ChatEntry] = list.map { chat in
            ChatEntry(server: server, chat: chat, pane: chat.pane, title: titles[chat.id] ?? chat.title, at: chat.at,
                      pin: pins.firstIndex(of: chat.id))
        }
        return fresh + chats
    }

    /// The groups: „Angepinnt“ in pin order, then by day – fresh chats first in „Heute“, the others newest first.
    /// `query` keeps the rows whose title contains it (case and accents ignored).
    static func sections(_ entries: [ChatEntry], query: String, now: Date = Date(), calendar: Calendar = .current) -> [ChatSection] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let shown: [ChatEntry] = needle.isEmpty ? entries : entries.filter { $0.title.localizedStandardContains(needle) }
        // stable: equal pins / times keep the given order (servers as listed)
        let indexed = Array(shown.enumerated())
        let pinned: [ChatEntry] = indexed.filter { $0.element.pinned }
            .sorted { ($0.element.pin ?? 0, $0.offset) < ($1.element.pin ?? 0, $1.offset) }
            .map(\.element)
        let fresh: [ChatEntry] = shown.filter { $0.chat == nil }
        let dated: [ChatEntry] = indexed.filter { $0.element.chat != nil && !$0.element.pinned }
            .sorted { $0.element.at != $1.element.at ? $0.element.at > $1.element.at : $0.offset < $1.offset }
            .map(\.element)
        var byGroup: [ChatGroup: [ChatEntry]] = [.pinned: pinned, .today: fresh]
        for entry in dated {
            byGroup[group(of: entry.at, now: now, calendar: calendar), default: []].append(entry)
        }
        return ChatGroup.allCases.compactMap { group in
            guard let list = byGroup[group], !list.isEmpty else { return nil }
            return ChatSection(group: group, entries: list)
        }
    }

    /// the day group of a time (ms); anything later than now counts as today
    static func group(of at: Double, now: Date, calendar: Calendar) -> ChatGroup {
        let date = Date(timeIntervalSince1970: at / 1000)
        let today = calendar.startOfDay(for: now)
        if date >= today { return .today }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: today), date >= yesterday { return .yesterday }
        if let week = calendar.date(byAdding: .day, value: -6, to: today), date >= week { return .week }
        return .older
    }

    /// the pins after pinning (to the front – newest pin first) or unpinning a chat
    static func pins(_ pins: [String], _ id: String, pinned: Bool) -> [String] {
        let rest = pins.filter { $0 != id }
        return pinned ? [id] + rest : rest
    }
}
