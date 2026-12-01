import Foundation
import XCTest
@testable import Hollr

/// The local conversation's pure rules against the shared fixtures (docs/live-local/fixtures) – the desktop's TS
/// tests read the same files.
private func fixture<T: Decodable>(_ name: String, as type: T.Type, in test: AnyClass) throws -> T {
    let url = try XCTUnwrap(Bundle(for: test).url(forResource: name, withExtension: "json", subdirectory: "fixtures"))
    return try JSONDecoder().decode(T.self, from: Data(contentsOf: url))
}

final class FastIntentsTests: XCTestCase {
    private struct Fixture: Decodable {
        struct Words: Decodable { let exact: [String]; let prefix: [String] }
        struct Case: Decodable { let lang: String; let text: String; let expect: String }
        let maxWordsForShortIntents: Int
        let rules: [String: [String: Words]]
        let order: [String]
        let cases: [Case]
    }

    func testCasesFromFixture() throws {
        let fixture = try fixture("fast-intents", as: Fixture.self, in: Self.self)
        XCTAssertFalse(fixture.cases.isEmpty)
        for c in fixture.cases {
            let language = try XCTUnwrap(VoiceLanguage(rawValue: c.lang))
            XCTAssertEqual(FastIntent.classify(c.text, language: language)?.rawValue ?? "none", c.expect, "\(c.lang): \(c.text)")
        }
    }

    func testRulesMatchFixture() throws {
        let fixture = try fixture("fast-intents", as: Fixture.self, in: Self.self)
        XCTAssertEqual(FastIntent.maxWordsForShortIntents, fixture.maxWordsForShortIntents)
        XCTAssertEqual(FastIntent.order.map(\.rawValue), fixture.order)
        for language in VoiceLanguage.allCases {
            let rules = try XCTUnwrap(fixture.rules[language.rawValue])
            XCTAssertEqual(Set(rules.keys), Set(FastIntent.allCases.map(\.rawValue)))
            for intent in FastIntent.allCases {
                let words = try XCTUnwrap(rules[intent.rawValue])
                XCTAssertEqual(FastIntent.rules[language]?[intent], FastIntent.Words(exact: Set(words.exact), prefix: words.prefix),
                               "\(language.rawValue) \(intent.rawValue)")
            }
        }
    }

    func testLongUtteranceIsNeverAShortIntent() {
        XCTAssertNil(FastIntent.classify("Stopp das ist falsch nimm lieber die andere Datei", language: .de))
        XCTAssertEqual(FastIntent.classify("Okay, bye!", language: .de), nil)
        XCTAssertEqual(FastIntent.classify("Bye!", language: .de), .endCall)
    }
}

final class FillersTests: XCTestCase {
    private struct Fixture: Decodable {
        struct Case: Decodable { let lang: String; let text: String; let pendingAsk: Bool; let expect: String }
        let questionWords: [String: [String]]
        let groups: [String: [String: [String]]]
        let cases: [Case]
    }

    func testCasesFromFixture() throws {
        let fixture = try fixture("fillers", as: Fixture.self, in: Self.self)
        XCTAssertFalse(fixture.cases.isEmpty)
        for c in fixture.cases {
            let language = try XCTUnwrap(VoiceLanguage(rawValue: c.lang))
            XCTAssertEqual(Fillers.group(for: c.text, language: language, pendingAsk: c.pendingAsk).rawValue, c.expect,
                           "\(c.lang): \(c.text)")
        }
    }

    func testSentencesAndQuestionWordsMatchFixture() throws {
        let fixture = try fixture("fillers", as: Fixture.self, in: Self.self)
        XCTAssertEqual(Set(fixture.groups.keys), Set(Fillers.Group.allCases.map(\.rawValue)))
        for group in Fillers.Group.allCases {
            for language in VoiceLanguage.allCases {
                XCTAssertEqual(Fillers.sentences[group]?[language], fixture.groups[group.rawValue]?[language.rawValue],
                               "\(group.rawValue) \(language.rawValue)")
            }
        }
        for language in VoiceLanguage.allCases {
            XCTAssertEqual(Fillers.questionWords[language], fixture.questionWords[language.rawValue])
        }
    }

