#!/bin/sh
# Build hc (herdr-core), the program that holds the terminals, from programs/hc/ of the commit HEAD.
# See docs/branches.md, "The program hc". scripts/fork-build.sh runs this for the core edition.
#
# Usage: sh scripts/hc-build.sh <new folder>
#
# It puts hc-<system> into that folder, with LICENSE and THIRD-PARTY-NOTICES, for the system of this computer only. For a
# system without a line "target" in scripts/hc-tools the folder stays empty. The install over SSH knows each file by its
# name: write a new system into scripts/fork-install-host.sh and scripts/hc-install.sh too.
# CARGO_BUILD_JOBS limits the number of jobs, as in Cargo. Of the other variables of the shell the build gets only HOME,
# PATH and those for a proxy.
#
# Not pinned: cc of this computer, which links the program, with the linker that it uses. The cache knows only the version
# of cc. Cargo also reads a .cargo/config.toml in the folders above the temporary folder.
#
# ${XDG_CACHE_HOME:-~/.cache}/tenant-pi-roam/ keeps two things for the next build: the finished program in
# hc/<hash of the source, the tools and this script>/, and in hc-tools/ Rust, Zig and the packages that they load. This
# changes no Rust of the person and no file of their shell.
set -eu
die() { echo "hc-build: $*" >&2; exit 1; }
[ $# = 1 ] || die 'usage: sh scripts/hc-build.sh <new folder>'
out=$1
case $out in /*) ;; *) out=$PWD/$out ;; esac
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
mkdir "$out"
system=$(uname -sm | sed 's/^Darwin/darwin/; s/^Linux/linux/; s/ x86_64$/-x64/; s/ aarch64$/-arm64/; s/ arm64$/-arm64/')
target=$(awk -v name="$system" '$1 == "target" && $2 == name { print $3 }' scripts/hc-tools)
[ -n "$target" ] || { echo "hc-build: this release builds no hc for $system"; exit 0; }

sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi | cut -d' ' -f1; }
from() { awk -v key="$1" '$1 == key { print $2 }' programs/hc.source; }
name=hc-$system
version=$(from version) ghostty=$(from ghostty)
cache=${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam
for c in git cc; do command -v "$c" >/dev/null 2>&1 || die "$c is required"; done
key=$({ git rev-parse HEAD:programs/hc && git show HEAD:programs/hc.source HEAD:scripts/hc-tools HEAD:scripts/hc-build.sh && cc --version | sed -n 1p; } | sha256)
kept=$cache/hc/$key
git show HEAD:programs/hc/LICENSE >"$out/LICENSE"
git show HEAD:programs/hc/crates/herdr-core/THIRD-PARTY-NOTICES >"$out/THIRD-PARTY-NOTICES"
if [ -s "$kept/sha256" ] && [ "$(sha256 "$kept/$name")" = "$(cat "$kept/sha256")" ]; then
    cp "$kept/$name" "$out/"
    echo "hc-build: hc $version for $system is in $cache/hc already"
    exit 0
fi

for c in curl tar; do command -v "$c" >/dev/null 2>&1 || die "$c is required"; done
# The tar of macOS reads xz by itself.
case $system in darwin-*) ;; *) command -v xz >/dev/null 2>&1 || die 'xz is required' ;; esac
work=$(mktemp -d "${TMPDIR:-/tmp}/hc-build.XXXXXX")
part='' # a folder in the cache that is not whole yet
clean() { trap '' HUP INT TERM PIPE; rm -rf "$work"; [ -z "$part" ] || rm -rf "$part"; }
trap clean EXIT
trap 'exit 1' HUP INT TERM PIPE

# Rust and Zig, whole and checked, or not there. They are unpacked only: the installers of Rust change files of the shell.
tools=$cache/hc-tools/$(sha256 scripts/hc-tools)
whole() {
    [ -x "$tools/rust/bin/cargo" ] && [ -x "$tools/rust/bin/rustc" ] && [ -d "$tools/rust/lib/rustlib/$target/lib" ] &&
        [ -x "$tools/zig/zig" ]
}
if ! whole; then
    mkdir -p "$cache/hc-tools"
    part=$(mktemp -d "$cache/hc-tools/.new.XXXXXX")
    # unpack <sha256> <address>: into the folder "unpacked".
    unpack() {
        echo "hc-build: $2"
        curl -fsSL --retry 3 --max-time 900 "$2" -o "$work/archive" || die "cannot load $2"
        [ "$(sha256 "$work/archive")" = "$1" ] || die "$2 is not the file of scripts/hc-tools"
        rm -rf "$work/unpacked"
        mkdir "$work/unpacked"
        tar -xJf "$work/archive" -C "$work/unpacked" --strip-components 1
    }
    mkdir "$part/rust"
    awk -v name="$system" '$1 == "rust" && $2 == name { print $3, $4, $5 }' scripts/hc-tools >"$work/rust"
    while read -r folder want address; do
        unpack "$want" "$address"
        cp -R "$work/unpacked/$folder/." "$part/rust/"
    done <"$work/rust"
    # shellcheck disable=SC2046 # the two words of the line
    unpack $(awk -v name="$system" '$1 == "zig" && $2 == name { print $3, $4 }' scripts/hc-tools)
    mv "$work/unpacked" "$part/zig"
    chmod 755 "$part"
    # Another build can have put them there in the meantime.
    if ! whole; then rm -rf "$tools"; mv "$part" "$tools"; part=''; fi
fi

git archive --format=tar -o "$work/hc.tar" HEAD programs/hc
tar -xf "$work/hc.tar" -C "$work"
source=$work/programs/hc
# Git checks the content of a commit by its hash.
git init -q "$source/vendor/ghostty"
git -C "$source/vendor/ghostty" fetch -q --depth 1 https://github.com/ghostty-org/ghostty "$ghostty" ||
    die "cannot load the commit $ghostty of Ghostty from github.com"
git -C "$source/vendor/ghostty" -c advice.detachedHead=false checkout -q "$ghostty"

echo "hc-build: building hc $version for $system. This takes some minutes, and only the first time for this source"
set -- "HOME=$HOME" "PATH=$tools/rust/bin:$PATH" "TMPDIR=$work"
for variable in CARGO_BUILD_JOBS http_proxy https_proxy all_proxy no_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY; do
    eval "value=\${$variable:-}"
    [ -z "$value" ] || set -- "$@" "$variable=$value"
done
(
    cd "$source"
    env -i "$@" "RUSTC=$tools/rust/bin/rustc" "CARGO_HOME=$cache/hc-tools/cargo" "ZIG=$tools/zig/zig" \
        "ZIG_GLOBAL_CACHE_DIR=$cache/hc-tools/zig-cache" \
        "$tools/rust/bin/cargo" build --release --locked --target "$target" -p herdr-core
)
built=$source/target/$target/release/herdr-core
# Ad hoc, also when the shell of the person names a certificate: that way would change their keychains.
case $system in darwin-*) env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin "TMPDIR=$work" bash "$source/scripts/mac-sign" "$built" ;; esac
[ "$("$built" --version)" = "hc $version" ] || die "the program that was built is not hc $version"

mkdir -p "$cache/hc"
part=$(mktemp -d "$cache/hc/.new.XXXXXX")
cp "$built" "$part/$name"
sha256 "$part/$name" >"$part/sha256"
cp "$part/$name" "$out/"
rm -rf "$kept"
mv "$part" "$kept"
part=''
echo "hc-build: built hc $version for $system"
