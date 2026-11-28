import Foundation
import Testing
@testable import ClenchKit

@Suite struct SignInTests {
    @Test func streamedXArticleIsReadNotTheWall() throws {
        let fixture = try Repo.fixture("17-spa-x-article.html")
        let doc = try DocumentLoader.extract(fixture.data, contentType: "text/html; charset=utf-8", url: fixture.url)
        #expect(!doc.signInRequired)
        #expect(doc.wordCount > 1000)
        #expect(!doc.blocks.contains { $0.text == "Log in or sign up for X" })
    }

    @Test func wallIsStoredWithTheSummaryAndNamesTheHost() throws {
        let html = """
        <html><body><main><h1>Sign in</h1>
        <form action="/login"><input name="u" autocomplete="username"><input type="password" name="p"></form>
        <p>Members only.</p></main></body></html>
        """
        let doc = try DocumentLoader.extract(Data(html.utf8), contentType: "text/html", url: URL(string: "https://www.example.com/post/1"))
        #expect(doc.signInRequired && doc.partial)
        let session = try Session(document: doc, settingsJson: nil)
        let summary = ItemSummary(document: doc, session: session)
        #expect(summary.signInRequired == true)
        let item = QueueItem(url: URL(string: "https://www.example.com/post/1"), title: "t", summary: summary)
        #expect(item.signInHost == "example.com")

        let data = try JSONEncoder().encode(item)
        let decoded = try JSONDecoder().decode(QueueItem.self, from: data)
        #expect(decoded.signInHost == "example.com")

        let plain = QueueItem(url: URL(string: "https://example.com"), title: "t")
        #expect(plain.signInHost == nil)
    }
}
