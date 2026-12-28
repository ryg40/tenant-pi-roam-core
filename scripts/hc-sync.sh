#!/bin/sh
# Copy the source of hc (herdr-core) into programs/hc/. hc is developed and tested in herdr-core: change nothing in
# programs/hc/ by hand, because the next run replaces the folder.
#
# Usage: sh scripts/hc-sync.sh <checkout of herdr-core> <commit>
#
# It takes only what the build needs, without the folder of its integration tests and without Ghostty, which
# scripts/hc-build.sh fetches by its commit. It writes both commits and the version into programs/hc.source. Run the tests of herdr-core for that commit first.
# After a change of Rust or Zig there, change scripts/hc-tools too: the notices of hc name both versions.
set -eu
die() { echo "hc-sync: $*" >&2; exit 1; }
[ $# = 2 ] || die 'usage: sh scripts/hc-sync.sh <checkout of herdr-core> <commit>'
from=$1
commit=$(git -C "$from" rev-parse --verify --quiet "$2^{commit}") || die "$from has no commit $2"
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain programs/hc)" ] || die 'programs/hc has changes that are not in a commit, and this script would delete them'
new=$(mktemp -d programs/.hc.XXXXXX)
trap 'rm -rf "$new"' EXIT
trap 'exit 1' HUP INT TERM PIPE
git -C "$from" archive --format=tar -o "$PWD/$new/hc.tar" "$commit" -- .cargo Cargo.toml Cargo.lock LICENSE crates \
    distribution/notices distribution/macos-Info.plist distribution/macos-entitlements.plist distribution/install.ps1 \
    scripts/mac-bundle scripts/mac-sign scripts/notices ':(exclude)crates/herdr-core/tests'
mkdir "$new/hc"
tar -xf "$new/hc.tar" -C "$new/hc"

# change <file> <number of lines> <pattern of sed> <new text>: in each line with the old text.
source=crates/herdr-core/src
change() {
    file=$new/hc/$source/$1
    [ "$(grep -c "$3" "$file")" = "$2" ] || die "$1 does not have the text \"$3\" in $2 lines; look at the changes in scripts/hc-sync.sh"
    sed "s/$3/$4/g" "$file" >"$new/changed"
    cat "$new/changed" >"$file"
}
# The core edition does not say how to start Claude Code.
change help.txt 1 'hc run --bg claude                       Claude Code in a new terminal' \
    'hc run --bg pi                           Pi in a new terminal'
change SKILL.md 1 'repo claude "Fix' 'repo pi "Fix'
# scripts/scan.sh refuses private addresses. 192.0.2.7 is one for examples.
change api/types.rs 1 '10\.0\.0\.7' '192.0.2.7'
change machines.rs 2 '10\.0\.0\.7' '192.0.2.7'
# The license of hc asks for a notice in each changed file. hc prints help.txt and SKILL.md, so the notice is short there.
notice='Changed by tenant-pi-roam:'
for file in api/types.rs machines.rs; do
    { echo "// $notice the addresses in the examples."; cat "$new/hc/$source/$file"; } >"$new/changed"
    cat "$new/changed" >"$new/hc/$source/$file"
done
# After the title: SKILL.md has no front matter.
awk -v notice="$notice" '{ print } NR == 1 { print "\n<!-- " notice " one example starts pi. -->" }' "$new/hc/$source/SKILL.md" >"$new/changed"
cat "$new/changed" >"$new/hc/$source/SKILL.md"
printf '\n%s one example starts pi.\n' "$notice" >>"$new/hc/$source/help.txt"

version=$(sed -n 's/^version = "\(.*\)"$/\1/p' "$new/hc/crates/herdr-core/Cargo.toml")
ghostty=$(git -C "$from" rev-parse "$commit:vendor/ghostty")
rm -rf programs/hc
mv "$new/hc" programs/hc
cat >programs/hc.source <<SOURCE
# Where programs/hc/ comes from. scripts/hc-sync.sh writes this file.
version $version
commit $commit
ghostty $ghostty
# The files that are not as in that commit. Each one has a notice.
changed $source/SKILL.md
changed $source/api/types.rs
changed $source/help.txt
changed $source/machines.rs
SOURCE
echo "hc-sync: programs/hc is hc $version of $commit"
