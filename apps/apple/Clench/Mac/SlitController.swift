#if os(macOS)
import AppKit
import ClenchKit
import ClenchUI
import Observation
import SwiftUI

/// Window levels of the Mac surfaces, lowest first. All sit above the menu
/// bar so that the welcome and the blinders can cover it.
enum MacLevel {
    static let welcome = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1)
    static let blinders = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 2)
    static let slit = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 3)
    static let toast = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 4)
}

/// A borderless, transparent panel that shows over every space and does
/// not activate the app: the app in front keeps its place.
class FloatingPanel: NSPanel {
    init(size: CGSize, level: NSWindow.Level) {
        super.init(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered, defer: false)
        self.level = level
        isFloatingPanel = true
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        animationBehavior = .none
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
    }

    func host(_ view: some View) {
        let hosting = NSHostingView(rootView: view)
        hosting.sizingOptions = []
        hosting.frame = NSRect(origin: .zero, size: frame.size)
        hosting.autoresizingMask = [.width, .height]
        contentView = hosting
    }
}

/// The slit's panel. It can take the keyboard, and hands key and scroll
/// events to its controller before any view sees them.
final class SlitPanel: FloatingPanel {
    /// Returns whether the event was used.
    var onEvent: ((NSEvent) -> Bool)?
    var onResignKey: (() -> Void)?

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    override func sendEvent(_ event: NSEvent) {
        switch event.type {
        case .keyDown, .keyUp, .scrollWheel:
            if onEvent?(event) == true { return }
        default:
            break
        }
        super.sendEvent(event)
    }

    override func resignKey() {
        super.resignKey()
        onResignKey?()
    }
}

/// Shows the slit, places it, feeds it keys and dims the screen behind it
/// while it reads.
@MainActor
@Observable
final class SlitController {
    let session: SlitSession
    /// Hanging from the menu bar, not dragged somewhere else.
    private(set) var docked = true

    @ObservationIgnored private let model: AppModel
    @ObservationIgnored private let panel = SlitPanel(size: SlitView.size, level: MacLevel.slit)
    @ObservationIgnored private let blinders = FloatingPanel(size: CGSize(width: 10, height: 10), level: MacLevel.blinders)
    @ObservationIgnored private var placing = false
    @ObservationIgnored private var hiding = false
    @ObservationIgnored private var undim: Task<Void, Never>?
    @ObservationIgnored private var emptyHide: Task<Void, Never>?
    @ObservationIgnored private var moveObserver: NSObjectProtocol?

    /// Called when reading starts or stops.
    @ObservationIgnored var onPlayingChange: (Bool) -> Void = { _ in }
    @ObservationIgnored var onSignIn: (QueueItem) -> Void = { _ in }
    /// Called for a key press the reader has no use for.
    @ObservationIgnored var onOtherKey: (KeyBinding) -> Void = { _ in }
    /// Called after the slit has been put away.
    @ObservationIgnored var onHide: () -> Void = {}
    /// Called when the slit is dragged somewhere or put back.
    @ObservationIgnored var onMove: () -> Void = {}

    private static let positionKey = "slitTopLeft"

