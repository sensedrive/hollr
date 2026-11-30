import Foundation

/// The texts around the model, without the model: the prompt with the session state (SPEC §8.2), omp's open
/// question for the prompt and for reading aloud, the confirmation before several answers go out (SPEC §8.4) and the
/// cleanup of what the model says.
enum BrainText {
    /// SPEC §8.2: the rounds the model remembers
    static let memoryRounds = 8

    // MARK: Prompt

    /// The rules of brain-prompt.md – everything before the session state. They are the same on every call, so a
    /// session with them and the tools can be prewarmed ahead of the utterance.
    static func rules(_ language: BrainLanguage) -> String {
        let lines = BrainPrompt.template(language).components(separatedBy: "\n")
        let state = lines.firstIndex { $0.contains("{") } ?? lines.endIndex
        return lines[..<state].joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// The per-call part: brain-prompt.md's session state filled in, the remembered rounds, an answer that waits for
    /// a yes, and the utterance.
    static func prompt(utterance: String, context: BrainContext, memory: [BrainTurn], language: BrainLanguage,
                       awaitingConfirmation: String?) -> String {
        let lines = BrainPrompt.template(language).components(separatedBy: "\n")
        let stateStart = lines.firstIndex { $0.contains("{") } ?? lines.endIndex
        var parts = [fill(lines[stateStart...].joined(separator: "\n"), context: context, language: language)]
        let rounds = memory.suffix(memoryRounds)
        if !rounds.isEmpty {
            let (header, user) = language == .de ? ("Verlauf (älteste Runde zuerst):", "Nutzer") : ("History (oldest round first):", "User")
            var history = [header]
            for round in rounds {
                history.append("\(user): \(round.user)")
                if !round.hollr.isEmpty { history.append("Hollr: \(round.hollr)") }
            }
            parts.append(history.joined(separator: "\n"))
        }
        if let awaitingConfirmation {
            parts.append(language == .de
                ? "Du hast zuletzt gefragt: „\(awaitingConfirmation)“ Bestätigt der Nutzer, rufe answer_question mit genau diesen Antworten auf; korrigiert er sie, mit den korrigierten."
                : "You last asked: \"\(awaitingConfirmation)\" If the user confirms, call answer_question with exactly these answers; if they correct them, with the corrected ones.")
        }
        parts.append((language == .de ? "Der Nutzer sagt: " : "The user says: ") + utterance)
        return parts.joined(separator: "\n\n")
    }

    /// After a look-up tool: the same prompt plus what the tool found, for a session without tools.
    static func phrasePrompt(_ prompt: String, result: String, language: BrainLanguage) -> String {
        prompt + "\n\n" + (language == .de
            ? "Nachgesehen: \(result)\nAntworte dem Nutzer darauf in höchstens zwei kurzen Sätzen."
            : "Looked up: \(result)\nAnswer the user in at most two short sentences.")
    }

    /// Fills the {placeholders} in one pass, so a value that happens to contain one stays as it is.
    static func fill(_ template: String, context: BrainContext, language: BrainLanguage) -> String {
        let none = language == .de ? "keine" : "none"
        let unknown = "–"
        var answer = context.lastAnswer?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if answer.count > BrainContext.lastAnswerLimit { answer = String(answer.prefix(BrainContext.lastAnswerLimit)) + "…" }
        let values: [String: String] = [
            "session_title": context.sessionTitle.isEmpty ? unknown : context.sessionTitle,
            "status": context.status,
            "phase": context.phase ?? unknown,
            "todo_done": String(context.todoDone),
            "todo_total": String(context.todoTotal),
            "intent": context.intent ?? unknown,
            "ask": context.ask.isEmpty ? none : askForPrompt(context.ask, language: language),
            "last_answer": answer.isEmpty ? unknown : answer,
            "sessions": context.sessions.isEmpty ? none : context.sessions.joined(separator: ", "),
        ]
        var out = ""
        var rest = template[...]
        while let open = rest.firstIndex(of: "{"), let close = rest[open...].firstIndex(of: "}") {
            out += rest[..<open]
            let key = String(rest[rest.index(after: open)..<close])
            out += values[key] ?? String(rest[open...close])
            rest = rest[rest.index(after: close)...]
        }
        return out + rest
    }

    // MARK: Open question

    /// omp's questions for the prompt, numbered from 1 like the tool's arguments.
    static func askForPrompt(_ ask: [BrainQuestion], language: BrainLanguage) -> String {
        ask.enumerated().map { index, q in
            var line = (language == .de ? "Frage" : "Question") + " \(index + 1): \(q.question)"
            if !q.options.isEmpty {
                let options = q.options.enumerated().map { "\($0.offset + 1) = \(label($0.element))" }.joined(separator: ", ")
                line += (language == .de ? " Optionen: " : " Options: ") + options
                if let recommended = q.recommended, q.options.indices.contains(recommended) {
                    line += (language == .de ? " (empfohlen: " : " (recommended: ") + "\(recommended + 1))"
                }
                if q.multi { line += language == .de ? " (mehrere möglich)" : " (several allowed)" }
            }
            return line
        }.joined(separator: "\n")
    }

    /// omp's questions read aloud: each question with its options and the recommended one (SPEC §8.4).
    static func spokenAsk(_ ask: [BrainQuestion], language: BrainLanguage) -> String {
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

    /// SPEC §8.4: "Also: 1 – Variante A, 2 – wie empfohlen. Passt?"
    static func confirmation(_ picks: [BrainPick], ask: [BrainQuestion], language: BrainLanguage) -> String {
        let de = language == .de
        let answered = Dictionary(grouping: picks, by: \.question).sorted { $0.key < $1.key }
        let parts = answered.map { question, picks -> String in
            let q = ask.indices.contains(question) ? ask[question] : nil
            let options = picks.compactMap(\.option)
            var said: [String] = []
            if options.count == 1, let recommended = q?.recommended, options[0] == recommended {
                said.append(de ? "wie empfohlen" : "as recommended")
            } else {
                let labels = options.map { option in
                    q.flatMap { $0.options.indices.contains(option) ? label($0.options[option]) : nil } ?? "Option \(option + 1)"
                }
                if !labels.isEmpty { said.append(labels.joined(separator: de ? " und " : " and ")) }
            }
            said += picks.compactMap { $0.text?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            return "\(question + 1) – \(said.joined(separator: ", "))"
        }
        return (de ? "Also: " : "So: ") + parts.joined(separator: ", ") + (de ? ". Passt?" : ". Okay?")
    }

    /// The option an answer in words means – the model often passes "die zweite" as text instead of option 2:
    /// "wie empfohlen", a number or ordinal, or an option's label. nil = an own answer.
    static func option(for answer: String, in question: BrainQuestion) -> Int? {
        let text = normalized(answer)
        let words = text.split(separator: " ").map(String.init)
        if let recommended = question.recommended, question.options.indices.contains(recommended),
           ["empfohlen", "empfehlung", "recommend"].contains(where: text.contains) {
            return recommended
        }
        for word in words {
            if let number = Int(word), question.options.indices.contains(number - 1) { return number - 1 }
            if let index = ordinals.firstIndex(where: { $0.contains(word) }), question.options.indices.contains(index) {
                return index
            }
        }
        let labels = question.options.map(normalized)
        let matching = labels.indices.filter { !labels[$0].isEmpty && (text.contains(labels[$0]) || labels[$0].contains(text)) }
        return matching.max { labels[$0].count < labels[$1].count }
    }

    /// per option: number words and ordinals in their German endings ("zweite", "zweiten", …) – exact words, so
    /// "erst später" stays an own answer
    private static let ordinals: [Set<String>] = [
        ("erst", ["eins", "first"]), ("zweit", ["zwei", "two", "second"]), ("dritt", ["drei", "three", "third"]),
        ("viert", ["vier", "four", "fourth"]), ("fünft", ["fünf", "five", "fifth"]),
    ].map { stem, words in Set(words + ["e", "en", "er", "es", "em"].map { stem + $0 }) }

    /// A plain yes to the confirmation – the whole utterance, so "ja, aber bei 2 lieber A" goes to the model.
    static func isAffirmative(_ utterance: String) -> Bool {
        affirmative.contains(normalized(utterance))
    }

    private static let affirmative: Set<String> = [
        "ja", "jap", "jo", "jawohl", "genau", "richtig", "stimmt", "passt", "ja passt", "passt so", "ja passt so",
        "ja genau", "ja richtig", "ja bitte", "ja das passt", "das passt", "korrekt", "ok", "okay", "ja okay",
        "schick ab", "ja schick ab", "abschicken", "ja abschicken", "mach so", "ja mach so",
        "yes", "yeah", "yep", "yup", "correct", "right", "thats right", "that's right", "sounds good", "yes please",
        "go ahead", "send it", "yes send it", "perfect", "exactly",
    ]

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

    // MARK: What the model says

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
