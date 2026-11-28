#!/bin/sh
# Prints the Apple build number (CFBundleVersion): YYYYMMDD.HHMM in UTC.
#   xcodebuild archive ... CURRENT_PROJECT_VERSION=$(scripts/apple-build-number.sh)
set -eu
date -u +%Y%m%d.%H%M
