import XCTest
@testable import Hollr

/// Keeps what it gets and plays nothing; `played` says what the speaker would have played.
private final class RecordingSink: VoiceAudioSink {
    var chunks: [(tag: UUID, pcm: Data)] = []
    var flushed = 0
    var played: [UUID: Int] = [:]

    func enqueue(_ pcm: Data, tag: UUID) { chunks.append((tag, pcm)) }
    func flush() { flushed += 1 }
    func setDucked(_ ducked: Bool) {}
    func playedSamples(tag: UUID) -> Int { played[tag] ?? 0 }

    func samples(_ tag: UUID) -> Int { chunks.filter { $0.tag == tag }.reduce(0) { $0 + $1.pcm.count / 2 } }
}

@MainActor
final class SpeechOutTests: XCTestCase {
    private var events: [SpeechEvent] = []
    /// the simulator's first look at its voices takes up to half a minute: once, before the timed tests
    private static var warm = false

    override func setUp() async throws {
        if !Self.warm {
            _ = try await makeOutput(RecordingSink()).render("Hallo.", language: .de)
            Self.warm = true
        }
        events = []
    }

    /// No Phonon model in its folder: the system voice speaks.
    private func makeOutput(_ sink: RecordingSink) -> SpeechOut {
        let out = SpeechOut(sink: sink, models: PhononModels(base: FileManager.default.temporaryDirectory
            .appendingPathComponent("no-phonon-\(UUID().uuidString)", isDirectory: true)))
        Task { for await event in out.events { events.append(event) } }
        return out
    }

    private func wait(_ what: String, timeout: TimeInterval = 20, until done: () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(timeout)
        while !done() {
            guard Date() < deadline else { return XCTFail("timed out: \(what)") }
            try await Task.sleep(for: .milliseconds(20))
        }
    }

    /// until the sink got all of `id` (no more audio for a while)
    private func waitForAudio(_ sink: RecordingSink, _ id: UUID) async throws {
        try await wait("audio") { sink.samples(id) > 0 }
        var last = -1
        while sink.samples(id) != last {
            last = sink.samples(id)
            try await Task.sleep(for: .milliseconds(400))
        }
    }

    func testRendersTheSystemVoiceAs24kMonoPCM() async throws {
        let out = makeOutput(RecordingSink())
        let pcm = try await out.render("Alles klar, ich schaue mir das gleich an.", language: .de)
        XCTAssertEqual(pcm.count % 2, 0)
        let seconds = Double(pcm.count / 2) / 24_000
        XCTAssert(seconds > 1 && seconds < 8, "\(seconds) s for one short sentence at 24 kHz")
        let peak = pcm.withUnsafeBytes { raw in raw.bindMemory(to: Int16.self).map { abs(Int($0)) }.max() ?? 0 }
        XCTAssertGreaterThan(peak, 1000, "not silent")
        let english = try await out.render("Got it.", language: .en)
        XCTAssertGreaterThan(english.count, 24_000 / 4 * 2)
    }

    func testStopReturnsWhatWasHeard() async throws {
        let sink = RecordingSink()
        let out = makeOutput(sink)
        let id = UUID()
        let text = "Das ist ein Satz, den niemand zu Ende hört, weil jemand dazwischen spricht."
        out.speak(text, language: .de, id: id)
        try await waitForAudio(sink, id)
        sink.played[id] = sink.samples(id) / 2
        try await wait("started") { events.contains { if case .started(id) = $0 { true } else { false } } }

        let progress = try XCTUnwrap(out.stop())
        XCTAssertEqual(progress.id, id)
        XCTAssertEqual(progress.totalChars, text.count)
        XCTAssert((text.count / 2 - 3...text.count / 2 + 3).contains(progress.spokenChars), "\(progress.spokenChars) of \(text.count)")
        XCTAssertEqual(sink.flushed, 1)
        try await wait("interrupted") { events.contains { if case .interrupted(progress) = $0 { true } else { false } } }
        XCTAssertNil(out.stop(), "nothing left to stop")
    }

