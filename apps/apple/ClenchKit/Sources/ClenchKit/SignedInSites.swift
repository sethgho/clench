import Foundation

/// Sites the user has signed in to inside clench, so pages behind a
/// sign-in wall can be rendered with their session. The list holds host
/// names only; the sessions themselves live in the app's web data store.
public struct SignedInSites: Sendable {
    public static let key = "signedInSites"
    private let suiteName: String?

    public init(suiteName: String? = AppGroup.identifier) {
        self.suiteName = suiteName
    }

    private var defaults: UserDefaults {
        suiteName.flatMap(UserDefaults.init(suiteName:)) ?? .standard
    }

    /// The hosts, sorted.
    public func hosts() -> [String] {
        (defaults.stringArray(forKey: Self.key) ?? []).sorted()
    }

    public func add(_ host: String) {
        let site = Self.site(host)
        guard !site.isEmpty else { return }
        defaults.set(Array(Set(hosts() + [site])).sorted(), forKey: Self.key)
    }

    public func remove(_ host: String) {
        let site = Self.site(host)
        defaults.set(hosts().filter { $0 != site }, forKey: Self.key)
    }

    /// The host as listed: lowercased, without a leading `www.` or dot.
    public static func site(_ host: String) -> String {
        var h = host.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        while h.hasPrefix(".") { h.removeFirst() }
        if h.hasPrefix("www.") { h.removeFirst(4) }
        return h
    }

    /// Whether a cookie for `cookieDomain` is sent to `host` or its
    /// subdomains, so signing out of `host` should remove it. A leading dot
    /// on the cookie domain is ignored, as RFC 6265 section 5.2.3 says.
    public static func cookie(domain cookieDomain: String, belongsTo host: String) -> Bool {
        let domain = site(cookieDomain), site = site(host)
        guard !domain.isEmpty, !site.isEmpty else { return false }
        return domain == site || domain.hasSuffix("." + site) || site.hasSuffix("." + domain)
    }
}
