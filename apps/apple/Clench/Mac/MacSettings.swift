#if os(macOS)
import AppKit
import ClenchKit
import ClenchUI
import SwiftUI

/// The two shortcuts that work in every app: click one to record a new
/// chord, or reset it.
struct GlobalShortcutsSettings: View {
    @Environment(AppModel.self) private var model
    @Environment(MacCoordinator.self) private var mac
    @State private var recording: HotKeys.Action?
    @State private var monitor: Any?
    @State private var problem: String?

    var body: some View {
        Section {
            row(.read, "Read", "Hold to read, or tap to keep reading")
            row(.catchClipboard, "Catch", "Save the link or text on the clipboard")
        } header: {
            Text("In every app")
        } footer: {
            Text(note).foregroundStyle(hasProblem ? AnyShapeStyle(.red) : AnyShapeStyle(.secondary))
        }
        .onDisappear { stop() }
    }

    private var hasProblem: Bool {
        problem != nil || !mac.shortcutProblems.isEmpty
    }

    private var note: String {
        if let problem { return problem }
        if let first = HotKeys.Action.allCases.compactMap({ mac.shortcutProblems[$0] }).first { return first }
        return recording == nil ? "Click a shortcut, then press the new one. It needs Control or Command."
            : "Press the new shortcut. Esc cancels."
    }

    private func key(_ action: HotKeys.Action) -> GlobalHotKey {
        action == .read ? model.preferences.globalRead : model.preferences.globalCatch
    }

    private func standard(_ action: HotKeys.Action) -> GlobalHotKey {
        action == .read ? .read : .catchClipboard
    }

    private func set(_ action: HotKeys.Action, _ key: GlobalHotKey) {
        if action == .read { model.preferences.globalRead = key } else { model.preferences.globalCatch = key }
    }

    private func row(_ action: HotKeys.Action, _ title: String, _ detail: String) -> some View {
        let isRecording = recording == action
        return LabeledContent {
            Button {
                if isRecording { stop() } else { begin(action) }
            } label: {
                ShortcutField(label: key(action).label, recording: isRecording, prompt: "Press keys")
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(title) shortcut")
            .accessibilityValue(key(action).label)
            .accessibilityHint("Click, then press a new shortcut")
            Button("Reset") {
                stop()
                problem = nil
                set(action, standard(action))
            }
            .disabled(key(action) == standard(action))
            .accessibilityLabel("Reset \(title) shortcut")
        } label: {
            Text(title)
            Text(detail)
        }
    }

    private func begin(_ action: HotKeys.Action) {
        stop()
        problem = nil
        recording = action
        mac.suspendShortcuts(true)
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            let key = GlobalHotKey(event: event)
            let cancel = event.keyCode == 53 && event.modifierFlags.intersection([.command, .control, .option, .shift]).isEmpty
            MainActor.assumeIsolated { record(key, cancel: cancel) }
            return nil
        }
    }

    private func record(_ key: GlobalHotKey?, cancel: Bool) {
        guard let action = recording else { return }
        defer { stop() }
        guard !cancel, let key else { return }
        guard key.isUsable else {
            problem = "\(key.label) would take a key you type. Add Control or Command."
            return
        }
        let other: HotKeys.Action = action == .read ? .catchClipboard : .read
        guard key != self.key(other) else {
            problem = "\(key.label) is already the other shortcut."
            return
        }
        set(action, key)
    }

    private func stop() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
        if recording != nil {
            recording = nil
            mac.suspendShortcuts(false)
        }
    }
}

/// How the Mac app starts and shows itself.
struct MacAppSettings: View {
    @Environment(AppModel.self) private var model
    @Environment(MacCoordinator.self) private var mac

    var body: some View {
        @Bindable var model = model
        Section {
            Toggle("Open at login", isOn: Binding(get: { mac.openAtLogin }, set: { mac.setOpenAtLogin($0) }))
            Toggle("Show in the Dock", isOn: $model.preferences.showInDock)
        } footer: {
            Text("clench lives in the menu bar either way.")
        }
        Section {
            LabeledContent("Welcome") {
                Button("Replay") { mac.replayWelcome() }
            }
            LabeledContent("Reader position") {
                Button("Put Back Under the Menu Bar") { mac.resetSlitPosition() }
                    .disabled(!mac.slitMoved)
            }
        }
    }
}

/// What the rest of the screen does while the reader plays.
struct BlindersSettings: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Section {
            Picker("While reading, the rest of the screen", selection: $model.preferences.blinders) {
                ForEach(Preferences.Blinders.allCases, id: \.self) { Text($0.label).tag($0) }
            }
        } footer: {
            Text("The reader hangs under the menu bar, over whatever you are doing.")
        }
    }
}

/// A key or chord as the settings show it, outlined while it waits for a
/// new one.
struct ShortcutField: View {
    let label: String
    let recording: Bool
    let prompt: String

    var body: some View {
        Text(recording ? prompt : label)
            .foregroundStyle(recording ? .secondary : .primary)
            .padding(.horizontal, 8)
            .frame(minWidth: 88, minHeight: 22)
            .background(.quaternary.opacity(0.6), in: .rect(cornerRadius: 5))
            .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(Color.accentColor, lineWidth: recording ? 2 : 0))
            .contentShape(.rect)
    }
}
#endif
