#!/bin/sh
# Installs the clench terminal reader from its GitHub release.
#
#   curl -fsSL https://clench.sethgholson.com/install.sh | sh
#
# Settings, as environment variables:
#   CLENCH_INSTALL_DIR    where the executable goes (default: ~/.local/bin)
#   CLENCH_VERSION        a release tag such as v0.1.0 (default: the latest)
#   CLENCH_DOWNLOAD_BASE  an address holding the archives and SHA256SUMS, to
#                         try a build before it is released
#
# The archive is checked against the release's SHA256SUMS. That catches a
# damaged or truncated download; it does not vouch for the release itself,
# since both files come from the same place.
set -eu

repo="sethgho/clench"
dir="${CLENCH_INSTALL_DIR:-$HOME/.local/bin}"

fail() {
    echo "clench install: $*" >&2
    exit 1
}

for tool in curl tar uname awk; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool is needed and was not found."
done

case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) fail "there is no build for $(uname -s). Build from source: https://github.com/$repo#build-from-source" ;;
esac
case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64 | amd64) arch=x64 ;;
    *) fail "there is no build for $(uname -m). Build from source: https://github.com/$repo#build-from-source" ;;
esac
# The Linux builds need glibc; Alpine and other musl systems cannot run them.
if [ "$os" = linux ] && ldd --version 2>&1 | grep -qi musl; then
    fail "the Linux builds need glibc and this system uses musl. Build from source: https://github.com/$repo#build-from-source"
fi

archive="clench-$os-$arch.tar.gz"
if [ -n "${CLENCH_DOWNLOAD_BASE:-}" ]; then
    base=$CLENCH_DOWNLOAD_BASE
elif [ -n "${CLENCH_VERSION:-}" ]; then
    base="https://github.com/$repo/releases/download/$CLENCH_VERSION"
else
    base="https://github.com/$repo/releases/latest/download"
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

curl -fsSL --retry 3 -o "$tmp/$archive" "$base/$archive" || fail "could not download $base/$archive"
curl -fsSL --retry 3 -o "$tmp/SHA256SUMS" "$base/SHA256SUMS" || fail "could not download $base/SHA256SUMS"

expected=$(awk -v name="$archive" '$2 == name || $2 == "*" name { print $1 }' "$tmp/SHA256SUMS")
[ -n "$expected" ] || fail "$archive is not listed in SHA256SUMS."
if command -v sha256sum >/dev/null 2>&1; then
    actual=$(sha256sum "$tmp/$archive" | awk '{ print $1 }')
elif command -v shasum >/dev/null 2>&1; then
    actual=$(shasum -a 256 "$tmp/$archive" | awk '{ print $1 }')
else
    fail "sha256sum or shasum is needed to check the download."
fi
[ "$actual" = "$expected" ] || fail "$archive does not match its checksum. Nothing was installed."

tar -xzf "$tmp/$archive" -C "$tmp" clench
mkdir -p "$dir"
mv "$tmp/clench" "$dir/clench"
chmod 755 "$dir/clench"

echo "Installed $("$dir/clench" --version) to $dir/clench"
case ":$PATH:" in
    *":$dir:"*) ;;
    *) echo "$dir is not on your PATH. Add it, or run $dir/clench directly." ;;
esac
echo "Try: clench https://example.com/some-post"
