#!/bin/sh
# Check that an object may go to a release ref of its edition. See docs/remotes.md, "The push guard".
#
# Usage: sh scripts/edition-release.sh <release ref> <object>
#   refs/heads/portable, refs/tags/portable-v*     the full edition
#   refs/heads/portable-core, refs/tags/core-v*    the core edition
# - A branch takes a commit. A tag takes only the annotated tag that promote.sh writes for this name:
#   the scan does not read the message of a tag.
# - Each commit of <object> belongs to the edition. The line "Edition: core" is in the message of each
#   commit of scripts/promote.sh --edition core.
# - No commit of <object> holds apps/roam-android/ or a path of its own scripts/editions/local-only.txt.
# Exit: 0 when all hold, 1 with a message when not, 2 for wrong usage.
set -eu
LC_ALL=C
export LC_ALL
[ $# -eq 2 ] || { echo "usage: sh $0 <release ref> <object>" >&2; exit 2; }
ref=$1 object=$2
refuse() { echo "edition-release: refused: $ref $*" >&2; exit 1; }

case $ref in
    refs/heads/portable | refs/tags/portable-v*) edition=full ;;
    refs/heads/portable-core | refs/tags/core-v*) edition=core ;;
    *) echo "edition-release: $ref is no release ref" >&2; exit 2 ;;
esac

case $ref in
    refs/tags/*)
        tag=${ref#refs/tags/}
        commit=$(git rev-parse --verify --quiet "$object^{commit}") || refuse 'takes only a tag of a commit'
        # Line 4 is the tagger. All other lines are fixed.
        [ "$(git cat-file tag "$object" 2>/dev/null | sed 4d)" = "object $commit
type commit
tag $tag

Portable release ${tag#*-v}" ] || refuse 'takes only the annotated tag that scripts/promote.sh writes'
        ;;
    *) [ "$(git cat-file -t "$object" 2>/dev/null)" = commit ] || refuse 'takes only a commit' ;;
esac

set -- --grep='^Edition: core$'
[ "$edition" = full ] || set -- --invert-grep "$@"
# --grep follows the setting grep.patternType.
wrong=$(git -c grep.patternType=basic log --format=%h "$@" "$object" --) || refuse 'has a history that Git cannot read'
[ -z "$wrong" ] ||
    refuse "takes only commits of the edition $edition; not one: $(printf '%s\n' "$wrong" | head -n 1)"

check_path() {
    found=$(git --literal-pathspecs ls-tree --full-tree --name-only "$1^{tree}" -- "$2") ||
        refuse 'has a tree that Git cannot read'
    [ -z "$found" ] || refuse "holds $3 in $1"
}

nl='
'
commits=$(git rev-list "$object" --) || refuse 'has a history that Git cannot read'
while IFS= read -r item; do
    [ -n "$item" ] || continue
    # Independent of scripts/editions/local-only.txt, which may be absent on old tags or edited.
    present=$(git --literal-pathspecs ls-tree --full-tree --name-only "$item^{tree}" -- \
        apps/roam-android scripts/editions/local-only.txt) ||
        refuse 'has a tree that Git cannot read'
    case $nl$present$nl in
        *"${nl}apps/roam-android${nl}"*) refuse "holds apps/roam-android/ in $item" ;;
    esac
    case $nl$present$nl in
        *"${nl}scripts/editions/local-only.txt${nl}"*) ;;
        *) continue ;;
    esac
    list=$(git cat-file blob "$item:scripts/editions/local-only.txt") ||
        refuse "cannot read scripts/editions/local-only.txt in $item"
    while IFS= read -r line; do
        path=${line#"${line%%[![:space:]]*}"}
        path=${path%"${path##*[![:space:]]}"}
        case $path in '' | '#'*) continue ;; esac
        case $path in
            *' <- '*) refuse "has a swap in scripts/editions/local-only.txt in $item" ;;
            /* | *//* | .. | ../* | */.. | */../* | . | ./*)
                refuse "has a bad path in scripts/editions/local-only.txt in $item" ;;
        esac
        clean=${path%/}
        [ -n "$clean" ] || refuse "has an empty path in scripts/editions/local-only.txt in $item"
        [ "$clean" != apps/roam-android ] || continue
        check_path "$item" "$clean" "$path"
    done <<EOF
$list
EOF
done <<EOF
$commits
EOF
