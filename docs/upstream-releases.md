# Work with releases of upstream

This page shows how you fetch a release of upstream Pi, compare two versions, and remove old refs of upstream. First [set up the remotes](remotes.md#set-up-the-remotes). To merge a release, follow [Take over a new version](sync-upstream.md).

## Fetch a release

Give the tag of the release, for example:

```sh
sh scripts/fetch-upstream.sh v1.12.0
```

The script fetches this one tag with its history into `refs/upstream/tags/`, and prints its commit. It takes `v<X.Y.Z>`, also with a suffix, and `cli@<X.Y.Z>`. `git for-each-ref refs/upstream` lists what you have. The `tag` line of `scripts/upstream-base` names the release that `local-dev` merged last.

## Compare two versions of a file

1. Fetch both releases. The [list of upstream](https://github.com/earendil-works/pi/releases) has the tags.
2. Compare them. This example is for one file, with your tags in place of `<old>` and `<new>`:

	```sh
	git diff refs/upstream/tags/<old> refs/upstream/tags/<new> -- apps/roam/package.json
	```

To list all changed files, use `--stat` and leave out the path. To read one version, use `git show refs/upstream/tags/<new>:apps/roam/package.json`.

## Compare in a small clone

If you only compare files, you can leave out the history. Run this in an empty folder outside of your checkout. Write the path of your checkout and the two tags into the first three lines:

```sh
repo='<repo>'
older='<old>'
newer='<new>'
git init compare && cd compare &&
	sh "$repo/scripts/setup-remotes.sh" &&
	sh "$repo/scripts/fetch-upstream.sh" --shallow "$older" &&
	sh "$repo/scripts/fetch-upstream.sh" --shallow "$newer"
```

`git diff` and `git show` then need the network.

`--shallow` works only in an empty repository, or in one that is shallow already. In a full clone it would cut your own history too, because your branches share commits with upstream. The script refuses it there with exit code 2.

## Remove old refs of upstream

An older clone can have `refs/remotes/upstream/*`, and tags of upstream in `refs/tags/`. `setup-remotes.sh` leaves them there.

Warning: Git can later delete commits and tags that only these refs hold. Only a new fetch from upstream brings them back.

Warning: until the tags are gone, never use `git push --tags`, `--mirror`, or `--follow-tags`. They send the tags of upstream to `origin`. Push each ref by its name.

1. [Fetch each release](#fetch-a-release) that you still need, also an older one that no local branch holds.
2. Check that no local branch follows `upstream`. The command must print nothing:

	```sh
	git for-each-ref --format='%(refname:short) %(upstream)' refs/heads | grep ' refs/remotes/upstream/' || true
	```

3. Delete the old branches of the remote:

	```sh
	git for-each-ref --format='%(refname)' refs/remotes/upstream | xargs -n 1 git update-ref --no-deref -d
	```

4. List the tags that are not of this repository. Read the list before you go on:

	```sh
	git tag -l | grep -v -e '^pre-split-' -e '^portable-v' -e '^core-v'
	```

5. If each tag in the list may go, delete them:

	```sh
	git tag -l | grep -v -e '^pre-split-' -e '^portable-v' -e '^core-v' | xargs -n 1 git tag -d
	```

If `origin` has the same tags, the next `git fetch origin` brings them back. Delete them there in a separate step after a review, or fetch with `--no-tags`.

## Remove the remote upstream

Warning: delete the refs first, as in this block. In a repository that used `--shallow`, the other order leaves missing objects, and then `git gc` fails.

```sh
git for-each-ref --format='delete %(refname)' refs/upstream | git update-ref --stdin &&
	git remote remove upstream
```
