import Foundation
import XCTest
@testable import Hollr

/// The conversation's state machine with fake listener, speech, model and session: time is a number the test sets,
/// events are handed in directly, `settle()` waits for the model work – no real audio, no waiting.
@MainActor
final class ConversationTests: XCTestCase {
    private var clock = 0.0
    private var listener: FakeListener!
    private var speech: FakeSpeech!
    private var brain: FakeBrain!
    private var pane: FakePane!
    private var host: FakeHost!
    private var conversation: Conversation!
    private var endedCount = 0

    private func make(options: Conversation.Options = Conversation.Options()) {
        clock = 0
        listener = FakeListener(time: { [unowned self] in clock })
        speech = FakeSpeech(time: { [unowned self] in clock })
        brain = FakeBrain()
        pane = FakePane(id: "srv|w1:p1", title: "Hollr Chatliste")
        host = FakeHost(panes: [pane, FakePane(id: "srv|w2:p1", title: "Login-Fix")])
        conversation = Conversation(pane: pane, listener: listener, speech: speech, brain: brain, host: host,
                                    options: options, now: { [unowned self] in clock }, random: { 0 }, tickEvery: nil)
        conversation.onEnd = { [unowned self] _ in endedCount += 1 }
    }

    private func start(options: Conversation.Options = Conversation.Options()) async {
        make(options: options)
        await conversation.start()
        await conversation.settle()
    }

    private func say(_ text: String, certain: Bool = true, language: VoiceLanguage = .de) {
        conversation.handle(.turnEnded(text: text, language: language, certain: certain))
    }

    /// Hollr says `text` (the model's reply) and it starts playing
    private func hollrSays(_ text: String) async -> UUID {
        brain.reply = { _, _ in text }
        say("Was gibt's Neues?")
        await conversation.settle()
        let id = speech.spoken.last { $0.text == text }!.id
        conversation.handle(.started(id))
        return id
    }

    private func finishAll() {
        for call in speech.spoken { conversation.handle(.finished(call.id)) }
    }

    private func running(_ intent: String?, phase: String? = nil) -> Timeline {
        var calls: [ToolCall] = []
        if let intent {
            calls.append(ToolCall(id: intent, name: "read", label: intent, detail: nil, status: "running", ms: nil, add: nil,
                                  del: nil, result: nil, bg: nil))
        }
        let todo = phase.map { [TodoPhase(name: $0, tasks: [TodoTask(content: "x", status: "in_progress", blocker: nil)])] }
        return Timeline(items: [.user(id: "u1", text: "Bau", source: "app", at: 0), .tools(id: "t\(intent ?? "")", calls: calls)],
                        todo: todo, jobs: [], running: true, waiting: false)
    }

    // MARK: Start

    func testStartListensAndRendersFillersAhead() async {
        await start()
        XCTAssertTrue(listener.started)
        XCTAssertEqual(conversation.phase, .listening)
        XCTAssertTrue(Conversation.current === conversation)
        let all = Fillers.Group.allCases.flatMap { group in VoiceLanguage.allCases.flatMap { Fillers.sentences[group]?[$0] ?? [] } }
        XCTAssertEqual(Set(speech.rendered), Set(all))
        // the start language's acknowledgements first
        XCTAssertEqual(Array(speech.rendered.prefix(4)), Fillers.sentences[.ackTask]?[.de])
    }

    // MARK: Turn → filler → model (SPEC §5, §8)

    func testFillerWithin300msThenTheModelsAnswer() async {
        await start()
        brain.reply = { _, tools in
            try await tools.sendToAgent("Bau die Chatliste mit Archiv")
            return ""
        }
        clock = 12
        say("Bau die Chatliste mit Archiv.")
        let filler = speech.played.first
        XCTAssertNotNil(filler)
        XCTAssertTrue(Fillers.sentences[.ackTask]?[.de]?.contains(filler?.text ?? "") == true)
        XCTAssertLessThanOrEqual((filler?.time ?? 99) - 12, 0.3, "ackDeadlineMs")
        XCTAssertEqual(conversation.phase, .acknowledging)
        await conversation.settle()
        XCTAssertEqual(pane.prompts, ["Bau die Chatliste mit Archiv"])
        XCTAssertEqual(pane.voice, [true], "a spoken request: omp knows its answer is read aloud")
        XCTAssertEqual(brain.utterances, ["Bau die Chatliste mit Archiv."])
        XCTAssertEqual(brain.contexts.last?.sessionTitle, "Hollr Chatliste")
        XCTAssertEqual(brain.contexts.last?.sessions, ["Login-Fix (idle)"])
        XCTAssertEqual(conversation.memory, [BrainTurn(user: "Bau die Chatliste mit Archiv.", hollr: "")])
        // the user's sentence in the chat, the acknowledgement not
        XCTAssertEqual(pane.lines.map(\.speaker), [.user])
    }

