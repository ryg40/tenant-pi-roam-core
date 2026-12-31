# Reference of the scan

This page lists what `scripts/scan.sh` finds, its modes, its levels, what it accepts, and when a hook runs it. To set it up or to correct a finding, see [Keep secrets out of the repository](secret-handling.md).

## Findings

| Finding | Source of the rules | Result |
| --- | --- | --- |
| Secret | `.gitleaks.toml` | Always fails |
| Host value | `scripts/host-values.deny`, `.local/host-values.deny`, and `scripts/host-values.regex` | Fails at the level `fail`, and is a warning at the level `warn` |
| Policy | A file that [the scan refuses](#files-that-the-scan-refuses) | Always fails |

The rules for host values are `host-value-<n>` for the list in the repository, `host-value-local-<n>` for your own list, and `host-value-<name>` for the regular expressions.

## Modes

| Command | Reads |
| --- | --- |
| `scripts/scan.sh tree` | The tracked files in the working tree, their staged content, and their names |
| `scripts/scan.sh staged` | The staged changes and their file names |
| `scripts/scan.sh history [<range>]` | Each commit of a range of `git log`, with its message and its file names. Without a range, it reads `HEAD` without the commits of upstream |
| `scripts/scan.sh all` | `tree`, then `history` without a range |
| `scripts/scan.sh image <image>` | All files of a local Docker image. It needs Docker, and starts no container |
| `scripts/scan.sh selftest` | Its own samples. Each rule for a host value and each made-up token must give a finding |
| `scripts/scan.sh baseline` | The files of upstream. It prints a new `scripts/upstream-base` |

- The exit code is `0` when nothing fails, `1` for a finding that fails, and `2` when the scan could not run to its end. A host value at the level `warn` also gives `0`, so read the output. A missing Betterleaks, or another version, gives `2`.
- The modes `tree` and `staged` read archives 3 levels deep. `history` does not read into an archive.
- The modes decode encoded text, such as Base64, up to 5 times.
- `tree` does not read untracked files.
- `image` accepts nothing, so it can report test keys of installed packages. The form `image <image> <base>` ends with exit code 2 here, because it needs a `uv.lock`.

| Variable | Use |
| --- | --- |
| `BETTERLEAKS_BIN` | The name or path of Betterleaks |
| `SCAN_REF` | The ref that sets the level, for example `refs/tags/core-v0.1.0` |
| `SCAN_EXCLUDE_UPSTREAM` | With `1`, `history` leaves out the commits of upstream also from a range that you give |
| `SCAN_NAME_PREFIX` | The start of the name of the container that `image` makes |

## Levels for host values

The level is `fail` for the branches `portable` and `portable-core`, for a tag `portable-v*` or `core-v*` at `HEAD`, and for the mode `image`. Everywhere else it is `warn`. `--level fail` or `--level warn`, before the mode, sets it for one run:

```sh
sh scripts/scan.sh --level fail tree
```

## Addresses that count as host values

`scripts/host-values.regex` finds the private ranges 10/8, 172.16/12, and 192.168/16, the shared range 100.64/10, and the private IPv6 range that starts with fc00 and has 7 fixed bits. Loopback addresses and addresses for documentation give no finding.

A version number can look like an address. So `pkg==10.2.3.4`, `v10.2.3.4`, `image:10.2.3.4`, and `10.2.3.4.dev0` give no finding. An address after a space, a quote, `@`, a single `=`, or `//` does.

## Files that the scan refuses

| Tracked file | Reason |
| --- | --- |
| `.gitleaksignore`, `.gitleaksbaseline`, `.betterleaksignore`, `.betterleaksbaseline`, in any folder | It can hide a finding |
| A file in `.local/` | The folder holds the values of one computer |
| An archive, a database dump, or a Git bundle | Its content is compressed or binary |

The scan knows the last kind by the extension or by the first bytes. The function `classify` in `scripts/scan.sh` lists both.

## Upstream content that the scan accepts

`scripts/upstream-base` names the release of upstream that `local-dev` merged last, and its commit. A host value that a rule of the repository finds is accepted in these cases:

- The file is equal to the file at the same path in that commit.
- The file is changed, but the line with the finding is also in the upstream file at that path.
- Your clone does not have that commit, and the path and the line match a `hit` line of `scripts/upstream-base`.

An upstream archive is accepted when its content and its path match an `archive` line. A value of your own list and a secret are never accepted this way. The last lines of the output count what was accepted. After a merge of upstream, [bring the file up to date](secret-handling.md#upstream-content).

## Values that only the mode history accepts

The section "Released history only" at the end of `.gitleaks.toml` accepts exact test values. Old releases hold them, and a commit cannot change. Remove the section when no release ref holds these commits any more.

| File | Values | Findings in a chain | Reason |
| --- | --- | --- | --- |
| `apps/p2/test/p2/devices.test.ts`, `tui-login.test.ts` | A cookie name and a fixture word | 2 | Made-up test values |
| `apps/p2/test/p2/fetch.test.ts` | The key of a self-signed certificate for localhost | 1 | Upstream uses it only for this test |
| `packages/ai/test/data/json-test-suite.json` | Three Base64 JSON cases | 3 | Public test cases for JSON |
| `packages/chord/test/schema/stored/archive.jsonl` | Three record IDs | 6 | IDs of a stored test database |
| `packages/chord/test/node/http/upgrades.test.ts` | The WebSocket nonce of RFC 6455 | 1 | A published sample value |

When you add a value to the section, add it to this table.

## Hooks

| Hook | What it does |
| --- | --- |
| `pre-commit` | Runs `staged`. After a change of the rules in the repository, it runs `selftest` first |
| `pre-merge-commit` | The same, for a merge without a conflict |
| `pre-push` | First [the push guard](remotes.md#the-push-guard). Then it runs `history` for the new commits of each ref, at the level of the remote ref. For a new release ref, it reads the whole history |

`scripts/install-hooks.sh` copies one small script for each hook into `scan-hooks/` of the Git folder, and sets `core.hooksPath` to it. Each worktree then uses the hooks and the scan of its own branch. `--uninstall` takes both away.

| The branch | Result |
| --- | --- |
| Has the hook and the scan | The scan runs |
| Has them in the index or in `HEAD`, but not in the working tree | The commit, merge, or push stops |
| Has only an older `pre-commit` | A merge uses that hook |
| Never had them | No scan. The hook says so |

## The scan in a release and in CI

`scripts/promote.sh` needs a `.local/host-values.deny` with at least one pattern when the clone has a ref of `local-dev`. Before it writes a release, it scans the tree and the new commits at the level `fail`. When a check fails, no release ref changes. [Push a release](remotes.md#push-a-release) has the steps for the push.

In a core release, the workflow `core-checks.yml` runs the scan: [Workflows of the core](checks-of-the-core.md#workflows). The development repository has no workflow for it.

Warning: the scan runs code of the repository. Use a disposable runner for a pull request from a stranger.

For a CI of your own, use a checkout with the full history. Keep the `&&`, because `history` does not see each finding of `tree`:

```sh
sh scripts/scan.sh --level fail tree &&
	SCAN_EXCLUDE_UPSTREAM=0 sh scripts/scan.sh --level fail history HEAD
```
