#if os(macOS)
import AppKit
import SwiftUI

/// The menu bar item and the queue it opens.
@MainActor
final class StatusItemController: NSObject, NSPopoverDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let popover = NSPopover()
    private let onOpen: () -> Void

    /// The mouth opens while the slit reads.
    var isReading = false {
        didSet {
            guard isReading != oldValue else { return }
            item.button?.image = MenuBarIcon.image(open: isReading)
        }
    }

    init(content: some View, onOpen: @escaping () -> Void) {
        self.onOpen = onOpen
        super.init()
        let hosting = NSHostingController(rootView: content)
        hosting.sizingOptions = [.preferredContentSize]
        popover.contentViewController = hosting
        popover.behavior = .transient
        popover.animates = true
        popover.delegate = self

        item.autosaveName = "clench"
        if let button = item.button {
            button.image = MenuBarIcon.image(open: false)
            button.target = self
            button.action = #selector(toggle(_:))
            button.toolTip = "clench"
            button.setAccessibilityLabel("clench")
        }
    }

    var isVisible: Bool {
        get { item.isVisible }
        set { item.isVisible = newValue }
    }

    /// The item's frame on screen, once it has been laid out.
    var frame: NSRect? {
        guard item.isVisible, let window = item.button?.window else { return nil }
        return window.frame
    }

    var popoverWindow: NSWindow? {
        popover.isShown ? popover.contentViewController?.view.window : nil
    }

    @objc private func toggle(_ sender: Any?) {
        if popover.isShown { close() } else { show() }
    }

    func show() {
        guard !popover.isShown, item.isVisible, let button = item.button else { return }
        onOpen()
        NSApp.activate()
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        popover.contentViewController?.view.window?.makeKey()
        #if DEBUG
        Demo.log("queue shown under the menu bar item at \(frame.map { "\($0)" } ?? "an unknown place"), size \(popover.contentSize)")
        #endif
    }

    func close() {
        if popover.isShown { popover.performClose(nil) }
    }
}

/// The menu bar glyph: the icon's clenched teeth with one tooth filled, and
/// the same mouth open while reading. A template image, so the menu bar
/// colours it.
enum MenuBarIcon {
    static func image(open: Bool) -> NSImage {
        let image = NSImage(size: NSSize(width: 22, height: 16), flipped: true) { _ in
            NSColor.black.setStroke()
            NSColor.black.setFill()
            let line: CGFloat = 1.5
            if open {
                for y in [1.25, 9.75] as [CGFloat] {
                    let jaw = NSBezierPath(roundedRect: NSRect(x: 1, y: y, width: 20, height: 5), xRadius: 2, yRadius: 2)
                    jaw.lineWidth = line
                    jaw.stroke()
                    let teeth = NSBezierPath()
                    teeth.lineWidth = line
                    for x in [6, 11, 16] as [CGFloat] {
                        teeth.move(to: NSPoint(x: x, y: y))
                        teeth.line(to: NSPoint(x: x, y: y + 5))
                    }
                    teeth.stroke()
                }
                NSBezierPath(rect: NSRect(x: 6, y: 1.25, width: 5, height: 5)).fill()
            } else {
                let mouth = NSBezierPath(roundedRect: NSRect(x: 1, y: 1.5, width: 20, height: 13), xRadius: 4, yRadius: 4)
                mouth.lineWidth = line
                mouth.stroke()
                let teeth = NSBezierPath()
                teeth.lineWidth = line
                teeth.move(to: NSPoint(x: 1, y: 8))
                teeth.line(to: NSPoint(x: 21, y: 8))
                for x in [6, 11, 16] as [CGFloat] {
                    teeth.move(to: NSPoint(x: x, y: 1.5))
                    teeth.line(to: NSPoint(x: x, y: 14.5))
                }
                teeth.stroke()
                NSBezierPath(rect: NSRect(x: 6, y: 1.5, width: 5, height: 6.5)).fill()
            }
            return true
        }
        image.isTemplate = true
        image.accessibilityDescription = open ? "clench, reading" : "clench"
        return image
    }
}
#endif