    func testQuestionGetsTheQuestionFillerAndTheSpokenAnswer() async {
        await start()
        brain.reply = { _, _ in "Er baut gerade die Liste." }
        say("Wie weit bist du?")
        XCTAssertTrue(Fillers.sentences[.ackQuestion]?[.de]?.contains(speech.played.first?.text ?? "") == true)
        await conversation.settle()
        XCTAssertEqual(speech.spoken.map(\.text), ["Er baut gerade die Liste."])
        XCTAssertEqual(conversation.phase, .speaking)
        XCTAssertEqual(pane.lines.map(\.text), ["Wie weit bist du?", "Er baut gerade die Liste."])
        finishAll()
        for call in speech.played { conversation.handle(.finished(call.id)) }
        XCTAssertEqual(conversation.phase, .listening)
    }

    func testFillersOffKeepsTheOtherGroups() async {
        var options = Conversation.Options()
        options.fillers = false
        await start(options: options)
        XCTAssertFalse(speech.rendered.contains("Okay, mach ich."))
        XCTAssertTrue(speech.rendered.contains("Dauert noch etwas."))
        say("Bau die Liste.")
        XCTAssertTrue(speech.played.isEmpty)
    }

    func testUncertainEndWaitsForTheCertainOne() async {
        await start()
        say("Bau die Liste mit", certain: false)
        await conversation.settle()
        XCTAssertTrue(brain.utterances.isEmpty)
        XCTAssertTrue(speech.played.isEmpty, "no filler yet")
        say("Bau die Liste mit", certain: true)
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Bau die Liste mit"])
    }

    // MARK: The model's channel (SPEC §8.1, §8.5)

    func testOpensTheModelOnTheSessionAndClosesItAtTheEnd() async {
        await start()
        XCTAssertEqual(brain.opened, ["srv|w1:p1"])
        conversation.end()
        XCTAssertEqual(brain.closed, 1)
    }

    func testServerWithoutTheModelEndsTheConversation() async {
        make()
        brain.unavailable = BrainUnavailable(code: "not_allowed")
        await conversation.start()
        await conversation.settle()
        XCTAssertEqual(conversation.phase, .ended)
        XCTAssertEqual(conversation.brainUnavailable, BrainUnavailable(code: "not_allowed"))
        XCTAssertEqual(conversation.failure, BrainUnavailable(code: "not_allowed").localizedDescription)
        XCTAssertEqual(endedCount, 1)
    }

    func testModelLostLaterEndsTheConversationToo() async {
        await start()
        brain.reply = { _, _ in throw BrainUnavailable(code: "not_logged_in") }
        say("Wie weit bist du?")
        await conversation.settle()
        XCTAssertEqual(conversation.phase, .ended)
        XCTAssertEqual(conversation.brainUnavailable?.code, "not_logged_in")
    }

    // MARK: Fast rules (SPEC §4)

    func testStopRuleStopsWithoutModelOrFiller() async {
        await start()
        _ = await hollrSays("Ein langer Satz über alles, was omp gerade macht.")
        let before = brain.utterances.count
        let played = speech.played.count
        say("Stopp!")
        XCTAssertEqual(speech.stops, 1)
        XCTAssertEqual(brain.utterances.count, before)
        XCTAssertEqual(speech.played.count, played)
        XCTAssertTrue(pane.prompts.isEmpty)
        XCTAssertEqual(conversation.phase, .listening)
    }

    func testStopAgentInterruptsOmp() async {
        await start()
        say("Brich ab, das ist falsch.")
        await conversation.settle()
        XCTAssertEqual(pane.interrupts, 1)
        XCTAssertEqual(speech.spoken.last?.text, "Okay, ich höre auf.")
        XCTAssertTrue(brain.utterances.isEmpty)
    }

    func testMuteAndDetails() async {
        await start()
        pane.push(Timeline(items: [.text(id: "t", text: "## Fertig\n- Liste gebaut\n- Tests grün")], jobs: [], running: false,
                           waiting: false))
        say("Lies vor")
        XCTAssertEqual(speech.spoken.last?.text, "Fertig.\nListe gebaut.\nTests grün.")
        say("Mikro aus")
        XCTAssertTrue(conversation.muted)
        XCTAssertTrue(listener.muted)
        say("Bau was")
        XCTAssertTrue(brain.utterances.isEmpty, "muted: nothing is processed")
    }

