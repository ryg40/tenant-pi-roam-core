#!/bin/sh
# Install the build of scripts/fork-build.sh on this computer or over SSH.
# See docs/branches.md, "Build and install".
#
# Usage: sh scripts/fork-install.sh [<option>...] local | <ssh host> ...
#   --edition full|core  the edition (full, and core in a checkout of a core release)
#   --channel <folder>   the build (default: the folder of fork-build.sh for the edition)
#   --home <folder>      install into this home folder of the host, for a test: a
#                        full path, or a path below the home folder of the user
#   --replace-edition    put this edition in the place of the other one. One home
#                        folder holds one edition.
#
# It copies the channel folder to the host and runs the upstream installer
# there with that folder as its download address. The installer checks the size
# and the SHA-256 of each file. It keeps the build before this one
# ("previous"), leaves the data of each Pi alone, enrolls nothing with Radius
# and restarts no running Pi: run "pi-roam restart" yourself.
# The plugins of the edition go to ~/.local/share/tenant-pi-roam/plugins/<build>/.
# It installs none of them in a Pi: it prints the commands for that. The plugins of
# scripts/editions/core-in.txt are in the Pi Roam of the core itself and need none.
# The core brings hc, which holds the terminals. "local" installs it for an account that has none. Over SSH and with
# --home it installs none: it prints what to do.
set -eu
# clean: prints standard input without control characters but line breaks and tabs. The second form is U+0080 to U+009F.
clean() { LC_ALL=C awk '{ gsub(/[\001-\010\013-\037\177]|\302[\200-\237]/, ""); print }'; }
die() { printf 'fork-install: %s\n' "$*" | clean >&2; exit 1; }
edition=full
[ ! -f "$(dirname "$0")/editions/edition" ] || edition=core
channel='' home=- replace=0
while [ $# -gt 0 ]; do
    case $1 in
        --edition | --channel | --home)
            [ $# -ge 2 ] && [ -n "$2" ] || die "$1 needs a value"
            case $1 in --edition) edition=$2 ;; --channel) channel=$2 ;; --home) home=$2 ;; esac
            shift 2 ;;
        --replace-edition) replace=1; shift ;;
        -*) die "unknown option: $1" ;;
        *) break ;;
    esac
done
case $edition in full) suffix='' ;; core) suffix=-core ;; *) die 'the edition must be full or core' ;; esac
case $home in - | [!-]*) ;; *) die "invalid home folder: $home" ;; esac
case $home in *[!A-Za-z0-9._/-]*) die "invalid home folder: $home" ;; esac
[ $# -ge 1 ] || die 'name "local" or an SSH host'
for host; do
    case $host in -*) die "$host after a host: give the options first. Nothing was installed" ;; esac
