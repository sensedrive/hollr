import Foundation
import Observation

/// The omp session a conversation is bound to (an AgentSession in the app, a fake in tests).
@MainActor
protocol ConversationPane: AnyObject {
    /// the agent id ("serverUUID|pane")
    var id: String { get }
    var title: String { get }
    /// herdr's status when the timeline doesn't say
    var paneStatus: String { get }
    var timeline: Timeline? { get }
    /// Keeps the timeline current (follow stream, polls as fallback) and reports every new one, until cancelled.
    func follow(_ changed: @escaping @MainActor (Timeline) -> Void) -> Task<Void, Never>
    /// sends `text` to omp; `voice`: a spoken request – the server tells omp its final answer is read aloud
    func prompt(_ text: String, voice: Bool) async throws
    /// answers omp's open question `ask` (its id), one pick per question
    func reply(to ask: String, picks: [AskPick]) async throws
    /// `keys esc`
    func interrupt() async throws
    /// SPEC §12: a spoken sentence as its own entry in the chat, on this device only (same id = update)
    func note(_ line: VoiceLine)
}

/// Where the conversation finds other sessions (SPEC §8.3 switch_session, new_chat, session_status).
@MainActor
protocol ConversationHost: AnyObject {
    func sessions() -> [VoiceSession]
    /// the session to bind to – a past chat is opened again
    func open(_ session: VoiceSession) async throws -> ConversationPane
    /// a new omp chat, on the server of `near`
    func newChat(near: ConversationPane) async throws -> ConversationPane
    /// one look at another session; nil for a past chat
    func timeline(of session: VoiceSession) async -> Timeline?
    /// the conversation is bound to `pane` now (remembered for the next start)
    func bound(_ pane: ConversationPane)
}

/// SPEC §12: what was said in a conversation, shown in the chat but never sent anywhere.
struct VoiceLine: Identifiable, Equatable {
    enum Speaker: Equatable { case user, hollr, notice }
    let id: UUID
    let speaker: Speaker
    var text: String
    /// the user cut it off: `text` is what was heard
    var cut = false
    /// the chat entry shown last when it was said – the line shows below it
    var after: String?

    init(id: UUID = UUID(), speaker: Speaker, text: String, after: String?) {
        self.id = id
        self.speaker = speaker
        self.text = text
        self.after = after
    }
}

/// The local voice conversation (docs/live-local/SPEC.md §1–§9, §12, §13): the listener hears the user, fast rules
/// and the model on the session's server decide, speech output answers through the listener's echo-cancelled sink,
/// and the bound omp session is followed for progress, questions and its answer.
///
/// Time comes from `now` and a regular `tick()` (every 250 ms in the app): the rules about time – restoring the volume
/// after a noise, "still working", ending when idle – are checked there, so tests drive them without waiting.
@MainActor
@Observable
final class Conversation: BrainTools {
    enum Phase: Equatable {
        case starting, listening, acknowledging, waiting, speaking, interrupted, ending, ended

        /// SPEC §12: hört zu · denkt · wartet auf omp · spricht
        var label: String {
            switch self {
            case .starting: String(localized: "Starte …")
            case .listening, .interrupted: String(localized: "hört zu")
            case .acknowledging: String(localized: "denkt")
            case .waiting: String(localized: "wartet auf omp")
            case .speaking: String(localized: "spricht")
            case .ending, .ended: String(localized: "Beende …")
            }
        }
    }

    struct Options {
        /// SPEC §6 rule 1: progress sentences and "still working"; off by default – omp's progress is silent context
        var narration = false
        var summary = SummaryLength.short
        /// SPEC §5: the ack_* groups
        var fillers = true
        /// before the first utterance says otherwise
        var language = VoiceLanguage.de
    }

    /// SPEC §2
    static let autoEndIdle: TimeInterval = 300
    /// no words this long after the voice started: a noise, full volume again (SPEC §7.2 – words need bargeConfirmMs
    /// plus one transcription)
    static let bargeRestore: TimeInterval = 1
    /// the goodbye gets this long before the conversation closes anyway
    static let goodbyeLimit: TimeInterval = 5
    /// an answer up to this long is said as it is, longer ones are summarised (SPEC §8.4) – omp writes it as spoken
    /// prose already, it knows it is read aloud
    static let sayAsIs = 600

    /// The running conversation – one microphone: dictation waits while it runs.
    private(set) static weak var current: Conversation?

