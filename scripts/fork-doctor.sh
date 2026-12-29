#!/bin/sh
# Say what is wrong with the setup of a computer: Node, hc, tenant-pi, Pi Roam, its plugins and the programs that they
# call. See docs/branches.md, "Check a computer".
#
# Usage: sh scripts/fork-doctor.sh [local | <ssh host>]...
#   Without a name it checks this computer. On a Mac, PI_ROAM_FAMILY=core before the command checks the app Pi Roam Core.
#
# One line for each check: "ok", "note" (it works, or a part is not used) or "FAULT" with its repair.
# Exit: 0 no fault, 1 a fault, 2 usage, or a host that did not answer.
# It only reads. It starts and stops nothing, and prints no value of a setting that Pi Roam holds back.
set -eu
for host; do
    case $host in
        local) ;;
        '' | -* | *[!A-Za-z0-9._@-]*)
            echo 'usage: sh scripts/fork-doctor.sh [local | <ssh host>]...' >&2
            exit 2 ;;
    esac
done
[ $# -gt 0 ] || set -- local
checks=$(dirname "$0")/fork-doctor.mjs

# Finds a Node for the checks: the one of the Pi Roam to check, which needs no other, else one on PATH. The command of
# the app Pi Roam Core names its Node, in single quotes (apps/roam/src/family-command.ts).
# It has no single quote, because it goes over SSH in a pair of them.
# shellcheck disable=SC2016 # the shell of the host reads the variables
run='
PATH=$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin
export PATH
core=
[ "${PI_ROAM_FAMILY:-}" != core ] || core=$(sed -n "s/^PI_ROAM_FAMILY=core exec .\(.*\/node\/bin\/node\). .*/\1/p" \
    "$HOME/Library/Application Support/Pi Roam Core/bin/pi-roam" 2>/dev/null)
for node in "$core" "${XDG_DATA_HOME:-$HOME/.local/share}/pi/install/current/node/bin/node" \
    "$HOME/Library/Application Support/Pi/Install/current/node/bin/node" "$(command -v node)"; do
    [ ! -x "$node" ] || exec "$node" --input-type=module -
done
echo "FAULT  Node: not found, and no Pi Roam, which brings its own. The other checks need it. Repair: sh scripts/fork-install.sh <this computer>"
exit 1'

result=0
for host; do
    [ $# -eq 1 ] || echo "== $host"
    code=0
    if [ "$host" = local ]; then
        sh -c "$run" <"$checks" || code=$?
    else
        # shellcheck disable=SC2029 # the text is for the shell of the host
        ssh -o ConnectTimeout=10 "$host" "sh -c '$run'" <"$checks" || code=$?
    fi
    case $code in
        0) ;;
        1) [ "$result" = 2 ] || result=1 ;;
        *) echo "fork-doctor: $host: the checks did not run" >&2; result=2 ;;
    esac
done
exit "$result"
