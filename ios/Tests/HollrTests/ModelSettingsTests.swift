import XCTest
@testable import Hollr

final class ModelSettingsTests: XCTestCase {
    private let stored = #"{"models":{"grill":{"model":"anthropic/claude-opus-5-5","level":"high"},"autoGrill":{"model":null,"level":null},"ticket":{"model":null,"level":"low"},"sandcastleSession":{"model":null,"level":null},"sandcastleAgents":{"model":null,"level":null}},"advisor":"openai/gpt-5","updatedAt":"2026-12-08T10:00:00.000Z"}"#

    private func json(_ body: [String: Any]) throws -> String {
        let data = try JSONSerialization.data(withJSONObject: body, options: [.sortedKeys, .withoutEscapingSlashes])
        return String(decoding: data, as: UTF8.self)
    }

    func testReplyDecodesWithOmp() throws {
        let text = #"{"settings":\#(stored),"omp":{"kind":"omp","models":[{"id":"anthropic/claude-opus-5-5","name":"Claude Opus 5.5","group":"anthropic"}],"levels":["auto","off","high"],"levelName":"Thinking","canSwitch":true,"fast":"anthropic/claude-haiku-5"}}"#
        let reply = try JSONDecoder().decode(HollrClient.SettingsReply.self, from: Data(text.utf8))
        XCTAssertEqual(reply.settings.choice(.grill), .init(model: "anthropic/claude-opus-5-5", level: "high"))
        XCTAssertEqual(reply.settings.choice(.ticket), .init(model: nil, level: "low"))
        XCTAssertEqual(reply.settings.choice(.sandcastleAgents), .init())
        XCTAssertEqual(reply.settings.advisor, "openai/gpt-5")
        XCTAssertEqual(reply.omp?.models.map(\.name), ["Claude Opus 5.5"])
        XCTAssertEqual(reply.omp?.levels, ["auto", "off", "high"])
    }

    func testReplyDecodesWithoutOmp() throws {
        let text = #"{"settings":{"models":{"grill":{"model":null,"level":null}},"advisor":null,"updatedAt":null}}"#
        let reply = try JSONDecoder().decode(HollrClient.SettingsReply.self, from: Data(text.utf8))
        XCTAssertNil(reply.omp)
        XCTAssertNil(reply.settings.advisor)
        XCTAssertNil(reply.settings.updatedAt)
        // a role the machine did not name reads as not set
        XCTAssertEqual(reply.settings.choice(.autoGrill), .init())
    }

    func testPatchReplacesOneRoleWhole() throws {
        let patch = HollrClient.settingsPatch(.ticket, .init(model: "anthropic/claude-opus-5-5", level: nil))
        XCTAssertEqual(try json(patch), #"{"models":{"ticket":{"level":null,"model":"anthropic/claude-opus-5-5"}},"op":"set"}"#)
    }

    func testClearingARoleSendsNulls() throws {
        XCTAssertEqual(try json(HollrClient.settingsPatch(.grill, .init())),
                       #"{"models":{"grill":{"level":null,"model":null}},"op":"set"}"#)
    }

    func testBuildAgentsLoseTheLevelWithTheModel() throws {
        XCTAssertEqual(try json(HollrClient.settingsPatch(.sandcastleAgents, .init(model: nil, level: "high"))),
                       #"{"models":{"sandcastleAgents":{"level":null,"model":null}},"op":"set"}"#)
        // every other role keeps a level without a model
        XCTAssertEqual(try json(HollrClient.settingsPatch(.sandcastleSession, .init(model: nil, level: "high"))),
                       #"{"models":{"sandcastleSession":{"level":"high","model":null}},"op":"set"}"#)
    }

    func testAdvisorPatchAndForm() throws {
        XCTAssertEqual(try json(HollrClient.advisorPatch(nil)), #"{"advisor":null,"op":"set"}"#)
        XCTAssertEqual(try json(HollrClient.advisorPatch("openai/gpt-5")), #"{"advisor":"openai/gpt-5","op":"set"}"#)
        XCTAssertTrue(AdvisorModel.isValid("anthropic/claude-opus-5-5:high"))
        XCTAssertFalse(AdvisorModel.isValid("claude opus"))
        XCTAssertFalse(AdvisorModel.isValid("modèle"))
        XCTAssertFalse(AdvisorModel.isValid(String(repeating: "a", count: 61)))
    }

    func testStoredModelOmpNoLongerListsIsMarked() throws {
        func list(_ models: String) throws -> ModelList {
            let text = #"{"kind":"omp","models":\#(models),"levels":[],"levelName":"Thinking","canSwitch":true}"#
            return try JSONDecoder().decode(ModelList.self, from: Data(text.utf8))
        }
        let omp = try list(#"[{"id":"anthropic/claude-opus-5-5","name":"Claude Opus 5.5","group":"anthropic"}]"#)
        XCTAssertEqual(omp.stored("anthropic/claude-opus-5-5").name, "Claude Opus 5.5")
        XCTAssertFalse(omp.stored("anthropic/claude-opus-5-5").unavailable)
        XCTAssertEqual(omp.stored("anthropic/claude-sonnet-4").name, "anthropic/claude-sonnet-4")
        XCTAssertTrue(omp.stored("anthropic/claude-sonnet-4").unavailable)
        // omp did not answer: the stored value stays readable and nothing is claimed about it
        let empty = try list("[]")
        XCTAssertEqual(empty.stored("anthropic/claude-sonnet-4").name, "anthropic/claude-sonnet-4")
        XCTAssertFalse(empty.stored("anthropic/claude-sonnet-4").unavailable)
    }
}
