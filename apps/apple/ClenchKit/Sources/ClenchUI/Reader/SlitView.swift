#if os(macOS)
import AppKit
import ClenchKit
import SwiftUI

/// The Mac reader as a slit at the top of the screen. While reading it is
/// only the word; paused, it opens to show the sentence, the map, what is
/// left and the keys. It is drawn in the theme's dark palette whatever the
/// appearance, so it reads as part of the menu bar's edge.
public struct SlitView: View {
    let session: SlitSession
    /// The shortcut that saves the clipboard, for the empty state.
    let catchShortcut: String
    /// Hanging from the menu bar (square top corners) rather than moved.
    let docked: Bool
    let onSignIn: (QueueItem) -> Void

    @Environment(\.colors) private var colors
    @Environment(\.preferences) private var preferences
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var press: (y: CGFloat, wpm: Int, dragging: Bool)?
    @State private var hoverTick: Int?

    /// The slit's width, and the tallest it gets; its window is this size.
    public static let size = CGSize(width: 620, height: 360)

    public init(session: SlitSession, catchShortcut: String, docked: Bool, onSignIn: @escaping (QueueItem) -> Void) {
        self.session = session
        self.catchShortcut = catchShortcut
        self.docked = docked
        self.onSignIn = onSignIn
    }

    public var body: some View {
        let shape = UnevenRoundedRectangle(
            topLeadingRadius: docked ? 0 : 20, bottomLeadingRadius: 20,
            bottomTrailingRadius: 20, topTrailingRadius: docked ? 0 : 20, style: .continuous)
        content
            .frame(width: Self.size.width)
            .background(colors.bg, in: shape)
            .overlay(shape.stroke(colors.faint, lineWidth: 1))
            .clipShape(shape)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .animation(.easeOut(duration: reduceMotion ? 0.1 : 0.18), value: session.isPlaying)
    }

    @ViewBuilder
    private var content: some View {
        switch session.phase {
        case .idle:
            Color.clear.frame(height: 0)
        case .empty:
            notice("Nothing to chew on", "Copy a link or some text, then press \(catchShortcut).")
        case .loading:
            Text(session.item?.title ?? "")
                .font(.plexMono(12, relativeTo: .caption))
                .foregroundStyle(colors.mute)
                .lineLimit(1)
                .padding(.horizontal, 28)
                .frame(height: wordRowHeight)
                .accessibilityLabel("Opening \(session.item?.title ?? "the item")")
        case let .failed(message):
            notice("Couldn’t read this page", message)
        case let .signInWall(host, item, _):
            wall(host: host, item: item)
        case let .ready(reader):
            if reader.state == .finished {
                finished
            } else {
                reading(reader)
            }
        }
    }

    // MARK: - Reading

    private var wordSize: CGFloat { preferences.wordSize.points }

    /// Room for the word, its two guide marks and a margin.
    private var wordRowHeight: CGFloat {
        let line = wordSize * 1.5
        return (line + 2 * (line * 0.27 + 10) + 20).rounded()
    }

    private func reading(_ reader: ReaderModel) -> some View {
        VStack(spacing: 0) {
            ZStack(alignment: .topTrailing) {
                WordView(frame: reader.frame, size: wordSize)
                    .padding(.horizontal, 28)
                    .frame(height: wordRowHeight)
                if session.speedShown {
                    Text(verbatim: "\(reader.frame.wpm) wpm")
                        .font(.plexMono(12, relativeTo: .caption))
                        .foregroundStyle(colors.mute)
                        .monospacedDigit()
                        .padding(.top, 10)
                        .padding(.trailing, 16)
                        .transition(.opacity)
                }
            }
            .contentShape(.rect)
            .gesture(mouseGesture(reader))
            .accessibilityElement()
            .accessibilityLabel("Hold \(preferences.keyBindings[.read].label) or the mouse button to read.")
            .accessibilityValue(reader.sentence.map { $0.before + $0.token + $0.after } ?? "")
            .accessibilityAction { reader.toggle() }

            if !reader.isPlaying {
                details(reader).transition(.opacity)
            }
        }
    }