    /// "Okay", "danke": nothing to answer – no filler, no model, the line stays in the chat (iPhone: Hollr talked to
    /// itself, every "okay" got a filler and a reply).
    func testBackchannelWithoutAskSaysNothing() async {
        await start()
        say("Okay.")
        say("Danke!")
        say("Thanks.", language: .en)
        await conversation.settle()
        XCTAssertTrue(brain.utterances.isEmpty)
        XCTAssertTrue(speech.played.isEmpty, "no filler")
        XCTAssertTrue(speech.spoken.isEmpty)
        XCTAssertTrue(pane.prompts.isEmpty)
        XCTAssertEqual(pane.lines.map(\.text), ["Okay.", "Danke!", "Thanks."])
        XCTAssertEqual(conversation.phase, .listening)
    }

    func testBackchannelKeepsTheReplyBeingPrepared() async {
        await start()
        brain.reply = { _, _ in
            try await Task.sleep(for: .milliseconds(100))
            return "Er baut gerade die Liste."
        }
        say("Wie weit bist du?")
        say("Okay.")
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Wie weit bist du?"])
        XCTAssertEqual(speech.spoken.map(\.text), ["Er baut gerade die Liste."])
    }

    /// With omp asking, "okay" may be the answer or the confirmation of a read-back: the model decides.
    func testBackchannelWhileOmpAsksGoesToTheModel() async {
        await start()
        let questions = [AskQuestion(question: "Soll ich deployen?", options: ["Ja", "Nein"], recommended: 0)]
        pane.push(Timeline(items: [.ask(id: "a1", questions: questions, answer: nil, pending: true)], jobs: [], running: false,
                           waiting: true))
        await conversation.settle()
        finishAll()
        clock = 5
        say("Okay.")
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Okay."])
    }

    // MARK: Barge-in (SPEC §7)

    func testBargeInDucksThenStopsAndTheModelHearsWhatWasHeard() async {
        await start()
        let text = "Ein langer Satz über alles, was omp gerade macht."
        let id = await hollrSays(text)
        speech.progress = SpokenProgress(id: id, spokenChars: 15, totalChars: text.count)
        clock = 20
        conversation.handle(.speechStarted)
        XCTAssertEqual(listener.ducked.last?.on, true)
        XCTAssertLessThanOrEqual(listener.ducked.last!.time - 20, 0.2, "duckDeadlineMs")
        clock = 20.4
        conversation.handle(.wordsConfirmed("Warte"))
        XCTAssertEqual(speech.stops, 1)
        XCTAssertEqual(listener.ducked.last?.on, false)
        XCTAssertEqual(conversation.phase, .interrupted)
        XCTAssertEqual(conversation.memory.last?.hollr, "Ein langer Satz…")
        XCTAssertEqual(pane.lines.last { $0.speaker == .hollr }?.cut, true)
        brain.reply = { _, _ in "" }
        say("Nimm lieber die andere Datei")
        await conversation.settle()
        XCTAssertEqual(brain.memories.last?.last?.hollr, "Ein langer Satz…")
    }

    func testTalkingOverTheFillerDropsTheStaleReply() async {
        await start()
        brain.reply = { _, _ in "Alte Antwort." }
        say("Bau die Liste.")
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Nein, nicht"))
        XCTAssertEqual(speech.stops, 1)
        await conversation.settle()
        XCTAssertFalse(speech.spoken.contains { $0.text == "Alte Antwort." })
        XCTAssertEqual(conversation.memory.last, BrainTurn(user: "Bau die Liste.", hollr: ""))
    }

    func testOwnEchoDoesNotInterrupt() async {
        await start()
        let text = "Er baut gerade die Chatliste mit Archiv."
        let id = await hollrSays(text)
        clock = 10
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Er baut"))
        XCTAssertEqual(speech.stops, 0)
        XCTAssertEqual(conversation.phase, .speaking)
        conversation.handle(.turnEnded(text: "Er baut gerade die", language: .de, certain: true))
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?"], "the echo is no turn")
        // just after Hollr stopped (≤ 500 ms) its echo is still its own
        for call in speech.played { conversation.handle(.finished(call.id)) }
        conversation.handle(.finished(id))
        clock = 10.3
        conversation.handle(.speechStarted)
        conversation.handle(.turnEnded(text: "die Chatliste mit Archiv", language: .de, certain: true))
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?"])
        // later the same words are the user's
        clock = 11
        conversation.handle(.speechStarted)
        conversation.handle(.turnEnded(text: "Die Chatliste mit Archiv", language: .de, certain: true))
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?", "Die Chatliste mit Archiv"])
    }

    func testOtherWordsDuringHollrStillInterrupt() async {
        await start()
        _ = await hollrSays("Er baut gerade die Chatliste mit Archiv.")
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Nein, nimm lieber"))
        XCTAssertEqual(speech.stops, 1)
        XCTAssertEqual(conversation.phase, .interrupted)
        conversation.handle(.turnEnded(text: "Nein, nimm lieber den Papierkorb", language: .de, certain: true))
        await conversation.settle()
        XCTAssertEqual(brain.utterances.last, "Nein, nimm lieber den Papierkorb")
    }

