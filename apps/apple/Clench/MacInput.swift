#if os(macOS)
import AppKit
import ClenchKit
import SwiftUI
import UniformTypeIdentifiers

/// Getting links, text and files into the library on the Mac: the
/// pasteboard, File > Open and the Edit menu.
@MainActor
enum MacInput {
    /// The library window, so Paste knows where it was sent.
    static weak var libraryWindow: NSWindow?

    /// What the general pasteboard holds, as library input.
    static func pasteboardInput(_ pb: NSPasteboard = .general) -> PasteboardInput? {
        let urls = pb.readObjects(forClasses: [NSURL.self], options: nil)?.compactMap { $0 as? URL } ?? []
        return PasteboardInput.resolve(urls: urls, string: pb.string(forType: .string))
    }

    /// The payload for `input`, reading a file's bytes when it is one.
    static func payload(_ input: PasteboardInput) -> SharedPayload? {
        switch input {
        case let .payload(payload):
            return payload
        case let .file(url):
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url) else { return nil }
            return PasteboardInput.file(data, at: url)
        }
    }

    /// Queues what is on the pasteboard; opens it when `read` is set.
    static func addClipboard(to model: AppModel, read: Bool) {
        guard let input = pasteboardInput(), let payload = payload(input) else {
            model.message = "The clipboard holds no link, text or file to read."
            return
        }
        if read { model.read(payload) } else { model.add(payload) }
    }

    /// File > Open: PDFs, HTML, Markdown and text files.
    static func open(into model: AppModel) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = PasteboardInput.openableTypes
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        panel.prompt = "Add"
        guard panel.runModal() == .OK else { return }
        var last: QueueItem?
        for url in panel.urls {
            if let payload = payload(.file(url)) { last = model.add(payload) ?? last }
        }
        if panel.urls.count == 1, let last { model.open(last.id) }
    }

    /// Whether the key window is editing text, so Edit menu commands belong
    /// to the text view.
    static var isEditingText: Bool {
        NSApp.keyWindow?.firstResponder is NSText
    }

    static func send(_ action: Selector) {
        NSApp.sendAction(action, to: nil, from: nil)
    }
}

/// Edit menu items that keep text editing working and make Paste in the
/// library window (outside a text field) add the clipboard.
struct MacEditCommands: Commands {
    let model: AppModel

    var body: some Commands {
        CommandGroup(replacing: .pasteboard) {
            Button("Cut") { MacInput.send(#selector(NSText.cut(_:))) }
                .keyboardShortcut("x")
            Button("Copy") { MacInput.send(#selector(NSText.copy(_:))) }
                .keyboardShortcut("c")
            Button("Paste") {
                if !MacInput.isEditingText, let library = MacInput.libraryWindow, NSApp.keyWindow === library {
                    MacInput.addClipboard(to: model, read: false)
                } else {
                    MacInput.send(#selector(NSText.paste(_:)))
                }
            }
            .keyboardShortcut("v")
            Button("Read Clipboard") { MacInput.addClipboard(to: model, read: true) }
                .keyboardShortcut("v", modifiers: [.command, .shift])
            Button("Select All") { MacInput.send(#selector(NSResponder.selectAll(_:))) }
                .keyboardShortcut("a")
        }
        CommandGroup(after: .newItem) {
            Button("Open…") { MacInput.open(into: model) }
                .keyboardShortcut("o")
        }
    }
}
#endif
