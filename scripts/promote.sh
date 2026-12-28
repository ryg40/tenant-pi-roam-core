#!/bin/sh
# Copy local-dev to the chain of an edition. See docs/branches.md, "Editions".
#   full (default)  the tree of local-dev without the paths of
#                   scripts/editions/local-only.txt, to portable and portable-vX.Y.Z
#   core            that tree without the paths of scripts/editions/core.txt, to
#                   portable-core and core-vX.Y.Z
# No option: check and print a dry run, without writing an object or a ref.
# --edition core --tree FOLDER: only make the core tree of HEAD in the new folder
# FOLDER, a repository of one commit, and check it. scripts/fork-build.sh builds it.
# Each core tree gets the file scripts/editions/edition with the word core. By it the
# build and the install know a checkout of a release, and nothing reduces it again.
set -eu
LC_ALL=C
export LC_ALL

usage() {
    echo 'usage: sh scripts/promote.sh [--edition full|core] [--version X.Y.Z [--root] | --tag portable-vX.Y.Z|core-vX.Y.Z] [--push REMOTE [--dry-run] [--development-remote]] [--host-deny-required]' >&2
    echo '       sh scripts/promote.sh --edition core --tree FOLDER' >&2
}
refuse() { echo "promote: refused: $*" >&2; exit 1; }
error() { echo "promote: error: $*" >&2; exit 2; }
edition=
version=
tag=
remote=
tree=
root=0
host_required=0
push_dry=0
development=0
while [ $# -gt 0 ]; do
    case $1 in
        --edition|--version|--tag|--push|--tree)
            [ $# -ge 2 ] || { usage; exit 2; }
            case $1 in
                --edition) [ -z "$edition" ] || error 'duplicate edition'; edition=$2 ;;
                --version) [ -z "$version" ] || error 'duplicate version'; version=$2 ;;
                --tag) [ -z "$tag" ] || error 'duplicate tag'; tag=$2 ;;
                --push) [ -z "$remote" ] || error 'duplicate remote'; remote=$2 ;;
                --tree) [ -z "$tree" ] || error 'duplicate tree'; tree=$2 ;;
            esac
            [ -n "$2" ] || error 'empty option value'
            shift 2 ;;
        --root) root=1; shift ;;
        --dry-run) push_dry=1; shift ;;
        --development-remote) development=1; shift ;;
        --host-deny-required) host_required=1; shift ;;
        --help|-h) usage; exit 0 ;;
        *) usage; exit 2 ;;
    esac
done
case ${edition:=full} in
    full) branch=portable prefix=portable-v ;;
    core) branch=portable-core prefix=core-v ;;
    *) error 'edition must be full or core' ;;
esac
[ -z "$tree" ] || [ "$edition:$version$tag$remote" = core: ] || error 'tree requires the edition core and no release option'
[ -z "$version" ] || [ -z "$tag" ] || error 'version and tag are mutually exclusive'
[ "$root" -eq 0 ] || [ -n "$version" ] || error 'root requires version'
[ -z "$tag" ] || [ -n "$remote" ] || error 'tag requires push'
[ -z "$remote" ] || [ -n "$version$tag" ] || error 'push requires version or tag'
[ "$push_dry" -eq 0 ] || [ -n "$remote" ] || error 'dry-run requires push'
[ "$push_dry" -eq 0 ] || [ -z "$version" ] || error 'dry-run requires an existing tag; create the local release separately'
[ "$development" -eq 0 ] || [ -n "$remote" ] || error 'development-remote requires push'
valid_version() {
    printf '%s\n' "$1" | grep -Eq '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
}
[ -z "$version" ] || valid_version "$version" || error 'version must be canonical X.Y.Z'
if [ -n "$tag" ]; then
    case $tag in "$prefix"*) valid_version "${tag#"$prefix"}" || error 'invalid release tag' ;; *) error "invalid release tag for the edition $edition" ;; esac
fi
case $remote in -*|*[!A-Za-z0-9._-]*) error 'invalid remote name' ;; upstream) refuse 'upstream is fetch-only' ;; esac
command -v git >/dev/null 2>&1 || error 'Git is required'
top=$(git rev-parse --show-toplevel 2>/dev/null) || error 'not inside a Git working tree'
cd -- "$top"
[ "$(git rev-parse --is-shallow-repository)" = false ] || refuse 'shallow repository'
status=$(git status --porcelain --untracked-files=all) || error 'cannot read working tree status'
[ -z "$status" ] || refuse 'dirty working tree or index'

