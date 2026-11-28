# clench for iOS and macOS

A SwiftUI app for iOS 18+ and macOS 15+ with a share extension and a
Continue widget: share a page, link or text to clench and choose **Read
now** or **Save for later**. All reading logic (extraction, tokens,
pivots, timing, sections, the document map, time estimates, sentence
steps) comes from the Rust engine through native bindings; the Swift code
moves bytes, owns the clock and draws frames.

## Layout

| Path | What it is |
|---|---|
| `project.yml` | XcodeGen spec. `Clench.xcodeproj` is generated from it and gitignored |
| `Config/Base.xcconfig` | Shared settings: bundle IDs, App Group, signing switch |
| `Config/Local.xcconfig.example` | Template for your own signing settings |
| `Clench/` | The app (one multiplatform target): library, reader, settings, Mac windows, `Assets.xcassets` (app icon) |
| `ClenchShare/` | Share extension (iOS and macOS), with `Preprocess.js` for Safari |
| `ClenchWidget/` | The Continue widget (WidgetKit, iOS and macOS) |
| `ClenchKit/` | Swift package: the engine bindings, the queue store and library models, and the shared SwiftUI theme |
| `../../crates/clench-ffi` | The UniFFI bindings the package wraps |

`ClenchKit` has four targets:

- `ClenchCore`: the binary target, `ClenchCore.xcframework` (static
  libraries for iOS, the iOS Simulator and macOS, all arm64).
- `ClenchFFI`: the Swift bindings UniFFI generates (`extract`, `Session`,
  `version`, and the `Document`, `Frame`, `Context` records).
- `ClenchKit`: what the app and the extensions share. `QueueStore` keeps
  `queue.json` and stored page content in the App Group container;
  `ReaderDriver` drives a `Session` from the host clock the same way the
  JavaScript hosts do (`packages/host/src/clock.ts`). `ItemSummary` stores
  the engine's outline, document map and position with each item, keeping
  times speed-independent so `readingMs` can give minutes at any speed;
  `LibraryShelves` filters the queue by time budget and search;
  `ReadingGesture` is the reader's touch model as a pure state machine;
  `Preferences` and the theme tokens live in the App Group's defaults.
- `ClenchUI`: SwiftUI pieces the app, the share extension and the widget
  share: theme colours, the bundled IBM Plex fonts (see
  `Sources/ClenchUI/Resources/Fonts/README.md` for versions and the OFL
  licence), the barcode and edge-map views of the engine's terrain, and
  the design's controls, and the reader itself (`QueueReader` and the
  phone, page, stand and Mac reader views), so the share extension shows
  the same reader as the app.

The xcframework and `ClenchFFI.swift` are build outputs and gitignored.

## Build

