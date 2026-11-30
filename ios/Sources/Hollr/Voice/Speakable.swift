import Foundation

/// omp's Markdown answer → sentences a voice can say, like the desktop's `speakable` (desktop/src/lib/speechText.ts):
/// code blocks skipped (unless there is nothing else), links read as their host, list items and headings as sentences
/// of their own, Markdown marks and terminal frames dropped. "" = nothing to say.
enum Speakable {
    static func text(_ markdown: String) -> String {
        let lines = markdown.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: "\n")
        let (code, prose) = splitFences(lines)
        let proseText = prose.map(inline).joined()
        let source = proseText.isEmpty && !code.isEmpty ? code.flatMap { $0 } : prose

        var out: [String] = []
        var paragraph: [String] = []
        func flush() {
            if !paragraph.isEmpty { out.append(paragraph.joined(separator: " ")) }
            paragraph = []
        }
        for raw in source {
            // terminal frames (│ … │) and quote markers around the text; ASCII | stays for tables
            var line = replace(raw, ansi, "")
            line = replace(line, #"^\s*(?:[│┃]\s*)+"#, "")
            line = replace(line, #"\s*[│┃]\s*$"#, "")
            line = replace(line, #"^\s*(?:>\s?)+"#, "")
            line = replace(line, #"\s+$"#, "")
            if line.trimmingCharacters(in: .whitespaces).isEmpty || matches(line, #"^\s*([-*_=]\s*){3,}$"#) {
                flush()
                continue
            }
            // table rows: cells with commas; the |---|---| separator goes
            if matches(line, #"^\s*\|.*\|\s*$"#) {
                if matches(line, #"^[\s|:\-]+$"#) { continue }
                flush()
                let cells = line.trimmingCharacters(in: .whitespaces).dropFirst().dropLast()
                    .split(separator: "|", omittingEmptySubsequences: false).map { inline(String($0)) }.filter { !$0.isEmpty }
                if !cells.isEmpty { out.append(sentence(cells.joined(separator: ", "))) }
                continue
            }
            if let rest = capture(line, #"^\s*#{1,6}\s+(.*)$"#) ?? capture(line, #"^\s*(?:[-*+•·]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?(.*)$"#) {
                flush()
                let text = inline(rest)
                if !text.isEmpty { out.append(sentence(text)) }
                continue
            }
            let text = inline(line)
            if !text.isEmpty { paragraph.append(text) }
        }
        flush()
        return out.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// `text` cut to about `limit` characters at a sentence end (SPEC §8.2: the last answer for the model)
    static func shortened(_ text: String, limit: Int) -> String {
        guard text.count > limit else { return text }
        var kept = ""
        for sentence in BrainText.sentences(text.replacingOccurrences(of: "\n", with: " ")) {
            if kept.count + sentence.count + 1 > limit { break }
            kept += (kept.isEmpty ? "" : " ") + sentence
        }
        return kept.isEmpty ? String(text.prefix(limit)) + "…" : kept
    }

    // MARK: Pieces

    private static let ansi = #"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)"#
    /// box drawing, block elements and the glyphs TUIs draw frames, trees and status lines with
    private static let chrome = #"[\x{2500}-\x{259f}\x{23bf}\x{23fa}\x{2800}-\x{28ff}●○◉◆◇◐◑▸▹►▶▷◂◀✓✔✗✘✱✻✽⎯⏵⏴]"#
    private static let url = #"\b(?:https?://|www\.)[^\s<>()\]]+"#

    private static func inline(_ text: String) -> String {
        var s = replace(text, ansi, "")
        s = replace(s, #"!\[([^\]]*)\]\([^)]*\)"#, "$1") // images: alt text
        s = replace(s, #"\[([^\]]+)\]\([^)]*\)"#, "$1") // links: their text
        s = mapMatches(s, #"<((?:https?://)[^>]+)>"#) { host(String($0.dropFirst().dropLast())) }
        s = mapMatches(s, url) { link in
            let tail = link.reversed().prefix { ".,;:!?".contains($0) }.count
            return host(String(link.dropLast(tail))) + link.suffix(tail)
        }
        s = replace(s, #"</?[a-zA-Z][^>]*>"#, " ") // html tags
        s = replace(s, #"`+([^`]*)`+"#, "$1") // inline code: keep the name, drop the ticks
        s = replace(s, #"(\*\*|__)(?=\S)(.+?)(?<=\S)\1"#, "$2")
        s = replace(s, #"(^|[^\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?!\w)"#, "$1$2")
        s = replace(s, #"(^|[^\w])_(?=\S)([^_]+?)(?<=\S)_(?!\w)"#, "$1$2") // not snake_case
        s = replace(s, #"~~(.+?)~~"#, "$1")
        s = replace(s, chrome, " ")
        s = replace(s, #"\s+"#, " ")
        return s.trimmingCharacters(in: .whitespaces)
    }

    /// A link is read as its host ("github.com"), not letter by letter.
    private static func host(_ link: String) -> String {
        let full = link.hasPrefix("www.") ? "https://" + link : link
        guard let host = URL(string: full)?.host else { return "" }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }

    /// a sentence of its own gets an end, so the voice pauses (headings, list items, table rows)
    private static func sentence(_ text: String) -> String {
        guard let last = text.last, !".!?:;…".contains(last) else { return text }
        return text + "."
    }

    /// lines of fenced blocks (without the fences); the text outside them otherwise
    private static func splitFences(_ lines: [String]) -> (code: [[String]], prose: [String]) {
        var code: [[String]] = []
        var prose: [String] = []
        var block: [String]?
        for line in lines {
            if matches(line, #"^\s*(```+|~~~+)"#) {
                if let open = block {
                    code.append(open)
                    block = nil
                    prose.append("") // a paragraph break where the code was
                } else {
                    block = []
                }
                continue
            }
            if block != nil { block?.append(line) } else { prose.append(line) }
        }
        if let open = block { code.append(open) } // an unclosed fence is code too
        return (code, prose)
    }

    // MARK: Regex helpers

    nonisolated(unsafe) private static var compiled: [String: NSRegularExpression] = [:]
    private static let lock = NSLock()

    private static func regex(_ pattern: String) -> NSRegularExpression {
        lock.withLock {
            if let known = compiled[pattern] { return known }
            // the patterns are constants of this file: a bad one is a programming error
            let made = try! NSRegularExpression(pattern: pattern, options: [.anchorsMatchLines])
            compiled[pattern] = made
            return made
        }
    }

    private static func replace(_ text: String, _ pattern: String, _ template: String) -> String {
        regex(pattern).stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: template)
    }

    private static func matches(_ text: String, _ pattern: String) -> Bool {
        regex(pattern).firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
    }

    private static func capture(_ text: String, _ pattern: String) -> String? {
        guard let match = regex(pattern).firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              let range = Range(match.range(at: 1), in: text) else { return nil }
        return String(text[range])
    }

    private static func mapMatches(_ text: String, _ pattern: String, _ transform: (String) -> String) -> String {
        let matches = regex(pattern).matches(in: text, range: NSRange(text.startIndex..., in: text))
        var out = text
        for match in matches.reversed() {
            guard let range = Range(match.range, in: out) else { continue }
            out.replaceSubrange(range, with: transform(String(out[range])))
        }
        return out
    }
}