    func testNoiseRestoresTheVolumeAfterASecond() async {
        await start()
        _ = await hollrSays("Ein langer Satz über alles, was omp gerade macht.")
        clock = 30
        conversation.handle(.speechStarted)
        XCTAssertEqual(listener.ducked.last?.on, true)
        clock = 30.5
        conversation.tick()
        XCTAssertEqual(listener.ducked.last?.on, true)
        clock = 31
        conversation.tick()
        XCTAssertEqual(listener.ducked.last?.on, false)
        XCTAssertEqual(speech.stops, 0)
    }

    /// One word near Hollr's voice ("Greek", "Mais?" on the iPhone) is its leftover or a noise: no barge-in, no turn.
    func testOneWordWhileHollrSpeaksNeitherStopsNorCounts() async {
        await start()
        _ = await hollrSays("Toggl ist eingerichtet und bereit.")
        let lines = pane.lines.count
        clock = 2
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Greek"))
        XCTAssertEqual(speech.stops, 0)
        XCTAssertEqual(conversation.phase, .speaking)
        conversation.handle(.turnEnded(text: "Greek", language: .en, certain: true))
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?"])
        XCTAssertEqual(pane.lines.count, lines, "no chat line")
        XCTAssertEqual(speech.played.count, 1, "no filler – only the one before Hollr's reply")
    }

    func testOneWordRightAfterHollrIsDroppedLaterItCounts() async {
        await start()
        _ = await hollrSays("Toggl ist eingerichtet und bereit.")
        clock = 10
        finishAll()
        for call in speech.played { conversation.handle(.finished(call.id)) }
        clock = 10.3
        conversation.handle(.speechStarted)
        say("Mais?")
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?"])
        XCTAssertFalse(pane.lines.contains { $0.text == "Mais?" })
        clock = 20
        conversation.handle(.speechStarted)
        say("Mais?")
        await conversation.settle()
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?", "Mais?"])
        XCTAssertTrue(pane.lines.contains { $0.text == "Mais?" })
    }

    func testStoppWhileHollrSpeaksStillStops() async {
        await start()
        _ = await hollrSays("Ein langer Satz über alles, was omp gerade macht.")
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Stopp"))
        XCTAssertEqual(speech.stops, 1)
        XCTAssertEqual(conversation.phase, .interrupted)
        say("Stopp!")
        await conversation.settle()
        XCTAssertEqual(conversation.phase, .listening)
        XCTAssertEqual(brain.utterances, ["Was gibt's Neues?"])
    }

    /// "alles klar" while Hollr speaks lets it go on; words confirmed one at a time barge in once there are two.
    func testBackchannelDoesNotBargeInMoreWordsDo() async {
        await start()
        _ = await hollrSays("Ein langer Satz über alles, was omp gerade macht.")
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Alles klar"))
        XCTAssertEqual(speech.stops, 0)
        conversation.handle(.turnEnded(text: "Alles klar.", language: .de, certain: true))
        XCTAssertEqual(conversation.phase, .speaking)
        conversation.handle(.speechStarted)
        conversation.handle(.partial("Nein"))
        conversation.handle(.wordsConfirmed("Nein"))
        XCTAssertEqual(speech.stops, 0)
        conversation.handle(.partial("Nein, nimm"))
        XCTAssertEqual(speech.stops, 1)
        XCTAssertEqual(conversation.phase, .interrupted)
    }

    // MARK: Following omp (SPEC §6, §8.4)

    func testNarratesNewStepsWithTheGapAndStillWorking() async {
        var options = Conversation.Options()
        options.narration = true
        await start(options: options)
        clock = 1
        pane.push(running("Reading sidebar", phase: "Investigate"))
        await conversation.settle()
        XCTAssertEqual(speech.spoken.map(\.text), ["Narrated: Reading sidebar"])
        XCTAssertEqual(conversation.phase, .speaking)
        finishAll()
        XCTAssertEqual(conversation.phase, .waiting)
        clock = 5
        pane.push(running("Searching chats", phase: "Investigate"))
        await conversation.settle()
        XCTAssertEqual(speech.spoken.count, 1)
        clock = 17
        pane.push(running("Editing ChatList", phase: "Build"))
        await conversation.settle()
        XCTAssertEqual(speech.spoken.map(\.text).last, "Narrated: Editing ChatList")
        finishAll()
        clock = 47
        conversation.tick()
        XCTAssertTrue(Fillers.sentences[.stillWorking]?[.de]?.contains(speech.played.last?.text ?? "") == true)
    }

