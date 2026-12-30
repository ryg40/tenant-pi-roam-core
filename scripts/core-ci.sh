#!/bin/sh
# The longer steps of .github/workflows/core-checks.yml, so that a person can run the same
# ones by hand. See docs/branches.md, "CI of the core".
#
# Usage: sh scripts/core-ci.sh tools <folder>     put Betterleaks and zizmor into <folder> (Linux x86-64)
#        sh scripts/core-ci.sh tree               check the tree of HEAD against the upstream release it comes from
#        sh scripts/core-ci.sh model-data         take the model data from the catalog of nix/model-catalog.json
#        sh scripts/core-ci.sh release <folder>   build Pi Roam and make a local release in <folder>
#        sh scripts/core-ci.sh plugins <release>  check and test each plugin of plugins-local/ against it
#        sh scripts/core-ci.sh server <release>   start the server with each plugin, ask for a page, stop it
#
# "release" needs "model-data" and "npm ci --ignore-scripts" before it. Needs Node 26.15.1 or newer on PATH.
# A download with a checksum here, or the hash of the catalog, must match it.
set -eu
die() { echo "core-ci: $*" >&2; exit 1; }
usage() { sed -n '5,10p' "$0" | cut -c3- >&2; exit 2; }

ZIZMOR_VERSION=1.33.1
ZIZMOR_SUM=3e6a301c7a820a2501915f5a9de8c0486da82bdec7965f068477538a98743d43
# The archive of the version that scripts/scan.sh pins. Change the two together.
BETTERLEAKS_SUM=f8b185a39ffcece2a1ca82bf3a4e7435cd81963ffd16b7a9128daf75f35f6de7

[ $# -ge 1 ] || usage
step=$1
case $step:$# in tree:1 | model-data:1 | tools:2 | release:2 | plugins:2 | server:2) ;; *) usage ;; esac
start=$PWD
folder=${2:-}
case $folder in '' | /*) ;; *) folder=$start/$folder ;; esac
cd "$(git rev-parse --show-toplevel)"
work=$(mktemp -d "${TMPDIR:-/tmp}/core-ci.XXXXXX")
stop=:
# A failed stop must not keep the folder or hide the failure before it: with no test Pi there is nothing to stop.
trap 'code=$?; $stop || [ "$code" -ne 0 ] || code=1; rm -rf "$work"; exit "$code"' EXIT
trap 'exit 1' HUP INT TERM

# macOS has shasum, and not in each version sha256sum.
sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi; }
# get <url> <sha256> <file>
get() {
    [ -n "$2" ] || die "$1 has no pinned checksum"
    curl -fsSL --retry 3 --max-time 300 "$1" -o "$3" || die "cannot download $1"
    sum=$(sha256 "$3") || die "cannot compute the checksum of $1"
    [ "${sum%% *}" = "$2" ] || die "$1 does not have the pinned checksum"
}

tools() {
    [ "$(uname -s)/$(uname -m)" = Linux/x86_64 ] || die 'the pinned tools are for Linux on x86-64'
    version=$(sed -n 's/^BETTERLEAKS_VERSION=//p' scripts/scan.sh)
    get "https://github.com/betterleaks/betterleaks/releases/download/v$version/betterleaks_${version}_linux_x64.tar.gz" \
        "$BETTERLEAKS_SUM" "$work/betterleaks.tar.gz"
    get "https://github.com/zizmorcore/zizmor/releases/download/v$ZIZMOR_VERSION/zizmor-x86_64-unknown-linux-gnu.tar.gz" \
        "$ZIZMOR_SUM" "$work/zizmor.tar.gz"
    mkdir -p "$folder"
    for tool in betterleaks zizmor; do tar -xzf "$work/$tool.tar.gz" -C "$folder" "$tool"; done
}

# The check reads each line that upstream does not have, so it needs the files of upstream. Without them it would read
# only plugins-local/ and still pass. A checkout of a release does not have them.
tree() {
    base=$(awk -F '\t' '$1 == "tag" { print $3 }' scripts/upstream-base)
    [ -n "$base" ] || die 'scripts/upstream-base names no commit'
    git cat-file -e "$base^{tree}" 2>/dev/null ||
        git fetch -q --no-tags --depth 1 https://github.com/earendil-works/pi.git "$base" ||
        die 'cannot fetch the upstream base'
    git cat-file -e "$base^{tree}" || die 'the upstream base is not here'
    node scripts/edition-check.mjs HEAD
}

# The live catalog changes each day, and a test of upstream can name a model that it no longer has. The pinned one
# fits the code of this commit: upstream moves the pin with the code.
model_data() {
    revision=$(node -p 'require("./nix/model-catalog.json").revision')
    get "https://pi.dev/api/models/revisions/$revision?types=chat,image,classifier" "${revision#sha256-}" "$work/models.json"
    node packages/ai/scripts/hydrate-model-catalog.ts "$work/models.json"
}

release() {
    # The daemons that a person gets with scripts/fork-build.sh, by their hashes.
    sh scripts/upstream-daemons.sh
    npm run release:roam:local -- --out "$folder" --force --skip-test
}

# A Node program: standard input without terminal controls. A program removes them only from what it prints to a terminal.
shown='const text = require("node:fs").readFileSync(0, "utf8");
import("./apps/roam/src/terminal-text.ts").then(({ shown }) => process.stdout.write(shown(text)));'

plugins_here() { for manifest in plugins-local/*/plugin.json; do basename "$(dirname "$manifest")"; done; }

