#!/bin/sh
# Build the install files ("pieces") of this fork's Pi Roam for every platform.
# See docs/branches.md, "Build and install".
#
# Usage: sh scripts/fork-build.sh [--edition full|core] [<channel folder>]
#   --edition         full (default): the tree of HEAD. core: that tree without the
#                     paths of scripts/editions/core.txt, made and checked by
#                     scripts/promote.sh --tree.
#                     In a checkout of a core release (scripts/editions/edition) the
#                     default is core, which is the tree of HEAD there, and full is refused.
#   <channel folder>  default ${XDG_CACHE_HOME:-~/.cache}/tenant-pi-roam/channel,
#                     and channel-core beside it for the core
#
# The result has the layout of the upstream download server, so the upstream
# installer can read it: <channel folder>/pi-roam/stable/{manifest.json,files/}.
# The build is of the commit HEAD: a dirty tree is refused. Its number is the
# commit time of HEAD (UTC, to the minute). The number of a core build has a 0
# more at its end: the installer takes a build folder that exists for this build,
# so two editions of one commit must not share a number.
#
# <channel folder>/plugins/ holds the plugins of the edition: one archive with
# their folders of plugins-local/, without tests, and the file "list". The list is
# written last, so a channel with a list is whole.
#
# In the core, the plugins of scripts/editions/core-in.txt are not in that archive. They
# are built-in plugins of Pi Roam: during the build they stand in apps/roam/plugins/ as
# tenant-<name>/, which Git ignores. The list names them as "built-in".
#
# <channel folder>/hc/ is only for the core, and the full edition does not touch it. It holds scripts/hc-install.sh as
# install.sh and, when scripts/hc-build.sh builds hc for the system of this computer, the program and its licenses. A build
# replaces only the files that it writes there. The first build of a source of hc takes some minutes, a later one takes
# the finished program.
#
# The Pi Roam piece of the core also holds Pi for the terminal, in node_modules/@earendil-works/pi-coding-agent.
#
# The pi-env daemons come from the upstream channel "stable". That is allowed
# only while the daemon source of HEAD is equal to the source of that build.
set -eu
die() { echo "fork-build: $*" >&2; exit 1; }
start=$PWD
top=$(git rev-parse --show-toplevel)
cd "$top"
[ -z "$(git status --porcelain)" ] || die 'the working tree is not clean; commit first'
here=full
[ ! -f scripts/editions/edition ] || here=core
edition=$here
if [ "${1:-}" = --edition ]; then [ $# -ge 2 ] || die '--edition needs full or core'; edition=$2; shift 2; fi
case $edition in full) suffix='' ;; core) suffix=-core ;; *) die 'the edition must be full or core' ;; esac
[ "$here:$edition" != core:full ] ||
    die 'this checkout is a core release (scripts/editions/edition): the files that only the full edition has are not in it. Leave out --edition full'
