#!/bin/sh
# Put the pi-env daemons of upstream for all systems into a folder, new each time.
#
# Usage: sh scripts/upstream-daemons.sh [<folder>]     default: packages/env/bin of this checkout
#
# scripts/upstream-build names each archive with its SHA-256. No other content goes into the folder: what was in it
# before is deleted, and nothing there says that a check is done already. scripts/fork-build.sh and
# scripts/core-ci.sh run this for each build.
set -eu
die() { echo "upstream-daemons: $*" >&2; exit 1; }
[ $# -le 1 ] || die 'too many arguments'
top=$(cd "$(dirname "$0")/.." && pwd -P)
folder=${1:-$top/packages/env/bin}
case $folder in /*) ;; *) folder=$PWD/$folder ;; esac
dl=${PI_INSTALLER_DL_BASE:-https://dl.earendil.com}/pi-roam/stable
work=$(mktemp -d "${TMPDIR:-/tmp}/upstream-daemons.XXXXXX")
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM PIPE
sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

awk '$1 == "daemon" { print $2, $3, $4 }' "$top/scripts/upstream-build" >"$work/list"
[ -s "$work/list" ] || die 'scripts/upstream-build names no daemon'
mkdir "$work/bin" "$work/files"
while read -r system file want; do
    case $file in '' | *[!A-Za-z0-9._-]* | .*) die "odd file name in scripts/upstream-build: $file" ;; esac
    curl -fsS --max-time 300 "$dl/files/$file" -o "$work/files/$file" &
done <"$work/list"
wait
while read -r system file want; do
    [ -f "$work/files/$file" ] || die "cannot get $file. When upstream does not offer it any more, take a newer release of this fork, or see scripts/pin-upstream-build.sh"
    [ "$(sha256 "$work/files/$file")" = "$want" ] || die "$file has not the hash of scripts/upstream-build"
    tar -xzf "$work/files/$file" -C "$work/bin"
    [ -f "$work/bin/pi-env-$system/pi-env" ] || [ -f "$work/bin/pi-env-$system/pi-env.exe" ] || die "$file holds no daemon for $system"
done <"$work/list"
chmod -R 755 "$work/bin"
rm -rf "$folder"
mv "$work/bin" "$folder"
echo "upstream-daemons: pi-env $(awk '$1 == "pi-env" { print $2 }' "$top/scripts/upstream-build"), each by its hash"
