#if os(macOS)
import AppKit
import ClenchKit
import ClenchUI
import Observation
import SwiftUI

/// The first launch, in five beats: read the pitch by holding Space, watch
/// the mascot move into the menu bar, read from any app, catch a link, and
/// choose how the app starts.
@MainActor
@Observable
final class WelcomeModel {
    enum Beat: Int, Comparable {
        /// A black screen, the mascot and "Hold Space".
        case hold
        /// "You just read that yourself."
        case done
        /// The mascot becomes the menu bar item; the read shortcut is live.
        case menuBar
        /// The catch shortcut.
        case catchIt
        /// Open at login, Show in Dock, Start reading.
        case finish

        static func < (a: Beat, b: Beat) -> Bool { a.rawValue < b.rawValue }
    }

    static let pitch = "Don’t have an AI summarize everything. Read it yourself, meat bag. One word at a time. Your eyes stay put. The words come to you."

    private(set) var beat = Beat.hold
    /// The engine session reading the pitch.
    private(set) var reader: ReaderModel?
    /// The menu bar item's centre, from the window's top left.
    var iconPoint: CGPoint?
    /// How much of the top of the screen the menu bar takes.
    var menuBarHeight: CGFloat = 24
    var openAtLogin = false
    var showInDock = false

    @ObservationIgnored var readKeys: () -> [String] = { GlobalHotKey.read.keycaps }
    @ObservationIgnored var catchKeys: () -> [String] = { GlobalHotKey.catchClipboard.keycaps }
    /// Called on entering each beat.
    @ObservationIgnored var onBeat: (Beat) -> Void = { _ in }
    @ObservationIgnored var onFinish: () -> Void = {}

    @ObservationIgnored private var readKey = ReadingKey(control: .holdOrTap)
    @ObservationIgnored private var pending: Task<Void, Never>?

    init() {
        if let document = try? DocumentLoader.extract(Data(Self.pitch.utf8), contentType: "text/plain; charset=utf-8", url: nil) {
            reader = try? ReaderModel(document: document, settingsJSON: ReaderModel.settings(wpm: 300), tickCount: 8)
        }
        if reader == nil { beat = .menuBar }
        watch()
    }

    var isReading: Bool { reader?.isPlaying ?? false }
    /// Whether the pitch has been started at all.
    var started: Bool { (reader?.frame.index ?? 0) > 0 || isReading }

    private func watch() {
        guard let reader else { return }
        withObservationTracking {
            _ = reader.state
        } onChange: { [weak self] in
            Task { @MainActor in
                guard let self, self.beat == .hold else { return }
                if reader.state == .finished {
                    self.go(.done)
                    self.after(1.8) { self.go(.menuBar) }
                } else {
                    self.watch()
                }
            }
        }
    }

    private func go(_ next: Beat) {
        guard next != beat else { return }
        pending?.cancel()
        if beat == .hold { reader?.stop() }
        #if DEBUG
        Demo.log("welcome beat \(next), pitch at word \(reader?.frame.index ?? 0)")
        #endif
        beat = next
        onBeat(next)
    }

    private func after(_ seconds: Double, _ body: @escaping @MainActor () -> Void) {
        pending?.cancel()
        pending = Task {
            try? await Task.sleep(for: .seconds(seconds))
            if !Task.isCancelled { body() }
        }
    }

    // MARK: - Input

    func readDown() {
        guard beat == .hold, let reader else { return }
        for effect in readKey.down(time: ProcessInfo.processInfo.systemUptime, playing: reader.isPlaying) {
            if effect == .play { reader.play() } else if effect == .pause { reader.pause() }
        }
    }

    func readUp() {
        guard beat == .hold, let reader else { return }
        for effect in readKey.up(time: ProcessInfo.processInfo.systemUptime) where effect == .pause {
            reader.pause()
        }
    }

    /// Return, or the Next button.
    func advance() {
        switch beat {
        case .hold, .done: go(.menuBar)
        case .menuBar: go(.catchIt)
        case .catchIt: go(.finish)
        case .finish: onFinish()
        }
    }

    /// Esc: straight to the last beat, then out.
    func skip() {
        if beat == .finish { onFinish() } else { go(.finish) }
    }

