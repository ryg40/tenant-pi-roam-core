# Take over a new version of upstream Pi

This page shows how you merge a release of upstream Pi into `local-dev`. [Local changes to upstream files](upstream-changes.md) says which files this fork changed and why. Keep it open while you resolve conflicts.

You need a clone of the development repository that is [prepared](change-the-fork.md#prepare-your-clone), with a clean main checkout. Use one shell for all steps, in the root of that checkout, because later steps use `$tag`.

## Merge the release

1. List the newest releases:

	```sh
	git ls-remote --tags --refs upstream 'v*' | sort -t/ -k3 -V | tail -5
	```

2. Fetch one, and merge it on a branch of its own:

	```sh
	tag=vX.Y.Z
	sh scripts/fetch-upstream.sh "$tag" &&
	    git switch -c "sync/$tag" local-dev &&
	    git merge --no-ff --no-commit "refs/upstream/tags/$tag"
	```

3. Resolve each conflict, and keep each change that [the table of local changes](upstream-changes.md) names. Some rows ask you to compare whole folders, also without a conflict.
4. Look for new code that this fork must not have:

	- new uses of `radius` and `DEFAULT_RADIUS_GATEWAY` ([Radius](radius.md))
	- the Google sign-in client of upstream ([Terms of upstream](branches.md#terms-of-upstream))

## Write the new base

1. In `scripts/upstream-base`, write the new tag and its commit into the line `tag`. This command prints the commit:

	```sh
	git rev-parse "refs/upstream/tags/$tag^{commit}"
	```

2. Compare the lines `archive` with the test databases of the new tree. Keep the lines `archive` and `hit` of files that upstream removed, as long as a published release has these files. The scan of the history reads them.
3. Make the other `hit` lines again:

	```sh
	sh scripts/scan.sh baseline >.local/upstream-base.new &&
	    mv .local/upstream-base.new scripts/upstream-base
	```

	The command leaves out the `hit` lines of removed files. Put them back from `git show local-dev:scripts/upstream-base`.
4. Take the new hashes of the installer and of the `pi-env` programs:

	```sh
	sh scripts/pin-upstream-build.sh
	```

5. Read what changed in the installer, `https://pi.dev/roam/install.sh`, before you commit the hashes. It runs with the rights of each person who installs the fork.

## Check and merge

1. Stage the files that you resolved and changed, each by its path. Scan the tree, and commit. [Secret handling](secret-handling.md) explains the known findings.

	```sh
	sh scripts/scan.sh --level fail tree && git commit
	```

2. Build and check, with the model catalog that belongs to the code. `npm run build` would take the live one and can change tracked files.

	```sh
	npm ci --ignore-scripts &&
	    sh scripts/core-ci.sh model-data &&
	    npm run build:offline &&
	    npm run check
	```

3. Commit your repairs, if you made any. Then do step 4 of [Check the change](change-the-fork.md#check-the-change), and come back. The command stops at a new workflow of upstream until `scripts/editions/core.txt` lists it.
4. When both checks pass, merge the branch, and push:

	```sh
	git switch local-dev &&
	    git merge --no-ff "sync/$tag" &&
	    git branch -d "sync/$tag" &&
	    git push origin local-dev
	```

5. [Build and install](install.md) the new version.
