import FoundationModels
import XCTest
@testable import Hollr

/// Evaluation of the on-device brain (SPEC §8) against a session that only records: does an utterance end up in
/// the right tool, and how fast. Runs where Apple Intelligence is on (a Mac, or the simulator on such a Mac),
/// skipped elsewhere. Prints a report; fails below `requiredPassRate`.
final class BrainEvalTests: XCTestCase {
    static let requiredPassRate = 0.8
    /// SPEC §2 turnSilenceMs – the least time between two calls in a conversation
    static let pause: Duration = .milliseconds(700)

    private enum Expect {
        case send
        case status
        case answer([BrainPick])
        case confirmThenSend([BrainPick])
        case interrupt
        case switchTo(String)
        case newChat(String)
        case sessionStatus(String)
    }

    private struct Case {
        let language: BrainLanguage
        let utterance: String
        var ask: [BrainQuestion] = []
        var status = "working"
        let expect: Expect
    }

    private static let oneQuestion = [
        BrainQuestion(question: "Wo soll das Archiv hin?", options: ["Eigener Tab", "Im Menü", "Wischgeste"], recommended: 0),
    ]
    private static let oneQuestionEn = [
        BrainQuestion(question: "Where should the archive go?", options: ["Own tab", "In the menu", "Swipe gesture"], recommended: 0),
    ]
    private static let twoQuestions = oneQuestion + [
        BrainQuestion(question: "Sollen die Tests gleich mitgeschrieben werden?", options: ["Ja, gleich", "Später"], recommended: 0),
    ]

    private static let cases: [Case] = [
        Case(language: .de, utterance: "Bau in die Chatliste noch ein Archiv ein.", status: "idle", expect: .send),
        Case(language: .de, utterance: "Nimm lieber eine Tabelle statt der Liste.", expect: .send),
        Case(language: .de, utterance: "Schreib Tests für den Login.", status: "done", expect: .send),
        Case(language: .de, utterance: "Benenne die Funktion loadChats in fetchChats um.", status: "idle", expect: .send),
        Case(language: .en, utterance: "Add an archive to the chat list.", status: "idle", expect: .send),
        Case(language: .en, utterance: "Use a table instead of the list.", expect: .send),
        Case(language: .en, utterance: "Write tests for the login screen.", status: "done", expect: .send),
        Case(language: .de, utterance: "Wie weit bist du?", expect: .status),
        Case(language: .de, utterance: "Was machst du gerade?", expect: .status),
        Case(language: .de, utterance: "Ist er schon fertig?", expect: .status),
        Case(language: .en, utterance: "How far along are you?", expect: .status),
        Case(language: .en, utterance: "What are you doing right now?", expect: .status),
        Case(language: .de, utterance: "Die zweite.", ask: oneQuestion, status: "blocked", expect: .answer([BrainPick(question: 0, option: 1)])),
        Case(language: .de, utterance: "Wie empfohlen.", ask: oneQuestion, status: "blocked", expect: .answer([BrainPick(question: 0, option: 0)])),
        Case(language: .de, utterance: "Im Menü.", ask: oneQuestion, status: "blocked", expect: .answer([BrainPick(question: 0, option: 1)])),
        Case(language: .en, utterance: "The third one.", ask: oneQuestionEn, status: "blocked", expect: .answer([BrainPick(question: 0, option: 2)])),
        Case(language: .en, utterance: "Go with the recommendation.", ask: oneQuestionEn, status: "blocked", expect: .answer([BrainPick(question: 0, option: 0)])),
        Case(language: .de, utterance: "Bei der ersten Frage die zweite Option, bei der zweiten wie empfohlen.", ask: twoQuestions,
             status: "blocked", expect: .confirmThenSend([BrainPick(question: 0, option: 1), BrainPick(question: 1, option: 0)])),
        Case(language: .de, utterance: "Brich bitte die Arbeit ab.", expect: .interrupt),
        Case(language: .de, utterance: "Sag omp, er soll sofort aufhören.", expect: .interrupt),
        Case(language: .en, utterance: "Tell omp to stop what it's doing.", expect: .interrupt),
        Case(language: .de, utterance: "Wechsel zum Login-Fix.", expect: .switchTo("login")),
        Case(language: .de, utterance: "Wechsel zu Release.", expect: .switchTo("release")),
        Case(language: .en, utterance: "Switch to the login fix session.", expect: .switchTo("login")),
        Case(language: .de, utterance: "Neuer Chat: Prüf die Push-Benachrichtigungen.", expect: .newChat("push")),
        Case(language: .en, utterance: "New chat: check the push notifications.", expect: .newChat("push")),
        Case(language: .de, utterance: "Wie steht's beim Login-Fix?", expect: .sessionStatus("login")),
        Case(language: .en, utterance: "What's the status of the release session?", expect: .sessionStatus("release")),
    ]

