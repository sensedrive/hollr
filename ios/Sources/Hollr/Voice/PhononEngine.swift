import Foundation
import PhononCore

/// One loaded Phonon model (Gradium's on-device TTS) through the C API of desktop/phonon-core
/// (PhononCore.xcframework, ios/scripts/build-phonon.sh). Synthesis runs on the engine's own serial queue, one
/// request after the other; the audio arrives while it is generated as 24 kHz mono s16.
final class PhononEngine: @unchecked Sendable {
    /// `<Application Support>/speech/models/<id>`
    let folder: URL
    private let handle: UnsafeMutableRawPointer
    private let queue = DispatchQueue(label: "app.hollr.phonon", qos: .userInitiated)

    /// One request's stop flag: Rust reads it atomically before every chunk, so a set flag ends the generation with
    /// the next one. Set only through phonon_stop_set (an atomic store) – the engine's queue reads it meanwhile.
    final class Stop: @unchecked Sendable {
        fileprivate let flag = UnsafeMutablePointer<Int32>.allocate(capacity: 1)
        /// before the flag is handed to the engine's queue
        init() { flag.initialize(to: 0) }
        func stop() { phonon_stop_set(flag) }
        deinit { flag.deallocate() }
    }

    private init(folder: URL, handle: UnsafeMutableRawPointer) {
        self.folder = folder
        self.handle = handle
    }

    deinit { phonon_free(handle) }

    /// Loads (a few hundred ms: the weights are quantized on load) off the caller's thread.
    static func load(folder: URL) async throws -> PhononEngine {
        try await Task.detached(priority: .userInitiated) {
            var err: UnsafeMutablePointer<CChar>?
            guard let handle = phonon_load(folder.path, &err) else { throw PhononError(taking: err) }
            return PhononEngine(folder: folder, handle: handle)
        }.value
    }

    /// The voice `language` reads with: the catalog's first voice of that language the model has; nil = its default.
    func defaultVoice(_ language: VoiceLanguage) -> String? {
        guard let name = phonon_default_voice(handle, language.rawValue) else { return nil }
        defer { phonon_string_free(name) }
        return String(cString: name)
    }

    /// Speaks `text` in `voice` at `speed` (1 = normal); `chunk` gets the PCM on the engine's queue while it is
    /// generated. True when it ran to the end, false when `stop` cut it short.
    func synthesize(_ text: String, voice: String?, speed: Float, stop: Stop, chunk: @escaping (Data) -> Void) async throws -> Bool {
        let sink = ChunkSink(chunk)
        return try await withCheckedThrowingContinuation { continuation in
            // holds the engine: the model is freed only after its last request
            queue.async { [self] in
                var err: UnsafeMutablePointer<CChar>?
                let ctx = Unmanaged.passUnretained(sink).toOpaque()
                let result = withExtendedLifetime(sink) {
                    phonon_synth(self.handle, text, voice, speed, ctx, { ctx, pcm, samples in
                        guard let ctx, let pcm, samples > 0 else { return }
                        Unmanaged<ChunkSink>.fromOpaque(ctx).takeUnretainedValue().chunk(Data(bytes: pcm, count: samples * 2))
                    }, stop.flag, &err)
                }
                switch result {
                case 0: continuation.resume(returning: true)
                case 1: continuation.resume(returning: false)
                default: continuation.resume(throwing: PhononError(taking: err))
                }
            }
        }
    }

    /// The closure behind the C callback's context pointer; only touched on the engine's queue.
    private final class ChunkSink: @unchecked Sendable {
        let chunk: (Data) -> Void
        init(_ chunk: @escaping (Data) -> Void) { self.chunk = chunk }
    }
}

struct PhononError: LocalizedError {
    let message: String
    var errorDescription: String? { message }

    /// Takes over an error string of the C API (and frees it).
    init(taking err: UnsafeMutablePointer<CChar>?) {
        if let err {
            message = String(cString: err)
            phonon_string_free(err)
        } else {
            message = String(localized: "Phonon ist fehlgeschlagen.")
        }
    }
}
