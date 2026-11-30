#if os(macOS)
import ClenchKit
import ClenchUI
import SwiftUI

/// The reader's keys: click a key to record a new one, reset one or all.
struct KeyBindingsSettings: View {
    @Binding var bindings: KeyBindings

    @FocusState private var recording: ReaderAction?
    @State private var problem: String?

    var body: some View {
        Section {
            ForEach(ReaderAction.allCases, id: \.self) { row($0) }
        } header: {
            Text("In the reader")
        } footer: {
            HStack {
                Text(problem ?? "Click a key, then press the new one.")
                    .foregroundStyle(problem == nil ? AnyShapeStyle(.secondary) : AnyShapeStyle(.red))
                Spacer()
                Button("Reset All") {
                    bindings.resetAll()
                    recording = nil
                    problem = nil
                }
                .disabled(bindings.isAllDefault)
            }
        }
    }

    private func row(_ action: ReaderAction) -> some View {
        let isRecording = recording == action
        return LabeledContent(action.title) {
            ShortcutField(label: bindings[action].label, recording: isRecording, prompt: "Press a key")
                .onTapGesture {
                    problem = nil
                    recording = action
                }
                .focusable()
                .focusEffectDisabled()
                .focused($recording, equals: action)
                .onKeyPress(phases: .down) { press in
                    guard isRecording, let binding = KeyBinding(press) else { return .ignored }
                    record(binding, for: action)
                    return .handled
                }
                .accessibilityElement()
                .accessibilityLabel("\(action.title) key")
                .accessibilityValue(bindings[action].label)
                .accessibilityHint("Click, then press a new key")
                .accessibilityAddTraits(.isButton)
            Button("Reset") { reset(action) }
                .disabled(bindings.isDefault(action))
                .accessibilityLabel("Reset \(action.title) key")
        }
    }

    private func record(_ binding: KeyBinding, for action: ReaderAction) {
        switch bindings.rebind(action, to: binding) {
        case .bound:
            problem = nil
        case let .conflict(other):
            problem = "\(binding.label) is already used for \(other.title.lowercased())."
        }
        recording = nil
    }

    private func reset(_ action: ReaderAction) {
        switch bindings.reset(action) {
        case .bound:
            problem = nil
        case let .conflict(other):
            problem = "\(action.defaultBinding.label) is used for \(other.title.lowercased()). Change that first."
        }
    }
}
#endif
