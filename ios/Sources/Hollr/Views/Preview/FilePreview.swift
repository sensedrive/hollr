import Foundation

/// `gate file`: one path read for a preview (server file.ts `FileResult`). Every field but path and size is optional,
/// so an older server still decodes; a PDF carries `data` (base64) only from a newer server and up to 15 MB.
struct FilePreview: Decodable {
    /// the real absolute path: what a fetch in pieces (FileFetch) asks for
    let path: String
    let size: Int
    /// epoch ms
    var mtime: Double? = nil
    /// "text", "image", "binary" or "dir"
    var kind: String? = nil
    var mime: String? = nil
    var text: String? = nil
    /// base64: images, and PDFs (kind "binary", mime application/pdf)
    var data: String? = nil
    /// text cut at 1 MB; an image or PDF too big to come along (no data)
    var truncated: Bool? = nil
}

/// Files the viewer renders instead of showing their source or "Binärdatei".
enum PreviewKind {
    case html, pdf

    init?(path: String, mime: String? = nil) {
        let ext = (path as NSString).pathExtension.lowercased()
        if mime == "text/html" || ext == "html" || ext == "htm" {
            self = .html
        } else if mime == "application/pdf" || ext == "pdf" {
            self = .pdf
        } else {
            return nil
        }
    }
}

/// Why a PDF shows no pages (one over 15 MB, or one PDFKit can't read, goes to the system instead).
enum PDFUnavailable {
    /// the server doesn't send PDFs yet
    case oldServer
    /// the server refused the path (outside home, a secret)
    case unreadable
}
