#if os(iOS)
import ClenchKit
import ClenchUI
import SwiftUI

/// The app's reader on iPhone and iPad: ``QueueReader`` backed by the app
/// model, with the settings sheet. The Mac reads in the slit.
struct ReaderScreen: View {
    let itemID: UUID
    let onClose: () -> Void

    @Environment(AppModel.self) private var model
    @Environment(\.colors) private var colors
    @State private var settings = false
    @State private var signingIn: QueueItem?

    var body: some View {
        Group {
            if let store = model.store {
                QueueReader(itemID: itemID, source: source(store), onClose: onClose, onSettings: { settings = true })
            } else {
                Text("The queue is unavailable.").foregroundStyle(colors.mute)
            }
        }
        .sheet(item: $signingIn) { item in
            SignInSheet(item: item, onDone: {
                signingIn = nil
                onClose()
            })
            .clenchTheme(model.preferences)
        }
        .sheet(isPresented: $settings) {
            SettingsView(onClose: { settings = false })
                .clenchTheme(model.preferences)
        }
    }

    private func source(_ store: QueueStore) -> ReaderSource {
        ReaderSource(
            store: store,
            item: { model.item(id: $0) },
            next: { model.next(after: $0) },
            wpm: { model.wpm(for: $0) },
            takeSeek: { model.takeSeek($0) },
            save: { model.save(id: $0, reader: $1) },
            openNext: { model.reading = $0.id },
            signIn: { signingIn = $0 })
    }
}
#endif
