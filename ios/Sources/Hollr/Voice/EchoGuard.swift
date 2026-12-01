import Foundation

/// Hollr hearing itself: echo cancellation leaves some of Hollr's own voice in the microphone (a real device on the
/// desktop recognised the first word of its own sentence and cut itself off). Words heard while Hollr spoke – or just
/// after – that are mostly Hollr's own sentence are no barge-in and no turn. A lone word there that is no fast intent
/// ("Greek", "Mais?") is a leftover of that voice or a noise: no turn either, and one word never barges in.
enum EchoGuard {
    /// a voice that starts this soon after Hollr stopped can still be its echo
    static let window: TimeInterval = 0.5
    /// share of the heard words that are in Hollr's sentence
    static let overlap = 0.6

    /// `heard` is (mostly) `spoken`: ≥ 60 % of its words are in the sentence, or it is the sentence's start (the last
    /// word may be cut off).
    static func isEcho(heard: String, spoken: String) -> Bool {
        let heardWords = words(heard)
        let spokenWords = words(spoken)
        guard !heardWords.isEmpty, !spokenWords.isEmpty else { return false }
        if spokenWords.joined(separator: " ").hasPrefix(heardWords.joined(separator: " ")) { return true }
        let shared = heardWords.filter { word in spokenWords.contains { close(word, $0) } }.count
        return Double(shared) >= overlap * Double(heardWords.count)
    }

    /// words in `text` after normalising – one word near Hollr's voice is noise, a barge-in needs two
    static func wordCount(_ text: String) -> Int {
        words(text).count
    }

    private static func words(_ text: String) -> [String] {
        FastIntent.normalized(text).split(separator: " ").map(String.init)
    }

    /// the same word, or one cut off ("geb" – "gebe")
    private static func close(_ a: String, _ b: String) -> Bool {
        a == b || (min(a.count, b.count) >= 3 && (a.hasPrefix(b) || b.hasPrefix(a)))
    }
}
