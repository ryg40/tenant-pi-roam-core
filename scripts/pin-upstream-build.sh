#!/bin/sh
# Write scripts/upstream-build again, from what the servers of upstream offer now: the installer of Pi Roam and the
# pi-env daemons of the build "stable". Read the installer before you commit the new hashes: it runs with your rights.
# See docs/branches.md, "Build and install".
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d "${TMPDIR:-/tmp}/pin-upstream-build.XXXXXX")
trap 'rm -rf "$work"' EXIT
curl -fsS --max-time 60 https://pi.dev/roam/install.sh -o "$work/install.sh"
curl -fsS --max-time 60 https://dl.earendil.com/pi-roam/stable/manifest.json -o "$work/manifest.json"
{
    grep '^#' scripts/upstream-build
    printf 'installer %s\n' "$({ if command -v sha256sum >/dev/null 2>&1; then sha256sum "$work/install.sh"; else shasum -a 256 "$work/install.sh"; fi; } | cut -d' ' -f1)"
    jq -er '"commit \(.sha)", "pi-env \(.piEnv)", (.pieces.piEnv | to_entries[] | "daemon \(.key) \(.value.file) \(.value.sha256)")' "$work/manifest.json"
} >"$work/new"
cp "$work/new" scripts/upstream-build
git --no-pager diff --stat -- scripts/upstream-build
