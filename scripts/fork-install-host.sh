#!/bin/sh
# The part of scripts/fork-install.sh that runs on the host that gets the build.
# See docs/branches.md, "Build and install". It needs no Node, no jq and no Git.
#
# Usage:
#   sh fork-install-host.sh check <edition> <replace 0|1> <home>
#       refuse an install over the other edition; print "<system> <machine>
#       <channel folder of this edition>" and make that folder. The copy
#       deletes what is not of the build there, so a link and foreign files are refused.
#       It takes ".lock" in that folder, which fork-build.sh takes too: a build there
#       refuses the copy, and no build starts until "free".
#   sh fork-install-host.sh free <edition> <replace 0|1> <home>
#       remove the ".lock" that "check" took. Only for the caller whose "check" succeeded.
#   sh fork-install-host.sh install <edition> <replace 0|1> <home> <channel folder> [own-shell]
#       own-shell: a person runs this on their computer, not over SSH. Then it installs hc too, when there is none.
# <home> is "-" for the home folder of the user, a full path, or a path below it.
#
# <home>/.local/share/tenant-pi-roam/ holds "edition" (the edition of this home
# folder) and "plugins/": a folder for each build, and the links "current" and
# "previous". A folder of a build never changes. A Pi stores the real path of a
# plugin and reads it in place, so a move of "current" changes no Pi.
# ".lock" is there while an install runs. "installing" names the edition of an
# install that began to change Pi Roam and did not end.
set -eu
# clean: prints standard input without control characters but line breaks and tabs. The second form is U+0080 to U+009F.
clean() { LC_ALL=C awk '{ gsub(/[\001-\010\013-\037\177]|\302[\200-\237]/, ""); print }'; }
die() { printf 'fork-install: %s\n' "$*" | clean >&2; exit 1; }
action=$1 edition=$2 replace=$3 home=$4
case $edition in full) suffix='' ;; core) suffix=-core ;; *) die 'the edition must be full or core' ;; esac

# What this install makes is for this user only to change. "follow" asks for that at the next install.
umask go-w
# Links above the install folder. A person can keep the home folder, ~/.local or the data of Pi on another disk behind a
# link, so a link there is no fault. It is one when another user could lead this install to another place. So with a link
# on the way each folder of it counts, those that hold a link and those of the target. Without a link nothing is looked at.
# "home_link" is a link on the way to --home: it counts for each path below that folder.
me=$(id -u) linked='' home_link=''
# entry <path>: "<mode> <user>" of the path itself, not of the target of a link.
entry() { LC_ALL=C ls -ldn "$1" | awk 'NR == 1 { print $1, $3 }'; }
top=$(entry /)
# trusted <entry>: it belongs to this user or to root, who has "/".
trusted() { case ${1#* } in "$me" | 0 | "${top#* }") ;; *) return 1 ;; esac; }
# only_mine <path>: it is trusted, and no group and nobody else can write there.
only_mine() {
    found=$(entry "$1")
    trusted "$found" || return 1
    case $found in l*) ;; ?????w* | ????????w*) return 1 ;; esac
}
# In a folder with the sticky bit, as /tmp, only its owner can change the next folder on the way, when there is one.
sticky() {
    found=$(entry "$1")
    trusted "$found" || return 1
    case $found in ?????????[tT]*) [ "$1" != "$real" ] ;; *) return 1 ;; esac
}
# follow <path>: sets "real", the path without a link. The end of it can be missing. A link to nothing is refused: the
# disk can be off, and a folder in its place would hide the install when it is back.
line='
'
follow() {
    real='' rest=$1 links='' hops=0 seen=/
    while [ -n "$rest" ]; do
        part=${rest%%/*}
        case $rest in */*) rest=${rest#*/} ;; *) rest='' ;; esac
        case $part in
            '' | .) continue ;;
            ..) real=${real%/*}; continue ;;
        esac
        next=$real/$part
        if [ -L "$next" ]; then
            links=$next hops=$((hops + 1))
            [ "$hops" -le 40 ] && [ -d "$next/" ] ||
                die "$next is a link to $(readlink "$next"), and no folder is there. Is its disk connected? Nothing was changed"
            only_mine "$next" || foreign_link "$1" "$next"
            to=$(readlink "$next" && echo .)
            to=${to%??}
            case $to in /*) real='' ;; esac
            rest=$to/$rest
        else
            [ ! -e "$next" ] || [ -d "$next" ] || die "$next is not a folder. Nothing was changed"
            real=$next
            # A line for each. A folder with a line break in its name is refused below.
            [ ! -d "$next" ] || seen=$seen$line$next
        fi
    done
    [ -n "$links$home_link" ] || return 0
    [ -z "$links" ] || linked="$linked  $1 is $real
"
    # From here on "real" is the last folder that is there.
    path=$real real=${seen##*"$line"}
    while IFS= read -r folder; do
        [ -d "$folder" ] || foreign_link "$1" "$folder"
        only_mine "$folder" || sticky "$folder" || foreign_link "$1" "$folder"
    done <<SEEN
$seen
SEEN
    real=$path
}
foreign_link() {
    die "$1 goes through a link, and a group or another user can change $2 on that way. Nothing was changed. Make the folder yours and take the write right of others away (chmod go-w), or put a folder of your own in the place of the link"
}

user_home=$HOME
channel=$user_home/.cache/tenant-pi-roam/channel$suffix
if [ "$action" = free ]; then
    rmdir "$channel/.lock"
    exit 0
fi
if [ "$home" != - ]; then
    case $home in /*) ;; *) home=$HOME/$home ;; esac
    follow "$home"
    HOME=${real:-/} home_link=$links
    export HOME
    # They would lead out of the other home folder.
    unset XDG_DATA_HOME XDG_CONFIG_HOME XDG_STATE_HOME XDG_CACHE_HOME
fi
case $(uname -s) in
    Darwin) data="$HOME/Library/Application Support/Pi" install=$data/Install ;;
    *)
        case ${XDG_DATA_HOME:-} in /*) data=$XDG_DATA_HOME/pi ;; *) data=$HOME/.local/share/pi ;; esac
        install=$data/install ;;
esac
# From here on this script uses the real paths. The installer of upstream goes the way of the links again: it knows its
# own link in ~/.local/bin by the path. Only this user and root can change that way.
follow "$data"
data=$real install=$real/${install##*/}
follow "$HOME/.local/share/tenant-pi-roam"
own=$real
follow "$HOME/.local/bin"
command=$real/pi-roam

