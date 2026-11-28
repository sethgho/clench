import Foundation

public extension QueueStore {
    /// Records where `reader` stopped on item `id`: position, speed, the
    /// engine's summary at that point, and whether it was finished. The app
    /// and the share extension's reader both save through here, so either
    /// can resume what the other left.
    @MainActor
    @discardableResult
    func recordProgress(id: UUID, reader: ReaderModel, at date: Date = .now) throws -> QueueItem {
        let finished = reader.state == .finished
        let summary = reader.summary()
        let index = Int(reader.frame.index), wpm = Int(reader.frame.wpm), words = reader.wordCount
        return try update(id: id) { item in
            item.position = .init(index: index, wpm: wpm, lastRead: date)
            item.wordCount = words
            item.summary = summary
            item.failure = nil
            if finished {
                item.state = .done
                item.finished = date
            } else {
                item.state = .reading
            }
            if DocumentLoader.isFallbackTitle(item.title, for: item), !summary.title.isEmpty {
                item.title = summary.title
            }
        }
    }
}
