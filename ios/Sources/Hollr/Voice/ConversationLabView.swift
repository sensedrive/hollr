#if DEBUG
import SwiftUI

/// Einstellungen › Über › Gesprächs-Test (debug builds, shown after a long press on „Build“): the listening of a local
/// conversation on its own, to try it on a real device – partials, turn ends, levels, and a test tone through the
/// echo-cancelled output for barge-in. It shows the SPEC §2 timings that can only be measured there.
struct ConversationLabView: View {
    @Environment(DictationSettings.self) private var settings
    /// one microphone: a running dictation keeps it
    @Environment(Dictator.self) private var dictator
    @State private var lab = ConversationLab()

    var body: some View {
        List {
            Group {
                Section {
                    Button(lab.running ? String(localized: "Stoppen") : String(localized: "Starten")) {
                        Task { await lab.toggle(settings, micTaken: dictator.isBusy) }
                    }
                    Toggle("Stumm", isOn: Binding(get: { lab.muted }, set: { lab.setMuted($0) }))
                        .disabled(!lab.running)
                    Button("Testton abspielen") { lab.playTone() }
                        .disabled(!lab.running)
                    meter(String(localized: "Mikrofon"), lab.input)
                    meter(String(localized: "Ausgabe"), lab.output)
                } footer: {
                    Text("Sprich während des Testtons: Deine Stimme senkt ihn ab, erkannte Worte stoppen ihn.")
                        .font(Typo.sm).foregroundStyle(Theme.dim)
                }
                Section {
                    Text(verbatim: lab.partial.isEmpty ? "–" : lab.partial)
                    timing(String(localized: "Stille → Satzende"), lab.turnEndMs)
                    timing(String(localized: "Stimme → Worte erkannt"), lab.confirmMs)
                    timing(String(localized: "Absenken (Rampe)"), lab.rampMs)
                    timing(String(localized: "Testton gehört bis Stopp"), lab.heardMs)
                }
                Section {
                    ForEach(lab.log.reversed()) { line in
                        Text(verbatim: line.text).font(Typo.monoSmall)
                    }
                } header: {
                    SectionHeader(title: String(localized: "Ereignisse"))
                }
            }
            .listRowBackground(Theme.card)
        }
        .themedList()
        .navigationTitle("Gesprächs-Test")
        .onDisappear { Task { await lab.stop() } }
    }

    private func meter(_ label: String, _ level: Float) -> some View {
        LabeledContent(label) {
            // RMS 0.12 (loud speech) fills the bar
            ProgressView(value: min(Double(level) * 8, 1)).frame(width: 140)
        }
    }

    private func timing(_ label: String, _ ms: Double?) -> some View {
        LabeledContent(label) {
            Text(verbatim: ms.map { "\(Int($0.rounded())) ms" } ?? "–").monospacedDigit().foregroundStyle(Theme.muted)
        }
    }
}

@MainActor
@Observable
final class ConversationLab {
    struct Line: Identifiable {
        let id = UUID()
        let text: String
    }

    private(set) var running = false
    private(set) var muted = false
    private(set) var partial = ""
    private(set) var input: Float = 0
    private(set) var output: Float = 0
    private(set) var turnEndMs: Double?
    private(set) var confirmMs: Double?
    private(set) var rampMs: Double?
    private(set) var heardMs: Double?
    private(set) var log: [Line] = []

    private var listener: Listener?
    private var consumer: Task<Void, Never>?
    private var restore: Task<Void, Never>?
    private var tone: UUID?
    private var onsetAt: Date?
    private let opened = Date()

    /// `micTaken`: a dictation runs – it, or a conversation, keeps the one microphone and its audio session
    func toggle(_ settings: DictationSettings, micTaken: Bool) async {
        if running { await stop() } else { await start(settings, micTaken: micTaken) }
    }

    private func start(_ settings: DictationSettings, micTaken: Bool) async {
        guard Conversation.current == nil, !micTaken else {
            add("error: " + String(localized: "Ein Gespräch oder Diktat benutzt das Mikrofon – erst beenden."))
            return
        }
        let listener = Listener(settings: settings)
        self.listener = listener
        consumer = Task { [weak self] in
            for await event in listener.events { self?.handle(event) }
        }
        do {
            try await listener.start(language: nil)
            running = true
            add("start")
        } catch {
            add("error: \(error.localizedDescription)")
            consumer?.cancel()
            self.listener = nil
        }
    }

    func stop() async {
        consumer?.cancel()
        restore?.cancel()
        await listener?.stop()
        listener = nil
        running = false
        muted = false
    }

    func setMuted(_ on: Bool) {
        muted = on
        listener?.setMuted(on)
    }

    func playTone() {
        guard let listener else { return }
        let tag = UUID()
        tone = tag
        heardMs = nil
        listener.sink.flush()
        listener.sink.setDucked(false)
        listener.sink.enqueue(Self.tone(seconds: 6), tag: tag)
    }

    private func handle(_ event: ListenEvent) {
        switch event {
        case .levels(let input, let output):
            self.input = input
            self.output = output
        case .speechStarted:
            onsetAt = Date()
            add("speechStarted")
            guard let listener, listener.audio.isPlaying else { break }
            listener.sink.setDucked(true)
            // no words: back to full volume (SPEC §7.2) – words need bargeConfirmMs of speech plus one transcription
            restore?.cancel()
            restore = Task { [weak self] in
                try? await Task.sleep(for: .seconds(1))
                guard !Task.isCancelled else { return }
                self?.listener?.sink.setDucked(false)
                self?.add("restored")
            }
        case .wordsConfirmed(let text):
            restore?.cancel()
            confirmMs = onsetAt.map { Date().timeIntervalSince($0) * 1000 }
            add("wordsConfirmed: \(text)")
            if let listener, let tone, listener.audio.isPlaying {
                listener.sink.flush()
                listener.sink.setDucked(false)
                heardMs = Double(listener.sink.playedSamples(tag: tone)) / ConversationAudio.playRate * 1000
            }
        case .partial(let text):
            partial = text
        case .turnEnded(let text, let language, let certain):
            turnEndMs = listener?.lastTurnEndMs
            add("turnEnded \(language.rawValue) \(certain ? "certain" : "uncertain"): \(text)")
            partial = ""
        case .failed(let message):
            add("failed: \(message)")
        }
        if let ramp = listener?.audio.lastRampMs { rampMs = ramp }
    }

    private func add(_ text: String) {
        let ms = Int(Date().timeIntervalSince(opened) * 1000)
        log.append(Line(text: "+\(ms) \(text)"))
        if log.count > 60 { log.removeFirst() }
    }

    /// 440 Hz, PCM s16le 24 kHz mono
    private static func tone(seconds: Double) -> Data {
        let count = Int(ConversationAudio.playRate * seconds)
        var data = Data(capacity: count * 2)
        for i in 0..<count {
            let v = Int16(sin(2 * Double.pi * 440 * Double(i) / ConversationAudio.playRate) * 8000)
            withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) }
        }
        return data
    }
}
#endif
