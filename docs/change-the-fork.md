# Bring in a change

This page shows how a change gets into `local-dev`, the development branch, and into which edition it goes from there. You need the development repository. In a clone of a release, read [Contributing](../CONTRIBUTING.md) instead.

## Prepare your clone

Do this one time in each clone, in its root folder:

1. Install [the pinned scanner](secret-handling.md#set-up-the-scan). The hooks refuse each commit without it.
2. Write the names of your private hosts into [`.local/host-values.deny`](secret-handling.md#deny-lists), with the mode 600. Git ignores this file. Without it, the hooks do not find these names.
3. Set up the remotes and the hooks:

	```sh
	sh scripts/setup-remotes.sh && sh scripts/install-hooks.sh
	```

These hooks scan each commit and push for secrets. The hooks of upstream in `.husky/` do not run in this fork, so run `npm run check` yourself.

## Make the change

1. In the root of the main checkout, make a branch in a worktree beside it. Do not put it into `.local/`, because the linter refuses a second root configuration inside the repository.

	```sh
	git worktree add ../pi-roam-wt-<name> -b topic/<name> local-dev &&
	    mkdir ../pi-roam-wt-<name>/.local &&
	    install -m 600 .local/host-values.deny ../pi-roam-wt-<name>/.local/ &&
	    cd ../pi-roam-wt-<name>
	```

2. Stay in the worktree until the merge.
3. Choose the place of the change. A new folder in `apps/roam/plugins/` or in `plugins-local/` causes no conflict with a later version of upstream.
4. If you change a file of upstream, add a row to [Local changes to upstream files](upstream-changes.md). The person who makes the next sync keeps the change because of this row.
5. If you add a plugin or a file that only one edition may have, [choose its edition](choose-an-edition.md).

## Check the change

1. For code, run the check of the repository:

	```sh
	npm ci --ignore-scripts &&
	    sh scripts/core-ci.sh model-data &&
	    npm run check
	```

	The second line takes the model catalog that belongs to the code. Run it again after `npm run build`, because that command takes the live catalog. The live one can lack a model that a test names, and the check then fails.
2. For a plugin, also [run its own check](check-a-plugin.md). `npm run check` does not read `plugins-local/`.
3. When the checks pass, commit the change.
4. Make the tree of the core edition from your commit. Name a folder that does not exist:

	```sh
	sh scripts/promote.sh --edition core --tree <new folder>
	```

	[The check of the core](checks-of-the-core.md) explains each finding. Delete the folder afterwards.

## Merge the change

1. Go back to the main checkout, merge the branch, and push:

	```sh
	cd <main checkout> &&
	    git switch local-dev &&
	    git merge --no-ff topic/<name> &&
	    git push origin local-dev
	```

	Warning: the next step also deletes what Git ignores in the worktree, such as your files in `.local/`. A Pi that reads a plugin from the worktree loses it.

2. Remove the worktree and the branch:

	```sh
	git worktree remove ../pi-roam-wt-<name> && git branch -d topic/<name>
	```

The [edition lists](core-edition.md#files-that-decide) decide which [releases](release.md) get the change.

## Update a package

Dependabot opens pull requests in the repository of the core. Read them as notices. Do not merge one, because the next snapshot would undo the merge. Its checks say whether the update works.

- **An action, a scanner, or a package of a plugin.** Change it on a topic branch of `local-dev`.
- **A package of `packages/` or `apps/`.** It comes with the next [sync of upstream](sync-upstream.md). If the update closes a vulnerability that this fork is open to, do not wait. Change the package on a topic branch, and add a row to [Local changes to upstream files](upstream-changes.md).

After the next release, Dependabot closes a pull request whose update is in it. Close the others by hand.

### Take over a newer hc

Change nothing in `programs/hc/` by hand, because the next run replaces the folder.

1. Run the tests of the new commit in the repository of herdr-core.
2. [Make a worktree](#make-the-change), and copy the source there. Give the full path of the other checkout:

	```sh
	sh scripts/hc-sync.sh <checkout of herdr-core> <commit>
	```

	The script takes only what the build needs. It changes five lines: two examples that name a program that the core leaves out, and three private addresses. It writes a notice into each of these four files, as the license of hc asks. It stops when a text is not there as expected.
3. If hc uses another version of Rust or Zig now, change `scripts/hc-tools` too.
4. Go on with [Check the change](#check-the-change).
