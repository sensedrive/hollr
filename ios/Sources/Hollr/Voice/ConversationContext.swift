import Foundation

/// A session the conversation can switch to or ask about: an open omp pane or a past chat (SPEC §8.3).
struct VoiceSession: Equatable, Identifiable, Sendable {
    /// the agent id ("serverUUID|pane") of an open one; the host's own key for a past chat
    let id: String
    let title: String
    /// working | blocked | idle | done; nil for a past chat
    let status: String?
    var isOpen: Bool { status != nil }
}

/// What the conversation reads from omp's timeline (SPEC §6, §8.2) – pure, so the rules are testable.
enum ConversationContext {
    /// SPEC §6: the running todo phase (the one with an in_progress task) and the intent of the running tool
    static func step(_ timeline: Timeline) -> BrainStep {
        BrainStep(phase: runningPhase(timeline)?.name, intent: timeline.workingLabel)
    }

    static func runningPhase(_ timeline: Timeline) -> TodoPhase? {
        timeline.todo?.first { $0.tasks.contains { $0.status == "in_progress" } }
    }

    /// omp's open question: the ask's id and its questions
    static func pendingAsk(_ timeline: Timeline?) -> (id: String, questions: [AskQuestion])? {
        for item in (timeline?.items ?? []).reversed() {
            if case let .ask(id, questions, _, pending) = item { return pending ? (id, questions) : nil }
        }
        return nil
    }

    /// omp's last answer in Markdown (the last text it wrote)
    static func lastAnswer(_ timeline: Timeline?) -> String? {
        for item in (timeline?.items ?? []).reversed() {
            if case let .text(_, text) = item, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return text }
        }
        return nil
    }

    /// The answer of the latest turn: text after the last user message – nil when omp wrote none.
    static func turnAnswer(_ timeline: Timeline?) -> String? {
        for item in (timeline?.items ?? []).reversed() {
            switch item {
            case .user: return nil
            case let .text(_, text) where !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty: return text
            default: continue
            }
        }
        return nil
    }

    /// omp's visible texts after the last user message, the last `BrainContext.progressCount`, oldest first, prepared
    /// for speech and cut to `BrainContext.progressTextLimit` – the turn's progress as silent context.
    static func progress(_ timeline: Timeline?) -> [String] {
        var texts: [String] = []
        for item in (timeline?.items ?? []).reversed() {
            if case .user = item { break }
            guard case let .text(_, text) = item else { continue }
            let spoken = Speakable.shortened(Speakable.text(text), limit: BrainContext.progressTextLimit)
            guard !spoken.isEmpty else { continue }
            texts.append(spoken)
            if texts.count == BrainContext.progressCount { break }
        }
        return texts.reversed()
    }

    /// The id of the last user message – the turn an answer belongs to (SPEC §8.4); nil when there is none.
    static func lastUserId(_ timeline: Timeline?) -> String? {
        for item in (timeline?.items ?? []).reversed() {
            if case let .user(id, _, _, _) = item { return id }
        }
        return nil
    }

    /// working | blocked | idle | done
    static func status(_ timeline: Timeline?, fallback: String) -> String {
        if pendingAsk(timeline) != nil { return "blocked" }
        if timeline?.running == true { return "working" }
        let status = timeline?.status ?? fallback
        // a turn that ended counts as working until the server's status caught up
        return status == "working" ? "idle" : status
    }

    static func questions(_ asks: [AskQuestion]) -> [BrainQuestion] {
        asks.map { BrainQuestion(question: $0.question, options: $0.options, recommended: $0.recommended, multi: $0.multi) }
    }

    /// SPEC §8.2
    static func brain(title: String, timeline: Timeline?, fallbackStatus: String, others: [VoiceSession]) -> BrainContext {
        var context = BrainContext(sessionTitle: title, status: status(timeline, fallback: fallbackStatus))
        if let timeline {
            if let phase = runningPhase(timeline) {
                context.phase = phase.name
                context.todoDone = phase.done
                context.todoTotal = phase.tasks.count
            }
            context.intent = timeline.workingLabel
        }
        context.ask = questions(pendingAsk(timeline)?.questions ?? [])
        context.lastAnswer = lastAnswer(timeline).map { Speakable.shortened(Speakable.text($0), limit: BrainContext.lastAnswerLimit) }
        context.progress = progress(timeline)
        context.sessions = others.map { "\($0.title) (\($0.status ?? "closed"))" }
        return context
    }

    /// The brain's picks (0-based) as the server's answer: one AskPick per question, every question answered.
    static func askPicks(_ picks: [BrainPick], questions: [AskQuestion], language: VoiceLanguage) throws -> [AskPick] {
        var out = Array(repeating: AskPick(), count: questions.count)
        for pick in picks where out.indices.contains(pick.question) {
            if let option = pick.option { out[pick.question].options.insert(option) }
            if let text = pick.text?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
                out[pick.question].text = text
            }
        }
        let missing = out.indices.filter { out[$0].options.isEmpty && out[$0].text.isEmpty }.map { $0 + 1 }
        guard missing.isEmpty else {
            let list = missing.map(String.init).joined(separator: ", ")
            throw ConversationError(Phrase.questionsOpen.text(language, list))
        }
        return out
    }

    // MARK: Spoken status

    /// get_status / session_status: the state as short sentences for the model to put into words.
    static func statusText(_ context: BrainContext, language: VoiceLanguage) -> String {
        let de = language == .de
        let states: [String: (String, String)] = [
            "working": ("arbeitet", "is working"), "blocked": ("wartet auf dich", "is waiting for you"),
            "idle": ("ist fertig und wartet", "is done and idle"), "done": ("ist fertig", "is done"),
        ]
        let state = states[context.status].map { de ? $0.0 : $0.1 } ?? context.status
        var lines = [de ? "„\(context.sessionTitle)“: omp \(state)." : "\"\(context.sessionTitle)\": omp \(state)."]
        if let phase = context.phase {
            lines.append(de ? "Phase „\(phase)“, \(context.todoDone) von \(context.todoTotal) erledigt."
                            : "Phase \"\(phase)\", \(context.todoDone) of \(context.todoTotal) done.")
        }
        if let intent = context.intent { lines.append((de ? "Gerade: " : "Right now: ") + intent + ".") }
        if !context.ask.isEmpty {
            lines.append(BrainText.spokenAsk(context.ask, language: language))
        } else if let answer = context.lastAnswer, context.status != "working" {
            lines.append((de ? "Letzte Antwort: " : "Last answer: ") + Speakable.shortened(answer, limit: 400))
        }
        return lines.joined(separator: " ")
    }
}

