import Foundation
import UIKit

/// Listening of a local voice conversation (SPEC §3, §7, §9): the microphone is open the whole conversation
/// (ConversationAudio, echo cancelled), a voice-activity detector finds utterances per 20 ms frame, the dictation
/// model (Parakeet or Whisper, shared caches) transcribes the running utterance continuously, and the turn-end rule
/// decides when the user is done.
///
/// `speechStarted` and `levels` go out from the audio thread directly (barge-in must not wait for the main thread);
/// everything that needs the model runs on the main actor, one transcription at a time.
@MainActor
final class Listener: ListeningEngine {
    let events: AsyncStream<ListenEvent>
    var sink: VoiceAudioSink { audio }
    let audio: ConversationAudio

    /// Gesprächs-Test: last silence start → turnEnded, in ms
    private(set) var lastTurnEndMs: Double?

    private let continuation: AsyncStream<ListenEvent>.Continuation
    private let core = ListenCore()
    private let recognizer: UtteranceRecognizer?
    /// replacements, vocabulary, fillers – what dictation does to its text
    private let finish: (String) -> String
    private var fixed: VoiceLanguage?
    private var lastLanguage: VoiceLanguage
    private var running = false
    private var utterance: Utterance?
    private var busy = false
    private var wanted: Need?

    private enum Need { case partial, final }

    private struct Utterance {
        let id: Int
        /// text of the audio before `cut` (a long utterance is committed at a pause, Silence.cutPoint)
        var committed = ""
        var cut = 0
        /// committed + the latest partial
        var text = ""
        var heard = 0
        /// bumped when speech resumes: a final transcribed before is stale
        var epoch = 0
        var final: (text: String, language: VoiceLanguage?, end: Int, epoch: Int)?
        /// turnSilenceMs or turnMaxSilenceMs passed – decided once the final is there
        var pendingRule: Int?
        /// bargeConfirmMs of speech since the onset/resume
        var voicedReady = false
        var confirmed = false
        /// the uncertain end: text and audio length – the utterance stays open after it
        var mark: (text: String, samples: Int)?
        var resumedAfterMark = false
    }

    init(recognizer: UtteranceRecognizer?, finish: @escaping (String) -> String = { $0 }, fallback: VoiceLanguage = .de,
         audio: ConversationAudio = ConversationAudio()) {
        let (stream, continuation) = AsyncStream<ListenEvent>.makeStream(bufferingPolicy: .bufferingNewest(256))
        events = stream
        self.continuation = continuation
        self.recognizer = recognizer
        self.finish = finish
        self.audio = audio
        lastLanguage = fallback
        core.onEvent = { continuation.yield($0) }
        core.onSignal = { [weak self] signal in Task { @MainActor in self?.handle(signal) } }
        core.isPlaying = { [weak audio] in audio?.isPlaying ?? false }
        core.outputLevel = { [weak audio] in audio?.outputLevel ?? 0 }
        audio.onFrame = { [core] in core.ingest($0) }
        audio.onFailure = { continuation.yield(.failed($0)) }
    }

    /// Dictation's model and vocabulary (Einstellungen › Sprache).
    convenience init(settings: DictationSettings, context: DictationContext = DictationContext()) {
        let extra = settings.sessionVocabulary ? context.terms : []
        self.init(recognizer: Self.recognizer(for: settings, extraTerms: extra),
                  finish: { settings.finish($0, extraTerms: extra) },
                  fallback: settings.language == "en" ? .en : .de)
    }

    /// Dictation's engine – Apple's can't transcribe a clip again and again, then the downloaded Parakeet (or
    /// Whisper) model listens; nil when neither is on the device.
    static func recognizer(for settings: DictationSettings, extraTerms: [String]) -> UtteranceRecognizer? {
        let terms = settings.allTerms(extra: extraTerms)
        let parakeet: UtteranceRecognizer? = ParakeetCache.isDownloaded(settings.parakeetModel)
            ? ParakeetRecognizer(model: settings.parakeetModel, boost: settings.useVocabulary && settings.parakeetBoost, terms: terms)
            : nil
        let whisper: UtteranceRecognizer? = DictationSettings.whisperFolder(settings.whisperModel).map {
            WhisperRecognizer(model: settings.whisperModel, folder: $0.path, vocabulary: settings.useVocabulary ? terms.map(\.text) : [])
        }
        return settings.engine == .whisper ? whisper ?? parakeet : parakeet ?? whisper
    }

    // MARK: ListeningEngine

