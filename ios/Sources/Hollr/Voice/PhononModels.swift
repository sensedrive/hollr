import CryptoKit
import Foundation
import Observation
import SwiftUI
import UIKit

/// The Phonon models on this device – the same checkpoints, registry and files as the desktop's read aloud
/// (desktop/phonon-core): Gradium's checkpoints from Ollama's registry (`library/phonon:<tag>`, no Hugging Face login),
/// one single-tensor safetensors blob per weight, each checked against its digest and merged into one
/// `model.safetensors`, with config, tokenizer and licences beside it.
///
/// Files in `<Application Support>/speech`: `models/<id>/`, `models/<id>.part/` while downloading (kept when it fails
/// or is cancelled: the next try only fetches what is missing) and `voices.jsonl` (Gradium's voice catalog: which
/// language each voice speaks). Looked up on disk every time: iOS moves the app's container on updates.
@MainActor
@Observable
final class PhononModels {
    nonisolated static let shared = PhononModels(base: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("speech", isDirectory: true))

    struct Model: Identifiable, Hashable {
        let id: String
        let name: String
        let size: String
        let languages: [VoiceLanguage]
        let license: String
        let note: String
    }

    /// The desktop's list (speech.svelte.ts) – the ones that speak German or English.
    nonisolated static let all: [Model] = [
        .init(id: "phonon-40m-multilingual", name: "Phonon 40m multilingual", size: "148 MB", languages: [.de, .en],
              license: "CC BY-NC 4.0", note: String(localized: "Deutsch und Englisch (dazu Französisch, Spanisch, Portugiesisch) – empfohlen")),
        .init(id: "phonon-40m-de", name: "Phonon 40m de", size: "126 MB", languages: [.de], license: "CC BY-NC 4.0",
              note: String(localized: "Nur Deutsch")),
        .init(id: "phonon-40m-en", name: "Phonon 40m en", size: "132 MB", languages: [.en], license: "CC BY-NC 4.0",
              note: String(localized: "Nur Englisch")),
        .init(id: "phonon-31m-en", name: "Phonon 31m en", size: "104 MB", languages: [.en], license: "Apache 2.0",
              note: String(localized: "Nur Englisch")),
    ]

    /// what a conversation downloads when no model speaks its language (SPEC §10)
    nonisolated static let recommended = "phonon-40m-multilingual"

    /// 0 … 1 per model id while it downloads
    private(set) var progress: [String: Double] = [:]
    private(set) var errors: [String: String] = [:]
    /// bumps when a model arrived or was deleted, so views and speech output look at the disk again
    private(set) var revision = 0
    @ObservationIgnored private var downloads: [String: Task<Void, Never>] = [:]

    nonisolated let base: URL

    nonisolated init(base: URL) {
        self.base = base
    }

    /// The model's folder when it is completely on the device.
    nonisolated func folder(_ id: String) -> URL? {
        let folder = base.appendingPathComponent("models/\(id)", isDirectory: true)
        let complete = PhononDownload.modelFiles.allSatisfy { FileManager.default.fileExists(atPath: folder.appendingPathComponent($0).path) }
        return complete ? folder : nil
    }

    func isDownloaded(_ id: String) -> Bool { folder(id) != nil }

    /// The downloaded model that speaks `language`: multilingual first, then 40m (the desktop's order).
    nonisolated func folder(for language: VoiceLanguage) -> URL? {
        Self.all.filter { $0.languages.contains(language) }
            .sorted { Self.rank($0) < Self.rank($1) }
            .lazy.compactMap { self.folder($0.id) }.first
    }

    nonisolated private static func rank(_ model: Model) -> Int {
        (model.id.contains("multilingual") ? 0 : 2) + (model.id.contains("40m") ? 0 : 1)
    }

    /// One of Gradium's voices (voices.jsonl).
    struct Voice: Identifiable, Hashable {
        let name: String
        let gender: String?
        let description: String?
        var id: String { name }
    }