    func testNeverTheSameVariantTwiceInARow() {
        var randoms = [0.0, 0.0, 0.99, 0.5, 0.0, 0.3, 0.99, 0.99].makeIterator()
        var picker = Fillers.Picker { randoms.next() ?? 0 }
        var last: Int?
        for _ in 0..<8 {
            let index = picker.pick(.ackTask, .de)
            XCTAssertNotEqual(index, last)
            XCTAssertTrue((0..<4).contains(index))
            last = index
        }
        var anyRandom = Fillers.Picker()
        var previous = anyRandom.pick(.ackAnswer, .en)
        for _ in 0..<200 {
            let next = anyRandom.pick(.ackAnswer, .en)
            XCTAssertNotEqual(next, previous)
            previous = next
        }
        // one variant only: always that one
        XCTAssertEqual(anyRandom.pick(.autoEnd, .de), 0)
        XCTAssertEqual(anyRandom.pick(.autoEnd, .de), 0)
    }
}

final class NarrationTests: XCTestCase {
    private struct Fixture: Decodable {
        struct Step: Decodable { let phase: String?; let intent: String? }
        struct Event: Decodable {
            let t: Double
            let step: Step?
            let tick: Bool?
            let userSpeaking: Bool?
            let hollrSpeaking: Bool?
        }
        struct Expect: Decodable, Equatable { let t: Double; let say: String; let intent: String? }
        struct Scenario: Decodable {
            let name: String
            let narration: Bool?
            let events: [Event]
            let expect: [Expect]
        }
        let minGapMs: Double
        let stillMs: Double
        let scenarios: [Scenario]
    }

    func testScenariosFromFixture() throws {
        let fixture = try fixture("narration", as: Fixture.self, in: Self.self)
        XCTAssertEqual(Narration.minGap * 1000, fixture.minGapMs)
        XCTAssertEqual(Narration.stillAfter * 1000, fixture.stillMs)
        XCTAssertFalse(fixture.scenarios.isEmpty)
        for scenario in fixture.scenarios {
            var narration = Narration(enabled: scenario.narration ?? true)
            var user = false
            var hollr = false
            var said: [Fixture.Expect] = []
            for event in scenario.events {
                if let speaking = event.userSpeaking { user = speaking }
                if let speaking = event.hollrSpeaking { hollr = speaking }
                let time = event.t / 1000
                var out: Narration.Say?
                if let step = event.step {
                    out = narration.observe(BrainStep(phase: step.phase, intent: step.intent), at: time, busy: user || hollr)
                } else if event.tick == true {
                    out = narration.tick(at: time, busy: user || hollr)
                }
                switch out {
                case let .step(step)?: said.append(.init(t: event.t, say: "step", intent: step.intent))
                case .still?: said.append(.init(t: event.t, say: "still", intent: nil))
                case nil: break
                }
            }
            XCTAssertEqual(said, scenario.expect, scenario.name)
        }
    }
}

final class NarrationWithoutStepTests: XCTestCase {
    /// SPEC §6.2: omp works without a todo phase or a running tool (it thinks) – still_working comes all the same.
    func testStillWorkingWithoutPhaseOrIntent() {
        var narration = Narration()
        XCTAssertNil(narration.observe(BrainStep(phase: nil, intent: nil), at: 0, busy: false))
        XCTAssertNil(narration.observe(BrainStep(phase: nil, intent: nil), at: 10, busy: false))
        XCTAssertNil(narration.tick(at: 29, busy: false))
        XCTAssertEqual(narration.tick(at: 30, busy: false), .still)
        XCTAssertNil(narration.tick(at: 70, busy: false), "once")
        // a real step afterwards is still announced
        XCTAssertEqual(narration.observe(BrainStep(phase: nil, intent: "Running tests"), at: 71, busy: false),
                       .step(BrainStep(phase: nil, intent: "Running tests")))
    }
}

final class PhraseTests: XCTestCase {
    func testEverySentenceInBothLanguagesWithTheSameArguments() {
        for phrase in Phrase.allCases {
            let de = Phrase.table[phrase]?[.de] ?? ""
            let en = Phrase.table[phrase]?[.en] ?? ""
            XCTAssertFalse(de.isEmpty || en.isEmpty, "\(phrase)")
            XCTAssertEqual(de.components(separatedBy: "%@").count, en.components(separatedBy: "%@").count, "\(phrase)")
        }
        XCTAssertEqual(Phrase.switched.text(.de, Phrase.quoted.text(.de, "Login")), "Gewechselt zu „Login“.")
        XCTAssertEqual(Phrase.failed.text(.en, "100 % gone"), "That didn't work: 100 % gone")
    }
}

