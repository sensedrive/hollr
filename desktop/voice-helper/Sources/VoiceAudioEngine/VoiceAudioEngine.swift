import AVFoundation

/// Microphone with the system's echo cancellation plus the speaker it cancels: both run on one AVAudioEngine with
/// voice processing, so everything played through `enqueue` is the echo reference the microphone is cleaned of
/// (SPEC §1: the mic stays open while Hollr speaks). Mic out: PCM s16 16 kHz mono in 20 ms frames; speaker in:
/// PCM s16 24 kHz mono. Calls may come from any thread.
public final class VoiceAudioEngine {
    public static let micRate = 16_000.0
    public static let playRate = 24_000.0
    /// 20 ms at 16 kHz
    public static let micFrameSamples = 320
    /// SPEC §2 duckGainDb (-18 dB)
    static let duckGain = Float(pow(10.0, -18.0 / 20.0))
    /// speech is scheduled in 100 ms pieces: the resolution of `playedSamples` (what the user really heard, SPEC §7.3)
    static let pieceSamples = 2_400

    public enum Failure: LocalizedError {
        case noMicrophone
        case format(String)
        public var errorDescription: String? {
            switch self {
            case .noMicrophone: return "no microphone"
            case .format(let what): return "audio format: \(what)"
            }
        }
    }

    private let voiceProcessing: Bool
    /// device changes rebuild the engine; when that fails, the caller hears it here
    private let onFailure: (String) -> Void
    /// engine setup, teardown and scheduling happen one after the other on this queue
    private let queue = DispatchQueue(label: "app.hollr.voice.audio")
    private var engine: AVAudioEngine?
    private var player: AVAudioPlayerNode?
    private var capture: MicCapture?
    private var onFrame: (([Int16]) -> Void)?
    private var configObserver: NSObjectProtocol?
    private var ducked = false

    /// guards `played`, `generation` and `pending`: completions arrive on the engine's threads
    private let lock = NSLock()
    private var played: [UInt64: Int] = [:]
    /// bumped by flush and by a re-wire: pieces stopped before they played still complete, but must not count
    private var generation = 0
    /// scheduled pieces not played back yet, oldest first: a device change stops the engine, they are scheduled again
    private var pending: [Piece] = []
    private var nextPiece = 0

    private struct Piece {
        let id: Int
        let tag: UInt64
        let buffer: AVAudioPCMBuffer
    }

    /// `voiceProcessing` false only for the comparison in voice-check
    public init(voiceProcessing: Bool = true, onFailure: @escaping (String) -> Void) {
        self.voiceProcessing = voiceProcessing
        self.onFailure = onFailure
    }

    public func start(onFrame: @escaping ([Int16]) -> Void) throws {
        try queue.sync {
            teardown()
            self.onFrame = onFrame
            try build()
        }
    }

    public func stop() {
        queue.sync {
            teardown()
            onFrame = nil
        }
    }

