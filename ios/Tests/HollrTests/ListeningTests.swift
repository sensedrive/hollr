import Foundation
import XCTest
@testable import Hollr

/// Listening of the local voice conversation: the turn-end rule against the shared fixtures (docs/live-local), the
/// speaker's ducking and timeline, and the Listener's timing fed with synthetic microphone frames in real time.
final class TurnEndTests: XCTestCase {
    private struct Fixture: Decodable {
        struct Case: Decodable {
            let lang: String
            let text: String
            let expect: String
        }
        let continuation: [String: [String]]
        let cases: [Case]
    }

    private func fixture() throws -> Fixture {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "turn-end", withExtension: "json", subdirectory: "fixtures"))
        return try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url))
    }

    func testCasesFromFixture() throws {
        let fixture = try fixture()
        XCTAssertFalse(fixture.cases.isEmpty)
        for c in fixture.cases {
            let language = try XCTUnwrap(VoiceLanguage(rawValue: c.lang))
            let expected: TurnEnd = switch c.expect {
            case "empty": .empty
            case "complete": .complete
            default: .uncertain
            }
            XCTAssertEqual(TurnEnd.classify(c.text, language: language), expected, "\(c.lang): \(c.text)")
        }
    }

    func testContinuationWordsMatchFixture() throws {
        let fixture = try fixture()
        for language in VoiceLanguage.allCases {
            XCTAssertEqual(TurnEnd.continuation[language], Set(fixture.continuation[language.rawValue] ?? []), language.rawValue)
        }
    }

    func testLanguageByStopwords() {
        XCTAssertEqual(VoiceLanguage.detect("Run the tests and tell me what is broken", fallback: .de), .en)
        XCTAssertEqual(VoiceLanguage.detect("Bau die Chatliste noch mit Archiv", fallback: .en), .de)
        // only names and code: the fallback (the language of the last utterance)
        XCTAssertEqual(VoiceLanguage.detect("TENDR 725", fallback: .en), .en)
        XCTAssertEqual(VoiceLanguage.detect("Deploy den Branch auf Staging", fallback: .en), .de)
    }
}

final class ConversationPlaybackTests: XCTestCase {
    private func render(_ state: inout Playback, frames: Int, block: Int = 240) -> [Float] {
        var out: [Float] = []
        var buffer = [Float](repeating: 0, count: block)
        var left = frames
        while left > 0 {
            let n = min(block, left)
            buffer.withUnsafeMutableBufferPointer { state.render($0.baseAddress!, n, now: mach_absolute_time()) }
            out += buffer.prefix(n)
            left -= n
        }
        return out
    }

    /// SPEC §2 duckDeadlineMs: the gain is at duckGainDb 10 ms after setDucked (plus the output buffer on a device).
    func testDuckRampsToMinus18dBWithin10ms() {
        var state = Playback()
        state.enqueue([Float](repeating: 0.5, count: 24_000), tag: UUID())
        _ = render(&state, frames: 480)
        state.setTarget(Playback.duckGain, at: mach_absolute_time())
        let out = render(&state, frames: 480)
        let reached = out.firstIndex { abs($0 - 0.5 * Playback.duckGain) < 1e-4 }
        let ms = Double(reached ?? .max) / ConversationAudio.playRate * 1000
        print("duck ramp: \(ms) ms to \(20 * log10(Playback.duckGain)) dB")
        XCTAssertLessThanOrEqual(ms, 10.1)
        XCTAssertEqual(20 * log10(Playback.duckGain), -18, accuracy: 0.01)
    }

    func testPlayedSamplesFollowTheTimelineAndLatency() {
        var state = Playback()
        state.latency = 480
        let first = UUID(), second = UUID()
        state.enqueue([Float](repeating: 0.1, count: 1000), tag: first)
        state.enqueue([Float](repeating: 0.1, count: 1000), tag: second)
        _ = render(&state, frames: 1200)
        // rendered 1200, heard 720: all of it from the first tag
        XCTAssertEqual(state.played(first), 720)
        XCTAssertEqual(state.played(second), 0)
        _ = render(&state, frames: 2000)
        XCTAssertEqual(state.played(first), 1000)
        XCTAssertEqual(state.played(second), 1000)
    }

