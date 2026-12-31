# Notes

Write one Markdown note for each project. It saves by itself into the file `.local/NOTES.md` of the project. Only an owner of the Pi can open the page. The agents of Pi Roam sessions get no tool for it, but each program with the right to the file can read and change it.

## Open a note

- **The last note.** Open **Notes** at `/?app=tenant.notes.notes`. The first time, this shows the list of the projects.
- **Another project.** Press **Change project**. Choose a project of an open space of `hc` (herdr-core), or type the whole path of a folder on this computer. Without `hc`, only the path works.
- **By address.** `/-/~folder/<path>?app=tenant.notes.notes` opens the note of a folder, and `/-/~choose?app=tenant.notes.notes` the list of the projects.

The plugin works only with folders on this computer. It has no settings file.

## Write and read

Write in the page. There is no save button: the note saves 1 second after your last change, and at once when you leave the page, change the project, or hide the browser tab. The line in the header says whether it is saved, or why not.

To read the note as Markdown, choose **Rendered** in the menu **Show as**. **Source** brings you back to the text.

**Rendered** also shows text that is not saved yet. You cannot change the note there, not even a task box. HTML shows as text, except for a few tags such as `<b>`. A picture shows as a link, so the page does not contact other sites. Only web and mail addresses become links.

## When the file changed outside

If you have no unsaved text, the page shows the new file at once. If you have, saving stops, and the page asks which text stays.

Warning: **Load the file** drops your unsaved text. **Keep mine** replaces the text in the file. Before you press one, copy the text that you still need from the page or from the file.

Warning: If an editor or an agent writes the file in the same moment as the page, the page can replace its text without a question. The same can happen between two Pi servers of different users, or of computers that share a network folder. It can also happen on a file system without locks, or when another file has the name `.local/.NOTES.md.lock.tmp`.

## When the note is not saved

Warning: A reload or a closed tab loses the text that is not saved. The browser asks first.

The page keeps the text while you go to other pages of Pi Roam. It tries again when the connection is back, when you return to the tab, and, while the tab shows, after pauses of at most 60 seconds. The link in the title bar then names the project. If the line in the header names one of these reasons, repair it:

| Reason | What to do |
| --- | --- |
| `.local/.gitignore` lacks lines | Add the lines that the page shows at the end of the file, one on each line |
| The note is too large | Shorten it. The limit is 500,000 bytes of UTF-8. A rare control character counts as 6 bytes |
| `.local`, its `.gitignore`, or `NOTES.md` is a symbolic link or not a plain folder or file, or one of the two files has a second hard link | Put a plain folder or file in its place |
| The file is read only | Give the user of the Pi server the right to write |

The page never changes a file that it cannot open, for example one that is too large.

## Which file belongs to a project

If the folder is a link, the page opens the note of the real folder.

- **In a Git repository,** the note is in the main checkout. All linked worktrees share it.
- **In a submodule, or outside of a repository,** the folder has a note of its own.
- **When the plugin cannot prove which folder is the main checkout,** each checkout has its own note. Examples are a bare repository, and one made with `git init --separate-git-dir` without `core.worktree`.

To look at a note creates nothing. The first save makes `.local`, `.local/.gitignore`, and `NOTES.md`. The `.gitignore` keeps the files of the plugin out of Git with the lines `/.gitignore`, `/NOTES.md`, and `/.NOTES.md.*.tmp`. The plugin never changes one that is there already. It accepts one that has these three lines, or `*`, `/*`, or `**`, without a later line that starts with `!`. If Git already tracks the note, Git goes on to track it.

A save puts a complete new file in the place of the old one, with the same owner, group, and mode. The empty file `.local/.NOTES.md.lock.tmp` stays there as the lock. The page writes line endings as LF when you edit, and keeps a byte-order mark.

## Work on the plugin

[Check, try, and install a plugin](../../docs/check-a-plugin.md) has the commands.
