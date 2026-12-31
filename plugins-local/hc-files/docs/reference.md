# Reference

Look up the addresses of the page, its setting, its limits, what it does not show, and where it differs from Git in a shell.

## Addresses

Each address ends with `?app=tenant.hc-files.files`.

| Page | Address |
| --- | --- |
| The terminals | `/` |
| The terminals that work in `/home/me/work` or below it | `/-/~folder/home/me/work` |
| The changes of `t7` against the head commit | `/-/t7` |
| One changed file | `/-/t7/-/changes/head/src/a.ts`, or `index` or `base` in the place of `head` |
| A folder | `/-/t7/-/files/src` |
| A file | `/-/t7/-/file/src/a.ts` |
| A file at its line 12 | `/-/t7/-/line/12/src/a.ts` |
| The timeline | `/-/t7/-/timeline` |

Paths start at the root of the repository. For a terminal in no repository, they start at its folder.

The address with a folder reads no file. It lists the live terminals there, so a link cannot open a folder in which no terminal works.

## The integration branch

The integration branch is the first of these that exists: your own names, the default branch of `origin`, `main`, `master`, `develop`, and `trunk`. If both the local branch and the one of `origin` exist, the page takes the one that the head is nearer to.

To name your own, write `tenant.hc-files.json` into the configuration folder. If you start Pi Roam with `--pi` or `--dir`, add the same option to `pi-roam paths`. Its line `config` names the folder.

```json
{
	"integrationBranches": ["develop"]
}
```

## What is not shown

| What | What you see instead |
| --- | --- |
| A folder on another machine | A line that says so |
| A file whose name, or the name of a folder above it, says that it holds secrets: `.env`, keys, key stores, credentials, and copies of them, such as `.bak`, `.old`, `.backup`, and `~` | The name and the reason, without counts and diff |
| A file that Git ignores, also one that was committed and has left the index | The same. The search leaves it out |
| In **Changes**, a file that was renamed from such a name | The name and the reason, without counts and diff. **Files** and the search check only the name that the file has now |
| Outside a repository, each hidden file, and each file in a folder of secrets such as `~/.ssh` | The name and the reason, without the content |
| What a link outside the folder leads to | The name of the link, and in a diff the path that it names |
| Raw HTML in Markdown | Its text |
| A picture in Markdown | A link, so nothing loads from another place |

The names are in `names.ts`.

## Limits

| What | Limit |
| --- | --- |
| Text of a file | 1 MB |
| Picture | 6 MB |
| Diff | The first 512 KB |
| Changed files | The first 1,000 |
| Changed file with a text diff | 16 MB, or 1 MB for a new file that Git does not track. A larger one counts as binary |
| Changed file with counts | 64 MB. A larger one, and a pipe, is only in the list. Of the new files whose content the page can show, only the first 100 have counts |
| Entries of a folder | The first 2,000 |
| Hits of a search | The first 60 |
| Search outside a repository | About 20,000 files or 3 seconds, without hidden folders and `node_modules` |
| One Git command | 15 seconds |

While it is visible, the page reads the changes, the open diff, and the open file again after 5 seconds, and a folder, a search, and the list of the terminals after 10. If `hc`, Git, or the connection fails, the last answer stays, marked as old with its time.

## Repositories that are not read

The page says that the Git folder **takes its content from another repository** in these cases:

- The repository is a clone made with `--shared` or `--reference`, or has another entry in `objects/info/alternates`.
- `objects`, or an entry directly in it, is a link.
- The `.git` folder has a file `commondir`.
- A linked worktree is not in the folder `worktrees` of its repository.

It also does not read a repository whose `info/attributes` or `info/exclude` is no regular file or is larger than 4 MB, and names that file. The same is true for a split index in a SHA-256 repository.

A `.git` that is a link counts as no repository. So does a `.git` file, if the repository that it names does not name this folder too.

## Where it differs from Git in a shell

- A file of Git LFS, or with another filter, can show as changed, with its raw content.
- In a partial clone, a diff that needs a missing object fails. The page fetches nothing.
- A submodule shows only its commit.
- A file with a new time and the same content is compared again at each read. If it is very large, the read can reach the time limit. In a repository that you trust, `git status` in a shell normally ends this, because it updates the index.
- If `.gitignore` or `.gitattributes` is a pipe, each read of the changes reaches the time limit.
- Git cannot say whether it ignores a path below a link or in a submodule. The page shows only the name of such a file. After 20 such folders in one list, the next one hides the content of all remaining files.
- A file that moved out of such a folder shows as added, without its old name.