    /// The catalog's voices of `language` the model that speaks it has (its config lists them, bakeVoices), in the
    /// catalog's order – the first is the default (desktop/phonon-core `default_voice`). Empty without a model.
    nonisolated func voices(for language: VoiceLanguage) -> [Voice] {
        guard let folder = folder(for: language),
              let config = try? JSONSerialization.jsonObject(with: Data(contentsOf: folder.appendingPathComponent("config.json"))) as? [String: Any],
              let entries = config["voices"] as? [[String: Any]],
              let catalog = try? String(contentsOf: base.appendingPathComponent("voices.jsonl"), encoding: .utf8) else { return [] }
        let known = Set(entries.compactMap { $0["name"] as? String })
        return catalog.split(separator: "\n").compactMap { line -> Voice? in
            guard let entry = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
                  entry["language"] as? String == language.rawValue,
                  let name = entry["name"] as? String, known.contains(name) else { return nil }
            return Voice(name: name, gender: entry["gender"] as? String, description: entry["description"] as? String)
        }
    }

    func download(_ id: String) {
        guard downloads[id] == nil, Self.all.contains(where: { $0.id == id }) else { return }
        progress[id] = 0
        errors[id] = nil
        // auto-lock would suspend the app and break the download: the screen stays on while one runs
        UIApplication.shared.isIdleTimerDisabled = true
        let base = base
        let started = Date()
        HollrLog.info("phonon download \(id): started")
        downloads[id] = Task {
            do {
                try await PhononDownload.run(id: id, base: base) { value in
                    Task { @MainActor in
                        // a late update after the end must not bring the bar back
                        guard let now = self.progress[id] else { return }
                        if Int(value * 4) > Int(now * 4) { HollrLog.info("phonon download \(id): \(Int(value * 4) * 25) %") }
                        self.progress[id] = max(now, value)
                    }
                }
                HollrLog.info("phonon download \(id): done in \(Int(Date().timeIntervalSince(started))) s")
            } catch is CancellationError {
                HollrLog.info("phonon download \(id): cancelled")
            } catch let error as URLError where error.code == .cancelled {
                HollrLog.info("phonon download \(id): cancelled")
            } catch {
                errors[id] = error.localizedDescription
                HollrLog.error("phonon download \(id): failed \(error)")
            }
            downloads[id] = nil
            progress[id] = nil
            if downloads.isEmpty { UIApplication.shared.isIdleTimerDisabled = false }
            revision += 1
        }
    }

    /// Waits for the running download of `id`, if one runs; true = the model is on the device.
    func finished(_ id: String) async -> Bool {
        await downloads[id]?.value
        return isDownloaded(id)
    }

    /// Stops a download; what it fetched stays for the next try.
    func cancel(_ id: String) {
        downloads[id]?.cancel()
    }

    /// Removes a model, and what an unfinished download of it left behind.
    func delete(_ id: String) {
        cancel(id)
        let folder = base.appendingPathComponent("models/\(id)", isDirectory: true)
        for url in [folder, folder.appendingPathExtension("part")] { try? FileManager.default.removeItem(at: url) }
        errors[id] = nil
        revision += 1
    }
}

// MARK: - Download

/// Ollama's registry → a model folder ptts loads like a Hugging Face checkpoint (desktop/phonon-core/src/download.rs).
enum PhononDownload {
    static let registry = "https://registry.ollama.ai/v2/library/phonon"
    /// ptts' pinned voice catalog (`hf://gradium/phonon-voices@<commit>`, ptts::voice_catalog::DEFAULT_VOICE_CATALOG)
    static let catalogURL = URL(string: "https://huggingface.co/gradium/phonon-voices/resolve/da6c9ec0d47be8df5c87c730a3aa97187f3229c3/voices.jsonl")!
    /// its content at that commit, checked like the model's blobs
    static let catalogSHA256 = "874f34998ce581b94f2b8912aa015639f52b5fd62eba3ba11e1b64dcaed7d802"
    /// what a finished model folder holds
    static let modelFiles = ["config.json", "tokenizer.json", "model.safetensors"]
    /// parallel blob downloads: a checkpoint is ~300 small files, each behind a redirect
    static let parallel = 6

    struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    struct Layer: Decodable {
        let mediaType: String
        let digest: String
        let size: Int64
        let name: String?

        /// The digest's hex part – also the blob's file name, so it must be exactly that.
        func sha256() throws -> String {
            let hex = digest.hasPrefix("sha256:") ? String(digest.dropFirst("sha256:".count)) : ""
            guard hex.count == 64, hex.allSatisfy({ $0.isHexDigit && !$0.isUppercase }) else {
                throw Failure(message: String(localized: "Unerwarteter Eintrag im Modell-Manifest: \(digest)"))
            }
            return hex
        }

        var kind: String {
            let prefix = "application/vnd.ollama.image."
            return mediaType.hasPrefix(prefix) ? String(mediaType.dropFirst(prefix.count)) : mediaType
        }
    }

    private struct Manifest: Decodable { let layers: [Layer] }

    /// Downloads `phonon-<tag>` into `<base>/models/<id>` (via `<id>.part`); `progress` gets 0 … 1.
    static func run(id: String, base: URL, progress: @escaping @Sendable (Double) -> Void) async throws {
        let fm = FileManager.default
        let target = base.appendingPathComponent("models/\(id)", isDirectory: true)
        let part = target.appendingPathExtension("part")
        let blobs = part.appendingPathComponent("blobs", isDirectory: true)
        try fm.createDirectory(at: blobs, withIntermediateDirectories: true)
        let tag = id.hasPrefix("phonon-") ? String(id.dropFirst("phonon-".count)) : id

        var request = URLRequest(url: URL(string: "\(registry)/manifests/\(tag)")!)
        request.setValue("application/vnd.docker.distribution.manifest.v2+json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        try check(response)
        let layers = try JSONDecoder().decode(Manifest.self, from: data).layers
        let total = max(1, layers.reduce(0) { $0 + $1.size })

        // the merge and the catalog are the last few percent
        let bytes = Bytes()
        let reporter = Task {
            while !Task.isCancelled {
                progress(Double(bytes.total) / Double(total) * 0.97)
                try? await Task.sleep(for: .milliseconds(100))
            }
        }
        defer { reporter.cancel() }
        try await downloadBlobs(layers, into: blobs, bytes: bytes)

        let tensors = try layers.filter { $0.kind == "tensor" }.map { blobs.appendingPathComponent(try $0.sha256()) }
        guard !tensors.isEmpty else { throw Failure(message: String(localized: "Das Modell im Registry hat keine Gewichte")) }
        let names = try mergeSafetensors(tensors, into: part.appendingPathComponent("model.safetensors"))
        // the merge doesn't look at cancellation: a cancel during it must not install the model
        try Task.checkCancellation()
        var licenses = 0
        for layer in layers {
            let blob = blobs.appendingPathComponent(try layer.sha256())
            let name: String
            switch layer.kind {
            case "json":
                guard let n = layer.name, !n.isEmpty, !n.hasPrefix("."),
                      n.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "-_.".contains($0)) }) else { continue }
                name = n
            case "license":
                // the voice catalog's licence comes along too; the model's own is LICENSE.txt
                let text = (try? String(contentsOf: blob, encoding: .utf8)) ?? ""
                if text.split(separator: "\n", maxSplits: 1).first?.contains("phonon-voices") == true {
                    name = "LICENSE-voices.txt"
                } else {
                    licenses += 1
                    name = licenses == 1 ? "LICENSE.txt" : "LICENSE-\(licenses).txt"
                }
            default:
                continue
            }
            let dest = part.appendingPathComponent(name)
            try? fm.removeItem(at: dest)
            try fm.copyItem(at: blob, to: dest)
        }
        guard modelFiles.allSatisfy({ fm.fileExists(atPath: part.appendingPathComponent($0).path) }) else {
            throw Failure(message: String(localized: "Das Modell im Registry ist unvollständig (config.json / tokenizer.json fehlen)"))
        }
        try bakeVoices(config: part.appendingPathComponent("config.json"), tensors: names)
        // voice names → language; only nice to have (without it the model's default voice speaks)
        let catalog = base.appendingPathComponent("voices.jsonl")
        if !fm.fileExists(atPath: catalog.path) {
            do {
                try await fetch(catalogURL, to: catalog, sha256: catalogSHA256, bytes: Bytes())
            } catch {
                HollrLog.error("phonon voice catalog: \(error)")
            }
        }
        // the last moment a cancel can still stop it: after this the model is in place
        try Task.checkCancellation()
        try fm.removeItem(at: blobs)
        try? fm.removeItem(at: target)
        try fm.moveItem(at: part, to: target)
        progress(1)
    }

    /// Downloads the blobs `blobs` doesn't have yet, `parallel` at a time, each checked against its digest.
    private static func downloadBlobs(_ layers: [Layer], into blobs: URL, bytes: Bytes) async throws {
        var todo: [(URL, String, URL)] = []
        for layer in layers {
            let hash = try layer.sha256()
            let file = blobs.appendingPathComponent(hash)
            // only a verified download gets its final name
            let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int64) ?? nil
            if size == layer.size {
                bytes.add(layer.size)
            } else {
                todo.append((URL(string: "\(registry)/blobs/\(layer.digest)")!, hash, file))
            }
        }
        try await withThrowingTaskGroup(of: Void.self) { group in
            var running = 0
            for (url, hash, file) in todo {
                // `parallel` at a time; the first failure leaves the group, which cancels the rest
                if running == parallel {
                    try await group.next()
                    running -= 1
                }
                group.addTask { try await fetch(url, to: file, sha256: hash, bytes: bytes) }
                running += 1
            }
            try await group.waitForAll()
        }
    }

    /// One file into `dest` (via `<dest>.part`), counted into `bytes` while it arrives. With `sha256` the content
    /// must hash to it.
    static func fetch(_ url: URL, to dest: URL, sha256: String?, bytes: Bytes) async throws {
        let fm = FileManager.default
        let part = dest.appendingPathExtension("part")
        let holder = TaskHolder()
        do {
            try await withTaskCancellationHandler {
                try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                    let task = URLSession.shared.downloadTask(with: url) { location, response, error in
                        // the temporary file is gone once this returns: moved right here
                        do {
                            if let error { throw error }
                            try check(response)
                            guard let location else { throw URLError(.cannotOpenFile) }
                            try? FileManager.default.removeItem(at: part)
                            try FileManager.default.moveItem(at: location, to: part)
                            continuation.resume()
                        } catch {
                            continuation.resume(throwing: error)
                        }
                    }
                    holder.set(task)
                    bytes.track(task)
                    task.resume()
                }
            } onCancel: {
                holder.cancel()
            }
        } catch {
            bytes.end(holder, counted: false)
            throw error
        }
        bytes.end(holder, counted: true)
        defer { try? fm.removeItem(at: part) }
        if let sha256, try hash(of: part) != sha256 {
            throw Failure(message: String(localized: "Download beschädigt (Prüfsumme stimmt nicht)"))
        }
        try? fm.removeItem(at: dest)
        try fm.moveItem(at: part, to: dest)
    }

    private static func check(_ response: URLResponse?) throws {
        guard let status = (response as? HTTPURLResponse)?.statusCode else { return }
        if status == 404 { throw Failure(message: String(localized: "Datei nicht gefunden (404)")) }
        if !(200..<300).contains(status) { throw Failure(message: String(localized: "Download fehlgeschlagen: HTTP \(status)")) }
    }

    static func hash(of file: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        var hasher = SHA256()
        while let chunk = try handle.read(upToCount: 1 << 20), !chunk.isEmpty {
            hasher.update(data: chunk)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    /// Merges single-tensor safetensors blobs (in order) into one safetensors file at `out`: one header with the
    /// offsets moved along, then the blobs' data back to back, streamed from disk. Returns the tensor names.
    static func mergeSafetensors(_ blobs: [URL], into out: URL) throws -> [String] {
        let broken = { (what: String) in Failure(message: String(localized: "Modellteil \(what) ist beschädigt")) }
        var header: [String: Any] = [:]
        // (blob, where its data starts, how long it is)
        var parts: [(URL, UInt64, UInt64)] = []
        var offset: UInt64 = 0
        for blob in blobs {
            let f = try FileHandle(forReadingFrom: blob)
            defer { try? f.close() }
            guard let lenBytes = try f.read(upToCount: 8), lenBytes.count == 8 else { throw broken(blob.lastPathComponent) }
            let len = lenBytes.withUnsafeBytes { UInt64(littleEndian: $0.loadUnaligned(as: UInt64.self)) }
            guard len <= 1 << 20, let raw = try f.read(upToCount: Int(len)), raw.count == Int(len),
                  let tensors = try JSONSerialization.jsonObject(with: raw) as? [String: Any] else { throw broken(blob.lastPathComponent) }
            var data: UInt64 = 0
            for (name, value) in tensors where name != "__metadata__" {
                guard let info = value as? [String: Any], let range = info["data_offsets"] as? [NSNumber], range.count == 2,
                      range[0].uint64Value <= range[1].uint64Value else { throw broken(name) }
                guard header[name] == nil else { throw Failure(message: String(localized: "Tensor \(name) doppelt im Modell")) }
                header[name] = ["dtype": info["dtype"] ?? NSNull(), "shape": info["shape"] ?? NSNull(),
                                "data_offsets": [offset + range[0].uint64Value, offset + range[1].uint64Value]]
                data = max(data, range[1].uint64Value)
            }
            let size = try f.seekToEnd()
            guard size == 8 + len + data else { throw broken(blob.lastPathComponent) }
            parts.append((blob, 8 + len, data))
            offset += data
        }
        var head = try JSONSerialization.data(withJSONObject: header, options: [.sortedKeys, .withoutEscapingSlashes])
        // the format pads the header to 8 bytes, so the data starts aligned
        head.append(contentsOf: [UInt8](repeating: UInt8(ascii: " "), count: (8 - head.count % 8) % 8))
        guard FileManager.default.createFile(atPath: out.path, contents: nil) else { throw broken("model.safetensors") }
        let w = try FileHandle(forWritingTo: out)
        defer { try? w.close() }
        try w.write(contentsOf: withUnsafeBytes(of: UInt64(head.count).littleEndian) { Data($0) })
        try w.write(contentsOf: head)
        for (blob, start, length) in parts {
            let f = try FileHandle(forReadingFrom: blob)
            defer { try? f.close() }
            try f.seek(toOffset: start)
            var left = length
            while left > 0 {
                guard let chunk = try f.read(upToCount: Int(min(left, 4 << 20))), !chunk.isEmpty else { throw broken(blob.lastPathComponent) }
                try w.write(contentsOf: chunk)
                left -= UInt64(chunk.count)
            }
        }
        return header.keys.sorted()
    }

    /// Ollama's checkpoints carry Gradium's voices in the weights (`voices.<name>`) but their config doesn't list
    /// them, and ptts refuses tensors it doesn't know: list them as baked-in voices.
    static func bakeVoices(config: URL, tensors: [String]) throws {
        let voices = tensors.filter { $0.hasPrefix("voices.") }.map { ["name": String($0.dropFirst("voices.".count)), "prefix": $0] }
        guard var cfg = try JSONSerialization.jsonObject(with: Data(contentsOf: config)) as? [String: Any] else {
            throw Failure(message: String(localized: "config.json ist beschädigt"))
        }
        if voices.isEmpty || (cfg["voices"] as? [Any]).map({ !$0.isEmpty }) == true { return }
        cfg["voices"] = voices
        try JSONSerialization.data(withJSONObject: cfg, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]).write(to: config)
    }

    /// Bytes downloaded so far: finished files plus what the running ones received.
    final class Bytes: @unchecked Sendable {
        private let lock = NSLock()
        private var done: Int64 = 0
        private var running: [ObjectIdentifier: URLSessionTask] = [:]

        var total: Int64 {
            lock.withLock { done + running.values.reduce(0) { $0 + $1.countOfBytesReceived } }
        }

        func add(_ n: Int64) { lock.withLock { done += n } }

        func track(_ task: URLSessionTask) { lock.withLock { running[ObjectIdentifier(task)] = task } }

        /// The task is over; `counted`: its file arrived, so its bytes count as done.
        func end(_ holder: TaskHolder, counted: Bool) {
            guard let task = holder.task else { return }
            lock.withLock {
                running[ObjectIdentifier(task)] = nil
                if counted { done += task.countOfBytesReceived }
            }
        }
    }

    /// The running download task, for the cancel handler (which may run before the task exists).
    final class TaskHolder: @unchecked Sendable {
        private let lock = NSLock()
        private var cancelled = false
        var task: URLSessionTask? { lock.withLock { stored } }
        private var stored: URLSessionTask?

        func set(_ task: URLSessionTask) {
            lock.withLock {
                stored = task
                if cancelled { task.cancel() }
            }
        }

        func cancel() {
            lock.withLock {
                cancelled = true
                stored?.cancel()
            }
        }
    }
}