    func start(language: VoiceLanguage?) async throws {
        guard !running else { return }
        guard let recognizer else {
            throw DictationError.message(String(localized: "Kein Sprachmodell auf dem Gerät – Parakeet oder Whisper in Einstellungen › Sprache laden."))
        }
        try await recognizer.prepare()
        begin(language: language)
        do {
            try audio.start()
        } catch {
            await stop()
            throw error
        }
    }

    func stop() async {
        guard running else { return }
        running = false
        audio.stop()
        core.reset()
        utterance = nil
        wanted = nil
        await recognizer?.release()
        // the conversation ended in the background: give the memory back like dictation does
        if UIApplication.shared.applicationState == .background { Dictator.releaseModels() }
    }

    func setMuted(_ muted: Bool) {
        core.setMuted(muted)
        if muted {
            utterance = nil
            wanted = nil
        }
    }

    func closeTurn() {
        guard let u = utterance, let mark = u.mark else { return }
        guard u.resumedAfterMark, let next = core.close(u.id, keepingFrom: mark.samples) else {
            core.close(u.id, keepingFrom: nil)
            utterance = nil
            return
        }
        // what was said after the uncertain end is the start of the next utterance
        utterance = Utterance(id: next.id)
        let quiet = next.quietMs
        if quiet >= ListenCore.turnSilenceMs {
            utterance?.pendingRule = quiet >= ListenCore.turnMaxSilenceMs ? ListenCore.turnMaxSilenceMs : ListenCore.turnSilenceMs
        }
        request(quiet >= ListenCore.speculativeMs ? .final : .partial)
    }

    /// Listening without starting the microphone – the tests feed frames through `core` themselves.
    func begin(language: VoiceLanguage?) {
        fixed = language
        if let language { lastLanguage = language }
        core.reset()
        utterance = nil
        wanted = nil
        busy = false
        lastTurnEndMs = nil
        running = true
    }

    /// test hook: one 20 ms frame as if it came from the microphone
    nonisolated func ingest(_ frame: [Float]) { core.ingest(frame) }

    // MARK: Signals from the frames

    private func handle(_ signal: ListenCore.Signal) {
        guard running else { return }
        switch signal {
        case .onset(let id):
            utterance = Utterance(id: id)
        case .resumed(let id):
            guard utterance?.id == id else { return }
            utterance?.epoch += 1
            utterance?.pendingRule = nil
            if utterance?.mark != nil {
                // speech after an uncertain end must be confirmed again (barge-in on the answer)
                utterance?.resumedAfterMark = true
                utterance?.voicedReady = false
                utterance?.confirmed = false
            }
        case .voiced(let id):
            guard utterance?.id == id else { return }
            utterance?.voicedReady = true
            if !confirmIfHeard() { request(.partial) }
        case .tick(let id):
            guard utterance?.id == id else { return }
            request(.partial)
        case .silence(let id, let ms):
            guard utterance?.id == id else { return }
            if ms == ListenCore.speculativeMs {
                // transcribe now, so the text is there when turnSilenceMs is reached
                request(.final)
            } else {
                utterance?.pendingRule = ms
                decide()
            }
        }
    }

    // MARK: Transcription, one at a time

    private func request(_ need: Need) {
        if need == .final || wanted == nil { wanted = need }
        pump()
    }

    private func pump() {
        guard running, !busy, let need = wanted else { return }
        wanted = nil
        guard let u = utterance, let shot = core.snapshot(u.id), let recognizer else { return }
        // the silence after the final: it has everything said, nothing to redo until speech resumes
        if need == .partial, let final = u.final, final.epoch == u.epoch { return }
        // a long utterance: the audio up to a pause is transcribed once and kept, only the rest is redone
        var commit: Int?
        if need == .partial, let point = Silence.cutPoint(energies: shot.rms, from: u.cut, total: shot.count), point > u.cut {
            commit = point
        }
        let end = commit ?? shot.count
        // a partial only for new audio
        if need == .partial, commit == nil, end - u.heard < AudioCollector.rate * 3 / 10 { return }
        guard let samples = core.slice(u.id, u.cut..<end) else { return }
        busy = true
        let id = u.id, epoch = u.epoch, language = fixed
        Task { [weak self] in
            let result: Result<(text: String, language: VoiceLanguage?), Error>
            do { result = .success(try await recognizer.transcribe(samples, language: language)) } catch { result = .failure(error) }
            guard let self else { return }
            self.busy = false
            self.apply(result, need: need, id: id, epoch: epoch, end: end, commit: commit)
            self.pump()
        }
    }

