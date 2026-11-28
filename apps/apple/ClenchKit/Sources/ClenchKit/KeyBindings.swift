import Foundation

/// What a key does in the Mac reader.
public enum ReaderAction: String, Codable, CaseIterable, Sendable {
    case read, speedUp, speedDown, previousSentence, nextSentence, leave

    public var title: String {
        switch self {
        case .read: "Read"
        case .speedUp: "Faster"
        case .speedDown: "Slower"
        case .previousSentence: "Previous sentence"
        case .nextSentence: "Next sentence"
        case .leave: "Leave reader"
        }
    }

    public var defaultBinding: KeyBinding {
        switch self {
        case .read: KeyBinding(key: KeyBinding.space)
        case .speedUp: KeyBinding(key: KeyBinding.up)
        case .speedDown: KeyBinding(key: KeyBinding.down)
        case .previousSentence: KeyBinding(key: KeyBinding.left)
        case .nextSentence: KeyBinding(key: KeyBinding.right)
        case .leave: KeyBinding(key: KeyBinding.escape)
        }
    }
}

/// A key and the modifiers held with it. Named keys use the names below;
/// any other key is its lowercase character.
public struct KeyBinding: Codable, Hashable, Sendable {
    public struct Modifiers: OptionSet, Codable, Hashable, Sendable {
        public let rawValue: Int
        public init(rawValue: Int) { self.rawValue = rawValue }

        public static let control = Modifiers(rawValue: 1)
        public static let option = Modifiers(rawValue: 2)
        public static let shift = Modifiers(rawValue: 4)
        public static let command = Modifiers(rawValue: 8)
    }

    public static let space = "space"
    public static let `return` = "return"
    public static let escape = "escape"
    public static let tab = "tab"
    public static let delete = "delete"
    public static let up = "up"
    public static let down = "down"
    public static let left = "left"
    public static let right = "right"

    public var key: String
    public var modifiers: Modifiers

    public init(key: String, modifiers: Modifiers = []) {
        self.key = key
        self.modifiers = modifiers
    }

    private enum CodingKeys: String, CodingKey { case key, modifiers }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let key = try c.decode(String.self, forKey: .key)
        guard !key.isEmpty else {
            throw DecodingError.dataCorruptedError(forKey: .key, in: c, debugDescription: "empty key")
        }
        self.key = key
        modifiers = (try? c.decodeIfPresent(Modifiers.self, forKey: .modifiers)) ?? []
    }

    private static let keyLabels: [String: String] = [
        space: "Space", `return`: "Return", escape: "Esc", tab: "Tab", delete: "Delete",
        up: "↑", down: "↓", left: "←", right: "→",
    ]

    /// How the binding reads on a keycap, such as "⇧Space" or "←".
    public var label: String {
        var text = ""
        if modifiers.contains(.control) { text += "⌃" }
        if modifiers.contains(.option) { text += "⌥" }
        if modifiers.contains(.shift) { text += "⇧" }
        if modifiers.contains(.command) { text += "⌘" }
        return text + (Self.keyLabels[key] ?? key.uppercased())
    }
}

/// The Mac reader's key for each action. Every action always has a binding
/// and no two actions share one.
public struct KeyBindings: Codable, Hashable, Sendable {
    public enum Rebind: Equatable, Sendable {
        case bound
        /// Refused: another action already uses the key.
        case conflict(ReaderAction)
    }

    private var bindings: [ReaderAction: KeyBinding]

    public init() {
        bindings = Dictionary(uniqueKeysWithValues: ReaderAction.allCases.map { ($0, $0.defaultBinding) })
    }

    public subscript(action: ReaderAction) -> KeyBinding {
        bindings[action] ?? action.defaultBinding
    }

    public func isDefault(_ action: ReaderAction) -> Bool {
        self[action] == action.defaultBinding
    }

    public var isAllDefault: Bool {
        ReaderAction.allCases.allSatisfy(isDefault)
    }

    /// The action whose binding is `binding`, if any.
    public func action(for binding: KeyBinding) -> ReaderAction? {
        ReaderAction.allCases.first { self[$0] == binding }
    }

    /// The action bound to `key` whatever the modifiers, for releasing a
    /// held key after its modifiers let go.
    public func action(forKey key: String) -> ReaderAction? {
        ReaderAction.allCases.first { self[$0].key == key }
    }

    @discardableResult
    public mutating func rebind(_ action: ReaderAction, to binding: KeyBinding) -> Rebind {
        if let other = self.action(for: binding), other != action { return .conflict(other) }
        bindings[action] = binding
        return .bound
    }

    /// Restores one action's default, unless another action has taken it.
    @discardableResult
    public mutating func reset(_ action: ReaderAction) -> Rebind {
        rebind(action, to: action.defaultBinding)
    }

    public mutating func resetAll() {
        self = KeyBindings()
    }

    private enum CodingKeys: String, CodingKey { case bindings }

    /// Missing, unknown or unreadable entries take their defaults; saved
    /// bindings that clash with each other are dropped for all defaults.
    public init(from decoder: Decoder) throws {
        self.init()
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        let saved = (try? c.decodeIfPresent([String: LossyBinding].self, forKey: .bindings)) ?? [:]
        var loaded = self
        for action in ReaderAction.allCases {
            if let binding = saved[action.rawValue]?.value { loaded.bindings[action] = binding }
        }
        let unique = Set(ReaderAction.allCases.map { loaded[$0] })
        if unique.count == ReaderAction.allCases.count { self = loaded }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(Dictionary(uniqueKeysWithValues: bindings.map { ($0.key.rawValue, $0.value) }), forKey: .bindings)
    }

    /// A binding that decodes to nil instead of failing the whole map.
    private struct LossyBinding: Decodable {
        let value: KeyBinding?
        init(from decoder: Decoder) throws {
            value = try? KeyBinding(from: decoder)
        }
    }
}
