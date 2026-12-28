# Notes

One persistent Markdown note (`.local/NOTES.md`) for each project, with autosave, for owners of the Pi. Only an owner can read or write notes; agents in Pi Roam sessions have no tool for it, though any editor or agent on this computer can read or edit the plain file on disk.

An owner opens the page from the Notes button in the title bar (`/?app=tenant.notes.notes`), directly for a folder at `/-/~folder/<path>?app=tenant.notes.notes`, or on the project list without reopening the last note at `/-/~choose?app=tenant.notes.notes`.

## Where the file lives

- Each project has one file: `<project>/.local/NOTES.md`.
- The project of a folder inside a Git repository is the repository's main checkout, so all linked worktrees share one note. A submodule and a folder outside any repository each keep their own note.
- A repository made with `git init --separate-git-dir` without `core.worktree` keeps a separate note per checkout, because linked worktrees cannot prove which folder is the main checkout.
- A `.git` file is treated only as a hint: it leads to another folder only when that folder proves it owns this checkout (a linked worktree's `gitdir` pointing back, or a submodule's real Git folder naming this checkout in `core.worktree`, including `config.worktree`). When not proved, Notes stays in this folder and never redirects to another folder.
- Viewing the page never creates `.local`, `.local/.gitignore`, or `NOTES.md`. They are created on the first saved edit.
- Before writing any temporary file or `NOTES.md`, Notes ensures `.local/.gitignore` is present with `/.gitignore`, `/NOTES.md`, and `/.NOTES.md.*.tmp`. It creates `.local/.gitignore` only when it does not exist, with the same plain-file and symlink guards as `NOTES.md`, and never touches anything inside `.git` or runs Git. Because `.local/.gitignore` is the nearest ignore file, it overrides parent `.gitignore` rules and already applies if `git init` is run later (in this folder or a parent folder).
- An existing `.local/.gitignore` is never changed. Notes accepts it when each of the three names is covered by our lines or by `*`, `/*`, or `**` with no later line starting with `!`. Otherwise saving is refused and the page lists the lines to add at the end of `.local/.gitignore`, one on each line.
- If a repository already tracks `.local/NOTES.md` (or `.local/.gitignore`), Notes does not refuse the write; Git keeps tracking changes to an already-tracked file because `.gitignore` applies only to untracked files.

## Autosave and outside changes

- Edits save automatically 1 second after the last change (also when edits arrive during a save), and right away when you leave the page, change the project, or hide the browser tab. There is no save button.
- A small line in the header shows whether the note is saved, saving, not yet created, or why it was not saved.
- Changes made outside the page (by an editor, an agent, or a second browser tab) appear right away when nothing is unsaved on this page.
- If both the file and the page changed, autosave pauses, and the page offers **Load the file** and **Keep mine**. If the file returns to the base text, the conflict clears and autosave resumes.
- Each save writes a complete sibling temporary file with the existing file's owner, group and mode, syncs it, and renames it into place so no reader sees a partial file.
- Right before the rename, Notes checks once more that the file is still the one that the page knows. All Pi servers on this computer do this check and the rename under one lock for each note (the empty file `.local/.NOTES.md.lock.tmp`, which stays there), so two of them never replace each other's text unseen. The system frees the lock when a server ends or dies. A save that waits 2 seconds for it is refused, and the page tries again.
- **What stays possible:** an editor or an agent does not take this lock. When it writes the file in the moment between that check and the rename, its text is replaced without a question. The same holds for two Pi servers where the lock cannot be had: servers of different users, computers that share a network folder, a file system without locks, or another file under the name of the lock file, which Notes leaves as it is.
- When the answer to a save is lost, the page does not know which text is on disk. The note then stays unsaved, also when you go back to the older text, until the page has saved your latest text or has seen the file.
- Without a connection to Pi or after a refusal (such as read-only permissions or an incomplete `.local/.gitignore`), typed text stays in memory across page switches and plugin reloads and saves automatically when the connection or file works again (retrying refusals with backoff up to 60 seconds, and right away on returning to the tab). While waiting text cannot be saved and its editor is closed, the Notes link in the title bar shows the project name. Closing the tab while text is unsaved asks for confirmation.

## Limits and safety

- Notes are plain UTF-8 text up to 500,000 bytes on the wire (control characters other than backspace, form feed, newline, return and tab count as 6 bytes; everything else as its UTF-8 bytes). A larger file on disk is shown as too large with its size and left untouched; typing over the limit warns with the size and keeps the text.
- Editing in the browser turns Windows CRLF line endings into LF; a UTF-8 byte-order mark (BOM) is preserved.
- A project folder, `.local`, `.local/.gitignore`, or `NOTES.md` that is a symbolic link, not a plain file (or folder), or has more than one hard link is refused with a reason.
- Only folders on this computer are supported. For a folder on another computer (`~remote/<machine>[/<path>]`), the page says so.
- Without a folder in the address, the page reopens the note you had open last, or lists the local projects of open hc spaces to choose from; `~choose` always opens that list without jumping to the last note. Without hc running, you can still enter any local folder path.
- This plugin has no configuration file.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it.
