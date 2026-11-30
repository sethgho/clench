#if os(macOS)
import AppKit
import ClenchKit
import ClenchUI
import Observation
import SwiftUI

/// Saves what is on the clipboard and says so in a notice under the menu
/// bar. While the notice shows a readable item, the read shortcut reads
/// that item.
@MainActor
@Observable
final class CatchController {
    enum Notice: Hashable {
        case item(UUID)
        /// The clipboard held nothing to read.
        case nothing
    }

    private(set) var notice: Notice?

    @ObservationIgnored private let model: AppModel
    @ObservationIgnored private let panel = FloatingPanel(size: CatchToastView.size, level: MacLevel.toast)
    /// Where the menu bar item is, to hang the notice under it.
    @ObservationIgnored var anchor: () -> NSRect? = { nil }
    @ObservationIgnored var onSignIn: (QueueItem) -> Void = { _ in }
    @ObservationIgnored var onCatch: () -> Void = {}

    init(model: AppModel) {
        self.model = model
        panel.host(CatchToastRoot(controller: self, model: model))
    }

    /// The item the read shortcut should read while the notice is up.
    var armedID: UUID? {
        guard case let .item(id) = notice, let item = model.item(id: id) else { return nil }
        return CatchStatus(item: item, wpm: model.preferences.defaultWpm).isReadable ? id : nil
    }

    /// Queues the clipboard's link, text or file and shows the notice. A
    /// link that is already waiting in the queue is shown, not added again.
    func catchClipboard() {
        guard let input = MacInput.pasteboardInput(), let payload = MacInput.payload(input) else {
            show(.nothing)
            return
        }
        if case let .url(url, _) = payload,
           let saved = model.items.first(where: { $0.url == url && $0.state != .done }) {
            show(.item(saved.id))
            return
        }
        guard let item = model.add(payload) else { return }
        show(.item(item.id))
        onCatch()
    }

    func show(_ notice: Notice) {
        #if DEBUG
        Demo.log("catch notice \(notice)")
        #endif
        self.notice = notice
        place()
        panel.orderFrontRegardless()
    }

    /// Takes the notice down; with `only`, just when it still shows that.
    func dismiss(only: Notice? = nil) {
        if let only, only != notice { return }
        notice = nil
        panel.orderOut(nil)
    }

    private func place() {
        let size = CatchToastView.size
        let anchor = anchor()
        let screen = NSScreen.screens.first { screen in anchor.map { screen.frame.intersects($0) } ?? false }
            ?? NSScreen.main ?? NSScreen.screens.first
        guard let screen else { return }
        let visible = screen.visibleFrame
        let centre = anchor?.midX ?? visible.maxX - size.width / 2 - 12
        let x = min(max(centre - size.width / 2, visible.minX + 12), visible.maxX - size.width - 12)
        panel.setFrame(NSRect(x: x.rounded(), y: visible.maxY - size.height - 8, width: size.width, height: size.height), display: true)
    }
}

private struct CatchToastRoot: View {
    let controller: CatchController
    let model: AppModel

    var body: some View {
        Group {
            if let notice = controller.notice {
                CatchToastView(
                    notice: notice,
                    item: itemFor(notice),
                    wpm: model.preferences.defaultWpm,
                    readKeys: model.preferences.globalRead.keycaps,
                    onSignIn: { item in
                        controller.dismiss()
                        controller.onSignIn(item)
                    },
                    onExpire: { controller.dismiss(only: notice) })
                .id(notice)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .environment(\.colors, Colors(model.preferences.theme.dark))
        .environment(\.preferences, model.preferences)
        .environment(\.colorScheme, .dark)
    }

    private func itemFor(_ notice: CatchController.Notice) -> QueueItem? {
        guard case let .item(id) = notice else { return nil }
        return model.items.first { $0.id == id }
    }
}

/// The notice itself: "Chewing" while the item is read in, then "Caught"
/// with its length and map, or why it could not be read.
struct CatchToastView: View {
    let notice: CatchController.Notice
    let item: QueueItem?
    let wpm: Int
    let readKeys: [String]
    let onSignIn: (QueueItem) -> Void
    let onExpire: () -> Void

    @Environment(\.colors) private var colors
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var draining = false

    static let size = CGSize(width: 360, height: 190)
    /// How long a settled notice stays.
    private static let stay: Double = 6

    private var status: CatchStatus? {
        item.map { CatchStatus(item: $0, wpm: wpm) }
    }

    private var settled: Bool {
        notice == .nothing || item == nil || status?.isSettled == true
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            switch (notice, status) {
            case (.nothing, _), (_, nil):
                heading("Nothing to catch", nil)
                Text("Copy a link or some text first.")
                    .font(.plexSans(13, relativeTo: .footnote)).foregroundStyle(colors.mute)
            case let (_, .chewing(source)?):
                heading("Chewing", source)
                Barcode(TerrainModel(marks: Self.unformed, current: nil), height: 6, gap: nil)
            case let (_, .caught(title, detail)?):
                heading("Caught", detail)
                Text(title)
                    .font(.plexSans(18, .semibold, relativeTo: .headline))
                    .foregroundStyle(colors.ink)
                    .lineLimit(2)
                if let summary = item?.summary {
                    Barcode(TerrainModel(summary: summary), height: 20, gap: nil)
                }
                HStack(spacing: 6) {
                    Text("Hold")
                    ForEach(readKeys, id: \.self) { Keycap($0) }
                    Text("to read it now")
                }
                .font(.plexSans(13, relativeTo: .footnote))
                .foregroundStyle(colors.mute)
            case let (_, .needsSignIn(host)?):
                HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        heading("Needs sign-in", nil)
                        Text(host).font(.plexSans(15, .medium, relativeTo: .body)).foregroundStyle(colors.ink).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                    Button("Sign in") { if let item { onSignIn(item) } }
                        .buttonStyle(.plain)
                        .font(.plexSans(14, .medium, relativeTo: .body))
                        .foregroundStyle(colors.ink)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 44)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(colors.mute, lineWidth: 1.5))
                }
            case let (_, .failed(title, reason)?):
                heading("Saved, not read", nil)
                Text(reason).font(.plexSans(14, relativeTo: .subheadline)).foregroundStyle(colors.ink)
                Text(title).font(.plexMono(11, relativeTo: .caption2)).foregroundStyle(colors.mute).lineLimit(1)
            }
            if settled {
                Rectangle().fill(colors.faint).frame(height: 2)
                    .overlay(alignment: .leading) {
                        GeometryReader { geo in
                            Rectangle().fill(colors.accent).frame(width: draining ? 0 : geo.size.width)
                        }
                    }
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 16)
        .frame(width: Self.size.width, alignment: .leading)
        .background(colors.bg, in: .rect(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(colors.faint, lineWidth: 1))
        .accessibilityElement(children: .combine)
        .task(id: settled) {
            guard settled else { return }
            withAnimation(reduceMotion ? nil : .linear(duration: Self.stay)) { draining = true }
            try? await Task.sleep(for: .seconds(Self.stay))
            if !Task.isCancelled { onExpire() }
        }
    }

    private func heading(_ label: String, _ detail: String?) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).foregroundStyle(colors.accent)
            Spacer(minLength: 12)
            if let detail { Text(detail).foregroundStyle(colors.mute).lineLimit(1) }
        }
        .font(.plexMono(12, relativeTo: .caption))
    }

    /// Level marks standing in for a map that is not known yet.
    private static let unformed = Array(repeating: TerrainModel.Mark(heading: false, weight: 0), count: 64)
}
#endif
