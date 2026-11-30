import XCTest
@testable import Hollr

final class BrainTextTests: XCTestCase {
    private let ask = [
        BrainQuestion(question: "Wo soll das Archiv hin?", options: ["Eigener Tab", "Im Menü", "Wischgeste"], recommended: 0),
        BrainQuestion(question: "Tests gleich mitschreiben", options: ["Ja", "Nein"], recommended: 0, multi: false),
    ]

    func testSpokenAsk() {
        XCTAssertEqual(BrainText.spokenAsk([ask[0]], language: .de),
                       "omp fragt: Wo soll das Archiv hin? Option 1: Eigener Tab, empfohlen. Option 2: Im Menü. Option 3: Wischgeste.")
        XCTAssertEqual(BrainText.spokenAsk(ask, language: .en),
                       "omp has 2 questions. First: Wo soll das Archiv hin? Option 1: Eigener Tab, recommended. Option 2: Im Menü. Option 3: Wischgeste. Second: Tests gleich mitschreiben. Option 1: Ja, recommended. Option 2: Nein.")
    }

    func testSpokenCleanup() {
        XCTAssertEqual(BrainText.spoken("Hollr: **Er** baut gerade z. B. die `ChatList`. Danach die Tests! Dann noch der Build.", maxSentences: 2),
                       "Er baut gerade z. B. die ChatList. Danach die Tests!")
        XCTAssertEqual(BrainText.spoken("- Erstens\n- Zweitens", maxSentences: 2), "Erstens Zweitens")
        XCTAssertEqual(BrainText.spoken("  ", maxSentences: 2), "")
        XCTAssertEqual(BrainText.sentences("Fertig... Wirklich? 3 Tests laufen."), ["Fertig...", "Wirklich?", "3 Tests laufen."])
    }

    func testNarrationTemplate() {
        XCTAssertEqual(BrainStep(phase: "Build", intent: "Editing ChatList").template(.de), "Er Editing ChatList.")
        XCTAssertEqual(BrainStep(phase: "Build", intent: "Editing ChatList").template(.en), "It's editing ChatList.")
        XCTAssertEqual(BrainStep(phase: "Build", intent: " ").template(.de), "Jetzt: Build.")
        XCTAssertNil(BrainStep().template(.en))
    }
}