    private func details(_ reader: ReaderModel) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if let sentence = reader.sentence {
                around(sentence)
                    .frame(maxWidth: .infinity)
                    .frame(height: 68, alignment: .top)
            }
            map(reader)
            HStack(spacing: 16) {
                Text(hoverTick.map { place($0, in: reader) } ?? titleLine(reader))
                    .lineLimit(1)
                    .foregroundStyle(hoverTick == nil ? colors.mute : colors.ink)
                Spacer(minLength: 0)
                Text(speedLine(wpm: reader.frame.wpm, remainingMs: reader.remainingMs))
                    .foregroundStyle(colors.mute)
                    .monospacedDigit()
                    .fixedSize()
            }
            .font(.plexMono(12, relativeTo: .caption))
            hints
        }
        .padding(.horizontal, 28)
        .padding(.bottom, 10)
        .overlay(alignment: .bottom) {
            WindowDragHandle()
                .frame(width: 120, height: 14)
                .overlay { Capsule().fill(colors.faint).frame(width: 36, height: 4).allowsHitTesting(false) }
                .accessibilityLabel("Drag to move the reader")
                .offset(y: 2)
        }
        .padding(.bottom, 12)
    }

    /// The sentence around the word, cut to what fits before it: the word
    /// stays in view however long the sentence is.
    private func around(_ sentence: SentenceView) -> some View {
        var before = sentence.before
        if before.count > 110 {
            let tail = before.suffix(110)
            let cut = tail.firstIndex(where: \.isWhitespace) ?? tail.startIndex
            before = "…" + tail[cut...]
        }
        return (Text(before).foregroundStyle(colors.mute)
            + Text(sentence.token).foregroundStyle(colors.ink)
            + Text(sentence.after).foregroundStyle(colors.mute))
            .font(.plexSans(15, relativeTo: .body))
            .lineSpacing(6)
            .lineLimit(3)
            .multilineTextAlignment(.center)
            .accessibilityHidden(true)
    }

    private func map(_ reader: ReaderModel) -> some View {
        GeometryReader { geo in
            Barcode(TerrainModel(ticks: reader.ticks, position: reader.position), height: 22, gap: nil)
                .contentShape(.rect)
                .onContinuousHover { phase in
                    switch phase {
                    case let .active(location):
                        hoverTick = EdgeMap.tick(at: location.x, height: geo.size.width, count: reader.ticks.count)
                    case .ended:
                        hoverTick = nil
                    }
                }
                .onTapGesture { location in
                    if let tick = EdgeMap.tick(at: location.x, height: geo.size.width, count: reader.ticks.count) {
                        session.seek(tick: tick)
                    }
                }
        }
        .frame(height: 22)
        .accessibilityElement()
        .accessibilityLabel("Document map. Point to see a section, click to go there.")
        .accessibilityAdjustableAction { direction in
            let current = Int(reader.position.section ?? 0)
            switch direction {
            case .increment: reader.seek(section: current + 1)
            case .decrement: reader.seek(section: max(0, current - 1))
            @unknown default: break
            }
        }
    }

    private var hints: some View {
        let keys = preferences.keyBindings
        return HStack(spacing: 16) {
            HStack(spacing: 6) {
                Text(preferences.readingControl == .hold ? "Hold" : "Hold or tap")
                Keycap(keys[.read].label)
            }
            HStack(spacing: 6) { Keycap(keys[.speedUp].label); Keycap(keys[.speedDown].label); Text("speed") }
            HStack(spacing: 6) { Keycap(keys[.previousSentence].label); Keycap(keys[.nextSentence].label); Text("sentence") }
            Spacer(minLength: 0)
            HStack(spacing: 6) { Keycap(keys[.leave].label); Text("put away") }
        }
        .font(.plexSans(12, relativeTo: .caption))
        .foregroundStyle(colors.mute)
        .lineLimit(1)
    }

    private func titleLine(_ reader: ReaderModel) -> String {
        let title = session.item?.title ?? reader.document.title
        guard let section = reader.currentSection?.title, section != title else { return title }
        return "\(title) · \(section)"
    }

    /// "Section · 43%" for the tick under the pointer.
    private func place(_ tick: Int, in reader: ReaderModel) -> String {
        guard reader.ticks.indices.contains(tick) else { return "" }
        let s = Int(reader.ticks[tick].section)
        let title = reader.outline.sections.indices.contains(s) ? reader.outline.sections[s].title : nil
        let percent = reader.outline.tokens > 0
            ? Int((Double(reader.ticks[tick].tokenStart) / Double(reader.outline.tokens) * 100).rounded()) : 0
        return [title, "\(percent)%"].compactMap { $0 }.joined(separator: " · ")
    }

    /// Hold to read; drag up or down while holding to change speed.
    private func mouseGesture(_ reader: ReaderModel) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                guard let start = press else {
                    press = (value.startLocation.y, Int(reader.frame.wpm), false)
                    session.mouseDown()
                    return
                }
                let dy = start.y - value.location.y
                guard start.dragging || abs(dy) >= 10 else { return }
                press?.dragging = true
                let wpm = Int(((Double(start.wpm) + dy * 2) / 5).rounded()) * 5
                session.setWpm(min(max(wpm, 100), 1500))
            }
            .onEnded { _ in
                press = nil
                session.mouseUp()
            }
    }

    // MARK: - Other states

    private func notice(_ title: String, _ detail: String) -> some View {
        VStack(spacing: 6) {
            Text(title)
                .font(.plexSans(16, .semibold, relativeTo: .headline))
                .foregroundStyle(colors.ink)
            Text(detail)
                .font(.plexSans(13, relativeTo: .footnote))
                .foregroundStyle(colors.mute)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 22)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func wall(host: String, item: QueueItem) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(item.title)
                .font(.plexSans(16, .semibold, relativeTo: .headline))
                .foregroundStyle(colors.ink)
                .lineLimit(1)
            SignInNotice(host: host, detail: "The page showed a sign-in wall, not the article.", onSignIn: { onSignIn(item) })
            Button("Read the page anyway") { session.readAnyway() }
                .buttonStyle(.plain)
                .font(.plexSans(13, relativeTo: .footnote))
                .underline()
                .foregroundStyle(colors.mute)
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 20)
    }

    private var finished: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Finished").font(.plexMono(12, relativeTo: .caption)).foregroundStyle(colors.mute)
            Text(session.item?.title ?? "")
                .font(.plexSans(18, .semibold, relativeTo: .headline))
                .foregroundStyle(colors.mute)
                .lineLimit(1)
            if let next = session.next {
                Text("Up next").font(.plexMono(12, relativeTo: .caption)).foregroundStyle(colors.mute).padding(.top, 10)
                Text(next.title)
                    .font(.plexSans(22, .semibold, relativeTo: .title2))
                    .foregroundStyle(colors.ink)
                    .lineLimit(2)
                if let summary = next.summary {
                    Barcode(TerrainModel(summary: summary), height: 18)
                }
                HStack(spacing: 6) {
                    Text("Hold")
                    Keycap(preferences.keyBindings[.read].label)
                    Text("to read it")
                    Spacer(minLength: 0)
                    Keycap(preferences.keyBindings[.leave].label)
                    Text("put away")
                }
                .font(.plexSans(12, relativeTo: .caption))
                .foregroundStyle(colors.mute)
                .padding(.top, 8)
            } else {
                Text("That was the last thing saved.")
                    .font(.plexSans(13, relativeTo: .footnote))
                    .foregroundStyle(colors.mute)
                    .padding(.top, 6)
            }
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// A strip that drags its window: for windows without a title bar.
struct WindowDragHandle: NSViewRepresentable {
    final class Handle: NSView {
        override func mouseDown(with event: NSEvent) {
            window?.performDrag(with: event)
        }

        override func resetCursorRects() {
            addCursorRect(bounds, cursor: .openHand)
        }
    }

    func makeNSView(context: NSViewRepresentableContext<WindowDragHandle>) -> Handle { Handle() }
    func updateNSView(_ nsView: Handle, context: NSViewRepresentableContext<WindowDragHandle>) {}
}
#endif
