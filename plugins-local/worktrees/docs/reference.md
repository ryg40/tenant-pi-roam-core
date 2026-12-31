# Reference

What the list counts, where new worktrees go, what blocks a removal, and what the page does not see.

## The list

The page reads again every 15 seconds while it is visible. The number of commits says how many its upstream does not have. Without an upstream, the branch of the main checkout counts.

While the page reads, Git starts no hook, file system monitor, filter, or transport of the repository. This has two effects:

- A file with a filter, such as one of Git LFS, can count as changed although it is not. While it does, you cannot remove the worktree here.
- Changes inside a submodule do not count.

## The folder for new worktrees

A new worktree goes into `<directory>/<repository>/<branch>`. In the name of the branch, a slash and each other special character becomes a dash.

`<directory>` is `~/.herdr/worktrees`, as in Herdr. To change it, write `tenant.worktrees.json` into the configuration folder. If you start Pi Roam with `--pi` or `--dir`, add the same option to the command. `pi-roam paths` shows this folder in the line `config`.

```jsonc
{
	"directory": "~/worktrees"
}
```

- The path starts with `/` or `~`, and has no part `.` or `..`.
- The file of the administrator, `/etc/pi/tenant.worktrees.json` on Linux, comes first. If it names a directory, yours does not count.
- If the file that counts has a fault and no earlier version of it is known, you cannot make a worktree.
- The plugin does not read the settings of Herdr. If you changed `worktrees.directory` there, write it here too.
- If a link below `<directory>` leads out of it, or if the folder of the worktree is there already, the page makes nothing.

A hook gets only these variables of the Pi: `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `LANG`, `TMPDIR`, `XDG_CONFIG_HOME`, `SSH_AUTH_SOCK`, and `PI_ROAM_FAMILY`. After 10 minutes, Git is stopped.

## What blocks a removal

Warning: `git worktree prune` deletes the record of each worktree that is not locked and whose folder Git does not find, also of one on a drive that is not connected. That worktree then no longer works. Keep a worktree on such a drive locked.

| Reason | What to do |
| --- | --- |
| It is the main checkout | Nothing. The page never removes it |
| It is locked | Read the reason of the lock. If it no longer holds, run `git worktree unlock <path>` |
| A live terminal of `hc` or a session of this Pi works there, also in a subfolder or through a link | Save its work and end it, or let it work elsewhere |
| It is not known who works there: `hc`, a session, or the folder gave no answer | Wait, and try again |
| Another worktree is in its folder | Remove or move that one first |
| It has changed or new files | Commit the changes. Commit each new file too, or move it out of the worktree |
| A merge, rebase, revert, pick, or search is not finished | Finish it. An abort loses the conflicts that you resolved |
| Git is told not to look at a file (`assume-unchanged`, or `skip-worktree` while the file is there) | Look for changes in the file. Then take the mark off with `git update-index` |
| Something is there that Git does not name | Leave a submodule that is checked out as it is: Git itself refuses to remove such a worktree. For another repository in a subfolder, first copy the whole subfolder to a place outside, then move its `.git` out. Move any other file out of the worktree |
| Its commits are on no branch and no tag | Make a branch at the commit |
| Its folder is gone | Connect its drive. If you moved the folder, run `git worktree repair <new path>`. If it is gone for good, run `git worktree prune -n -v`, which only lists records. Run `git worktree prune` only if each listed record can go |
| Its folder is not a worktree of this repository | Look at the file `.git` in it. The page read nothing there |

Git does not name each thing that it deletes. So the server compares the folder with the lists of Git. These are examples of what it finds:

- a repository in a subfolder
- a submodule that is checked out
- a new file in the folder of a submodule that is not checked out
- a socket, a pipe, or a folder that cannot be read
- with `core.ignoreCase`, a second file whose name differs only in capital letters

An empty folder does not count.

## What the page does not see

- A program that works there without `hc` and without this Pi, such as an editor or a shell over SSH.
- Terminals of another session of `hc`. The page asks only the one that [the window of hc](../../hc-window/docs/develop.md#where-it-looks-for-hc) finds for this Pi. If no `hc` runs there, no terminal counts.
- Terminals in containers and on other machines.
- Archived sessions of this Pi.
- Someone who works in a bind mount of only a subfolder.
- A terminal that starts, or an ignored file that is written, between the check and the work of Git. Git looks for changed and new files once more itself.

On macOS, a terminal for which `hc` names no folder makes it unknown who works there. On Linux, the page reads the folder of its process.