/// An error the conversation says as it is.
struct ConversationError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

/// SPEC §8.3 switch_session / session_status: a session by its name as the user said it, unscharf.
enum SessionMatch: Equatable {
    case one(VoiceSession)
    case none
    case several([VoiceSession])

    /// words that only say "a session" ("Wechsel zum Login-Chat")
    private static let noise: Set<String> = [
        "zu", "zum", "zur", "der", "die", "das", "den", "dem", "chat", "sitzung", "session", "im", "in", "mit", "auf", "bei",
        "the", "to", "on", "with", "a", "an",
    ]

    static func find(_ name: String, in sessions: [VoiceSession]) -> SessionMatch {
        let wanted = words(name)
        guard !wanted.isEmpty else { return .none }
        let scored = sessions.map { ($0, score(wanted, words($0.title))) }.filter { $0.1 > 0 }
        guard let best = scored.map(\.1).max() else { return .none }
        var top = scored.filter { $0.1 == best }.map(\.0)
        // the same title open and as a past chat: the open one
        if top.count > 1, top.contains(where: \.isOpen) { top = top.filter(\.isOpen) }
        return top.count == 1 ? .one(top[0]) : .several(top)
    }

    private static func words(_ text: String) -> [String] {
        let folded = text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
        return BrainText.normalized(folded.replacingOccurrences(of: "-", with: " ").replacingOccurrences(of: "_", with: " "))
            .split(separator: " ").map(String.init).filter { !noise.contains($0) }
    }

    /// 3 = same words, 2 = the name inside the title, 1 = most of its words begin title words
    private static func score(_ wanted: [String], _ title: [String]) -> Int {
        guard !title.isEmpty else { return 0 }
        if wanted == title { return 3 }
        if " \(title.joined(separator: " ")) ".contains(" \(wanted.joined(separator: " ")) ") { return 2 }
        let hits = wanted.filter { word in title.contains { Self.close(word, $0) } }.count
        return hits * 2 >= wanted.count + 1 || hits == wanted.count ? 1 : 0
    }

    /// the same word, one the start of the other ("Login" – "Logins"), or part of a compound ("Liste" – "Chatliste")
    private static func close(_ word: String, _ titleWord: String) -> Bool {
        if word == titleWord { return true }
        guard min(word.count, titleWord.count) >= 3 else { return false }
        return titleWord.hasPrefix(word) || word.hasPrefix(titleWord) || (word.count >= 4 && titleWord.contains(word))
    }
}
