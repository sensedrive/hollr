import AVFoundation
import Foundation
import UIKit

/// Speech output of the voice conversation (SPEC §10.1, package A): Phonon when the model for the language is on the
/// device, otherwise the system voice (AVSpeechSynthesizer rendered to PCM, not played by it). Everything goes into
/// the listening engine's sink as 24 kHz mono s16 – the sink is the microphone's echo reference.
///
/// Utterances play in the order they were asked for: audio of a later one waits here until the earlier ones are
/// completely in the sink, so a pre-rendered filler can't slip into the middle of a sentence still being generated.
@MainActor
final class SpeechOut: SpeechOutput {
    let events: AsyncStream<SpeechEvent>
    /// speaking rate, 1 = normal (Phonon and the system voice)
    var speed: Float = 1
    /// Phonon voice per language; none = the catalog's first voice of that language
    var voices: [VoiceLanguage: String] = [:]

    private let sink: VoiceAudioSink
    private let models: PhononModels
    private let emit: AsyncStream<SpeechEvent>.Continuation
    private var engine: PhononEngine?
    private var loading: (folder: URL, task: Task<PhononEngine?, Never>)?
    /// models that failed to load: the system voice speaks until the next `prepare`
    private var failed: Set<URL> = []
    /// after a memory warning the system voice takes over until the next `prepare` (SPEC §13)
    private var unloaded = false
    /// what is in the sink or still being generated, in playing order
    private var queue: [Utterance] = []
    private var watch: Task<Void, Never>?
    /// set once in init, removed in deinit
    nonisolated(unsafe) private var memoryWarning: NSObjectProtocol?

    /// German and English speech run at roughly 14 characters per second: the length of an utterance still being
    /// generated, for the share the listener heard (SpokenProgress)
    private static let charsPerSecond = 14.0
    private static let rate = 24_000.0

    private final class Utterance {
        let id: UUID
        let chars: Int
        /// samples the whole utterance will roughly have, while it is still being generated
        let estimate: Int
        /// in the sink
        var enqueued = 0
        /// generated, waiting for the utterances before it
        var pending: [Data] = []
        /// all of it is generated
        var generated = false
        var started = false
        var cancel: () -> Void = {}

        init(id: UUID, chars: Int, estimate: Int) {
            self.id = id
            self.chars = chars
            self.estimate = estimate
        }
    }