final class EchoGuardTests: XCTestCase {
    func testOwnSentenceIsEcho() {
        let spoken = "Okay, gebe ich weiter."
        XCTAssertTrue(EchoGuard.isEcho(heard: "Okay", spoken: spoken))
        XCTAssertTrue(EchoGuard.isEcho(heard: "okay geb", spoken: spoken), "the start, last word cut off")
        XCTAssertTrue(EchoGuard.isEcho(heard: "Gebe ich weiter", spoken: spoken))
        XCTAssertTrue(EchoGuard.isEcho(heard: "okay gebe ich das", spoken: spoken), "3 of 4 words")
        XCTAssertTrue(EchoGuard.isEcho(heard: "Er liest gerade", spoken: "Er liest gerade die Seitenleiste."))
    }

    func testOtherWordsAreNoEcho() {
        let spoken = "Okay, gebe ich weiter."
        XCTAssertFalse(EchoGuard.isEcho(heard: "Nein, warte", spoken: spoken))
        XCTAssertFalse(EchoGuard.isEcho(heard: "okay nimm lieber die andere Datei", spoken: spoken), "1 of 6 words")
        XCTAssertFalse(EchoGuard.isEcho(heard: "Stopp", spoken: spoken))
        XCTAssertFalse(EchoGuard.isEcho(heard: "", spoken: spoken))
        XCTAssertFalse(EchoGuard.isEcho(heard: "Okay", spoken: ""))
    }

    func testWordCountAfterNormalising() {
        XCTAssertEqual(EchoGuard.wordCount("Mais?"), 1)
        XCTAssertEqual(EchoGuard.wordCount(" Greek. "), 1)
        XCTAssertEqual(EchoGuard.wordCount("In Daniel toast?"), 3)
        XCTAssertEqual(EchoGuard.wordCount("…"), 0)
    }
}

final class ConversationContextTests: XCTestCase {
    private func call(_ label: String, running: Bool) -> ToolCall {
        ToolCall(id: label, name: "read", label: label, detail: nil, status: running ? "running" : "ok", ms: nil, add: nil,
                 del: nil, result: nil, bg: nil)
    }

    func testBrainContextFromTimeline() {
        let todo = [
            TodoPhase(name: "Investigate", tasks: [TodoTask(content: "a", status: "completed", blocker: nil)]),
            TodoPhase(name: "Build", tasks: [TodoTask(content: "b", status: "completed", blocker: nil),
                                             TodoTask(content: "c", status: "in_progress", blocker: nil),
                                             TodoTask(content: "d", status: "pending", blocker: nil)]),
        ]
        let timeline = Timeline(items: [
            .user(id: "u1", text: "Bau das", source: "app", at: 0),
            .text(id: "t1", text: "## Plan\n- **Liste** bauen\n```swift\nlet x = 1\n```\nSiehe [Doku](https://github.com/x/y)."),
            .tools(id: "tl", calls: [call("Editing ChatList", running: true)]),
        ], todo: todo, jobs: [], running: true, waiting: false)
        let context = ConversationContext.brain(title: "Chatliste", timeline: timeline, fallbackStatus: "idle",
                                                others: [VoiceSession(id: "x", title: "Login-Fix", status: "done")])
        XCTAssertEqual(context.status, "working")
        XCTAssertEqual(context.phase, "Build")
        XCTAssertEqual(context.todoDone, 1)
        XCTAssertEqual(context.todoTotal, 3)
        XCTAssertEqual(context.intent, "Editing ChatList")
        XCTAssertEqual(context.lastAnswer, "Plan.\nListe bauen.\nSiehe Doku.")
        XCTAssertEqual(context.sessions, ["Login-Fix (done)"])
        XCTAssertEqual(context.progress, ["Plan.\nListe bauen.\nSiehe Doku."])
        XCTAssertEqual(ConversationContext.step(timeline), BrainStep(phase: "Build", intent: "Editing ChatList"))
    }

