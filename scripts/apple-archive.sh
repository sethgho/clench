#!/bin/sh
# Archives the Release app for App Store Connect and exports it.
#
#   scripts/apple-archive.sh <ios|macos> [--no-upload]
#
# The marketing version comes from the workspace version (project.yml), the
# build number from scripts/apple-build-number.sh and the commit from git.
# Without --no-upload the export uploads to App Store Connect; with it the
# export is written locally instead. Output goes to apps/apple/build/<platform>/
# (gitignored). The team ID is read from apps/apple/Config/Local.xcconfig, which
# is never committed, and ExportOptions.plist is generated there at run time.
# If that file also sets ASC_KEY_ID and ASC_ISSUER_ID, the App Store Connect
# API key ~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8 (or
# $ASC_KEY_PATH) is used instead of an account in Xcode.
set -eu

usage() {
    echo "usage: scripts/apple-archive.sh <ios|macos> [--no-upload]" >&2
    exit 2
}

[ $# -ge 1 ] || usage
platform=$1
shift
upload=yes
for arg in "$@"; do
    case "$arg" in
        --no-upload) upload=no ;;
        *) usage ;;
    esac
done
case "$platform" in
    ios) destination='generic/platform=iOS' ;;
    macos) destination='generic/platform=macOS' ;;
    *) usage ;;
esac

root=$(cd "$(dirname "$0")/.." && pwd)
apple="$root/apps/apple"
local_config="$apple/Config/Local.xcconfig"
out="$apple/build/$platform"

[ -f "$local_config" ] || {
    echo "apple-archive: $local_config not found. Copy Local.xcconfig.example and set DEVELOPMENT_TEAM and BUNDLE_ID_PREFIX." >&2
    exit 1
}
# The value of a setting in Local.xcconfig, or nothing.
setting() {
    sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*\\([A-Za-z0-9-]*\\).*/\\1/p" "$local_config" | tail -n 1
}
team=$(setting DEVELOPMENT_TEAM)
[ -n "$team" ] || {
    echo "apple-archive: DEVELOPMENT_TEAM is empty in Local.xcconfig." >&2
    exit 1
}
# With an App Store Connect API key named in Local.xcconfig, xcodebuild signs
# in with it. Without one it uses the account in Xcode's settings.
key_id=$(setting ASC_KEY_ID)
issuer=$(setting ASC_ISSUER_ID)
set --
if [ -n "$key_id" ] && [ -n "$issuer" ]; then
    key="${ASC_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_$key_id.p8}"
    [ -f "$key" ] || {
        echo "apple-archive: no API key file at $key" >&2
        exit 1
    }
    set -- -authenticationKeyPath "$key" -authenticationKeyID "$key_id" -authenticationKeyIssuerID "$issuer"
fi
xcframework="$apple/ClenchKit/Artifacts/ClenchCore.xcframework"
[ -d "$xcframework" ] || {
    echo "apple-archive: engine not built. Run: bun run apple:xcframework" >&2
    exit 1
}
# `bun run apple:test` leaves a macOS-only xcframework; archiving iOS with it
# fails late in the link. Check for the device slice up front.
case "$platform" in
    ios) slice=ios-arm64 ;;
    macos) slice=macos-arm64 ;;
esac
if ! plutil -convert xml1 -o - "$xcframework/Info.plist" | grep -q "<string>$slice</string>"; then
    echo "apple-archive: $xcframework has no $slice slice. Run: bun run apple:xcframework" >&2
    exit 1
fi

build_number="${CLENCH_BUILD_NUMBER:-$("$root/scripts/apple-build-number.sh")}"
commit=$(git -C "$root" rev-parse --short HEAD)
if [ -n "$(git -C "$root" status --porcelain)" ]; then
    echo "apple-archive: warning: working tree has uncommitted changes; the build is labelled $commit" >&2
fi

rm -rf "$out"
mkdir -p "$out"

if [ "$upload" = yes ]; then
    export_destination=upload
else
    export_destination=export
fi
cat > "$out/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>$export_destination</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>$team</string>
</dict>
</plist>
PLIST

xcodegen generate --spec "$apple/project.yml" --quiet

echo "apple-archive: $platform, build $build_number, commit $commit"
xcodebuild archive \
    -project "$apple/Clench.xcodeproj" \
    -scheme Clench \
    -configuration Release \
    -destination "$destination" \
    -archivePath "$out/Clench.xcarchive" \
    -derivedDataPath "$out/DerivedData" \
    -allowProvisioningUpdates \
    "$@" \
    CURRENT_PROJECT_VERSION="$build_number" \
    CLENCH_GIT_COMMIT="$commit"

# Xcode packages the export with the system rsync; a different rsync earlier
# on PATH (Homebrew) makes it fail with "Copy failed".
PATH="/usr/bin:/bin:$PATH" xcodebuild -exportArchive \
    -archivePath "$out/Clench.xcarchive" \
    -exportOptionsPlist "$out/ExportOptions.plist" \
    -exportPath "$out/export" \
    -allowProvisioningUpdates \
    "$@"

echo "apple-archive: archive at $out/Clench.xcarchive"