    init(sink: VoiceAudioSink, models: PhononModels = .shared) {
        self.sink = sink
        self.models = models
        (events, emit) = AsyncStream.makeStream(of: SpeechEvent.self)
        memoryWarning = NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification,
                                                               object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.unload() }
        }
    }

    deinit {
        if let memoryWarning { NotificationCenter.default.removeObserver(memoryWarning) }
        emit.finish()
    }

    func prepare(language: VoiceLanguage) async {
        unloaded = false
        failed = []
        if await phonon(for: language) == nil { _ = SystemVoice.voice(language) }
    }

    func fetchNeuralVoice(for language: VoiceLanguage) -> Task<Bool, Never>? {
        guard models.folder(for: language) == nil else { return nil }
        let id = PhononModels.recommended
        models.download(id)
        return Task { [models] in await models.finished(id) }
    }

    func render(_ text: String, language: VoiceLanguage) async throws -> Data {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return Data() }
        if let engine = await phonon(for: language) {
            let pcm = PCMCollector()
            _ = try await engine.synthesize(text, voice: voice(language, engine), speed: speed, stop: PhononEngine.Stop()) { pcm.append($0) }
            return pcm.data
        }
        let speed = speed
        return try await withCheckedThrowingContinuation { continuation in
            var pcm = Data()
            SystemVoice().speak(text, language: language, speed: speed) { pcm.append($0) } end: { error in
                if let error {
                    continuation.resume(throwing: error)
                } else if pcm.isEmpty {
                    continuation.resume(throwing: SystemVoice.Failure.silent)
                } else {
                    continuation.resume(returning: pcm)
                }
            }
        }
    }

    func speak(_ text: String, language: VoiceLanguage, id: UUID) {
        let estimate = Int(Double(text.count) / Self.charsPerSecond / Double(max(speed, 0.1)) * Self.rate)
        let utterance = Utterance(id: id, chars: text.count, estimate: estimate)
        queue.append(utterance)
        watchPlayback()
        let task = Task { await generate(utterance, text: text, language: language) }
        utterance.cancel = { task.cancel() }
    }

    func play(_ pcm: Data, id: UUID) {
        // the text isn't known here: progress of a pre-rendered sentence is 0 of 0 characters
        let utterance = Utterance(id: id, chars: 0, estimate: 0)
        utterance.pending = [pcm]
        utterance.generated = true
        queue.append(utterance)
        pump()
        watchPlayback()
    }

    func stop() -> SpokenProgress? {
        guard let current = queue.first else { return nil }
        // before the flush: what the speaker played of it
        let heard = progress(of: current)
        sink.flush()
        watch?.cancel()
        watch = nil
        let stopped = queue
        queue = []
        for utterance in stopped {
            utterance.cancel()
            emit.yield(.interrupted(utterance === current ? heard : SpokenProgress(id: utterance.id, spokenChars: 0, totalChars: utterance.chars)))
        }
        return heard
    }

    // MARK: Generating

    private func generate(_ utterance: Utterance, text: String, language: VoiceLanguage) async {
        if let engine = await phonon(for: language) {
            guard isQueued(utterance) else { return }
            let stop = PhononEngine.Stop()
            utterance.cancel = stop.stop
            do {
                _ = try await engine.synthesize(text, voice: voice(language, engine), speed: speed, stop: stop) { [weak self] data in
                    // in order, behind the chunks before it (the engine's queue → main)
                    DispatchQueue.main.async { MainActor.assumeIsolated { self?.receive(data, for: utterance) } }
                }
                // queued behind the last chunk's hop to main
                DispatchQueue.main.async { MainActor.assumeIsolated { [weak self] in self?.generated(utterance, error: nil) } }
            } catch {
                generated(utterance, error: error)
            }
            return
        }
        guard isQueued(utterance) else { return }
        let voice = SystemVoice()
        utterance.cancel = voice.stop
        voice.speak(text, language: language, speed: speed) { [weak self] data in
            self?.receive(data, for: utterance)
        } end: { [weak self] error in
            self?.generated(utterance, error: error)
        }
    }

    private func isQueued(_ utterance: Utterance) -> Bool { queue.contains { $0 === utterance } }

    private func receive(_ pcm: Data, for utterance: Utterance) {
        guard isQueued(utterance) else { return }
        utterance.pending.append(pcm)
        pump()
    }

    private func generated(_ utterance: Utterance, error: Error?) {
        guard isQueued(utterance) else { return }
        if let error {
            queue.removeAll { $0 === utterance }
            emit.yield(.failed(utterance.id, error.localizedDescription))
            pump()
            return
        }
        utterance.generated = true
        pump()
    }

    /// Hands generated audio to the sink, in order: an utterance's audio goes in once all before it are in completely.
    private func pump() {
        for utterance in queue {
            for pcm in utterance.pending {
                sink.enqueue(pcm, tag: utterance.id)
                utterance.enqueued += pcm.count / 2
            }
            utterance.pending = []
            if !utterance.generated { break }
        }
    }

    // MARK: Playback

    private func watchPlayback() {
        guard watch == nil else { return }
        watch = Task { [weak self] in
            while !Task.isCancelled, self?.checkPlayback() == true {
                try? await Task.sleep(for: .milliseconds(30))
            }
        }
    }

    /// started / finished from what the sink played; false once nothing is left to watch.
    private func checkPlayback() -> Bool {
        for utterance in queue {
            let played = sink.playedSamples(tag: utterance.id)
            if !utterance.started && (played > 0 || (utterance.generated && utterance.enqueued == 0)) {
                utterance.started = true
                emit.yield(.started(utterance.id))
            }
            if utterance.started && utterance.generated && utterance.pending.isEmpty && played >= utterance.enqueued {
                queue.removeAll { $0 === utterance }
                emit.yield(.finished(utterance.id))
            }
        }
        if queue.isEmpty { watch = nil }
        return !queue.isEmpty
    }

    private func progress(of utterance: Utterance) -> SpokenProgress {
        let played = sink.playedSamples(tag: utterance.id)
        let total = utterance.generated ? utterance.enqueued + utterance.pending.reduce(0) { $0 + $1.count / 2 }
            : max(utterance.enqueued, utterance.estimate)
        return SpokenProgress(id: utterance.id, spokenChars: Self.spokenChars(played: played, of: total, chars: utterance.chars),
                              totalChars: utterance.chars)
    }

    /// Played samples → characters, proportionally.
    nonisolated static func spokenChars(played: Int, of total: Int, chars: Int) -> Int {
        guard total > 0 else { return 0 }
        return min(chars, Int((Double(played) / Double(total) * Double(chars)).rounded()))
    }

    // MARK: Phonon

    /// The loaded engine for `language`, loading it when its model is downloaded; nil = the system voice speaks.
    private func phonon(for language: VoiceLanguage) async -> PhononEngine? {
        guard !unloaded, let folder = models.folder(for: language), !failed.contains(folder) else { return nil }
        if let engine, engine.folder == folder { return engine }
        if let loading, loading.folder == folder { return await loading.task.value }
        let task = Task { () -> PhononEngine? in
            do {
                return try await PhononEngine.load(folder: folder)
            } catch {
                HollrLog.error("phonon load \(folder.lastPathComponent): \(error)")
                return nil
            }
        }
        loading = (folder, task)
        let loaded = await task.value
        if loading?.folder == folder { loading = nil }
        if let loaded {
            // one model in memory: the previous one goes once its last request is done
            engine = loaded
        } else {
            failed.insert(folder)
        }
        return loaded
    }

    private func voice(_ language: VoiceLanguage, _ engine: PhononEngine) -> String? {
        voices[language] ?? engine.defaultVoice(language)
    }

    private func unload() {
        HollrLog.info("speech: memory warning – Phonon unloaded, the system voice speaks")
        unloaded = true
        engine = nil
        loading = nil
    }
}