lock=$own/.lock
busy() { die "another install into $HOME runs on this host. Only when none runs, remove its lock there: rmdir '$lock'"; }
new='' aside='' moved=0
# After a failure the old command must be there again. A second signal must not stop this.
undo() {
    trap '' HUP INT TERM PIPE
    # Only the folder that this run made with mktemp.
    [ -z "$new" ] || rm -rf "$new"
    # The installer unpacked no pi-env: the Pi that runs needs the one that was there.
    [ -z "$aside" ] || [ -e "$at" ] || [ -L "$at" ] || { mv "$aside" "$at" && rmdir "${aside%/*}" && echo "put $at back" >&2; } || true
    [ "$moved" = 0 ] || [ -e "$command" ] || [ -L "$command" ] || mv "$command.before-fork" "$command"
    rmdir "$lock"
}
case $action in check | install) ;; *) die "unknown action: $action" ;; esac
[ ! -d "$lock" ] || busy

# An install from before the editions has no file "edition": it is the full one.
# Not through a link: this script writes these files.
check_edition() {
    for file in "$own/installing" "$own/edition" "$own/plugins"; do
        [ ! -L "$file" ] || die "$file is a link. Nothing was changed. Move it away"
    done
    has='' cut=''
    if [ -s "$own/installing" ]; then has=$(cat "$own/installing") cut=' from an install that did not end'
    elif [ -s "$own/edition" ]; then has=$(cat "$own/edition")
    elif [ -L "$install/current" ]; then has=full; fi
    if [ -n "$has" ] && [ "$has" != "$edition" ] && [ "$replace" != 1 ]; then
        die "$HOME has the edition $has$cut; add --replace-edition to put $edition in its place, or use --home"
    fi
}
check_edition

