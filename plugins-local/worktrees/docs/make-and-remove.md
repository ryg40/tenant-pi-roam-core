# Make and remove a worktree

How to make a worktree, start work in it, and remove it, and what to do when no answer comes.

## Make a worktree

Warning: Git runs the hook `post-checkout` and the filters of the repository. They run as the user of the Pi, with its rights to files and to its SSH agent. Do this only in a repository that you trust.

1. [Open the project](../README.md#open-it), and press **New worktree**.
2. Under **Branch**, choose **New branch** or **Existing branch**.
3. For a new branch, type its name, and choose under **Starts at** the main checkout or another branch. For an existing one, choose it.
4. Look at **Folder**, the place of the worktree. [The settings](reference.md#the-folder-for-new-worktrees) change it.
5. Press **Make the worktree**.

**Starts at** lists up to 200 local branches and up to 200 remote ones, those with the newest commits. **Existing branch** offers only the local ones of them that have no worktree.

If a hook fails, the worktree is there all the same, and the page shows the words of the hook. A new branch gets no upstream.

## Work in a worktree

Press the worktree in the list, and choose one of these:

| Entry | What it does | Needs |
| --- | --- | --- |
| **Start an agent or a program** | Opens the form for a new terminal with this folder | `tenant.hc-start` |
| **New Pi session here** | Starts a session in the project of this Pi with the same repository. Without one, it starts in Pi itself | Nothing |
| **Files and changes, by terminal** | Lists the live terminals in this folder, each with its files | `tenant.hc-files` |

## Remove a worktree

Warning: Git deletes the whole folder, also the files that Git ignores, such as `.env` and `node_modules`. You cannot get them back.

Warning: The page does not see everybody who works there, for example in an editor. Look at [what it does not see](reference.md#what-the-page-does-not-see) first.

1. Press the worktree in the list, and choose **Remove the worktree**.
2. If the page says **It cannot be removed**, look up [what to do for each reason](reference.md#what-blocks-a-removal).
3. Read the files that Git ignores in the question. It shows the first 100. A folder in the list stands for all that it holds.
4. Press **Remove the worktree**.

The branch stays. The page never uses `--force`, and it ends no terminal.

If the branch, the commit, the lock, or the list of the files changed after the question, nothing is removed, and the page shows the new state. It does not see a new content of a file that Git ignores.

### When the removal did not end well

- **The folder is still there.** Git took the worktree off its list, so the page does not show it any more. A program can have written into the folder during the removal. Look into it, and save the files that you need before you delete anything.
- **Git was stopped before its end.** This happens after 10 minutes. The worktree can still be in the list while a part of its folder is gone. Look into the folder.

## When no answer comes

- **A new worktree.** Press **Ask again**. If the page then says that the branch is there already, look for the worktree in the list. **Leave it** only closes the question: the worktree can still be made.
- **A removal.** Press **Remove the worktree** in the same question again. If Git has no such worktree any more, it is removed. Look whether its folder is still there.
- **A session.** Look at the list of the sessions first. If the new one is not there, choose **New Pi session here** again.