plugins() {
    echo 'core-ci: this step needs a browser, Chromium or google-chrome; CHROMIUM_BIN names one that is not found by itself'
    jobs=$(getconf _NPROCESSORS_ONLN)
    [ "$jobs" -le 4 ] || jobs=4
    # shellcheck disable=SC2016 # the inner sh expands its own arguments
    plugins_here | xargs -P "$jobs" -I '{}' sh -c '
        if sh plugins-local/check.sh "$1" "$2" >"$3/$1.log" 2>&1; then echo "ok    $1"; exit; fi
        { echo "FAIL  $1"; cat "$3/$1.log"; } | node -e "$4" >&2
        exit 1' sh '{}' "$folder" "$work" "$shown"
}

server() {
    # A plugin runs hc when it finds it: this step must not reach the terminals of a person.
    ! command -v hc >/dev/null 2>&1 || die 'hc is on PATH; run this step without it'
    mkdir -m 700 "$work/home" "$work/run"
    export HOME="$work/home" XDG_RUNTIME_DIR="$work/run" TRY_DIR="$work/try" TRY_RELEASE="$folder" TRY_PORT="${TRY_PORT:-8841}"
    # kit refuses to start without its configuration file, and that needs tenant-pi.
    plugins_here | grep -vx kit >"$work/plugins"
    stop='sh plugins-local/try.sh stop'
    # shellcheck disable=SC2046 # one folder name for each argument
    sh plugins-local/try.sh start $(cat "$work/plugins") >"$work/log" 2>&1 || {
        grep -v '://' "$work/log" | node -e "$shown" >&2 # without the sign-in link
        die 'the server did not start with each plugin'
    }
    # Those of core-off.txt are off by default, and must load too.
    off=$(sed -n 's,^plugins-local/\(.*\)/$,tenant.\1,p' scripts/editions/core-off.txt)
    # shellcheck disable=SC2086 # one name for each argument
    [ -z "$off" ] || sh plugins-local/try.sh pi plugin on $off >"$work/log" 2>&1 || {
        node -e "$shown" <"$work/log" >&2
        die 'the plugins of core-off.txt do not go on'
    }
    sh plugins-local/try.sh pi plugin list >"$work/list"
    while read -r plugin; do
        name=$(node -p 'require(process.argv[1]).name' "$PWD/plugins-local/$plugin/plugin.json")
        awk -v name="$name" '$2 == name && $3 == "on" { on = 1 } END { exit !on }' "$work/list" || die "$name is not on"
    done <"$work/plugins"
    code=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$TRY_PORT/")
    [ "$code" = 200 ] || die "the server answers $code"
    echo "core-ci: the server runs with $(wc -l <"$work/plugins" | tr -d ' ') plugins and answers $code"
}

case $step in
    model-data) model_data ;;
    *) "$step" ;;
esac