done
channel=${channel:-${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel$suffix}
[ -s "$channel/pi-roam/stable/manifest.json" ] || die "no build in $channel; run scripts/fork-build.sh --edition $edition"
grep -qx "edition $edition" "$channel/plugins/list" 2>/dev/null ||
    die "$channel holds no whole build of the edition $edition; run scripts/fork-build.sh --edition $edition"
[ ! -d "$channel/.lock" ] || die "a build, or a copy from another computer, writes $channel. Only when none runs, remove its lock: rmdir '$channel/.lock'"
channel=$(cd "$channel" && pwd -P)
part=$(dirname "$0")/fork-install-host.sh
installer=$channel/install.sh
# The installer of upstream, only by the hash in the tree. The copy in the channel folder serves the next install, also
# without a network.
upstream=$channel/install.upstream.sh
want=$(awk '$1 == "installer" { print $2 }' "$(dirname "$0")/upstream-build")
fits() { [ "$({ if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi; } | cut -d' ' -f1)" = "$want" ]; }
if [ ! -f "$upstream" ] || ! fits "$upstream"; then
    curl -fsS --max-time 60 https://pi.dev/roam/install.sh -o "$upstream.new"
    if ! fits "$upstream.new"; then
        rm -f "$upstream.new"
        die 'the installer at pi.dev is not the one of scripts/upstream-build, which this version was tested with. Nothing was installed. Take a newer release of this fork, or see scripts/pin-upstream-build.sh'
    fi
    mv -f "$upstream.new" "$upstream"
fi
sh -n "$upstream" || die 'the installer is not a valid shell script'
grep -q PI_INSTALLER_DL_BASE "$upstream" || die 'the installer has no PI_INSTALLER_DL_BASE; read its changes first'
# The installer prints this command for the next upgrade. Its own one puts the upstream build in the place of the fork.
[ "$(grep -c '^INSTALL_COMMAND=' "$upstream")" = 1 ] ||
    die 'the installer has no single line INSTALL_COMMAND=, its advice for an upgrade; read its changes first'
# This function keeps a newer build that came from another channel, and the installer then ends without an error. This
# fork has one channel, and its install always replaces the build that is there: the function answers no at once.
[ "$(grep -cxF 'server_stays() {' "$upstream")" = 1 ] ||
    die 'the installer has no single line "server_stays() {", its rule to keep a newer build; read its changes first'
at=''
[ "$home" = - ] || at=" --home $home"
awk -v command="sh scripts/fork-build.sh --edition $edition && sh scripts/fork-install.sh --edition $edition$at HOST  # in a checkout of this fork; HOST is local or an SSH host" -v quote="'" '
    /^INSTALL_COMMAND=/ { $0 = "INSTALL_COMMAND=" quote command quote }
    { print }
    $0 == "server_stays() {" { print "  return 1" }' "$upstream" >"$installer"
cp "$part" "$channel/fork-install-host.sh"

# The channel folder of an SSH host stays locked from the check to the end of the install there.
locked='' stop=''
# Runs a command for at most two minutes, then ends it with each process below it, such as a stuck helper of
# ssh_config. First ALRM: ssh turns the echo of the terminal on again before it dies of it. A second later KILL,
# because a program can ignore ALRM, as each Go program does. The result is 124 when a signal ended the command.
# In perl, because macOS has no "timeout".
# shellcheck disable=SC2016 # the variables are those of perl
limit='
    defined(my $command = fork) or die "fork: $!\n";
    $command or exec @ARGV or die "$ARGV[0]: $!\n";
    $SIG{ALRM} = sub {
        local $?;
        my %below;
        for (`ps -A -o ppid= -o pid=`) { my ($parent, $pid) = split; push @{$below{$parent}}, $pid }
        my @all = $command;
        for (my $i = 0; $i < @all; $i++) { push @all, @{$below{$all[$i]} || []} }
        warn "fork-install: $ARGV[0] did not end in two minutes\n";
        kill ALRM => @all;
        sleep 1;
        kill KILL => @all;
    };
    alarm 120;
    waitpid $command, 0;
    exit($? & 127 ? 124 : $? >> 8);'
# lock_step <host> check|free, only in a subshell: it ignores the signals. Ctrl-C reaches ssh too, and after a
# cut nobody knows whether the host has the lock.
lock_step() {
    trap '' HUP INT TERM PIPE
    # Because of the trap only ssh itself or the limit can end a wait for a host that hangs. The options let ssh
    # end most of them earlier, and also a wait for a password after Ctrl-C.
    # shellcheck disable=SC2029 # the values have no character that a shell reads
    perl -e "$limit" ssh -o ConnectTimeout=10 -o ServerAliveInterval=5 -o NumberOfPasswordPrompts=1 "$1" \
        "sh -s -- $2 $edition $replace $home" <"$part"
}
lock_unknown() {
    echo "fork-install: $1: the lock .lock in its channel folder can still be there; the next install names the command that removes it" >&2
}
free() {
    [ -n "$locked" ] || return 0
    (lock_step "$locked" free) || lock_unknown "$locked"
    locked=''
}
# A second signal must not stop this.
trap 'trap "" HUP INT TERM PIPE; free' EXIT
stop_now() { trap 'exit 1' HUP INT TERM PIPE; [ -z "$stop" ] || exit 1; }
# While a lock is taken or freed, "locked" is not right yet: a signal waits for the next stop_now.
stop_later() { trap 'stop=1' HUP INT TERM PIPE; }
stop_now

for host; do
    echo "== $host"
    if [ "$host" = local ]; then
        sh "$part" install "$edition" "$replace" "$home" "$channel" own-shell
        continue
    fi
    case $host in -* | *[!A-Za-z0-9._@-]*) die "invalid host name: $host" ;; esac
    stop_later
    answer=$(lock_step "$host" check) || {
        [ $? != 124 ] || lock_unknown "$host"
        die "$host: not installed"
    }
    locked=$host
    stop_now
    # shellcheck disable=SC2086 # split the three words
    set -- $answer
    [ $# -eq 3 ] || die "$host: odd answer to uname and pwd (a home folder with a blank is not supported)"
    # A Mac can go to sleep during the copy and the install.
    case "$1 $2" in
        'Darwin arm64') system=darwin-arm64 awake='caffeinate -i ' ;;
        'Darwin x86_64') system=darwin-x64 awake='caffeinate -i ' ;;
        'Linux x86_64') system=linux-x64 awake= ;;
        'Linux aarch64') system=linux-arm64 awake= ;;
        *) die "$host: no build for $1 $2" ;;
    esac
    # Only the Node of this system; every daemon, because a Pi puts them on its SSH hosts.
    rsync -a --delete --rsync-path "${awake}rsync" --exclude /.lock --include "node-*-$system*" --exclude 'node-*' "$channel/" "$host:$3/"
    # shellcheck disable=SC2029 # $3 is the folder that the host named
    ssh "$host" "${awake}sh '$3/fork-install-host.sh' install $edition $replace $home '$3'"
    stop_later
    free
    stop_now
done
