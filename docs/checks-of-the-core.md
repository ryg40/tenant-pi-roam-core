# The checks of the core edition

This page explains each finding of `scripts/edition-check.mjs`, says how to allow a right one, and lists the workflows that check a release at GitHub.

`promote.sh --edition core` makes the core tree in a scratch repository and runs this check on it. Then `scripts/scan.sh` looks for secrets and host values. The release branch and the tag change only when all checks pass. To check a local release against the commit from which it comes, run `node scripts/edition-check.mjs portable-core --source <source commit>`. The message of the release commit names the source commit.

## Findings that stop a release

| Finding | The cause |
| --- | --- |
| `edition-mark` | `scripts/editions/edition` does not say `core` |
| `listed-path` | A path that must leave is in the tree |
| `list-no-match` | An entry of `core.txt` matches no file |
| `swap` | A side of a swap is in a second line, the sides are in two folders, or a file still has the content of the full edition |
| `js-import` | A string in a code file starts with `./`, `../`, or `plugins-local/` and names a removed file, or a file names the core side of a swap |
| `plugin-requires` | A plugin of the core names a removed plugin in `requires` |
| `plugin-table` | A plugin of the core has no row in [Local plugins](branches.md#local-plugins) with the edition `core`, or a removed one has a row there |
| `removed-name` | A file names a removed plugin by its folder, its name `tenant.<name>`, its configuration file, its title of two or more words, or a pattern of `core-names.txt` |
| `default-off` | A plugin of `core-off.txt` is not off |
| `workflow` | A file in `.github/workflows/` is not named `core-*.yml`. Add a new workflow of upstream to `core.txt` |
| `tracker-reference` | A line names an issue, a ticket, a pull request, a planning map, or a decision of a private tracker |
| `machine-path` | A line has the home folder of a person or of the administrator, or a folder of one host. Sample names such as `/home/me` and `/home/ada` are good |
| `host-record` | A line dates a piece of work on one host, for example with "checked" or "measured" and a date |
| `secret-form` | A text has the form of a Google key, a private key, or an HTTP Basic value. GitHub refuses such a push, also for a made-up value |
| `stale-allow` | An entry of `core-allow.txt` matches no finding |

`removed-name` and `secret-form` read each file, also those of upstream. In `local-only.txt`, `removed-name` lets the path entries pass, because the push guard needs them. The three findings `tracker-reference`, `machine-path`, and `host-record` read only the lines that this fork added.

`promote.sh` itself refuses `plugins-local/README.md` for a mark `†` at a wrong place, for an unmarked line that names a removed plugin, and for other words in the sentence that explains the mark.

## Findings that are only reported

- `names-harness`: a file of this fork names one of the two programs that [the core leaves out](branches.md#editions).
- `own-path`: a file names a removed file of its own plugin without `./`.
- `stale-allow`, for an entry of the kind `names-harness`.

## Repair or allow a finding

- **A line that a reader outside must not get.** Write the lasting fact in its place. Write an issue of upstream as `earendil-works/pi#<number>`, which passes.
- **A line that is right as it is.** Only `tracker-reference`, `machine-path`, `host-record`, `names-harness`, and `js-import` take an exception. Add an entry to `core-allow.txt`. Its target is the code at the end of the finding. When the line changes, its code changes too, and the line needs a new review. For `js-import`, the target is the string itself, with `%20` for each space. A finding that names a side of a swap takes no exception, so repair it.
- **A file that is about the two programs as a whole.** The target can be the pattern of `core-words.txt`. Later uses of the name in that file are then not reported.
- **`secret-form`.** Put the value together at run time.

## What no rule finds

Read each new file yourself for these:

- the key of a ticket without a word before it, for example `ABC-12`
- the name of a person, an account, a domain, or a host. Put such a value into `.local/host-values.deny`
- a date with the month as a word, or a date in another line than its word
- a path of a computer outside the folders above, or a path that a program puts together from parts
- a file with a NUL byte

## Workflows

The core has only its own workflows. They run for a push to `portable-core` and for a pull request to it. In the repository of the full edition they do nothing. They use no secret and have only read rights to the code. Each action is pinned to a commit, and each scanner to a checksum in `scripts/core-ci.sh`.

| Workflow | Job | What it does |
| --- | --- | --- |
| `core-checks.yml` | `checks`, Linux | The check of the core tree, the script tests of this fork, `npm run check`, a build, a start of the server with the plugins except `kit`, and the check of each plugin |
| `core-checks.yml` | `security`, Linux | The scan of the tree and of all snapshots, `zizmor` for the workflows, and the signatures and known vulnerabilities of the packages |
| `core-checks.yml` | `macos` | The script tests with the shell programs of macOS. It does not run for a pull request |
| `core-codeql.yml` | `analyze`, Linux | CodeQL, only while the repository is public, because its license excludes private code |

The job `security` cannot know your host values, because `.local/host-values.deny` is not in the repository. `promote.sh` scans for them before the push.

## Run a step by hand

You need a clean clone of a release, or a tree of `promote.sh --tree`, and Node 26.15.1 or newer. The step `plugins` also needs Chromium or Google Chrome. The step `server` refuses while `hc` is on `PATH`.

```sh
sh scripts/core-ci.sh tree
npm ci --ignore-scripts
sh scripts/core-ci.sh model-data
CI=1 npm run check
sh scripts/core-ci.sh release /tmp/core-release
sh scripts/core-ci.sh plugins /tmp/core-release
sh scripts/core-ci.sh server /tmp/core-release
```

The step `tree` fetches the release of upstream that the fork is based on. Without that release, `edition-check.mjs` reads only `plugins-local/` for the lines of this fork.
