import AVFoundation
import Foundation
import os

/// The audio of a local voice conversation (SPEC §1, §7): the microphone stays open the whole time with Apple's voice
/// processing, and everything Hollr says plays through here – it is the echo reference, so the user can talk over
/// Hollr (barge-in) without Hollr's own voice counting as speech.
///
/// Mic: an AVAudioSinkNode gets every I/O cycle (~20 ms; a tap hands out ~100 ms blocks, too late for barge-in) and
/// copies it into a ring; a thread of its own resamples to 16 kHz and cuts 20 ms frames. Speaker: an AVAudioSourceNode
/// renders the queue itself – the gain ramps for ducking, a flush is silent on the next cycle, and the render timeline
/// counts what each tag really played.
///
/// Like VoiceIO (/live) it restarts after configuration changes (AirPods, route changes), interruptions and via a
/// watchdog; with the audio background mode it keeps running with the screen locked.
final class ConversationAudio: VoiceAudioSink, @unchecked Sendable {
    /// 20 ms at 16 kHz
    static let frameSamples = 320
    static let micRate = 16_000.0
    static let playRate = 24_000.0

    /// processing thread: one 20 ms microphone frame, 16 kHz mono, echo cancelled – set before `start`
    var onFrame: (([Float]) -> Void)?
    /// main thread: the engine couldn't be brought back after a reset or a failed restart – the conversation is over
    var onFailure: ((String) -> Void)?

    /// engines running on the main thread's count: the shared audio session is given back only by the last one, so a
    /// test page stopping can't deactivate a running conversation's session
    private static var running = 0

    private var engine = AVAudioEngine()
    private let playFormat = AVAudioFormat(standardFormatWithSampleRate: playRate, channels: 1)!
    private let playback = OSAllocatedUnfairLock(uncheckedState: Playback())
    private let ring = MicRing()
    private var source: AVAudioSourceNode?
    private var sink: AVAudioSinkNode?
    private var processor: Thread?

    private var active = false
    private var observers: [NSObjectProtocol] = []
    private var watchdog: Timer?
    private var restarting = false
    private var lastRestart = Date.distantPast

    var isRunning: Bool { engine.isRunning }

    /// RMS of what was rendered last (after ducking)
    var outputLevel: Float { playback.withLockUnchecked { $0.level } }

    /// speech is queued or playing
    var isPlaying: Bool { playback.withLockUnchecked { $0.isPlaying } }

    /// ms from the last `setDucked` until the gain arrived (Gesprächs-Test), nil while ramping or never ducked
    var lastRampMs: Double? {
        playback.withLockUnchecked { state in
            guard state.rampRequested > 0, state.rampReached >= state.rampRequested else { return nil }
            return Self.ms(from: state.rampRequested, to: state.rampReached)
        }
    }