    /// The read shortcut was used and reading stopped again.
    func didRead() {
        guard beat == .menuBar else { return }
        after(0.9) { self.go(.catchIt) }
    }

    /// The catch shortcut saved something.
    func didCatch() {
        guard beat == .catchIt else { return }
        after(3) { self.go(.finish) }
    }
}

/// The welcome's window: over the whole screen including the menu bar. A
/// panel that takes the keyboard without waiting for the app to be in
/// front, so Space works however the app was started.
final class WelcomeWindow: FloatingPanel {
    var onKey: ((NSEvent) -> Bool)?

    init(screen: NSScreen) {
        super.init(size: screen.frame.size, level: MacLevel.welcome)
        setFrame(screen.frame, display: false)
    }

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .keyDown || event.type == .keyUp, onKey?(event) == true { return }
        super.sendEvent(event)
    }
}

@MainActor
final class WelcomeController {
    let model = WelcomeModel()
    private var window: WelcomeWindow?

    func show(preferences: Preferences) {
        guard window == nil, let screen = NSScreen.main ?? NSScreen.screens.first else { return }
        let window = WelcomeWindow(screen: screen)
        model.menuBarHeight = max(24, screen.frame.maxY - screen.visibleFrame.maxY)
        let hosting = NSHostingView(rootView: WelcomeView(model: model)
            .environment(\.colors, Colors(preferences.theme.dark))
            .environment(\.preferences, preferences)
            .environment(\.colorScheme, .dark))
        hosting.sizingOptions = []
        hosting.frame = NSRect(origin: .zero, size: screen.frame.size)
        hosting.autoresizingMask = [.width, .height]
        window.contentView = hosting
        window.onKey = { [model] event in
            let down = event.type == .keyDown
            switch event.keyCode {
            case 49: // Space
                if !down { model.readUp() } else if !event.isARepeat { model.readDown() }
                return true
            case 53 where down: // Esc
                model.skip()
                return true
            case 36 where down, 76 where down: // Return, Enter
                model.advance()
                return true
            default:
                return event.modifierFlags.contains(.command) ? false : true
            }
        }
        self.window = window
        NSApp.activate()
        window.orderFrontRegardless()
        window.makeKey()
        #if DEBUG
        Demo.log("welcome shown, key window \(window.isKeyWindow)")
        #endif
    }

    /// Where `frame` (on screen) sits in the welcome's view.
    func point(for frame: NSRect) -> CGPoint? {
        guard let window else { return nil }
        return CGPoint(x: frame.midX - window.frame.minX, y: window.frame.maxY - frame.midY)
    }

    /// Takes the keyboard back after the slit has been put away.
    func focus() {
        window?.makeKey()
    }

    func close() {
        window?.orderOut(nil)
        window = nil
    }
}

struct WelcomeView: View {
    let model: WelcomeModel

    @Environment(\.colors) private var colors
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var strain = false

    /// The mascot has gone to the menu bar.
    private var landed: Bool { model.beat >= .menuBar }