if [ "$action" = check ]; then
    [ ! -L "$channel" ] || die "$channel is a link; the copy would empty the folder that it names"
    mkdir -p "$channel"
    mkdir "$channel/.lock" 2>/dev/null ||
        die "a build or another copy writes $channel on this host. Only when none runs, remove its lock there: rmdir '$channel/.lock'"
    trap 'rmdir "$channel/.lock"' EXIT
    trap 'exit 1' HUP INT TERM PIPE
    # The names ".<name>.*" are the temporary files of an rsync that was cut. Only the core has hc/, with exactly the
    # files that fork-build.sh writes there. No path is "-".
    case $edition in core) hc=./hc ;; *) hc=- ;; esac
    foreign=$(cd "$channel" && find . \
        ! \( -type d \( -path . -o -path ./.lock -o -path ./plugins -o -path ./pi-roam -o -path ./pi-roam/stable \
            -o -path ./pi-roam/stable/files -o -path "$hc" \) \) \
        ! \( ! -type d \( -path ./install.sh -o -path ./install.sh.new -o -path './.install.sh.*' \
            -o -path ./install.upstream.sh -o -path ./install.upstream.sh.new -o -path './.install.upstream.sh.*' \
            -o -path ./fork-install-host.sh -o -path './.fork-install-host.sh.*' \
            -o -path ./plugins/list -o -path ./plugins/list.new -o -path './plugins/.list.*' \
            -o -path './plugins/plugins-*.tar.gz' -o -path './plugins/.plugins-*.tar.gz.*' \
            -o -path ./pi-roam/stable/manifest.json -o -path './pi-roam/stable/.manifest.json.*' \
            -o -path './pi-roam/stable/files/*' \) \) \
        ! \( -type f \( -path "$hc/install.sh" -o -path "$hc/.install.sh.??????" \
            -o -path "$hc/hc-linux-x64" -o -path "$hc/.hc-linux-x64.??????" \
            -o -path "$hc/hc-darwin-arm64" -o -path "$hc/.hc-darwin-arm64.??????" \
            -o -path "$hc/LICENSE" -o -path "$hc/.LICENSE.??????" \
            -o -path "$hc/THIRD-PARTY-NOTICES" -o -path "$hc/.THIRD-PARTY-NOTICES.??????" \) \))
    [ -z "$foreign" ] || die "$channel/$(printf '%s\n' "$foreign" | sed -n '1s,^\./,,p') is not of a build, and the copy would delete it"
    echo "$(uname -sm) $channel"
    # The caller has the answer: from here on the lock is its own.
    trap - EXIT
    exit 0
