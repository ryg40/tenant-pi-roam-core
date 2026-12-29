#!/bin/sh
# Give Pi Roam a window of its own on the desktop of this computer. See docs/branches.md, "A window on the desktop".
#
# Usage: sh scripts/desktop-install.sh linux <server address> [<browser> [<option>...]]
#        sh scripts/desktop-install.sh mac [--edition full|core] [--to <folder>]
#   linux  Makes a menu entry that opens the server, for example https://pi.example.com, in a window of a browser of the
#          Chromium family. Without <browser>: the first of helium, brave-browser, google-chrome and chromium. Give the
#          options with which you always start that browser: the window can be the first one of it.
#          It needs no checkout: ssh <host> sh -s -- linux <server address> <scripts/desktop-install.sh
#   mac    Builds the app from the commit HEAD of this checkout and puts it into /Applications. It shows the Pis of this
#          Mac only (a running Pi of upstream can list others), and has no updater. Needs Xcode, write access to
#          /Applications and what scripts/fork-build.sh needs.
#          --edition full  "Pi Roam Dev.app" with the full edition (default).
#          --edition core  "Pi Roam Core.app" with the core edition. It has Pis and folders of its own, so both apps can
#                          stand and run side by side. It also puts hc, which holds the terminals, into ~/.local/bin
#                          when this account has none, and the same for the command pi. In a checkout of a core release
#                          this is the default, and full is refused.
#          --to <folder>   Another folder than /Applications, which must exist.
#
# It starts no window and changes no data of a Pi. A file or app that it replaces stays beside the new one, with the
# time in its name. It replaces no link.
set -eu
die() { printf 'desktop-install: %s\n' "$*" >&2; exit 1; }
# Not from $0: under "sh -s" that is the shell.
usage() {
    cat >&2 <<'USAGE'
Usage: sh scripts/desktop-install.sh linux <server address> [<browser> [<option>...]]
       sh scripts/desktop-install.sh mac [--edition full|core] [--to <folder>]
USAGE
    exit 2
}
now=$(date +%Y%m%d-%H%M%S)
newline='
'

# What the end removes, also after a failure or a signal; and the app to put back when no app stands at its place.
staged='' work='' target='' before=''
finish() {
    trap '' HUP INT TERM
    if [ -n "$before" ] && [ -d "$before" ] && [ ! -e "$target" ] && [ ! -L "$target" ]; then
        if mv "$before" "$target"; then echo "the app before is back: $target" >&2; else echo "the app before: $before" >&2; fi
    fi
    if [ -n "$staged" ]; then rm -rf "$staged"; fi
    if [ -n "$work" ]; then rm -rf "$work"; fi
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

# replaceable <f|d> <path>: refuses a link, another type than a file (f) or folder (d), and a taken backup name.
replaceable() {
    [ ! -L "$2" ] || die "$2 is a link"
    if [ -e "$2" ]; then
        case $1 in f) [ -f "$2" ] ;; d) [ -d "$2" ] ;; esac || die "$2 is not of the expected type"
    fi
    if [ -e "$2.$now" ] || [ -L "$2.$now" ]; then die "$2.$now exists already; run this again"; fi
}

# put <file>: standard input becomes the file. The old one stays as <file>.<time> when it is different.
put() {
    mkdir -p "${1%/*}"
    staged=$(mktemp "$1.XXXXXX")
    cat >"$staged"
    chmod 644 "$staged"
    replaceable f "$1"
    if [ -e "$1" ] && ! cmp -s "$1" "$staged"; then
        cp -p "$1" "$1.$now"
        echo "the file before: $1.$now"
    fi
    mv -f "$staged" "$1"
    staged=''
    echo "$1"
}

