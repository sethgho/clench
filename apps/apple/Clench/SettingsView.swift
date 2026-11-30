import ClenchKit
import ClenchUI
import SwiftUI

#if os(iOS)
/// Settings on iPhone and iPad: one grouped form with a Done button.
struct SettingsView: View {
    var onClose: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                ReadingControlSettings()
                ReaderSettings()
                AppearanceSettings()
                SignedInSitesView()
                AboutSettings()
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", action: onClose)
                }
            }
        }
    }
}
#else
/// The tabs of the Mac settings window.
enum SettingsPane: CaseIterable {
    case general, reading, shortcuts

    var title: String {
        switch self {
        case .general: "General"
        case .reading: "Reading"
        case .shortcuts: "Shortcuts"
        }
    }

    var symbol: String {
        switch self {
        case .general: "gearshape"
        case .reading: "text.word.spacing"
        case .shortcuts: "keyboard"
        }
    }
}

/// One tab of the Mac settings window, as a grouped form.
struct SettingsView: View {
    let pane: SettingsPane

    static let width: CGFloat = 540

    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Form {
            switch pane {
            case .general:
                AppearanceSettings()
                MacAppSettings()
                SignedInSitesView()
                AboutSettings()
            case .reading:
                ReadingControlSettings()
                BlindersSettings()
                ReaderSettings()
            case .shortcuts:
                GlobalShortcutsSettings()
                KeyBindingsSettings(bindings: $model.preferences.keyBindings)
            }
        }
        .formStyle(.grouped)
        .frame(width: Self.width)
    }
}
#endif

/// Hold, or hold or tap.
struct ReadingControlSettings: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Section {
            Picker("Reading control", selection: $model.preferences.readingControl) {
                ForEach(Preferences.ReadingControl.allCases, id: \.self) { Text($0.label).tag($0) }
            }
        } footer: {
            Text(model.preferences.readingControl == .hold
                 ? "Reading plays only while you hold \(target)."
                 : "Hold \(target) to read, or tap it quickly to keep reading until the next tap.")
        }
    }

    private var target: String {
        #if os(macOS)
        "the read key"
        #else
        "the screen"
        #endif
    }
}

/// Word size and starting speed; on iOS also the side the speed tape is on.
struct ReaderSettings: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Section {
            Picker("Word size", selection: $model.preferences.wordSize) {
                ForEach(Preferences.WordSize.allCases, id: \.self) { Text($0.label).tag($0) }
            }
            #if os(iOS)
            Picker("Speed tape slides in from", selection: $model.preferences.tapeSide) {
                ForEach(Preferences.Edge.allCases, id: \.self) { Text($0.label).tag($0) }
            }
            #endif
            LabeledContent("Starting speed") {
                HStack(spacing: 10) {
                    Text(verbatim: "\(model.preferences.defaultWpm) wpm")
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                    Stepper("Starting speed", value: $model.preferences.defaultWpm, in: 100...1500, step: 10)
                        .labelsHidden()
                        .accessibilityValue("\(model.preferences.defaultWpm) words per minute")
                }
            }
        } footer: {
            Text("The starting speed is for things you haven’t started. Each item keeps the speed you last read it at.")
        }
    }
}

/// System, light or dark, and the theme.
struct AppearanceSettings: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Section("Appearance") {
            Picker("Appearance", selection: $model.preferences.appearance) {
                ForEach(Preferences.Appearance.allCases, id: \.self) { Text($0.label).tag($0) }
            }
            VStack(alignment: .leading, spacing: 10) {
                Text("Theme")
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: columns), spacing: 10) {
                    ForEach(ThemeFamily.allCases) { family in
                        let on = family == model.preferences.theme
                        Button {
                            model.preferences.theme = family
                        } label: {
                            ThemeSwatch(family, selected: on, compact: compact)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(family.label) theme")
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
            }
            .padding(.vertical, 4)
        }
    }

    #if os(macOS)
    private let columns = 4
    private let compact = true
    #else
    private let columns = 2
    private let compact = false
    #endif
}

struct AboutSettings: View {
    var body: some View {
        Section("About") {
            Text(verbatim: BuildInfo.current.summary)
                .font(.footnote.monospaced())
                .foregroundStyle(.secondary)
                .textSelection(.enabled)
        }
    }
}