fi
channel=$5
list=$channel/plugins/list
value() { sed -n "s/^$1 //p" "$list"; }
[ "$(value edition)" = "$edition" ] || die "$channel holds no whole build of the edition $edition"
build=$(value build)
case $build in '' | *[!0-9]*) die 'the list of the plugins names no build' ;; esac
archive=$(value archive) want=${archive#* } archive=${archive%% *}
case $archive in */* | '') die 'the list of the plugins names no archive' ;; esac
plugins=$(value plugin)
[ -n "$plugins" ] || die 'the list of the plugins names no plugin'
# The rule of fork-build.sh. Not from "$plugins": it has no empty name at its end any more.
if value plugin | LC_ALL=C grep -qv '^[a-z0-9][a-z0-9-]*$'; then die 'the list of the plugins has an odd name of a plugin'; fi
# The list names the SHA-256 of the program pi-env for each system of the manifest, one time, and its version.
manifest=$channel/pi-roam/stable/manifest.json
env_version=$(value pi-env)
case $env_version in '' | .* | *[!0-9A-Za-z.+-]*) die "$list names no version of pi-env; build it again" ;; esac
[ "$env_version" = "$(sed -n 's/^[[:space:]]*"piEnv": *"\([^"]*\)",\{0,1\}[[:space:]]*$/\1/p' "$manifest")" ] ||
    die "$list and the manifest name two versions of pi-env; build it again"
systems=$(sed -n '/^[[:space:]]*"piEnv": *{[[:space:]]*$/,/^[[:space:]]*}/s/^[[:space:]]*"\([a-z0-9-]*\)": *{ *"file".*/\1/p' "$manifest" | LC_ALL=C sort)
[ -n "$systems" ] && [ "$(value daemon | LC_ALL=C sort | sed -n 's/^\([a-z0-9-]*\) [0-9a-f]\{64\}$/\1/p')" = "$systems" ] &&
    [ "$(value daemon | wc -l)" -eq "$(printf '%s\n' "$systems" | wc -l)" ] ||
    die "$list has not one SHA-256 of pi-env for each system of the manifest; build it again"
at=$install/pi-env/$env_version
grep -q "^[[:space:]]*\"build\": \"$build\"" "$manifest" ||
    die "$channel mixes two builds: its Pi Roam is not of build $build, as its plugins are; build it again"

sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
[ -f "$channel/plugins/$archive" ] && [ "$(sha256 "$channel/plugins/$archive")" = "$want" ] || die "$archive is not what its list says"
names=$(tar -tzf "$channel/plugins/$archive") || die "$archive is damaged; build it again"
names=$(printf '%s\n' "$names" | sed 's,^[^/]*/,,')
for plugin in $plugins; do
    printf '%s\n' "$names" | grep -qxF "$plugin/plugin.json" || die "$archive has no plugin $plugin"
done

# The inventory of the install folder, before anything there changes. This script and the installer of upstream follow,
# replace and delete paths there, and Pi Roam reads its programs through links. So each link must be one of these, in
# exactly this form, as each install has them: "<path> -> <target>".
package=node_modules/@earendil-works/pi-env
word='[0-9A-Za-z][0-9A-Za-z.+_-]*'
known="(current|previous)(\\.new\\.[0-9]+)? -> (pi-roam|p4)/[0-9]+|(pi-roam|p4)/[0-9]+/(\
node -> \\.\\./\\.\\./node/$word|\
pi-env -> \\.\\./\\.\\./pi-env/$word|\
bin/pi-roam -> p4|\
$package/bin -> \\.\\./\\.\\./\\.\\./pi-env(/daemon)?|\
node_modules/@esbuild/$word/bin/esbuild -> \\.\\./\\.\\./\\.\\./\\.\\./node/bin/esbuild|\
node_modules/\\.bin/$word -> \\.\\./(@?$word/)*$word)"
# odd_paths: runs in the install folder and prints each path that no install has. Nothing reads two kinds of folders:
# .staging-*, which a cut install left and the installer of upstream deletes, and pi-env/.aside-*, which this script made.
odd_paths() {
    find . \( -path './.staging-*' -o -path './pi-env/.aside-*' \) -prune -o -name "*$line*" -print || return 1
    links=$(find . \( -path './.staging-*' -o -path './pi-env/.aside-*' \) -prune -o -type l -exec sh -c \
        'for link; do printf "%s -> %s\n" "${link#./}" "$(readlink "$link")"; done' sh '{}' +) || return 1
    printf '%s\n' "$links" | sed '/^$/d' | LC_ALL=C grep -vE "^($known)\$" || true
    # A target with a line break at its end looks right, but leads to nothing.
    printf '%s\n' "$links" | while IFS= read -r link; do
        path=${link%% -> *} to=${link#* -> }
        case $path in */*) to=${path%/*}/$to ;; esac
        [ -e "$path" ] || [ ! -e "$to" ] || echo "$link"
    done
    for path in current previous; do [ -L "$path" ] || [ ! -e "$path" ] || echo "$path"; done
    for roam in pi-roam/* p4/*; do
        [ -e "$roam" ] || continue
        case ${roam#*/} in *[!0-9]*) echo "$roam"; continue ;; esac
        for path in "$roam/node" "$roam/pi-env" "$roam/$package/bin"; do [ -L "$path" ] || echo "$path"; done
        # In a checkout Pi Roam takes a daemon from here first. A build has nothing there.
        [ ! -e "$roam/$package/daemon" ] || echo "$roam/$package/daemon"
        # Only the programs of the version of this install can be missing: a cut install moved them aside. The build of this
        # install has no other version. Nothing says which version an older build had.
        [ "$(readlink "$roam/pi-env")" = "../../pi-env/$env_version" ] ||
            { [ "${roam#*/}" != "$build" ] && [ -d "$roam/pi-env/" ]; } || echo "$roam/pi-env"
        [ -d "$roam/node/" ] || echo "$roam/node"
    done
}
inventory() {
    [ ! -L "$install" ] || die "$install is a link. Nothing was changed. Put a folder in its place"
    [ -d "$install" ] || return 0
    odd=$(cd "$install" && odd_paths) || die "cannot read each folder in $install"
    [ -z "$odd" ] || die "no install has this path as it is here, so nobody knows what an install would change or delete there:
  $install/$(printf '%s\n' "$odd" | sed -n 1p)
$1. Move the path away and run the install again. When it is in a folder of pi-roam/ or p4/, move that whole folder away.
But when it is the link pi-env of a build and $install/pi-env/.aside-* holds the folder that it names, a cut install moved
that folder there: move it back into $install/pi-env/ and change nothing else"
}
inventory 'Nothing was changed'

