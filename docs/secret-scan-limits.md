# Limits of the scan

This page says what `scripts/scan.sh` cannot find, and which changes make it accept more.

## What the scan does not find

- A host value that is in no list. The lists in the repository have only general rules, so each computer needs its own `.local/host-values.deny`.
- A secret that is encrypted, split over lines, or in an encoding that Betterleaks does not know.
- The content of an archive, in the mode `history`. The scan refuses a tracked archive instead. It does not know every format: an unknown one is read as text.
- The names and email addresses of authors, the messages of tags, and Git notes.
- An address directly after `:`, `-`, or a letter, such as `host:` with an address behind it. The rule leaves these out because version numbers look the same. A version with a space before it, such as `pkg >= <version>`, can give a false finding.
- The upstream files that a merge brings, in the mode `history`. Betterleaks shows no changes for a merge commit. The hook `pre-merge-commit` and the mode `tree` read them.
- A file that somebody committed with `--no-verify`, in the mode `staged`. The hook `pre-push` and the mode `tree` find it.

## What a reviewer must check

The scan cannot notice a bad change of its own rules. A person must read each change of these files:

| Change | What it can hide |
| --- | --- |
| An allowlist or a rule in `.gitleaks.toml` | A secret. It cannot hide a host value |
| A `tag` or `hit` line in `scripts/upstream-base` | Host values. An `archive` line can hide one archive |
| A rule less in `scripts/host-values.regex`, or a value in `scripts/host-values.deny` | A host value |
| `scripts/scan.sh` or a hook | Everything |

A list of forbidden values holds what it forbids. So the scan reports no host value inside the two files `host-values.deny`, but it still looks for secrets there.

## What depends on your computer

- **Your own list.** The scan does not say that it is missing. Only `scripts/promote.sh` requires it.
- **The data in `.git`.** A false `refs/upstream/tags/<tag>` or `refs/replace/*` can name a wrong upstream commit. A scan in a fresh clone does not have these refs.
- **The flags `assume-unchanged` and `skip-worktree`.** They can hide staged content from the mode `tree`. The modes `staged` and `history` read it.
- **Settings of Git.** The scan sets those that it knows to change the output of `git diff`, and reads the content with and without a `textconv` program. It does not check other settings.
- **The program behind `BETTERLEAKS_BIN`.** The scan checks its version, not its content.
- **The range that you give to `history`.** Check the range and the number of commits in the output.

## Why it is so strict

- The rules for secrets accept nothing in the current files. So a person who scans a release with gitleaks and its default rules gets no finding either.
- The default rules of gitleaks skip whole folders by their path, such as `node_modules`, and hide each secret that contains `false` or `null`. This repository takes out both exceptions.
