# Worktrees

See the Git worktrees of a project on the computer of the Pi, make a new one, and remove one. Only an owner can use the page. The server refuses each other person and the agents of sessions.

| You want to | Read |
| --- | --- |
| Make a worktree, work in it, or remove it | [Make and remove a worktree](docs/make-and-remove.md) |
| Know why a worktree cannot be removed, what the counts mean, or where new ones go | [Reference](docs/reference.md) |

## Open it

Open `/?app=tenant.worktrees.worktrees`, or press **Worktrees** in the title bar. [With the plugin `tenant.bar`](../bar/README.md#find-an-entry), it is behind **Pages**, or in the right rail of the window of `hc`.

The page lists the repositories in which a terminal of `hc`, a session, or a project of this Pi works. For another one, type a folder in it under **Another folder**, and press **Open**. The address `/-/~folder/<path>?app=tenant.worktrees.worktrees` does the same.

## What it needs

- Git 2.36 or newer.
- A repository on this computer. The page does not show those of other machines of `hc`, and refuses a submodule as the project.

Without `hc`, the page works too. It then knows only of the sessions of this Pi who works in a worktree.

## Work on the plugin

`sh plugins-local/check.sh worktrees <release>` checks and tests the plugin against a local release. `repository.ts` keeps Git from starting a program of the repository, and `addition.ts` is the one exception.