    func testOpenQuestionAndPicks() throws {
        let questions = [AskQuestion(question: "Welche Variante?", options: ["A", "B"], recommended: 1),
                         AskQuestion(question: "Tests?", options: ["Ja", "Nein"], multi: true)]
        let timeline = Timeline(items: [.ask(id: "a1", questions: questions, answer: nil, pending: true)], jobs: [],
                                running: false, waiting: true)
        XCTAssertEqual(ConversationContext.pendingAsk(timeline)?.id, "a1")
        XCTAssertEqual(ConversationContext.status(timeline, fallback: "idle"), "blocked")
        let picks = try ConversationContext.askPicks([BrainPick(question: 0, option: 1), BrainPick(question: 1, option: 0),
                                                      BrainPick(question: 1, option: 1)], questions: questions, language: .de)
        XCTAssertEqual(picks, [AskPick(options: [1]), AskPick(options: [0, 1])])
        XCTAssertThrowsError(try ConversationContext.askPicks([BrainPick(question: 0, option: 0)], questions: questions, language: .de))
        let answered = Timeline(items: [.ask(id: "a1", questions: questions, answer: "A", pending: false)], jobs: [],
                                running: false, waiting: false)
        XCTAssertNil(ConversationContext.pendingAsk(answered))
    }

    /// omp's texts after the last user message only, the last three, oldest first, each cut to 300 characters.
    func testProgressIsTheTurnsLastTextsCut() {
        let long = String(repeating: "Ich lese jetzt die Sidebar. ", count: 20)
        let timeline = Timeline(items: [
            .text(id: "t0", text: "Vorige Runde."),
            .user(id: "u", text: "Bau das", source: "app", at: 0),
            .text(id: "t1", text: "Erst schaue ich mich um."),
            .text(id: "t2", text: "**Gefunden:** die Liste."),
            .tools(id: "tl", calls: [call("Reading sidebar", running: false)]),
            .text(id: "t3", text: long),
            .text(id: "t4", text: "Jetzt baue ich."),
        ], jobs: [], running: true, waiting: false)
        let progress = ConversationContext.progress(timeline)
        XCTAssertEqual(progress.count, 3)
        XCTAssertEqual(progress.first, "Gefunden: die Liste.")
        XCTAssertLessThanOrEqual(progress[1].count, 300)
        XCTAssertTrue(progress[1].hasPrefix("Ich lese jetzt die Sidebar."))
        XCTAssertEqual(progress.last, "Jetzt baue ich.")
        XCTAssertEqual(ConversationContext.brain(title: "x", timeline: timeline, fallbackStatus: "idle", others: []).progress,
                       progress)

        let fresh = Timeline(items: [.text(id: "t0", text: "Vorige Runde."), .user(id: "u", text: "Neu", source: "app", at: 0)],
                             jobs: [], running: true, waiting: false)
        XCTAssertEqual(ConversationContext.progress(fresh), [])
    }

    func testTurnAnswerIsTheLatestTurnsText() {
        let timeline = Timeline(items: [.text(id: "t0", text: "alt"), .user(id: "u", text: "neu", source: "app", at: 0)],
                                jobs: [], running: false, waiting: false)
        XCTAssertNil(ConversationContext.turnAnswer(timeline))
        XCTAssertEqual(ConversationContext.lastAnswer(timeline), "alt")
    }

    func testSessionMatch() {
        let sessions = [
            VoiceSession(id: "1", title: "Hollr Chatliste mit Archiv", status: "working"),
            VoiceSession(id: "2", title: "Login-Fix", status: "done"),
            VoiceSession(id: "3", title: "Login-Fix", status: nil),
            VoiceSession(id: "4", title: "Release Notes 0.60", status: "idle"),
            VoiceSession(id: "5", title: "Release Notes 0.61", status: "idle"),
        ]
        XCTAssertEqual(SessionMatch.find("zum Login Fix", in: sessions), .one(sessions[1]))
        XCTAssertEqual(SessionMatch.find("Chatliste", in: sessions), .one(sessions[0]))
        XCTAssertEqual(SessionMatch.find("die Chat-Liste mit Archiv", in: sessions), .one(sessions[0]))
        XCTAssertEqual(SessionMatch.find("Release Notes", in: sessions), .several([sessions[3], sessions[4]]))
        XCTAssertEqual(SessionMatch.find("Kubernetes", in: sessions), .none)
    }

    func testSpeakable() {
        XCTAssertEqual(Speakable.text("```\nonly code\n```"), "only code")
        XCTAssertEqual(Speakable.text("| a | b |\n|---|---|\n| 1 | 2 |"), "a, b.\n1, 2.")
        XCTAssertEqual(Speakable.text("Fixed `snake_case` in *Chat*List – see www.example.com/x."),
                       "Fixed snake_case in *Chat*List – see example.com.")
        XCTAssertEqual(Speakable.shortened("Eins. Zwei. Drei.", limit: 11), "Eins. Zwei.")
    }
}