    private(set) var paneId: String
    private(set) var title: String
    private(set) var muted = false
    /// what the user is saying right now
    private(set) var partial = ""
    private(set) var inputLevel: Float = 0
    private(set) var outputLevel: Float = 0
    /// why it ended, if it failed
    private(set) var failure: String?
    /// the session's server can't run the model (SPEC §8.1) – it ended for that
    private(set) var brainUnavailable: BrainUnavailable?
    /// SPEC §8.2: the last rounds as the user heard them
    private(set) var memory: [BrainTurn] = []

    private var starting = true
    private var ending = false
    private var ended = false
    /// a barge-in stopped Hollr; the utterance isn't processed yet
    private var interrupted = false
    /// utterances whose answer the model is preparing (their generation)
    private var thinking: Set<Int> = []
    private var ompWorking = false
    /// what Hollr has queued or is saying
    private var queued: Set<UUID> = []

    var phase: Phase {
        if ended { return .ended }
        if ending { return .ending }
        if starting { return .starting }
        if interrupted { return .interrupted }
        if !thinking.isEmpty { return .acknowledging }
        if !queued.isEmpty { return .speaking }
        if ompWorking { return .waiting }
        return .listening
    }

    /// called once when it ended (the store lets go of it)
    @ObservationIgnored var onEnd: ((Conversation) -> Void)?

    @ObservationIgnored private var pane: ConversationPane
    @ObservationIgnored private let listener: ListeningEngine
    @ObservationIgnored private let speech: SpeechOutput
    @ObservationIgnored private let brain: any VoiceBrain
    @ObservationIgnored private let host: ConversationHost
    @ObservationIgnored private let options: Options
    @ObservationIgnored private let now: () -> TimeInterval
    @ObservationIgnored private let tickEvery: Duration?
    @ObservationIgnored private var language: VoiceLanguage
    /// nil: narration off, omp works silently
    @ObservationIgnored private var narration: Narration?
    @ObservationIgnored private var picker: Fillers.Picker
    /// pre-rendered fillers (SPEC §5): group+language → PCM per variant
    @ObservationIgnored private var rendered: [String: [Int: Data]] = [:]
    @ObservationIgnored private var tasks: [Task<Void, Never>] = []
    @ObservationIgnored private var fillerTask: Task<Void, Never>?
    @ObservationIgnored private var following: Task<Void, Never>?
    /// model work, one after the other: answers, summaries, progress sentences come out in order
    @ObservationIgnored private var work: Task<Void, Never>?
    /// the answers being prepared, by generation – a stop cancels them
    @ObservationIgnored private var answering: [Int: Task<Void, Never>] = [:]
    /// opening the model's channel on the bound session's server
    @ObservationIgnored private var opening: Task<Void, Never>?
    @ObservationIgnored private var spoken: [UUID: Spoken] = [:]
    @ObservationIgnored private var memoryIds: [UUID] = []
    /// voice onset of the utterance in progress; nil = the user isn't speaking
    @ObservationIgnored private var voiceAt: TimeInterval?
    @ObservationIgnored private var heardWords = false
    /// the output went down for a possible barge-in at this time (SPEC §7.1)
    @ObservationIgnored private var duckedAt: TimeInterval?
    /// bumped by every utterance and barge-in: a reply the model prepared before is not said (SPEC §1 acknowledging →
    /// interrupted, §7.4 – what the user says now counts)
    @ObservationIgnored private var generation = 0
    /// what Hollr said when the user's voice began (while speaking or within EchoGuard.window after) – words that are
    /// mostly these sentences are its own echo. Kept until the next onset: an uncertain end is followed by a certain one.
    @ObservationIgnored private var echoOf: [String] = []
    /// the user's voice began while Hollr spoke or within EchoGuard.window after – kept until the next onset, like
    /// `echoOf`
    @ObservationIgnored private var voiceNearHollr = false
    /// the last sentence that finished playing, and when
    @ObservationIgnored private var lastSaid: (text: String, at: TimeInterval)?
    @ObservationIgnored private var lastActivity: TimeInterval = 0
    @ObservationIgnored private var wasWorking = false
    @ObservationIgnored private var announcedAsk: String?
    /// omp was stopped from here: its end is no answer to summarise
    @ObservationIgnored private var stoppedAgent = false
    /// SPEC §8.4: a prompt sent from here waits for omp's answer
    @ObservationIgnored private var awaiting: Awaited?
    /// the turn (its user message) whose answer was said – each turn is summarised once
    @ObservationIgnored private var summarizedTurn: String?
    /// SPEC §10: the Phonon download this conversation started or joined – once per conversation
    @ObservationIgnored private var voiceFetch: Task<Void, Never>?
    @ObservationIgnored private var goodbye: (id: UUID, deadline: TimeInterval)?
    /// SPEC §2 measurements for the log: when the last turn ended
    @ObservationIgnored private var turnEndedAt: TimeInterval?