    func start() throws {
        VoiceIO.prepareSession()
        active = true
        Self.running += 1
        startProcessor()
        do {
            try buildAndStart()
        } catch {
            active = false
            Self.running -= 1
            stopProcessor()
            throw error
        }
        observe()
        // the engine can stop without a notification on some route changes
        watchdog?.invalidate()
        watchdog = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            guard let self, self.active, !self.restarting, !self.engine.isRunning else { return }
            HollrLog.error("conversation audio: engine stopped – restarting (watchdog)")
            self.restart()
        }
    }

    func stop() {
        guard active else { return }
        active = false
        Self.running -= 1
        watchdog?.invalidate()
        watchdog = nil
        for o in observers { NotificationCenter.default.removeObserver(o) }
        observers = []
        teardownEngine()
        stopProcessor()
        flush()
        guard Self.running == 0 else { return }
        do {
            try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        } catch {
            HollrLog.error("conversation audio: deactivating the session failed \(error)")
        }
    }

    // MARK: VoiceAudioSink

    func enqueue(_ pcm: Data, tag: UUID) {
        let count = pcm.count / 2
        guard count > 0 else { return }
        let samples = pcm.withUnsafeBytes { raw in
            raw.bindMemory(to: Int16.self).prefix(count).map { Float(Int16(littleEndian: $0)) / 32768 }
        }
        playback.withLockUnchecked { $0.enqueue(samples, tag: tag) }
    }

    func flush() {
        playback.withLockUnchecked { $0.flush() }
    }

    func setDucked(_ ducked: Bool) {
        playback.withLockUnchecked { $0.setTarget(ducked ? Playback.duckGain : 1, at: mach_absolute_time()) }
    }

    func playedSamples(tag: UUID) -> Int {
        playback.withLockUnchecked { $0.played(tag) }
    }

    // MARK: Engine

    private func buildAndStart() throws {
        // fresh engine every time: reused engines keep stale voice-processing state
        engine = AVAudioEngine()
        let input = engine.inputNode
        try input.setVoiceProcessingEnabled(true)
        let format = input.outputFormat(forBus: 0)
        HollrLog.info("conversation audio: input \(format), route \(AVAudioSession.sharedInstance().currentRoute.outputs.map(\.portName))")
        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw NSError(domain: "ConversationAudio", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: String(localized: "Mikrofon nicht verfügbar")])
        }
        let source = makeSource()
        let sink = makeSink()
        engine.attach(source)
        engine.attach(sink)
        engine.connect(source, to: engine.mainMixerNode, format: playFormat)
        engine.connect(input, to: sink, format: format)
        self.source = source
        self.sink = sink
        ring.reset(rate: format.sampleRate)
        updateLatency()
        engine.prepare()
        try engine.start()
        HollrLog.info("conversation audio: running")
    }

    /// Real-time thread: renders the queue (no locks held long, no allocation).
    private func makeSource() -> AVAudioSourceNode {
        let playback = playback
        return AVAudioSourceNode(format: playFormat) { _, _, frameCount, list -> OSStatus in
            // mono, non-interleaved: the first buffer is all of it
            guard let out = list.pointee.mBuffers.mData?.assumingMemoryBound(to: Float.self) else { return noErr }
            playback.withLockUnchecked { $0.render(out, Int(frameCount), now: mach_absolute_time()) }
            return noErr
        }
    }

    /// Real-time thread: copies channel 0 of the echo-cancelled input into the ring.
    private func makeSink() -> AVAudioSinkNode {
        let ring = ring
        return AVAudioSinkNode { _, frameCount, list -> OSStatus in
            // non-interleaved: the first buffer is channel 0 (the input may report more channels)
            guard let data = list.pointee.mBuffers.mData?.assumingMemoryBound(to: Float.self) else { return noErr }
            ring.write(data, count: Int(frameCount))
            return noErr
        }
    }

    /// What was rendered reaches the speaker this much later – playedSamples counts only what was heard.
    private func updateLatency() {
        let session = AVAudioSession.sharedInstance()
        let frames = Int64((session.outputLatency + session.ioBufferDuration) * Self.playRate)
        playback.withLockUnchecked { $0.latency = frames }
    }

    private func observe() {
        let center = NotificationCenter.default
        for o in observers { center.removeObserver(o) }
        observers = [
            center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] note in
                guard let self, self.active, (note.object as? AVAudioEngine) === self.engine else { return }
                // our own rebuild also triggers this: only restart if the engine really stopped
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
                    guard let self, self.active, !self.engine.isRunning else { return }
                    HollrLog.info("conversation audio: configuration changed, engine stopped – restarting")
                    self.restart()
                }
            },
            center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
                guard let self, self.active,
                      let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                      AVAudioSession.InterruptionType(rawValue: raw) == .ended else { return }
                HollrLog.info("conversation audio: interruption ended – restarting")
                self.restart()
            },
            center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
                guard let self, self.active else { return }
                HollrLog.info("conversation audio: media services reset – rebuilding")
                self.teardownEngine()
                self.rebuild()
            },
        ]
    }

    private func restart() {
        guard active, !restarting, Date().timeIntervalSince(lastRestart) > 1 else { return }
        restarting = true
        lastRestart = Date()
        defer { restarting = false }
        do {
            try AVAudioSession.sharedInstance().setActive(true)
        } catch {
            HollrLog.error("conversation audio: activating the session failed \(error)")
        }
        // same engine: voice processing stays configured (rebuilding re-triggers the change); the input may have
        // a new rate now (AirPods' headset mic), so the sink is connected again with it
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        if format.sampleRate > 0, let sink {
            engine.disconnectNodeInput(sink)
            engine.connect(input, to: sink, format: format)
            ring.reset(rate: format.sampleRate)
        }
        updateLatency()
        do {
            engine.prepare()
            try engine.start()
            HollrLog.info("conversation audio: restarted (\(format.sampleRate) Hz)")
        } catch {
            HollrLog.error("conversation audio: restart failed \(error) – rebuilding")
            teardownEngine()
            rebuild()
        }
    }

    /// A fresh engine after a reset or a failed restart; when even that fails the conversation can't go on.
    private func rebuild() {
        do {
            try buildAndStart()
        } catch {
            HollrLog.error("conversation audio: rebuild failed \(error)")
            onFailure?(String(localized: "Audio ließ sich nicht wieder starten: \(error.localizedDescription)"))
        }
    }

    private func teardownEngine() {
        engine.stop()
        if let source { engine.detach(source) }
        if let sink { engine.detach(sink) }
        source = nil
        sink = nil
    }

    // MARK: Processing thread – resample, cut frames

    private func startProcessor() {
        stopProcessor()
        let thread = Thread { [weak self] in self?.process() }
        thread.name = "hollr.conversation.mic"
        thread.qualityOfService = .userInteractive
        processor = thread
        thread.start()
    }

    private func stopProcessor() {
        processor?.cancel()
        processor = nil
        ring.wake()
    }

    private func process() {
        let target = AVAudioFormat(standardFormatWithSampleRate: Self.micRate, channels: 1)!
        var converter: AVAudioConverter?
        var rate = 0.0
        var chunk: [Float] = []
        var pending: [Float] = []
        while !Thread.current.isCancelled {
            ring.waitForData()
            let now = ring.drain(into: &chunk)
            guard !chunk.isEmpty, now > 0 else { continue }
            if now != rate {
                rate = now
                converter = now == Self.micRate ? nil
                    : AVAudioConverter(from: AVAudioFormat(standardFormatWithSampleRate: now, channels: 1)!, to: target)
            }
            if let converter {
                guard let out = Self.resample(chunk, rate: now, with: converter, to: target) else { continue }
                pending.append(contentsOf: out)
            } else {
                pending.append(contentsOf: chunk)
            }
            var at = 0
            while pending.count - at >= Self.frameSamples {
                onFrame?(Array(pending[at..<(at + Self.frameSamples)]))
                at += Self.frameSamples
            }
            pending.removeFirst(at)
        }
    }

    private static func resample(_ samples: [Float], rate: Double, with converter: AVAudioConverter, to target: AVAudioFormat) -> [Float]? {
        let format = converter.inputFormat
        guard let input = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
              let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: AVAudioFrameCount(Double(samples.count) * micRate / rate) + 32)
        else { return nil }
        input.frameLength = AVAudioFrameCount(samples.count)
        samples.withUnsafeBufferPointer { input.floatChannelData![0].update(from: $0.baseAddress!, count: samples.count) }
        var consumed = false
        converter.convert(to: out, error: nil) { _, status in
            if consumed { status.pointee = .noDataNow; return nil }
            consumed = true
            status.pointee = .haveData
            return input
        }
        guard let ch = out.floatChannelData?[0], out.frameLength > 0 else { return nil }
        return Array(UnsafeBufferPointer(start: ch, count: Int(out.frameLength)))
    }

    static func ms(from start: UInt64, to end: UInt64) -> Double {
        var base = mach_timebase_info_data_t()
        mach_timebase_info(&base)
        return Double(end - start) * Double(base.numer) / Double(base.denom) / 1_000_000
    }
}

