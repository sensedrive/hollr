import XCTest
@testable import Hollr

final class BrainTextTests: XCTestCase {
    /// docs/live-local/fixtures, read from the checkout (the simulator sees the Mac's files)
    static let fixtures = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("docs/live-local/fixtures")

    private let ask = [
        BrainQuestion(question: "Wo soll das Archiv hin?", options: ["Eigener Tab", "Im Menü", "Wischgeste"], recommended: 0),
        BrainQuestion(question: "Tests gleich mitschreiben", options: ["Ja", "Nein"], recommended: 0, multi: false),
    ]

    func testPromptMatchesFixture() throws {
        let markdown = try String(contentsOf: Self.fixtures.appendingPathComponent("brain-prompt.md"), encoding: .utf8)
        for language in BrainLanguage.allCases {
            var section: [String] = []
            var inside = false
            for line in markdown.components(separatedBy: "\n") {
                if line.hasPrefix("## ") { inside = line == "## \(language.rawValue)"; continue }
                if inside { section.append(line) }
            }
            let fixture = section.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
            XCTAssertEqual(BrainPrompt.template(language), fixture, "BrainPrompt.\(language) differs from brain-prompt.md")
        }
    }

    func testRulesAndPromptSplitTheTemplate() {
        let context = BrainContext(sessionTitle: "Chatliste", status: "working", phase: "Build", todoDone: 2, todoTotal: 5,
                                   intent: "Editing ChatList", ask: ask, lastAnswer: String(repeating: "a", count: 2000),
                                   sessions: ["Login-Fix (idle)"])
        let rules = BrainText.rules(.de)
        XCTAssertFalse(rules.contains("{"))
        XCTAssertTrue(rules.hasSuffix("was abgeschnitten wurde, hat er nicht gehört."))

        let memory = (1...10).map { BrainTurn(user: "u\($0)", hollr: $0 == 10 ? "" : "h\($0)") }
        let prompt = BrainText.prompt(utterance: "Wie weit bist du?", context: context, memory: memory, language: .de,
                                      awaitingConfirmation: nil)
        XCTAssertTrue(prompt.hasPrefix("Sitzung: Chatliste · Status: working\nPhase: Build (2/5) · Gerade: Editing ChatList\n"))
        XCTAssertTrue(prompt.contains("Offene Rückfrage: Frage 1: Wo soll das Archiv hin? Optionen: 1 = Eigener Tab, 2 = Im Menü, 3 = Wischgeste (empfohlen: 1)\nFrage 2:"))
        XCTAssertTrue(prompt.contains("Letzte Antwort von omp: \(String(repeating: "a", count: 1500))…\n"))
        XCTAssertTrue(prompt.contains("Andere Sitzungen: Login-Fix (idle)"))
        // the last 8 rounds, a round without Hollr's part has no Hollr line
        XCTAssertFalse(prompt.contains("Nutzer: u2\n"))
        XCTAssertTrue(prompt.contains("Verlauf (älteste Runde zuerst):\nNutzer: u3\nHollr: h3\n"))
        XCTAssertTrue(prompt.contains("Nutzer: u9\nHollr: h9\nNutzer: u10\n\nDer Nutzer sagt: Wie weit bist du?"))
    }

    func testEmptyContextAndPlaceholderInValue() {
        let context = BrainContext(sessionTitle: "{status}", status: "idle")
        let prompt = BrainText.prompt(utterance: "Hi", context: context, memory: [], language: .en, awaitingConfirmation: "So: 1 – A. Okay?")
        XCTAssertTrue(prompt.hasPrefix("Session: {status} · Status: idle\nPhase: – (0/0) · Now: –\nOpen question: none\nomp's last answer: –\nOther sessions: none"))
        XCTAssertFalse(prompt.contains("History"))
        XCTAssertTrue(prompt.contains("You last asked: \"So: 1 – A. Okay?\""))
    }

    func testSpokenAsk() {
        XCTAssertEqual(BrainText.spokenAsk([ask[0]], language: .de),
                       "omp fragt: Wo soll das Archiv hin? Option 1: Eigener Tab, empfohlen. Option 2: Im Menü. Option 3: Wischgeste.")
        XCTAssertEqual(BrainText.spokenAsk(ask, language: .en),
                       "omp has 2 questions. First: Wo soll das Archiv hin? Option 1: Eigener Tab, recommended. Option 2: Im Menü. Option 3: Wischgeste. Second: Tests gleich mitschreiben. Option 1: Ja, recommended. Option 2: Nein.")
    }

    func testConfirmation() {
        let picks = [BrainPick(question: 1, option: 0), BrainPick(question: 0, option: 1)]
        XCTAssertEqual(BrainText.confirmation(picks, ask: ask, language: .de), "Also: 1 – Im Menü, 2 – wie empfohlen. Passt?")
        let own = [BrainPick(question: 0, option: 1), BrainPick(question: 0, option: 2), BrainPick(question: 1, text: "erst später")]
        XCTAssertEqual(BrainText.confirmation(own, ask: ask, language: .en), "So: 1 – Im Menü and Wischgeste, 2 – erst später. Okay?")
    }

    func testOptionFromWords() {
        let q = ask[0]
        let cases: [(String, Int?)] = [
            ("Die zweite.", 1), ("wie empfohlen", 0), ("Go with the recommendation", 0), ("Im Menü.", 1),
            ("the third one", 2), ("2", 1), ("Nimm die Wischgeste", 2), ("erst später", nil), ("die fünfte", nil),
        ]
        for (text, option) in cases { XCTAssertEqual(BrainText.option(for: text, in: q), option, text) }
    }

    func testAffirmative() {
        for yes in ["Ja.", "Ja, passt!", "genau", "Yes", "That's right.", "okay"] { XCTAssertTrue(BrainText.isAffirmative(yes), yes) }
        for other in ["Ja, aber bei 2 lieber A", "Nein", "Die zweite", ""] { XCTAssertFalse(BrainText.isAffirmative(other), other) }
    }

    func testPickToolArgumentsCountFromOne() {
        let args = BrainPick(question: 0, option: 2, text: "").toolArguments
        XCTAssertEqual(args["question"] as? Int, 1)
        XCTAssertEqual(args["option"] as? Int, 3)
        XCTAssertNil(args["text"])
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
