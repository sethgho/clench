#if os(macOS)
import AppKit
import ClenchKit
import ClenchUI
import Observation
import ServiceManagement
import SwiftUI

/// The Mac app outside its windows: the menu bar item, the slit, the
/// system-wide shortcuts, the catch notice and the welcome, and how they
/// hand work to each other.
@MainActor
@Observable
final class MacCoordinator {
    let model: AppModel

    /// Why a shortcut is not in force, for Settings.
    private(set) var shortcutProblems: [HotKeys.Action: String] = [:]
    /// Mirrors the login item's state, for Settings.
    private(set) var openAtLogin = false
    /// Changes when the slit is moved or put back, so Settings can follow.
    private(set) var slitMoved = false

    @ObservationIgnored private let hotKeys = HotKeys()
    @ObservationIgnored private var slit: SlitController?
    @ObservationIgnored private var statusItem: StatusItemController?
    @ObservationIgnored private var catcher: CatchController?
    @ObservationIgnored private var welcome: WelcomeController?
    @ObservationIgnored private let windows = MacWindows()
    @ObservationIgnored private var shortcutsLive = false
    @ObservationIgnored private var shortcutsSuspended = false
    @ObservationIgnored private var registered: [HotKeys.Action: GlobalHotKey] = [:]

    /// Where the app remembers that the welcome was seen. A scratch run
    /// keeps that apart too.
    private static var defaults: UserDefaults {
        #if DEBUG
        if Demo.scratch, let scratch = UserDefaults(suiteName: Demo.scratchSuite) { return scratch }
        #endif
        return .standard
    }

    private static let welcomedKey = "welcomed"
    private static let welcomeItemKey = "welcomeItem"

    init(model: AppModel) {
        self.model = model
    }

    // MARK: - Starting

