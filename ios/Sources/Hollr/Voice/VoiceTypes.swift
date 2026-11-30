import Foundation

// The interfaces between the packages of the on-device voice conversation (docs/live-local/SPEC.md §10.1).
// Listening (B) owns the audio engine – speech output (A) plays through its sink so echo cancellation hears it;
// the conversation (F) wires both to the brain (C) and the session.

enum VoiceLanguage: String, Codable, CaseIterable, Sendable {
    case de, en
}

/// What the listening engine reports, in order.
enum ListenEvent: Sendable {
    /// voice activity began (barge-in: duck at once, SPEC §7.1)
    case speechStarted
    /// the text of the utterance so far – may still change
    case partial(String)
    /// words were recognised in the current utterance (barge-in confirmed, SPEC §7.3)
    case wordsConfirmed(String)
    /// the utterance ended (SPEC §3); `certain` false = it ends on a continuation word: it stays open (more speech
    /// continues it), else a certain end with the same text follows at turnMaxSilenceMs
    case turnEnded(text: String, language: VoiceLanguage, certain: Bool)
    case levels(input: Float, output: Float)
    case failed(String)
}

/// Speech output goes through this – it is the echo reference of the microphone. PCM s16le, 24 kHz, mono.
protocol VoiceAudioSink: AnyObject {
    func enqueue(_ pcm: Data, tag: UUID)
    /// silent at once, queue emptied
    func flush()
    /// SPEC §2 duckGainDb
    func setDucked(_ ducked: Bool)
    /// samples of `tag` that actually reached the speaker
    func playedSamples(tag: UUID) -> Int
}

@MainActor
protocol ListeningEngine: AnyObject {
    var events: AsyncStream<ListenEvent> { get }
    var sink: VoiceAudioSink { get }
    /// nil = detect German/English per utterance
    func start(language: VoiceLanguage?) async throws
    func stop() async
    func setMuted(_ muted: Bool)
}

/// How much of an utterance the user really heard before it was cut off.
struct SpokenProgress: Equatable, Sendable {
    let id: UUID
    let spokenChars: Int
    let totalChars: Int
}

enum SpeechEvent: Sendable {
    case started(UUID)
    case finished(UUID)
    case interrupted(SpokenProgress)
    case failed(UUID, String)
}

@MainActor
protocol SpeechOutput: AnyObject {
    /// load the neural voice for `language` if its model is downloaded (else the system voice speaks)
    func prepare(language: VoiceLanguage) async
    /// SPEC §10: no neural voice speaks `language` – downloads the recommended model (or joins its running download);
    /// the task ends with true once it is on the device. nil = a model for `language` is there already.
    func fetchNeuralVoice(for language: VoiceLanguage) -> Task<Bool, Never>?
    /// a whole sentence as PCM (fillers are rendered ahead, SPEC §5)
    func render(_ text: String, language: VoiceLanguage) async throws -> Data
    /// streamed into the sink
    func speak(_ text: String, language: VoiceLanguage, id: UUID)
    /// pre-rendered PCM
    func play(_ pcm: Data, id: UUID)
    /// stop at once; what was heard of the utterance that played
    func stop() -> SpokenProgress?
    var events: AsyncStream<SpeechEvent> { get }
}