    /// Like /live: by default omp works silently – no step sentences, no "still working"; its texts are context.
    func testNoNarrationByDefault() async {
        await start()
        clock = 1
        pane.push(running("Reading sidebar", phase: "Investigate"))
        await conversation.settle()
        clock = 60
        conversation.tick()
        await conversation.settle()
        XCTAssertTrue(speech.played.isEmpty, "\(speech.played.map(\.text))")
    }

    func testSummaryWhenOmpFinishes() async {
        await start()
        pane.push(running("Running tests"))
        await conversation.settle()
        finishAll()
        let long = String(repeating: "Die Liste hat jetzt ein Archiv und Tests. ", count: 16)
        pane.push(Timeline(items: [.user(id: "u1", text: "Bau", source: "app", at: 0), .text(id: "a", text: long)], jobs: [],
                           running: false, waiting: false))
        await conversation.settle()
        XCTAssertEqual(brain.summarized.count, 1)
        XCTAssertEqual(speech.spoken.last?.text, "Summary (short)")
        XCTAssertEqual(conversation.memory.last?.hollr, "Summary (short)")
        // a short answer is said as it is
        finishAll()
        pane.push(running("Again"))
        finishAll()
        pane.push(Timeline(items: [.user(id: "u2", text: "Und?", source: "app", at: 0), .text(id: "b", text: "Alles grün.")],
                           jobs: [], running: false, waiting: false))
        await conversation.settle()
        XCTAssertEqual(speech.spoken.last?.text, "Alles grün.")
    }

    /// SPEC §8.4: a turn so short that no timeline showed it running is still read out – once.
    func testAShortTurnNeverSeenRunningIsReadOutOnce() async {
        await start()
        let before: [TimelineItem] = [.user(id: "u0", text: "Hallo", source: "app", at: 0), .text(id: "a0", text: "Alte Antwort.")]
        pane.push(Timeline(items: before, jobs: [], running: false, waiting: false))
        brain.reply = { _, tools in
            try await tools.sendToAgent("Liste die Dateien auf")
            return ""
        }
        say("Liste mal die Dateien auf.")
        await conversation.settle()
        XCTAssertEqual(pane.prompts, ["Liste die Dateien auf"])
        XCTAssertFalse(speech.spoken.contains { $0.text == "Alte Antwort." }, "the turn before isn't the answer")
        // the prompt shows before omp runs it: no answer yet, not „done“
        let prompted = before + [TimelineItem.user(id: "u1", text: "Liste die Dateien auf", source: "app", at: 1)]
        pane.push(Timeline(items: prompted, jobs: [], running: false, waiting: false))
        await conversation.settle()
        XCTAssertTrue(speech.spoken.isEmpty, "\(speech.spoken.map(\.text))")
        let answered = Timeline(items: prompted + [.text(id: "a1", text: "Es sind drei Dateien.")],
                                jobs: [], running: false, waiting: false)
        pane.push(answered)
        pane.push(answered)
        await conversation.settle()
        XCTAssertEqual(speech.spoken.filter { $0.text == "Es sind drei Dateien." }.count, 1)

        // the turn ends while the prompt is still on its way: the answer is there when it returns
        pane.onPrompt = Timeline(items: answered.items + [.user(id: "u2", text: "Und die Ordner?", source: "app", at: 2),
                                                          .text(id: "a2", text: "Zwei Ordner.")],
                                 jobs: [], running: false, waiting: false)
        brain.reply = { _, tools in
            try await tools.sendToAgent("Und die Ordner?")
            return ""
        }
        say("Und die Ordner?")
        await conversation.settle()
        XCTAssertEqual(speech.spoken.filter { $0.text == "Zwei Ordner." }.count, 1)
    }

    /// SPEC §8.4: a prompt's turn seen running and ending is summarised once, not by both paths.
    func testAnAwaitedTurnSeenRunningIsSummarisedOnce() async {
        await start()
        brain.reply = { _, tools in
            try await tools.sendToAgent("Bau")
            return ""
        }
        say("Bau die Liste.")
        await conversation.settle()
        pane.push(running("Building"))
        await conversation.settle()
        finishAll()
        let long = String(repeating: "Die Liste hat jetzt ein Archiv und Tests. ", count: 16)
        let done = Timeline(items: [.user(id: "u1", text: "Bau", source: "app", at: 0), .text(id: "a", text: long)], jobs: [],
                            running: false, waiting: false)
        pane.push(done)
        pane.push(done)
        await conversation.settle()
        XCTAssertEqual(brain.summarized.count, 1)
        XCTAssertEqual(speech.spoken.filter { $0.text == "Summary (short)" }.count, 1)
    }

