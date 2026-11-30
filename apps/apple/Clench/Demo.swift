#if DEBUG
import ClenchKit
import Foundation
import SwiftUI

/// Debug-only launch arguments for screenshots and manual testing:
///
/// * `-clench-demo` fills an empty queue with sample items.
/// * `-clench-screen reader|settings|peek|finished|end` opens that screen.
/// * `-clench-settings-tab <index>` (macOS) picks the settings tab, with
///   `-clench-screen settings`.
/// * `-clench-reader dial|scrub|strip|playing` shows the reader in that state.
/// * `-clench-render <url>` (iOS) renders the URL with the signed-in web
///   session and prints how it settled and what the engine extracted.
/// * `-clench-paste add|read` (macOS) queues the clipboard at launch, as
///   Edit > Paste or Read Clipboard would.
/// * `-clench-scratch` uses a throwaway queue and settings with the sample
///   items, leaving the real ones alone.
/// * `-clench-snapshot <directory>` (macOS) draws the Mac surfaces into PNG
///   files there and quits (`Mac/Snapshots.swift`).
/// * `-clench-welcome` and `-clench-no-welcome` (macOS) force or skip the
///   first-launch welcome.
enum Demo {
    @MainActor
    static func render(_ url: URL) async {
        do {
            let page = try await PageRenderer().render(url)
            let doc = try DocumentLoader.extract(Data(page.html.utf8), contentType: "text/html; charset=utf-8", url: page.url)
            print("clench-render: \(page.html.utf8.count) bytes, settled \(page.settledAfter.map { String(format: "%.1fs", $0) } ?? "never"); "
                + "\(doc.wordCount) words, partial \(doc.partial), sign-in \(doc.signInRequired)")
        } catch {
            print("clench-render: failed: \(error)")
        }
    }

    static var arguments: [String] { ProcessInfo.processInfo.arguments }

    /// A line on standard error, for runs from a terminal.
    static func log(_ line: String) {
        FileHandle.standardError.write(Data(("clench: " + line + "\n").utf8))
    }

    static func value(_ name: String) -> String? {
        guard let i = arguments.firstIndex(of: name), arguments.indices.contains(i + 1) else { return nil }
        return arguments[i + 1]
    }

    static var enabled: Bool { arguments.contains("-clench-demo") || scratch }

    /// `-clench-scratch`: keep the queue and the settings in a throwaway
    /// place for this run, filled with the sample items.
    static var scratch: Bool { arguments.contains("-clench-scratch") || arguments.contains("-clench-snapshot") }

    static let scratchSuite = "clench.scratch"

    /// The model for a scratch run; nil for a normal one.
    @MainActor
    static func scratchModel() -> AppModel? {
        guard scratch else { return nil }
        let directory = FileManager.default.temporaryDirectory
            .appending(path: "clench-scratch-\(ProcessInfo.processInfo.processIdentifier)", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        UserDefaults.standard.removePersistentDomain(forName: scratchSuite)
        return AppModel(store: QueueStore(directory: directory), preferencesStore: PreferencesStore(suiteName: scratchSuite))
    }
    static var screen: String? { value("-clench-screen") }
    static var readerState: String? { value("-clench-reader") }

    private static let studies = """
    # Of Studies

    Studies serve for delight, for ornament, and for ability. Their chief use for delight, is in privateness and retiring; for ornament, is in discourse; and for ability, is in the judgment, and disposition of business.

    Read not to contradict and confute; nor to believe and take for granted; nor to find talk and discourse; but to weigh and consider. Some books are to be tasted, others to be swallowed, and some few to be chewed and digested.

    Reading maketh a full man; conference a ready man; and writing an exact man.
    """

    /// Seeds an empty queue in `store`.
    @MainActor
    static func seed(_ store: QueueStore, wpm: Int) {
        guard enabled, (try? store.items().isEmpty) == true else { return }
        let now = Date.now
        func add(_ title: String, _ markdown: String, url: String, added: TimeInterval, byline: String, at token: Int? = nil,
                 state: QueueItem.State = .queued) {
            let data = Data(markdown.utf8)
            guard var doc = try? DocumentLoader.extract(data, contentType: "text/markdown", url: URL(string: url)) else { return }
            doc.byline = byline
            doc.siteName = "gutenberg.org"
            guard let session = try? Session(document: doc, settingsJson: ReaderModel.settings(wpm: wpm)) else { return }
            if let token { session.seek(index: UInt64(token)) }
            let summary = ItemSummary(document: doc, session: session)
            let item = QueueItem(url: URL(string: url), title: title, added: now.addingTimeInterval(added), state: state,
                                 wordCount: summary.words,
                                 position: .init(index: token ?? 0, wpm: token == nil ? nil : wpm, lastRead: token == nil ? nil : now),
                                 summary: summary, finished: state == .done ? now : nil)
            _ = try? store.add(item, content: data, contentType: "text/markdown")
        }
        add("Nature", Sample.markdown, url: "https://www.gutenberg.org/ebooks/29433", added: -9000,
            byline: "Ralph Waldo Emerson", at: 52, state: .reading)
        add("Of Studies", studies, url: "https://www.gutenberg.org/ebooks/575", added: -8000, byline: "Francis Bacon")
        add("Self-Reliance", Sample.markdown + "\n\n" + studies + "\n\n" + Sample.markdown, url: "https://www.gutenberg.org/ebooks/16643",
            added: -7000, byline: "Ralph Waldo Emerson")
        add("A Modest Proposal", studies, url: "https://www.gutenberg.org/ebooks/1080", added: -10000,
            byline: "Jonathan Swift", state: .done)
        _ = try? store.add(QueueItem(url: URL(string: "https://example.invalid/walking"), title: "Walking",
                                     added: now.addingTimeInterval(-5000),
                                     failure: "The link saved, but the text didn’t come through."))
    }
}
#endif