    private func apply(_ result: Result<(text: String, language: VoiceLanguage?), Error>, need: Need, id: Int, epoch: Int,
                       end: Int, commit: Int?) {
        guard running, var u = utterance, u.id == id else { return }
        let heard: (text: String, language: VoiceLanguage?)
        switch result {
        case .success(let value):
            heard = value
        case .failure(let error):
            HollrLog.error("listener: transcription failed: \(error)")
            if need == .final {
                continuation.yield(.failed(String(localized: "Spracherkennung fehlgeschlagen: \(error.localizedDescription)")))
                core.close(id, keepingFrom: nil)
                utterance = nil
            }
            return
        }
        let text = join(u.committed, heard.text)
        if let commit {
            u.committed = text
            u.cut = commit
            utterance = u
            // the rest after the cut is still to be heard
            if wanted == nil { wanted = .partial }
            return
        }
        u.heard = max(u.heard, end)
        if text != u.text {
            u.text = text
            continuation.yield(.partial(text))
        }
        if need == .final { u.final = (text, heard.language, end, epoch) }
        utterance = u
        _ = confirmIfHeard()
        if need == .final { decide() }
    }

    /// wordsConfirmed once bargeConfirmMs of speech gave words (after an uncertain end: new words)
    private func confirmIfHeard() -> Bool {
        guard var u = utterance, u.voicedReady, !u.confirmed else { return false }
        let before = u.mark.map { TurnEnd.words($0.text).count } ?? 0
        guard TurnEnd.words(u.text).count > before else { return false }
        u.confirmed = true
        utterance = u
        continuation.yield(.wordsConfirmed(u.text))
        return true
    }

    // MARK: Turn end (SPEC §3)

    private func decide() {
        guard var u = utterance, let rule = u.pendingRule else { return }
        guard let final = u.final, final.epoch == u.epoch else {
            // no final for this stretch of silence yet (one is on its way, else ask for it)
            if wanted == nil, !busy { request(.final) }
            return
        }
        let language = fixed ?? final.language ?? VoiceLanguage.detect(final.text, fallback: lastLanguage)
        let text = finish(final.text)
        let verdict = TurnEnd.classify(final.text, language: language)
        u.pendingRule = nil
        utterance = u
        // nothing said (or only "ähm"): keep listening, at turnMaxSilenceMs it was noise
        if verdict == .empty || text.isEmpty {
            if rule >= ListenCore.turnMaxSilenceMs { close(u.id) }
            return
        }
        lastLanguage = language
        if verdict == .complete || rule >= ListenCore.turnMaxSilenceMs {
            end(u.id, text: text, language: language, certain: true)
            close(u.id)
        } else if u.mark?.text != final.text {
            end(u.id, text: text, language: language, certain: false)
            utterance?.mark = (final.text, final.end)
            utterance?.resumedAfterMark = false
        }
    }

    private func end(_ id: Int, text: String, language: VoiceLanguage, certain: Bool) {
        if let since = core.lastLoudAt(id) { lastTurnEndMs = ConversationAudio.ms(from: since, to: mach_absolute_time()) }
        continuation.yield(.turnEnded(text: text, language: language, certain: certain))
    }

    private func close(_ id: Int) {
        core.close(id, keepingFrom: nil)
        if utterance?.id == id { utterance = nil }
        wanted = nil
    }

    private func join(_ a: String, _ b: String) -> String {
        [a, b].map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.joined(separator: " ")
    }
}

// MARK: - Voice activity

/// Streaming voice activity per 20 ms frame. The threshold follows the room like `Silence.threshold` (10th percentile
/// × 3.5 of the last 8 s), per frame instead of per recording.
struct VoiceActivity {
    static let floorFrames = 400
    /// a click is one frame; a false start costs only a short duck (SPEC §7.2)
    static let onsetFrames = 2
    /// 240 ms below the threshold end a voiced stretch – pauses between words don't
    static let hangoverFrames = 12
    /// residual echo of Hollr's own voice must not count as speech – someone talking over it is louder
    static let playingFactor: Float = 2

    enum Change { case onset, offset }

    private var history: [Float] = []
    private var next = 0
    private var sinceUpdate = 0
    private(set) var threshold: Float = 0.01
    private(set) var voiced = false
    private var above = 0
    private var below = 0

