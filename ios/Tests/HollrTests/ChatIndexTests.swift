import XCTest
@testable import Hollr

final class ChatIndexTests: XCTestCase {
    private let server = Server(id: UUID(), label: "devbox", user: "martin", addresses: ["devbox.invalid"], port: 22,
                                hostFingerprint: "fp", deviceId: "d")
    private var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Europe/Berlin")!
        return c
    }
    /// 30.11.2026 15:00 in Berlin
    private var now: Date { calendar.date(from: DateComponents(year: 2026, month: 11, day: 30, hour: 15))! }

    private func ms(daysAgo: Int, hour: Int = 12) -> Double {
        let day = calendar.date(byAdding: .day, value: -daysAgo, to: calendar.startOfDay(for: now))!
        return calendar.date(bySettingHour: hour, minute: 0, second: 0, of: day)!.timeIntervalSince1970 * 1000
    }

    func testGroupsPinnedFreshAndDays() {
        var doc = SharedState()
        doc.chatPins = ["old", "y"]
        doc.chatTitles = ["t": "Mein Titel"]
        let list = [
            Chat(id: "t", title: "Heute omp", at: ms(daysAgo: 0, hour: 9), pane: "w5:p1", status: "idle"),
            Chat(id: "y", title: "Gestern", at: ms(daysAgo: 1)),
            Chat(id: "w", title: "Woche", at: ms(daysAgo: 6, hour: 1)),
            Chat(id: "old", title: "Alt", at: ms(daysAgo: 7, hour: 23)),
            Chat(id: "older", title: "Älter", at: ms(daysAgo: 30)),
        ]
        let open = [ChatIndex.OpenPane(pane: "w5:p1", title: "omp"), ChatIndex.OpenPane(pane: "w5:p2", title: "Neuer Chat")]
        let entries = ChatIndex.entries(server: server, list: list, open: open, doc: doc)
        let sections = ChatIndex.sections(entries, query: "", now: now, calendar: calendar)
        XCTAssertEqual(sections.map(\.group), [.pinned, .today, .week, .older])
        XCTAssertEqual(sections[0].entries.map(\.chat?.id), ["old", "y"]) // pin order, newest pin first
        XCTAssertEqual(sections[1].entries.map(\.title), ["Neuer Chat", "Mein Titel"]) // fresh first, own title
        XCTAssertEqual(sections[1].entries.last?.agentId, "\(server.id.uuidString)|w5:p1")
        XCTAssertEqual(sections[2].entries.map(\.chat?.id), ["w"])
        XCTAssertEqual(sections[3].entries.map(\.chat?.id), ["older"])
    }

    func testSearchIgnoresCaseAndAccents() {
        let list = [Chat(id: "a", title: "Ärger mit Café", at: ms(daysAgo: 0)), Chat(id: "b", title: "Andere", at: ms(daysAgo: 0))]
        let entries = ChatIndex.entries(server: server, list: list, open: [], doc: nil)
        let hits = ChatIndex.sections(entries, query: " cafe ", now: now, calendar: calendar).flatMap(\.entries)
        XCTAssertEqual(hits.map(\.chat?.id), ["a"])
        XCTAssertTrue(ChatIndex.sections(entries, query: "xyz", now: now, calendar: calendar).isEmpty)
    }

    func testPinsAndTitlesApplyLikeTheServer() {
        XCTAssertEqual(ChatIndex.pins(["a", "b"], "b", pinned: true), ["b", "a"])
        XCTAssertEqual(ChatIndex.pins(["a", "b"], "a", pinned: false), ["b"])
        let doc = SharedState().applying([.chatPins(["a", "a", "b"]), .chatTitle("a", "  Neu  ")])
        XCTAssertEqual(doc.chatPins, ["a", "b"])
        XCTAssertEqual(doc.chatTitles, ["a": "Neu"])
        XCTAssertEqual(SharedChange.chatTitle("a", " ").value, .remove)
        XCTAssertEqual(doc.applying([.chatTitle("a", nil), .chatPins([])]), SharedState())
        let json = #"{"chatPins":["x"],"chatTitles":{"x":"Titel"}}"#
        let decoded = try? JSONDecoder().decode(SharedState.self, from: Data(json.utf8))
        XCTAssertEqual(decoded?.chatPins, ["x"])
        XCTAssertEqual(decoded?.chatTitles["x"], "Titel")
    }
}
