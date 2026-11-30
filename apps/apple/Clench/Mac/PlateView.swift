#if os(macOS)
import ClenchKit
import ClenchUI
import SwiftUI

/// The queue under the menu bar item: add something, pick up where reading
/// stopped, or start one of the next few. The library window holds the rest.
struct PlateView: View {
    @Environment(AppModel.self) private var model
    @Environment(MacCoordinator.self) private var mac
    @Environment(\.colors) private var colors
    @State private var budget = TimeBudget.any
    @State private var addText = ""

    /// Rows shown under "Up next" before pointing at the library: fewer on
    /// a short screen, so the queue always fits under the menu bar.
    private static var rowLimit: Int {
        (NSScreen.main?.visibleFrame.height ?? 900) >= 900 ? 3 : 2
    }

    var body: some View {
        let shelves = model.shelves(budget: budget)
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Wordmark()
                Spacer()
                if let saved = savedUp {
                    Text(saved).font(.plexMono(12, relativeTo: .caption)).foregroundStyle(colors.mute)
                }
            }
            AddField(text: $addText, onAdd: addTyped).padding(.top, 14)
            BudgetChips(budget: $budget).padding(.top, 10)

            if let current = shelves.current {
                ContinueCard(item: current)
                    .padding(.top, 18)
                    .onTapGesture { mac.read(current.id) }
                    .accessibilityAddTraits(.isButton)
                    .accessibilityHint("Opens the reader")
                    .contextMenu { menu(current) }
                HStack(spacing: 6) {
                    Text("Hold")
                    ForEach(model.preferences.globalRead.keycaps, id: \.self) { Keycap($0) }
                    Text("in any app to read")
                }
                .font(.plexSans(12, relativeTo: .caption))
                .foregroundStyle(colors.mute)
                .padding(.bottom, 16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(alignment: .bottom) { Rectangle().fill(colors.faint).frame(height: 1) }
            }

            if !shelves.upNext.isEmpty {
                Text("Up next").font(.plexMono(12, relativeTo: .caption)).foregroundStyle(colors.mute).padding(.top, 16)
            }
            ForEach(shelves.upNext.prefix(Self.rowLimit)) { item in
                ItemRow(item: item, busy: model.isBusy(item.id), onRetry: { model.retry(item.id) },
                        onSignIn: { mac.signIn(item) })
                    .overlay(alignment: .bottom) { Rectangle().fill(colors.faint).frame(height: 1) }
                    .onTapGesture { mac.read(item.id) }
                    .accessibilityAddTraits(.isButton)
                    .contextMenu { menu(item) }
            }
            if shelves.upNext.count > Self.rowLimit {
                Button("\(shelves.upNext.count - Self.rowLimit) more in the library") { mac.showLibrary() }
                    .buttonStyle(.plain)
                    .font(.plexSans(13, relativeTo: .footnote))
                    .underline()
                    .foregroundStyle(colors.mute)
                    .frame(minHeight: 36)
            }

            if shelves.current == nil, shelves.upNext.isEmpty {
                empty(shortest: shelves.shortestHidden)
            }

            HStack(spacing: 18) {
                footer("Library", "⌘L") { mac.showLibrary() }
                footer("Settings", "⌘,") { mac.showSettings() }
                Spacer()
                footer("Quit", "⌘Q") { NSApp.terminate(nil) }
            }
            .padding(.top, 14)
        }
        .padding(20)
        .frame(width: 400)
        .background(colors.bg)
    }

    /// "3 hr 10 min saved up", by the engine's estimates for what is unread.
    private var savedUp: String? {
        let wpm = model.preferences.defaultWpm
        let ms = model.items.filter { $0.state != .done }
            .compactMap { $0.remainingMs(wpm: $0.wpm(default: wpm)) }
            .reduce(0, +)
        guard ms > 0 else { return nil }
        let minutes = ReadingTime.minutes(ms)
        let length = minutes < 60 ? "\(minutes) min" : "\(minutes / 60) hr \(minutes % 60) min"
        return "\(length) saved up"
    }

    private func empty(shortest: Int?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let shortest {
                Text("Nothing saved is that short. The shortest is \(shortest) min.")
                    .font(.plexSans(14, relativeTo: .subheadline))
                    .foregroundStyle(colors.mute)
            } else {
                Text("Nothing to chew on")
                    .font(.plexSans(18, .semibold, relativeTo: .headline))
                    .foregroundStyle(colors.ink)
                HStack(spacing: 6) {
                    Text("Copy a link, then press")
                    ForEach(model.preferences.globalCatch.keycaps, id: \.self) { Keycap($0) }
                }
                .font(.plexSans(13, relativeTo: .footnote))
                .foregroundStyle(colors.mute)
            }
        }
        .padding(.vertical, 22)
    }

    private func footer(_ title: String, _ keys: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text(title).font(.plexSans(13, .medium, relativeTo: .footnote)).foregroundStyle(colors.ink)
                Text(keys).font(.plexMono(11, relativeTo: .caption2)).foregroundStyle(colors.mute)
            }
            .frame(minHeight: 32)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }

    @ViewBuilder
    private func menu(_ item: QueueItem) -> some View {
        Button("Read now") { mac.read(item.id) }
        Button("Mark as finished") { model.markFinished(item.id) }
        Divider()
        Button("Delete", role: .destructive) { model.remove([item.id]) }
    }

    private func addTyped() {
        guard let payload = PasteboardInput.text(addText) else { return }
        model.add(payload)
        addText = ""
    }
}
#endif