    init(model: AppModel, store: QueueStore) {
        self.model = model
        let source = ReaderSource(
            store: store,
            item: { model.item(id: $0) },
            next: { model.next(after: $0) },
            wpm: { model.wpm(for: $0) },
            takeSeek: { model.takeSeek($0) },
            save: { model.save(id: $0, reader: $1) })
        session = SlitSession(source: source, control: { model.preferences.readingControl })

        panel.host(SlitRoot(controller: self, model: model))
        panel.onEvent = { [weak self] in self?.handle($0) ?? false }
        panel.onResignKey = { [weak self] in self?.hide() }
        blinders.backgroundColor = .black
        blinders.ignoresMouseEvents = true
        blinders.alphaValue = 0

        moveObserver = NotificationCenter.default.addObserver(
            forName: NSWindow.didMoveNotification, object: panel, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.moved() }
        }
        watchPlaying()
    }

    var isVisible: Bool { panel.isVisible }

    // MARK: - Showing and hiding

    /// Shows the slit with `id` open and gives it the keyboard.
    func show(_ id: UUID) {
        emptyHide?.cancel()
        session.open(id)
        present()
    }

    /// Shows that nothing is saved, then goes away again.
    func showEmpty() {
        session.showEmpty()
        present()
        emptyHide?.cancel()
        emptyHide = Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled, let self, case .empty = self.session.phase else { return }
            self.hide()
        }
    }

    private func present() {
        place()
        panel.orderFrontRegardless()
        panel.makeKey()
        #if DEBUG
        Demo.log("slit shown at \(panel.frame), docked \(docked), key window \(panel.isKeyWindow)")
        #endif
    }

    /// Stops reading, saves the place and puts the slit away.
    func hide() {
        guard !hiding else { return }
        hiding = true
        defer { hiding = false }
        emptyHide?.cancel()
        let wasVisible = panel.isVisible
        session.close()
        panel.orderOut(nil)
        dim(false, animated: false)
        #if DEBUG
        if wasVisible { Demo.log("slit put away") }
        #endif
        if wasVisible { onHide() }
    }

    /// Puts a moved slit back under the menu bar.
    func resetPosition() {
        UserDefaults.standard.removeObject(forKey: Self.positionKey)
        if panel.isVisible { place() } else { docked = true }
        onMove()
    }

    var isMoved: Bool { UserDefaults.standard.string(forKey: Self.positionKey) != nil }

    // MARK: - Placement

    private var screen: NSScreen? {
        let mouse = NSEvent.mouseLocation
        return NSScreen.screens.first { NSMouseInRect(mouse, $0.frame, false) } ?? NSScreen.main ?? NSScreen.screens.first
    }

    private func dockedTopLeft(on screen: NSScreen) -> NSPoint {
        NSPoint(x: (screen.frame.midX - SlitView.size.width / 2).rounded(), y: screen.visibleFrame.maxY)
    }

    private func place() {
        guard let screen else { return }
        let size = SlitView.size
        var topLeft = dockedTopLeft(on: screen)
        var isDocked = true
        if let saved = savedTopLeft,
           let home = NSScreen.screens.first(where: { $0.frame.contains(NSPoint(x: saved.x + size.width / 2, y: saved.y - 10)) }) {
            let dock = dockedTopLeft(on: home)
            // A slit left within reach of its place under the menu bar goes back to it.
            if abs(saved.x - dock.x) < 40, abs(saved.y - dock.y) < 40 {
                UserDefaults.standard.removeObject(forKey: Self.positionKey)
                topLeft = dock
            } else {
                topLeft = saved
                isDocked = false
            }
        }
        placing = true
        panel.setFrame(NSRect(x: topLeft.x, y: topLeft.y - size.height, width: size.width, height: size.height), display: true)
        placing = false
        docked = isDocked
    }

    private var savedTopLeft: NSPoint? {
        guard let text = UserDefaults.standard.string(forKey: Self.positionKey) else { return nil }
        let parts = text.split(separator: ",").compactMap { Double($0) }
        return parts.count == 2 ? NSPoint(x: parts[0], y: parts[1]) : nil
    }

    private func moved() {
        guard !placing, panel.isVisible else { return }
        let frame = panel.frame
        UserDefaults.standard.set("\(frame.minX),\(frame.maxY)", forKey: Self.positionKey)
        docked = false
        onMove()
    }

    // MARK: - Keys

    private func handle(_ event: NSEvent) -> Bool {
        if event.type == .scrollWheel {
            let dy = event.scrollingDeltaY
            if abs(dy) > 0.5 { session.nudge(dy > 0 ? 5 : -5) }
            return true
        }
        // Menu shortcuts keep working while the slit has the keyboard.
        if event.modifierFlags.contains(.command) { return false }
        guard let binding = KeyBinding(event: event) else { return true }
        let down = event.type == .keyDown
        let bindings = model.preferences.keyBindings
        guard let action = down ? bindings.action(for: binding) : bindings.action(forKey: binding.key) else {
            if down { onOtherKey(binding) }
            return true
        }
        switch action {
        case .read:
            if !down {
                session.readUp()
            } else if !event.isARepeat {
                session.readDown()
            }
        case .speedUp where down:
            session.nudge(10)
        case .speedDown where down:
            session.nudge(-10)
        case .previousSentence where down:
            session.step(-1)
        case .nextSentence where down:
            session.step(1)
        case .leave where down:
            hide()
        default:
            break
        }
        return true
    }

    // MARK: - Blinders

    private func watchPlaying() {
        withObservationTracking {
            _ = session.isPlaying
        } onChange: { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                self.playingChanged(self.session.isPlaying)
                self.watchPlaying()
            }
        }
    }

    @ObservationIgnored private var wasPlaying = false

    private func playingChanged(_ playing: Bool) {
        guard playing != wasPlaying else { return }
        wasPlaying = playing
        #if DEBUG
        Demo.log("slit \(playing ? "reading" : "paused") at word \(session.reader?.frame.index ?? 0), key window \(panel.isKeyWindow)")
        #endif
        onPlayingChange(playing)
        undim?.cancel()
        if playing {
            NSCursor.setHiddenUntilMouseMoves(true)
            dim(true, animated: true)
        } else {
            // Short gaps between holds keep the screen dim.
            undim = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(350))
                if !Task.isCancelled { self?.dim(false, animated: true) }
            }
        }
    }

    private func dim(_ on: Bool, animated: Bool) {
        let opacity = model.preferences.blinders.opacity
        guard on, opacity > 0, panel.isVisible, let screen = panel.screen ?? screen else {
            guard blinders.isVisible else { return }
            let blinders = self.blinders
            if animated {
                NSAnimationContext.runAnimationGroup { context in
                    context.duration = 0.2
                    blinders.animator().alphaValue = 0
                } completionHandler: {
                    MainActor.assumeIsolated {
                        if blinders.alphaValue == 0 { blinders.orderOut(nil) }
                    }
                }
            } else {
                blinders.alphaValue = 0
                blinders.orderOut(nil)
            }
            return
        }
        blinders.setFrame(screen.frame, display: false)
        blinders.order(.below, relativeTo: panel.windowNumber)
        NSAnimationContext.runAnimationGroup { context in
            context.duration = animated ? 0.25 : 0
            blinders.animator().alphaValue = opacity
        }
    }
}

/// The slit's content, in the theme's dark palette.
private struct SlitRoot: View {
    let controller: SlitController
    let model: AppModel

    var body: some View {
        SlitView(session: controller.session, catchShortcut: model.preferences.globalCatch.label,
                 docked: controller.docked, onSignIn: controller.onSignIn)
            .environment(\.colors, Colors(model.preferences.theme.dark))
            .environment(\.preferences, model.preferences)
            .environment(\.colorScheme, .dark)
    }
}
#endif
