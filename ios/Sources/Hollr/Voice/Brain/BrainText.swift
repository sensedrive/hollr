import Foundation

/// The conversation's texts that need no model: omp's open question read aloud (SPEC §8.4), the cleanup of what is
/// spoken and the normalisation the fast rules and the session match compare with.
enum BrainText {
    /// SPEC §8.2: the rounds the model remembers
    static let memoryRounds = 8

    // MARK: Open question

    /// omp's questions read aloud: each question with its options and the recommended one (SPEC §8.4).
    static func spokenAsk(_ ask: [BrainQuestion], language: VoiceLanguage) -> String {
        let de = language == .de
        let ordinals = de ? ["Erstens", "Zweitens", "Drittens", "Viertens"] : ["First", "Second", "Third", "Fourth"]
        let questions = ask.enumerated().map { index, q -> String in
            var parts = [sentence(q.question)]
            for (option, text) in q.options.enumerated() {
                var part = "Option \(option + 1): \(label(text))"
                if option == q.recommended { part += de ? ", empfohlen" : ", recommended" }
                parts.append(part + ".")
            }
            if q.multi, q.options.count > 1 { parts.append(de ? "Mehrere sind möglich." : "You can pick several.") }
            let text = parts.joined(separator: " ")
            guard ask.count > 1 else { return text }
            let ordinal = index < ordinals.count ? ordinals[index] : (de ? "Frage \(index + 1)" : "Question \(index + 1)")
            return "\(ordinal): \(text)"
        }
        let intro = ask.count > 1
            ? (de ? "omp hat \(ask.count) Fragen." : "omp has \(ask.count) questions.")
            : (de ? "omp fragt:" : "omp asks:")
        return ([intro] + questions).joined(separator: " ")
    }

    /// lower case, punctuation removed (apostrophes stay), single spaces
    static func normalized(_ text: String) -> String {
        let kept = text.lowercased().unicodeScalars.map { scalar -> Character in
            CharacterSet.letters.contains(scalar) || CharacterSet.decimalDigits.contains(scalar) || scalar == "'" ? Character(scalar) : " "
        }
        return String(kept).split(separator: " ").joined(separator: " ")
    }

    private static func label(_ option: String) -> String {
        option.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn: ".:;,")))
    }

    private static func sentence(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let last = trimmed.last else { return trimmed }
        return ".?!…".contains(last) ? trimmed : trimmed + "."
    }

    // MARK: Spoken text

    /// Speakable text: no Markdown, no echoed "Hollr:" label, one line, at most `maxSentences` sentences.
    static func spoken(_ text: String, maxSentences: Int) -> String {
        var lines: [String] = []
        for raw in text.components(separatedBy: .newlines) {
            var line = raw.trimmingCharacters(in: .whitespaces)
            while let first = line.first, "#-*•>".contains(first) { line = String(line.dropFirst()).trimmingCharacters(in: .whitespaces) }
            if !line.isEmpty { lines.append(line) }
        }
        var flat = lines.joined(separator: " ")
        for mark in ["**", "__", "`"] { flat = flat.replacingOccurrences(of: mark, with: "") }
        for label in ["Hollr:", "Antwort:", "Answer:"] where flat.hasPrefix(label) {
            flat = String(flat.dropFirst(label.count)).trimmingCharacters(in: .whitespaces)
        }
        flat = flat.trimmingCharacters(in: CharacterSet.whitespaces.union(CharacterSet(charactersIn: "\"„“”")))
        return sentences(flat).prefix(maxSentences).joined(separator: " ")
    }

    /// Splits after . ! ? … when the next word starts a sentence (capital or digit) – "z. B. du" stays one sentence.
    static func sentences(_ text: String) -> [String] {
        var out: [String] = []
        var current = ""
        let chars = Array(text)
        var i = 0
        while i < chars.count {
            current.append(chars[i])
            if ".!?…".contains(chars[i]) {
                var j = i + 1
                while j < chars.count, "\"“”»)".contains(chars[j]) { current.append(chars[j]); j += 1 }
                var k = j
                while k < chars.count, chars[k] == " " { k += 1 }
                if k > j, k < chars.count, chars[k].isUppercase || chars[k].isNumber || chars[k] == "„",
                   chars[i] != "." || !abbreviation(before: i, in: chars) {
                    out.append(current.trimmingCharacters(in: .whitespaces))
                    current = ""
                    i = k
                    continue
                }
                i = j
                continue
            }
            i += 1
        }
        let last = current.trimmingCharacters(in: .whitespaces)
        if !last.isEmpty { out.append(last) }
        return out
    }

    private static let abbreviations: Set<String> = ["bzw", "ca", "vgl", "ggf", "inkl", "evtl", "nr", "dr", "vs", "eg", "ie"]

    /// "z." in "z. B. Tests" or "ca." – a dot that ends a word of one letter or a known short form
    private static func abbreviation(before dot: Int, in chars: [Character]) -> Bool {
        var start = dot
        while start > 0, chars[start - 1].isLetter || chars[start - 1] == "." { start -= 1 }
        let word = String(chars[start..<dot]).replacingOccurrences(of: ".", with: "").lowercased()
        return word.count == 1 || abbreviations.contains(word)
    }
}
