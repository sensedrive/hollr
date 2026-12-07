import AVKit
import CryptoKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// One piece of a file's bytes: `gate file` with an offset (server file.ts `FileChunk`). An older server ignores the
/// offset and answers its preview instead – no `offset` then.
struct FileChunk: Decodable {
    var offset: Int? = nil
    var size: Int? = nil
    var mtime: Double? = nil
    /// base64; shorter at the end of the file, "" past it
    var data: String? = nil
}

/// A file the preview can't show from `gate file`'s answer (a video, a ZIP, a PDF over 15 MB), fetched whole in pieces
/// into the Caches folder: played there, or handed to the system. The same path, size and mtime reuse the copy.
enum FileFetch {
    /// bytes one `gate file` answer carries at most (server CHUNK_LIMIT)
    static let piece = 4 * 1024 * 1024

    enum Failure: LocalizedError {
        /// the server answered a preview instead of a piece
        case oldServer
        /// size or mtime moved between the pieces
        case changed

        var errorDescription: String? {
            switch self {
            case .oldServer: return String(localized: "Hollr auf dem Server ist zu alt – unter Server › Werkzeuge aktualisieren.")
            case .changed: return String(localized: "Die Datei hat sich auf dem Server geändert – erneut versuchen.")
            }
        }
    }

    /// The pieces a file of `size` bytes takes, in order.
    static func pieces(size: Int, piece: Int = piece) -> [(offset: Int, length: Int)] {
        stride(from: 0, to: max(size, 0), by: piece).map { ($0, min(piece, size - $0)) }
    }

    /// `<key>/<name>`: the key tells server, path, size and mtime apart, the name stays the file's own, so QuickLook,
    /// the share sheet and the app the system picks see its real name and extension.
    static func cacheName(server: String, path: String, size: Int, mtime: Double?) -> String {
        let key = "\(server)\n\(path)\n\(size)\n\(Int64(mtime ?? 0))"
        let hash = SHA256.hash(data: Data(key.utf8)).prefix(10).map { String(format: "%02x", $0) }.joined()
        let name = (path as NSString).lastPathComponent
        return "\(hash)/\(name.isEmpty || name == "/" ? "file" : name)"
    }

    static func cacheURL(server: Server, file: FilePreview) -> URL {
        let root = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("files")
        return root.appendingPathComponent(cacheName(server: server.id.uuidString, path: file.path, size: file.size,
                                                     mtime: file.mtime))
    }

    /// Video or audio, by the server's mime or else the extension.
    static func isMedia(_ file: FilePreview) -> Bool {
        if let mime = file.mime, mime.hasPrefix("video/") || mime.hasPrefix("audio/") { return true }
        let ext = (file.path as NSString).pathExtension
        return UTType(filenameExtension: ext)?.conforms(to: .audiovisualContent) ?? false
    }

    /// The whole file in the cache – a complete copy from before, or fetched now piece by piece. Cancelling the task
    /// stops after the piece in flight and leaves no partial file behind.
    static func fetch(_ server: Server, _ file: FilePreview, progress: @escaping @MainActor (Int) -> Void) async throws -> URL {
        let url = cacheURL(server: server, file: file)
        let fm = FileManager.default
        if let size = (try? fm.attributesOfItem(atPath: url.path))?[.size] as? Int, size == file.size { return url }
        try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let part = url.appendingPathExtension("part")
        fm.createFile(atPath: part.path, contents: nil)
        do {
            let handle = try FileHandle(forWritingTo: part)
            defer { try? handle.close() }
            for (offset, length) in pieces(size: file.size) {
                try Task.checkCancellation()
                let chunk = try await HollrClient.fs(server, ["path": file.path, "offset": offset, "length": length],
                                                     as: FileChunk.self, command: "file", seconds: 120)
                guard chunk.offset != nil else { throw Failure.oldServer }
                guard chunk.size == file.size, file.mtime == nil || chunk.mtime == file.mtime,
                      let data = Data(base64Encoded: chunk.data ?? ""), data.count == length else { throw Failure.changed }
                try handle.write(contentsOf: data)
                await progress(offset + length)
            }
            try Task.checkCancellation()
            try handle.close()
            try? fm.removeItem(at: url)
            try fm.moveItem(at: part, to: url)
            return url
        } catch {
            try? fm.removeItem(at: part)
            throw error
        }
    }

