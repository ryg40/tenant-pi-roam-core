# To-do

One to-do list for each project: the panel "To-do" of Herdr, in Pi Roam. Only an owner of the Pi can read the lists and change them. The agent of a session cannot. There is one set of lists for the Pi: all its owners see the same ones.

An owner opens the page with the tick icon in the title bar. The address is `/?app=tenant.todos.todos`. The same list is beside a session: "+" there, then "To-do".

## Lists

- "All" shows the to-dos of every list. To add one, choose its list first.
- "New list" opens the list of a project of this Pi, of any folder, or of a free name. A list exists as soon as it has a to-do.
- The first due to-do is on top, and those without a date come after it. The part "Done" is folded.
- A late to-do is marked. The title bar has the count of the late ones. While there is one, the title bar entry has the id `tenant.todos.alarm`, else `tenant.todos.open`.
- A list has room for 2,000 to-dos, and a to-do for 4,000 characters in one line.

## Dates

A date is a word in the text: `@today`, `@tomorrow`, `@yesterday`, a weekday (`@fri`) or a day (`@2027-01-04`). `@fri` is the next Friday, never today. The last such word counts, and another `@` word stays in the text. The day is the day of your browser, not of the computer of the Pi.

## Which list a folder has

A list belongs to a folder path or to a free name. For a folder, the plugin looks for the Git repository around it and takes the main checkout, so all linked worktrees share one list. A submodule has its own list. A folder outside a repository has a list of its own path. The path alone counts: the same path on two computers is one list.

- **A session** has the list of the folder in which its conversation works. A session without a folder has none. For a session on another machine, the plugin does not look for a repository: the list is that of the path itself.
- **An hc terminal** has the list of its folder, through the address `/-/~folder/<path of the folder>?app=tenant.todos.todos`. The page replaces a worktree or a folder inside of a project with the project. The menu of a terminal in `tenant.hc-window` has this link.
- **A free name** has the address `/-/~list/<name>?app=tenant.todos.todos`.

## Two pages

Open pages show the same lists live. Each change names one to-do, never the whole list.

- A tick and an edit of the same to-do both count.
- An edit or a deletion from old words is refused. An open editor keeps your text, shows the new words, and you decide.
- When another page ticks or deletes the to-do that you edit, the editor moves above the list and keeps your text. After a deletion you can add it again.
- An editor with unsaved text stays open when you edit another to-do, open another list or go to the chat of an agent. It is in the memory of the page: a reload drops it. "Cancel" drops it too.
- Without a connection the page hides the lists, because they can be old. What you typed stays.

## Import and Copy

The files of Herdr are not on the computer of the Pi. They are on the computer that has the Herdr window, in the folder `data/todo-panel/` of the Herdr app home, one file `todo-<name>-<hash>.md` for each project. Open the file there and copy its text.

- "Import" shows what comes in before it adds anything, up to 200 lines and the count of the rest. It adds to the list that is open, whatever project the file names.
- The text says which to-do is which. One that the list has already is not added again, also when its tick or its date is different here. A text that the file has twice stays twice.
- Lines that are no to-dos are shown and stay out. The text of more than one file is refused.
- One import takes about 900 KB.
- A date comment inside a text, such as `<!-- due: 2026-01-01 -->`, loses its colon. Else the list file would give it back as the date of the to-do.
- "Copy" gives the list as the same Markdown. Its line `<!-- project: … -->` names the list of this Pi. When you paste it into a file of Herdr, keep the line that is in that file: Herdr finds the list of a project by it.
- On an address without https the browser refuses the copy. The page then shows the text to copy by hand.

## Send to an agent

The arrow of an open to-do shows the agents of hc. A click on one opens its chat with the text of the to-do in the box, after a draft that is there. While the last message of that chat is not settled, the text waits, and the chat says so. You read it and send it there. This plugin sends nothing itself, and it does not tick the to-do.

- It needs the plugin `tenant.hc-chat` 0.3.0 or newer, which has the agents, the box and the checks of a send. Without it the sheet says so.
- The date and the project of the to-do do not go into the text.
- `hc-chat.ts` repeats the shape of the list of agents from `own.ts` of `tenant.hc-chat`. Change them together. The draft belongs to that plugin alone.

## No sync

There is no sync: a later change in Herdr or in a `TODO.md` does not come here by itself.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it. The rules for dates and for the file are those of the panel "To-do" of Herdr.