# Each check passed. Only now the first folder and the lock.
[ -z "$linked" ] || printf 'a link is on the way. This install uses the real folders:\n%s' "$linked" | clean
mkdir -p "$own"
mkdir "$lock" 2>/dev/null || busy
trap undo EXIT
# PIPE: the end of the SSH connection.
trap 'exit 1' HUP INT TERM PIPE
# Another install can have ended since the checks.
check_edition
inventory 'Nothing was changed'
[ -z "$cut" ] || echo "the last install here (edition $has) did not end; this one puts a whole build in its place"

# ours <folder>: this script made it. whole <folder>: it has each plugin of the list.
ours() { [ ! -L "$1" ] && [ -f "$1/.archive" ]; }
whole() { for plugin in $plugins; do [ -s "$1/$plugin/plugin.json" ] || return 1; done; }
# remove <folder>: only for one that is "ours" and that no Pi reads. Under another name first, so that a cut leaves no half
# build with the name of a build.
remove() {
    gone=$(mktemp -d ./.old.XXXXXX)
    mv "$1" "$gone/" && rm -rf "$gone"
}
# link_over <link> <target> <name>: the link names the old or the new target at each moment. mktemp makes a folder <name>
# for the new link, on the same disk.
link_over() {
    beside=$(mktemp -d "$3.XXXXXX")
    ln -s "$2" "$beside/link"
    # GNU mv knows -T, the mv of macOS -h. A plain mv would move into the old target.
    mv -fT "$beside/link" "$1" 2>/dev/null || mv -fh "$beside/link" "$1" 2>/dev/null ||
        { rm -f "$beside/link"; rmdir "$beside"; die "cannot move the link $1"; }
    rmdir "$beside"
}
# mark <file>: it names the edition of this install. A new file in its place, not a write into what is there.
mark() {
    fresh=$(mktemp "$own/.mark.XXXXXX")
    printf '%s\n' "$edition" >"$fresh"
    mv -f "$fresh" "$own/$1"
}

# The program pi-env (docs/branches.md, "The program pi-env"). The installer of upstream keeps a folder of it that is
# there. So this script looks at the folder of the version of this build, before and after the installer. It is right in
# one of two layouts, with the programs of the list and nothing else in it:
# - "raw", as the installer unpacks it: pi-env-<system>/pi-env. The full edition uses this one.
# - "guarded", in the core: a launcher is at that path, and the program is in daemon/pi-env-<system>/. The commands
#   install, enroll and agent contact Radius, which is not in the core, and the launcher refuses them. Each build reads
#   the programs in "daemon/": Pi Roam uploads the file itself to a computer over SSH.
# A right folder stays as it is. Each other one is moved aside as a whole, and nothing in it is deleted or changed.
# The folders of other versions are of older builds, and stay as they are.
if [ "$edition" = core ]; then layout=guarded; else layout=raw; fi
program() { case $1 in windows-*) echo pi-env.exe ;; *) echo pi-env ;; esac; }
launcher() {
    cat <<LAUNCHER
#!/bin/sh
# Made by scripts/fork-install-host.sh of tenant-pi-roam.
case \${1:-} in
    install | enroll | agent)
        echo "pi-env: this edition does not use Radius, so \"pi-env \$1\" is off. \"status\" and \"uninstall\" work." >&2
        exit 1 ;;
