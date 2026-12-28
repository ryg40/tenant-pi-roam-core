#!/bin/sh
# Install hc, the program that holds the terminals, for an account that has none. See docs/branches.md, "The program hc".
#
# Usage, in a shell of your own: sh <channel folder>/hc/install.sh
#
# scripts/fork-build.sh puts this file into the folder hc/ of a core build, beside the program. It runs in the shell of the
# person, because only that shell knows each folder where an hc can be. When it finds an hc, it changes nothing, and it
# never runs, stops or starts the hc that it found: the terminals of the person can run in it.
# Of the names in ~/.local/bin it deletes only its own temporary file, also after a failure.
set -eu
say() { echo "hc-install: $*"; }
die() { say "$*" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd -P)
list=$here/../plugins/list
bin=$HOME/.local/bin
sha256() { sha256sum "$1" | cut -d' ' -f1; }
is_there() { [ -e "$1" ] || [ -L "$1" ]; }
# A link without its file is no hc, and it can be the way of the person to one: only they can say what to do with it.
no_dead_link() {
    [ ! -L "$1" ] || [ -e "$1" ] ||
        die "$1 is a link to a file that is not there: $(readlink "$1"). Nothing was changed. Put the file back, or delete the link and run this again"
}

[ -s "$list" ] || die "a build runs now, or the last one did not end: $list is not there. Nothing was changed. Try again later"
# This release has hc only for Linux, so what follows can use sha256sum and the option -T of ln.
case $(uname -sm) in 'Linux x86_64') system=linux-x64 ;; *) system=none ;; esac
want=$(awk -v name="$system" '$1 == "hc-program" && $2 == name { print $3; exit }' "$list")
version=$(awk '$1 == "hc" { print $2; exit }' "$list")

is_wanted() { [ -n "$want" ] && [ -f "$1" ] && [ -x "$1" ] && [ "$(sha256 "$1")" = "$want" ]; }
# cut_run <folder>: an earlier run made herdr-core there and ended before the link.
cut_run() { [ ! -L "$1/herdr-core" ] && is_wanted "$1/herdr-core"; }
if [ -n "${HC_TERMINAL_ID+x}${HC_SOCKET+x}" ]; then found='this shell belongs to an hc already (HC_TERMINAL_ID or HC_SOCKET is set)'
elif found=$(command -v hc); then found="$found is there already"
elif no_dead_link "$bin/hc"; is_there "$bin/hc"; then found="$bin/hc is there already"
elif cut_run "$bin"; then found=''
elif found=$(command -v herdr-core); then found="$found is there already"
elif no_dead_link "$bin/herdr-core"; is_there "$bin/herdr-core"; then found="$bin/herdr-core is there already"
else found=''; fi
if [ -n "$found" ]; then
    say "$found. Nothing was changed"
    exit 0
fi
[ -n "$want" ] || die "this build has no hc for this system ($(uname -sm)). Nothing was changed"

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
    # Without -f, ln refuses a name that is there, and with -T it makes nothing inside a folder of that name.
    ln -T "$new" herdr-core || die "cannot make $bin/herdr-core. Nothing was installed"
fi
ln -sT herdr-core hc || die "cannot make the link $bin/hc. The program is in $bin/herdr-core"
# By the full path, which is what the person starts.
is_wanted "$bin/hc" && is_wanted "$bin/herdr-core" || die "$bin/hc or $bin/herdr-core is not the program of this build: something changed them during this run. Look at both before you start hc"

case ":$PATH:" in *":$bin:"*) start=hc ;; *) start="'$bin/hc'" ;; esac
say "hc $version is in $bin. Start it now, and again after each start of this computer:"
echo "  $start server start"
[ "$start" = hc ] || say "$bin is not on your PATH. Put it there and start Pi Roam again from a new shell, because the plugins call hc by its name"
