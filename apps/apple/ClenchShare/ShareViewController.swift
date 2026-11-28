import ClenchKit
import ClenchUI
import SwiftUI

#if os(iOS)
import UIKit

/// The share extension's entry point on iOS.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        ClenchFonts.register()
        view.backgroundColor = .clear
        let model = ShareModel(context: extensionContext)
        model.onReading = { [weak self] in
            // Drags in the reader set the speed; keep them from dismissing the sheet.
            self?.isModalInPresentation = true
        }
        let host = UIHostingController(rootView: ShareView(model: model))
        host.view.backgroundColor = .clear
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
    }
}

#elseif os(macOS)
import AppKit

/// The share extension's entry point on macOS.
final class ShareViewController: NSViewController {
    override func loadView() {
        ClenchFonts.register()
        let model = ShareModel(context: extensionContext)
        let host = NSHostingView(rootView: ShareView(model: model))
        host.frame = NSRect(x: 0, y: 0, width: 540, height: 420)
        view = host
        preferredContentSize = host.fittingSize
        model.onReading = { [weak self] in
            self?.preferredContentSize = Self.readerSize
        }
    }

    /// The sheet's size while reading: as large as the design's reader
    /// window allows on the current screen.
    private static var readerSize: NSSize {
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 800)
        return NSSize(width: min(1100, screen.width * 0.8), height: min(700, screen.height * 0.75))
    }
}
#endif