esac
exec '$(printf '%s' "$1" | sed "s/'/'\\\\''/g")' "\$@"
LAUNCHER
}
# paths <layout>: each path that the folder has in it.
paths() {
    {
        echo .
        [ "$1" = raw ] || echo ./daemon
        for system in $systems; do
            printf '%s\n' "./pi-env-$system" "./pi-env-$system/$(program "$system")"
            [ "$1" = raw ] || printf '%s\n' "./daemon/pi-env-$system" "./daemon/pi-env-$system/$(program "$system")"
        done
    } | LC_ALL=C sort
}
# is_right <layout>. Without a link in the folder, no read here leaves it.
is_right() {
    [ -d "$at" ] && [ ! -L "$at" ] && [ -z "$(find "$at" ! -type d ! -type f)" ] &&
        [ "$(cd "$at" && find . | LC_ALL=C sort)" = "$(paths "$1")" ] || return 1
    for system in $systems; do
        put=$at/pi-env-$system/$(program "$system") real=$at/pi-env-$system/$(program "$system")
        if [ "$1" = guarded ]; then
            real=$at/daemon/pi-env-$system/$(program "$system")
            [ -x "$put" ] && launcher "$real" | cmp -s - "$put" || return 1
        fi
        [ -x "$real" ] && [ "$(sha256 "$real")" = "$(value "daemon $system")" ] || return 1
    done
}
# move_aside: one rename to a new name. The name begins with a dot, because the installer of upstream deletes each other
# folder in pi-env/ that no build uses.
move_aside() {
    aside=$(mktemp -d "$install/pi-env/.aside-$env_version.XXXXXX")/$env_version
    mv "$at" "$aside"
}
# guard: from "raw" to "guarded". A rename, not a copy: a daemon that runs goes on.
guard() {
    for system in $systems; do
        put=$at/pi-env-$system/$(program "$system") real=$at/daemon/pi-env-$system/$(program "$system")
        mkdir -p "${real%/*}"
        file=$(mktemp "${put%/*}/.launcher.XXXXXX")
        launcher "$real" >"$file"
        chmod 755 "$file"
        mv "$put" "$real"
        mv "$file" "$put"
    done
}
# read_programs: each build, also an older one that uses the same folder, reads the programs and not the launchers. The
# inventory knows both targets.
read_programs() {
    for roam in "$install"/pi-roam/* "$install"/p4/*; do
        [ -L "$roam/$package/bin" ] || continue
        to=../../../pi-env
        [ ! -d "$roam/pi-env/daemon" ] || to=$to/daemon
        [ "$(readlink "$roam/$package/bin")" = "$to" ] || link_over "$roam/$package/bin" "$to" "$install/.staging-fork"
    done
}

# 1. The plugins, whole and checked, before anything that a Pi reads changes.
mkdir -p "$own/plugins"
cd "$own/plugins"
if [ -e "$build" ] || [ -L "$build" ]; then
    ours "$build" && [ "$(cat "$build/.archive")" = "$want" ] || die "$own/plugins/$build has other plugins of the same build number"
    if ! whole "$build"; then
        gone=$(mktemp -d ./.aside.XXXXXX)
        mv "$build" "$gone/"
        echo "the plugins of build $build here were not whole: they are in $own/plugins/${gone#./} now"
    fi
fi
if [ ! -d "$build" ]; then
    new=$(mktemp -d "$own/plugins/.new.XXXXXX")
    chmod 755 "$new"
    tar -xzf "$channel/plugins/$archive" -C "$new" --strip-components 1
    whole "$new" || die "$archive has no plugin $plugin"
    # For scripts/fork-doctor.mjs: these plugins are in Pi Roam itself.
    value built-in >"$new/.built-in"
    printf '%s\n' "$want" >"$new/.archive"
    mv "$new" "$build"
    new=''
fi

# 2. Pi Roam. A cut from here on can leave either edition, so "installing" stays until the links are right.
mark installing
# The installer refuses a pi-roam file that it did not make: move it away, and back after a failure.
if [ -f "$command" ] && [ ! -L "$command" ]; then
    [ ! -e "$command.before-fork" ] || cmp -s "$command" "$command.before-fork" || die "$command.before-fork exists and differs"
    mv "$command" "$command.before-fork"
    moved=1
    echo "moved the old command to $command.before-fork"
fi
if [ -e "$at" ] && ! is_right "$layout"; then
    move_aside
    echo "the programs pi-env of version $env_version here are not those that this install makes. The old folder is kept as"
    echo "  $aside"
fi
# This fork has only the channel "stable". The option wins over PI_ROAM_CHANNEL and over the file "channel" of the install.
PI_INSTALLER_DL_BASE="file://$channel" sh "$channel/install.sh" --yes --no-enroll --channel stable
if ! is_right "$layout"; then
    if [ "$layout" = guarded ] && is_right raw; then guard; fi
    if ! is_right "$layout"; then
        [ -e "$at" ] || die "the installer put no pi-env into $at"
        move_aside
        wrong=$aside aside=''
        die "the installer did not put the pi-env of the build into $at. Nothing runs what it put there: it is in $wrong now"
    fi
fi
aside=''
read_programs
# Each link has a known form, and "$at" is right. So the new build and each other one of this version read the programs.
inventory 'The install ended before its last step'
case $(readlink "$install/current") in
    "pi-roam/$build" | "p4/$build") [ -d "$install/current/$package/bin/" ] &&
        [ "$(readlink "$install/current/pi-env")" = "../../pi-env/$env_version" ] ;;
    *) false ;;
esac || die "$install/current does not lead to a whole build $build"
mark edition

# 3. The links, then the plugins of older builds, but none that a Pi of this home folder still reads.
before=$(readlink current || true)
if [ "$before" != "$build" ]; then
    [ -z "$before" ] || link_over previous "$before" ./.link
    link_over current "$build" ./.link
fi
rm -f "$own/installing"
previous=$(readlink previous || true)
# The link of an installed folder: <data>/pis/<name>/plugin-sources/dir-<...> -> <real path of the plugin>.
real=$(pwd -P)
used=
for link in "$data"/pis/*/plugin-sources/dir-*; do
    [ -L "$link" ] || continue
    target=$(readlink "$link")
    # The real path, as "real" is: a Pi keeps the old path when its home folder moves behind a link.
    target=$(cd "$target" 2>/dev/null && pwd -P) || continue
    case $target in "$real"/*) ;; *) continue ;; esac
    pi=${link#"$data/pis/"} target=${target#"$real/"}
    used="$used${pi%%/*} $target
"
done
for other in [0-9]*; do
    case $other in "$build" | "$previous" | *[!0-9]*) continue ;; esac
    ours "$other" || continue
    case "$used" in
        *" $other/"*) echo "kept the plugins of build $other: a Pi still uses them" ;;
        *) remove "$other" ;;
    esac
done

# 4. hc, which holds the terminals. In the shell of the person install it, when they have none. Else only print the
# command: a shell over SSH does not know each folder of their PATH, and a second hc could hide the one that they have.
if [ "$edition" = core ] && [ -f "$channel/hc/install.sh" ]; then
    echo
    if [ "$home" = - ]; then
        # The rule of hc/install.sh. This script runs on the computer that gets the install, also over SSH.
        case $(uname -sm) in 'Linux x86_64') system=linux-x64 ;; 'Darwin arm64') system=darwin-arm64 ;; *) system=none ;; esac
        if awk -v name="$system" '$1 == "hc-program" && $2 == name { found = 1 } END { exit !found }' "$channel/plugins/list"; then
            if [ "${6:-}" = own-shell ]; then
                # Pi Roam is installed, so a failure here does not end this script.
                sh "$channel/hc/install.sh" || {
                    echo "Warning: hc, the program that holds the terminals, was not installed. Pi Roam was. To try hc again:"
                    echo "  sh '$channel/hc/install.sh'"
                }
            else
                echo "The plugins hc-* need hc, the program that holds the terminals. An install over SSH brings none, because it cannot"
                echo "see each hc that you have. When you have none, run this in a shell of your own on this computer:"
                echo "  sh '$channel/hc/install.sh'"
            fi
        else
            echo "The plugins hc-* need hc, the program that holds the terminals. This build has none for this system ($(uname -sm))."
            echo "When you have no hc, get it from [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core)."
        fi
    else
        echo "The plugins hc-* need hc, the program that holds the terminals: it belongs to the account, not to this home folder."
    fi
fi

# 5. The command "pi" of the core: a link to the Pi in the build, beside pi-roam. No other "pi" is changed or hidden: this
# writes only where none is, and scripts/terminal-pi.sh starts another one on PATH, which this shell can miss over SSH.
own_pi=$install/current/node_modules/@earendil-works/pi-coding-agent/pi
pi=${command%/*}/pi
if [ -L "$pi" ] && [ "$(readlink "$pi")" = "$own_pi" ]; then
    # The full edition has no Pi for the terminal.
    [ -e "$pi" ] || rm "$pi"
elif [ -x "$own_pi" ] && [ ! -e "$pi" ] && [ ! -L "$pi" ] && ! command -v pi >/dev/null 2>&1; then
    ln -s "$own_pi" "$pi"
    echo
    echo "Pi for the terminal is the command pi: $pi"
fi

# 6. The commands for the plugins. Each path is the real one: the Pi stores it, and "plugin remove" needs it.
built_in=" $(value built-in | tr '\n' ' ')"
echo
if [ "$built_in" != ' ' ]; then
    echo "These plugins are part of Pi Roam and need no install. The Plugins page switches each one on or off:$built_in" | sed 's/ $//'
    echo "The others are for you to choose. They are in $real/$build. The commands for a Pi that runs."
else
    echo "The plugins of build $build ($edition) are in $real/$build. This script put none into a Pi. The commands for a Pi that runs."
fi
echo "Without --pi they are for the Pi \"default\". --pi <name> takes another Pi:"
if [ "$home" = - ]; then
    roam='pi-roam'
else
    roam=roam
    echo "  # The other home folder. Before the first start, give its Pi a port of its own, for example { \"port\": 8860 }, in"
    echo "  # $HOME/.config/pi/server/default/pi.json: \"--port\" is for one start only, and a restart takes 8799."
    echo "  roam() { env -u XDG_DATA_HOME -u XDG_CONFIG_HOME -u XDG_STATE_HOME -u XDG_CACHE_HOME -u XDG_RUNTIME_DIR HOME='$HOME' '$command' \"\$@\"; }"
fi
# A Pi takes no plugin while another folder claims its name, and "remove" keeps the data of the plugin.
printf '%s' "$used" | while read -r pi path; do
    [ "${path%%/*}" != "$build" ] || continue
    # An older copy of a built-in plugin does nothing now, and the build before needs it.
    case $built_in in *" ${path#*/} "*) continue ;; esac
    echo "  $roam plugin remove '$real/$path' --pi $pi"
    [ ! -d "$build/${path#*/}" ] || echo "  $roam plugin install '$real/$build/${path#*/}' --yes --pi $pi"
