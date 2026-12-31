# Git remotes

To fetch or compare versions of upstream Pi, see [Work with releases of upstream](upstream-releases.md).

## Which remote gets what

| Remote | Repository | Gets |
| --- | --- | --- |
| `origin` | The repository from which you clone | Your development branches, only when the repository is private |
| `upstream` | `https://github.com/earendil-works/pi.git` | Nothing. You only fetch from it |
| `shared`, optional | The release repository of the full edition | `portable` and the tags `portable-v*` |
| `shared-core`, optional | The release repository of the core edition | `portable-core` and the tags `core-v*` |

A release repository can be public. It must never get `local-dev`, `topic/*`, `sync/*`, or the tags `pre-split-*` and those of upstream, because their history holds [host values](secret-handling.md#where-a-value-may-stand). The release branches are snapshots without that history: [Editions](branches.md#editions).

## Set up the remotes

A clone does not copy the settings of its remotes. Do this in each new clone. If a command fails, repair the cause before the next step.

1. Look where a push to `origin` goes:

	```sh
	git remote get-url --push --all origin
	```

	Warning: the hooks do not stop a development branch on its way to `origin`. If you cloned a release repository, close this way, or give the address of a private repository in place of `DISABLED`:

	```sh
	git remote set-url --push origin DISABLED
	```

2. Install [the hooks](secret-handling.md#set-up-the-scan). Without them, nothing scans or refuses a push.
3. Create or repair `upstream`:

	```sh
	sh scripts/setup-remotes.sh
	```

4. If you push releases, name each release repository. Use one repository for each edition, and the same host name in every URL of it. Before you create `shared-core`, bring each open worktree to a branch with the hook of today. An older hook lets `portable` go there.

	```sh
	SHARED_URL=https://github.com/<account>/<repo>.git sh scripts/setup-remotes.sh
	SHARED_CORE_URL=https://github.com/<account>/<repo>-core.git sh scripts/setup-remotes.sh
	```

5. Check the settings. Give the same addresses again, because without them the check accepts any address. Leave out the variable of a repository that you do not have:

	```sh
	SHARED_URL=https://github.com/<account>/<repo>.git SHARED_CORE_URL=https://github.com/<account>/<repo>-core.git sh scripts/setup-remotes.sh --check
	```

	The command changes nothing, and ends with exit code 1 when a setting is wrong. It does not check the address of `origin`.

The script prints each setting that it changes, with the old and the new value. It never changes `origin` and deletes no ref. In a URL it hides the credential.

| Variable | Use |
| --- | --- |
| `UPSTREAM_URL` | A mirror of upstream. Set it for each call of `setup-remotes.sh` and `fetch-upstream.sh` |
| `SHARED_URL`, `SHARED_CORE_URL` | The release repository. Without the variable, the script accepts that the remote is absent |
| `SHARED_REMOTE`, `SHARED_CORE_REMOTE` | Another name for the remote. The name can have letters, digits, `.`, `_`, and `-`. The script refuses the names of the other remotes and of the release branches |

## Push a release

First [make the release](release.md) in your clone. The steps show the full edition. For the core edition, add `--edition core` to each call, and use the tag `core-vX.Y.Z` and the remote `shared-core`.

Your checkout must be clean, the tag must be at the tip of the release branch, and no worktree may have that branch checked out.

1. Show the plan. The command runs all checks and changes nothing on the remote:

	```sh
	sh scripts/promote.sh --tag portable-vX.Y.Z --push shared --dry-run
	```

2. Compare the URL and the refs of the plan with the release that you want. Then get approval for the plan.
3. Directly before the push, repeat step 1. If the plan is not the approved one, get approval again.

	Warning: the next command does not wait after it prints its plan, and does not compare it with the approved one.

4. Push with the same call, without `--dry-run`:

	```sh
	sh scripts/promote.sh --tag portable-vX.Y.Z --push shared
	```

After the push, the command lists the refs on the remote. It fails when the remote has other refs than those of the release, or when its `HEAD` is at another commit. The push has happened then, and the command deletes nothing. Refs of pull requests and branches of Dependabot are only counted. If the repository also holds private development branches, add `--development-remote` to both calls. The other refs are then only counted too.

## The push guard

The hook `pre-push` guards each remote, except a remote with the name `origin` or `upstream` that is not for the core. A release remote takes only the refs in the table [Which remote gets what](#which-remote-gets-what). Any other remote, and a URL on the command line, takes only `portable` and `portable-v*`. The hook refuses the whole push when one ref does not fit, and prints a line for each such ref:

```text
pre-push: refused: push of refs/heads/local-dev to 'shared'; this remote takes only refs/heads/portable and refs/tags/portable-v*
```

For each release ref, on every remote, these rules hold too:

- The remote is readable, and holds no release of the other edition.
- Each commit is of the edition. A core commit has the line `Edition: core`, and the tip of a core ref passes `scripts/edition-check.mjs`.
- No commit holds `apps/roam-android/` or a path of its `scripts/editions/local-only.txt`.
- A tag is the one that `promote.sh` wrote.
- [The scan](secret-scan.md#hooks) finds nothing. If the repository has a `scripts/public-check.sh`, that passes too.

The guard has these limits:

- `git push --no-verify` skips it, and so does a branch that never had the scan.
- When `origin` is a release repository, the guard lets each branch through, and only the rules for release refs hold. If the core release remote has the same push address, the guard lets only the refs of the core through.
- It reads only the name of the ref on the remote. After `git push shared local-dev:portable`, the edition check and the scan of the whole history have to find the mistake.
- It lets you delete a release branch: `git push shared :portable`.
- It does not know the edition of an empty repository behind a name that it cannot resolve, such as an alias in `~/.ssh/config`. It then takes the repository for the full edition.

## What the settings do

| Setting | Effect |
| --- | --- |
| `pushurl = DISABLED`, for `upstream` | A push fails, because no repository has this name. Do not make a folder `DISABLED` in the checkout |
| `fetch = +refs/upstream-none/*:refs/upstream/none/*`, for `upstream` | A plain `git fetch upstream` loads nothing |
| `tagOpt = --no-tags`, for each | Tags of others do not enter `refs/tags/`, from which a push of all tags would send them on |
| `fetch` of a release remote | A plain fetch reads only the release branch |
| `push` of a release remote | A plain `git push shared` sends only the release branch and its tags. Use `promote.sh`, because it also checks them when the hook is missing |
| `pushurl` of a release remote | It is the same as `url`, so an older setting cannot send a push to another server |
