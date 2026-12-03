import PDFKit
import SwiftUI
import UIKit

/// A PDF from the server: PDFKit pages one below the other, fitted to the width (pinch zooms, text selectable),
/// with the current page and the page count at the bottom.
struct PDFPreview: View {
    let document: PDFDocument
    @State private var page = 1

    var body: some View {
        PDFKitView(document: document, page: $page)
            .overlay(alignment: .bottom) {
                if document.pageCount > 1 {
                    Text("Seite \(page) von \(document.pageCount)")
                        .font(Typo.sm.monospacedDigit())
                        .foregroundStyle(Theme.muted)
                        .padding(.horizontal, Gap.m).frame(minHeight: 28)
                        .background(Theme.elevated, in: Capsule())
                        .elevation(.float, radius: 14)
                        .padding(.bottom, Gap.m)
                        .allowsHitTesting(false)
                }
            }
    }
}

/// No pages to show: why, calmly, with the size.
struct PDFUnavailableView: View {
    let reason: PDFUnavailable
    let size: Int

    var body: some View {
        let bytes = ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file)
        switch reason {
        case .tooBig:
            EmptyState(icon: .file, title: String(localized: "PDF ist zu groß für die Vorschau"), text: bytes)
        case .oldServer:
            EmptyState(icon: .file, title: "PDF",
                       text: String(localized: "Hollr auf dem Server aktualisieren, um PDFs zu sehen"))
        case .unreadable:
            EmptyState(icon: .file, title: String(localized: "Keine Vorschau"),
                       text: String(localized: "Dieses PDF lässt sich nicht anzeigen (\(bytes))."))
        }
    }
}

struct PDFKitView: UIViewRepresentable {
    let document: PDFDocument
    @Binding var page: Int

    func makeCoordinator() -> Coordinator { Coordinator(page: $page) }

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.displaysPageBreaks = true
        view.backgroundColor = UIColor(Theme.bg)
        view.document = document
        view.autoScales = true
        NotificationCenter.default.addObserver(context.coordinator, selector: #selector(Coordinator.pageChanged(_:)),
                                               name: .PDFViewPageChanged, object: view)
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {
        context.coordinator.page = $page
        if view.document !== document {
            view.document = document
            view.autoScales = true
        }
    }

    static func dismantleUIView(_ view: PDFView, coordinator: Coordinator) {
        NotificationCenter.default.removeObserver(coordinator)
    }

    final class Coordinator: NSObject {
        var page: Binding<Int>

        init(page: Binding<Int>) { self.page = page }

        @objc func pageChanged(_ note: Notification) {
            guard let view = note.object as? PDFView, let current = view.currentPage,
                  let index = view.document?.index(for: current) else { return }
            if page.wrappedValue != index + 1 { page.wrappedValue = index + 1 }
        }
    }
}
