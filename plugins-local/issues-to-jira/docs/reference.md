# Reference of Issues to Jira

Look up the configuration file, what a model gets, and the limits.

## The configuration file

[Write the file](set-up.md#write-the-file) shows an example of `tenant.issues-to-jira.json`. It can have comments. Each entry of `trackers` has the host as its name.

| Key | Value |
| --- | --- |
| `kind` | `"github"`, or `"forgejo"` for Forgejo and Gitea |
| `api` | The address of the API, with `https`. For this computer, `http` works too |
| `key` | `"$NAME"` of the variable with the key. Optional |

The plugin never asks a host without an entry, except `github.com` for public repositories.

For a remote of the repository with documents, the port can belong to the host. If its address begins with `https://` or `http://`, add a port that is not the usual one: `git.example.com:8443`. Leave out 443 for `https`, 80 for `http`, and each port of SSH.

## What a model gets

Only **Let an agent write** uses a model: the default one in Settings, under **Session defaults**. Its provider gets the title, the labels, the address, and at most 60,000 characters of the text of the issue. It also gets the text of the type.

## Limits

| What | Limit |
| --- | --- |
| Issues of a repository | The newest 1,000 open and 1,000 finished ones. At GitHub, pull requests count too |
| Drafts | 200, and 50 in one press. The oldest drafts with a ticket make room. Without one, remove a draft first |
| Text of a draft field | 30,000 characters. A longer issue is cut, with `…` at that place |
| Epics to choose from | The 50 that changed last |
| Time for a Git command, with its hooks | 60 seconds |

- The folder of a space is that of its terminal that you used last.
- The links between issues and tickets are only in this Pi. A ticket that somebody deletes in Jira stays linked until you unlink it.
- The card shows a link for an image, so nothing loads from a host that the writer of the issue chose.
