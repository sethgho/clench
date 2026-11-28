import ClenchKit
import SwiftUI

public extension KeyBinding {
    private static let named: [(KeyEquivalent, String)] = [
        (.space, space), (.return, `return`), (.escape, escape), (.tab, tab), (.delete, delete),
        (.upArrow, up), (.downArrow, down), (.leftArrow, left), (.rightArrow, right),
    ]

    /// The binding a key press makes; nil for keys that cannot be bound.
    init?(_ press: KeyPress) {
        var key = Self.named.first { $0.0 == press.key }?.1
        if key == nil {
            let text = String(press.key.character).lowercased()
            guard text.count == 1, text.unicodeScalars.allSatisfy({ !$0.properties.generalCategory.isControlOrPrivate }) else {
                return nil
            }
            key = text
        }
        guard let key else { return nil }
        var modifiers: Modifiers = []
        if press.modifiers.contains(.control) { modifiers.insert(.control) }
        if press.modifiers.contains(.option) { modifiers.insert(.option) }
        if press.modifiers.contains(.shift) { modifiers.insert(.shift) }
        if press.modifiers.contains(.command) { modifiers.insert(.command) }
        self.init(key: key, modifiers: modifiers)
    }
}

private extension Unicode.GeneralCategory {
    var isControlOrPrivate: Bool {
        self == .control || self == .privateUse || self == .unassigned
    }
}

public extension KeyBindings {
    /// The action a key press triggers: the exact key and modifiers, or for
    /// a release, the key alone.
    func action(for press: KeyPress) -> ReaderAction? {
        guard let binding = KeyBinding(press) else { return nil }
        if press.phase == .up { return action(forKey: binding.key) }
        return action(for: binding)
    }
}