done
# The plugins of hc belong together: one command for all of them that no Pi has.
hc_plugins='' others=''
for plugin in $plugins; do
    case "$used" in
        *"/$plugin
"*) continue ;;
    esac
    case $plugin in hc-*) hc_plugins="$hc_plugins $plugin" ;; *) others="$others $plugin" ;; esac
done
# Without this line a person who updates takes these for a part of the update.
[ -z "$hc_plugins$others" ] || echo "  # Not in a Pi yet. Install only what you want:"
[ -z "$hc_plugins" ] || echo "  for p in$hc_plugins; do $roam plugin install '$real/$build/'\"\$p\" --yes; done"
for plugin in $others; do echo "  $roam plugin install '$real/$build/$plugin' --yes"; done

# 7. An old enrollment with Radius keeps its agent connected (docs/branches.md, "Radius"). Only print how to end it.
# The folders are those of pi-env (packages/env/docs/agent.md, "Files"); it reads no XDG variable. The file is not read.
case $(uname -s) in Darwin) env="$HOME/Library/Application Support/Pi/env" ;; *) env=$HOME/.local/share/pi/env ;; esac
for folder in "$env" "$HOME/.pi/env"; do
    [ -e "$folder/agent.json" ] || continue
    agent=$folder/bin/pi-env
    if [ ! -x "$agent" ]; then
        case $(uname -m) in x86_64 | amd64) cpu=x64 ;; *) cpu=arm64 ;; esac
        agent=$install/current/pi-env/pi-env-$(uname -s | tr '[:upper:]' '[:lower:]')-$cpu/pi-env
    fi
    agent="'$agent'"
    [ "$home" = - ] || agent="HOME='$HOME' $agent"
    echo
    echo "Warning: this computer was added to Radius ($folder/agent.json). Its agent can still be connected, and Pi cannot"
    echo "switch it off. This script stopped and removed nothing. Look at it, then remove it:"
    echo "  $agent status"
    echo "  $agent uninstall"
    echo "  $agent uninstall --force  # only when Radius does not answer: the computer then stays in the list at Radius"
    break
done
