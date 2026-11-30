import Foundation
import XCTest
@testable import Hollr

/// ServerBrain against fake `gate brain` channels (SPEC §8.5): what goes over the wire, the tool round trip, time
/// limits, cancelling, reconnecting, the server switch and a server without the model.
@MainActor
final class ServerBrainTests: XCTestCase {
    private var links: [FakeBrainLink] = []
    /// how each new channel behaves
    private var serve: (FakeBrainLink, [String: Any]) -> Void = { _, _ in }
    private var readyOnOpen = true
    private lazy var tools = FakeTools()

    private func brain(_ limits: ServerBrain.Limits = ServerBrain.Limits()) -> ServerBrain {
        ServerBrain(limits: limits) { [unowned self] server in
            let link = FakeBrainLink(server: server, index: links.count)
            link.serve = { [unowned self] link, message in serve(link, message) }
            links.append(link)
            if readyOnOpen { link.emit(#"{"ready":true,"model":"anthropic/claude-haiku-4-5"}"#) }
            return link
        }
    }

    private let context = BrainContext(sessionTitle: "Chatliste", status: "working", phase: "Build", todoDone: 2,
                                       todoTotal: 5, intent: "Editing ChatList",
                                       ask: [BrainQuestion(question: "Wohin?", options: ["Tab", "Menü"], recommended: 1)],
                                       lastAnswer: "Fertig.", sessions: ["Login-Fix (idle)"],
                                       progress: ["Ich baue jetzt die Liste."])

    private func respond(_ brain: ServerBrain, _ utterance: String = "Wie weit bist du?") async throws -> String {
        try await brain.respond(to: utterance, language: .de, context: context,
                                memory: [BrainTurn(user: "Hallo", hollr: "Hi.")], tools: tools)
    }

    private func eventually(_ what: String, _ condition: () -> Bool) async {
        for _ in 0..<400 where !condition() { try? await Task.sleep(for: .milliseconds(5)) }
        XCTAssertTrue(condition(), what)
    }

    // MARK: Wire

    func testRespondSendsCamelCaseRequestAfterReady() async throws {
        readyOnOpen = false
        serve = { link, message in
            if message["op"] as? String == "respond" { link.emit(#"{"id":\#(message["id"]!),"result":"Er baut gerade."}"#) }
        }
        let brain = brain()
        let opening = Task { try await brain.open("s1|w1:p1") }
        await eventually("connected") { links.count == 1 }
        let answer = Task { try await respond(brain) }
        try await Task.sleep(for: .milliseconds(50))
        XCTAssertTrue(links[0].sent.isEmpty, "nothing before ready")
        links[0].emit(#"{"ready":true,"model":"m"}"#)
        try await opening.value
        let said = try await answer.value
        XCTAssertEqual(said, "Er baut gerade.")
        XCTAssertEqual(links[0].server, "s1")

        let sent = links[0].sent[0]
        XCTAssertEqual(sent["op"] as? String, "respond")
        XCTAssertNotNil(sent["id"] as? Int)
        let req = try XCTUnwrap(sent["req"] as? [String: Any])
        XCTAssertEqual(req["utterance"] as? String, "Wie weit bist du?")
        XCTAssertEqual(req["lang"] as? String, "de")
        let ctx = try XCTUnwrap(req["context"] as? [String: Any])
        XCTAssertEqual(ctx["sessionTitle"] as? String, "Chatliste")
        XCTAssertEqual(ctx["todoDone"] as? Int, 2)
        XCTAssertEqual(ctx["todoTotal"] as? Int, 5)
        XCTAssertEqual(ctx["lastAnswer"] as? String, "Fertig.")
        XCTAssertEqual(ctx["sessions"] as? [String], ["Login-Fix (idle)"])
        XCTAssertEqual(ctx["progress"] as? [String], ["Ich baue jetzt die Liste."])
        let ask = try XCTUnwrap((ctx["ask"] as? [[String: Any]])?.first)
        XCTAssertEqual(ask["recommended"] as? Int, 1)
        XCTAssertEqual(ask["multi"] as? Bool, false)
        XCTAssertEqual(req["memory"] as? [[String: String]], [["user": "Hallo", "hollr": "Hi."]])
    }

    func testNarrateAndSummarize() async throws {
        serve = { link, message in
            let id = message["id"]!
            switch message["op"] as? String {
            case "narrate": link.emit(#"{"id":\#(id),"result":""}"#)
            case "summarize": link.emit(#"{"id":\#(id),"result":"Kurz gesagt: fertig."}"#)
            default: break
            }
        }
        let brain = brain()
        try await brain.open("s1|p")
        let narrated = await brain.narrate(BrainStep(phase: nil, intent: "liest"), language: .en)
        XCTAssertNil(narrated, "empty = the template")
        let summary = try await brain.summarize("Lange Antwort", length: .medium, language: .de)
        XCTAssertEqual(summary, "Kurz gesagt: fertig.")
        let narrate = links[0].sent[0]
        XCTAssertEqual(narrate["step"] as? [String: String], ["intent": "liest"])
        XCTAssertEqual(narrate["lang"] as? String, "en")
        let summarize = links[0].sent[1]
        XCTAssertEqual(summarize["answer"] as? String, "Lange Antwort")
        XCTAssertEqual(summarize["length"] as? String, "medium")
    }

    // MARK: Tools (SPEC §8.3)

    func testToolRoundTrip() async throws {
        serve = { link, message in
            switch message["op"] as? String {
            case "respond":
                let id = message["id"]!
                link.emit(#"{"ev":"tool","id":\#(id),"call":1,"name":"answer_question","args":{"picks":[{"question":0,"option":1},{"question":1,"text":"später"}]}}"#)
            case "toolResult" where message["call"] as? Int == 1:
                link.emit(#"{"ev":"tool","id":\#(link.lastRequest),"call":2,"name":"get_status","args":{}}"#)
            case "toolResult" where message["call"] as? Int == 2:
                link.emit(#"{"ev":"tool","id":\#(link.lastRequest),"call":3,"name":"switch_session","args":{"name":"Login"}}"#)
            case "toolResult":
                link.emit(#"{"id":\#(link.lastRequest),"result":"Erledigt."}"#)
            default: break
            }
        }
        tools.switchFails = true
        let brain = brain()
        try await brain.open("s1|p")
        let said = try await respond(brain, "Die zweite, Tests später")
        XCTAssertEqual(said, "Erledigt.")
        XCTAssertEqual(tools.picks, [BrainPick(question: 0, option: 1), BrainPick(question: 1, text: "später")])
        let results = links[0].sent.filter { $0["op"] as? String == "toolResult" }
        XCTAssertEqual(results.count, 3)
        XCTAssertEqual(results[0]["call"] as? Int, 1)
        XCTAssertEqual(results[0]["result"] as? String, "answered")
        XCTAssertEqual(results[1]["result"] as? String, "Status: arbeitet")
        XCTAssertNil(results[2]["result"])
        XCTAssertEqual(results[2]["error"] as? String, "Keine Sitzung heißt Login.")
    }

    func testEveryToolReachesTheConversation() async throws {
        let calls: [(String, String)] = [
            ("send_to_agent", #"{"text":"Bau die Liste"}"#), ("interrupt_agent", "{}"), ("read_answer", #"{"full":true}"#),
            ("new_chat", #"{"prompt":" "}"#), ("session_status", #"{"name":"Login"}"#), ("unknown", "{}"),
        ]
        for (name, args) in calls {
            let data = Data(args.utf8)
            let parsed = try JSONDecoder().decode(ServerBrain.ToolArgs.self, from: data)
            _ = try? await ServerBrain.run(name, parsed, on: tools)
        }
        XCTAssertEqual(tools.log, ["send Bau die Liste", "interrupt", "read full", "new nil", "status Login"])
    }

    // MARK: Time, cancel (SPEC §8.5)

    func testTimeoutCancelsOnTheServer() async throws {
        var limits = ServerBrain.Limits()
        limits.respond = .milliseconds(150)
        limits.narrate = .milliseconds(100)
        let brain = brain(limits)
        try await brain.open("s1|p")
        do {
            _ = try await respond(brain)
            XCTFail("no answer, no result")
        } catch {
            XCTAssertEqual(error as? BrainFailure, .timeout)
        }
        let narrated = await brain.narrate(BrainStep(phase: "Build", intent: nil), language: .de)
        XCTAssertNil(narrated)
        let cancels = links[0].sent.filter { $0["op"] as? String == "cancel" }.compactMap { $0["id"] as? Int }
        XCTAssertEqual(cancels, [1, 2])
    }

    func testToolTimeOnTheDeviceDoesNotCount() async throws {
        var limits = ServerBrain.Limits()
        limits.respond = .milliseconds(150)
        serve = { link, message in
            switch message["op"] as? String {
            case "respond":
                link.emit(#"{"ev":"tool","id":\#(message["id"]!),"call":1,"name":"new_chat","args":{"prompt":"Los"}}"#)
            case "toolResult":
                link.emit(#"{"id":\#(link.lastRequest),"result":"Neuer Chat ist offen."}"#)
            default: break
            }
        }
        tools.newChatTakes = .milliseconds(400)
        let brain = brain(limits)
        try await brain.open("s1|p")
        let said = try await respond(brain)
        XCTAssertEqual(said, "Neuer Chat ist offen.")
    }

    func testCancelSendsCancelAndIgnoresTheLateAnswer() async throws {
        let brain = brain()
        try await brain.open("s1|p")
        let answer = Task { try await respond(brain) }
        await eventually("sent") { links[0].sent.count == 1 }
        answer.cancel()
        do {
            _ = try await answer.value
            XCTFail("cancelled")
        } catch {
            XCTAssertTrue(error is CancellationError, "\(error)")
        }
        await eventually("cancel sent") { links[0].sent.count == 2 }
        XCTAssertEqual(links[0].sent[1]["op"] as? String, "cancel")
        XCTAssertEqual(links[0].sent[1]["id"] as? Int, links[0].sent[0]["id"] as? Int)
        links[0].emit(#"{"id":1,"result":"Zu spät."}"#)
        // a tool event for the cancelled call gets an error back instead of running
        links[0].emit(#"{"ev":"tool","id":1,"call":9,"name":"send_to_agent","args":{"text":"x"}}"#)
        await eventually("tool refused") { links[0].sent.count == 3 }
        XCTAssertEqual(links[0].sent[2]["error"] as? String, "cancelled")
        XCTAssertTrue(tools.log.isEmpty)
    }

    // MARK: Channel (SPEC §8.5)

    func testReconnectsOnceAndSendsAgain() async throws {
        serve = { link, message in
            guard message["op"] as? String == "respond" else { return }
            // the first channel drops under the call, the second answers
            if link.index == 0 { link.drop() } else { link.emit(#"{"id":\#(message["id"]!),"result":"Wieder da."}"#) }
        }
        let brain = brain()
        try await brain.open("s1|p")
        let said = try await respond(brain)
        XCTAssertEqual(said, "Wieder da.")
        XCTAssertEqual(links.count, 2)
        XCTAssertEqual((links[1].sent[0]["req"] as? [String: Any])?["utterance"] as? String, "Wie weit bist du?")
    }

    func testDroppingAgainWithoutSuccessGivesUp() async throws {
        serve = { link, message in
            if message["op"] as? String == "respond" { link.drop() }
        }
        let brain = brain()
        try await brain.open("s1|p")
        do {
            _ = try await respond(brain)
            XCTFail("both channels dropped")
        } catch {
            XCTAssertEqual(error as? BrainFailure, .dropped)
        }
        XCTAssertEqual(links.count, 2, "reconnected once, not again")
    }

    func testACallThatRanAToolIsNotSentAgain() async throws {
        serve = { link, message in
            switch message["op"] as? String {
            case "respond": link.emit(#"{"ev":"tool","id":\#(message["id"]!),"call":1,"name":"send_to_agent","args":{"text":"Bau"}}"#)
            case "toolResult": link.drop()
            default: break
            }
        }
        let brain = brain()
        try await brain.open("s1|p")
        do {
            _ = try await respond(brain)
            XCTFail("dropped after the tool")
        } catch {
            XCTAssertEqual(error as? BrainFailure, .dropped)
        }
        XCTAssertEqual(tools.log, ["send Bau"], "omp got it once")
        await eventually("reopened for the next call") { links.count == 2 }
    }

    func testSwitchToAnotherServerFinishesTheCallOnTheOldOne() async throws {
        var opened: Task<Void, Error>?
        tools.onSwitch = { [unowned self] in
            opened = Task { try await self.switchTarget!.open("s2|p") }
        }
        serve = { link, message in
            switch message["op"] as? String {
            case "respond":
                link.emit(#"{"ev":"tool","id":\#(message["id"]!),"call":1,"name":"switch_session","args":{"name":"Login"}}"#)
            case "toolResult":
                link.emit(#"{"id":\#(link.lastRequest),"result":"Gewechselt."}"#)
            default: break
            }
        }
        let brain = brain()
        switchTarget = brain
        try await brain.open("s1|p")
        let said = try await respond(brain)
        try await opened?.value
        XCTAssertEqual(said, "Gewechselt.")
        XCTAssertEqual(links.map(\.server), ["s1", "s2"])
        XCTAssertTrue(links[0].closed, "the old channel closes once its call is done")
        XCTAssertFalse(links[1].closed)
        _ = try await respond(brain)
        XCTAssertEqual(links[1].sent.filter { $0["op"] as? String == "respond" }.count, 1, "new calls go to the new server")

        try await brain.open("s2|other")
        XCTAssertEqual(links.count, 2, "same server, same channel")
    }

    private var switchTarget: ServerBrain?

    func testServerWithoutTheModel() async throws {
        readyOnOpen = false
        let brain = brain()
        let opening = Task { try await brain.open("old-\(UUID().uuidString)|p") }
        await eventually("connected") { links.count == 1 }
        links[0].emit(#"{"error":"not_allowed","hint":"hello | events"}"#)
        links[0].drop()
        do {
            try await opening.value
            XCTFail("not_allowed")
        } catch {
            XCTAssertEqual(error as? BrainUnavailable, BrainUnavailable(code: "not_allowed"))
        }
        XCTAssertTrue(ServerBrain.tooOld.contains(links[0].server))
    }

    func testNotLoggedInIsUnavailableButNotTooOld() async throws {
        readyOnOpen = false
        let brain = brain()
        let opening = Task { try await brain.open("s9|p") }
        await eventually("connected") { links.count == 1 }
        links[0].emit(#"{"error":"no_model","model":"anthropic/claude-haiku-4-5"}"#)
        do {
            try await opening.value
            XCTFail("no model")
        } catch {
            let missing = try XCTUnwrap(error as? BrainUnavailable)
            XCTAssertEqual(missing.model, "anthropic/claude-haiku-4-5")
            XCTAssertFalse(missing.tooOld)
        }
        XCTAssertFalse(ServerBrain.tooOld.contains("s9"))
    }

    func testCloseFailsTheOpenCallAndClosesTheChannel() async throws {
        let brain = brain()
        try await brain.open("s1|p")
        let answer = Task { try await respond(brain) }
        await eventually("sent") { links[0].sent.count == 1 }
        brain.close()
        do {
            _ = try await answer.value
            XCTFail("closed")
        } catch {
            XCTAssertTrue(error is CancellationError)
        }
        XCTAssertTrue(links[0].closed)
    }
}

// MARK: - Fakes

/// A `gate brain` channel: records what the device sends, `serve` answers like the server would.
private final class FakeBrainLink: BrainLink {
    let server: String
    let index: Int
    let lines: AsyncThrowingStream<Data, Error>
    private let input: AsyncThrowingStream<Data, Error>.Continuation
    var sent: [[String: Any]] = []
    var closed = false
    var serve: ((FakeBrainLink, [String: Any]) -> Void)?

    init(server: String, index: Int) {
        self.server = server
        self.index = index
        (lines, input) = AsyncThrowingStream<Data, Error>.makeStream()
    }

    /// id of the last respond/narrate/summarize sent
    var lastRequest: Int {
        sent.last { ["respond", "narrate", "summarize"].contains($0["op"] as? String ?? "") }?["id"] as? Int ?? 0
    }

    func send(_ line: Data) {
        let message = (try? JSONSerialization.jsonObject(with: line)) as? [String: Any] ?? [:]
        sent.append(message)
        serve?(self, message)
    }

    func emit(_ json: String) { input.yield(Data(json.utf8)) }
    func drop() { input.finish() }

    func close() {
        closed = true
        input.finish()
    }
}

@MainActor
private final class FakeTools: BrainTools {
    var log: [String] = []
    var picks: [BrainPick] = []
    var switchFails = false
    var newChatTakes: Duration = .zero
    var onSwitch: (() -> Void)?

    func sendToAgent(_ text: String) async throws { log.append("send \(text)") }
    func answerQuestion(_ picks: [BrainPick]) async throws { self.picks = picks }
    func interruptAgent() async throws { log.append("interrupt") }
    func status() async -> String { "Status: arbeitet" }

    func readAnswer(full: Bool) async -> String {
        log.append(full ? "read full" : "read short")
        return "Antwort"
    }

    func switchSession(_ name: String) async throws -> String {
        if switchFails { throw ConversationError("Keine Sitzung heißt \(name).") }
        onSwitch?()
        return "Gewechselt zu \(name)."
    }

    func newChat(prompt: String?) async throws -> String {
        log.append("new \(prompt ?? "nil")")
        try await Task.sleep(for: newChatTakes)
        return "Neuer Chat ist offen."
    }

    func sessionStatus(_ name: String) async -> String {
        log.append("status \(name)")
        return "läuft"
    }
}