    /// What a failed fetch says, in the preview's words.
    static func message(_ error: Error) -> String {
        if case HollrError.server(let code) = error {
            switch code {
            case "not_found": return String(localized: "Nicht gefunden.")
            case "outside": return String(localized: "Nicht erlaubt: Hollr zeigt nur Dateien in deinem Home-Ordner und in /tmp.")
            case "secret": return String(localized: "Nicht erlaubt: Schlüssel, Zugangsdaten und .env-Dateien zeigt Hollr nicht an.")
            case "unreadable": return String(localized: "Die Datei lässt sich nicht lesen (keine Berechtigung?).")
            default: break
            }
        }
        return error.localizedDescription
    }
}

/// Handing a local file to the system. On the Mac the default app opens it, like a double click in the Finder (the share
/// sheet there has no "Open with"); on iPhone and iPad no app can be asked directly, so QuickLook shows it – it plays,
/// shows or lists most types and its share button offers „Öffnen in …“ for the rest.
enum SystemOpen {
    /// true when the file went to the default app; false: show it in QuickLook
    @MainActor static func defaultApp(_ url: URL) async -> Bool {
        #if targetEnvironment(macCatalyst)
        return await UIApplication.shared.open(url)
        #else
        return false
        #endif
    }
}

/// The body while a file comes down: what happens, and how far.
struct FetchProgressView: View {
    let title: String
    let done: Int
    let total: Int

    var body: some View {
        let bytes = { (n: Int) in ByteCountFormatter.string(fromByteCount: Int64(n), countStyle: .file) }
        VStack(spacing: Gap.m) {
            Text(title).font(Typo.title)
            ProgressView(value: Double(done), total: Double(max(total, 1))).tint(Theme.accent).frame(maxWidth: 280)
            Text("\(bytes(done)) von \(bytes(total))").font(Typo.sm.monospacedDigit()).foregroundStyle(Theme.muted)
        }
        .padding(Gap.xxl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Hands a local file to the system: on the Mac the default app („Mit dem System öffnen“), on iPhone and iPad the
/// share sheet („Öffnen in …“: another app, Files, AirDrop).
struct OpenWithSystemButton: View {
    let url: URL

    var body: some View {
        #if targetEnvironment(macCatalyst)
        Button { Task { await UIApplication.shared.open(url) } } label: {
            Label(String(localized: "Mit dem System öffnen"), systemImage: "arrow.up.forward.app")
        }
        .buttonStyle(.hollr(.primary, small: true))
        #else
        ShareLink(item: url) { Label(String(localized: "Öffnen in …"), systemImage: "square.and.arrow.up") }
            .buttonStyle(.hollr(.primary, small: true))
        #endif
    }
}

/// A local video or audio file in AVKit's player; `failed` when AVFoundation can't play it (a codec it lacks, WebM).
struct MediaPlayerView: View {
    let url: URL
    let failed: () -> Void
    @State private var player: AVPlayer?
    @State private var item: AVPlayerItem?

    var body: some View {
        Group {
            if let player, let item {
                VideoPlayer(player: player)
                    .onReceive(item.publisher(for: \.status)) { if $0 == .failed { failed() } }
            } else {
                Color.clear
            }
        }
        .task(id: url) {
            let asset = AVURLAsset(url: url)
            guard (try? await asset.load(.isPlayable)) == true else { return failed() }
            let item = AVPlayerItem(asset: asset)
            let player = AVPlayer(playerItem: item)
            self.item = item
            self.player = player
            player.play()
        }
        .onDisappear { player?.pause() }
    }
}
