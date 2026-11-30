import Foundation

/// The stdout side of the protocol with the app (SPEC §10.2): one JSON object per line. Audio callbacks, the model
/// and replies write from different threads; one write per line keeps lines whole.
enum Wire {
    private static let lock = NSLock()

    static func send(_ message: [String: Any]) {
        guard var line = try? JSONSerialization.data(withJSONObject: message) else { return }
        line.append(0x0A)
        lock.lock()
        FileHandle.standardOutput.write(line)
        lock.unlock()
    }

    /// `value` may come from generic code as an optional inside `Any` (narrate's `String?`): nil goes out as null
    static func reply(_ id: Int, _ value: Any?) {
        var value: Any = value ?? NSNull()
        var mirror = Mirror(reflecting: value)
        while mirror.displayStyle == .optional {
            value = mirror.children.first?.value ?? NSNull()
            mirror = Mirror(reflecting: value)
        }
        send(["ev": "result", "id": id, "value": value])
    }

    static func fail(_ id: Int, _ error: Error) {
        send(["ev": "result", "id": id, "error": "\(error.localizedDescription)"])
    }

    /// trouble the app did not ask about (audio restart failed); it logs these
    static func error(_ message: String) {
        send(["ev": "error", "msg": message])
    }

    static func pcm(_ samples: [Int16]) -> String {
        samples.withUnsafeBytes { Data($0) }.base64EncodedString()
    }

    /// little-endian s16 (both Mac architectures are little-endian)
    static func samples(_ base64: String) -> [Int16]? {
        guard let data = Data(base64Encoded: base64) else { return nil }
        return data.withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
    }
}
