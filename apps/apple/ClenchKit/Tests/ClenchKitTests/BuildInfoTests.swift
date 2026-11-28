import Testing
@testable import ClenchKit

@Suite struct BuildInfoTests {
    @Test func readsTheInfoPlistKeys() {
        let info = BuildInfo(infoDictionary: [
            "CFBundleShortVersionString": "0.1.0",
            "CFBundleVersion": "20261128.1432",
            "ClenchGitCommit": "a1b2c3d",
        ])
        #expect(info == BuildInfo(version: "0.1.0", build: "20261128.1432", commit: "a1b2c3d"))
        #expect(info.summary == "0.1.0 (20261128.1432) · a1b2c3d")
    }

    @Test func missingOrEmptyValuesShowAsUnknown() {
        #expect(BuildInfo(infoDictionary: nil).summary == "? (?) · ?")
        #expect(BuildInfo(infoDictionary: ["CFBundleVersion": "", "ClenchGitCommit": "dev"]).summary == "? (?) · dev")
    }
}