    func testFlushIsSilentAtOnceAndCountsOnlyWhatPlayed() {
        var state = Playback()
        let tag = UUID()
        state.enqueue([Float](repeating: 0.3, count: 24_000), tag: tag)
        _ = render(&state, frames: 2400)
        state.flush()
        XCTAssertFalse(state.isPlaying)
        XCTAssertTrue(render(&state, frames: 240).allSatisfy { $0 == 0 })
        XCTAssertEqual(state.played(tag), 2400)
    }

    /// Phonon streams slower than real time at times: gaps between chunks don't count as played.
    func testGapsBetweenChunksOfOneTag() {
        var state = Playback()
        let tag = UUID()
        state.enqueue([Float](repeating: 0.2, count: 500), tag: tag)
        _ = render(&state, frames: 1000)
        state.enqueue([Float](repeating: 0.2, count: 500), tag: tag)
        _ = render(&state, frames: 1000)
        XCTAssertEqual(state.played(tag), 1000)
    }
}

final class VoiceActivityTests: XCTestCase {
    /// SPEC §7.1: the onset is reported on the second loud frame – 40 ms of audio after the voice starts.
    func testOnsetAfterTwoFramesOverTheRoomsFloor() {
        var vad = VoiceActivity()
        for _ in 0..<100 { _ = vad.push(0.002, playing: false) }
        XCTAssertNil(vad.push(0.06, playing: false).change)
        XCTAssertEqual(vad.push(0.06, playing: false).change, .onset)
        // pauses between words don't end it, 240 ms do
        for _ in 0..<11 { XCTAssertNil(vad.push(0.002, playing: false).change) }
        XCTAssertEqual(vad.push(0.002, playing: false).change, .offset)
    }

    func testOneClickIsNotSpeech() {
        var vad = VoiceActivity()
        for _ in 0..<100 { _ = vad.push(0.002, playing: false) }
        XCTAssertNil(vad.push(0.3, playing: false).change)
        XCTAssertNil(vad.push(0.002, playing: false).change)
        XCTAssertFalse(vad.voiced)
    }

    /// Residual echo of Hollr's own voice (a bit over the floor) doesn't barge in while it speaks; the user does.
    func testWhilePlayingTheBarIsHigher() {
        var vad = VoiceActivity()
        for _ in 0..<100 { _ = vad.push(0.004, playing: false) }
        let echo = vad.threshold * 1.5
        for _ in 0..<5 { XCTAssertNil(vad.push(echo, playing: true).change) }
        _ = vad.push(0.1, playing: true)
        XCTAssertEqual(vad.push(0.1, playing: true).change, .onset)
    }
}

/// The Listener with a stand-in recognizer, fed 20 ms frames in real time on its own thread (like the microphone).
/// Measures onset → speechStarted and silence → turnEnded; the recognizer takes 150 ms like Parakeet on a phone.
@MainActor
final class ListenerTimingTests: XCTestCase {
    private struct Recognizer: UtteranceRecognizer {
        let text: String
        func prepare() async throws {}
        func release() async {}
        func transcribe(_ samples: [Float], language: VoiceLanguage?) async throws -> (text: String, language: VoiceLanguage?) {
            try await Task.sleep(for: .milliseconds(150))
            let loud = samples.contains { abs($0) > 0.05 }
            return (loud ? text : "", nil)
        }
    }

    /// when the feeding thread handed over the first and the last speech frame
    private final class Marks: @unchecked Sendable {
        var speechFrom = Date.distantPast
        var speechTo = Date.distantPast
    }

    private struct Timed {
        let at: Date
        let event: ListenEvent
    }

    private final class Collected {
        var events: [Timed] = []
    }