    func start() {
        applyDock()
        openAtLogin = SMAppService.mainApp.status == .enabled

        let catcher = CatchController(model: model)
        catcher.onSignIn = { [weak self] in self?.signIn($0) }
        catcher.onCatch = { [weak self] in self?.welcome?.model.didCatch() }
        self.catcher = catcher

        if let store = model.store {
            let slit = SlitController(model: model, store: store)
            slit.onSignIn = { [weak self] in self?.signIn($0) }
            slit.onPlayingChange = { [weak self] playing in
                self?.statusItem?.isReading = playing
                if !playing { self?.welcome?.model.didRead() }
            }
            slit.onHide = { [weak self] in self?.welcome?.focus() }
            slit.onOtherKey = { [weak self] key in
                // Return moves the welcome on even while the slit has the keyboard.
                guard let self, let welcome = self.welcome, key == KeyBinding(key: KeyBinding.return) else { return }
                self.slit?.hide()
                welcome.model.advance()
            }
            slit.onMove = { [weak self] in self?.slitMoved = slit.isMoved }
            slitMoved = slit.isMoved
            self.slit = slit
        }

        let statusItem = StatusItemController(
            content: MacRoot(mac: self) { PlateView() },
            onOpen: { [weak self] in self?.model.reload() })
        statusItem.isVisible = true
        catcher.anchor = { [weak statusItem] in statusItem?.frame }
        self.statusItem = statusItem

        hotKeys.onPress = { [weak self] in self?.pressed($0) }
        hotKeys.onRelease = { [weak self] in self?.released($0) }
        observeReading()
        observePreferences()
        showMessage()
        observeMessage()

        if Self.shouldWelcome {
            beginWelcome()
        } else {
            shortcutsLive = true
            registerShortcuts()
        }
        #if DEBUG
        if #available(macOS 15.4, *) {
            Demo.log("pasteboard access behavior \(NSPasteboard.general.accessBehavior.rawValue)")
        }
        Demo.log("sandboxed \(ProcessInfo.processInfo.environment["APP_SANDBOX_CONTAINER_ID"] != nil)")
        openDemoScreen()
        #endif
    }

    private static var shouldWelcome: Bool {
        #if DEBUG
        if Demo.arguments.contains("-clench-welcome") { return true }
        if Demo.arguments.contains("-clench-no-welcome") { return false }
        #endif
        return !Self.defaults.bool(forKey: welcomedKey)
    }

    /// Saves the slit's place before the app goes.
    func stop() {
        slit?.hide()
        hotKeys.unregisterAll()
    }

    // MARK: - Reading

    /// Opens `id` in the slit.
    func read(_ id: UUID) {
        statusItem?.close()
        catcher?.dismiss()
        guard let slit else { return }
        slit.show(id)
    }

    /// What the read shortcut reads: the item just caught while its notice
    /// is up, else what the slit has open, else the item in progress, else
    /// the next one that can be read.
    private var readTarget: UUID? {
        if let id = catcher?.armedID { return id }
        if let slit, slit.isVisible, let id = slit.session.itemID { return id }
        if welcome != nil, let id = welcomeItem, model.item(id: id)?.state != .done { return id }
        let shelves = model.shelves()
        return shelves.current?.id
            ?? shelves.upNext.first { $0.failure == nil && $0.signInHost == nil }?.id
            ?? shelves.upNext.first?.id
    }

    private func pressed(_ action: HotKeys.Action) {
        #if DEBUG
        Demo.log("shortcut \(action) pressed")
        #endif
        switch action {
        case .read:
            guard let slit else { return }
            if !slit.isVisible { model.reload() }
            let target = readTarget
            statusItem?.close()
            catcher?.dismiss()
            guard let target else {
                slit.showEmpty()
                return
            }
            slit.show(target)
            slit.session.readDown()
        case .catchClipboard:
            catcher?.catchClipboard()
        }
    }

    private func released(_ action: HotKeys.Action) {
        #if DEBUG
        Demo.log("shortcut \(action) released")
        #endif
        if action == .read { slit?.session.readUp() }
    }

    /// Saves the clipboard, as the catch shortcut does.
    func catchClipboard() {
        catcher?.catchClipboard()
    }

    func handle(_ url: URL) {
        model.reload()
        switch DeepLink(url: url) {
        case let .read(id)?:
            read(id)
        case .queue?:
            showPlate()
        case nil:
            break
        }
    }

    // MARK: - Windows

    func showPlate() {
        guard let statusItem else { return }
        statusItem.isVisible = true
        statusItem.show()
    }

    var plateWindow: NSWindow? { statusItem?.popoverWindow }

    func showLibrary() {
        statusItem?.close()
        windows.showLibrary(MacRoot(mac: self) { MacLibraryWindow() })
    }

    func showSettings() {
        statusItem?.close()
        windows.showSettings { pane in MacRoot(mac: self) { SettingsView(pane: pane) } }
    }

    /// Opens the library with the sign-in sheet for `item`.
    func signIn(_ item: QueueItem) {
        slit?.hide()
        showLibrary()
        model.signIn(item)
    }

    func resetSlitPosition() {
        slit?.resetPosition()
        slitMoved = false
    }

    // MARK: - Shortcuts

    private func registerShortcuts() {
        guard shortcutsLive, !shortcutsSuspended else { return }
        let wanted: [(HotKeys.Action, GlobalHotKey)] = [
            (.read, model.preferences.globalRead), (.catchClipboard, model.preferences.globalCatch),
        ]
        for (action, key) in wanted {
            if registered[action] == key, shortcutProblems[action] == nil { continue }
            registered[action] = nil
            guard key.isUsable else {
                hotKeys.unregister(action)
                shortcutProblems[action] = "\(key.label) needs Control or Command in it."
                continue
            }
            if hotKeys.register(action, key) {
                registered[action] = key
                shortcutProblems[action] = nil
            } else {
                let status = hotKeys.failures[action] ?? 0
                shortcutProblems[action] = "macOS did not accept \(key.label) (error \(status)). Another app may be using it."
            }
            #if DEBUG
            Demo.log("shortcut \(action) \(key.label): \(shortcutProblems[action] ?? "registered")")
            #endif
        }
    }

    /// Lets go of the shortcuts while a new one is being recorded, so the
    /// keys reach the recorder.
    func suspendShortcuts(_ suspended: Bool) {
        shortcutsSuspended = suspended
        if suspended {
            hotKeys.unregisterAll()
            registered = [:]
        } else {
            registerShortcuts()
        }
    }

    // MARK: - Dock and login

    private func applyDock() {
        let policy: NSApplication.ActivationPolicy = model.preferences.showInDock ? .regular : .accessory
        if NSApp.activationPolicy() != policy { NSApp.setActivationPolicy(policy) }
    }

    /// Registers or removes the app as a login item. Only ever called for a
    /// choice the person made.
    func setOpenAtLogin(_ on: Bool) {
        do {
            if on {
                try SMAppService.mainApp.register()
            } else {
                try SMAppService.mainApp.unregister()
            }
        } catch {
            model.message = "Could not change the login item: \(error.localizedDescription)"
        }
        openAtLogin = SMAppService.mainApp.status == .enabled
    }

    // MARK: - Welcome

    private var welcomeItem: UUID? {
        Self.defaults.string(forKey: Self.welcomeItemKey).flatMap(UUID.init(uuidString:))
    }

    private static let welcomeText = """
    # Read this first

    No window. No tab. Just the next word, wherever you are. Let go and it waits for you.

    Hold the read shortcut in any app and the words start. Tap it instead and they keep coming until you tap again. Up and down change the speed. Left and right step through sentences. Escape puts the reader away, and your place is kept.

    Copy a link, press the catch shortcut, and the page is saved for later. The menu bar item holds everything you have saved.

    That is all of it. Now go and read something long.
    """

    /// Runs the welcome again, from Settings.
    func replayWelcome() {
        guard welcome == nil else { return }
        windows.closeAll()
        statusItem?.close()
        slit?.hide()
        hotKeys.unregisterAll()
        registered = [:]
        shortcutsLive = false
        beginWelcome()
    }

    private func beginWelcome() {
        let welcome = WelcomeController()
        let model = self.model
        welcome.model.readKeys = { model.preferences.globalRead.keycaps }
        welcome.model.catchKeys = { model.preferences.globalCatch.keycaps }
        welcome.model.openAtLogin = openAtLogin
        welcome.model.showInDock = model.preferences.showInDock
        welcome.model.onBeat = { [weak self] beat in
            if beat >= .menuBar { self?.welcomeReachedMenuBar() }
        }
        welcome.model.onFinish = { [weak self] in self?.finishWelcome() }
        self.welcome = welcome
        welcome.show(preferences: model.preferences)
        locateIcon()
    }

    /// Tells the welcome where the menu bar item is, once it has a place.
    private func locateIcon() {
        Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(300))
            guard let self, let welcome = self.welcome, let frame = self.statusItem?.frame else { return }
            welcome.model.iconPoint = welcome.point(for: frame)
        }
    }

    private func welcomeReachedMenuBar() {
        guard !shortcutsLive else { return }
        if let frame = statusItem?.frame, let welcome { welcome.model.iconPoint = welcome.point(for: frame) }
        shortcutsLive = true
        registerShortcuts()
        if welcomeItem.flatMap(model.item(id:)) == nil,
           let item = model.add(.file(Data(Self.welcomeText.utf8), contentType: "text/markdown", name: "Read this first.md")) {
            Self.defaults.set(item.id.uuidString, forKey: Self.welcomeItemKey)
        }
    }

    private func finishWelcome() {
        guard let welcome else { return }
        welcomeReachedMenuBar()
        if welcome.model.openAtLogin != openAtLogin { setOpenAtLogin(welcome.model.openAtLogin) }
        if welcome.model.showInDock != model.preferences.showInDock {
            model.preferences.showInDock = welcome.model.showInDock
        }
        Self.defaults.set(true, forKey: Self.welcomedKey)
        self.welcome = nil
        slit?.hide()
        welcome.close()
        showPlate()
    }

    // MARK: - Following the model

    /// An item opened from the library, the queue or a widget goes to the
    /// slit.
    private func observeReading() {
        withObservationTracking {
            _ = model.reading
        } onChange: { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                if let id = self.model.reading {
                    self.model.reading = nil
                    self.read(id)
                }
                self.observeReading()
            }
        }
    }

    private func observePreferences() {
        withObservationTracking {
            _ = model.preferences
        } onChange: { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                self.applyDock()
                self.registerShortcuts()
                self.observePreferences()
            }
        }
    }

    /// Shows the model's messages, which have no window of their own here.
    private func observeMessage() {
        withObservationTracking {
            _ = model.message
        } onChange: { [weak self] in
            Task { @MainActor in
                self?.showMessage()
                self?.observeMessage()
            }
        }
    }

    private func showMessage() {
        guard let message = model.message else { return }
        model.message = nil
        let alert = NSAlert()
        alert.messageText = "clench"
        alert.informativeText = message
        NSApp.activate()
        alert.runModal()
    }

    #if DEBUG
    /// `-clench-screen plate|library|settings|slit` opens that surface, and
    /// `-clench-paste add|read` queues the clipboard, at launch.
    private func openDemoScreen() {
        if let mode = Demo.value("-clench-paste") { MacInput.addClipboard(to: model, read: mode == "read") }
        switch Demo.screen {
        case "plate": showPlate()
        case "library": showLibrary()
        case "settings":
            showSettings()
            if let tab = Demo.value("-clench-settings-tab").flatMap(Int.init) { windows.selectSettingsTab(tab) }
        case "slit", "reader":
            if let id = readTarget { read(id) }
        default: break
        }
    }
    #endif
}

