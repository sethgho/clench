import Foundation
import UniformTypeIdentifiers

/// What a paste, a drop, the add field or File > Open hands the library,
/// decided without touching the pasteboard or the file system so it can be
/// tested.
public enum PasteboardInput: Equatable, Sendable {
    /// A local file to read and queue (a PDF, an HTML, Markdown or text file).
    case file(URL)
    /// Something to queue as is.
    case payload(SharedPayload)

    /// File types the library opens.
    public static let openableTypes: [UTType] = [.pdf, .html, .plainText, markdown].compactMap { $0 }

    private static let markdown = UTType("net.daringfireball.markdown")

    /// The input for a pasteboard's contents: a file wins over a web link,
    /// a web link over text. `urls` are the pasteboard's URL objects (file
    /// or web), `string` its plain text.
    public static func resolve(urls: [URL], string: String?) -> PasteboardInput? {
        if let file = urls.first(where: \.isFileURL) { return .file(file) }
        if let web = urls.first(where: isWeb) { return .payload(.url(web, title: nil)) }
        guard let string else { return nil }
        return text(string).map(PasteboardInput.payload)
    }

    /// Typed or pasted text: a single web address (optionally in angle
    /// brackets, or starting with `www.`) becomes a link; anything else is
    /// queued for the engine to read as HTML, Markdown or plain text.
    public static func text(_ string: String) -> SharedPayload? {
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if let url = link(trimmed) { return .url(url, title: nil) }
        return ShareInput.payload(fromPaste: string)
    }

    /// The payload for a local file's bytes, typed by its extension.
    public static func file(_ data: Data, at url: URL) -> SharedPayload {
        .file(data, contentType: contentType(forExtension: url.pathExtension), name: url.lastPathComponent)
    }

    /// The Content-Type to hand the engine for a file extension; nil lets
    /// the engine sniff (plain text, Markdown by its own rules).
    public static func contentType(forExtension ext: String) -> String? {
        guard let type = UTType(filenameExtension: ext) else { return nil }
        if type.conforms(to: .pdf) { return "application/pdf" }
        if type.conforms(to: .html) { return "text/html" }
        if let markdown, type.conforms(to: markdown) { return "text/markdown" }
        return nil
    }

    private static func isWeb(_ url: URL) -> Bool {
        (url.scheme == "http" || url.scheme == "https") && url.host() != nil
    }

    private static func link(_ trimmed: String) -> URL? {
        var candidate = trimmed
        if candidate.hasPrefix("<"), candidate.hasSuffix(">") {
            candidate = String(candidate.dropFirst().dropLast())
        }
        guard !candidate.contains(where: \.isWhitespace) else { return nil }
        if candidate.lowercased().hasPrefix("www.") { candidate = "https://" + candidate }
        guard let url = URL(string: candidate), isWeb(url) else { return nil }
        return url
    }
}