    var body: some View {
        GeometryReader { geo in
            let centre = CGPoint(x: geo.size.width / 2, y: geo.size.height * 0.4)
            ZStack(alignment: .topLeading) {
                Color.black
                    .opacity(model.beat >= .menuBar ? 0.62 : 1)
                    .padding(.top, model.beat >= .menuBar ? model.menuBarHeight : 0)
                    .ignoresSafeArea()

                mascot(centre: centre)

                if model.beat == .hold, let reader = model.reader, model.started {
                    WordView(frame: reader.frame, size: 64)
                        .frame(width: min(900, geo.size.width - 80))
                        .position(x: centre.x, y: centre.y)
                        .allowsHitTesting(false)
                }

                copy
                    .frame(width: min(720, geo.size.width - 80))
                    .position(x: centre.x, y: geo.size.height * 0.72)

                if model.beat != .finish {
                    Button("Skip") { model.skip() }
                        .buttonStyle(.plain)
                        .font(.plexSans(13, relativeTo: .footnote))
                        .foregroundStyle(colors.mute)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 44)
                        .contentShape(.rect)
                        .position(x: geo.size.width - 60, y: geo.size.height - 44)
                        .accessibilityLabel("Skip the welcome")
                }
            }
            .animation(.easeOut(duration: reduceMotion ? 0.15 : 0.45), value: model.beat)
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.linear(duration: 0.09).repeatForever(autoreverses: true)) { strain = true }
        }
    }

    /// The mascot strains in the middle of the screen, swallows the view
    /// while the pitch is read, and ends as the menu bar item.
    @ViewBuilder
    private func mascot(centre: CGPoint) -> some View {
        let reading = model.beat == .hold && model.started
        let target = landed ? (model.iconPoint ?? CGPoint(x: centre.x, y: 0)) : centre
        Image("Mascot")
            .resizable()
            .aspectRatio(contentMode: .fit)
            .frame(width: 300, height: 225)
            .offset(x: strain && model.beat == .hold && !reading ? 1.5 : 0, y: strain && model.beat == .hold && !reading ? -1 : 0)
            .scaleEffect(landed ? 0.04 : (reading && !reduceMotion ? 7 : 1), anchor: UnitPoint(x: reading ? 0.52 : 0.5, y: reading ? 0.76 : 0.5))
            .opacity(landed || reading ? 0 : 1)
            .position(target)
            .animation(.easeIn(duration: reduceMotion ? 0.15 : 0.5), value: reading)
            .animation(.easeIn(duration: reduceMotion ? 0.15 : 0.7), value: landed)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    @ViewBuilder
    private var copy: some View {
        switch model.beat {
        case .hold:
            VStack(spacing: 14) {
                HStack(spacing: 10) {
                    Text("Hold")
                    Keycap("Space")
                }
                .font(.plexSans(24, .semibold, relativeTo: .title2))
                .foregroundStyle(colors.ink)
                .opacity(model.isReading ? 0 : 1)
                Text(model.started ? "Keep holding. Let go to pause." : "That is how you read here.")
                    .font(.plexSans(14, relativeTo: .subheadline))
                    .foregroundStyle(colors.mute)
                    .opacity(model.isReading ? 0 : 1)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Hold Space to read")
            .accessibilityAction { model.advance() }
        case .done:
            headline("You just read that yourself.")
        case .menuBar:
            VStack(spacing: 16) {
                headline("It lives up there now.")
                HStack(spacing: 8) {
                    Text("In any app, hold")
                    ForEach(model.readKeys(), id: \.self) { Keycap($0) }
                    Text("to read. Try it.")
                }
                .font(.plexSans(16, relativeTo: .body))
                .foregroundStyle(colors.ink)
                next("Next")
            }
        case .catchIt:
            VStack(spacing: 16) {
                headline("Copy a link. Catch it.")
                HStack(spacing: 8) {
                    Text("Press")
                    ForEach(model.catchKeys(), id: \.self) { Keycap($0) }
                    Text("and whatever you copied is saved for later.")
                }
                .font(.plexSans(16, relativeTo: .body))
                .foregroundStyle(colors.ink)
                next("Next")
            }
        case .finish:
            finish
        }
    }

    private var finish: some View {
        @Bindable var model = model
        return VStack(spacing: 18) {
            headline("That is the whole app.")
            VStack(alignment: .leading, spacing: 4) {
                Toggle("Open at login", isOn: $model.openAtLogin)
                Toggle("Show in the Dock", isOn: $model.showInDock)
            }
            .toggleStyle(.checkbox)
            .font(.plexSans(15, relativeTo: .body))
            .foregroundStyle(colors.ink)
            Button("Start reading") { model.advance() }
                .buttonStyle(PrimaryButtonStyle(height: 48))
                .frame(width: 240)
                .keyboardShortcut(.defaultAction)
        }
    }

    private func headline(_ text: String) -> some View {
        Text(text)
            .font(.plexSans(38, .semibold, relativeTo: .largeTitle))
            .tracking(-0.4)
            .foregroundStyle(colors.ink)
            .multilineTextAlignment(.center)
            .accessibilityAddTraits(.isHeader)
    }

    private func next(_ title: String) -> some View {
        Button { model.advance() } label: {
            HStack(spacing: 8) {
                Text(title)
                Keycap("Return")
            }
            .font(.plexSans(14, relativeTo: .subheadline))
            .foregroundStyle(colors.mute)
            .frame(minHeight: 44)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}
#endif