Requirements: Xcode 27, [XcodeGen](https://github.com/yonaskolb/XcodeGen)
(`brew install xcodegen`), Rust with the Apple targets:

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim aarch64-apple-darwin
```

From the repository root:

```sh
bun run apple:xcframework                     # engine -> ClenchKit/Artifacts, bindings -> ClenchKit/Sources/ClenchFFI
xcodegen generate --spec apps/apple/project.yml
open apps/apple/Clench.xcodeproj              # scheme "Clench", pick an iPhone simulator or My Mac
```

Rerun `bun run apple:xcframework` after changing Rust code. Extra
arguments go to cargo, for example
`sh scripts/build-apple.sh --no-default-features --features markdown`
to leave PDF support out. `--macos-only` builds just the macOS slice.

From the command line, unsigned:

```sh
cd apps/apple
xcodebuild build -project Clench.xcodeproj -scheme Clench -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO
xcodebuild build -project Clench.xcodeproj -scheme Clench -destination 'generic/platform=macOS' CODE_SIGNING_ALLOWED=NO
```

## Versions and releases

The version is `[workspace.package] version` in the root `Cargo.toml`
(SemVer `MAJOR.MINOR.PATCH`, digits only). Releases are git tags `vX.Y.Z`.

```sh
bun run version:set 0.2.0     # Cargo.toml, Cargo.lock, package.json files, project.yml MARKETING_VERSION
bun run version:check         # fails when any copy disagrees (part of `bun run test` and CI)
git commit -am "Release 0.2.0" && git tag v0.2.0
```

`CFBundleShortVersionString` is `MARKETING_VERSION` (the version above).
`CFBundleVersion` is the build number `YYYYMMDD.HHMM` in UTC, printed by
`scripts/apple-build-number.sh`. The project default is `1`, so local builds
do not churn; pass the number to `xcodebuild` to override it:

```sh
xcodebuild archive ... CURRENT_PROJECT_VERSION=$(scripts/apple-build-number.sh) CLENCH_GIT_COMMIT=$(git rev-parse --short HEAD)
```

The commit is the `ClenchGitCommit` Info.plist key (build setting
`CLENCH_GIT_COMMIT`, default `dev`). Settings shows
`0.1.0 (20261128.1432) · a1b2c3d` from `BuildInfo` in ClenchKit.

To cut a build, with `Config/Local.xcconfig` holding your team and the
engine built (`bun run apple:xcframework`):

```sh
scripts/apple-archive.sh ios              # archive Release, upload to App Store Connect
scripts/apple-archive.sh macos
scripts/apple-archive.sh ios --no-upload  # archive and export locally instead
```

The script stops early when the xcframework lacks the platform's slice
(`bun run apple:test` leaves a macOS-only one; rerun `bun run apple:xcframework`).
Output goes to `apps/apple/build/<ios|macos>/` (gitignored): the
`Clench.xcarchive`, the export, and an `ExportOptions.plist` the script
writes at run time from the team in `Local.xcconfig`
(`method app-store-connect`, automatic signing). The extension and widget
share the app's version and build number and use the app's icon.

The app icon is the `AppIcon` set in `Clench/Assets.xcassets`: 1024 px
universal images for iOS (default, plus dark on a transparent ground and a
grayscale tinted one) and the ten macOS sizes (16 to 512 at 1x and 2x). The
vector masters are in `assets/brand/`.

## Tests

```sh
bun run apple:test           # macOS slice + clench-cli + swift test in ClenchKit
# or, through the app's scheme (needs `cargo build -p clench-cli` for the macOS-only CLI comparison):
xcodebuild test -project apps/apple/Clench.xcodeproj -scheme Clench -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO
```

The Swift tests read `fixtures/` from the repository, check that the
engine's word count for a fixture equals what `clench-cli extract --json`
reports (macOS only), round-trip the queue store and exercise the reader
clock. The Rust side is tested by `cargo test -p clench-ffi`.

## Signing with your own team

Nothing personal is committed: the project's bundle IDs use the
placeholder prefix `com.example`, and without a team it builds ad hoc
("Sign to Run Locally") or unsigned. To run on a device, or to use the App
Group between the app and the extension on macOS:

```sh
cp apps/apple/Config/Local.xcconfig.example apps/apple/Config/Local.xcconfig
```

and set, in `Local.xcconfig` (gitignored):

```
DEVELOPMENT_TEAM = <your team ID>
BUNDLE_ID_PREFIX = <a reverse-DNS prefix you own, e.g. org.yourname>
```

With a team set, `Base.xcconfig` switches to automatic signing. Without
one, the macOS targets are ad-hoc signed with `*-macOS-AdHoc.entitlements`,
which leave the App Group out (on macOS a `group.` App Group needs a
provisioning profile): the app works on its own, but the share extension
cannot reach its queue. Everything else derives from the prefix:

| | Value |
|---|---|
| App | `$(BUNDLE_ID_PREFIX).clench` |
| Share extension | `$(BUNDLE_ID_PREFIX).clench.share` |
| Widget | `$(BUNDLE_ID_PREFIX).clench.widget` |
| App Group | `group.$(BUNDLE_ID_PREFIX).clench` |

Regenerate the project after creating `Local.xcconfig` only if Xcode does
not pick it up (it is included with `#include?`, so no regeneration is
normally needed).

## How it fits together

- **Share extension.** It reads Safari's preprocessing result (the page as
  rendered, or the selected text), else a URL, else text, and stores it in
  the queue without extracting, so large pages do not count against the
  extension's memory. **Save for later** finishes there. **Read now**
  queues the item and opens the same reader the app uses (`QueueReader` in
  ClenchUI) inside the extension: full height on iOS, a larger sheet on
  macOS. Closing it, pausing or leaving saves the position, speed and
  summary to the shared queue, so the app resumes where the extension
  stopped. The extension reads pages up to 8 MB itself.
- **The app** extracts stored content with the engine, or fetches the URL
  itself (the macOS app has the outgoing-network entitlement), and saves
  the reading position (token index, WPM, last read) back to the queue.
- **Sign-in walls.** When the engine flags a page `sign_in_required`
  (structural evidence: a password form, or a sign-in link on an app shell
  that rendered nothing), the summary stores it and the library, the share
  sheet and the reader show "Needs sign-in to <host>" with a Sign in action
  instead of reading the wall; "Read the page anyway" stays available.
- **URL scheme.** `clench://read?id=<uuid>` opens an item and
  `clench://queue` the queue.

## Signed-in sites