[ $# -le 1 ] || die 'too many arguments'
case ${1:-} in -*) die "unknown option: $1" ;; esac
channel=${1:-${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel$suffix}
case $channel in /*) ;; *) channel=$start/$channel ;; esac
list=$channel/plugins/list
work=$(mktemp -d "${TMPDIR:-/tmp}/fork-build.XXXXXX")
tree=$top built_in='' made=''
# A second signal must not stop the clean-up.
clean() {
    trap '' HUP INT TERM PIPE
    for at in $made; do rm -rf "${tree:?}/$at"; done
    rm -rf "$work"
}
trap clean EXIT
# sh runs the EXIT trap after a signal only when the signal has a trap that exits.
trap 'exit 1' HUP INT TERM PIPE
mkdir -p "$channel"
mkdir "$channel/.lock" 2>/dev/null ||
    die "another build, or a copy from another computer, writes $channel. Only when none runs, remove its lock: rmdir '$channel/.lock'"
trap 'clean; rmdir "$channel/.lock"' EXIT
if [ -s "$list" ]; then
    grep -qx "edition $edition" "$list" || die "$channel holds a build of the other edition; name another folder"
fi
[ "$edition" != core ] || [ ! -L "$channel/hc" ] || die "$channel/hc is a link; a build writes into no folder behind a link"
for c in node npm jq curl tar unzip ar c++; do command -v "$c" >/dev/null 2>&1 || die "$c is required"; done
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>26||(a===26&&b>=15)?0:1)' ||
    die "Node 26.15.1 or newer is required, found $(node --version)"
sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

if [ "$here" = core ]; then
    # It lost its paths before the release, so there is no source to compare it with.
    node scripts/edition-check.mjs HEAD || die 'the tree of HEAD is no whole core edition'
elif [ "$edition" = core ]; then
    tree=$work/tree
    sh scripts/promote.sh --edition core --tree "$tree"
fi

# The daemons of one upstream build, by the hashes in the tree: no file of the server decides what goes in, and none
# that is in packages/env/bin already.
pin() { awk -v key="$1" '$1 == key { sub(/^[^ ]+ /, ""); print }' scripts/upstream-build; }
sha=$(pin commit) version=$(pin pi-env)
printf '%s\n' "$sha" | grep -Eq '^[0-9a-f]{40}$' || die 'scripts/upstream-build names no commit'
if ! git cat-file -e "$sha^{commit}" 2>/dev/null; then
    git remote get-url upstream >/dev/null 2>&1 ||
        die 'this clone has no remote "upstream", from which the build reads the source of the pi-env daemons; run: sh scripts/setup-remotes.sh'
    git fetch --quiet --no-tags upstream "$sha"
fi
# Four local changes are in no daemon, so they are left out here:
# - http/proxy.rs: one value of its test module is in two parts. That change is undone here, and then the whole file
#   must be equal, byte for byte.
# - src/ssh.ts and its test: cargo builds a daemon from packages/env/daemon only (packages/env/scripts/build-daemon.mjs).
# - src/paths.ts with its test, and src/index.ts, which exports its variable: cargo does not read them either, and the
#   family "core" of the Mac app that they add changes no folder of a daemon.
# - src/connection.ts: it speaks the protocol of the daemon, so only the one version that a person read is accepted, by
#   its hash. Its change is the option "env", the environment in which Node starts the daemon; no message is different.
#   The other files of packages/env/src stay in the check, because they speak the protocol of the daemon.
proxy=packages/env/daemon/src/http/proxy.rs
connection=packages/env/src/connection.ts connection_read=26f0610d569ab763dd72b45b32899bc9b89764da
proxy_undone() {
    git show "HEAD:$proxy" |
        sed -e '/^ *\/\/ Fork: in two parts, since push protection of GitHub refuses text with the form of a secret\.$/d' \
            -e 's/concat!("Basic ", "\([A-Za-z0-9+\/=]*\)")/"Basic \1"/'
}
{ git diff --quiet "$sha" HEAD -- packages/env ':!packages/env/CHANGELOG.md' ':!packages/env/package.json' ':!packages/env/docs' ':!packages/env/README.md' \
    ":!$proxy" ":!$connection" ':!packages/env/src/ssh.ts' ':!packages/env/test/ssh.test.ts' \
    ':!packages/env/src/paths.ts' ':!packages/env/test/paths.test.ts' ':!packages/env/src/index.ts' &&
    { git diff --quiet "$sha" HEAD -- "$proxy" || [ "$(proxy_undone | git hash-object --stdin)" = "$(git rev-parse "$sha:$proxy")" ]; }; } ||
    die "packages/env differs from the upstream build $version ($sha); its daemons do not fit this tree. Build the daemons from this source for all eight systems, as env-daemons.yml of the workflows of upstream does."
git diff --quiet "$sha" HEAD -- "$connection" || [ "$(git rev-parse "HEAD:$connection")" = "$connection_read" ] ||
    die "$connection is not the file of the upstream build $version ($sha), and not the version that was read. Read the change: git diff $sha HEAD -- $connection. Only when it changes no message to the daemon, put the new hash into connection_read in scripts/fork-build.sh: git rev-parse HEAD:$connection"

# Now, so that a missing file stops the build early. They go into the tree just before their use.
sh scripts/upstream-daemons.sh "$work/bin"

source=$(git rev-parse HEAD)
cd "$tree"
# Pi Roam ships each folder in apps/roam/plugins/, and Git ignores these: one that no list names would go along unseen.
for at in apps/roam/plugins/tenant-*/; do
    [ ! -d "$at" ] || die "$tree/$at is there, and Pi Roam would ship it. It can be a try of yours, or the rest of a build that was killed. Look at it, then move it away"
done
if [ "$edition" = core ]; then
    sh scripts/hc-build.sh "$work/hc"
    cp scripts/hc-install.sh "$work/hc/install.sh"
fi
npm ci --ignore-scripts --no-audit --no-fund
npm run hydrate:model-data
npm run build
# Before the old list goes: a refusal here leaves the channel as it was.
if [ "$edition" = core ]; then
    built_in=$(sed -n 's,^plugins-local/\([a-z0-9][a-z0-9-]*\)/$,\1,p' scripts/editions/core-in.txt)
    [ -n "$built_in" ] || die 'scripts/editions/core-in.txt names no plugin'
    for plugin in $built_in; do
        at=apps/roam/plugins/tenant-$plugin
        mkdir "$at"
        made="$made $at"
        git archive --format=tar -o "$work/built-in.tar" HEAD "plugins-local/$plugin"
        tar -xf "$work/built-in.tar" -C "$at" --strip-components 2
        # A built-in plugin has the version and the packages of Pi Roam, and Pi Roam warns about a version of its own.
        rm -rf "$at/test" "$at/package.json" "$at/tsconfig.json"
        jq --tab 'del(.version)' "$at/plugin.json" >"$work/plugin.json"
        cp "$work/plugin.json" "$at/plugin.json"
    done
fi
rm -f "$list"
mkdir -p "$channel/pi-roam" "$channel/plugins"
manifest=$channel/pi-roam/stable/manifest.json
rm -rf packages/env/bin
mv "$work/bin" packages/env/bin
set -- --out "$channel/pi-roam/stable" --force
if [ "$edition" = core ]; then
    # Pi for the terminal: the files of its npm package that the bundle reads, and the packages that are not in the
    # bundle. Not the native helpers of packages/tui: the piece is the same for each system.
    pi=$work/pi
    mkdir -p "$pi/node_modules/@silvia-odwyer"
    # What is not built comes from the commit: these folders can also hold files of a person that Git ignores.
    git archive --format=tar -o "$work/pi.tar" HEAD:packages/coding-agent package.json CHANGELOG.md docs examples
    tar -xf "$work/pi.tar" -C "$pi"
    (cd packages/coding-agent && tar -cf "$work/pi.tar" dist/bundle dist/core/export-html/template.* \
        dist/core/export-html/vendor dist/modes/interactive/theme/*.json dist/modes/interactive/assets)
    tar -xf "$work/pi.tar" -C "$pi"
    # The system prompt sends an agent to this README. That of packages/coding-agent names the installers of upstream.
    cp README.md SECURITY.md LICENSE "$pi"
    # That README leads to the pages of docs/, and they lead to each other: all of them go beside the pages of Pi.
    git ls-tree --name-only HEAD docs/ | while IFS= read -r page; do
        [ ! -e "$pi/$page" ] || die "$page has the name of a page of packages/coding-agent/docs; give it another one"
    done
    git archive --format=tar -o "$work/pi.tar" HEAD docs
    tar -xf "$work/pi.tar" -C "$pi"
    for package in jiti quickjs-wasi @silvia-odwyer/photon-node; do cp -R "node_modules/$package" "$pi/node_modules/$package"; done
    cp scripts/terminal-pi.sh "$pi/pi"
    chmod 755 "$pi/pi"
    set -- "$@" --add "$pi"
fi
npm run pieces:roam:local -- "$@"
got=$(jq -r .sha "$manifest")
[ "$got" = "$(git rev-parse HEAD)" ] || die "the build is of $got, not of the commit $(git rev-parse HEAD)"
build=$(jq -r .build "$manifest")
if [ "$edition" = core ]; then
    # Only the one line: the installer reads this file by its layout.
    sed "s/^\\([[:space:]]*\"build\": \"$build\\)\"/\\10\"/" "$manifest" >"$work/manifest.new"
    build=${build}0
    [ "$(jq -r .build "$work/manifest.new")" = "$build" ] || die 'cannot give the core build its number'
    cp "$work/manifest.new" "$manifest"
fi

git ls-files 'plugins-local/*/plugin.json' | cut -d/ -f2 >"$work/all"
printf '%s\n' "$built_in" >"$work/built-in"
grep -vxFf "$work/built-in" "$work/all" >"$work/plugins" || true
[ -s "$work/plugins" ] || die 'the tree has no plugin'
if grep -v '^[a-z0-9][a-z0-9-]*$' "$work/plugins"; then die 'odd folder name of a plugin'; fi
set --
while read -r plugin; do set -- "$@" "plugins-local/$plugin"; done <"$work/plugins"
archive=plugins-$build.tar.gz
git archive --format=tar -o "$work/plugins.tar" HEAD -- "$@" ':(exclude,glob)plugins-local/*/test/**'
gzip -n -9 "$work/plugins.tar"
rm -f "$channel"/plugins/plugins-*.tar.gz
cp "$work/plugins.tar.gz" "$channel/plugins/$archive"
if [ "$edition" = core ]; then
    mkdir -p "$channel/hc"
    for file in "$work"/hc/*; do
        # Not into the file that is there: it can be a link, and an install can read it now.
        [ ! -d "$channel/hc/${file##*/}" ] || die "$channel/hc/${file##*/} is a folder; move it away"
        cp "$file" "$work/file"
        mv -f "$work/file" "$channel/hc/${file##*/}"
    done
fi
{
    printf 'edition %s\nbuild %s\nsource %s\n' "$edition" "$build" "$source"
    printf 'archive %s %s\n' "$archive" "$(sha256 "$channel/plugins/$archive")"
    sed 's/^/plugin /' "$work/plugins"
    [ -z "$built_in" ] || sed 's/^/built-in /' "$work/built-in"
    # The programs of the checked archives themselves, so that an install knows a changed one that is there already.
    echo "pi-env $version"
    for file in packages/env/bin/pi-env-*/pi-env packages/env/bin/pi-env-*/pi-env.exe; do
        [ ! -f "$file" ] || { system=${file%/*}; echo "daemon ${system##*/pi-env-} $(sha256 "$file")"; }
    done
    if [ "$edition" = core ]; then
        awk '$1 == "version" { version = $2 } $1 == "commit" { print "hc", version, $2 }' programs/hc.source
        for file in "$work"/hc/hc-*; do
            [ ! -f "$file" ] || echo "hc-program ${file##*/hc-} $(sha256 "$file")"
        done
    fi
} >"$list.new"
mv -f "$list.new" "$list"
echo "fork-build: $edition build $build of $source in $channel, with $(($(wc -l <"$work/plugins"))) plugins to install and $(printf '%s\n' "$built_in" | grep -c .) built-in ones"