    func testReadsOmpsQuestionAndAnswersIt() async {
        await start()
        let questions = [AskQuestion(question: "Welche Variante?", options: ["Archiv", "Papierkorb"], recommended: 0)]
        pane.push(Timeline(items: [.ask(id: "a1", questions: questions, answer: nil, pending: true)], jobs: [], running: false,
                           waiting: true))
        await conversation.settle()
        let read = speech.spoken.last?.text ?? ""
        XCTAssertTrue(read.contains("Welche Variante?") && read.contains("Archiv") && read.contains("Papierkorb"), read)
        finishAll()
        brain.reply = { _, tools in
            try await tools.answerQuestion([BrainPick(question: 0, option: 1)])
            return ""
        }
        say("Die zweite.")
        XCTAssertTrue(Fillers.sentences[.ackAnswer]?[.de]?.contains(speech.played.last?.text ?? "") == true)
        await conversation.settle()
        XCTAssertEqual(brain.contexts.last?.ask.first?.options, ["Archiv", "Papierkorb"])
        XCTAssertEqual(pane.replies.first?.ask, "a1")
        XCTAssertEqual(pane.replies.first?.picks, [AskPick(options: [1])])
    }

    // MARK: Other sessions (SPEC §8.3)

    func testSwitchSessionRebinds() async {
        await start()
        var result = ""
        brain.reply = { _, tools in
            result = try await tools.switchSession("Login Fix")
            return ""
        }
        say("Wechsel zum Login-Fix.")
        await conversation.settle()
        XCTAssertEqual(result, "Gewechselt zu „Login-Fix“.")
        XCTAssertEqual(conversation.paneId, "srv|w2:p1")
        XCTAssertEqual(conversation.title, "Login-Fix")
        XCTAssertEqual(host.bound.last, "srv|w2:p1")
        XCTAssertEqual(brain.opened, ["srv|w1:p1", "srv|w2:p1"], "the model goes along to the new session's server")
        XCTAssertNotNil(host.panes[1].changed, "the new session is followed")
        // the new session's steps reach the conversation, the old one's not
        brain.reply = { _, tools in try await tools.sendToAgent("Mach weiter"); return "" }
        say("Mach weiter.")
        await conversation.settle()
        XCTAssertEqual(host.panes[1].prompts, ["Mach weiter"])
        XCTAssertTrue(pane.prompts.isEmpty)

        host.extra = [VoiceSession(id: "srv|w3:p1", title: "Release Notes iOS", status: "idle"),
                      VoiceSession(id: "srv|w4:p1", title: "Release Notes Mac", status: "idle")]
        brain.reply = { _, tools in
            result = try await tools.switchSession("Release Notes")
            return ""
        }
        say("Wechsel zu den Release Notes.")
        await conversation.settle()
        XCTAssertEqual(result, "Mehrere passen: „Release Notes iOS“, „Release Notes Mac“. Welche meinst du?")
        XCTAssertEqual(conversation.paneId, "srv|w2:p1")
    }

    func testNewChatWithFirstTaskAndSessionStatus() async {
        await start()
        var result = ""
        brain.reply = { _, tools in
            result = try await tools.newChat(prompt: "Schreib Release Notes")
            return ""
        }
        say("Neuer Chat: schreib Release Notes.")
        await conversation.settle()
        XCTAssertEqual(result, "Neuer Chat ist offen, ich bin dran.")
        XCTAssertEqual(conversation.paneId, "srv|new")
        XCTAssertEqual(host.panes.last?.prompts, ["Schreib Release Notes"])
        XCTAssertEqual(host.panes.last?.voice, [true])

        host.panes[1].timeline = running("Running tests", phase: "Verify")
        brain.reply = { _, tools in
            result = await tools.sessionStatus("Login-Fix")
            return ""
        }
        say("Wie steht's beim Login-Fix?")
        await conversation.settle()
        XCTAssertTrue(result.contains("arbeitet") && result.contains("Verify") && result.contains("Running tests"), result)
        XCTAssertEqual(conversation.paneId, "srv|new", "no switch")
    }

    // MARK: Ending (SPEC §2, §4)

    func testAutoEndAfterFiveIdleMinutes() async {
        await start()
        clock = 299
        conversation.tick()
        XCTAssertEqual(conversation.phase, .listening)
        clock = 300
        conversation.tick()
        XCTAssertEqual(conversation.phase, .ending)
        let goodbye = speech.played.last
        XCTAssertEqual(goodbye?.text, Fillers.sentences[.autoEnd]?[.de]?.first)
        conversation.handle(.finished(goodbye!.id))
        XCTAssertEqual(conversation.phase, .ended)
        XCTAssertEqual(endedCount, 1)
        XCTAssertNil(Conversation.current)
    }

    func testNoAutoEndWhileOmpWorks() async {
        await start()
        pane.push(running("Running tests"))
        await conversation.settle()
        finishAll()
        clock = 400
        conversation.tick()
        XCTAssertNotEqual(conversation.phase, .ending)
    }

