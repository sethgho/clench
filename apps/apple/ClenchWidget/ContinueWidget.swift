import ClenchKit
import ClenchUI
import SwiftUI
import WidgetKit

/// What the Continue widget shows: the item in progress (or the next one),
/// its time left by the engine's estimate, and its map; the medium size
/// adds the next few items. Tapping opens the item in the app's reader.
struct ContinueEntry: TimelineEntry {
    /// One row of the medium widget's "Up next".
    struct Row: Identifiable {
        let id: UUID
        let title: String
        let length: String?
    }

    let date: Date
    let item: QueueItem?
    let minutesLeft: Int?
    /// The next few items after `item`, for the medium widget.
    var upNext: [Row] = []
    let preferences: Preferences

    static func current(at date: Date = .now) -> ContinueEntry {
        let prefs = PreferencesStore().load()
        let items = (try? QueueStore.shared().items()) ?? []
        let shelves = LibraryShelves(items: items, wpm: prefs.defaultWpm)
        let item = shelves.current ?? shelves.upNext.first { $0.summary != nil }
        let ms = item.flatMap { $0.remainingMs(wpm: $0.wpm(default: prefs.defaultWpm)) }
        let rows = shelves.upNext.filter { $0.id != item?.id }.prefix(3).map { next in
            Row(id: next.id, title: next.title,
                length: next.remainingMs(wpm: next.wpm(default: prefs.defaultWpm)).map(ReadingTime.label))
        }
        return ContinueEntry(date: date, item: item, minutesLeft: ms.map(ReadingTime.minutes), upNext: Array(rows), preferences: prefs)
    }
}

struct ContinueProvider: TimelineProvider {
    typealias Entry = ContinueEntry

    func placeholder(in context: TimelineProviderContext) -> ContinueEntry {
        ContinueEntry(date: .now, item: nil, minutesLeft: nil, preferences: Preferences())
    }

    func getSnapshot(in context: TimelineProviderContext, completion: @escaping @Sendable (ContinueEntry) -> Void) {
        completion(.current())
    }

    func getTimeline(in context: TimelineProviderContext, completion: @escaping @Sendable (Timeline<ContinueEntry>) -> Void) {
        // The app reloads the timeline whenever reading stops or the queue
        // changes; the hourly refresh only catches changes made elsewhere.
        completion(Timeline(entries: [.current()], policy: .after(.now.addingTimeInterval(3600))))
    }
}

struct ContinueWidgetView: View {
    let entry: ContinueEntry
    @Environment(\.colors) private var colors
    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            if family == .systemMedium {
                HStack(spacing: 16) {
                    // In a medium widget each part opens its own item.
                    Link(destination: destination) { card }
                        .frame(width: 138)
                    upNext
                        .padding(.leading, 16)
                        .overlay(alignment: .leading) { Rectangle().fill(colors.faint).frame(width: 1) }
                }
            } else {
                card
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel(label)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(for: .widget) { colors.bg }
        .widgetURL(destination)
    }

    private var destination: URL {
        entry.item.map { DeepLink.read($0.id).url } ?? DeepLink.queue.url
    }

    private var label: String {
        entry.item.map { "Continue \($0.title)" + (entry.minutesLeft.map { ", \($0) minutes left" } ?? "") } ?? "clench, nothing to read"
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 0) {
            Wordmark(size: 13)
            Spacer(minLength: 8)
            if let item = entry.item {
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.title)
                        .font(.plexSans(18, .semibold, relativeTo: .headline))
                        .foregroundStyle(colors.ink)
                        .lineLimit(2)
                    if let minutes = entry.minutesLeft {
                        Text("\(minutes) min left")
                            .font(.plexMono(12, relativeTo: .caption))
                            .foregroundStyle(colors.accent)
                            .padding(.bottom, 8)
                    }
                    if let summary = item.summary {
                        Barcode(TerrainModel(summary: summary), height: 18, gap: 1)
                    }
                }
            } else {
                #if os(macOS)
                Text("Nothing to chew on")
                    .font(.plexSans(16, .semibold, relativeTo: .headline))
                    .foregroundStyle(colors.ink)
                Text("Copy a link, then press \(entry.preferences.globalCatch.label)")
                    .font(.plexSans(12, relativeTo: .caption))
                    .foregroundStyle(colors.mute)
                #else
                Text("Nothing to read")
                    .font(.plexSans(16, .semibold, relativeTo: .headline))
                    .foregroundStyle(colors.ink)
                Text("Share a page to clench")
                    .font(.plexSans(12, relativeTo: .caption))
                    .foregroundStyle(colors.mute)
                #endif
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var upNext: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Up next")
                .font(.plexMono(12, relativeTo: .caption))
                .foregroundStyle(colors.mute)
                .padding(.bottom, 4)
            if entry.upNext.isEmpty {
                Text("Nothing else saved")
                    .font(.plexSans(13, relativeTo: .footnote))
                    .foregroundStyle(colors.mute)
                    .frame(maxHeight: .infinity, alignment: .top)
            }
            ForEach(entry.upNext) { row in
                Link(destination: DeepLink.read(row.id).url) {
                    HStack(spacing: 10) {
                        Text(row.title)
                            .font(.plexSans(13, .medium, relativeTo: .footnote))
                            .foregroundStyle(colors.ink)
                            .lineLimit(1)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        if let length = row.length {
                            Text(length)
                                .font(.plexMono(12, relativeTo: .caption))
                                .foregroundStyle(colors.mute)
                                .fixedSize()
                        }
                    }
                    .frame(maxHeight: .infinity)
                    .overlay(alignment: .top) { Rectangle().fill(colors.faint).frame(height: 1) }
                }
                .accessibilityLabel("Read \(row.title)" + (row.length.map { ", \($0)" } ?? ""))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct ContinueWidget: Widget {
    init() {
        ClenchFonts.register()
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Continue", provider: ContinueProvider()) { entry in
            ContinueWidgetView(entry: entry)
                .clenchTheme(entry.preferences)
        }
        .configurationDisplayName("Continue")
        .description("Pick up where you stopped reading.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct ClenchWidgets: WidgetBundle {
    var body: some Widget {
        ContinueWidget()
    }
}

#Preview(as: .systemSmall) {
    ContinueWidget()
} timeline: {
    ContinueEntry(date: .now, item: QueueItem(url: URL(string: "https://www.gutenberg.org/nature"), title: "Nature"),
                  minutesLeft: 39, preferences: Preferences())
    ContinueEntry(date: .now, item: nil, minutesLeft: nil, preferences: Preferences())
}

#Preview(as: .systemMedium) {
    ContinueWidget()
} timeline: {
    ContinueEntry(date: .now, item: QueueItem(url: URL(string: "https://www.gutenberg.org/nature"), title: "Nature"),
                  minutesLeft: 39,
                  upNext: [.init(id: UUID(), title: "Self-Reliance", length: "48 min"),
                           .init(id: UUID(), title: "Walking", length: "62 min"),
                           .init(id: UUID(), title: "On the Duty of Civil Disobedience", length: "41 min")],
                  preferences: Preferences())
}
