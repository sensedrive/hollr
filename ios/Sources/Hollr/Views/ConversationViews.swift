import SwiftUI

/// SPEC §12: a sentence of the local conversation in the chat – quieter than omp's entries, only on this device.
struct VoiceLineRow: View {
    let line: VoiceLine

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            if line.speaker == .user { Spacer(minLength: Gap.xxl) }
            Image(systemName: icon).font(Typo.xs)
            Text(line.text).font(Typo.sm).italic()
            if line.speaker == .hollr { Spacer(minLength: Gap.xxl) }
        }
        .foregroundStyle(line.speaker == .notice ? Theme.warn : Theme.dim)
        .frame(maxWidth: .infinity, alignment: line.speaker == .notice ? .center : .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibility)
    }

    private var icon: String {
        switch line.speaker {
        case .user: "mic"
        case .hollr: line.cut ? "speaker.slash" : "speaker.wave.2"
        case .notice: "info.circle"
        }
    }

    private var accessibility: String {
        switch line.speaker {
        case .user: String(localized: "Du hast gesagt: \(line.text)")
        case .hollr: String(localized: "Hollr hat gesagt: \(line.text)")
        case .notice: line.text
        }
    }
}

/// Where the conversation's sentences go in the chat: below the entry that was last when they were said.
struct VoiceLineLayout {
    /// said before omp's first entry
    private(set) var leading: [VoiceLine] = []
    private(set) var after: [String: [VoiceLine]] = [:]
    /// their entry is no longer shown
    private(set) var trailing: [VoiceLine] = []

    init(_ lines: [VoiceLine], visible: [TimelineItem]) {
        guard !lines.isEmpty else { return }
        let shown = Set(visible.map(\.id))
        for line in lines {
            guard let anchor = line.after else {
                leading.append(line)
                continue
            }
            if shown.contains(anchor) { after[anchor, default: []].append(line) } else { trailing.append(line) }
        }
    }
}

extension Conversation {
    /// the state's colour: muted, busy (omp or the model), talking
    var color: Color {
        if muted { return Theme.warn }
        switch phase {
        case .starting, .ending, .ended: return Theme.accent
        case .acknowledging, .waiting: return Theme.work
        case .listening, .interrupted, .speaking: return Theme.live
        }
    }

    /// "hört zu" – or "Mikro aus"
    var stateLabel: String { muted ? String(localized: "Mikro aus") : phase.label }
}

/// The running local conversation inside the composer card (like the /live strip): state, mute, end.
struct ConversationStrip: View {
    let conversation: Conversation

