# Files of hc

For each terminal of `hc` (herdr-core) on this machine: its folder with the repository, the branch and the worktree, the Git changes, the files, and a timeline of the prompts of its session. It is **read only**: nothing here edits, stages, commits or sends. Only an owner of the Pi can read it. An owner opens it with the folder icon in the title bar.

It takes the place of the panels of Herdr for the files, the changes and the timeline.

## Addresses

Each one ends with `?app=tenant.hc-files.files`.

| Page | Address |
| --- | --- |
| The terminals | `/` |
| The terminals that work in `/home/me/work` or below it | `/-/~folder/home/me/work` |
| Changes of `t7` against the head commit | `/-/t7` |
| One changed file | `/-/t7/-/changes/head/src/a.ts`; in place of `head` also `index` or `base` |
| A folder | `/-/t7/-/files/src` |
| A file | `/-/t7/-/file/src/a.ts` |
| A file at its line 12 | `/-/t7/-/line/12/src/a.ts` |
| Timeline | `/-/t7/-/timeline` |

The address with a folder reads no file of it. It lists the live terminals there, with links followed, and each leads to the changes and files of its own folder. Without one the page says so, also for a folder that is not there. So a link cannot open a folder that no terminal works in.

Paths start at the root of the repository, or at the folder of the terminal when it is in no repository. Another plugin makes the first link with `homePath(address.split("/"), plugin("tenant.hc-files").app("files"))` and `useLinkHref()`.

The page links to `tenant.hc-terminal` and `tenant.hc-chat`. `useTerminalPath` in `route.ts` and `useChatPath` in `hc-chat.ts` are the only places that know the form of those addresses. Without the plugin, there is no link.

## What it needs

- `hc` and `git` on the `PATH` of the Pi.
- For the timeline only: the plugin `tenant.hc-chat` 0.6.0 or newer, which reads the sessions. Without it the timeline says so, after some seconds when that plugin is older, and the rest works.

Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, `hc` gets the socket `<state>/herdr-core/<session>/<session>.sock` as `HC_SOCKET`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. A `socket` in hc's `config.toml` is not read then. When the page says that hc gives no answer, set `HC_SOCKET` for the Pi's server.

The setting is optional. It is in `tenant.hc-files.json` in the configuration folder of the Pi (`pi-roam paths`):

```json
{
	"integrationBranches": ["develop"]
}
```

- `integrationBranches`: the first of these branches that exists is the integration branch. After them come the default branch of `origin`, `main`, `master`, `develop` and `trunk`. The local branch or the one of `origin` counts, whichever the head is nearer to.

## What it shows

- **Changes:** the working files against the index, the head commit, or the commit where the branch left the integration branch. New files are in each of them. Diffs are unified and wrap, with the colors of the language and the changed words marked. A line number leads to that line of the file.
- **Files:** one level of the folder at a time, and a search by name over all files that Git does not ignore. Text has colors and line numbers. Pictures show as pictures, and Markdown as it reads or as its source. Raw HTML in Markdown is text, and a picture in it is a link, so nothing loads from another place.
- **Timeline:** one row for each prompt, the newest first, with its time, its sender when it came by `hc send`, the tool calls and the start of the last answer. A row leads to the chat.

The page asks again each 5 seconds for the changes, the open diff and the open file, and each 10 seconds for a folder, a search and the terminals. It asks only while it is visible. When a read fails, the last answer stays and is marked as old, with its time.

## What is not shown

- A folder on another machine. The page says so.
- A file whose name says that it holds secrets (`names.ts`: `.env`, keys, key stores, credentials), a copy of such a file (`.bak`, `.old`, `.backup`, `~`), and a file that Git ignores. They have their name and the reason, and no content, no counts and no diff. This is also so for a file that was committed and is ignored since it left the index, and for a rename from such a name. Outside a repository each hidden file counts as one with secrets, and so does each file of a folder of secrets, as `~/.ssh`. Names are the only sign: a secret in a file with a usual name shows.
- Anything outside of the folder. A link that leads out has its name, and in a diff the path that it names.
- The counts and the diff of a changed file over 64 MB, or of one that is a pipe now. It is in the list. A changed file over 16 MB counts as binary.
- Text over 1 MB, pictures over 6 MB, the rest of a diff after 512 KB, changed files after the first 1000, entries of a folder after the first 2000, hits of a search after the first 60.

## The folder is not trusted

A repository can name programs in its configuration, and Git starts them for a plain `git diff`. `repository.ts` turns them off for each command: hooks, pager, external diffs, text converters, filters, file system monitors and transports. It also finds the repository itself and does not look into submodules.

- **No write and no lock:** `git diff` writes the index again when a file has a new time, also with `--no-optional-locks`. So each read uses a copy of the index in a folder `hc-files-index-…` of the system's temporary folder, which only the user of the Pi can open. It goes away after the read, after an error and when the server ends. After a `SIGKILL` or a power loss it stays, and may be deleted. The parts of a split index are joined in that copy.
- **Memory:** each Git command has 1 GiB of data at most (`ulimit -d` of `/bin/sh`). On a system that does not know or enforce this limit, only the time limit of 15 seconds and the checks of the next point hold.
- **Files that Git reads whole:** `core.attributesFile` and `core.excludesFile` count as empty when they name no regular file, or one over 4 MB. `diff.orderFile` is off. With such an `info/attributes` or `info/exclude` the repository is not read, since no setting turns these off, and the page names the file.
- **Another repository's content:** a `.git` folder with a file `commondir`, a linked worktree that is not in the `worktrees` folder of its repository, a link in the place of `objects` or of a folder or file directly in it, and an `objects/info/alternates` that is not empty are refused, and the page says so. This is also so for a clone made with `--shared` or `--reference`: nothing tells it from a folder that wants to show the files of another one. Links deeper in `objects`, to a single object or pack, are not looked for.

This has effects that differ from Git in a shell:

- Files of Git LFS, and others with a filter, can show as changed with their raw content.
- In a partial clone, a diff that needs a missing object fails. Nothing is fetched.
- A submodule shows as its commit only.
- A file with a new time and the same content is compared again with each read, because the copy of the index is not kept. After a `git status` in a shell it is not. When it is very large, the read can end at the time limit.
- A pipe with the name `.gitignore` or `.gitattributes` stops each read of the changes at the time limit.
- Git cannot say if it ignores a path below a link or in a submodule, as a file of a folder that became one of them. Such a file is not shown, with this reason. A file that moved out of such a folder shows as added, without its old name and content. After 20 such folders in one list, each path that is left has this reason too.
- A split index in a SHA-256 repository is not read, and the page says so. Without a split index such a repository works.
- A `.git` file counts only when the repository that it names also names this folder. A `.git` that is a link counts as none.

## Where the programs differ from what one expects

- `git check-ignore` refuses `--literal-pathspecs`. So its paths go in with `./` in front.
- `hc` starts a core when none runs. With a folder for its state that cannot be made, it does not, and the page says that hc gives no answer.
- The timeline has the last 30 turns of a session. The page says how many turns are before them.

## Sources of copied parts

- `patch.ts`, `word-diff.ts` and the way of `diff-view.tsx`: `apps/roam/plugins/vcs`. That review needs a Pi session and is not exported.
- `wire.ts`: `plugins-local/hc-chat`.
- The switches in `repository.ts` and the reading of Git's output in `changes.ts`: `apps/roam/plugins/git`.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it. `npm run test:server` starts hostile programs only inside its own temporary folder.