    func testEndWordsSayGoodbye() async {
        await start()
        say("Danke, das war's.")
        XCTAssertEqual(conversation.phase, .ending)
        XCTAssertTrue(Fillers.sentences[.goodbye]?[.de]?.contains(speech.played.last?.text ?? "") == true)
        XCTAssertTrue(brain.utterances.isEmpty)
        // the goodbye that never finishes playing: closed after its time limit
        clock = Conversation.goodbyeLimit
        conversation.tick()
        XCTAssertEqual(conversation.phase, .ended)
    }

    func testHangUpBeforeTheStartLeavesNothingRunning() async {
        make()
        conversation.end()
        await conversation.start()
        XCTAssertEqual(conversation.phase, .ended)
        XCTAssertFalse(listener.started, "no microphone")
        XCTAssertNil(pane.changed, "no follow stream")
        XCTAssertFalse(Conversation.current === conversation, "it never took the microphone")
        XCTAssertEqual(endedCount, 1)
    }

    // MARK: Dropping a pending answer (SPEC §1 acknowledging → interrupted, §4 stop)

    func testStopWhileTheModelPreparesDropsTheAnswer() async {
        await start()
        brain.reply = { _, _ in
            try await Task.sleep(for: .seconds(5))
            return "Zu spät."
        }
        say("Bau die Liste.")
        // the filler is over, the model still works
        for call in speech.played { conversation.handle(.finished(call.id)) }
        XCTAssertEqual(conversation.phase, .acknowledging)
        say("Stopp!")
        XCTAssertEqual(conversation.phase, .listening)
        let started = Date()
        await conversation.settle()
        XCTAssertLessThan(Date().timeIntervalSince(started), 2, "the model call was cancelled")
        XCTAssertTrue(speech.spoken.isEmpty, "neither the answer nor „didn't catch“")
        XCTAssertEqual(conversation.phase, .listening)
    }

    func testBargeInWhileTheModelPreparesDropsTheAnswer() async {
        await start()
        brain.reply = { utterance, _ in
            if utterance == "Bau die Liste." { try await Task.sleep(for: .milliseconds(100)) }
            return "Antwort auf: \(utterance)"
        }
        say("Bau die Liste.")
        conversation.handle(.speechStarted)
        conversation.handle(.wordsConfirmed("Nein, mit"))
        XCTAssertEqual(conversation.phase, .interrupted)
        say("Nein, mit Papierkorb.")
        await conversation.settle()
        XCTAssertEqual(speech.spoken.map(\.text), ["Antwort auf: Nein, mit Papierkorb."])
        XCTAssertEqual(brain.utterances, ["Bau die Liste.", "Nein, mit Papierkorb."], "the first task still reached the model")
    }

    func testANewUtteranceDropsThePendingReply() async {
        await start()
        brain.reply = { utterance, _ in
            if utterance == "Erste Frage." { try await Task.sleep(for: .milliseconds(100)) }
            return "Antwort auf: \(utterance)"
        }
        say("Erste Frage.")
        say("Zweite Frage.")
        await conversation.settle()
        XCTAssertEqual(speech.spoken.map(\.text), ["Antwort auf: Zweite Frage."])
    }

    func testFixedSentencesComeFromThePhraseTable() async {
        await start()
        say("Lies vor")
        XCTAssertEqual(speech.spoken.last?.text, Phrase.noAnswerYet.text(.de))
        say("Read it.", language: .en)
        XCTAssertEqual(speech.spoken.last?.text, Phrase.noAnswerYet.text(.en))
    }
}

// MARK: - Fakes

@MainActor
private final class FakeListener: ListeningEngine {
    let events: AsyncStream<ListenEvent>
    private let sinkImpl: FakeSink
    var sink: VoiceAudioSink { sinkImpl }
    var started = false
    var muted = false
    var ducked: [(on: Bool, time: Double)] { sinkImpl.ducked }

    init(time: @escaping () -> Double) {
        events = AsyncStream { _ in }
        sinkImpl = FakeSink(time: time)
    }

    func start(language: VoiceLanguage?) async throws { started = true }
    func stop() async { started = false }
    func setMuted(_ muted: Bool) { self.muted = muted }
}

private final class FakeSink: VoiceAudioSink {
    var ducked: [(on: Bool, time: Double)] = []
    private let time: () -> Double

    init(time: @escaping () -> Double) { self.time = time }

    func enqueue(_ pcm: Data, tag: UUID) {}
    func flush() {}
    func setDucked(_ ducked: Bool) { self.ducked.append((ducked, time())) }
    func playedSamples(tag: UUID) -> Int { 0 }
}