    func testFinishesOnceTheSinkPlayedEverything() async throws {
        let sink = RecordingSink()
        let out = makeOutput(sink)
        let id = UUID()
        out.speak("Fertig.", language: .de, id: id)
        try await waitForAudio(sink, id)
        XCTAssertFalse(events.contains { if case .finished = $0 { true } else { false } })
        sink.played[id] = sink.samples(id)
        try await wait("finished") { events.contains { if case .finished(id) = $0 { true } else { false } } }
        XCTAssertNil(out.stop())
    }

    func testPreRenderedAudioWaitsForTheSentenceBeforeIt() async throws {
        let sink = RecordingSink()
        let out = makeOutput(sink)
        let (sentence, filler) = (UUID(), UUID())
        out.speak("Erst dieser ganze Satz, dann der Füllsatz.", language: .de, id: sentence)
        out.play(Data(count: 4_800), id: filler)
        try await wait("filler") { sink.samples(filler) > 0 }
        let tags = sink.chunks.map(\.tag)
        XCTAssertEqual(tags.last, filler)
        XCTAssertEqual(tags.filter { $0 == sentence }.count, tags.count - 1, "the whole sentence first")
    }

    /// Phonon itself (PhononCore.xcframework) where the Mac running the simulator has the desktop app's model.
    func testPhononSpeaksWithTheDesktopModel() async throws {
        let home = ProcessInfo.processInfo.environment["SIMULATOR_HOST_HOME"] ?? "/nonexistent"
        let speech = URL(fileURLWithPath: home).appendingPathComponent("Library/Application Support/app.hollr.desktop/speech", isDirectory: true)
        let models = PhononModels(base: speech)
        guard let folder = models.folder(for: .de) else { throw XCTSkip("no Phonon model of the desktop app on this Mac") }

        var start = Date()
        let engine = try await PhononEngine.load(folder: folder)
        let loaded = Date().timeIntervalSince(start)
        let voice = try XCTUnwrap(engine.defaultVoice(.de))
        start = Date()
        let first = FirstChunk()
        let complete = try await engine.synthesize("Alles klar, ich schaue mir das gleich an.", voice: voice, speed: 1, stop: PhononEngine.Stop()) { pcm in
            first.mark(Date().timeIntervalSince(start), samples: pcm.count / 2)
        }
        XCTAssertTrue(complete)
        let seconds = Double(first.samples) / 24_000
        print(String(format: "phonon on the simulator: load %.0f ms, first chunk %.0f ms, %.2f s of audio in %.0f ms (voice %@)",
                     loaded * 1000, (first.after ?? 0) * 1000, seconds, Date().timeIntervalSince(start) * 1000, voice))
        XCTAssert(seconds > 1 && seconds < 8, "\(seconds) s")

        // through SpeechOut: Phonon speaks, stop says how much was heard
        let sink = RecordingSink()
        let out = SpeechOut(sink: sink, models: models)
        let id = UUID()
        let text = "Das ist ein längerer Satz, damit beim Anhalten noch etwas übrig ist."
        out.speak(text, language: .de, id: id)
        try await wait("half a second of phonon audio") { sink.samples(id) > 12_000 }
        sink.played[id] = sink.samples(id)
        let progress = try XCTUnwrap(out.stop())
        XCTAssertEqual(progress.id, id)
        XCTAssert(progress.spokenChars > 0 && progress.spokenChars <= text.count, "\(progress.spokenChars)")
    }

    func testPlayedSamplesMapToCharacters() {
        XCTAssertEqual(SpeechOut.spokenChars(played: 0, of: 48_000, chars: 40), 0)
        XCTAssertEqual(SpeechOut.spokenChars(played: 24_000, of: 48_000, chars: 40), 20)
        XCTAssertEqual(SpeechOut.spokenChars(played: 60_000, of: 48_000, chars: 40), 40)
        XCTAssertEqual(SpeechOut.spokenChars(played: 100, of: 0, chars: 40), 0)
    }
}

/// When the first chunk came, and how much came in all (filled on the engine's queue).
private final class FirstChunk: @unchecked Sendable {
    private let lock = NSLock()
    private var first: TimeInterval?
    private var count = 0
    var after: TimeInterval? { lock.withLock { first } }
    var samples: Int { lock.withLock { count } }
    func mark(_ elapsed: TimeInterval, samples: Int) {
        lock.withLock {
            if first == nil { first = elapsed }
            count += samples
        }
    }
}