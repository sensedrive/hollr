import SwiftUI
import UIKit
import WebKit

/// What the HTML viewer shows: the rendered page or its source (remembered per app).
enum HTMLMode: String, CaseIterable {
    case preview, source

    var title: String {
        switch self {
        case .preview: return String(localized: "Vorschau")
        case .source: return String(localized: "Quelltext")
        }
    }
}

/// An HTML file from the server, rendered on a white sheet without JavaScript, network or navigation.
struct HTMLPreview: View {
    let html: String
    let truncated: Bool

    var body: some View {
        VStack(spacing: Gap.s) {
            if truncated { TruncatedNote() }
            SandboxedHTMLView(html: html, dark: Palette.current.isDark)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: Radius.lg, style: .continuous))
                .elevation(.card, radius: Radius.lg)
        }
        .padding(.horizontal, Gap.s)
        .padding(.vertical, Gap.s)
    }
}

/// „Gekürzt“: the server sent only the start of the file.
struct TruncatedNote: View {
    var body: some View {
        HStack(spacing: Gap.s) {
            IconView(.info, size: 13).foregroundStyle(Theme.muted)
            Text("Gekürzt – nur der Anfang wird angezeigt").font(Typo.sm).foregroundStyle(Theme.muted)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, Gap.m).padding(.vertical, Gap.s)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: Radius.md, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.md, style: .continuous).strokeBorder(Theme.border, lineWidth: 1))
    }
}

/// Untrusted HTML: a Content-Security-Policy that loads nothing but inline styles and data: images/fonts.
enum HTMLSandbox {
    static let policy = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"

    /// The policy as the document's very first element (after a leading doctype, which keeps standards mode):
    /// nothing the page puts before it can load. Later `<html>`/`<head>` tags only merge into the open ones.
    static func prepare(_ html: String) -> String {
        let meta = "<meta http-equiv=\"Content-Security-Policy\" content=\"\(policy)\">"
        if let doctype = html.range(of: "\\A[\\s\\u{FEFF}]*<!doctype[^>]*>", options: [.regularExpression, .caseInsensitive]) {
            return html.replacingCharacters(in: doctype.upperBound..<doctype.upperBound, with: meta)
        }
        return meta + html
    }
}

/// WKWebView with JavaScript off, no message handlers, no persistent data, no link previews; every navigation but
/// the initial load is cancelled (http/https links open in Safari). Follows the app's light/dark, so the page's own
/// `prefers-color-scheme` applies; pinch zoom works even where the page's viewport forbids it.
struct SandboxedHTMLView: UIViewRepresentable {
    let html: String
    let dark: Bool

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.websiteDataStore = .nonPersistent()
        config.ignoresViewportScaleLimits = true
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.allowsLinkPreview = false
        view.allowsBackForwardNavigationGestures = false
        view.isOpaque = true
        view.backgroundColor = .white
        view.scrollView.backgroundColor = .white
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        let style: UIUserInterfaceStyle = dark ? .dark : .light
        if view.overrideUserInterfaceStyle != style { view.overrideUserInterfaceStyle = style }
        context.coordinator.load(html, in: view)
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate {
        private var loaded: String?
        /// set right before our own load: the one navigation that may happen
        private var expectsLoad = false

        func load(_ html: String, in view: WKWebView) {
            guard html != loaded else { return }
            loaded = html
            expectsLoad = true
            view.loadHTMLString(HTMLSandbox.prepare(html), baseURL: nil)
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            if expectsLoad, action.targetFrame?.isMainFrame == true, action.navigationType == .other {
                expectsLoad = false
                return .allow
            }
            guard action.navigationType == .linkActivated, let url = action.request.url else { return .cancel }
            // "#section" inside the page: same document, only scrolls
            if url.scheme == "about", url.fragment != nil, action.targetFrame?.isMainFrame == true { return .allow }
            if let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" {
                await UIApplication.shared.open(url)
            }
            return .cancel
        }
    }
}
