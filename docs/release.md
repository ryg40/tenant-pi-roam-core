# Make a release

This page shows how you copy `local-dev` to the release branch of an edition, tag it, and push it. The commands are for the core edition. For the full edition, leave out `--edition core`, and write `portable`, `portable-v`, and `shared` in place of `portable-core`, `core-v`, and `shared-core`.

## Before you begin

- [Your clone is prepared](change-the-fork.md#prepare-your-clone), with the scanner and `.local/host-values.deny`. Run all commands in the root of its main checkout.
- `local-dev` holds each change of the release, and you pushed it to `origin`.
- Your checkout is clean and has the whole history. No worktree has `portable-core` checked out.
- Node is on `PATH`.

For each release after the first one, your clone also needs the [release remote](remotes.md#set-up-the-remotes) and the published chain. Without the chain, `promote.sh` starts a new one, which cannot replace the published one. Get the chain:

```sh
git fetch shared-core refs/heads/portable-core:refs/heads/portable-core 'refs/tags/core-v*:refs/tags/core-v*'
```

Go on only when the command ends without an error. A line with `rejected` means that your clone has a release that nobody published, or another chain.

## Write the version into the pages

No script does this step. The full edition does not need it. Change these pages as [Bring in a change](change-the-fork.md#make-the-change) says, and come back after the merge:

- `README.core.md`: the tag in the clone command under "Install", and the section "New in core-vX.Y.Z". For a new repository, also write its address and its name into the lines `git clone` and `cd`.
- `docs/update.md`: the sentence that names the newest version and the one before it. Check the versions in the warnings, but keep a limit that names an old version.

## Make the release on your computer

1. Run all checks. Without `--version`, the command writes nothing. It reads the tip of `local-dev`, whatever branch you are on.

	```sh
	sh scripts/promote.sh --edition core
	```

	Go on only when it prints `promote: dry run`. [The checks of the core](checks-of-the-core.md) explains each finding.
2. Write the branch `portable-core` and the tag. The version must be higher than that of each earlier tag of this edition.

	```sh
	sh scripts/promote.sh --edition core --version X.Y.Z
	```

## Publish the release

For the first release of the core, go on with [Set up a repository](new-release-repository.md). For the first release of the full edition, make an empty repository, and connect it as [Set up the remotes](remotes.md#set-up-the-remotes) says.

1. Show the plan. This command changes nothing on the server:

	```sh
	sh scripts/promote.sh --edition core --tag core-vX.Y.Z --push shared-core --dry-run
	```

2. Get approval for the printed plan. If the release or the server changes after that, start again with step 1.

	Warning: the next step publishes the release. Everybody who can read the repository can then copy it.

3. Push the branch and the tag:

	```sh
	sh scripts/promote.sh --edition core --tag core-vX.Y.Z --push shared-core
	```

	Before the push, the command refuses a repository with a release of the other edition. After the push, it reports each other branch or tag there as a failure, except pull requests and the branches of Dependabot. It deletes nothing. [Push a release](remotes.md#push-a-release) describes the option for a repository with other branches.
4. For the core, wait until the workflow **Core checks** is green at GitHub. [The workflows](checks-of-the-core.md#workflows) says what it checks.
