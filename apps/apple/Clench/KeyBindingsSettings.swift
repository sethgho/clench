#if os(macOS)
import ClenchKit
import ClenchUI
import SwiftUI

/// The reader's keys: click a key to record a new one, reset one or all.
struct KeyBindingsSettings: View {
    @Binding var bindings: KeyBindings

    @Environment(\.colors) private var colors
    @FocusState private var recording: ReaderAction?
    @State private var problem: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Reader keys")
                .font(.plexSans(14, .semibold, relativeTo: .subheadline))
                .foregroundStyle(colors.ink)
                .accessibilityAddTraits(.isHeader)
            VStack(spacing: 0) {
                ForEach(ReaderAction.allCases, id: \.self) { action in
                    row(action)
                    if action != ReaderAction.allCases.last { Divider().overlay(colors.faint) }
                }
            }
            .overlay(RoundedRectangle(cornerRadius: 11).stroke(colors.faint, lineWidth: 1))
            HStack {
                Text(problem ?? "Click a key, then press the new one.")
                    .font(.plexSans(13, relativeTo: .footnote))
                    .foregroundStyle(problem == nil ? colors.mute : colors.ink)
                Spacer()
                Button("Reset all") {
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
        return HStack(spacing: 12) {
            Text(action.title)
                .font(.plexSans(14, relativeTo: .body))
                .foregroundStyle(colors.ink)
            Spacer()
            Text(isRecording ? "Press a key" : bindings[action].label)
                .font(.plexMono(12, relativeTo: .caption))
                .foregroundStyle(isRecording ? colors.mute : colors.ink)
                .padding(.horizontal, 9)
                .frame(minWidth: 72, minHeight: 28)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(isRecording ? colors.ink : colors.mute, lineWidth: isRecording ? 1.5 : 1))
                .contentShape(.rect)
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
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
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