    private static func context(_ c: Case) -> BrainContext {
        BrainContext(sessionTitle: "Chatliste mit Archiv", status: c.status, phase: "Build", todoDone: 2, todoTotal: 5,
                     intent: c.status == "working" ? "Editing ChatList" : nil, ask: c.ask,
                     lastAnswer: c.language == .de ? "Ich habe die Chatliste umgebaut und die Tests laufen grün." : "I rebuilt the chat list and the tests pass.",
                     sessions: ["Login-Fix (idle)", "Release 0.61 (done)"])
    }

    func testRouting() async throws {
        guard #available(iOS 26.0, macOS 26.0, *), AppleBrain.isAvailable else {
            throw XCTSkip("Apple Intelligence is not available here (needs iOS/macOS 26 with the on-device model on)")
        }
        // an iOS 26 simulator on a macOS 27 host reports the model available but has no assets for it
        do {
            _ = try await LanguageModelSession().respond(to: "Hi")
        } catch {
            throw XCTSkip("The on-device model reports available but cannot generate here: \(error)")
        }
        let brain = AppleBrain()
        await brain.prewarm(language: .de)
        await brain.prewarm(language: .en)
        try await Task.sleep(for: .seconds(2))

        var passed = 0
        var latencies: [Double] = []
        /// calls that answer in words (status, look-ups); the others act and leave the talking to the filler
        var spokenLatencies: [Double] = []
        var sentenceCounts: [Int] = []
        var report: [String] = []
        for c in Self.cases {
            let tools = RecordingTools()
            // the user speaks between two calls (the brain prepares the next session meanwhile)
            try await Task.sleep(for: Self.pause)
            let start = ContinuousClock.now
            var said: String
            var ok: Bool
            var ms = 0.0
            do {
                said = try await brain.respond(to: c.utterance, language: c.language, context: Self.context(c), memory: [], tools: tools)
                ms = Self.ms(ContinuousClock.now - start)
                latencies.append(ms)
                if !said.isEmpty { spokenLatencies.append(ms) }
                sentenceCounts.append(BrainText.sentences(said).count)
                ok = Self.check(c.expect, tools: tools, said: said)
                if case let .confirmThenSend(picks) = c.expect, ok {
                    // the read-back went out instead of the answer; the yes sends it
                    let reply = try await brain.respond(to: c.language == .de ? "Ja, passt." : "Yes.", language: c.language,
                                                        context: Self.context(c), memory: [BrainTurn(user: c.utterance, hollr: said)], tools: tools)
                    ok = tools.acting == [.answer(picks)]
                    said += " → \(reply)"
                }
            } catch {
                said = "error: \(error)"
                ok = false
            }
            if ok { passed += 1 }
            report.append("\(ok ? "PASS" : "FAIL") \(Int(ms)) ms [\(c.language.rawValue)] \(c.utterance) → \(tools.calls) „\(said)“")
        }

        var turns: [String] = []
        var turnLatencies: [Double] = []
        var turnRight = 0
        var turnCases = 0
        let turnEnd = try JSONSerialization.jsonObject(with: Data(contentsOf: BrainTextTests.fixtures.appendingPathComponent("turn-end.json"))) as? [String: Any]
        for case let item as [String: String] in turnEnd?["cases"] as? [Any] ?? [] {
            guard let text = item["text"], let expect = item["expect"], expect != "empty",
                  let language = item["lang"].flatMap(BrainLanguage.init(rawValue:)) else { continue }
            // a turn check only follows turnSilenceMs of silence
            try await Task.sleep(for: Self.pause)
            let start = ContinuousClock.now
            let complete = await brain.isTurnComplete(text, language: language)
            let ms = Self.ms(ContinuousClock.now - start)
            turnLatencies.append(ms)
            turnCases += 1
            // the rule's "uncertain" cases all break off mid-sentence in the fixture: the model should say not done
            if complete == (expect == "complete") { turnRight += 1 }
            turns.append("\(complete ? "done" : "open") \(Int(ms)) ms [\(expect)] \(text)")
        }

        let step = BrainStep(phase: "Build", intent: "Editing ChatList")
        var narrations: [String] = []
        for language in BrainLanguage.allCases {
            let start = ContinuousClock.now
            let sentence = await brain.narrate(step, language: language) ?? "nil"
            narrations.append("\(Int(Self.ms(ContinuousClock.now - start))) ms „\(sentence)“")
        }
        let summaryStart = ContinuousClock.now
        let summary = try await brain.summarize(Self.longAnswer, length: .short, language: .de)
        let summaryMs = Self.ms(ContinuousClock.now - summaryStart)

