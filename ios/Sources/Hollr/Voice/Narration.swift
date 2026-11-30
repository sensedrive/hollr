import Foundation

/// SPEC §6: when Hollr says what omp is doing while it works. Pure – the conversation feeds it the steps from the
/// follow stream and a clock tick; docs/live-local/fixtures/narration.json drives NarrationTests.
struct Narration {
    enum Say: Equatable {
        /// a progress sentence for this step (the model's, else BrainStep.template)
        case step(BrainStep)
        /// the still_working filler
        case still
    }

    /// narrationMinGapMs: between two announcements
    static let minGap: TimeInterval = 15
    /// narrationStillMs: without a new step → still_working, once per step
    static let stillAfter: TimeInterval = 30

    /// "Zwischenstände aus" drops the progress sentences, not the still_working filler (rule 4)
    var enabled = true
    private(set) var current: BrainStep?
    private var since: TimeInterval?
    private var lastSaid: TimeInterval?
    private var stillSaid = false

    init(enabled: Bool = true) {
        self.enabled = enabled
    }

    /// The step omp shows now (at `time`, seconds). `busy`: the user or Hollr speaks – a step then passes
    /// unannounced and isn't caught up (rule 3). A field the stream leaves out keeps its value: between two tools
    /// the last intent still describes the step.
    mutating func observe(_ step: BrainStep, at time: TimeInterval, busy: Bool) -> Say? {
        let merged = BrainStep(phase: step.phase ?? current?.phase, intent: step.intent ?? current?.intent)
        // nothing to say yet (omp thinks, no todo): the time still counts for still_working (rule 2)
        guard merged.template(.de) != nil else {
            if since == nil { since = time }
            return nil
        }
        guard merged != current else { return nil }
        current = merged
        since = time
        stillSaid = false
        guard enabled, !busy, lastSaid.map({ time - $0 >= Self.minGap }) ?? true else { return nil }
        lastSaid = time
        return .step(merged)
    }

    /// Called regularly while omp works: the still_working filler once a step takes long.
    mutating func tick(at time: TimeInterval, busy: Bool) -> Say? {
        guard let since, !stillSaid, !busy, time - since >= Self.stillAfter else { return nil }
        stillSaid = true
        lastSaid = time
        return .still
    }

    /// omp stopped working: the next run starts without a step.
    mutating func reset() {
        current = nil
        since = nil
        stillSaid = false
    }
}
