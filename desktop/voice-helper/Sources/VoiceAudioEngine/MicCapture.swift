import AVFoundation
import os

/// Gets the (echo-cancelled) microphone off the audio thread in small steps. An input tap would be simpler, but it
/// delivers 100 ms blocks whatever size is asked for – too late for barge-in (SPEC §2 duckDeadlineMs). The sink node
/// runs on the real-time thread with every hardware buffer (~12 ms): it only copies the first channel into a ring;
/// a 10 ms timer takes it from there, converts to 16 kHz s16 and hands out 20 ms frames.
final class MicCapture {
    let sink: AVAudioSinkNode
    private let ring: Ring
    /// created on start: a dispatch source must not be released before it ran
    private var timer: DispatchSourceTimer?
    private let converter: AVAudioConverter
    private let block: AVAudioPCMBuffer
    private let micFormat: AVAudioFormat
    private var pending: [Int16] = []
    private let deliver: ([Int16]) -> Void

    init(inputRate: Double, deliver: @escaping ([Int16]) -> Void) throws {
        guard let monoIn = AVAudioFormat(standardFormatWithSampleRate: inputRate, channels: 1),
              let micFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: VoiceAudioEngine.micRate,
                                            channels: 1, interleaved: true),
              let converter = AVAudioConverter(from: monoIn, to: micFormat)
        else { throw VoiceAudioEngine.Failure.format("\(inputRate) Hz → 16 kHz s16") }
        // one second: the timer would have to stall that long to lose audio
        let ring = Ring(capacity: Int(inputRate))
        guard let block = AVAudioPCMBuffer(pcmFormat: monoIn, frameCapacity: AVAudioFrameCount(ring.capacity)) else {
            throw VoiceAudioEngine.Failure.format("buffer")
        }
        self.ring = ring
        self.converter = converter
        self.block = block
        self.micFormat = micFormat
        self.deliver = deliver
        pending.reserveCapacity(VoiceAudioEngine.micFrameSamples * 8)
        // voice processing on a Mac with a microphone array reports several channels; the cleaned voice is the first
        sink = AVAudioSinkNode { _, frames, list in
            let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: list))
            if let data = buffers.first?.mData {
                ring.write(data.assumingMemoryBound(to: Float.self), count: Int(frames))
            }
            return noErr
        }
    }

    func start() {
        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "app.hollr.voice.mic", qos: .userInteractive))
        timer.schedule(deadline: .now(), repeating: .milliseconds(10), leeway: .milliseconds(2))
        timer.setEventHandler { [weak self] in self?.drain() }
        timer.resume()
        self.timer = timer
    }

    /// after the engine stopped
    func stop() { timer?.cancel() }

    private func drain() {
        let n = ring.read(into: block.floatChannelData![0], max: Int(block.frameCapacity))
        guard n > 0 else { return }
        block.frameLength = AVAudioFrameCount(n)
        let capacity = AVAudioFrameCount(Double(n) * VoiceAudioEngine.micRate / block.format.sampleRate) + 64
        guard let out = AVAudioPCMBuffer(pcmFormat: micFormat, frameCapacity: capacity) else { return }
        var given = false
        var error: NSError?
        converter.convert(to: out, error: &error) { [block] _, status in
            if given {
                status.pointee = .noDataNow
                return nil
            }
            given = true
            status.pointee = .haveData
            return block
        }
        guard error == nil, let samples = out.int16ChannelData?[0] else { return }
        pending.append(contentsOf: UnsafeBufferPointer(start: samples, count: Int(out.frameLength)))
        let size = VoiceAudioEngine.micFrameSamples
        var at = 0
        while pending.count - at >= size {
            deliver(Array(pending[at..<at + size]))
            at += size
        }
        pending.removeFirst(at)
    }
}

/// Single writer (the audio thread) and single reader. The writer never waits: if the reader holds the lock it drops
/// that buffer rather than block the thread that also plays Hollr's voice.
private final class Ring {
    let capacity: Int
    private let samples: UnsafeMutablePointer<Float>
    private let lock: UnsafeMutablePointer<os_unfair_lock>
    /// total samples written / read; read trails write by at most `capacity`
    private let counters: UnsafeMutablePointer<Int>

    init(capacity: Int) {
        self.capacity = capacity
        samples = .allocate(capacity: capacity)
        lock = .allocate(capacity: 1)
        lock.initialize(to: os_unfair_lock())
        counters = .allocate(capacity: 2)
        counters.initialize(repeating: 0, count: 2)
    }

    deinit {
        samples.deallocate()
        lock.deallocate()
        counters.deallocate()
    }

    func write(_ data: UnsafePointer<Float>, count: Int) {
        guard os_unfair_lock_trylock(lock) else { return }
        let n = min(count, capacity)
        var w = counters[0]
        for i in (count - n)..<count {
            samples[w % capacity] = data[i]
            w += 1
        }
        counters[0] = w
        // the reader fell more than a second behind: the oldest audio goes
        if w - counters[1] > capacity { counters[1] = w - capacity }
        os_unfair_lock_unlock(lock)
    }

    func read(into out: UnsafeMutablePointer<Float>, max: Int) -> Int {
        os_unfair_lock_lock(lock)
        defer { os_unfair_lock_unlock(lock) }
        var r = counters[1]
        let n = min(counters[0] - r, max)
        for i in 0..<n {
            out[i] = samples[r % capacity]
            r += 1
        }
        counters[1] = r
        return n
    }
}