    public func enqueue(_ pcm: [Int16], tag: UInt64) {
        queue.sync {
            guard let player, !pcm.isEmpty else { return }
            lock.lock()
            if played[tag] == nil { played[tag] = 0 }
            pruneLocked()
            lock.unlock()
            let format = player.outputFormat(forBus: 0)
            var at = 0
            while at < pcm.count {
                let n = min(Self.pieceSamples, pcm.count - at)
                guard let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n)) else { return }
                buf.frameLength = AVAudioFrameCount(n)
                let dst = buf.floatChannelData![0]
                for i in 0..<n { dst[i] = Float(pcm[at + i]) / 32_768 }
                lock.lock()
                nextPiece += 1
                let piece = Piece(id: nextPiece, tag: tag, buffer: buf)
                pending.append(piece)
                lock.unlock()
                schedule(piece, on: player)
                at += n
            }
        }
    }

    private func schedule(_ piece: Piece, on player: AVAudioPlayerNode) {
        lock.lock()
        let gen = generation
        lock.unlock()
        player.scheduleBuffer(piece.buffer, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            guard let self else { return }
            self.lock.lock()
            if self.generation == gen {
                self.played[piece.tag, default: 0] += Int(piece.buffer.frameLength)
                self.pending.removeAll { $0.id == piece.id }
            }
            self.lock.unlock()
        }
    }

    /// silent at once, queue emptied
    public func flush() {
        queue.sync {
            lock.lock()
            generation += 1
            pending = []
            lock.unlock()
            guard let player else { return }
            player.stop()
            player.play()
        }
    }

    public func setDucked(_ ducked: Bool) {
        queue.sync {
            self.ducked = ducked
            player?.volume = ducked ? Self.duckGain : 1
        }
    }

    /// samples of `tag` that reached the speaker, in 100 ms steps
    public func playedSamples(tag: UInt64) -> Int {
        lock.lock()
        defer { lock.unlock() }
        return played[tag] ?? 0
    }

    // MARK: - engine

    private func build() throws {
        let engine = AVAudioEngine()
        let input = engine.inputNode
        if voiceProcessing {
            try input.setVoiceProcessingEnabled(true)
            // voice processing ducks the Mac's other audio by default; keep that as small as the system allows
            if #available(macOS 14.0, *) {
                input.voiceProcessingOtherAudioDuckingConfiguration =
                    AVAudioVoiceProcessingOtherAudioDuckingConfiguration(enableAdvancedDucking: false, duckingLevel: .min)
            }
        }
        guard let playFormat = AVAudioFormat(standardFormatWithSampleRate: Self.playRate, channels: 1) else {
            throw Failure.format("24 kHz mono")
        }
        let player = AVAudioPlayerNode()
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: playFormat)
        player.volume = ducked ? Self.duckGain : 1
        self.engine = engine
        self.player = player
        do {
            try wire()
        } catch {
            teardown()
            throw error
        }
        // another default input/output (AirPods, monitor) – and a Bluetooth headset switching to its microphone
        // profile right after voice processing starts: the engine stops. Wired again on the new devices; a new
        // engine instead would switch the headset once more and stop again, endlessly.
        configObserver = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
        ) { [weak self] _ in
            guard let self else { return }
            self.queue.async {
                guard self.engine === engine else { return }
                do {
                    try self.wire()
                } catch {
                    self.teardown()
                    do {
                        try self.build()
                    } catch {
                        self.onFailure("audio restart after device change: \(error.localizedDescription)")
                    }
                }
            }
        }
    }

    /// Connects the microphone and the output in the devices' current format and starts the engine.
    private func wire() throws {
        guard let engine, let player else { return }
        // stopping the engine stops the player: its pieces complete without having played – they don't count, and
        // are scheduled again below
        lock.lock()
        generation += 1
        let unplayed = pending
        lock.unlock()
        player.stop()
        engine.stop()
        capture?.stop()
        if let old = capture {
            engine.detach(old.sink)
            capture = nil
        }
        let input = engine.inputNode
        let hwFormat = input.outputFormat(forBus: 0)
        guard hwFormat.sampleRate > 0, hwFormat.channelCount > 0 else { throw Failure.noMicrophone }
        // voice processing needs the same client format on its input and output side: mono at the input's rate on
        // both. A Bluetooth headset otherwise fails with -10875 ("formats do not match" – e.g. 3 mic channels in,
        // 2 channels out); the built-in mic and speakers take it as well.
        let voiceFormat = voiceProcessing ? AVAudioFormat(standardFormatWithSampleRate: hwFormat.sampleRate, channels: 1) : nil
        let inFormat = voiceFormat ?? hwFormat
        let capture = try MicCapture(inputRate: inFormat.sampleRate, deliver: onFrame ?? { _ in })
        engine.attach(capture.sink)
        engine.connect(input, to: capture.sink, format: inFormat)
        if let voiceFormat { engine.connect(engine.mainMixerNode, to: engine.outputNode, format: voiceFormat) }
        engine.prepare()
        try engine.start()
        capture.start()
        player.play()
        for piece in unplayed { schedule(piece, on: player) }
        self.capture = capture
    }

    private func teardown() {
        if let configObserver { NotificationCenter.default.removeObserver(configObserver) }
        configObserver = nil
        guard let engine else { return }
        lock.lock()
        generation += 1
        pending = []
        lock.unlock()
        player?.stop()
        engine.stop()
        capture?.stop()
        self.engine = nil
        player = nil
        capture = nil
    }

    /// a conversation plays a few hundred utterances; only the latest few are ever asked for
    private func pruneLocked() {
        guard played.count > 64 else { return }
        for tag in played.keys.sorted().prefix(played.count - 64) { played[tag] = nil }
    }
}
