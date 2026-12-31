# Keep secrets out of the repository

`scripts/scan.sh` looks for secrets and for values of private computers before a commit or a push. For modes, levels, and exact rules, see [Reference of the scan](secret-scan.md). For what the scan misses, see [Limits of the scan](secret-scan-limits.md).

## Where a value may stand

| Value | Where it may stand |
| --- | --- |
| A real token, key, or password | In no file of the repository and in no commit message, on any branch |
| A made-up token for a test | Built from parts at run time, as `selftest` in `scripts/scan.sh` does |
| A host value: the domain, private network, host name, or private path of a computer | As a pattern in `.local/host-values.deny`. In the history of `local-dev` and other private branches it gives only a warning. Never in a release |

A release is a commit or a tag of `portable`, `portable-core`, `portable-v*`, or `core-v*`: [Editions](branches.md#editions).

## Set up the scan

Do this in each clone, before your first commit. You need Git 2.24 or later. An older Git runs only some of the hooks, or none, and says nothing.

1. Install [Betterleaks](https://github.com/betterleaks/betterleaks/releases) in the version that `BETTERLEAKS_VERSION` in `scripts/scan.sh` names. Check its checksum, and put the program on `PATH`.
2. If you work on `local-dev`, write [the list of your host values](#deny-lists).
3. Install the hooks. They work in the main checkout and in each worktree:

	```sh
	sh scripts/install-hooks.sh
	```

	If the script says that `core.hooksPath` is already set, look at the value. `npm install` and `npm run build` set `.husky`, a hook that runs `npm run check` and no scan. After a move of the repository, the value is the old path. In both cases, remove the value and run the script again:

	```sh
	git config --local --unset core.hooksPath
	```

	If the value was `.husky`, run this hook yourself. Before each commit, stage your changes and run this command. It can format files and stage them again, so look at the staged changes once more:

	```sh
	sh .husky/pre-commit
	```

4. Check the hooks and the rules. Do not commit or push before both commands end without an error:

	```sh
	sh scripts/install-hooks.sh --check && sh scripts/scan.sh selftest
	```

Repeat steps 3 and 4 after you move the repository, and after a change of `scripts/git-hooks/dispatch`. Git runs no hook and prints nothing when the path in `core.hooksPath` does not exist.

Warning: `git commit --no-verify` and `git push --no-verify` skip the scan.

### Deny lists

Write the values of your computer into `.local/host-values.deny`, one for each line. Git ignores the file, so copy it into each worktree. Without it, the scan knows only the general rules.

- A pattern is literal text, and upper and lower case are the same. A line that starts with `#` is a comment. Quotes and backslashes are not allowed.
- `scripts/host-values.deny` has the same format, but it is in the repository. Never write a value of a real computer there.
- The scan prints the pattern of a finding, so your host value can appear on your screen.

After each change of the list, run `sh scripts/scan.sh selftest`. It must find each pattern.

## When the scan finds something

A finding names the file, the line, and the rule, but not the secret. `(commit message):<line>` is a line of a commit message. `(file names):<n>` is a file whose name has the finding.

1. If it is a real credential, report it and replace it at its service. If it is in a commit already, removing it from the newest file is not enough.
2. If it is a host value, write an example value in its place.
3. If it is a made-up value, build it from parts, or use a plain word. Do the same when a merge of upstream brings one, and add a row to [Local changes to upstream files](upstream-changes.md).
4. If it is an archive, a database dump, or a Git bundle, take it out of the commit.
5. Stage the corrected files, and commit again.

A comment such as `gitleaks:allow` hides nothing.

## Rules for changes

After a change of `.gitleaks.toml`, `scripts/upstream-base`, `scripts/scan.sh`, or a list of host values, run `sh scripts/scan.sh selftest`. The hook `pre-commit` does it for you, except for `scripts/upstream-base` and your own list.

- **Allowlists.** Add an entry only to the section "Released history only" of `.gitleaks.toml`, for an exact made-up value that a release already holds. Write the reason above it. The current files get no exception.
- **No `paths` and no `targetRules`.** A path would hide each later secret in that file. The scan sets `targetRules` itself, so that no allowlist hides a host value.
- **Headers in `.gitleaks.toml`.** Use only `[[rules]]`, `[[rules.allowlists]]`, and `[[allowlists]]`, each alone on its line. The scan stops at another spelling.
- **A rule in `scripts/host-values.regex`.** It has a name, a sample, and a regular expression. The head of the file describes the format. The file must hold no address.
- **A new version of the gitleaks rules.** Take `config/gitleaks.toml` of that version, and apply the differences that the head of `.gitleaks.toml` lists.

## Upstream content

The scan accepts [host values that upstream Pi has in its own files](secret-scan.md#upstream-content-that-the-scan-accepts). After you merge a new upstream version, bring `scripts/upstream-base` up to date:

1. [Fetch the tag](upstream-releases.md#fetch-a-release) if you do not have it. Without the ref `refs/upstream/tags/<tag>`, the scan stops while the file differs from `HEAD`.
2. Write the tag and its commit into the `tag` line. When the ref names another commit, the scan stops.
3. Replace the file with the output of `scripts/scan.sh baseline`. Keep the `hit` line of `apps/p2`, which `baseline` does not write. A published release still has its file.
