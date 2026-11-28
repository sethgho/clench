import Foundation

/// The version, build number and commit a build was made from, read from
/// the app's Info.plist (`CFBundleShortVersionString`, `CFBundleVersion`,
/// `ClenchGitCommit`).
public struct BuildInfo: Equatable, Sendable {
    public var version: String
    public var build: String
    public var commit: String

    public init(version: String, build: String, commit: String) {
        self.version = version
        self.build = build
        self.commit = commit
    }

    public init(infoDictionary: [String: Any]?) {
        func text(_ key: String) -> String {
            guard let value = infoDictionary?[key] as? String, !value.isEmpty else { return "?" }
            return value
        }
        self.init(version: text("CFBundleShortVersionString"), build: text("CFBundleVersion"), commit: text("ClenchGitCommit"))
    }

    public static var current: BuildInfo { BuildInfo(infoDictionary: Bundle.main.infoDictionary) }

    /// `0.1.0 (20261128.1432) · a1b2c3d`
    public var summary: String { "\(version) (\(build)) · \(commit)" }
}