linux() {
    [ $# -ge 1 ] || usage
    # The ranges below mean ASCII.
    export LC_ALL=C
    address=${1%/}
    shift
    # Only an origin: the browser makes the class of the window from the host. It is one line (see the end), so grep
    # checks all of it.
    printf '%s\n' "$address" | grep -Eqx 'https?://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]+)?' ||
        die 'the server address must be like https://pi.example.com, in small letters and without a path'
    if [ $# -eq 0 ]; then
        for browser in helium brave-browser google-chrome chromium; do
            if command -v "$browser" >/dev/null 2>&1; then set -- "$browser"; break; fi
        done
        [ $# -gt 0 ] || die 'no browser of the Chromium family on PATH; name one after the address'
    fi
    command -v "$1" >/dev/null 2>&1 || die "$1 is not on PATH"
    # The line Exec= has quoting rules of its own, so take only what needs none.
    for word; do
        case $word in '' | *[!A-Za-z0-9._/:=@+,-]*) die "a part of the browser command has a character that is not allowed: $word" ;; esac
    done
    host=${address#*://}
    host=${host%%:*}
    case ${1##*/} in brave*) prefix=brave ;; *) prefix=chrome ;; esac
    # The class that Chromium gives the window of --app, in the profile "Default". A desktop finds the entry by the name
    # of its file, or by StartupWMClass.
    class=${prefix}-${host}__-Default
    data=${XDG_DATA_HOME:-$HOME/.local/share}
    # It goes into the line Icon=, where a backslash is an escape.
    case $data in
        *"$newline"* | *\\*) die 'the data folder has a line break or a backslash in its path' ;;
        /*) ;;
        *) die "the data folder is not an absolute path: $data" ;;
    esac
    icon=$data/icons/hicolor/scalable/apps/$class.svg
    entry=$data/applications/$class.desktop
    replaceable f "$icon"
    replaceable f "$entry"
    # apps/roam-mac/App/AppIcon.icon/Assets/pi-logo.svg, with a margin.
    put "$icon" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="560" viewBox="-70 -70 700 700"><path fill="#f1be58" d="M560 560H420V280H560V560Z"/><path fill="#f08f88" d="M420 0V280H280V140H0V0H420Z"/><path fill="#4d9abf" d="M140 560H0V140H140V280H280V420H140V560Z"/></svg>
SVG
    put "$entry" <<ENTRY
[Desktop Entry]
Type=Application
Version=1.0
Name=Pi Roam
Comment=Pi Roam at $host
Exec=$* --app=$address/
Icon=$icon
Terminal=false
StartupNotify=true
StartupWMClass=$class
Categories=Development;
ENTRY
    if command -v desktop-file-validate >/dev/null 2>&1; then desktop-file-validate "$entry"; fi
    if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$data/applications"; fi
    echo "desktop-install: \"Pi Roam\" is in the menu. To remove it, delete these two files"
}

# running <app>: whether a program of the app runs. The path is compared as it is, never as a pattern.
running() {
    programs=$(ps -axww -o command=) || die 'cannot list the programs that run'
    case $newline$programs in *"$newline$1/"*) return 0 ;; esac
    return 1
}

mac() {
    edition='' folder=/Applications
    while [ $# -gt 0 ]; do
        [ $# -ge 2 ] || usage
        case $1 in --edition) edition=$2 ;; --to) folder=$2 ;; *) usage ;; esac
        shift 2
    done
    folder=$(CDPATH='' cd -- "$folder" 2>/dev/null && pwd -P) || die 'the folder of --to does not exist'
    [ "$(uname -s)/$(uname -m)" = Darwin/arm64 ] || die 'the app builds only on a Mac with Apple silicon'
    command -v xcodebuild >/dev/null 2>&1 || die 'Xcode is required'
    cd "$(git rev-parse --show-toplevel)"
    here=full
    [ ! -f scripts/editions/edition ] || here=core
    # The variants "dev" and "core" have a name and a bundle id of their own, so they stand beside the app of upstream.
    # "core" also has its own folders and its own port.
    case ${edition:=$here} in
        full) [ "$here" = full ] || die 'this checkout is a core release: it has no full edition'
            PI_VARIANT=dev name='Pi Roam Dev.app' ;;
        core) PI_VARIANT=core name='Pi Roam Core.app' ;;
        *) die 'the edition must be full or core' ;;
    esac
    # Without a feed the app has no updater. Without a team it is signed ad hoc.
    export PI_VARIANT PI_FEED_URL='' PI_SPARKLE_PUBLIC_KEY='' DEVELOPMENT_TEAM='' CODE_SIGN_IDENTITY=''
    target="$folder/$name"
    [ -w "$folder" ] || die "this user cannot write to $folder"
    replaceable d "$target"
    if running "$target"; then die "$name runs; quit it first"; fi
    work=$(mktemp -d "${TMPDIR:-/tmp}/desktop-install.XXXXXX")
    if [ "$edition:$here" = core:full ]; then
        # The app comes from the reduced tree too: payload.sh and smoke-app.sh want one commit for the app and its Pi.
        sh scripts/promote.sh --edition core --tree "$work/tree"
        cd "$work/tree"
    fi
    built="apps/roam-mac/build/$name"
    sh scripts/fork-build.sh "$work/channel"
    apps/roam-mac/scripts/payload.sh "$work/channel/pi-roam/stable"
    apps/roam-mac/scripts/build-app.sh
    apps/roam-mac/scripts/sign-app.sh "$built"
    # It starts a Pi in a folder of its own, asks it for a page, and stops it.
    apps/roam-mac/scripts/smoke-app.sh "$built"
    staged=$(mktemp -d "$folder/.desktop-install.XXXXXX")
    ditto "$built" "$staged/$name"
    codesign --verify --deep --strict "$staged/$name"
    # The build took minutes: look again.
    if running "$target"; then die "$name runs; quit it, then run this again"; fi
    replaceable d "$target"
    if [ -e "$target" ]; then
        before=$target.$now
        mv "$target" "$before"
    fi
    mv "$staged/$name" "$target"
    if [ -n "$before" ]; then echo "the app before: $before"; fi
    # The core: hc, which holds the terminals, for an account that has none. The app is in place, so a failure ends nothing.
    if [ -f "$work/channel/hc/install.sh" ]; then
        sh "$work/channel/hc/install.sh" || echo 'desktop-install: hc was not installed, so the app has no terminals. Repair what the line above names, then run this again' >&2
    fi
    # The command "pi" of the core, as in part 5 of scripts/fork-install-host.sh. The app writes the file at its first start.
    pi=$HOME/.local/bin/pi
    if [ "$edition" = core ] && [ ! -e "$pi" ] && [ ! -L "$pi" ] && ! command -v pi >/dev/null 2>&1 &&
        mkdir -p "${pi%/*}" && ln -s "$HOME/Library/Application Support/Pi Roam Core/bin/pi" "$pi"; then
        echo "Pi for the terminal is the command pi: $pi. It works from the first start of the app"
    fi
    echo "desktop-install: $target is ready. To remove it, see docs/branches.md, \"A window on the desktop\""
}

[ $# -ge 1 ] || usage
for word; do
    case $word in *"$newline"*) die 'an argument has a line break' ;; esac
done
system=$1
shift
case $system in linux) linux "$@" ;; mac) mac "$@" ;; *) usage ;; esac