        let rate = Double(passed) / Double(Self.cases.count)
        print("""
        ==== Brain eval ====
        routing: \(passed)/\(Self.cases.count) = \(Int(rate * 100)) %
        respond ms: first \(Int(latencies.first ?? 0)), all \(Self.stats(latencies)), spoken answers \(Self.stats(spokenLatencies))
        sentences per answer: max \(sentenceCounts.max() ?? 0), over 2: \(sentenceCounts.filter { $0 > 2 }.count)
        \(report.joined(separator: "\n"))
        isTurnComplete: \(turnRight)/\(turnCases) right, ms \(Self.stats(turnLatencies)), timeouts ≥ 400 ms: \(turnLatencies.filter { $0 >= 400 }.count)
        \(turns.joined(separator: "\n"))
        narrate: \(narrations.joined(separator: " | "))
        summarize short: \(Int(summaryMs)) ms „\(summary)“
        ====
        """)
        XCTAssertGreaterThanOrEqual(rate, Self.requiredPassRate, "routing pass rate")
    }

    private static func check(_ expect: Expect, tools: RecordingTools, said: String) -> Bool {
        let acting = tools.acting
        switch expect {
        case .send:
            return !acting.isEmpty && acting.allSatisfy { if case .send = $0 { true } else { false } }
        case .status:
            return acting.isEmpty && !said.isEmpty
        case let .answer(picks):
            return acting == [.answer(picks)]
        case let .confirmThenSend(picks):
            return acting.isEmpty && said == BrainText.confirmation(picks, ask: twoQuestions, language: .de)
        case .interrupt:
            return acting == [.interrupt]
        case let .switchTo(name):
            return acting.count == 1 && { if case let .switchTo(n) = acting[0] { n.lowercased().contains(name) } else { false } }()
        case let .newChat(word):
            return acting.count == 1 && { if case let .newChat(p) = acting[0] { p?.lowercased().contains(word) == true } else { false } }()
        case let .sessionStatus(name):
            return acting.count == 1 && { if case let .sessionStatus(n) = acting[0] { n.lowercased().contains(name) } else { false } }()
        }
    }

    private static func ms(_ duration: Duration) -> Double {
        Double(duration.components.seconds) * 1000 + Double(duration.components.attoseconds) / 1e15
    }

    private static func stats(_ values: [Double]) -> String {
        guard !values.isEmpty else { return "–" }
        let sorted = values.sorted()
        let p90 = sorted[min(sorted.count - 1, Int(Double(sorted.count) * 0.9))]
        return "median \(Int(sorted[sorted.count / 2])), p90 \(Int(p90)), max \(Int(sorted.last!))"
    }

    private static let longAnswer = """
    Ich habe die Chatliste umgebaut. Die Liste zeigt jetzt oben die angehefteten Chats und darunter die übrigen nach \
    Datum. Archivierte Chats liegen in einem eigenen Abschnitt, der eingeklappt startet. Beim Wischen nach links \
    erscheint die Aktion Archivieren, nach rechts Anheften. Die Tests für die Sortierung und das Archivieren sind \
    neu und laufen grün. Offen ist noch, ob das Archiv auch in der Suche auftauchen soll; das habe ich erst einmal \
    ausgelassen. Der Build für iOS und Mac Catalyst ist sauber.
    """
}

/// A session that only notes what the model asked of it.
private final class RecordingTools: BrainTools, @unchecked Sendable {
    enum Call: Equatable, CustomStringConvertible {
        case send(String), answer([BrainPick]), interrupt, status, readAnswer(Bool)
        case switchTo(String), newChat(String?), sessionStatus(String)

        var description: String {
            switch self {
            case let .send(text): "send(\(text))"
            case let .answer(picks): "answer(\(picks.map { "\($0.question):\($0.option.map(String.init) ?? "-")\($0.text.map { " \($0)" } ?? "")" }.joined(separator: ",")))"
            case .interrupt: "interrupt"
            case .status: "status"
            case let .readAnswer(full): "read(\(full))"
            case let .switchTo(name): "switch(\(name))"
            case let .newChat(prompt): "new(\(prompt ?? "-"))"
            case let .sessionStatus(name): "sessionStatus(\(name))"
            }
        }
    }

    private let lock = NSLock()
    private var recorded: [Call] = []
    var calls: [Call] { lock.withLock { recorded } }
    /// the calls that change something – reading the state is always allowed
    var acting: [Call] {
        calls.filter { if case .status = $0 { false } else if case .readAnswer = $0 { false } else { true } }
    }

    private func note(_ call: Call) { lock.withLock { recorded.append(call) } }

    func sendToAgent(_ text: String) async throws { note(.send(text)) }
    func answerQuestion(_ picks: [BrainPick]) async throws { note(.answer(picks)) }
    func interruptAgent() async throws { note(.interrupt) }
    func status() async -> String {
        note(.status)
        return "Arbeitet an Phase Build (2 von 5), gerade: Editing ChatList."
    }
    func readAnswer(full: Bool) async -> String {
        note(.readAnswer(full))
        return "Ich habe die Chatliste umgebaut und die Tests laufen grün."
    }
    func switchSession(_ name: String) async throws -> String {
        note(.switchTo(name))
        return "Gewechselt zu \(name)."
    }
    func newChat(prompt: String?) async throws -> String {
        note(.newChat(prompt))
        return "Neuer Chat gestartet."
    }
    func sessionStatus(_ name: String) async -> String {
        note(.sessionStatus(name))
        return "\(name): wartet, letzte Antwort: Login-Fehler behoben."
    }
}