/// PCM gathered on the engine's queue.
private final class PCMCollector: @unchecked Sendable {
    private let lock = NSLock()
    private var collected = Data()
    var data: Data { lock.withLock { collected } }
    func append(_ pcm: Data) { lock.withLock { collected.append(pcm) } }
}

/// The system voice rendered into 24 kHz mono s16 instead of played. Used on the main thread; `chunk` and `end` come
/// there too. The synthesizer lives until `end`.
final class SystemVoice: NSObject, AVSpeechSynthesizerDelegate, @unchecked Sendable {
    enum Failure: LocalizedError {
        case silent
        var errorDescription: String? { String(localized: "Die Systemstimme hat nichts gesprochen.") }
    }

    static let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 24_000, channels: 1, interleaved: true)!

    private let synthesizer = AVSpeechSynthesizer()
    private var converter: AVAudioConverter?
    private var onChunk: ((Data) -> Void)?
    private var onEnd: ((Error?) -> Void)?
    /// keeps itself alive while it speaks
    private var running: SystemVoice?

    @MainActor
    func speak(_ text: String, language: VoiceLanguage, speed: Float, chunk: @escaping (Data) -> Void, end: @escaping (Error?) -> Void) {
        onChunk = chunk
        onEnd = end
        running = self
        synthesizer.delegate = self
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = Self.voice(language)
        utterance.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * speed))
        synthesizer.write(utterance) { [weak self] buffer in
            guard let self else { return }
            guard let pcm = buffer as? AVAudioPCMBuffer, pcm.frameLength > 0 else {
                // an empty buffer marks the end
                let rest = self.convert(nil)
                DispatchQueue.main.async { self.deliver(rest, end: true) }
                return
            }
            let data = self.convert(pcm)
            DispatchQueue.main.async { self.deliver(data, end: false) }
        }
    }

    /// Ends at once; `end` follows (without error).
    func stop() {
        synthesizer.stopSpeaking(at: .immediate)
        DispatchQueue.main.async { self.deliver(Data(), end: true) }
    }

    /// The end when the last buffer isn't an empty one; it comes after the last buffer, whose audio is on its way
    /// to main already.
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { self.deliver(Data(), end: true) }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { self.deliver(Data(), end: true) }
    }

    private func deliver(_ data: Data, end: Bool) {
        if !data.isEmpty { onChunk?(data) }
        guard end, let onEnd else { return }
        self.onEnd = nil
        onChunk = nil
        onEnd(nil)
        running = nil
    }

    /// looked up once per language: the first look at the installed voices can take seconds
    @MainActor private static var voices: [VoiceLanguage: AVSpeechSynthesisVoice] = [:]

    /// German from Germany, English from the US: the best installed quality, else the system's default voice.
    @MainActor
    static func voice(_ language: VoiceLanguage) -> AVSpeechSynthesisVoice? {
        if let known = voices[language] { return known }
        let locale = language == .de ? "de-DE" : "en-US"
        let better = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == locale && $0.quality != .default }
        let voice = better.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: locale)
        if better.isEmpty {
            HollrLog.info("speech: only the compact system voice for \(locale) (\(voice?.name ?? "none")) – better ones come from iOS Settings › Accessibility › Spoken Content › Voices")
        } else if let voice {
            HollrLog.info("speech: system voice \(voice.name) (\(voice.quality == .premium ? "premium" : "enhanced")) for \(locale)")
        }
        voices[language] = voice
        return voice
    }

    /// One buffer of the synthesizer → the sink's format; nil = the end (what the converter still holds).
    private func convert(_ buffer: AVAudioPCMBuffer?) -> Data {
        if converter == nil, let buffer { converter = AVAudioConverter(from: buffer.format, to: Self.format) }
        guard let converter else { return Data() }
        let ratio = Self.format.sampleRate / converter.inputFormat.sampleRate
        let capacity = AVAudioFrameCount(Double(buffer?.frameLength ?? 0) * ratio) + 1024
        var out = Data()
        var given = false
        while let output = AVAudioPCMBuffer(pcmFormat: Self.format, frameCapacity: capacity) {
            var error: NSError?
            let status = converter.convert(to: output, error: &error) { _, state in
                guard let buffer else {
                    state.pointee = .endOfStream
                    return nil
                }
                if given {
                    state.pointee = .noDataNow
                    return nil
                }
                given = true
                state.pointee = .haveData
                return buffer
            }
            if output.frameLength > 0, let samples = output.int16ChannelData {
                out.append(UnsafeBufferPointer(start: samples[0], count: Int(output.frameLength)))
            }
            // .haveData: the output was full, there is more
            if status != .haveData { break }
        }
        return out
    }
}