// MARK: - Playback state (shared with the render thread)

/// The speaker queue and its timeline. `render` runs on the real-time thread: it never allocates – finished chunks
/// are dropped by the next enqueue/flush, and each tag's span list is reserved when the tag is enqueued.
struct Playback {
    struct Chunk {
        let tag: UUID
        let samples: [Float]
        var offset = 0
    }

    /// a stretch of the render timeline that played one tag
    struct Span {
        let start: Int64
        var count: Int
    }

    /// SPEC §2 duckGainDb (-18 dB)
    static let duckGain: Float = powf(10, -18.0 / 20)
    /// full to ducked in 10 ms – fast enough for duckDeadlineMs, slow enough not to click
    static let rampStep: Float = (1 - duckGain) / Float(ConversationAudio.playRate * 0.01)
    /// spans are kept for the latest tags only (SpokenProgress asks about the one just cut off)
    static let keptTags = 64

    private var queue: [Chunk] = []
    private var head = 0
    private var gain: Float = 1
    private var target: Float = 1
    /// frames rendered since the start, silence included
    private(set) var rendered: Int64 = 0
    private var spans: [UUID: [Span]] = [:]
    private var tags: [UUID] = []
    /// frames between rendering and the speaker
    var latency: Int64 = 0
    private(set) var level: Float = 0
    private(set) var rampRequested: UInt64 = 0
    private(set) var rampReached: UInt64 = 0

