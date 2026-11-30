#if os(macOS)
import ClenchFFI
import ClenchKit
import Foundation
import Observation

/// The Mac slit's reader: which item is open, the engine session reading it
/// and the read key's state. ``SlitView`` draws it; the app's system-wide
/// shortcut and the slit's own keys drive it, so both share one read key.
@MainActor
@Observable
public final class SlitSession {
    public enum Phase {
        /// Nothing is open.
        case idle
        /// Asked to read with nothing in the queue.
        case empty
        case loading
        case ready(ReaderModel)
        case failed(String)
        /// The page is a sign-in wall; reading it would read the wall.
        case signInWall(host: String, item: QueueItem, document: ClenchFFI.Document)
    }

    /// Ticks in the slit's map.
    public static let tickCount: UInt32 = 96

    public private(set) var phase: Phase = .idle
    public private(set) var itemID: UUID?
    /// True for a moment after a speed change, to show the speed.
    public private(set) var speedShown = false

    @ObservationIgnored public var source: ReaderSource
    /// The reading control in force, asked for at each key press.
    @ObservationIgnored public var control: () -> Preferences.ReadingControl

    @ObservationIgnored private var readKey = ReadingKey()
    @ObservationIgnored private var loading: Task<Void, Never>?
    @ObservationIgnored private var speedHide: Task<Void, Never>?
    /// When the read key went down, if the item was not ready yet.
    @ObservationIgnored private var pendingDown: TimeInterval?
    /// A tap asked for latched reading before the item was ready.
    @ObservationIgnored private var playWhenReady = false
    /// Whether anything worth saving happened since the item was opened.
    @ObservationIgnored private var touched = false

    public init(source: ReaderSource, control: @escaping () -> Preferences.ReadingControl) {
        self.source = source
        self.control = control
    }

    public var reader: ReaderModel? {
        if case let .ready(reader) = phase { return reader }
        return nil
    }

    public var isPlaying: Bool { reader?.isPlaying ?? false }
    public var isFinished: Bool { reader?.state == .finished }
    public var item: QueueItem? { itemID.flatMap(source.item) }
    /// The item to offer once this one is finished.
    public var next: QueueItem? { itemID.flatMap(source.next) }

    private static var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    // MARK: - Opening and closing

    /// Opens `id`. An item that is already open stays where it is, apart
    /// from a start position asked for through the source.
    public func open(_ id: UUID) {
        if id == itemID {
            if let reader {
                if let start = source.takeSeek(id) {
                    reader.seek(start)
                    touched = true
                }
                return
            }
            if case .loading = phase { return }
        }
        close()
        itemID = id
        phase = .loading
        loading = Task { [weak self] in await self?.load(id) }
    }

    /// Shows that there is nothing to read.
    public func showEmpty() {
        close()
        phase = .empty
    }

    /// Stops reading, saves where it stopped and lets the item go.
    public func close() {
        loading?.cancel()
        loading = nil
        if let reader {
            reader.stop()
            save(reader)
        }
        phase = .idle
        itemID = nil
        readKey.reset()
        pendingDown = nil
        playWhenReady = false
        touched = false
        speedShown = false
    }

    /// Reads a page that looks like a sign-in wall as it is.
    public func readAnyway() {
        guard case let .signInWall(_, item, document) = phase else { return }
        start(document, item: item)
    }

    private func load(_ id: UUID) async {
        guard let item = source.item(id) else {
            phase = .failed("This item is no longer in the queue.")
            return
        }
        do {
            let document = try await source.loader.document(for: item, in: source.store)
            guard itemID == id, !Task.isCancelled else { return }
            if document.signInRequired {
                phase = .signInWall(host: item.host ?? "the site", item: item, document: document)
                return
            }
            start(document, item: item)
        } catch {
            guard itemID == id, !Task.isCancelled else { return }
            phase = .failed(DocumentLoader.describe(error))
        }
    }

