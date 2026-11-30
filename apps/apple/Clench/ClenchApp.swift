import ClenchKit
import ClenchUI
import SwiftUI

/// Starts the app: a SwiftUI scene on iPhone and iPad, a menu bar app on
/// the Mac (`Mac/MacApp.swift`).
@main
enum ClenchMain {
    @MainActor
    static func main() {
        #if os(macOS)
        MacApp.run()
        #else
        ClenchApp.main()
        #endif
    }
}

#if os(iOS)
struct ClenchApp: App {
    @State private var model: AppModel
    @Environment(\.scenePhase) private var scenePhase

    init() {
        ClenchFonts.register()
        _model = State(initialValue: AppModel())
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .clenchTheme(model.preferences)
                .onOpenURL { model.handle($0) }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { model.reload() }
                }
        }
    }
}
#endif

#if os(macOS)
/// The library window's content. Opening an item reads it in the slit.
struct MacLibraryWindow: View {
    @Environment(AppModel.self) private var model
    @Environment(MacCoordinator.self) private var mac

    var body: some View {
        SplitLibraryView(onSettings: { mac.showSettings() })
            .background(WindowReader { MacInput.libraryWindow = $0 })
            .frame(minWidth: 820, minHeight: 560)
            .sheet(item: Binding(get: { model.signingIn }, set: { model.signingIn = $0 })) { item in
                SignInSheet(item: item, onDone: { model.signingIn = nil })
                    .environment(model)
                    .clenchTheme(model.preferences)
            }
    }
}
#endif
