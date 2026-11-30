import Foundation
import Testing
@testable import ClenchKit

@Suite struct GlobalHotKeyTests {
    @Test func defaultsReadAsWritten() {
        #expect(GlobalHotKey.read.label == "⌃⌥Space")
        #expect(GlobalHotKey.catchClipboard.label == "⌃⌥C")
        #expect(GlobalHotKey.read.keycaps == ["⌃", "⌥", "Space"])
        #expect(GlobalHotKey.read != GlobalHotKey.catchClipboard)
    }

    @Test func aShortcutNeedsControlOrCommand() {
        #expect(GlobalHotKey.read.isUsable)
        #expect(GlobalHotKey(keyCode: 49, modifiers: [.command, .shift], keyLabel: "Space").isUsable)
        #expect(!GlobalHotKey(keyCode: 49, modifiers: [.option], keyLabel: "Space").isUsable)
        #expect(!GlobalHotKey(keyCode: 49, modifiers: [.option, .shift], keyLabel: "Space").isUsable)
        #expect(!GlobalHotKey(keyCode: 49, modifiers: [], keyLabel: "Space").isUsable)
    }

    @Test func namedKeysHaveNames() {
        #expect(GlobalHotKey.name(forKeyCode: 49) == "Space")
        #expect(GlobalHotKey.name(forKeyCode: 53) == "Esc")
        #expect(GlobalHotKey.name(forKeyCode: 126) == "↑")
        #expect(GlobalHotKey.name(forKeyCode: 8) == nil, "letters are labelled by what they type")
    }

    @Test func preferencesStartWithTheDefaultShortcuts() throws {
        let prefs = try JSONDecoder().decode(Preferences.self, from: Data(#"{"theme": "harbor", "macReader": "window"}"#.utf8))
        #expect(prefs.globalRead == .read)
        #expect(prefs.globalCatch == .catchClipboard)
        #expect(prefs.blinders == .dim)
        #expect(!prefs.showInDock)
    }

    @Test func preferencesKeepShortcutsAndBlinders() {
        let suite = "clench-tests-\(UUID().uuidString)"
        defer { UserDefaults().removePersistentDomain(forName: suite) }
        var prefs = Preferences()
        prefs.globalRead = GlobalHotKey(keyCode: 15, modifiers: [.command, .shift], keyLabel: "R")
        prefs.blinders = .black
        prefs.showInDock = true
        PreferencesStore(suiteName: suite).save(prefs)
        let loaded = PreferencesStore(suiteName: suite).load()
        #expect(loaded.globalRead.label == "⇧⌘R")
        #expect(loaded.globalCatch == .catchClipboard)
        #expect(loaded.blinders == .black)
        #expect(loaded.showInDock)
    }

    @Test func blindersGoFromClearToNearlyBlack() {
        #expect(Preferences.Blinders.off.opacity == 0)
        #expect(Preferences.Blinders.dim.opacity < Preferences.Blinders.black.opacity)
        #expect(Preferences.Blinders.black.opacity < 1)
    }
}

@Suite struct CatchStatusTests {
    private func summary(sections: Int, signIn: Bool = false) -> ItemSummary {
        let timing = ItemSummary.StoredTiming(beats: 3000, fixedMs: 0)
        var summary = ItemSummary(
            title: "Nature", byline: nil, siteName: nil, words: 3000, timing: timing,
            sections: (0..<sections).map { _ in .init(title: nil, tokenStart: 0, tokenEnd: 0, words: 0, timing: .zero) },
            ticks: [], mark: .init(token: 0, section: 0, tick: 0, remaining: timing, sectionRemaining: .zero))
        summary.signInRequired = signIn ? true : nil
        return summary
    }

    @Test func anItemNotReadInYetIsChewing() {
        let item = QueueItem(url: URL(string: "https://www.gutenberg.org/ebooks/29433"), title: "gutenberg.org")
        let status = CatchStatus(item: item, wpm: 300)
        #expect(status == .chewing(source: "gutenberg.org"))
        #expect(!status.isSettled)
        #expect(!status.isReadable)
        #expect(CatchStatus(item: QueueItem(url: nil, title: "Pasted"), wpm: 300) == .chewing(source: "your clipboard"))
    }

    @Test func aReadInItemIsCaughtWithItsLength() {
        let item = QueueItem(url: URL(string: "https://example.com/a"), title: "Nature", summary: summary(sections: 9))
        let status = CatchStatus(item: item, wpm: 300)
        guard case let .caught(title, detail) = status else {
            Issue.record("expected caught, got \(status)")
            return
        }
        #expect(title == "Nature")
        #expect(detail.hasSuffix(" min · 9 sections"))
        #expect(status.isSettled)
        #expect(status.isReadable)
    }

    @Test func oneSectionIsNotCounted() {
        let item = QueueItem(url: nil, title: "Note", summary: summary(sections: 1))
        guard case let .caught(_, detail) = CatchStatus(item: item, wpm: 300) else {
            Issue.record("expected caught")
            return
        }
        #expect(detail.hasSuffix(" min"))
    }

    @Test func aWallAsksForSignIn() {
        let item = QueueItem(url: URL(string: "https://members.example.com/a"), title: "Members", summary: summary(sections: 1, signIn: true))
        let status = CatchStatus(item: item, wpm: 300)
        #expect(status == .needsSignIn(host: "members.example.com"))
        #expect(status.isSettled)
        #expect(!status.isReadable)
    }

    @Test func aFailureSaysWhy() {
        let item = QueueItem(url: URL(string: "https://example.invalid/x"), title: "example.invalid", failure: "Couldn’t reach the site.")
        #expect(CatchStatus(item: item, wpm: 300) == .failed(title: "example.invalid", reason: "Couldn’t reach the site."))
    }
}