GIT_AUTHOR_NAME='tenant-pi-roam portable' GIT_AUTHOR_EMAIL=portable@example.invalid
GIT_COMMITTER_NAME='tenant-pi-roam portable' GIT_COMMITTER_EMAIL=portable@example.invalid
export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL

# The snapshot is a checkout in a scratch repository that borrows the
# objects of this one. So the checks read the tree that leaves, and this
# repository gets no object before they pass.
in_snapshot() ( cd "$work/snapshot" && "$@" )
# checkout_snapshot <commit>: fill the index with the tree of <commit>.
checkout_snapshot() {
    git init -q "$work/snapshot"
    objects=$(CDPATH='' cd -- "$(git rev-parse --git-path objects)" && pwd -P)
    printf '%s\n' "$objects" >"$work/snapshot/.git/objects/info/alternates"
    in_snapshot git read-tree "$1"
}
# read_entries <file>: print trimmed non-empty, non-comment lines of <file>.
read_entries() {
    sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e '/^#/d' -e '/^$/d' "$1"
}
# strip_local_only: remove the paths of scripts/editions/local-only.txt from
# the snapshot index. A listed path may be absent from local-dev.
strip_local_only() {
    in_snapshot git cat-file blob :scripts/editions/local-only.txt >"$work/local-only.list" 2>/dev/null ||
        refuse 'local-dev has no scripts/editions/local-only.txt'
    read_entries "$work/local-only.list" >"$work/local-only" ||
        error 'cannot read scripts/editions/local-only.txt'
    while IFS= read -r path || [ -n "$path" ]; do
        case $path in
            *' <- '*) error 'scripts/editions/local-only.txt does not take swaps' ;;
            /*|*//*|..|../*|*/..|*/../*|.|./*) error 'scripts/editions/local-only.txt has a bad path' ;;
        esac
        clean=${path%/}
        [ -n "$clean" ] || error 'scripts/editions/local-only.txt has an empty path'
        case $clean in
            scripts | scripts/editions | scripts/editions/local-only.txt)
                error 'scripts/editions/local-only.txt cannot remove itself' ;;
        esac
        in_snapshot git --literal-pathspecs ls-files -z -- "$clean" >"$work/remove" ||
            error 'cannot list a listed path'
        in_snapshot git update-index -z --force-remove --stdin <"$work/remove" ||
            error 'cannot remove a listed path'
    done <"$work/local-only"
}
# replace_text <path> <file>: <path> of the index gets the content of <file>. "$work/written" lists these files.
replace_text() {
    blob=$(in_snapshot git hash-object -w "$2") || error "cannot write $1"
    in_snapshot git update-index --add --cacheinfo "100644,$blob,$1" || error "cannot write $1"
    printf '%s\n' "$2" >>"$work/written"
}
# source_is_full <commit>: a tree with the mark of a core tree is no source of a release.
source_is_full() {
    ! git cat-file -e "$1:scripts/editions/edition" 2>/dev/null ||
        refuse 'this is a core tree already (scripts/editions/edition); a release comes from the full tree of local-dev'
}
# reduce_snapshot: remove the listed paths, do the swaps of the list and leave
# out the texts about the full edition: in the list all from its mark on, in docs/branches.md the rows of the table
# "Local plugins" whose edition is full, in plugins-local/README.md the rows with
# the mark † and the sentence that explains it. The plugins of core-off.txt get
# "default": "off" in their manifest.
# A path that is not there is left to scripts/edition-check.mjs.
reduce_snapshot() {
    in_snapshot git cat-file blob :scripts/editions/core.txt >"$work/list" 2>/dev/null ||
        refuse 'local-dev has no scripts/editions/core.txt'
    read_entries "$work/list" >"$work/entries" || error 'cannot read scripts/editions/core.txt'
    while IFS= read -r path; do
        case $path in *' <- '*)
            # <path> <- <core path>: the file <path> gets the content of <core path>.
            swapped=${path%% <- *} path=${path#* <- }
            from=$(in_snapshot git --literal-pathspecs ls-files -s -- "$path" | awk '{ print $1 "," $2; exit }')
            [ -z "$from" ] || in_snapshot git update-index --add --cacheinfo "$from,$swapped" ||
                error 'cannot swap a listed path' ;;
        esac
        in_snapshot git --literal-pathspecs ls-files -z -- "$path" |
            in_snapshot git update-index -z --force-remove --stdin || error 'cannot remove a listed path'
    done <"$work/entries"
    # The list of the core ends before this line. A removed plugin above it is a finding of scripts/edition-check.mjs.
    sed '/^# Only in the list of the full edition\.$/,$d' "$work/list" >"$work/core.txt"
    replace_text scripts/editions/core.txt "$work/core.txt"
    in_snapshot git cat-file blob :docs/branches.md >"$work/source.md" || error 'cannot read docs/branches.md'
    awk -F '|' '
        /^## / { plugins = ($0 == "## Local plugins") }
        plugins && /^\|/ { cell = $3; gsub(/[[:space:]]/, "", cell); if (cell == "full") next }
        { print }' "$work/source.md" >"$work/branches.md"
    replace_text docs/branches.md "$work/branches.md"
    in_snapshot git cat-file blob :plugins-local/README.md >"$work/source.md" || error 'cannot read plugins-local/README.md'
    # A marked row names a removed plugin, `x`, or its file, `tenant.x.json`. Nothing else may name one.
    awk '
        function odd(why) { print "promote: plugins-local/README.md:" FNR ": " why >"/dev/stderr"; bad = 1 }
        FILENAME == ARGV[1] { if (split($0, part, "/") == 3 && part[1] == "plugins-local" && part[3] == "") gone[part[2]]; next }
        $0 == "Plugins marked † are only in the full edition." {
            sentences++; blank = 1; next
        }
        blank { blank = 0; if ($0 == "") next }
        /^\| `[^`]+` † \|/ {
            split($0, part, "`"); name = part[2]
            if (name ~ /^tenant\..*\.json$/) name = substr(name, 8, length(name) - 12)
            if (!(name in gone)) odd("the mark † on " part[2] ", which no line of scripts/editions/core.txt removes")
            next
        }
        /†/ { odd("a mark † that is not at the end of the first cell of a row") }
        {
            for (name in gone) if (tolower($0) ~ "(^|[^a-z0-9-])" name "([^a-z0-9-]|$)") odd("names " name ", which leaves the core, without the mark †")
            print
        }
        END { if (sentences != 1) odd("not one sentence that explains the mark †, in the known words"); exit bad }
    ' "$work/entries" "$work/source.md" >"$work/plugins.md" || refuse 'plugins-local/README.md has another form than expected'
    replace_text plugins-local/README.md "$work/plugins.md"
    in_snapshot git cat-file blob :scripts/editions/core-off.txt >"$work/off" 2>/dev/null ||
        refuse 'local-dev has no scripts/editions/core-off.txt'
    count=0
    while read -r folder; do
        case $folder in '' | '#'*) continue ;; esac
        count=$((count + 1))
        in_snapshot git cat-file blob ":${folder}plugin.json" >"$work/source.json" 2>/dev/null ||
            refuse "scripts/editions/core-off.txt: no plugin in $folder"
        # The line goes before the name. A manifest that has a default already needs another decision.
        awk '
            /^\t"default":/ { bad = 1 }
            /^\t"name":/ { names++; print "\t\"default\": \"off\"," }
            { print }
            END { exit bad || names != 1 }' "$work/source.json" >"$work/off-$count.json" ||
            refuse "${folder}plugin.json has a default already, or not one line with its name"
        replace_text "${folder}plugin.json" "$work/off-$count.json"
    done <"$work/off"
    echo core >"$work/edition"
    replace_text scripts/editions/edition "$work/edition"
}
# write_snapshot <message>: commit the index as HEAD and write its files. Sets source_tree.
write_snapshot() {
    source_tree=$(in_snapshot git write-tree) || error 'cannot make the snapshot tree'
    # The scan compares tracked files with HEAD and the working tree.
    in_snapshot git update-ref HEAD "$(in_snapshot git commit-tree -m "$1" "$source_tree")"
    in_snapshot git checkout-index -q -a -f || error 'cannot write the snapshot tree'
}
make_work() {
    work=$(mktemp -d "${TMPDIR:-/tmp}/promote.XXXXXX") || error 'cannot create temporary directory'
    trap 'rm -rf "$work"' EXIT
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 143' TERM
}
run_check() {
    if "$@"; then return; else code=$?; fi
    echo 'promote: a required check failed; no release refs were changed' >&2
    case $code in 2) exit 2 ;; *) exit 1 ;; esac
}

if [ -n "$tree" ]; then
    [ ! -e "$tree" ] || refuse "$tree exists"
    rev=$(git rev-parse --verify HEAD) || error 'no source commit'
    source_is_full "$rev"
    make_work
    checkout_snapshot "$rev"
    strip_local_only
    reduce_snapshot
    # The time of the source: one source gives one commit, and the build takes its number from it.
    GIT_AUTHOR_DATE=$(git log -1 --format=%cI "$rev")
    GIT_COMMITTER_DATE=$GIT_AUTHOR_DATE
    export GIT_AUTHOR_DATE GIT_COMMITTER_DATE
    write_snapshot "Build of $rev

Edition: core"
    in_snapshot sh "$top/scripts/edition-release.sh" "refs/heads/$branch" HEAD ||
        refuse "snapshot cannot go to $branch"
    run_check in_snapshot node "$top/scripts/edition-check.mjs" HEAD --source "$rev"
    mv "$work/snapshot" "$tree" || error 'cannot write the folder of the tree'
    printf 'promote: core tree of %s in %s\n' "$rev" "$tree"
    exit 0
fi

[ "$(git symbolic-ref -q HEAD || true)" != "refs/heads/$branch" ] || refuse "$branch is checked out"
if git worktree list --porcelain | grep -qx "branch refs/heads/$branch"; then
    refuse "$branch is checked out in another worktree"
fi
[ -f scripts/scan.sh ] || error 'required check commands are missing'
# The public check is optional: this repo has none; a repo that adds
# scripts/public-check.sh gets it in each promotion.
git symbolic-ref -q "refs/heads/$branch" >/dev/null 2>&1 && refuse "$branch must not be a symbolic ref"
old=$(git rev-parse --verify --quiet "refs/heads/$branch" || true)
rev=$(git rev-parse --verify --quiet 'refs/heads/local-dev^{commit}' || true)
# A portable-only clone may check or push a release, but cannot create one.
if [ -z "$rev" ] && { [ -n "$version" ] || [ "$edition$tag" = core ]; }; then refuse 'local-dev is absent'; fi

# Treat local and remote-tracking local-dev refs as retained private history.
# Also recognize a retained source commit named by the portable tip.
if [ -n "$(git for-each-ref --format='%(refname)' refs/heads/local-dev refs/remotes | grep -E '/local-dev$' || true)" ]; then
    host_required=1
elif [ -n "$old" ]; then
    source=$(git log -1 --format=%s "$old" | sed -n 's/^Promote local-dev \([0-9a-f]\{40\}\)$/\1/p')
    if [ -n "$source" ] && git cat-file -e "$source^{commit}" 2>/dev/null; then host_required=1; fi
fi
if [ "$host_required" -eq 1 ]; then
    [ -f .local/host-values.deny ] && [ ! -L .local/host-values.deny ] &&
        [ ! -L .local ] && [ -s .local/host-values.deny ] || refuse 'a nonempty regular .local/host-values.deny is required'
    # Comments and whitespace alone do not supply a host pattern.
    grep -Eq '^[[:space:]]*[^#[:space:]]' .local/host-values.deny || refuse 'the host deny list has no pattern'
fi
[ -n "$rev" ] || rev=$(git rev-parse --verify HEAD) || error 'no source commit'
[ -n "$tag" ] || source_is_full "$rev"
make_work
if [ -n "$tag" ]; then
    released=$(git rev-parse --verify --quiet "refs/tags/$tag^{commit}") || refuse 'local release tag is absent'
    checkout_snapshot "$released"
    write_snapshot snapshot
else
    checkout_snapshot "$rev"
    strip_local_only
    if [ "$edition" = core ]; then
        reduce_snapshot
        write_snapshot "snapshot

Edition: core"
    else
        write_snapshot snapshot
    fi
    in_snapshot sh "$top/scripts/edition-release.sh" "refs/heads/$branch" HEAD ||
        refuse "snapshot cannot go to $branch"
fi
# A new commit takes the old tip as its parent, and a push sends its history.
[ -z "$old" ] || [ "$root" -eq 1 ] || sh scripts/edition-release.sh "refs/heads/$branch" "$old" ||
    refuse "$branch cannot go to this release"
trees_differ=yes
if [ -n "$old" ]; then
    old_tree=$(git rev-parse --verify "$old^{tree}") || error "cannot read $branch tree"
    [ "$source_tree" != "$old_tree" ] || trees_differ=no
fi
if [ -n "$version" ] && [ "$root" -eq 0 ] && [ "$trees_differ" = no ]; then
    refuse "nothing to promote; local-dev and $branch have the same tree"
fi

if [ -n "$version" ]; then
    tag=$prefix$version
    git show-ref --verify --quiet "refs/tags/$tag" && refuse 'the release tag already exists'
    # Compare decimal components as strings; shell integers and awk numbers
    # can overflow or round large components.
    for previous in $(git for-each-ref --format='%(refname:strip=2)' "refs/tags/$prefix*"); do
        valid_version "${previous#"$prefix"}" || refuse 'a local release tag has an invalid version'
        awk -v new="$version" -v old="${previous#"$prefix"}" 'BEGIN {
            split(new, n, "."); split(old, o, ".")
            for (i = 1; i <= 3; i++) {
                if (length(n[i]) != length(o[i])) exit !(length(n[i]) > length(o[i]))
                if ("x" n[i] != "x" o[i]) exit !("x" n[i] > "x" o[i])
            }
            exit 1
        }' || refuse "version must exceed every local $prefix* release tag"
    done
fi

# Do not print Git network output: it can echo a URL or a credential.
# Require one effective fetch URL and one identical effective push URL.
if [ -n "$remote" ]; then
    url=$(git remote get-url --all "$remote" 2>/dev/null) || refuse 'remote is absent'
    pushurl=$(git remote get-url --push --all "$remote" 2>/dev/null) || refuse 'push URL is absent'
    configured_url=$(git config --get-all "remote.$remote.url" 2>/dev/null) || refuse 'remote URL is absent'
    configured_pushurl=$(git config --get-all "remote.$remote.pushurl" 2>/dev/null || true)
    [ -n "$configured_pushurl" ] || configured_pushurl=$configured_url
    for value in "$configured_url" "$configured_pushurl" "$url" "$pushurl"; do
        case $value in
            DISABLED) refuse 'push URL is DISABLED' ;;
            ''|*@*|*'?'*|*'#'*|*[[:space:][:cntrl:]]*) refuse 'remote URL has user information, query data or whitespace' ;;
            *::*) refuse 'remote helpers are not supported' ;;
        esac
    done
    [ "$url" = "$pushurl" ] || refuse 'fetch and push URLs must match'
    takes=$(sh scripts/edition-remote.sh "$remote" "$pushurl") || refuse 'cannot tell the edition of the remote'
    case $edition:$takes in
        core:core | full:full | full:none) ;;
        *) refuse "the remote does not take the edition $edition (docs/remotes.md)" ;;
    esac
    mirror=$(git config --get "remote.$remote.mirror" 2>/dev/null || true)
    case $mirror in ''|false) ;; *) refuse 'mirror remote' ;; esac
    git ls-remote "$remote" >"$work/before" 2>"$work/network-error" || refuse 'cannot read target remote'
    held=$(sh scripts/edition-remote.sh --refs <"$work/before") || refuse 'the remote holds refs of both editions (docs/remotes.md)'
    case $held in
        none | "$edition") ;;
        *) refuse "the remote holds a release of the edition $held (docs/remotes.md)" ;;
    esac
    if [ "$root" -eq 1 ] && grep -Eq "[[:space:]]refs/(heads/$branch\$|tags/$prefix)" "$work/before"; then
        refuse "root requires a target without $branch or its release tags"
    fi
fi

SCAN_NAME_PREFIX=${SCAN_NAME_PREFIX:-tenant-pi-roam-promote-}
export SCAN_NAME_PREFIX
if [ "$edition" = core ]; then
    if [ -n "$version" ] || [ -z "$tag" ]; then set -- --source "$rev"; else set --; fi
    run_check in_snapshot node "$top/scripts/edition-check.mjs" HEAD "$@"
fi
run_check in_snapshot sh "$top/scripts/scan.sh" --level fail tree
if [ "$edition" = full ]; then
    [ ! -f scripts/public-check.sh ] || run_check sh scripts/public-check.sh
fi

new=
tag_object=
if [ -n "$tag" ] && [ -z "$version" ]; then
    tagref=refs/tags/$tag
    tag_object=$(git rev-parse --verify --quiet "$tagref") || refuse 'local release tag is absent'
    [ "$(git cat-file -t "$tag_object")" = tag ] || refuse 'release tag must be annotated'
    new=$(git rev-parse --verify "$tagref^{commit}" 2>/dev/null) || refuse 'release tag must name a commit'
    [ "$new" = "$old" ] || refuse "release tag must name the current $branch tip"
    sh scripts/edition-release.sh "$tagref" "$tag_object" || refuse 'the release tag cannot go to this release'
    if [ -f scripts/public-check.sh ]; then
        if ! git cat-file -e "$new:scripts/public-rules.json" 2>/dev/null; then
            refuse 'existing tag has no public rules; create a new checked release instead; push refused'
        fi
        run_check sh scripts/public-check.sh --ref "$tag_object"
    fi
    if [ "$(git rev-list --parents -n 1 "$new")" = "$new" ]; then
        # A later push of a locally created root must obey the same boundary.
        # Annotated tags use their peeled commit; lightweight tags use their ID.
        awk -v new="$new" -v branch="refs/heads/$branch" -v prefix="refs/tags/$prefix" '
            { objects[$2] = $1 }
            END {
                for (ref in objects) {
                    if (ref == branch && objects[ref] != new) exit 1
                    if (index(ref, prefix) == 1 && ref !~ /\^\{\}$/) {
                        commit = ((ref "^{}") in objects) ? objects[ref "^{}"] : objects[ref]
                        if (commit != new) exit 1
                    }
                }
            }
        ' "$work/before" || refuse 'a root tag cannot replace a different published chain'
    fi
    SCAN_REF=refs/heads/$branch SCAN_EXCLUDE_UPSTREAM=0
    export SCAN_REF SCAN_EXCLUDE_UPSTREAM
    run_check sh scripts/scan.sh --level fail history "$new"
elif [ -n "$version" ]; then
    # The source can differ from HEAD in a topic checkout. Check its exact tree.
    [ ! -f scripts/public-check.sh ] || run_check sh scripts/public-check.sh --ref "$rev"
    message="Promote local-dev $rev"
    if [ "$edition" = core ]; then
        # The hook pre-push knows a core commit by this line.
        message="$message

Edition: core"
    fi
    # Write the checked tree into this repository: its new contents, then its folders.
    [ ! -s "$work/written" ] || git hash-object -w --no-filters --stdin-paths <"$work/written" >/dev/null
    written=$(GIT_INDEX_FILE=$work/snapshot/.git/index git write-tree) || error "cannot write the $edition tree"
    [ "$written" = "$source_tree" ] || error "the written $edition tree is not the checked one"
    if [ "$root" -eq 0 ] && [ -n "$old" ]; then
        new=$(git commit-tree -p "$old" -m "$message" "$source_tree") || error 'cannot create commit'
        range=$old..$new
    else
        new=$(git commit-tree -m "$message" "$source_tree") || error 'cannot create root commit'
        range=$new
    fi
    SCAN_REF=refs/heads/$branch SCAN_EXCLUDE_UPSTREAM=0
    export SCAN_REF SCAN_EXCLUDE_UPSTREAM
    run_check sh scripts/scan.sh --level fail history "$range"
    # Build the annotated object without creating its ref. Publish both local
    # refs in one compare-and-swap transaction after all checks pass.
    tag_object=$({
        printf 'object %s\ntype commit\ntag %s\n' "$new" "$tag"
        printf 'tagger %s\n\n' "$(git var GIT_COMMITTER_IDENT)"
        printf 'Portable release %s\n' "$version"
    } | git mktag) || error 'cannot create tag object'
    {
        if [ -n "$old" ]; then printf 'update refs/heads/%s %s %s\n' "$branch" "$new" "$old"
        else printf 'create refs/heads/%s %s\n' "$branch" "$new"; fi
        printf 'create refs/tags/%s %s\n' "$tag" "$tag_object"
    } | git update-ref --stdin >"$work/update" 2>&1 || refuse 'release refs changed concurrently or cannot be updated'
    printf 'promote: commit %s\n' "$new"
    git log -1 --format='author: %an <%ae>%ncommitter: %cn <%ce>' "$new"
    git for-each-ref --format='tagger: %(taggername) %(taggeremail)' "refs/tags/$tag"
else
    printf 'promote: dry run; no objects, refs or remotes changed\nsource commit: %s\nold %s: %s\n' "$rev" "$branch" "${old:-absent}"
    printf 'trees differ: %s\nhost deny required: %s\n' "$trees_differ" "$host_required"
    echo 'commit author and committer: tenant-pi-roam portable <portable@example.invalid>'
    echo 'tagger: tenant-pi-roam portable <portable@example.invalid>'
    echo "refs: refs/heads/$branch and refs/tags/${prefix}X.Y.Z"
    exit 0
fi

if [ -n "$remote" ]; then
    remote_old=$(awk -v branch="refs/heads/$branch" '$2 == branch { print $1 }' "$work/before")
    printf 'promote: push plan\nremote: %s\nURL: %s\nold remote %s: %s\nnew %s: %s\n' "$remote" "$url" "$branch" "${remote_old:-absent}" "$branch" "$new"
    printf 'ref: %s:refs/heads/%s\nref: %s:refs/tags/%s\n' "$new" "$branch" "$tag_object" "$tag"
    if [ "$development" -eq 1 ]; then echo 'audit mode: development'; else echo 'audit mode: release'; fi
    # Pin the checked source objects so a concurrent local ref update cannot
    # change the actual push. Config must not add other annotated tags.
    git -c push.followTags=false push --dry-run "$remote" \
        "$new:refs/heads/$branch" "$tag_object:refs/tags/$tag" \
        >"$work/push-dry" 2>&1 || refuse 'push dry run failed; local release refs remain'
    echo 'promote: push dry run passed'
    [ "$push_dry" -eq 0 ] || exit 0
    git -c push.followTags=false push "$remote" \
        "$new:refs/heads/$branch" "$tag_object:refs/tags/$tag" \
        >"$work/push" 2>&1 || refuse 'push failed; local release refs remain; inspect the remote before retry'
    git ls-remote "$remote" >"$work/after" 2>"$work/network-error" || refuse 'push completed, but remote audit failed'
    printf 'promote: git ls-remote %s\n' "$remote"
    # Pull refs and the branches of Dependabot are server state. Print their count, never their individual refs.
    awk -v development="$development" -v branch="refs/heads/$branch" -v prefix="refs/tags/$prefix" '
        $2 ~ /^refs\/pull\// { pulls++; next }
        $2 ~ /^refs\/heads\/dependabot\// { updates++; next }
        $2 != "HEAD" && $2 != branch && index($2, prefix) != 1 {
            foreign++
            if (development) next
        }
        $2 == "HEAD" && development { next }
        { print }
        END {
            printf "server pull refs: %d\n", pulls
            if (updates > 0) printf "branches of Dependabot: %d\n", updates
            if (development) printf "other refs: %d\n", foreign
            else printf "foreign refs: %d\n", foreign
            exit (!development && foreign > 0)
        }
    ' "$work/after" || refuse 'remote has foreign refs; nothing was deleted'
    # Development HEAD may name another branch; the release audit stays strict.
    if [ "$development" -eq 0 ]; then
        head=$(awk '$2 == "HEAD" { print $1 }' "$work/after")
        [ -z "$head" ] || [ "$head" = "$new" ] || refuse "remote HEAD does not name $branch; nothing was deleted"
    fi
fi