    var isPlaying: Bool { head < queue.count }

    mutating func enqueue(_ samples: [Float], tag: UUID) {
        queue.removeFirst(head)
        head = 0
        queue.append(Chunk(tag: tag, samples: samples))
        if spans[tag] == nil {
            var list: [Span] = []
            list.reserveCapacity(16)
            spans[tag] = list
            tags.append(tag)
            if tags.count > Self.keptTags { spans[tags.removeFirst()] = nil }
        }
    }

    mutating func flush() {
        queue.removeAll()
        head = 0
    }

    mutating func setTarget(_ value: Float, at now: UInt64) {
        guard value != target else { return }
        target = value
        rampRequested = now
    }

    /// samples of `tag` that reached the speaker
    func played(_ tag: UUID) -> Int {
        let heard = rendered - latency
        return spans[tag]?.reduce(0) { sum, span in sum + Int(min(max(heard - span.start, 0), Int64(span.count))) } ?? 0
    }

    mutating func render(_ out: UnsafeMutablePointer<Float>, _ count: Int, now: UInt64) {
        var i = 0
        var sum: Float = 0
        var g = gain
        while i < count, head < queue.count {
            let tag = queue[head].tag
            let offset = queue[head].offset
            let take = min(count - i, queue[head].samples.count - offset)
            record(tag, start: rendered + Int64(i), count: take)
            queue[head].samples.withUnsafeBufferPointer { src in
                for k in 0..<take {
                    if g < target { g = min(target, g + Self.rampStep) } else if g > target { g = max(target, g - Self.rampStep) }
                    let v = src[offset + k] * g
                    out[i + k] = v
                    sum += v * v
                }
            }
            queue[head].offset += take
            if queue[head].offset == queue[head].samples.count { head += 1 }
            i += take
        }
        if i < count {
            (out + i).update(repeating: 0, count: count - i)
            // silence: the gain still moves, so a duck during a gap is in place when the next chunk starts
            let rest = Self.rampStep * Float(count - i)
            g = g < target ? min(target, g + rest) : max(target, g - rest)
        }
        if g == target, gain != target { rampReached = now }
        gain = g
        rendered += Int64(count)
        level = count > 0 ? sqrtf(sum / Float(count)) : 0
    }

    private mutating func record(_ tag: UUID, start: Int64, count: Int) {
        let n = spans[tag]?.count ?? 0
        if n > 0, let last = spans[tag]?[n - 1], last.start + Int64(last.count) == start {
            spans[tag]?[n - 1].count += count
        } else {
            spans[tag]?.append(Span(start: start, count: count))
        }
    }
}

// MARK: - Microphone ring (real-time thread → processing thread)

/// Hands microphone audio from the I/O thread to the processing thread without allocating or waiting there.
final class MicRing: @unchecked Sendable {
    private let capacity = 1 << 16
    private let buffer: UnsafeMutablePointer<Float>
    private let lock = OSAllocatedUnfairLock()
    private let ready = DispatchSemaphore(value: 0)
    private var written = 0
    private var read = 0
    private var rate = 0.0

    init() {
        buffer = .allocate(capacity: capacity)
        buffer.initialize(repeating: 0, count: capacity)
    }

    deinit { buffer.deallocate() }

    func reset(rate: Double) {
        lock.lock()
        written = 0
        read = 0
        self.rate = rate
        lock.unlock()
    }

    func write(_ data: UnsafePointer<Float>, count: Int) {
        lock.lock()
        for k in 0..<count { buffer[(written + k) & (capacity - 1)] = data[k] }
        written += count
        // the processing thread fell behind by more than the ring: the oldest audio is lost
        if written - read > capacity { read = written - capacity }
        lock.unlock()
        ready.signal()
    }

    func waitForData() { _ = ready.wait(timeout: .now() + 0.2) }

    func wake() { ready.signal() }

    /// everything written since the last drain, and the rate it was recorded at
    func drain(into out: inout [Float]) -> Double {
        out.removeAll(keepingCapacity: true)
        // never allocate while the I/O thread may wait for the lock
        if out.capacity < capacity { out.reserveCapacity(capacity) }
        lock.lock()
        defer { lock.unlock() }
        let count = written - read
        for k in 0..<count { out.append(buffer[(read + k) & (capacity - 1)]) }
        read = written
        return rate
    }
}