@MainActor
private final class FakeSpeech: SpeechOutput {
    struct Call { let id: UUID; let text: String; let time: Double }
    let events = AsyncStream<SpeechEvent> { _ in }
    var rendered: [String] = []
    var spoken: [Call] = []
    var played: [Call] = []
    var stops = 0
    /// what stop() reports
    var progress: SpokenProgress?
    private let time: () -> Double

    init(time: @escaping () -> Double) { self.time = time }

    func prepare(language: VoiceLanguage) async {}
    func fetchNeuralVoice(for language: VoiceLanguage) -> Task<Bool, Never>? { nil }

    func render(_ text: String, language: VoiceLanguage) async throws -> Data {
        rendered.append(text)
        return Data(text.utf8)
    }

    func speak(_ text: String, language: VoiceLanguage, id: UUID) { spoken.append(Call(id: id, text: text, time: time())) }
    func play(_ pcm: Data, id: UUID) { played.append(Call(id: id, text: String(decoding: pcm, as: UTF8.self), time: time())) }

    func stop() -> SpokenProgress? {
        stops += 1
        defer { progress = nil }
        return progress
    }
}

private final class FakeBrain: VoiceBrain {
    var reply: (String, BrainTools) async throws -> String = { _, _ in "" }
    var utterances: [String] = []
    var contexts: [BrainContext] = []
    var memories: [[BrainTurn]] = []
    var summarized: [String] = []

    var opened: [String] = []
    var closed = 0
    /// what `open` throws
    var unavailable: BrainUnavailable?

    func open(_ paneId: String) async throws {
        opened.append(paneId)
        if let unavailable { throw unavailable }
    }

    func close() { closed += 1 }

    func respond(to utterance: String, language: VoiceLanguage, context: BrainContext, memory: [BrainTurn],
                 tools: BrainTools) async throws -> String {
        utterances.append(utterance)
        contexts.append(context)
        memories.append(memory)
        return try await reply(utterance, tools)
    }

    func narrate(_ step: BrainStep, language: VoiceLanguage) async -> String? { "Narrated: \(step.intent ?? "")" }

    func summarize(_ answer: String, length: SummaryLength, language: VoiceLanguage) async throws -> String {
        summarized.append(answer)
        return "Summary (\(length.rawValue))"
    }
}

@MainActor
private final class FakePane: ConversationPane {
    let id: String
    let title: String
    var paneStatus = "idle"
    var timeline: Timeline?
    var prompts: [String] = []
    /// the `voice` flag of each prompt
    var voice: [Bool] = []
    var replies: [(ask: String, picks: [AskPick])] = []
    var interrupts = 0
    var lines: [VoiceLine] = []
    var changed: (@MainActor (Timeline) -> Void)?
    /// pushed while `prompt` runs (omp answered before the prompt call returned)
    var onPrompt: Timeline?

    init(id: String, title: String, timeline: Timeline? = nil) {
        self.id = id
        self.title = title
        self.timeline = timeline
    }

    func follow(_ changed: @escaping @MainActor (Timeline) -> Void) -> Task<Void, Never> {
        self.changed = changed
        return Task {}
    }

    func push(_ timeline: Timeline) {
        self.timeline = timeline
        changed?(timeline)
    }

    func prompt(_ text: String, voice: Bool) async throws {
        prompts.append(text)
        self.voice.append(voice)
        if let onPrompt {
            self.onPrompt = nil
            push(onPrompt)
        }
    }
    func reply(to ask: String, picks: [AskPick]) async throws { replies.append((ask, picks)) }
    func interrupt() async throws { interrupts += 1 }

    func note(_ line: VoiceLine) {
        if let i = lines.firstIndex(where: { $0.id == line.id }) { lines[i] = line } else { lines.append(line) }
    }
}

@MainActor
private final class FakeHost: ConversationHost {
    var panes: [FakePane]
    /// sessions without a pane behind them
    var extra: [VoiceSession] = []
    var bound: [String] = []

    init(panes: [FakePane]) { self.panes = panes }

    func sessions() -> [VoiceSession] {
        panes.map { VoiceSession(id: $0.id, title: $0.title, status: $0.paneStatus) } + extra
    }

    func open(_ session: VoiceSession) async throws -> ConversationPane {
        guard let pane = panes.first(where: { $0.id == session.id }) else { throw ConversationError("gone") }
        return pane
    }

    func newChat(near: ConversationPane) async throws -> ConversationPane {
        let pane = FakePane(id: "srv|new", title: "Neuer Chat", timeline: .empty)
        panes.append(pane)
        return pane
    }

    func timeline(of session: VoiceSession) async -> Timeline? {
        panes.first { $0.id == session.id }?.timeline
    }

    func bound(_ pane: ConversationPane) { bound.append(pane.id) }
}
