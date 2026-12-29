#!/bin/sh
# Install hc, the program that holds the terminals, for an account that has none. See docs/branches.md, "The program hc".
#
# Usage, in a shell of your own: sh <channel folder>/hc/install.sh
#
# scripts/fork-build.sh puts this file into the folder hc/ of a core build, beside the program. "fork-install.sh local" and
# "desktop-install.sh mac" run it. It runs in the shell of the person, because only that shell knows each folder where an
# hc can be. When it finds an hc, it changes nothing. It never calls, stops or starts that one: the terminals of the person
# can run in it.
# Of the names in ~/.local/bin it deletes only its own temporary file, also after a failure.
set -eu
say() { echo "hc-install: $*"; }
die() { say "$*" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd -P)
list=$here/../plugins/list
bin=$HOME/.local/bin
sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
# is_there <path>: a program is there. Something else with that name is no hc, and only the person can say what to do with it.
is_there() {
    [ -e "$1" ] || [ -L "$1" ] || return 1
    [ -f "$1" ] && [ -x "$1" ] ||
        die "hc is missing, and $1 is no program that can run, or a link to a file that is gone. Nothing was changed. Repair it or move it away, then run this again"
}

[ -s "$list" ] || die "a build runs now, or the last one did not end: $list is not there. Nothing was changed. Try again later"
# as_name: the option with which ln makes nothing inside a folder that has the new name. The ln of macOS has it only for a
# link to a folder. A real folder is seen below, and one that comes during the run gets one more file.
as_name=-T
case $(uname -sm) in
    'Linux x86_64') system=linux-x64 ;;
    'Darwin arm64') system=darwin-arm64 as_name=-h ;;
    *) system=none ;;
esac
want=$(awk -v name="$system" '$1 == "hc-program" && $2 == name { print $3; exit }' "$list")
version=$(awk '$1 == "hc" { print $2; exit }' "$list")

is_wanted() { [ -n "$want" ] && [ -f "$1" ] && [ -x "$1" ] && [ "$(sha256 "$1")" = "$want" ]; }
# cut_run <folder>: an earlier run made herdr-core there and ended before the link.
cut_run() { [ ! -L "$1/herdr-core" ] && is_wanted "$1/herdr-core"; }
if [ -n "${HC_TERMINAL_ID+x}${HC_SOCKET+x}" ]; then
    say "this shell belongs to an hc already (HC_TERMINAL_ID or HC_SOCKET is set). Nothing was changed. This release has hc $version"
    exit 0
fi
if found=$(command -v hc); then :
elif is_there "$bin/hc"; then found=$bin/hc
else found=''; fi
if [ -n "$found" ]; then
    say "$found is there already. Nothing was changed. This release has hc $version. To see the version of yours: '$found' --version"
    exit 0
fi
# A herdr-core without the name hc: Pi Roam finds no hc, and only the person knows whether that program is theirs to link.
if cut_run "$bin"; then alone=''
elif alone=$(command -v herdr-core); then :
elif is_there "$bin/herdr-core"; then alone=$bin/herdr-core
else alone=''; fi
if [ -n "$alone" ]; then
    die "hc is missing, but its program $alone is there. Nothing was changed. Give it the name hc:
  mkdir -p '$bin' && ln -s '$alone' '$bin/hc'"
fi
[ -n "$want" ] || die "this build has no hc for this system ($(uname -sm)). Nothing was changed. hc is at [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core)"

# From here only relative names: when ~/.local/bin is a link and changes now, all steps still work in one folder.
umask go-w
mkdir -p "$bin"
cd "$bin"
if ! cut_run .; then
    new=''
    # A second signal must not stop the clean-up.
    clean() { trap '' HUP INT TERM PIPE; [ -z "$new" ] || rm -f "$new"; }
    trap clean EXIT
    trap 'exit 1' HUP INT TERM PIPE
    new=$(mktemp ./.hc-install.XXXXXX)
    cp "$here/hc-$system" "$new"
    # The copy, not the file of the channel: a build can replace that one at any time.
    [ "$(sha256 "$new")" = "$want" ] || die "$here/hc-$system is not the program that $list names. Nothing was installed. Build again"
    chmod 755 "$new"
    said=$("$new" --version) && [ "$said" = "hc $version" ] || die 'the program does not run on this computer. Nothing was installed'
    # Without -f, ln refuses a name that is there.
    ln "$as_name" "$new" herdr-core || die "cannot make $bin/herdr-core. Nothing was installed"
fi
ln -s "$as_name" herdr-core hc || die "cannot make the link $bin/hc. The program is in $bin/herdr-core"
# By the full path, which is what the person starts.
is_wanted "$bin/hc" && is_wanted "$bin/herdr-core" || die "$bin/hc or $bin/herdr-core is not the program of this build: something changed them during this run. Look at both before you start hc"

say "hc $version is in $bin. The window of the terminals in Pi Roam starts it"
case ":$PATH:" in *":$bin:"*) ;; *) say "$bin is not on your PATH. Put it there to call hc by its name" ;; esac