    /// `loud`: this frame is above the threshold
    mutating func push(_ rms: Float, playing: Bool) -> (loud: Bool, change: Change?) {
        if history.count < Self.floorFrames {
            history.append(rms)
        } else {
            history[next] = rms
            next = (next + 1) % Self.floorFrames
        }
        sinceUpdate += 1
        if sinceUpdate >= 5 || history.count < 25 {
            sinceUpdate = 0
            threshold = Silence.threshold(history)
        }
        let loud = rms > threshold * (playing ? Self.playingFactor : 1)
        if loud {
            above += 1
            below = 0
        } else {
            below += 1
            above = 0
        }
        if !voiced, above >= Self.onsetFrames {
            voiced = true
            return (loud, .onset)
        }
        if voiced, below >= Self.hangoverFrames {
            voiced = false
            return (loud, .offset)
        }
        return (loud, nil)
    }

    /// the room stays known, the current stretch is forgotten (muted)
    mutating func interrupt() {
        voiced = false
        above = 0
        below = 0
    }
}

// MARK: - The frame side

/// The Listener's frame side (audio processing thread): voice activity, the open utterance's audio, and the moments
/// the Listener acts on. Everything behind one lock – the main actor reads the audio for transcription.
final class ListenCore: @unchecked Sendable {
    enum Signal: Sendable {
        /// a new utterance
        case onset(Int)
        /// speech again in the open utterance
        case resumed(Int)
        /// bargeConfirmMs of speech since the onset/resume
        case voiced(Int)
        /// partial cadence, every 500 ms of an open utterance
        case tick(Int)
        /// silence since the last voiced frame: speculativeMs, turnSilenceMs, turnMaxSilenceMs
        case silence(Int, ms: Int)
    }

    static let frameMs = 20
    /// SPEC §2
    static let turnSilenceMs = 700
    static let turnMaxSilenceMs = 2000
    static let bargeConfirmMs = 350
    /// the final transcription starts here, so it is ready at turnSilenceMs
    static let speculativeMs = 240
    /// audio before the onset belongs to the utterance (the first sound was below the threshold)
    static let prerollFrames = 15
    static let tickFrames = 25
    static let levelEvery = 4

    var onSignal: ((Signal) -> Void)?
    var onEvent: ((ListenEvent) -> Void)?
    var isPlaying: () -> Bool = { false }
    var outputLevel: () -> Float = { 0 }

    private let lock = NSLock()
    private var vad = VoiceActivity()
    private var preroll: [(frame: [Float], rms: Float)] = []
    private var muted = false
    private var lastId = 0
    private var open: Int?
    private var samples: [Float] = []
    private var rms: [Float] = []
    /// frame index (in the utterance) of the last voiced frame, and when it was processed
    private var lastLoud = 0
    private var lastLoudTime: UInt64 = 0
    private var voicedRun = 0
    private var frameCount = 0

    func ingest(_ frame: [Float]) {
        var sum: Float = 0
        for v in frame { sum += v * v }
        let level = frame.isEmpty ? 0 : sqrtf(sum / Float(frame.count))
        let playing = isPlaying()
        let now = mach_absolute_time()
        var signals: [Signal] = []
        var started = false
        lock.lock()
        guard !muted else {
            lock.unlock()
            return
        }
        frameCount += 1
        let (loud, change) = vad.push(level, playing: playing)
        if let id = open {
            samples.append(contentsOf: frame)
            rms.append(level)
            if change == .onset {
                voicedRun = 0
                started = true
                signals.append(.resumed(id))
            }
        } else if change == .onset {
            lastId += 1
            open = lastId
            samples = preroll.flatMap(\.frame) + frame
            rms = preroll.map(\.rms) + [level]
            voicedRun = 0
            lastLoud = rms.count - 1
            lastLoudTime = now
            started = true
            signals.append(.onset(lastId))
        }
        preroll.append((frame, level))
        if preroll.count > Self.prerollFrames { preroll.removeFirst() }
        if let id = open {
            let index = rms.count - 1
            if vad.voiced, loud {
                lastLoud = index
                lastLoudTime = now
            }
            if vad.voiced {
                voicedRun += 1
                if voicedRun == Self.bargeConfirmMs / Self.frameMs + 1 { signals.append(.voiced(id)) }
            }
            if rms.count % Self.tickFrames == 0 { signals.append(.tick(id)) }
            let quietMs = (index - lastLoud) * Self.frameMs
            if [Self.speculativeMs, Self.turnSilenceMs, Self.turnMaxSilenceMs].contains(quietMs) {
                signals.append(.silence(id, ms: quietMs))
            }
        }
        let sendLevel = frameCount % Self.levelEvery == 0
        lock.unlock()
        if started { onEvent?(.speechStarted) }
        if sendLevel { onEvent?(.levels(input: level, output: outputLevel())) }
        for signal in signals { onSignal?(signal) }
    }