For a page behind a sign-in wall, **Sign in** (library row, detail, or the
reader's wall screen) opens a sheet with a visible `WKWebView` at the page,
using the app's persistent `WKWebsiteDataStore.default()`. **Done** adds
the host to Settings > Signed-in sites and renders the item in an
offscreen `WKWebView` on the same store (`Clench/SignIn/PageRenderer.swift`):
it polls `document.readyState` and `document.body.innerText.length` every
500 ms and takes `document.documentElement.outerHTML` once the page is
complete, has at least 200 characters of text and has stopped growing for
three polls, or after 20 s. The HTML goes through the engine's
`extract(bytes, "text/html", url)`; only if the engine finds content rather
than a wall is it stored as the item's content and read in again.
Settings lists each site with whether cookies are still stored for it, and
**Sign out** deletes that host's cookies and website data records.
Debug builds add "Export a rendered page" there (save the rendered DOM to
add under `fixtures/`), and `-clench-render <url>` prints how a page
rendered and what the engine read from it.

The share extension does not render signed in: web data stores live in the
process's own container (`WKWebsiteDataStore.dataStoreForIdentifier:` in
the iOS 27.1 SDK takes only an `NSUUID`, with no App Group parameter), so
it shows "Needs sign-in" and asks you to sign in from the app.



The iOS 27.1 SDK has a public hinge API: SwiftUI's
`onHingeChange(isEnabled:_:)` with `DeviceHingeContext` and
`DeviceHinge.Status` (`closed`, `partiallyOpen`, `fullyOpen`), and UIKit's
`UIHingeInteraction` (`UIHinge.h`, `UIHingeInteraction.h`, both
`API_AVAILABLE(ios(27.1))`). The reader uses it behind
`if #available(iOS 27.1, *)` and otherwise lays out by window size only:

- closed (outer display): the phone reader, with a hint to open the phone;
- opened flat, an iPad, or any window at least 700 points wide and wider
  than tall: the page reader (the block beside the word) and the
  two-column library;
- propped half open in portrait: hands-free reading with a large pause
  button and a speed slider.

## Debug launch arguments

Debug builds accept `-clench-demo` (fill an empty queue with sample
items), `-clench-screen reader|settings|peek|finished|search|end`,
`-clench-reader dial|scrub|strip|playing`, `-clench-layout page|stand` and (macOS)
`-clench-paste add|read` (queue the clipboard as Paste or Read Clipboard would),
for screenshots and manual checks (`Clench/Demo.swift`).

## Known limitations

- **Read now reads in the extension.** Apple documents
  `NSExtensionContext.open(_:)` for the Today and iMessage extension points
  only ("In iOS, the Today and iMessage app extension points support this
  method",
  [NSExtensionContext.open](https://developer.apple.com/documentation/foundation/nsextensioncontext/open(_:completionhandler:))),
  so the share extension does not try to open the app; it reads in place.
  While reading on iOS it sets `isModalInPresentation` so speed drags do not
  dismiss the sheet; whether every host app honours that has not been
  checked on a device.
- **Safari page content on macOS.** Apple's archived guide says the
  preprocessing file works "In Share extensions (on both platforms)", but
  it predates current macOS Safari and has not been checked on a Mac
  ([App Extension Programming Guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionScenarios.html)).
  Without it the extension receives the URL and the app fetches it.
- **The queue format** is the app's own JSON for now; the shared format
  for every host is planned in
  [#6](https://github.com/sethgho/clench/issues/6).
- **arm64 only.** There is no x86_64 simulator slice, so Intel Macs cannot
  run the iOS Simulator build (`EXCLUDED_ARCHS` leaves x86_64 out), and the
  macOS build is Apple silicon only.
- The share extension's memory ceiling has not been measured on a device.
  It reads pages up to 3 MB in for its preview and leaves bigger ones to
  the app.
- **Clipboard suggestion.** The library checks only whether the clipboard
  holds a link (no permission needed) and offers the system Paste button,
  so it cannot show the link's title before it is pasted.
- **Signed-in rendering is a spike.** It has not been tried with a real
  signed-in session. Signed out, X's page renders to a sign-in wall in
  WebKit (flagged, nothing stored), while the plain HTTP response carries
  the whole article, which the engine now reads. X's Terms of Service
  (effective October 9, 2026, https://x.com/en/tos) say you may not
  "access or search or attempt to access or search the Services by any
  means (automated or otherwise) other than through our currently
  available, published interfaces ... (NOTE: crawling or scraping the
  Services in any form, for any purpose without our prior written consent
  is expressly prohibited)". Whether rendering one page the user chose, in
  their own session, falls under that is a legal question this project has
  not answered.
- **Mac global shortcut** ("Shortcut to read or save" in the Mac settings
  design) is not implemented.
