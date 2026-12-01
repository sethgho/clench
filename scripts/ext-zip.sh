#!/bin/sh
# Packs the built extension for the Chrome Web Store:
# apps/extension/clench-chrome-<version>.zip, with manifest.json at its root.
set -eu
cd "$(dirname "$0")/../apps/extension"
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1)
out="clench-chrome-$version.zip"
test -f dist/manifest.json || { echo "ext-zip: build the extension first (bun run ext:build)" >&2; exit 1; }
rm -f "$out"
(cd dist && zip -q -r -X "../$out" . -x '*.DS_Store')
echo "apps/extension/$out"