    private struct Awaited {
        /// the last user message when the prompt was sent (nil = none yet): a newer one is the prompt's turn
        let since: String?
        /// omp was seen running the prompt's turn – before that, the prompt can show without omp having started
        var seenRunning = false
    }

    private struct Spoken {
        let text: String
        let memory: UUID?
        let line: VoiceLine?
        let filler: Bool
    }

    init(pane: ConversationPane, listener: ListeningEngine, speech: SpeechOutput, brain: any VoiceBrain,
         host: ConversationHost, options: Options, now: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime },
         random: @escaping () -> Double = { Double.random(in: 0..<1) }, tickEvery: Duration? = .milliseconds(250)) {
        self.pane = pane
        paneId = pane.id
        title = pane.title
        self.listener = listener
        self.speech = speech
        self.brain = brain
        self.host = host
        self.options = options
        self.now = now
        self.tickEvery = tickEvery
        language = options.language
        narration = options.narration ? Narration() : nil
        picker = Fillers.Picker(random: random)
    }

    // MARK: Start and end

    /// Opens the microphone and starts following the session. A failure ends the conversation (`failure` says why);
    /// one ended before it started (hung up while /live gave the audio back) stays ended – no stream, no microphone.
    func start() async {
        guard !ended else { return }
        Self.current = self
        lastActivity = now()
        tasks.append(Task { [weak self, listener] in
            for await event in listener.events { self?.handle(event) }
        })
        tasks.append(Task { [weak self, speech] in
            for await event in speech.events { self?.handle(event) }
        })
        if let tickEvery {
            tasks.append(Task { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: tickEvery)
                    guard let self else { return }
                    self.tick()
                }
            })
        }
        fillerTask = Task { [weak self] in await self?.renderFillers() }
        bind(pane)
        fetchVoice()
        do {
            try await listener.start(language: nil)
            // ended while the microphone was starting: the stop came too early to close it
            guard !ended else { return await listener.stop() }
            starting = false
            lastActivity = now()
            HollrLog.info("conversation: listening on \(paneId)")
        } catch {
            fail(error.localizedDescription)
        }
    }

    /// The end button: closes at once. `saying` a goodbye first (end words, idle).
    func end(saying group: Fillers.Group? = nil) {
        guard !ending, !ended else { return }
        ending = true
        dropAnswers()
        silence()
        guard let group else { return close() }
        goodbye = (say(group), now() + Self.goodbyeLimit)
    }

    func setMuted(_ on: Bool) {
        muted = on
        listener.setMuted(on)
        if on {
            voiceAt = nil
            partial = ""
        }
    }

    /// Ends it at once, the chat says why.
    func fail(_ message: String) {
        HollrLog.error("conversation: \(message)")
        failure = message
        pane.note(VoiceLine(speaker: .notice, text: String(localized: "Gespräch beendet: \(message)"), after: anchor))
        ending = true
        close()
    }

    private func close() {
        guard !ended else { return }
        ended = true
        _ = speech.stop()
        for task in tasks { task.cancel() }
        fillerTask?.cancel()
        voiceFetch?.cancel()
        following?.cancel()
        work?.cancel()
        opening?.cancel()
        brain.close()
        let listener = listener
        Task { await listener.stop() }
        if Self.current === self { Self.current = nil }
        HollrLog.info("conversation: ended")
        onEnd?(self)
    }

    /// Waits for the work started so far (tests).
    func settle() async {
        await fillerTask?.value
        await opening?.value
        while let running = work {
            await running.value
            if work == running { break }
        }
    }

    /// Model work runs one after the other – answers, summaries, progress sentences come out in order.
    @discardableResult
    private func chain(_ body: @escaping @MainActor (Conversation) async -> Void) -> Task<Void, Never> {
        let previous = work
        let next = Task { [weak self] in
            await previous?.value
            guard let self, !self.ended, !Task.isCancelled else { return }
            await body(self)
        }
        work = next
        return next
    }

    /// SPEC §4 stop: the answers the model is still preparing are dropped, model calls cancelled.
    private func dropAnswers() {
        for task in answering.values { task.cancel() }
        answering = [:]
        thinking = []
    }

    // MARK: Listening (SPEC §3, §7)

    func handle(_ event: ListenEvent) {
        guard !ended else { return }
        switch event {
        case .speechStarted:
            guard !muted, !ending else { return }
            let time = now()
            voiceAt = time
            heardWords = false
            lastActivity = time
            echoOf = queued.compactMap { spoken[$0]?.text }
            if let lastSaid, time - lastSaid.at <= EchoGuard.window { echoOf.append(lastSaid.text) }
            voiceNearHollr = !queued.isEmpty || lastSaid.map { time - $0.at <= EchoGuard.window } == true
            if !queued.isEmpty, duckedAt == nil {
                listener.sink.setDucked(true)
                duckedAt = time
            }
        case let .partial(text):
            guard !muted else { return }
            partial = text
            // words were confirmed but not enough to barge in: once there are, they do
            if heardWords, !ending { bargeInIfMeant(text) }
        case let .wordsConfirmed(text):
            guard !muted, !ending else { return }
            if isEcho(text) {
                HollrLog.info("conversation: own echo ignored: \(text)")
                return
            }
            heardWords = true
            bargeInIfMeant(text)
        case let .turnEnded(text, language, certain):
            partial = ""
            voiceAt = nil
            if isEcho(text) {
                HollrLog.info("conversation: own echo dropped as a turn: \(text)")
                return
            }
            interrupted = false
            turnEnded(text, language: language, certain: certain)
        case let .levels(input, output):
            inputLevel = input
            outputLevel = output
        case let .failed(message):
            fail(message)
        }
    }

    /// SPEC §7: Hollr's own voice leaking through the echo cancellation is neither a barge-in nor a turn.
    private func isEcho(_ heard: String) -> Bool {
        echoOf.contains { EchoGuard.isEcho(heard: heard, spoken: $0) }
    }

    /// SPEC §7.3: words while Hollr speaks – stop, keep what was heard. Only a fast intent ("Stopp", "warte") or two
    /// words or more: a lone word is more often Hollr's own voice or a noise, and "okay"/"alles klar" let it go on.
    /// The listener confirms words once per utterance – later partials ask again (`.partial`).
    private func bargeInIfMeant(_ words: String) {
        guard !queued.isEmpty, !isEcho(words) else { return }
        let meant = switch FastIntent.classify(words, language: language) {
        case .backchannel?: false
        case .some: true
        case nil: EchoGuard.wordCount(words) >= 2
        }
        if meant { bargeIn() }
    }

    /// Stops Hollr for the user's words.
    private func bargeIn() {
        silence()
        interrupted = true
        generation += 1
    }

    /// Stops Hollr at once; the memory and the chat keep what was heard.
    private func silence() {
        let heard = speech.stop()
        if duckedAt != nil {
            listener.sink.setDucked(false)
            duckedAt = nil
        }
        if let heard {
            self.heard(heard)
            HollrLog.info("conversation: stopped, heard \(heard.spokenChars)/\(heard.totalChars) chars")
        }
        queued = []
    }

    private func turnEnded(_ text: String, language: VoiceLanguage, certain: Bool) {
        guard !muted, !ending, TurnEnd.classify(text, language: language) != .empty else { return }
        HollrLog.info("conversation: heard \"\(text)\" (\(language.rawValue), \(certain ? "certain" : "uncertain"))")
        lastActivity = now()
        // SPEC §3.2: an uncertain end keeps listening – more speech continues the utterance, else the listener ends
        // it for certain at turnMaxSilenceMs
        if certain { process(text, language: language) }
    }

    /// A finished utterance: fast rules first, else filler and model (SPEC §4, §5, §8).
    private func process(_ text: String, language: VoiceLanguage) {
        interrupted = false
        let intent = FastIntent.classify(text, language: language)
        if intent == nil, voiceNearHollr || nearOwnVoiceNow, EchoGuard.wordCount(text) == 1 {
            HollrLog.info("conversation: one-word noise dropped: \(text)")
            return
        }
        pane.note(VoiceLine(speaker: .user, text: text, after: anchor))
        let pendingAsk = ConversationContext.pendingAsk(pane.timeline) != nil
        // "okay", "danke" answer nothing – with omp asking, "ja" may be the answer: the model decides
        if intent == .backchannel, !pendingAsk {
            HollrLog.info("conversation: backchannel ignored: \(text)")
            return
        }
        generation += 1
        self.language = language
        turnEndedAt = now()
        if let intent, intent != .backchannel {
            HollrLog.info("conversation: fast rule \(intent.rawValue)")
            return run(intent)
        }
        if options.fillers {
            say(Fillers.group(for: text, language: language, pendingAsk: pendingAsk))
        }
        let mine = generation
        thinking.insert(mine)
        answering[mine] = chain { conversation in
            await conversation.respond(to: text, language: language, generation: mine)
            conversation.thinking.remove(mine)
            conversation.answering[mine] = nil
        }
    }

    /// Hollr speaks now or stopped within EchoGuard.window
    private var nearOwnVoiceNow: Bool {
        !queued.isEmpty || lastSaid.map { now() - $0.at <= EchoGuard.window } == true
    }

    /// `generation`: the utterance's – a later utterance or barge-in drops the reply, the user's words now count
    private func respond(to text: String, language: VoiceLanguage, generation mine: Int) async {
        guard !ending, !Task.isCancelled else { return }
        let started = now()
        do {
            let reply = try await brain.respond(to: text, language: language, context: context(), memory: memory, tools: self)
            HollrLog.info("conversation: model answered in \(Int((now() - started) * 1000)) ms")
            guard !ending, !Task.isCancelled else { return }
            let heard = mine == generation ? reply : ""
            let turn = remember(user: text, hollr: heard)
            if !heard.isEmpty { say(heard, language: language, memory: turn) }
        } catch let missing as BrainUnavailable {
            brainMissing(missing)
        } catch {
            // stopped by the user: nothing to say about it
            guard !ending, !Task.isCancelled, !(error is CancellationError) else { return }
            HollrLog.error("conversation: model failed \(error)")
            say(.didntCatch)
        }
    }

    private func run(_ intent: FastIntent) {
        switch intent {
        case .stop:
            dropAnswers()
            silence()
        case .stopAgent:
            dropAnswers()
            silence()
            stoppedAgent = true
            awaiting = nil
            chain { conversation in
                do {
                    try await conversation.pane.interrupt()
                    conversation.say(conversation.phrase(.stoppedOmp))
                } catch {
                    conversation.say(conversation.phrase(.failed, error.localizedDescription))
                }
            }
        case .endCall:
            end(saying: .goodbye)
        case .mute:
            dropAnswers()
            silence()
            setMuted(true)
        case .backchannel:
            // process ignores it, or hands it to the model while omp asks
            break
        case .details:
            silence()
            let answer = ConversationContext.lastAnswer(pane.timeline).map(Speakable.text) ?? ""
            say(answer.isEmpty ? phrase(.noAnswerYet) : answer)
        }
    }

    private func phrase(_ phrase: Phrase, _ arguments: String...) -> String {
        phrase.text(language, arguments)
    }

    private func quoted(_ title: String) -> String { phrase(.quoted, title) }

    // MARK: Speaking

    /// Says `text` (streamed); `memory` = the round it belongs to (cut when the user stops it).
    @discardableResult
    private func say(_ text: String, language: VoiceLanguage? = nil, memory: UUID? = nil) -> UUID {
        let id = UUID()
        let line = VoiceLine(speaker: .hollr, text: text, after: anchor)
        pane.note(line)
        spoken[id] = Spoken(text: text, memory: memory, line: line, filler: false)
        queued.insert(id)
        speech.speak(text, language: language ?? self.language, id: id)
        return id
    }

    /// A filler: pre-rendered when it is ready (SPEC §5), else streamed. Acknowledgements stay out of the chat.
    @discardableResult
    private func say(_ group: Fillers.Group) -> UUID {
        let index = picker.pick(group, language)
        let text = Fillers.sentences[group]?[language]?[index] ?? ""
        let id = UUID()
        let line = group.isAck ? nil : VoiceLine(speaker: .hollr, text: text, after: anchor)
        if let line { pane.note(line) }
        spoken[id] = Spoken(text: text, memory: nil, line: line, filler: true)
        queued.insert(id)
        if let pcm = rendered[Self.key(group, language)]?[index] {
            speech.play(pcm, id: id)
        } else {
            speech.speak(text, language: language, id: id)
        }
        return id
    }

    func handle(_ event: SpeechEvent) {
        switch event {
        case let .started(id):
            lastActivity = now()
            if let ended = turnEndedAt, spoken[id]?.filler == true {
                HollrLog.info("conversation: filler started \(Int((now() - ended) * 1000)) ms after the turn ended")
                turnEndedAt = nil
            }
        case let .finished(id):
            finished(id)
        case let .interrupted(progress):
            heard(progress)
            finished(progress.id)
        case let .failed(id, message):
            HollrLog.error("conversation: speech failed \(message)")
            finished(id)
        }
    }

    private func finished(_ id: UUID) {
        queued.remove(id)
        if let said = spoken.removeValue(forKey: id) { lastSaid = (said.text, now()) }
        lastActivity = now()
        if queued.isEmpty, duckedAt != nil {
            listener.sink.setDucked(false)
            duckedAt = nil
        }
        if goodbye?.id == id { close() }
    }

    /// SPEC §7.3: the memory and the chat keep what the user really heard.
    private func heard(_ progress: SpokenProgress) {
        guard let said = spoken.removeValue(forKey: progress.id), progress.totalChars > 0,
              progress.spokenChars < progress.totalChars else { return }
        let part = String(said.text.prefix(progress.spokenChars)).trimmingCharacters(in: .whitespaces) + "…"
        if let turn = said.memory, let i = memoryIds.firstIndex(of: turn) { memory[i].hollr = part }
        if var line = said.line {
            line.text = part
            line.cut = true
            pane.note(line)
        }
    }

    @discardableResult
    private func remember(user: String, hollr: String) -> UUID {
        let id = UUID()
        memory.append(BrainTurn(user: user, hollr: hollr))
        memoryIds.append(id)
        if memory.count > BrainText.memoryRounds {
            memory.removeFirst()
            memoryIds.removeFirst()
        }
        return id
    }

    // MARK: The session (SPEC §6, §8.4)

    private func bind(_ next: ConversationPane) {
        following?.cancel()
        pane = next
        paneId = next.id
        title = next.title
        narration?.reset()
        announcedAsk = nil
        stoppedAgent = false
        awaiting = nil
        summarizedTurn = nil
        wasWorking = next.timeline?.running ?? false
        ompWorking = wasWorking
        host.bound(next)
        openBrain(next)
        following = next.follow { [weak self] timeline in self?.timelineChanged(timeline) }
        // an open question or the current step is said right away
        if let timeline = next.timeline { timelineChanged(timeline) }
    }

    func timelineChanged(_ timeline: Timeline) {
        guard !ended, !ending else { return }
        let time = now()
        let working = timeline.running
        ompWorking = working
        if working {
            lastActivity = time
            if !wasWorking { stoppedAgent = false }
        }
        if let ask = ConversationContext.pendingAsk(timeline), ask.id != announcedAsk {
            announcedAsk = ask.id
            let text = BrainText.spokenAsk(ConversationContext.questions(ask.questions), language: language)
            say(text, memory: remember(user: "", hollr: text))
        } else if working, let announce = narration?.observe(ConversationContext.step(timeline), at: time, busy: busy) {
            narrate(announce)
        }
        noteRunning(timeline)
        checkAnswer(timeline)
        if !working { narration?.reset() }
        wasWorking = working
    }

    /// the user or Hollr speaks (SPEC §6 rule 3)
    private var busy: Bool { voiceAt != nil || !queued.isEmpty || !thinking.isEmpty }

    private func narrate(_ announce: Narration.Say) {
        switch announce {
        case .still:
            say(.stillWorking)
        case let .step(step):
            let language = self.language
            chain { conversation in
                let sentence = await conversation.brain.narrate(step, language: language) ?? step.template(language)
                // rule 3 again: the user or Hollr started speaking meanwhile
                guard let sentence, !sentence.isEmpty, !conversation.busy, !conversation.ending else { return }
                conversation.say(sentence, language: language)
            }
        }
    }

    /// SPEC §8.4: omp's answer is final – the turn ended (seen running before), or a prompt sent from here has its
    /// answer (a turn too short to be seen running). Each turn is said once.
    private func checkAnswer(_ timeline: Timeline) {
        guard !timeline.running, ConversationContext.pendingAsk(timeline) == nil, !stoppedAgent else { return }
        let turn = ConversationContext.lastUserId(timeline)
        if let awaiting, let turn, turn != awaiting.since {
            // the prompt can show before omp runs it: final once omp wrote text or was seen running since
            guard awaiting.seenRunning || ConversationContext.turnAnswer(timeline) != nil else { return }
            self.awaiting = nil
            answered(timeline, turn: turn, path: "prompt answered")
        } else if wasWorking {
            answered(timeline, turn: turn, path: "working→idle")
        }
    }

    /// omp runs the awaited prompt's turn (a newer user message than at prompt time)
    private func noteRunning(_ timeline: Timeline) {
        guard timeline.running, let awaiting, let turn = ConversationContext.lastUserId(timeline), turn != awaiting.since
        else { return }
        self.awaiting?.seenRunning = true
    }

    private func answered(_ timeline: Timeline, turn: String?, path: String) {
        if let turn {
            guard turn != summarizedTurn else { return }
            summarizedTurn = turn
        }
        summarize(ConversationContext.turnAnswer(timeline), path: path)
    }

    /// After a prompt from here: its answer is awaited (SPEC §8.4) – also when the turn already ended meanwhile.
    private func awaitAnswer(on prompted: ConversationPane, since: String?) {
        // switched to another session meanwhile: that one's answers count
        guard prompted === pane, !ended, !ending else { return }
        awaiting = Awaited(since: since)
        if let timeline = pane.timeline {
            noteRunning(timeline)
            checkAnswer(timeline)
        }
    }

    /// SPEC §8.4: omp finished – its answer, summarised when it is long.
    private func summarize(_ answer: String?, path: String) {
        let language = self.language
        let text = answer.map(Speakable.text) ?? ""
        guard !text.isEmpty else {
            HollrLog.info("conversation: omp answered (\(path)) – no text, saying it is done")
            say(phrase(.ompDone))
            return
        }
        guard text.count > Self.sayAsIs else {
            HollrLog.info("conversation: omp answered (\(path)) – \(text.count) chars, read as is")
            say(text, memory: remember(user: "", hollr: text))
            return
        }
        HollrLog.info("conversation: omp answered (\(path)) – \(text.count) chars, summarising")
        let length = options.summary
        chain { conversation in
            var summary: String?
            do {
                summary = try await conversation.brain.summarize(text, length: length, language: language)
            } catch {
                if !(error is CancellationError) { HollrLog.error("conversation: summary failed \(error) – first sentences instead") }
            }
            let said = summary.flatMap { $0.isEmpty ? nil : $0 } ?? BrainText.spoken(text, maxSentences: length == .short ? 3 : 6)
            guard !conversation.ending else { return }
            conversation.say(said, language: language, memory: conversation.remember(user: "", hollr: said))
        }
    }

    private func context() -> BrainContext {
        let others = host.sessions().filter { $0.id != paneId }
        return ConversationContext.brain(title: title, timeline: pane.timeline, fallbackStatus: pane.paneStatus, others: others)
    }

    /// the chat entry a new line shows below
    private var anchor: String? { pane.timeline?.visibleItems.last?.id }

    // MARK: Time (SPEC §2)

    func tick() {
        guard !ended else { return }
        let time = now()
        if let goodbye, time >= goodbye.deadline { return close() }
        if let duckedAt, time - duckedAt >= Self.bargeRestore {
            listener.sink.setDucked(false)
            self.duckedAt = nil
        }
        if let voiceAt, !heardWords, time - voiceAt >= Self.bargeRestore { self.voiceAt = nil }
        if ompWorking {
            lastActivity = time
            if let announce = narration?.tick(at: time, busy: busy) { narrate(announce) }
        }
        if phase == .listening, voiceAt == nil, time - lastActivity >= Self.autoEndIdle {
            HollrLog.info("conversation: idle – ending")
            end(saying: .autoEnd)
        }
    }

    // MARK: Fillers ahead (SPEC §5)

    private func renderFillers() async {
        await speech.prepare(language: language)
        let languages = [language] + VoiceLanguage.allCases.filter { $0 != language }
        for lang in languages {
            for group in Fillers.Group.allCases where options.fillers || !group.isAck {
                for (index, text) in (Fillers.sentences[group]?[lang] ?? []).enumerated() {
                    guard !Task.isCancelled, !ended else { return }
                    if let pcm = try? await speech.render(text, language: lang), !pcm.isEmpty {
                        rendered[Self.key(group, lang), default: [:]][index] = pcm
                    }
                }
            }
        }
    }

    private static func key(_ group: Fillers.Group, _ language: VoiceLanguage) -> String {
        group.rawValue + "." + language.rawValue
    }

    // MARK: Phonon on demand (SPEC §10)

    /// No Phonon model speaks the conversation's language: the recommended one downloads in the background, the
    /// system voice speaks until it is there. Once per conversation – a download that fails isn't tried again here.
    private func fetchVoice() {
        guard voiceFetch == nil, let download = speech.fetchNeuralVoice(for: language) else { return }
        HollrLog.info("conversation: no Phonon voice for \(language.rawValue) – fetching it, the system voice speaks meanwhile")
        pane.note(VoiceLine(speaker: .notice, text: String(localized: "Lade die Phonon-Stimme (148 MB) – bis dahin spricht die Systemstimme."),
                            after: anchor))
        voiceFetch = Task { [weak self] in
            let arrived = await download.value
            guard let self, !self.ended, !Task.isCancelled else { return }
            if arrived {
                self.voiceArrived()
            } else {
                HollrLog.info("conversation: Phonon voice not fetched – the system voice keeps speaking")
            }
        }
    }

    /// The Phonon model is on the device: speech output takes it from the next sentence on, the fillers are
    /// rendered again with it.
    private func voiceArrived() {
        HollrLog.info("conversation: Phonon voice arrived – speaking with it, fillers rendered again")
        let previous = fillerTask
        previous?.cancel()
        fillerTask = Task { [weak self] in
            await previous?.value
            await self?.renderFillers()
        }
    }

    // MARK: The model's channel (SPEC §8.5)

    /// The model runs on the bound session's server: opened now, so it is ready (about 2 s) before the first answer.
    private func openBrain(_ pane: ConversationPane) {
        opening?.cancel()
        let id = pane.id
        opening = Task { [weak self, brain] in
            do {
                try await brain.open(id)
            } catch let missing as BrainUnavailable {
                // a switch since: that session's server decides
                guard !Task.isCancelled else { return }
                self?.brainMissing(missing)
            } catch {
                // the connection: the next call opens it again
                HollrLog.error("conversation: model channel on \(id) not open: \(error)")
            }
        }
    }

    /// SPEC §8.1: without the model there is no conversation – the chat says why (on the session it started with,
    /// /live takes over).
    private func brainMissing(_ missing: BrainUnavailable) {
        guard !ended else { return }
        brainUnavailable = missing
        fail(missing.localizedDescription)
    }

    // MARK: BrainTools (SPEC §8.3)

    func sendToAgent(_ text: String) async throws {
        stoppedAgent = false
        let prompted = pane
        let since = ConversationContext.lastUserId(prompted.timeline)
        try await prompted.prompt(text, voice: true)
        awaitAnswer(on: prompted, since: since)
    }

    func answerQuestion(_ picks: [BrainPick]) async throws {
        guard let ask = ConversationContext.pendingAsk(pane.timeline) else {
            throw ConversationError(phrase(.noOpenQuestion))
        }
        let answers = try ConversationContext.askPicks(picks, questions: ask.questions, language: language)
        try await pane.reply(to: ask.id, picks: answers)
    }

    func interruptAgent() async throws {
        stoppedAgent = true
        awaiting = nil
        try await pane.interrupt()
    }

    func status() async -> String {
        ConversationContext.statusText(context(), language: language)
    }

    func readAnswer(full: Bool) async -> String {
        guard let answer = ConversationContext.lastAnswer(pane.timeline) else {
            return phrase(.noAnswerYet)
        }
        let text = Speakable.text(answer)
        return full ? text : Speakable.shortened(text, limit: BrainContext.lastAnswerLimit)
    }

    func switchSession(_ name: String) async throws -> String {
        switch SessionMatch.find(name, in: host.sessions()) {
        case let .one(session) where session.id == paneId:
            return phrase(.alreadyThere, quoted(session.title))
        case let .one(session):
            bind(try await host.open(session))
            return phrase(.switched, quoted(title))
        case let .several(sessions):
            return several(sessions)
        case .none:
            return phrase(.noSuchSession, quoted(name))
        }
    }

    func newChat(prompt: String?) async throws -> String {
        let chat = try await host.newChat(near: pane)
        bind(chat)
        guard let prompt else { return phrase(.newChat) }
        // omp starts up in the new pane: its first timeline says it is ready for the task
        for _ in 0..<60 where chat.timeline == nil {
            try await Task.sleep(for: .milliseconds(250))
        }
        let since = ConversationContext.lastUserId(chat.timeline)
        try await chat.prompt(prompt, voice: true)
        awaitAnswer(on: chat, since: since)
        return phrase(.newChatWithTask)
    }

    func sessionStatus(_ name: String) async -> String {
        switch SessionMatch.find(name, in: host.sessions()) {
        case let .one(session):
            guard let timeline = await host.timeline(of: session) else {
                return phrase(.closed, quoted(session.title))
            }
            let context = ConversationContext.brain(title: session.title, timeline: timeline,
                                                    fallbackStatus: session.status ?? "idle", others: [])
            return ConversationContext.statusText(context, language: language)
        case let .several(sessions):
            return several(sessions)
        case .none:
            return phrase(.noSuchSession, quoted(name))
        }
    }

    private func several(_ sessions: [VoiceSession]) -> String {
        phrase(.several, sessions.prefix(4).map { quoted($0.title) }.joined(separator: ", "))
    }
}
