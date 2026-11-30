import Foundation

/// The reader's settings, shared by the app, its share extension and its
/// widget through the App Group's defaults.
public struct Preferences: Codable, Hashable, Sendable {
    public enum Appearance: String, Codable, CaseIterable, Sendable {
        case system, light, dark

        public var label: String {
            switch self {
            case .system: "System"
            case .light: "Light"
            case .dark: "Dark"
            }
        }
    }

    /// How the touch model reads a touch; ``ReadingControl`` picks one.
    public enum TouchMode: String, Codable, CaseIterable, Sendable {
        /// Reading lasts while the finger is down.
        case hold
        /// A tap starts reading and the next tap stops it.
        case tap
        /// Both: hold to read, or tap to keep reading.
        case either

        public var label: String {
            switch self {
            case .hold: "Hold"
            case .tap: "Tap"
            case .either: "Either"
            }
        }
    }

    public enum WordSize: String, Codable, CaseIterable, Sendable {
        case small, medium, large

        public var label: String {
            switch self {
            case .small: "Small"
            case .medium: "Medium"
            case .large: "Large"
            }
        }

        /// Point size of the reader's word on a phone and in the Mac's
        /// slit; the Mac's windowed reader doubles it.
        public var points: Double {
            switch self {
            case .small: 32
            case .medium: 40
            case .large: 48
            }
        }
    }

    public enum Edge: String, Codable, CaseIterable, Sendable {
        case left, right

        public var label: String {
            switch self {
            case .left: "Left edge"
            case .right: "Right edge"
            }
        }
    }

    /// What the rest of the screen does while the Mac reader plays.
    public enum Blinders: String, Codable, CaseIterable, Sendable {
        case off, dim, black

        public var label: String {
            switch self {
            case .off: "Stays as it is"
            case .dim: "Dims"
            case .black: "Goes black"
            }
        }

        /// How opaque the black over the screen is.
        public var opacity: Double {
            switch self {
            case .off: 0
            case .dim: 0.62
            case .black: 0.96
            }
        }
    }

    /// How a touch or the read key starts and stops reading.
    public enum ReadingControl: String, Codable, CaseIterable, Sendable {
        /// Reading lasts only while held; a quick tap does not latch.
        case hold
        /// Hold to read, or tap quickly to keep reading until the next tap.
        case holdOrTap

        public var label: String {
            switch self {
            case .hold: "Hold"
            case .holdOrTap: "Hold or tap"
            }
        }

        /// Hold on iPhone and iPad, hold or tap on the Mac.
        public static var platformDefault: ReadingControl {
            #if os(iOS)
            .hold
            #else
            .holdOrTap
            #endif
        }

        public var touchMode: TouchMode {
            switch self {
            case .hold: .hold
            case .holdOrTap: .either
            }
        }
    }

    public var theme: ThemeFamily = .default
    public var appearance: Appearance = .system
    /// Words per minute for items not read before. The engine clamps it.
    public var defaultWpm: Int = 320
    public var readingControl: ReadingControl = .platformDefault
    public var wordSize: WordSize = .medium
    public var tapeSide: Edge = .left
    public var blinders: Blinders = .dim
    /// Keys for the Mac reader.
    public var keyBindings = KeyBindings()
    /// The Mac shortcut that reads from any app.
    public var globalRead: GlobalHotKey = .read
    /// The Mac shortcut that saves the clipboard from any app.
    public var globalCatch: GlobalHotKey = .catchClipboard
    /// Whether the Mac app has a Dock icon as well as its menu bar item.
    public var showInDock = false

    public init() {}

    /// Whether to draw dark, given the system's current scheme.
    public func isDark(systemDark: Bool) -> Bool {
        switch appearance {
        case .system: systemDark
        case .light: false
        case .dark: true
        }
    }

    public func palette(systemDark: Bool) -> Palette {
        theme.palette(dark: isDark(systemDark: systemDark))
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = Preferences()
        theme = (try? c.decodeIfPresent(ThemeFamily.self, forKey: .theme)) ?? d.theme
        appearance = (try? c.decodeIfPresent(Appearance.self, forKey: .appearance)) ?? d.appearance
        defaultWpm = (try? c.decodeIfPresent(Int.self, forKey: .defaultWpm)) ?? d.defaultWpm
        readingControl = (try? c.decodeIfPresent(ReadingControl.self, forKey: .readingControl)) ?? d.readingControl
        wordSize = (try? c.decodeIfPresent(WordSize.self, forKey: .wordSize)) ?? d.wordSize
        tapeSide = (try? c.decodeIfPresent(Edge.self, forKey: .tapeSide)) ?? d.tapeSide
        blinders = (try? c.decodeIfPresent(Blinders.self, forKey: .blinders)) ?? d.blinders
        keyBindings = (try? c.decodeIfPresent(KeyBindings.self, forKey: .keyBindings)) ?? d.keyBindings
        globalRead = (try? c.decodeIfPresent(GlobalHotKey.self, forKey: .globalRead)) ?? d.globalRead
        globalCatch = (try? c.decodeIfPresent(GlobalHotKey.self, forKey: .globalCatch)) ?? d.globalCatch
        showInDock = (try? c.decodeIfPresent(Bool.self, forKey: .showInDock)) ?? d.showInDock
    }
}

/// Reads and writes ``Preferences`` in the App Group's defaults (or the
/// standard defaults when there is no App Group).
public struct PreferencesStore: Sendable {
    public static let key = "preferences"
    private let suiteName: String?

    public init(suiteName: String? = AppGroup.identifier) {
        self.suiteName = suiteName
    }

    private var defaults: UserDefaults {
        suiteName.flatMap(UserDefaults.init(suiteName:)) ?? .standard
    }

    public func load() -> Preferences {
        guard let data = defaults.data(forKey: Self.key),
              let prefs = try? JSONDecoder().decode(Preferences.self, from: data)
        else { return Preferences() }
        return prefs
    }

    public func save(_ prefs: Preferences) {
        if let data = try? JSONEncoder().encode(prefs) {
            defaults.set(data, forKey: Self.key)
        }
    }
}
