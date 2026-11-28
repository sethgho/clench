import Foundation
import Testing
@testable import ClenchKit

@Suite struct PasteboardInputTests {
    private let web = URL(string: "https://example.com/post")!
    private let file = URL(fileURLWithPath: "/tmp/paper.pdf")

    @Test func fileBeatsLinkBeatsText() {
        #expect(PasteboardInput.resolve(urls: [web, file], string: "hello") == .file(file))
        #expect(PasteboardInput.resolve(urls: [web], string: "hello") == .payload(.url(web, title: nil)))
        #expect(PasteboardInput.resolve(urls: [], string: "hello") == .payload(.pasted("hello")))
        #expect(PasteboardInput.resolve(urls: [], string: nil) == nil)
    }

    @Test func nonWebURLObjectsFallBackToText() {
        let mail = URL(string: "mailto:someone@example.com")!
        #expect(PasteboardInput.resolve(urls: [mail], string: "some words") == .payload(.pasted("some words")))
    }

    @Test func linkTextBecomesALink() {
        #expect(PasteboardInput.text("  https://example.com/post \n") == .url(web, title: nil))
        #expect(PasteboardInput.text("<https://example.com/post>") == .url(web, title: nil))
        #expect(PasteboardInput.text("www.example.com/a") == .url(URL(string: "https://www.example.com/a")!, title: nil))
        #expect(PasteboardInput.text("https://x.com/UberEng/status/2125008806249930999")
            == .url(URL(string: "https://x.com/UberEng/status/2125008806249930999")!, title: nil))
    }

    @Test func otherTextIsQueuedVerbatim() {
        let prose = "Read this: https://example.com/post is good"
        #expect(PasteboardInput.text(prose) == .pasted(prose))
        #expect(PasteboardInput.text("ftp://example.com/file") == .pasted("ftp://example.com/file"))
        #expect(PasteboardInput.text("   \n ") == nil)
        let html = "<p>Hello</p>"
        #expect(PasteboardInput.text(html) == .pasted(html))
    }

    @Test func filesAreTypedByExtension() {
        #expect(PasteboardInput.contentType(forExtension: "pdf") == "application/pdf")
        #expect(PasteboardInput.contentType(forExtension: "HTML") == "text/html")
        #expect(PasteboardInput.contentType(forExtension: "htm") == "text/html")
        #expect(PasteboardInput.contentType(forExtension: "md") == "text/markdown")
        #expect(PasteboardInput.contentType(forExtension: "txt") == nil)
        let payload = PasteboardInput.file(Data("x".utf8), at: file)
        #expect(payload == .file(Data("x".utf8), contentType: "application/pdf", name: "paper.pdf"))
    }
}
