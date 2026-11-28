import ClenchKit
import Foundation
import WebKit
#if os(iOS)
import UIKit
#endif

/// Renders a page in an offscreen web view that shares the app's web data
/// store, so a site the user signed in to in ``SignInSheet`` serves the
/// signed-in page, then hands back the rendered DOM for the engine.
@MainActor
final class PageRenderer: NSObject, WKNavigationDelegate {
    struct Rendered {
        var html: String
        var url: URL
        /// Seconds until the page settled, or nil when it never did and
        /// the DOM at the timeout was taken.
        var settledAfter: Double?
    }

    enum RenderError: Error {
        case loadFailed(String)
    }

    /// Minimum visible text before a page counts as rendered.
    static let minimumText = 200
    /// Polls in a row with (almost) unchanged text that count as settled.
    static let stablePolls = 3

    private let webView: WKWebView
    private var failure: String?

    init(dataStore: WKWebsiteDataStore = .default()) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = dataStore
        webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 1024, height: 1400), configuration: config)
        super.init()
        webView.navigationDelegate = self
    }

    /// Loads `url` and waits until `document.readyState` is complete and
    /// the body's text has stopped growing for ``stablePolls`` polls, or
    /// until `timeout`; then returns `document.documentElement.outerHTML`.
    func render(_ url: URL, timeout: Duration = .seconds(20), poll: Duration = .milliseconds(500)) async throws -> Rendered {
        attach()
        defer { webView.removeFromSuperviewIfAny() }
        webView.load(URLRequest(url: url))
        let clock = ContinuousClock()
        let start = clock.now
        var last = -1, stable = 0
        var settled: Double?
        while clock.now - start < timeout {
            try await Task.sleep(for: poll)
            if let failure { throw RenderError.loadFailed(failure) }
            let state = try? await webView.evaluateJavaScript(
                "[document.readyState, document.body ? document.body.innerText.length : 0]") as? [Any]
            let ready = state?.first as? String == "complete"
            let length = (state?.last as? NSNumber)?.intValue ?? 0
            let steady = abs(length - last) <= max(20, last / 50)
            stable = ready && length >= Self.minimumText && steady ? stable + 1 : 0
            last = length
            if stable >= Self.stablePolls {
                let elapsed = clock.now - start
                settled = Double(elapsed.components.seconds) + Double(elapsed.components.attoseconds) / 1e18
                break
            }
        }
        let html = try await webView.evaluateJavaScript("document.documentElement.outerHTML") as? String ?? ""
        return Rendered(html: html, url: webView.url ?? url, settledAfter: settled)
    }

    /// iOS suspends script timers in a web view outside any window, so the
    /// view joins the key window, transparent and behind everything.
    private func attach() {
        #if os(iOS)
        let window = UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow }
            .first
        guard let window else { return }
        webView.alpha = 0.01
        webView.isUserInteractionEnabled = false
        window.insertSubview(webView, at: 0)
        #endif
    }

    nonisolated func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        record(error)
    }

    nonisolated func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        record(error)
    }

    /// A navigation the page itself replaces or cancels (a redirect to an
    /// app link, a script reloading) is not a failure; the DOM is still
    /// polled until it settles.
    private nonisolated func record(_ error: Error) {
        let ns = error as NSError
        let interrupted = ns.domain == "WebKitErrorDomain" && ns.code == 102
        let cancelled = ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled
        guard !interrupted, !cancelled else { return }
        let message = error.localizedDescription
        Task { @MainActor in self.failure = message }
    }
}

private extension WKWebView {
    func removeFromSuperviewIfAny() {
        if superview != nil { removeFromSuperview() }
    }
}

/// The web data the sign-in sheet and the renderer share.
@MainActor
enum WebSession {
    static var store: WKWebsiteDataStore { .default() }

    /// Whether the store holds any cookie for `host`.
    static func isSignedIn(_ host: String) async -> Bool {
        await store.httpCookieStore.allCookies().contains { SignedInSites.cookie(domain: $0.domain, belongsTo: host) }
    }

    /// Removes `host`'s cookies and other website data from the store.
    static func signOut(_ host: String) async {
        let cookies = await store.httpCookieStore.allCookies()
        for cookie in cookies where SignedInSites.cookie(domain: cookie.domain, belongsTo: host) {
            await store.httpCookieStore.deleteCookie(cookie)
        }
        let types = WKWebsiteDataStore.allWebsiteDataTypes()
        let records = await store.dataRecords(ofTypes: types)
        let matching = records.filter { SignedInSites.cookie(domain: $0.displayName, belongsTo: host) }
        if !matching.isEmpty {
            await store.removeData(ofTypes: types, for: matching)
        }
    }
}
