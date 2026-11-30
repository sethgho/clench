import Foundation

/// What the Mac's catch notice says about an item just saved from the
/// clipboard, from the queue's record of it.
public enum CatchStatus: Equatable, Sendable {
    /// Saved; still being downloaded and read in.
    case chewing(source: String)
    /// Read in: its length and sections are known.
    case caught(title: String, detail: String)
    /// The page showed a sign-in wall instead of the content.
    case needsSignIn(host: String)
    /// Saved, but the text could not be read in.
    case failed(title: String, reason: String)

    public init(item: QueueItem, wpm: Int) {
        if let host = item.signInHost {
            self = .needsSignIn(host: host)
        } else if let failure = item.failure {
            self = .failed(title: item.title, reason: failure)
        } else if let summary = item.summary {
            let sections = summary.sections.count
            var parts = [ReadingTime.label(summary.timing.ms(at: item.wpm(default: wpm)))]
            if sections > 1 { parts.append("\(sections) sections") }
            self = .caught(title: item.title, detail: parts.joined(separator: " · "))
        } else {
            self = .chewing(source: item.host ?? "your clipboard")
        }
    }

    /// Whether the item has finished reading in, one way or another.
    public var isSettled: Bool {
        if case .chewing = self { return false }
        return true
    }

    /// Whether the item can be read now.
    public var isReadable: Bool {
        if case .caught = self { return true }
        return false
    }
}