    func reset() {
        lock.lock()
        open = nil
        samples = []
        rms = []
        preroll = []
        muted = false
        vad = VoiceActivity()
        lock.unlock()
    }

    func setMuted(_ on: Bool) {
        lock.lock()
        muted = on
        if on {
            open = nil
            samples = []
            rms = []
            preroll = []
            vad.interrupt()
        }
        lock.unlock()
    }

    /// audio length and per-frame energy of the open utterance `id`
    func snapshot(_ id: Int) -> (count: Int, rms: [Float])? {
        lock.lock()
        defer { lock.unlock() }
        guard open == id else { return nil }
        return (samples.count, rms)
    }

    func slice(_ id: Int, _ range: Range<Int>) -> [Float]? {
        lock.lock()
        defer { lock.unlock() }
        guard open == id else { return nil }
        return Array(samples[range.clamped(to: 0..<samples.count)])
    }

    func lastLoudAt(_ id: Int) -> UInt64? {
        lock.lock()
        defer { lock.unlock() }
        return open == id ? lastLoudTime : nil
    }

    /// Ends utterance `id`. With `keepingFrom` the audio from there on (said after an uncertain end) becomes the next
    /// utterance: its id and how long it has been quiet.
    @discardableResult
    func close(_ id: Int, keepingFrom: Int?) -> (id: Int, quietMs: Int)? {
        lock.lock()
        defer { lock.unlock() }
        guard open == id else { return nil }
        let keepFrame = (keepingFrom ?? .max) / AudioCollector.frame
        guard keepFrame < rms.count, lastLoud >= keepFrame else {
            open = nil
            samples = []
            rms = []
            return nil
        }
        lastId += 1
        open = lastId
        samples.removeFirst(keepFrame * AudioCollector.frame)
        rms.removeFirst(keepFrame)
        lastLoud -= keepFrame
        return (lastId, (rms.count - 1 - lastLoud) * Self.frameMs)
    }
}

// MARK: - Recognizers

/// One utterance's 16 kHz audio → text, with the dictation engines' caches (one model in memory for both).
protocol UtteranceRecognizer: Sendable {
    /// loads the model and keeps it loaded until `release` – background and memory warnings included (SPEC §13)
    func prepare() async throws
    /// `language` nil = the engine decides; it reports what it heard if it can (Whisper)
    func transcribe(_ samples: [Float], language: VoiceLanguage?) async throws -> (text: String, language: VoiceLanguage?)
    func release() async
}

/// engine tags ("[NOISE]") and invented subtitles out, like dictation
private func recognised(_ raw: String) -> String {
    DictationText.dropHallucinations(raw.replacingOccurrences(of: #"\[[A-Z_]+\]"#, with: "", options: .regularExpression))
}

struct ParakeetRecognizer: UtteranceRecognizer {
    let model: String
    let boost: Bool
    let terms: [DictationSettings.Term]

    func prepare() async throws {
        await ParakeetCache.shared.pin()
        do {
            try await ParakeetCache.shared.prepare(model: model, boost: boost, terms: terms)
        } catch {
            await ParakeetCache.shared.unpin()
            throw error
        }
    }

    func transcribe(_ samples: [Float], language: VoiceLanguage?) async throws -> (text: String, language: VoiceLanguage?) {
        // Parakeet doesn't say which language it heard – the Listener checks stopwords
        (recognised(try await ParakeetCache.shared.transcribe(samples, model: model, boost: boost, terms: terms)), nil)
    }

    func release() async { await ParakeetCache.shared.unpin() }
}

struct WhisperRecognizer: UtteranceRecognizer {
    let model: String
    let folder: String
    let vocabulary: [String]

    func prepare() async throws {
        await WhisperCache.shared.pin()
        do {
            _ = try await WhisperCache.shared.kit(model: model, folder: folder)
        } catch {
            await WhisperCache.shared.unpin()
            throw error
        }
    }

    func transcribe(_ samples: [Float], language: VoiceLanguage?) async throws -> (text: String, language: VoiceLanguage?) {
        // no temperature fallbacks: a second pass is too slow for a turn end
        let heard = try await WhisperCache.shared.recognise(samples, model: model, folder: folder, language: language?.rawValue ?? "auto",
                                                            vocabulary: vocabulary, fallbacks: 0, vad: false)
        return (recognised(heard.text), heard.language.flatMap(VoiceLanguage.init(rawValue:)))
    }

    func release() async { await WhisperCache.shared.unpin() }
}
