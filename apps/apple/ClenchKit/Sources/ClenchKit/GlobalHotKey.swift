import Foundation

/// A system-wide shortcut on the Mac: a hardware key and the modifiers held
/// with it. The key is stored by its virtual key code, so the shortcut stays
/// on the same physical key under any keyboard layout; ``keyLabel`` is how
/// that key read when the shortcut was recorded.
public struct GlobalHotKey: Codable, Hashable, Sendable {
    public var keyCode: UInt16
    public var modifiers: KeyBinding.Modifiers
    public var keyLabel: String

    public init(keyCode: UInt16, modifiers: KeyBinding.Modifiers, keyLabel: String) {
        self.keyCode = keyCode
        self.modifiers = modifiers
        self.keyLabel = keyLabel
    }

    /// ⌃⌥Space: read, from any app.
    public static let read = GlobalHotKey(keyCode: 49, modifiers: [.control, .option], keyLabel: "Space")
    /// ⌃⌥C: save what is on the clipboard, from any app.
    public static let catchClipboard = GlobalHotKey(keyCode: 8, modifiers: [.control, .option], keyLabel: "C")

    /// How the shortcut reads in a sentence, such as "⌃⌥Space".
    public var label: String {
        modifiers.symbols + keyLabel
    }

    /// One entry per keycap: "⌃", "⌥", "Space".
    public var keycaps: [String] {
        modifiers.symbols.map(String.init) + [keyLabel]
    }

    /// Whether the shortcut may be system-wide. It has to hold Control or
    /// Command, so that no key typed in another app is taken by accident.
    public var isUsable: Bool {
        modifiers.contains(.control) || modifiers.contains(.command)
    }

    /// Keys with a name of their own, by virtual key code. Any other key
    /// is labelled by the character it types.
    public static func name(forKeyCode code: UInt16) -> String? {
        namedKeys[code]
    }

    private static let namedKeys: [UInt16: String] = [
        49: "Space", 36: "Return", 48: "Tab", 51: "Delete", 53: "Esc",
        123: "←", 124: "→", 125: "↓", 126: "↑",
        122: "F1", 120: "F2", 99: "F3", 118: "F4", 96: "F5", 97: "F6",
        98: "F7", 100: "F8", 101: "F9", 109: "F10", 103: "F11", 111: "F12",
    ]
}

public extension KeyBinding.Modifiers {
    /// The modifiers as their symbols, in the order macOS writes them.
    var symbols: String {
        var text = ""
        if contains(.control) { text += "⌃" }
        if contains(.option) { text += "⌥" }
        if contains(.shift) { text += "⇧" }
        if contains(.command) { text += "⌘" }
        return text
    }
}