/// The app's model, coordinator and theme for a Mac window's content.
struct MacRoot<Content: View>: View {
    let mac: MacCoordinator
    @ViewBuilder let content: Content

    var body: some View {
        content
            .environment(mac.model)
            .environment(mac)
            .clenchTheme(mac.model.preferences)
    }
}

/// The library and settings windows.
@MainActor
final class MacWindows {
    private var library: NSWindow?
    private var settings: NSWindow?

    func showLibrary(_ content: some View) {
        if library == nil {
            let window = make(content, title: "clench", size: NSSize(width: 1120, height: 720),
                              style: [.titled, .closable, .miniaturizable, .resizable])
            window.minSize = NSSize(width: 820, height: 560)
            window.setFrameAutosaveName("library")
            library = window
        }
        present(library)
    }

    func showSettings(@ViewBuilder _ content: (SettingsPane) -> some View) {
        if settings == nil {
            let tabs = SettingsTabs()
            tabs.tabStyle = .toolbar
            for pane in SettingsPane.allCases {
                let hosting = NSHostingController(rootView: content(pane))
                hosting.sizingOptions = [.preferredContentSize]
                let item = NSTabViewItem(viewController: hosting)
                item.label = pane.title
                item.image = NSImage(systemSymbolName: pane.symbol, accessibilityDescription: nil)
                tabs.addTabViewItem(item)
            }
            let window = NSWindow(contentViewController: tabs)
            window.styleMask = [.titled, .closable]
            window.toolbarStyle = .preference
            window.isReleasedWhenClosed = false
            window.center()
            settings = window
        }
        present(settings)
    }

