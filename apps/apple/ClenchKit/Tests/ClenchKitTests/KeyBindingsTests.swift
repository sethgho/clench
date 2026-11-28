import Foundation
import Testing
@testable import ClenchKit

@Suite struct KeyBindingsTests {
    @Test func defaultsAreTheCurrentKeys() {
        let b = KeyBindings()
        #expect(b[.read].label == "Space")
        #expect(b[.speedUp].label == "↑")
        #expect(b[.speedDown].label == "↓")
        #expect(b[.previousSentence].label == "←")
        #expect(b[.nextSentence].label == "→")
        #expect(b[.leave].label == "Esc")
        #expect(b.isAllDefault)
    }

    @Test func rebindChangesOneAction() {
        var b = KeyBindings()
        let key = KeyBinding(key: "j", modifiers: [.shift])
        #expect(b.rebind(.speedDown, to: key) == .bound)
        #expect(b[.speedDown] == key)
        #expect(b[.speedDown].label == "⇧J")
        #expect(b[.speedUp] == ReaderAction.speedUp.defaultBinding)
        #expect(!b.isDefault(.speedDown))
        #expect(!b.isAllDefault)
    }

    @Test func aTakenKeyIsRefused() {
        var b = KeyBindings()
        #expect(b.rebind(.speedUp, to: ReaderAction.leave.defaultBinding) == .conflict(.leave))
        #expect(b[.speedUp] == ReaderAction.speedUp.defaultBinding)
        #expect(b.rebind(.speedUp, to: ReaderAction.speedUp.defaultBinding) == .bound, "its own key is fine")
    }

    @Test func modifiersMakeADifferentBinding() {
        var b = KeyBindings()
        #expect(b.rebind(.speedUp, to: KeyBinding(key: "space", modifiers: [.shift])) == .bound)
        #expect(b.action(for: KeyBinding(key: "space")) == .read)
        #expect(b.action(forKey: "space") == .read, "first match wins when releasing")
    }

    @Test func resetRestoresDefaults() {
        var b = KeyBindings()
        b.rebind(.leave, to: KeyBinding(key: "q"))
        b.rebind(.read, to: KeyBinding(key: "return"))
        #expect(b.reset(.leave) == .bound)
        #expect(b.isDefault(.leave))
        #expect(!b.isDefault(.read))
        b.resetAll()
        #expect(b == KeyBindings())
    }

    @Test func resetIsRefusedWhileAnotherActionHoldsTheDefault() {
        var b = KeyBindings()
        b.rebind(.read, to: KeyBinding(key: "q"))
        b.rebind(.leave, to: ReaderAction.read.defaultBinding)
        #expect(b.reset(.read) == .conflict(.leave))
        #expect(b[.read] == KeyBinding(key: "q"))
    }

    @Test func bindingsRoundTrip() throws {
        var b = KeyBindings()
        b.rebind(.nextSentence, to: KeyBinding(key: "l", modifiers: [.option, .command]))
        let data = try JSONEncoder().encode(b)
        #expect(try JSONDecoder().decode(KeyBindings.self, from: data) == b)
    }

    @Test func missingOrOldDataGivesDefaults() throws {
        #expect(try decode("{}") == KeyBindings())
        #expect(try decode(#"{"bindings": 4}"#) == KeyBindings())
        #expect(try decode(#"{"bindings": {}}"#) == KeyBindings())
    }

    @Test func partialAndUnreadableEntriesFallBackPerAction() throws {
        let b = try decode(#"""
        {"bindings": {"leave": {"key": "q"}, "speedUp": {"key": ""}, "read": "x", "future": {"key": "z"}}}
        """#)
        #expect(b[.leave] == KeyBinding(key: "q"))
        #expect(b[.speedUp] == ReaderAction.speedUp.defaultBinding)
        #expect(b[.read] == ReaderAction.read.defaultBinding)
    }

    @Test func clashingSavedBindingsResetToDefaults() throws {
        let b = try decode(#"{"bindings": {"leave": {"key": "space"}}}"#)
        #expect(b == KeyBindings())
    }

    @Test func preferencesWithoutBindingsGetDefaults() throws {
        let prefs = try JSONDecoder().decode(Preferences.self, from: Data(#"{"theme": "harbor"}"#.utf8))
        #expect(prefs.keyBindings == KeyBindings())
    }

    @Test func preferencesKeepBindingsInDefaults() {
        let suite = "clench-tests-\(UUID().uuidString)"
        defer { UserDefaults().removePersistentDomain(forName: suite) }
        var prefs = Preferences()
        prefs.keyBindings.rebind(.leave, to: KeyBinding(key: "q"))
        prefs.readingControl = .hold
        PreferencesStore(suiteName: suite).save(prefs)
        let loaded = PreferencesStore(suiteName: suite).load()
        #expect(loaded.keyBindings[.leave] == KeyBinding(key: "q"))
        #expect(loaded.readingControl == .hold)
    }

    private func decode(_ json: String) throws -> KeyBindings {
        try JSONDecoder().decode(KeyBindings.self, from: Data(json.utf8))
    }
}