    /// `noise` s, `speech` s of a 180 Hz voice, `silence` s of noise – in real time
    private func feed(_ listener: Listener, noise: Double, speech: Double, silence: Double) async -> Marks {
        let marks = Marks()
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            let thread = Thread {
                let frame = ConversationAudio.frameSamples
                let speechFrames = (Int(noise * 50), Int((noise + speech) * 50))
                let total = Int((noise + speech + silence) * 50)
                let start = Date()
                for n in 0..<total {
                    var samples = (0..<frame).map { _ in Float.random(in: -0.004...0.004) }
                    let isSpeech = n >= speechFrames.0 && n < speechFrames.1
                    if isSpeech {
                        for i in 0..<frame { samples[i] += 0.12 * sinf(2 * .pi * 180 * Float(n * frame + i) / 16_000) }
                    }
                    listener.ingest(samples)
                    if n == speechFrames.0 { marks.speechFrom = Date() }
                    if n == speechFrames.1 - 1 { marks.speechTo = Date() }
                    let next = start.addingTimeInterval(Double(n + 1) * 0.02)
                    Thread.sleep(forTimeInterval: max(0, next.timeIntervalSinceNow))
                }
                done.resume()
            }
            thread.qualityOfService = .userInteractive
            thread.start()
        }
        return marks
    }

    private func run(text: String, silence: Double) async -> (Marks, [Timed]) {
        let listener = Listener(recognizer: Recognizer(text: text))
        listener.begin(language: nil)
        let collected = Collected()
        let collecting = Task { @MainActor in
            for await event in listener.events {
                if case .levels = event { continue }
                collected.events.append(Timed(at: Date(), event: event))
            }
        }
        let marks = await feed(listener, noise: 1, speech: 1.5, silence: silence)
        try? await Task.sleep(for: .milliseconds(300))
        collecting.cancel()
        await listener.stop()
        return (marks, collected.events)
    }

    private func ms(_ from: Date, _ to: Date) -> Double { to.timeIntervalSince(from) * 1000 }

    func testCompleteSentenceEndsAfterTurnSilence() async throws {
        let (marks, events) = await run(text: "Bau die Chatliste noch mit Archiv.", silence: 1.5)
        let started = try XCTUnwrap(events.first { if case .speechStarted = $0.event { true } else { false } })
        let confirmed = try XCTUnwrap(events.first { if case .wordsConfirmed = $0.event { true } else { false } })
        let ends = events.filter { if case .turnEnded = $0.event { true } else { false } }
        XCTAssertEqual(ends.count, 1)
        let end = try XCTUnwrap(ends.first)
        guard case .turnEnded(let text, let language, let certain) = end.event else { return XCTFail() }
        XCTAssertEqual(text, "Bau die Chatliste noch mit Archiv.")
        XCTAssertEqual(language, .de)
        XCTAssertTrue(certain)
        let onset = ms(marks.speechFrom, started.at)
        let confirm = ms(marks.speechFrom, confirmed.at)
        let turn = ms(marks.speechTo, end.at)
        print("listener timing: onset→speechStarted \(Int(onset)) ms, onset→wordsConfirmed \(Int(confirm)) ms, silence→turnEnded \(Int(turn)) ms")
        XCTAssertLessThanOrEqual(onset, 100)
        XCTAssertGreaterThanOrEqual(confirm, Double(ListenCore.bargeConfirmMs))
        XCTAssertGreaterThanOrEqual(turn, Double(ListenCore.turnSilenceMs) - 20)
        XCTAssertLessThanOrEqual(turn, Double(ListenCore.turnSilenceMs) + 120)
    }

    func testOpenSentenceIsUncertainThenCertainAtMaxSilence() async throws {
        let (marks, events) = await run(text: "Bau die Chatliste und", silence: 2.6)
        let ends: [(Date, Bool)] = events.compactMap {
            if case .turnEnded(_, _, let certain) = $0.event { return ($0.at, certain) } else { return nil }
        }
        XCTAssertEqual(ends.map(\.1), [false, true])
        guard ends.count == 2 else { return }
        let uncertain = ms(marks.speechTo, ends[0].0), certain = ms(marks.speechTo, ends[1].0)
        print("listener timing: silence→uncertain end \(Int(uncertain)) ms, silence→certain end \(Int(certain)) ms")
        XCTAssertLessThanOrEqual(uncertain, Double(ListenCore.turnSilenceMs) + 120)
        XCTAssertGreaterThanOrEqual(certain, Double(ListenCore.turnMaxSilenceMs) - 20)
        XCTAssertLessThanOrEqual(certain, Double(ListenCore.turnMaxSilenceMs) + 120)
    }

    func testMutedDropsEverything() async {
        let listener = Listener(recognizer: Recognizer(text: "Hallo"))
        listener.begin(language: nil)
        listener.setMuted(true)
        let collected = Collected()
        let collecting = Task { @MainActor in
            for await event in listener.events { collected.events.append(Timed(at: Date(), event: event)) }
        }
        _ = await feed(listener, noise: 0.3, speech: 0.6, silence: 0.8)
        try? await Task.sleep(for: .milliseconds(200))
        collecting.cancel()
        XCTAssertTrue(collected.events.isEmpty)
    }
}
