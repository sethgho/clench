import ClenchKit
import ClenchUI
import SwiftUI
import WebKit

/// Sign in to a site in a visible web view that shares the app's web data
/// store; Done then renders the item with that session and reads it again.
struct SignInSheet: View {
    let item: QueueItem
    let onDone: () -> Void

    @Environment(AppModel.self) private var model
    @Environment(\.colors) private var colors

    private var host: String { item.host ?? item.url?.host() ?? "the site" }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Button("Cancel", action: onDone)
                    .buttonStyle(.plain)
                    .foregroundStyle(colors.mute)
                    .keyboardShortcut(.cancelAction)
                Spacer()
                Text("Sign in to \(host)")
                    .font(.plexSans(15, .semibold, relativeTo: .headline))
                    .foregroundStyle(colors.ink)
                Spacer()
                Button("Done") {
                    SignedInSites().add(host)
                    model.readSignedIn(item)
                    onDone()
                }
                .buttonStyle(.plain)
                .font(.plexSans(15, .semibold, relativeTo: .body))
                .foregroundStyle(colors.accent)
                .keyboardShortcut(.defaultAction)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 52)
            Text("Sign in as you would in a browser, then tap Done. clench keeps the session on this device only and uses it to load pages from \(host).")
                .font(.plexSans(13, relativeTo: .footnote))
                .foregroundStyle(colors.mute)
                .padding(.horizontal, 16)
                .padding(.bottom, 8)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let url = item.url {
                SignInWebView(url: url)
            }
        }
        .background(colors.bg)
        #if os(macOS)
        .frame(minWidth: 520, idealWidth: 640, minHeight: 640, idealHeight: 760)
        #endif
    }
}

#if os(iOS)
private struct SignInWebView: UIViewRepresentable {
    typealias RepresentableContext = UIViewRepresentableContext<SignInWebView>
    let url: URL

    func makeUIView(context: RepresentableContext) -> WKWebView {
        let view = WKWebView(frame: .zero, configuration: SignInWebView.configuration)
        view.load(URLRequest(url: url))
        return view
    }

    func updateUIView(_ view: WKWebView, context: RepresentableContext) {}

    static var configuration: WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = WebSession.store
        return config
    }
}
#else
private struct SignInWebView: NSViewRepresentable {
    typealias RepresentableContext = NSViewRepresentableContext<SignInWebView>
    let url: URL

    func makeNSView(context: RepresentableContext) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = WebSession.store
        let view = WKWebView(frame: .zero, configuration: config)
        view.load(URLRequest(url: url))
        return view
    }

    func updateNSView(_ view: WKWebView, context: RepresentableContext) {}
}
#endif
