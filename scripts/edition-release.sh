#!/bin/sh
# Check that an object may go to a release ref of its edition. See docs/remotes.md, "The push guard".
#
# Usage: sh scripts/edition-release.sh <release ref> <object> [<range>]
#   refs/heads/portable, refs/tags/portable-v*     the full edition
#   refs/heads/portable-core, refs/tags/core-v*    the core edition
# - A branch takes a commit. A tag takes only the annotated tag that promote.sh writes for this name:
#   the scan does not read the message of a tag.
# - Each commit of <range> (default: all commits of <object>) belongs to the edition. The line
#   "Edition: core" is in the message of each commit of scripts/promote.sh --edition core.
# Exit: 0 when both hold, 1 with a message when not, 2 for wrong usage.
set -eu
[ $# -ge 2 ] && [ $# -le 3 ] || { echo "usage: sh $0 <release ref> <object> [<range>]" >&2; exit 2; }
ref=$1 object=$2 range=${3:-$2}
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
wrong=$(git -c grep.patternType=basic log --format=%h "$@" "$range") || refuse 'has a history that Git cannot read'
[ -z "$wrong" ] ||
    refuse "takes only commits of the edition $edition; not one: $(printf '%s\n' "$wrong" | head -n 1)"