// MARK: - Settings

/// The Phonon models with download (progress, cancel) and delete – the settings page embeds it in its list.
struct PhononModelSection: View {
    var models = PhononModels.shared

    var body: some View {
        Section {
            ForEach(PhononModels.all) { row($0) }
                // what is on disk isn't observed: look again when a download ended or a model was deleted
                .id(models.revision)
        } header: {
            SectionHeader(title: String(localized: "Stimme (Phonon)"))
        } footer: {
            Text("Gradiums Phonon spricht auf dem Gerät, ohne Netz. Ohne geladenes Modell spricht die Systemstimme.")
                .font(Typo.sm).foregroundStyle(Theme.dim)
        }
    }

    private func row(_ model: PhononModels.Model) -> some View {
        let progress = models.progress[model.id]
        let downloaded = models.isDownloaded(model.id)
        return HStack(spacing: Gap.m) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: model.name).foregroundStyle(Theme.fg)
                Text(verbatim: "\(model.note) · \(model.license)").font(Typo.sm).foregroundStyle(Theme.muted)
                if let progress {
                    HStack(spacing: Gap.s) {
                        ProgressView(value: progress).tint(Theme.accent)
                        Text(verbatim: "\(Int(progress * 100)) %").font(Typo.monoSmall).foregroundStyle(Theme.muted)
                    }
                } else if let error = models.errors[model.id] {
                    Text(error).font(Typo.xs).foregroundStyle(Theme.warn)
                }
            }
            Spacer(minLength: Gap.s)
            if progress != nil {
                Button("Abbrechen") { models.cancel(model.id) }
                    .buttonStyle(.hollr(small: true))
            } else if downloaded {
                Button("Löschen", role: .destructive) { models.delete(model.id) }
                    .buttonStyle(.hollr(small: true))
            } else {
                Button { models.download(model.id) } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "arrow.down.circle")
                        Text(verbatim: model.size)
                    }
                }
                .buttonStyle(.hollr(.primary, small: true))
                .accessibilityLabel(String(localized: "Laden"))
            }
        }
        .padding(.vertical, 2)
    }
}
