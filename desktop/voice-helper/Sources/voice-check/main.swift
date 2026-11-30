import Foundation
import VoiceAudioEngine

// Manual check of the voice audio on a real Mac (not bundled): `swift run -c release voice-check`.
// Plays a 1 kHz tone through the default output – use the built-in speakers, not headphones, so the microphone
// hears it – and prints:
//   1. mic frames: count, rate and the longest gap between them (they should come every 20 ms)
//   2. echo: mic level during the tone with voice processing (echo cancellation) and without it
//   3. duck: time from setDucked(true) until the microphone hears the tone 18 dB quieter (without voice
//      processing, so the tone is audible); an upper bound, it includes the speaker → mic → tap path

final class Recorder {
    private let lock = NSLock()
    private var frames: [(t: Double, rms: Double)] = []

    func add(_ frame: [Int16]) {
        let sum = frame.reduce(0.0) { $0 + Double($1) * Double($1) }
        let rms = (sum / Double(frame.count)).squareRoot() / 32_768
        lock.lock()
        frames.append((now(), rms))
        lock.unlock()
    }

    func between(_ from: Double, _ to: Double) -> [(t: Double, rms: Double)] {
        lock.lock()
        defer { lock.unlock() }
        return frames.filter { $0.t >= from && $0.t < to }
    }
}

let start = Date()
func now() -> Double { Date().timeIntervalSince(start) }
func dB(_ rms: Double) -> String { String(format: "%.1f dBFS", 20 * log10(max(rms, 1e-9))) }
func level(_ frames: [(t: Double, rms: Double)]) -> Double {
    guard !frames.isEmpty else { return 0 }
    return (frames.reduce(0.0) { $0 + $1.rms * $1.rms } / Double(frames.count)).squareRoot()
}
func wait(_ seconds: Double) { Thread.sleep(forTimeInterval: seconds) }

/// 1 kHz at -10 dBFS, 24 kHz s16
func tone(seconds: Double) -> [Int16] {
    let n = Int(seconds * VoiceAudioEngine.playRate)
    return (0..<n).map { Int16(0.316 * 32_767 * sin(2 * .pi * 1_000 * Double($0) / VoiceAudioEngine.playRate)) }
}

func run(voiceProcessing: Bool) throws -> (silence: Double, tone: Double, recorder: Recorder, engine: VoiceAudioEngine) {
    let rec = Recorder()
    let engine = VoiceAudioEngine(voiceProcessing: voiceProcessing) { print("failure:", $0) }
    try engine.start(onFrame: rec.add)
    // voice processing adapts during the first second
    wait(1.5)
    let s0 = now()
    wait(1.0)
    let silence = level(rec.between(s0, now()))
    engine.enqueue(tone(seconds: 3), tag: 1)
    wait(0.5)
    let t0 = now()
    wait(2.0)
    let toneLevel = level(rec.between(t0, now()))
    wait(0.6)
    return (silence, toneLevel, rec, engine)
}

do {
    print("1. mic frames (voice processing on)")
    let rec = Recorder()
    let engine = VoiceAudioEngine { print("failure:", $0) }
    try engine.start(onFrame: rec.add)
    wait(1.0)
    let from = now()
    wait(3.0)
    let frames = rec.between(from, now())
    engine.stop()
    let gaps = zip(frames.dropFirst(), frames).map { ($0.t - $1.t) * 1000 }
    print(String(format: "   %d frames in 3 s = %.1f/s (expected 50), longest gap %.0f ms",
                 frames.count, Double(frames.count) / 3, gaps.max() ?? 0))

    print("2. echo: 1 kHz tone through the speaker")
    let on = try run(voiceProcessing: true)
    on.engine.stop()
    // a plain engine right after a voice-processing one sees no output format for a moment (-10875)
    wait(2.0)
    let off = try run(voiceProcessing: false)
    print("   voice processing on:  silence \(dB(on.silence)), tone \(dB(on.tone))")
    print("   voice processing off: silence \(dB(off.silence)), tone \(dB(off.tone))")
    print(String(format: "   echo cancellation takes the tone down by %.1f dB",
                 20 * log10(max(off.tone, 1e-9) / max(on.tone, 1e-9))))

    print("3. duck latency (voice processing off)")
    let duckRec = Recorder()
    off.engine.stop()
    try off.engine.start(onFrame: duckRec.add)
    wait(1.0)
    var latencies: [Double] = []
    for round in 1...5 {
        off.engine.setDucked(false)
        off.engine.enqueue(tone(seconds: 2.5), tag: UInt64(10 + round))
        wait(1.2)
        let before = level(duckRec.between(now() - 0.4, now()))
        let duckAt = now()
        off.engine.setDucked(true)
        wait(0.8)
        let after = duckRec.between(duckAt, now())
        // the tone 10 dB down counts as ducked (the full step is 18 dB)
        if let first = after.first(where: { $0.rms < before / 3.16 }) {
            latencies.append((first.t - duckAt) * 1000)
            print(String(format: "   round %d: %.0f ms (level %@ → %@)", round, (first.t - duckAt) * 1000,
                         dB(before), dB(level(after.suffix(10)))))
        } else {
            print("   round \(round): no drop heard (level \(dB(before)) – is the output the built-in speaker?)")
        }
        off.engine.flush()
        wait(0.3)
    }
    off.engine.stop()
    if !latencies.isEmpty {
        print(String(format: "   median %.0f ms, max %.0f ms (SPEC duckDeadlineMs 200)",
                     latencies.sorted()[latencies.count / 2], latencies.max()!))
    }
} catch {
    print("failed:", error.localizedDescription)
    exit(1)
}
