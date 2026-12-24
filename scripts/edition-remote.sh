#!/bin/sh
# Say which edition a Git remote takes. See docs/remotes.md.
#
# Usage: sh scripts/edition-remote.sh <remote name or URL> [<push URL>]
#        git ls-remote <remote> | sh scripts/edition-remote.sh --refs
# The first form reads the configuration of this repository and prints one word:
#   core  the remote shared-core, or a remote that setup-remotes.sh made for the core
#   full  the remote shared, or a remote that setup-remotes.sh made for the full edition
#   none  any other remote
# Another remote or a bare URL that points to the same repository gets the same word.
# The second form prints the edition whose release branch or tags are in the list.
# It knows a release repository also under a name that the first form does not know.
# Exit 1 when one repository is for both editions, 2 for wrong usage.
set -eu
LC_ALL=C
export LC_ALL
[ $# -ge 1 ] && [ $# -le 2 ] || { echo "usage: sh $0 <remote name or URL> [<push URL>] | --refs" >&2; exit 2; }

# local_path <path>: the Git folder that Git opens for <path>, without symbolic links.
local_path() {
    for d in "$1/.git" "$1" "$1.git/.git" "$1.git"; do
        if [ -f "$d/HEAD" ]; then (CDPATH='' cd -- "$d" && pwd -P); return; fi
    done
    printf '%s\n' "$1"
}

# One form for the HTTPS, SSH, SCP and local forms of a URL: <host>/<path>, without user, port and ".git",
# or the resolved local path. An alias of ~/.ssh/config is not resolved.
plain() {
    u=$1
    case $u in
        *://*) u=$(printf '%s\n' "$u" | awk '
            function digit(c) { return index("0123456789abcdef", tolower(c)) - 1 }
            {
                while (match($0, /%[0-9A-Fa-f][0-9A-Fa-f]/)) {
                    out = out substr($0, 1, RSTART - 1) \
                        sprintf("%c", digit(substr($0, RSTART + 1, 1)) * 16 + digit(substr($0, RSTART + 2, 1)))
                    $0 = substr($0, RSTART + 3)
                }
                print out $0
            }') ;;
    esac
    case $u in
        # Git reads a file URL on this computer, whatever host it names.
        file://*) u=${u#file://}; u=$(local_path "/${u#*/}") ;;
        *://*) ;;
        */*) case ${u%%/*} in *:*) ;; *) u=$(local_path "$u") ;; esac ;;
        *:*) ;;
        *) u=$(local_path "$u") ;;
    esac
    u=$(printf '%s\n' "$u" | tr '[:upper:]' '[:lower:]' | sed -e 's#/*$##' -e 's#\.git$##')
    case $u in
        *://*) printf '%s\n' "${u#*://}" | sed -e 's#^[^/]*@##' -e 's#^\([^/:]*\):[0-9][0-9]*/#\1/#' ;;
        *) printf '%s\n' "$u" | sed -e 's#^[^/:]*@##' -e 's#^\([^/:][^/:]*\):/*#\1/#' ;;
    esac | sed -e 's#^ssh\.github\.com/#github.com/#' -e 's#//*#/#g'
}
plain_all() { while IFS= read -r url; do plain "$url"; done; }

if [ "$1" = --refs ]; then
    found=$(awk '
        $2 == "refs/heads/portable" || index($2, "refs/tags/portable-v") == 1 { print "full" }
        $2 == "refs/heads/portable-core" || index($2, "refs/tags/core-v") == 1 { print "core" }' | sort -u)
else
    name=$1
    # Git reads a relative path from the top of the working tree.
    top=$(git rev-parse --show-toplevel 2>/dev/null) && cd -- "$top"
    wanted=$({ printf '%s\n' "${2:-$1}"; git remote get-url --push --all "$name" 2>/dev/null || true; } | plain_all)
    # Each pattern of the case has its "(": the sh of macOS is bash 3.2, which ends $( ) at a ")" without one.
    found=$(git remote | while IFS= read -r remote; do
        [ "$remote" = "$name" ] ||
            git remote get-url --push --all "$remote" 2>/dev/null | plain_all | grep -qxF -- "$wanted" || continue
        case $remote in (shared) echo full ;; (shared-core) echo core ;; esac
        git config --get-all "remote.$remote.push" 2>/dev/null | sed -n \
            -e 's#^refs/heads/portable:refs/heads/portable$#full#p' \
            -e 's#^refs/heads/portable-core:refs/heads/portable-core$#core#p' || true
    done | sort -u)
fi
case $found in
    core | full) echo "$found" ;;
    '') echo none ;;
    *) echo "edition-remote: one repository is for both editions; see docs/remotes.md" >&2; exit 1 ;;
esac
