import Foundation
import Testing
@testable import ClenchKit

@Suite struct SignedInSitesTests {
    @Test func listsSitesOnce() {
        let suite = "clench-tests-\(UUID().uuidString)"
        defer { UserDefaults.standard.removePersistentDomain(forName: suite) }
        let sites = SignedInSites(suiteName: suite)
        #expect(sites.hosts().isEmpty)
        sites.add("www.X.com")
        sites.add("x.com")
        sites.add("medium.com")
        #expect(sites.hosts() == ["medium.com", "x.com"])
        sites.remove("X.com")
        #expect(sites.hosts() == ["medium.com"])
    }

    @Test func cookieScope() {
        #expect(SignedInSites.cookie(domain: ".x.com", belongsTo: "x.com"))
        #expect(SignedInSites.cookie(domain: "api.x.com", belongsTo: "x.com"))
        #expect(SignedInSites.cookie(domain: ".x.com", belongsTo: "www.x.com"))
        #expect(!SignedInSites.cookie(domain: ".twitter.com", belongsTo: "x.com"))
        #expect(!SignedInSites.cookie(domain: "notx.com", belongsTo: "x.com"))
        #expect(!SignedInSites.cookie(domain: "", belongsTo: "x.com"))
    }
}
