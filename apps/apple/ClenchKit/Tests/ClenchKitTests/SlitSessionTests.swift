#if os(macOS)
import Foundation
import Testing
@testable import ClenchKit
@testable import ClenchUI

/// The slit's read key, driven as the system-wide shortcut and the slit's
/// own keys drive it.
@Suite @MainActor struct SlitSessionTests {
    @MainActor
    final class Saves {
        var ids: [UUID] = []
    }

    private struct Fixture {
        let directory: URL
        let store: QueueStore
        let first: QueueItem
        let second: QueueItem
        let saves = Saves()

        init() throws {
            let directory = try Repo.temporaryDirectory()
            let store = QueueStore(directory: directory)
            self.directory = directory
            self.store = store
            first = try Self.add("First", at: 0, to: store)
            second = try Self.add("Second", at: 10, to: store)
        }

        private static func add(_ title: String, at offset: TimeInterval, to store: QueueStore) throws -> QueueItem {
            let text = (1...60).map { "Sentence number \($0) is here." }.joined(separator: " ")
            let entry = SharedPayload.text(text, title: title).queueEntry(added: Date(timeIntervalSince1970: 1_800_000_000 + offset))
            return try store.add(entry.item, content: entry.content, contentType: entry.contentType)
        }

        @MainActor
        func session(_ control: Preferences.ReadingControl = .holdOrTap) -> SlitSession {
            let store = store, saves = saves
            let source = ReaderSource(
                store: store,
                item: { try? store.item(id: $0) },
                next: { id in LibraryShelves.next(after: id, in: (try? store.items()) ?? []) },
                wpm: { _ in 600 },
                save: { id, _ in saves.ids.append(id) })
            return SlitSession(source: source, control: { control })
        }

        func cleanUp() {
            try? FileManager.default.removeItem(at: directory)
        }
    }

    private func ready(_ session: SlitSession) async throws -> ReaderModel {
        for _ in 0..<200 {
            if let reader = session.reader { return reader }
            try await Task.sleep(for: .milliseconds(10))
        }
        throw CancellationError()
    }

    private let longerThanATap = Duration.milliseconds(320)

    @Test func holdingReadsUntilTheKeyComesUp() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        _ = try await ready(session)
        #expect(!session.isPlaying)

        session.readDown()
        #expect(session.isPlaying)
        try await Task.sleep(for: longerThanATap)
        session.readUp()
        #expect(!session.isPlaying)
    }

    @Test func aTapKeepsReadingUntilTheNextPress() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        _ = try await ready(session)

        session.readDown()
        session.readUp()
        #expect(session.isPlaying, "a quick tap latches")
        session.readDown()
        #expect(!session.isPlaying, "the next press stops it")
        session.readUp()
        #expect(!session.isPlaying)
    }

    @Test func holdOnlyDoesNotLatch() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session(.hold)
        session.open(fixture.first.id)
        _ = try await ready(session)

        session.readDown()
        session.readUp()
        #expect(!session.isPlaying)
    }

    @Test func aKeyHeldBeforeTheItemIsReadyStartsReading() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        session.readDown()
        #expect(session.reader == nil, "still loading")
        _ = try await ready(session)
        #expect(session.isPlaying)
        try await Task.sleep(for: longerThanATap)
        session.readUp()
        #expect(!session.isPlaying)
    }

    @Test func aTapBeforeTheItemIsReadyKeepsReading() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        session.readDown()
        session.readUp()
        _ = try await ready(session)
        #expect(session.isPlaying)
        session.readDown()
        #expect(!session.isPlaying)
    }

    @Test func aKeyLetGoBeforeTheItemIsReadyDoesNotRead() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session(.hold)
        session.open(fixture.first.id)
        session.readDown()
        session.readUp()
        _ = try await ready(session)
        #expect(!session.isPlaying)
    }

    @Test func lookingWithoutReadingSavesNothing() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        _ = try await ready(session)
        session.close()
        #expect(fixture.saves.ids.isEmpty)
        #expect(session.itemID == nil)
    }

    @Test func readingSavesWhereItStopped() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        _ = try await ready(session)
        session.readDown()
        try await Task.sleep(for: longerThanATap)
        session.readUp()
        session.close()
        #expect(fixture.saves.ids.contains(fixture.first.id))
    }

    @Test func holdingAtTheEndReadsTheNextItem() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        let reader = try await ready(session)
        reader.seek(Int(reader.outline.tokens) - 1)
        session.readDown()
        for _ in 0..<300 where reader.state != .finished { try await Task.sleep(for: .milliseconds(10)) }
        session.readUp()
        #expect(session.isFinished)
        #expect(session.next?.id == fixture.second.id)

        session.readDown()
        #expect(session.itemID == fixture.second.id)
        let next = try await ready(session)
        #expect(next.isPlaying, "the key is still held")
        session.readUp()
    }

    @Test func speedChangesShowTheSpeed() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanUp() }
        let session = fixture.session()
        session.open(fixture.first.id)
        let reader = try await ready(session)
        let before = Int(reader.frame.wpm)
        session.nudge(10)
        #expect(Int(reader.frame.wpm) == before + 10)
        #expect(session.speedShown)
    }

    @Test func nothingToReadIsItsOwnState() {
        let fixture = try? Fixture()
        defer { fixture?.cleanUp() }
        guard let session = fixture?.session() else { return }
        session.showEmpty()
        guard case .empty = session.phase else {
            Issue.record("expected the empty state")
            return
        }
        session.readDown()
        session.readUp()
        #expect(!session.isPlaying)
    }
}
#endif