    #if DEBUG
    func selectSettingsTab(_ index: Int) {
        (settings?.contentViewController as? NSTabViewController)?.selectedTabViewItemIndex = index
    }
    #endif

    func closeAll() {
        library?.close()
        settings?.close()
    }

    private func make(_ content: some View, title: String, size: NSSize, style: NSWindow.StyleMask) -> NSWindow {
        let window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: style, backing: .buffered, defer: false)
        window.title = title
        window.isReleasedWhenClosed = false
        let hosting = NSHostingController(rootView: content)
        hosting.sizingOptions = []
        window.contentViewController = hosting
        window.setContentSize(size)
        window.center()
        return window
    }

    private func present(_ window: NSWindow?) {
        NSApp.activate()
        window?.makeKeyAndOrderFront(nil)
    }
}

/// The settings window's tabs, in the toolbar. The window takes the
/// selected tab's name and the height of its form, up to what the screen
/// can show; a taller form scrolls.
final class SettingsTabs: NSTabViewController {
    override func viewWillAppear() {
        super.viewWillAppear()
        fit(animate: false)
    }

    override func tabView(_ tabView: NSTabView, didSelect tabViewItem: NSTabViewItem?) {
        super.tabView(tabView, didSelect: tabViewItem)
        fit(animate: true)
    }

    override func preferredContentSizeDidChange(for viewController: NSViewController) {
        super.preferredContentSizeDidChange(for: viewController)
        if viewController === tabViewItems[safe: selectedTabViewItemIndex]?.viewController { fit(animate: true) }
    }

    private func fit(animate: Bool) {
        guard let window = view.window, let item = tabViewItems[safe: selectedTabViewItemIndex],
              let pane = item.viewController else { return }
        window.title = item.label
        let ideal = pane.preferredContentSize
        guard ideal.width > 0, ideal.height > 0 else { return }
        let room = (window.screen ?? NSScreen.main)?.visibleFrame.height ?? 800
        let chrome = window.frame.height - window.contentLayoutRect.height
        let height = min(ideal.height, room - chrome - 40)
        var frame = window.frame
        let top = frame.maxY
        frame.size = NSSize(width: ideal.width, height: height + chrome)
        frame.origin.y = top - frame.height
        window.setFrame(frame, display: true, animate: animate && window.isVisible)
        #if DEBUG
        Demo.log("settings tab \(item.label): form \(Int(ideal.width)) x \(Int(ideal.height)), window \(Int(frame.width)) x \(Int(frame.height))")
        #endif
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
#endif
