#if os(macOS) && DEBUG
import AppKit
import ClenchKit
import ClenchUI
import SwiftUI

/// `-clench-snapshot <directory>`: draws the Mac surfaces with the sample
/// queue into PNG files and quits, for checking them without a screen.
/// Meant for an unsandboxed debug build, which can write anywhere.
@MainActor
enum Snapshots {
    static var directory: URL? {
        Demo.value("-clench-snapshot").map { URL(filePath: $0, directoryHint: .isDirectory) }
    }

    static func run(mac: MacCoordinator, into directory: URL) async {
        let model = mac.model
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        // Let the sample items be read in, so rows have their lengths and maps.
        for _ in 0..<40 where model.items.contains(where: { $0.summary == nil && $0.failure == nil }) {
            try? await Task.sleep(for: .milliseconds(100))
        }
        let dark = Colors(model.preferences.theme.dark)
        func onDark(_ view: some View) -> some View {
            view.environment(\.colors, dark).environment(\.preferences, model.preferences).environment(\.colorScheme, .dark)
        }

        for (name, open) in [("icon-shut", false), ("icon-open", true)] {
            let icon = MenuBarIcon.image(open: open)
            save(Image(nsImage: icon).resizable().interpolation(.high).frame(width: 220, height: 160).padding(20).background(.white),
                 size: CGSize(width: 260, height: 200), to: directory, name)
        }

        save(MacRoot(mac: mac) { PlateView() }, size: nil, to: directory, "plate")
        for pane in SettingsPane.allCases {
            save(MacRoot(mac: mac) { SettingsView(pane: pane).fixedSize(horizontal: false, vertical: true) },
                 size: nil, to: directory, "settings-\(pane.title.lowercased())")
        }
        save(MacRoot(mac: mac) { MacLibraryWindow() }, size: CGSize(width: 1120, height: 720), to: directory, "library")

        if let store = model.store, let item = model.shelves().current ?? model.shelves().upNext.first {
            let source = ReaderSource(store: store, item: { model.item(id: $0) }, next: { model.next(after: $0) },
                                      wpm: { model.wpm(for: $0) }, save: { _, _ in })
            let session = SlitSession(source: source, control: { .holdOrTap })
            func slit(_ name: String, docked: Bool = true) {
                save(onDark(SlitView(session: session, catchShortcut: model.preferences.globalCatch.label, docked: docked, onSignIn: { _ in }))
                        .background(Color(white: 0.45)),
                     size: SlitView.size, to: directory, name)
            }
            session.showEmpty()
            slit("slit-empty")
            session.open(item.id)
            for _ in 0..<40 where session.reader == nil { try? await Task.sleep(for: .milliseconds(50)) }
            slit("slit-paused")
            slit("slit-paused-moved", docked: false)
            session.readDown()
            try? await Task.sleep(for: .milliseconds(700))
            slit("slit-reading")
            session.nudge(10)
            slit("slit-reading-speed")
            session.pause()
            if let reader = session.reader {
                reader.seek(Int(reader.outline.tokens) - 1)
                reader.play()
                for _ in 0..<60 where reader.state != .finished { try? await Task.sleep(for: .milliseconds(50)) }
                slit("slit-finished")
            }
            session.close()
        }

        let caught = model.items.first { $0.summary != nil && $0.failure == nil }
        let failed = model.items.first { $0.failure != nil }
        func toast(_ name: String, _ notice: CatchController.Notice, _ item: QueueItem?) {
            save(onDark(CatchToastView(notice: notice, item: item, wpm: model.preferences.defaultWpm,
                                       readKeys: model.preferences.globalRead.keycaps, onSignIn: { _ in }, onExpire: {}))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .background(Color(white: 0.45)),
                 size: CatchToastView.size, to: directory, name)
        }
        toast("toast-nothing", .nothing, nil)
        if let caught {
            toast("toast-caught", .item(caught.id), caught)
            var chewing = caught
            chewing.summary = nil
            toast("toast-chewing", .item(caught.id), chewing)
        }
        if let failed { toast("toast-failed", .item(failed.id), failed) }

        let welcome = WelcomeModel()
        welcome.iconPoint = CGPoint(x: 1180, y: 12)
        func beat(_ name: String) {
            save(onDark(WelcomeView(model: welcome)).background(Color(white: 0.45)),
                 size: CGSize(width: 1440, height: 900), to: directory, name)
        }
        beat("welcome-1-hold")
        welcome.readDown()
        try? await Task.sleep(for: .milliseconds(900))
        beat("welcome-1-reading")
        welcome.readUp()
        welcome.advance()
        try? await Task.sleep(for: .milliseconds(900))
        beat("welcome-3-menu-bar")
        welcome.advance()
        try? await Task.sleep(for: .milliseconds(600))
        beat("welcome-4-catch")
        welcome.advance()
        try? await Task.sleep(for: .milliseconds(600))
        beat("welcome-5-finish")
        Demo.log("snapshots written to \(directory.path(percentEncoded: false))")
    }

    /// Draws `view` in an offscreen window. With no `size`, the view's own
    /// fitting size is used.
    private static func save(_ view: some View, size: CGSize?, to directory: URL, _ name: String) {
        let hosting = NSHostingView(rootView: view)
        let size = size ?? hosting.fittingSize
        Demo.log("\(name): \(Int(size.width)) x \(Int(size.height))")
        hosting.frame = NSRect(origin: .zero, size: size)
        let window = NSWindow(contentRect: NSRect(origin: NSPoint(x: -20000, y: -20000), size: size),
                              styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = hosting
        window.orderBack(nil)
        hosting.layoutSubtreeIfNeeded()
        RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        guard let rep = hosting.bitmapImageRepForCachingDisplay(in: hosting.bounds) else { return }
        hosting.cacheDisplay(in: hosting.bounds, to: rep)
        if let data = rep.representation(using: .png, properties: [:]) {
            try? data.write(to: directory.appending(path: "\(name).png"))
        }
        window.orderOut(nil)
    }
}
#endif