    private func start(_ document: ClenchFFI.Document, item: QueueItem) {
        do {
            let reader = try ReaderModel(
                document: document, settingsJSON: ReaderModel.settings(wpm: source.wpm(item)),
                tickCount: Self.tickCount)
            if let start = source.takeSeek(item.id) {
                reader.seek(start)
                touched = true
            } else if item.state != .done {
                reader.seek(item.position.index)
            }
            phase = .ready(reader)
            watch(reader)
            applyPending(to: reader)
        } catch {
            phase = .failed(DocumentLoader.describe(error))
        }
    }

    /// Saves whenever reading stops, and forgets the latch once the item
    /// ends.
    private func watch(_ reader: ReaderModel) {
        let was = reader.state
        withObservationTracking {
            _ = reader.state
        } onChange: { [weak self, weak reader] in
            Task { @MainActor in
                guard let self, let reader, self.reader === reader else { return }
                let state = reader.state
                if was == .playing, state != .playing { self.save(reader) }
                if state == .finished { self.readKey.reset() }
                self.watch(reader)
            }
        }
    }

    private func save(_ reader: ReaderModel) {
        guard touched, let itemID else { return }
        source.save(itemID, reader)
    }

    // MARK: - The read key

    /// The read key went down. Key repeats must not be passed on.
    public func readDown() {
        readKey.control = control()
        guard let reader else {
            if case .loading = phase, pendingDown == nil {
                pendingDown = Self.now
                playWhenReady = false
            }
            return
        }
        if reader.state == .finished {
            if let next {
                open(next.id)
                pendingDown = Self.now
            }
            return
        }
        apply(readKey.down(time: Self.now, playing: reader.isPlaying), to: reader)
    }

    /// The read key came up.
    public func readUp() {
        guard let reader else {
            if let down = pendingDown {
                playWhenReady = control() == .holdOrTap && Self.now - down < readKey.tapDuration
            }
            pendingDown = nil
            return
        }
        apply(readKey.up(time: Self.now), to: reader)
    }

    /// Acts on a read key pressed while the item was still loading: reads
    /// while it is still held, or keeps reading after a tap.
    private func applyPending(to reader: ReaderModel) {
        readKey.reset()
        readKey.control = control()
        if let down = pendingDown {
            apply(readKey.down(time: down, playing: false), to: reader)
        } else if playWhenReady {
            let now = Self.now
            apply(readKey.down(time: now, playing: false), to: reader)
            apply(readKey.up(time: now), to: reader)
        }
        pendingDown = nil
        playWhenReady = false
    }

    private func apply(_ effects: [ReadingGesture.Effect], to reader: ReaderModel) {
        for effect in effects {
            switch effect {
            case .play:
                touched = true
                reader.play()
            case .pause:
                reader.pause()
            case .setWpm, .stepSentence:
                break
            }
        }
    }

    // MARK: - Other controls

    /// Reads while the mouse button is down on the word.
    public func mouseDown() {
        guard let reader, reader.state != .finished else { return }
        touched = true
        reader.play()
    }

    public func mouseUp() {
        reader?.pause()
        readKey.reset()
    }

    /// Stops reading and forgets a latched read.
    public func pause() {
        if let reader, reader.isPlaying { reader.pause() }
        readKey.reset()
        pendingDown = nil
        playWhenReady = false
    }

    public func nudge(_ by: Int) {
        guard let reader else { return }
        setWpm(Int(reader.frame.wpm) + by)
    }

    public func setWpm(_ wpm: Int) {
        guard let reader else { return }
        reader.setWpm(wpm)
        touched = true
        speedShown = true
        speedHide?.cancel()
        speedHide = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(900))
            if !Task.isCancelled { self?.speedShown = false }
        }
    }

    /// Moves by sentences: +1 forward, -1 back.
    public func step(_ delta: Int) {
        guard let reader, reader.state != .finished else { return }
        touched = true
        if delta > 0 { reader.nextSentence() } else { reader.prevSentence() }
    }

    public func seek(tick: Int) {
        guard let reader else { return }
        touched = true
        reader.seek(tick: tick)
    }
}
#endif