    var body: some View {
        HStack(spacing: Gap.m) {
            LevelBars(level: conversation.muted ? 0 : max(conversation.inputLevel * 6, conversation.outputLevel * 4),
                      color: conversation.color)
            VStack(alignment: .leading, spacing: 1) {
                Text("Gespräch").font(Typo.lg)
                Text(conversation.partial.isEmpty ? conversation.stateLabel : conversation.partial)
                    .font(Typo.sm).foregroundStyle(conversation.color).lineLimit(1).truncationMode(.head)
            }
            Spacer()
            Button { conversation.setMuted(!conversation.muted) } label: {
                Image(systemName: conversation.muted ? "mic.slash" : HIcon.mic.symbol)
                    .font(.system(size: 16, weight: .medium))
                    .frame(width: 40, height: 40)
                    .background(conversation.muted ? Theme.warn : Theme.wash(0.1), in: Circle())
                    .foregroundStyle(conversation.muted ? Theme.onAccent : Theme.fg)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(conversation.muted ? String(localized: "Mikrofon an") : String(localized: "Mikrofon aus"))
            Button { conversation.end() } label: {
                Image(systemName: "phone.down")
                    .font(.system(size: 16, weight: .medium))
                    .frame(width: 40, height: 40)
                    .background(Theme.red, in: Circle())
                    .foregroundStyle(Theme.onAccent)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Gespräch beenden")
        }
        .padding(.bottom, 2)
    }
}

/// Einstellungen › Live (SPEC §11): mode, the conversation's behaviour and its voice.
struct LiveSettingsView: View {
    @Environment(DictationSettings.self) private var dictation
    @AppStorage(LiveSettings.modeKey) private var mode = LiveSettings.Mode.local.rawValue
    @AppStorage(LiveSettings.narrationKey) private var narration = false
    @AppStorage(LiveSettings.fillersKey) private var fillers = true
    @AppStorage(LiveSettings.summaryKey) private var summary = SummaryLength.short.rawValue
    @AppStorage(LiveSettings.speedKey) private var speed = 1.0

    var body: some View {
        let reason = LiveSettings.unavailableReason(dictation)
        List {
            Group {
                modeSection(reason)
                conversationSection
                voiceSection
                PhononModelSection()
            }
            .listRowBackground(Theme.card)
        }
        .labelStyle(.settings)
        .themedList()
        .navigationTitle("Live")
    }

    private func modeSection(_ reason: String?) -> some View {
        // unavailable here: /live is what runs, whatever is stored
        let effective = reason == nil ? mode : LiveSettings.Mode.live.rawValue
        return Section {
            modeRow(.local, title: String(localized: "Lokal"), detail: String(localized: "Hollr hört zu und spricht auf dem Gerät, verstanden wird über deinen Server"),
                    selected: effective == LiveSettings.Mode.local.rawValue, enabled: reason == nil)
            modeRow(.live, title: "/live", detail: String(localized: "omp /live auf dem Server"),
                    selected: effective == LiveSettings.Mode.live.rawValue, enabled: true)
        } header: {
            SectionHeader(title: String(localized: "Modus"))
        } footer: {
            Text(reason ?? String(localized: "Lokal: Erkennen und Sprechen laufen auf dem Gerät, verstanden wird mit Claude Haiku über omp auf deinem Server – omp bekommt nur deine Aufträge. Kann der Server das noch nicht, startet /live."))
                .font(Typo.sm).foregroundStyle(reason == nil ? Theme.dim : Theme.warn)
        }
    }

    private func modeRow(_ value: LiveSettings.Mode, title: String, detail: String, selected: Bool, enabled: Bool) -> some View {
        Button { mode = value.rawValue } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: title).foregroundStyle(Theme.fg)
                    Text(detail).font(Typo.sm).foregroundStyle(Theme.muted)
                }
                Spacer()
                if selected { Image(systemName: "checkmark").foregroundStyle(Theme.accent) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.45)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var conversationSection: some View {
        Section {
            Toggle(isOn: $narration) {
                Label("Zwischenstände", systemImage: "text.badge.checkmark")
            }
            Toggle(isOn: $fillers) {
                Label("Füllsätze", systemImage: "ellipsis.bubble")
            }
            Picker(selection: $summary) {
                Text("Kurz").tag(SummaryLength.short.rawValue)
                Text("Mittel").tag(SummaryLength.medium.rawValue)
            } label: {
                Label("Zusammenfassung", systemImage: "text.alignleft")
            }
        } header: {
            SectionHeader(title: String(localized: "Gespräch (Lokal)"))
        } footer: {
            Text("Zwischenstände (standardmäßig aus): was omp gerade tut, höchstens alle 15 Sekunden. Füllsätze: „Okay, mach ich.“ sofort nach deinem Satz. Zusammenfassung: wenn omp fertig ist, kurz (1–3 Sätze) oder mittel (4–6). „Lies vor“ liest die ganze Antwort.")
                .font(Typo.sm).foregroundStyle(Theme.dim)
        }
    }

    private var voiceSection: some View {
        Section {
            ForEach(VoiceLanguage.allCases, id: \.self) { VoicePicker(language: $0) }
            HStack(spacing: Gap.m) {
                Label("Tempo", systemImage: "speedometer")
                Slider(value: $speed, in: 0.8...1.4, step: 0.1)
                    .tint(Theme.accent)
                    .accessibilityLabel("Tempo")
                    .accessibilityValue(Text(verbatim: String(format: "%.1f×", speed)))
                Text(verbatim: String(format: "%.1f×", speed)).font(Typo.monoSmall).monospacedDigit().foregroundStyle(Theme.muted)
            }
        } header: {
            SectionHeader(title: String(localized: "Sprechen"))
        } footer: {
            Text("Die Stimmen kommen mit dem Phonon-Modell der Sprache. Ohne Modell spricht die Systemstimme.")
                .font(Typo.sm).foregroundStyle(Theme.dim)
        }
    }
}

/// The Phonon voice of one language (SPEC §11): the model's default or one of its voices of that language.
private struct VoicePicker: View {
    let language: VoiceLanguage
    @AppStorage private var voice: String
    private var models = PhononModels.shared

    init(language: VoiceLanguage) {
        self.language = language
        _voice = AppStorage(wrappedValue: "", LiveSettings.voiceKey(language))
    }

    var body: some View {
        // read for observation: a download or delete changes which voices there are
        let _ = models.revision
        let voices = models.voices(for: language)
        let title = language == .de ? String(localized: "Stimme Deutsch") : String(localized: "Stimme Englisch")
        if voices.isEmpty {
            LabeledContent(title) {
                Text("Systemstimme").foregroundStyle(Theme.muted)
            }
        } else {
            Picker(title, selection: $voice) {
                Text("Standard").tag("")
                ForEach(voices) { Text(verbatim: $0.name).tag($0.name) }
            }
        }
    }
}
