# Worktrees

Shows the Git worktrees of a project, makes a new one and removes one, as the dialogs of Herdr do. Only an owner sees it; the server refuses each other person and each session's agent.

It works with this computer only: the machine on which the Pi runs. Folders of other machines of hc are not there.

- **Projects** `/?app=tenant.worktrees.worktrees`: the repositories in which a terminal of hc, a session or a project of this Pi works, and a field for the folder of another one.
- **Project** `/-/~folder/<path>?app=tenant.worktrees.worktrees`: the worktrees of the repository that holds the folder. The address of a worktree or a subfolder leads to its project.
- **Title bar**: a link to the projects. With `tenant.bar` it is behind the button "Pages".

The page reads every 15 seconds while it is visible, and nothing is read while no page is open.

## The list

For each entry of `git worktree list`: the folder, the branch or the commit, whether it is the main checkout, locked, or without its folder, and who works there. Then two counts:

- the changed and new files;
- the commits that its upstream does not have. Without an upstream: the commits that the branch of the main checkout does not have.

The page says so when Git gives no count.

While the page reads, Git starts no program of the repository: hooks, file system monitors, filters and transports are off. Two results of that:

- A file with a filter, as of Git LFS, can count as changed although it is not. Such a worktree cannot be removed here.
- Changes inside of a submodule do not count. Git itself refuses to remove a worktree with a submodule that is checked out.

A submodule as the project itself is refused.

## A new worktree

The branch is new, from the main checkout's commit or from another branch, or it exists and no worktree has it. A new branch gets no upstream. The list has the 200 newest local branches and the 200 newest ones of remotes.

The folder is `<directory>/<repository>/<branch>`, with the names that Herdr makes: a slash and each other odd character becomes a dash. The form shows it whole before the press. `tenant.worktrees.json` sets the directory:

```jsonc
{
	"directory": "~/.herdr/worktrees"
}
```

This is also the default, and Herdr's own one. The plugin does not read Herdr's settings: when you changed `worktrees.directory` there, write it here too. A link below the directory that leads out of it is refused.

**The press runs programs of the repository**, as in Herdr: `git worktree add` runs its hook `post-checkout` and its filters. They run as the user of the Pi, with `PATH`, `HOME` and a few other variables of its environment, and none of its secrets. When a hook fails, the worktree is there all the same, and the page shows the hook's words. After 10 minutes Git is stopped.

After it, the actions of the worktree offer the ways to work there. Each one needs its plugin:

- `tenant.hc-start`: a link to its form with the folder filled in.
- `tenant.hc-files`: a link to the list of the terminals that work in the worktree, because its page reads the folder of a live terminal only. Without one the page says so.
- A new session of Pi: in the project of this Pi that has the same repository, else in Pi itself.

## A removal

`git worktree remove`, never with `--force`. The branch stays. It is refused, with the reason:

- the main checkout, a locked worktree, and one that holds another worktree;
- one in which a live terminal of hc or a session of this Pi works, also in a subfolder or through a link, and each one while it is not known who works there;
- one with changed or new files, with a merge, rebase, pick or search that is not finished, or with a file that Git is told not to look at (`assume-unchanged`, or `skip-worktree` with the file there);
- one with something in its folder that Git does not name, with the path of the first one;
- one on no branch whose commit is on no branch and no tag;
- one whose folder is gone: `git worktree prune` takes it off the list.

**Files that Git ignores go away with the folder**, as `.env` or `node_modules`. Git does not ask for them. The question names them, and a folder there stands for all that it holds.

**Git does not name each file that it deletes.** So the server compares the folder itself with Git's lists of tracked, changed and ignored files. What none of them has blocks the removal: a repository of its own in a folder with tracked files, files in the folder of a submodule that is not checked out, a socket or a pipe, a folder that cannot be read, or with `core.ignoreCase` a second file whose name differs only in its case. An empty folder does not count.

The server reads the state again at the press. When the branch, the commit, the lock, the changed files or the ignored ones are others than in the question, nothing goes away, and the page shows the new state. The content of an ignored file is not compared.

Folders are compared with their links followed. When the folder of a worktree cannot be read, it is not known who works there. When Pi names no folder for a session, the plugin asks the session's own agent. When hc names no folder for a terminal, the plugin reads the one of its process (`/proc/<pid>/cwd`, only on Linux). When one of them gives no answer, it is not known who works there, and nothing can be removed. For a removal the folders are also compared by device and inode, because a bind mount gives a folder a second path.

**Git can end before its work is whole.** When a program writes into the folder during the removal, Git takes the worktree off its list, but the folder stays. The page then shows a warning with the folder and Git's words. After 10 minutes Git is stopped: the worktree can still be on the list while a part of its folder is gone, and the page says so.

Git starts no filter and no other program of the repository for a removal, also none that only the configuration of the worktree names.

Not seen:

- a program that works there without hc and without this Pi, as an editor or a shell over SSH;
- the terminals of another hc session than the one of the Pi's environment (`HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<HC_SESSION or default>.sock`, and without that variable and the folder `/run/user/<uid>`, as on macOS, `<XDG_STATE_HOME or ~/.local/state>/herdr-core/<session>/<session>.sock`; without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder), and the ones in containers and on other machines;
- archived sessions of this Pi;
- someone who works in a bind mount of only a subfolder of the worktree;
- a terminal that starts, or an ignored file that is written, in the moment between the check and Git's own work. For changed and new files Git looks itself once more, right before it deletes; the plugin sets `status.showUntrackedFiles` for that, because with `no` Git would delete a new file without a word.

## Lost answers

Each press has an id. When no answer came, the page offers to send the same order again: the server gives the answer of the first one. It keeps the last orders in memory only. After a restart of the Pi, an order for a worktree that was done is refused, because the branch and the folder are there or the worktree is gone. A session has no such mark: look at the list of sessions before you ask again after a restart.

## Differences from Herdr

No removal with force, no end of terminals with the removal, and no field for the folder of one worktree.
