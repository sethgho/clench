#if os(macOS)
import AppKit
import ClenchKit
import ClenchUI
import SwiftUI

/// The Mac app. It has no main window: it runs as a menu bar item, with the
/// slit, the catch notice and the system-wide shortcuts around it, and
/// opens the library and settings windows when asked.
@MainActor
enum MacApp {
    private static let delegate = MacAppDelegate()

    static func run() {
        let app = NSApplication.shared
        app.delegate = delegate
        app.run()
    }
}

@MainActor
final class MacAppDelegate: NSObject, NSApplicationDelegate, NSMenuItemValidation {
    private var mac: MacCoordinator?
    private var started = false
    private var pendingURLs: [URL] = []

    func applicationWillFinishLaunching(_ notification: Notification) {
        ClenchFonts.register()
        #if DEBUG
        let model = Demo.scratchModel() ?? AppModel()
        #else
        let model = AppModel()
        #endif
        mac = MacCoordinator(model: model)
        NSApp.mainMenu = MainMenu.build()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        #if DEBUG
        if let mac, let directory = Snapshots.directory {
            Task {
                await Snapshots.run(mac: mac, into: directory)
                NSApp.terminate(nil)
            }
            return
        }
        #endif
        mac?.start()
        started = true
        pendingURLs.forEach { mac?.handle($0) }
        pendingURLs = []
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard started else {
            pendingURLs += urls
            return
        }
        urls.forEach { mac?.handle($0) }
    }

    /// Opening the app again while it runs shows the queue.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !hasVisibleWindows { mac?.showPlate() }
        return true
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        if started { mac?.model.reload() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func applicationWillTerminate(_ notification: Notification) {
        mac?.stop()
    }

    // MARK: - Menu actions

    @objc func showLibrary(_ sender: Any?) { mac?.showLibrary() }
    @objc func showSettings(_ sender: Any?) { mac?.showSettings() }
    @objc func catchClipboard(_ sender: Any?) { mac?.catchClipboard() }

    @objc func openFile(_ sender: Any?) {
        guard let mac else { return }
        MacInput.open(into: mac.model)
    }

    @objc func readClipboard(_ sender: Any?) {
        guard let mac else { return }
        MacInput.addClipboard(to: mac.model, read: true)
    }

    /// Paste reaches here when no text field took it: in the library or the
    /// queue it adds the clipboard.
    @objc func paste(_ sender: Any?) {
        guard let mac, acceptsPaste else { return }
        MacInput.addClipboard(to: mac.model, read: false)
    }

    private var acceptsPaste: Bool {
        guard let key = NSApp.keyWindow else { return false }
        return key === MacInput.libraryWindow || key === mac?.plateWindow
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
        menuItem.action == #selector(paste(_:)) ? acceptsPaste : true
    }
}

/// The main menu. The app is usually not in front, so the menu is mostly
/// there for its key equivalents in the library, settings and queue.
@MainActor
enum MainMenu {
    static func build() -> NSMenu {
        let main = NSMenu()

        let app = submenu("clench", in: main)
        app.addItem(item("About clench", #selector(NSApplication.orderFrontStandardAboutPanel(_:))))
        app.addItem(.separator())
        app.addItem(item("Settings…", #selector(MacAppDelegate.showSettings(_:)), ","))
        app.addItem(.separator())
        app.addItem(item("Hide clench", #selector(NSApplication.hide(_:)), "h"))
        app.addItem(item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]))
        app.addItem(item("Show All", #selector(NSApplication.unhideAllApplications(_:))))
        app.addItem(.separator())
        app.addItem(item("Quit clench", #selector(NSApplication.terminate(_:)), "q"))

        let file = submenu("File", in: main)
        file.addItem(item("Library", #selector(MacAppDelegate.showLibrary(_:)), "l"))
        file.addItem(item("Open…", #selector(MacAppDelegate.openFile(_:)), "o"))
        file.addItem(.separator())
        file.addItem(item("Close", #selector(NSWindow.performClose(_:)), "w"))

        let edit = submenu("Edit", in: main)
        edit.addItem(item("Undo", Selector(("undo:")), "z"))
        edit.addItem(item("Redo", Selector(("redo:")), "z", [.command, .shift]))
        edit.addItem(.separator())
        edit.addItem(item("Cut", #selector(NSText.cut(_:)), "x"))
        edit.addItem(item("Copy", #selector(NSText.copy(_:)), "c"))
        edit.addItem(item("Paste", #selector(NSText.paste(_:)), "v"))
        edit.addItem(item("Read Clipboard", #selector(MacAppDelegate.readClipboard(_:)), "v", [.command, .shift]))
        edit.addItem(item("Catch Clipboard", #selector(MacAppDelegate.catchClipboard(_:))))
        edit.addItem(.separator())
        edit.addItem(item("Select All", #selector(NSResponder.selectAll(_:)), "a"))

        let window = submenu("Window", in: main)
        window.addItem(item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"))
        window.addItem(item("Zoom", #selector(NSWindow.performZoom(_:))))
        NSApp.windowsMenu = window

        return main
    }

    private static func submenu(_ title: String, in main: NSMenu) -> NSMenu {
        let menu = NSMenu(title: title)
        let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        holder.submenu = menu
        main.addItem(holder)
        return menu
    }

    private static func item(_ title: String, _ action: Selector, _ key: String = "",
                             _ modifiers: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = modifiers
        return item
    }
}
#endif
