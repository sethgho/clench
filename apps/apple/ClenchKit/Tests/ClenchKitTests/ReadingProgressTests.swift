import Foundation
import Testing
@testable import ClenchKit

@Suite struct ReadingProgressTests {
    /// What the share extension's reader saves is what the app resumes from.
    @Test @MainActor func progressSavedByOneStoreResumesInAnother() throws {
        let dir = try Repo.temporaryDirectory()
        defer { try? FileManager.default.removeItem(at: dir) }
        let extensionStore = QueueStore(directory: dir)
        let text = (1...40).map { "Sentence number \($0) is here." }.joined(separator: " ")
        let entry = SharedPayload.text(text, title: nil).queueEntry()
        let item = try extensionStore.add(entry.item, content: entry.content, contentType: entry.contentType)

        let doc = try DocumentLoader.extract(try #require(entry.content), contentType: entry.contentType, url: nil)
        let reader = try ReaderModel(document: doc, settingsJSON: ReaderModel.settings(wpm: 410))
        reader.seek(57)
        let when = Date(timeIntervalSince1970: 1_800_000_000)
        try extensionStore.recordProgress(id: item.id, reader: reader, at: when)

        let resumed = try #require(try QueueStore(directory: dir).item(id: item.id))
        #expect(resumed.position.index == 57)
        #expect(resumed.position.wpm == 410)
        #expect(resumed.position.lastRead == when)
        #expect(resumed.state == .reading)
        #expect(resumed.summary?.mark.token == 57)
        #expect(resumed.wordCount == reader.wordCount)
    }
}
